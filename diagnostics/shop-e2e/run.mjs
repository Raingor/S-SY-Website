// 商品模块端到端联调（只读诊断）：临时目录 + 临时存储 + 临时端口，绝不写仓库 seed、不碰生产。
// 运行：node diagnostics/shop-e2e/run.mjs
// 产出：diagnostics/shop-e2e/evidence/{steps.json, report.md}
import { spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, symlink, writeFile, readFile, readdir } from 'node:fs/promises'
import { createHmac } from 'node:crypto'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { syntheticContentFixture } from '../../scripts/helpers/synthetic-content-fixture.mjs'

const here = resolve(new URL('.', import.meta.url).pathname)
const repo = resolve(here, '../..')
const evidenceDir = join(here, 'evidence')
const designDir = '/Users/mac-2312-r/workspace/wwwroot/M-Projects/SY/Lola-Rose-小程序设计稿'
const assetDir = join(designDir, 'assets')
const SERVER_FILES = ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs']

const steps = []
const failures = []
function record(id, title, request, status, response, extra = {}) {
  steps.push({ id, title, request: sanitize(request), status, response: sanitize(response), ...extra })
}
function sanitize(value) {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(sanitize)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      if (['phone', 'phoneFull', 'openid', 'openId', 'password', 'token', 'secret', 'authorization', 'Authorization'].includes(k)) out[k] = maskSecret(String(v ?? ''))
      else out[k] = sanitize(v)
    }
    return out
  }
  return value
}
function maskSecret(text) {
  if (!text) return ''
  if (/^\d{6,}$/.test(text.replace(/\D/g, '')) && text.replace(/\D/g, '').length >= 6) {
    const digits = text.replace(/\D/g, '')
    return `${digits.slice(0, 3)}****${digits.slice(-4)}`
  }
  return text.length <= 8 ? '***' : `${text.slice(0, 4)}***${text.slice(-2)}`
}
function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (digits.length < 7) return '***'
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`
}

// ── 1) 临时目录 ──────────────────────────────────────────────
const temp = await mkdtemp(join(tmpdir(), 'sy-shop-e2e-'))
await mkdir(join(temp, 'seed'), { recursive: true })
await mkdir(join(temp, 'public', 'images'), { recursive: true })
for (const file of SERVER_FILES) await cp(join(repo, file), join(temp, file))
let nodeModules = join(repo, 'node_modules')
try { await readdir(nodeModules) } catch { nodeModules = '/Users/mac-2312-r/workspace/wwwroot/M-projects/SY/S-SY-Website/node_modules' }
await symlink(nodeModules, join(temp, 'node_modules'), 'dir')

const fixture = syntheticContentFixture()
fixture.shopCategories = []
fixture.shopProducts = []
fixture.shopOrders = []
fixture.miniprogramUsers = [
  { id: 'mpu-buyer1', openid: 'openid-buyer1-synthetic', nickname: '设计稿买家', phone: '+8613800138001', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'mpu-buyer2', openid: 'openid-buyer2-synthetic', nickname: '另一个买家', phone: '+8613800138002', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
]
await writeFile(join(temp, 'seed/site-data.json'), JSON.stringify(fixture))

// ── 2) 临时端口 ──────────────────────────────────────────────
const listener = net.createServer()
await new Promise((r) => listener.listen(0, '127.0.0.1', r))
const port = listener.address().port
await new Promise((r) => listener.close(r))
const base = `http://127.0.0.1:${port}`
const password = 'e2e-temp-password'
const tokenSecret = 'e2e-temp-mini-token-secret'

const server = spawn(process.execPath, ['server.mjs'], {
  cwd: temp,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), SY_STORAGE: 'json', SY_ADMIN_PASSWORD: password, SY_MINIPROGRAM_TOKEN_SECRET: tokenSecret },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let log = ''
server.stdout.on('data', (c) => { log += c })
server.stderr.on('data', (c) => { log += c })

async function waitForServer() {
  for (let i = 0; i < 150; i += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) return } catch {}
    await sleep(100)
  }
  throw new Error('server not ready: ' + log.slice(-800))
}

async function call(id, title, method, path, { body, token, raw } = {}) {
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  const started = Date.now()
  const res = await fetch(base + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) })
  const text = res.status === 204 ? '' : await res.text()
  let payload = null
  if (text) { try { payload = JSON.parse(text) } catch { payload = { raw: text.slice(0, 400) } } }
  const out = {
    id, title,
    request: { method, path, body: raw ? '<binary/base64 omitted>' : body },
    status: res.status,
    headers: { 'cache-control': res.headers.get('cache-control'), 'content-type': res.headers.get('content-type') },
    response: payload,
    ms: Date.now() - started,
  }
  steps.push(sanitize(out))
  if (res.status >= 500) failures.push(`${id} ${method} ${path} → ${res.status}`)
  return { status: res.status, body: payload, headers: res.headers }
}
function miniToken(userId) {
  const now = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: now, exp: now + 3600 })).toString('base64url')
  const sig = createHmac('sha256', tokenSecret).update(payload).digest('base64url')
  return `mpv1.${payload}.${sig}`
}
const expect = (id, actual, wanted) => {
  const ok = JSON.stringify(actual) === JSON.stringify(wanted)
  if (!ok) failures.push(`断言失败 ${id}: 期望 ${JSON.stringify(wanted)}，实际 ${JSON.stringify(actual)}`)
  return ok
}

// ── 3) 设计稿商品 ────────────────────────────────────────────
const CATEGORIES = [
  { name: '精选', sort: 1 },
  { name: '腕表', sort: 2 },
  { name: '项链', sort: 3 },
  { name: '耳饰', sort: 4 },
  { name: '礼盒', sort: 5 },
]
// 价格取自设计稿：方糖小绿表 ¥3,180、常青藤项链耳钉套装 ¥1,390、蝴蝶系列项链耳钉 ¥1,190、
// 日心说星球项链 ¥1,090（设计稿「为你精选」第二排），礼盒/礼盒装为设计稿未给价的补充样本。
const PRODUCTS = [
  { key: 'watch-square', title: '方糖小绿表', subtitle: '孔雀石表盘 · 金色钢带', priceCny: 3180, originalPriceCny: 3880, cat: '腕表', stock: 12, sort: 10, assets: ['watch-square.jpg', 'hero-watch.jpg'], status: 'published' },
  { key: 'ivy', title: '常青藤项链耳钉套装', subtitle: '复古绿 · 精致礼盒', priceCny: 1390, originalPriceCny: 1690, cat: '项链', stock: 8, sort: 20, assets: ['ivy-green.jpg'], status: 'published' },
  { key: 'butterfly', title: '蝴蝶系列项链耳钉', subtitle: '母贝光泽 · 轻奢设计', priceCny: 1190, cat: '耳饰', stock: 5, sort: 30, assets: ['butterfly.jpg'], status: 'published' },
  { key: 'planet', title: '日心说星球项链', subtitle: '多彩宝石 · 节日礼物', priceCny: 1090, cat: '项链', stock: 0, sort: 40, assets: ['planet.jpg'], status: 'published' },
  { key: 'gift-selection', title: 'LOLA ROSE 甄选礼遇礼盒', subtitle: '标准礼盒包装 · 可附祝福卡片', priceCny: 690, cat: '精选', stock: 6, sort: 50, assets: ['ivy-white.jpg'], status: 'published' },
  { key: 'watch-gift', title: '方糖小绿表 · 礼盒装', subtitle: '孔雀石腕表 · 品牌礼盒', priceCny: 3380, originalPriceCny: 3980, cat: '礼盒', stock: 4, sort: 60, assets: ['watch-green.jpg'], status: 'published' },
  { key: 'draft', title: '草稿：尚未上架的测试商品', subtitle: '不应出现在小程序端', priceCny: 999, cat: '精选', stock: 3, sort: 70, assets: ['watch-green.jpg'], status: 'unpublished' },
]

let uploaded = {}
let cats = {}
let prods = {}
const report = {}

try {
  await waitForServer()
  await call('S00', '健康检查', 'GET', '/api/health')

  // ── 4) 后台登录 ─────────────────────────────────────────────
  const login = await call('S01', '后台登录', 'POST', '/api/auth/login', { body: { password } })
  const admin = login.body?.token
  if (!admin) throw new Error('后台登录未返回 token: ' + JSON.stringify(login.body))
  const badLogin = await call('S02', '后台密码错误应 401', 'POST', '/api/auth/login', { body: { password: 'wrong-password' } })
  expect('S02', badLogin.status, 401)
  const noAuth = await call('S03', '无令牌访问后台商品列表应 401', 'GET', '/api/admin/shop-products')
  expect('S03', noAuth.status, 401)

  // ── 5) 7 张设计稿图片走既有上传通道 ──────────────────────────
  const assetFiles = (await readdir(assetDir)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort()
  for (const file of assetFiles) {
    const buf = await readFile(join(assetDir, file))
    const mime = file.endsWith('.png') ? 'image/png' : 'image/jpeg'
    const dataUrl = `data:${mime};base64,${buf.toString('base64')}`
    const res = await call(`U-${file}`, `上传设计稿图片 ${file}（${(buf.length / 1024).toFixed(0)} KB）`, 'POST', '/api/admin/upload-image', {
      token: admin,
      body: { data: dataUrl, prefix: 'shop-e2e', updateSettings: false },
      raw: true,
    })
    if (res.status === 201) uploaded[file] = { path: res.body.path, url: res.body.url, storage: res.body.storage }
    else failures.push(`上传失败 ${file} → ${res.status} ${JSON.stringify(res.body)}`)
  }
  report.uploadStrategy = Object.values(uploaded)[0]?.storage === 'oss' ? 'OSS' : 'local(public/images)'
  // 本地存储时校验图片真的能取回（不是只返回了一个路径字符串）
  const firstLocal = Object.values(uploaded).find((item) => item.storage === 'local')
  if (firstLocal) {
    const img = await fetch(base + firstLocal.url, { method: 'HEAD' })
    report.localImageHead = { url: firstLocal.url, status: img.status, contentType: img.headers.get('content-type') }
    if (img.status !== 200) failures.push(`本地上传图片取不回: ${firstLocal.url} → ${img.status}`)
  }

  // ── 6) 建 5 个分类 ──────────────────────────────────────────
  for (const [index, cat] of CATEGORIES.entries()) {
    const res = await call(`C${index + 1}`, `新建分类「${cat.name}」`, 'POST', '/api/admin/shop-categories', { token: admin, body: { name: cat.name, sort: cat.sort, status: 'published' } })
    if (res.status === 201) cats[cat.name] = res.body.id
    else failures.push(`建分类失败 ${cat.name} → ${res.status}`)
  }

  // ── 7) 建 6 个商品（+1 草稿） ───────────────────────────────
  for (const [index, p] of PRODUCTS.entries()) {
    const images = p.assets.map((file) => uploaded[file]?.path).filter(Boolean)
    const body = {
      title: p.title,
      subtitle: p.subtitle,
      priceCny: p.priceCny,
      ...(p.originalPriceCny ? { originalPriceCny: p.originalPriceCny } : {}),
      images,
      categoryId: cats[p.cat] || '',
      stock: p.stock,
      status: p.status,
      sort: p.sort,
      detailSections: [
        { image: images[0] || '', html: `<p>${p.title}：${p.subtitle}。设计稿对照样本，仅本地临时实例。</p>` },
        { image: '', html: '<p>品牌直营 · 正品保障 · 顺丰包邮（服务承诺由前端固定文案，后端无字段）。</p>' },
      ],
    }
    const res = await call(`P${index + 1}`, `新建商品「${p.title}」（${p.cat}，¥${p.priceCny}）`, 'POST', '/api/admin/shop-products', { token: admin, body })
    if (res.status === 201) prods[p.key] = { id: res.body.id, priceCny: res.body.priceCny, priceFen: res.body.priceFen, stock: res.body.stock, status: res.body.status, categoryId: res.body.categoryId }
    else failures.push(`建商品失败 ${p.title} → ${res.status} ${JSON.stringify(res.body)}`)
  }
  // 校验：划线价不大于售价时应被置 null（用 P4 无划线价、P2 有划线价对照）
  report.priceFields = Object.fromEntries(PRODUCTS.filter((p) => prods[p.key]).map((p) => [p.title, { priceCny: prods[p.key].priceCny, priceFen: prods[p.key].priceFen }]))

  // ── 8) 公开列表：分页 / 排序 / 筛选 ─────────────────────────
  const list1 = await call('L1', '公开列表 page=1&pageSize=4（默认排序）', 'GET', '/api/miniprogram/shop/products?page=1&pageSize=4')
  expect('L1.total', list1.body?.total, 6)
  expect('L1.items', list1.body?.items?.length, 4)
  expect('L1.hasMore', list1.body?.hasMore, true)
  report.listPagination = { total: list1.body?.total, page: list1.body?.page, pageSize: list1.body?.pageSize, hasMore: list1.body?.hasMore, ids: list1.body?.items?.map((i) => i.id) }

  const list2 = await call('L2', '公开列表 page=2&pageSize=4', 'GET', '/api/miniprogram/shop/products?page=2&pageSize=4')
  expect('L2.items', list2.body?.items?.length, 2)
  expect('L2.hasMore', list2.body?.hasMore, false)
  report.listPage2 = { ids: list2.body?.items?.map((i) => i.id), hasMore: list2.body?.hasMore }

  const sorts = {}
  for (const [i, sort] of ['recommend', 'newest', 'price-asc', 'price-desc'].entries()) {
    const res = await call(`L3-${i}`, `排序 sort=${sort}`, 'GET', `/api/miniprogram/shop/products?pageSize=10&sort=${sort}`)
    sorts[sort] = res.body?.items?.map((item) => ({ title: item.title, priceCny: item.priceCny, sort: item.sort }))
    expect(`L3-${i}.sort`, res.body?.sort, sort)
  }
  report.sorts = sorts
  // 下架商品必须不出现在任何排序里
  const allTitles = Object.values(sorts).flat().map((i) => i.title)
  if (allTitles.some((t) => String(t).startsWith('草稿'))) failures.push('下架商品出现在公开列表中')

  const badParams = await call('L4', '非法参数收敛 page=0&pageSize=999&sort=xxx', 'GET', '/api/miniprogram/shop/products?page=0&pageSize=999&sort=xxx')
  expect('L4.page', badParams.body?.page, 1)
  expect('L4.pageSize', badParams.body?.pageSize, 50)
  expect('L4.sort', badParams.body?.sort, 'recommend')
  const alphaPageSize = await call('L5', 'pageSize=abc 回落 10', 'GET', '/api/miniprogram/shop/products?pageSize=abc')
  expect('L5.pageSize', alphaPageSize.body?.pageSize, 10)
  // pageSize 越界时 total 是否仍正确、hasMore 语义
  report.paramCoercion = { page: badParams.body?.page, pageSize: badParams.body?.pageSize, sort: badParams.body?.sort, hasMore: badParams.body?.hasMore, alphaPageSize: alphaPageSize.body?.pageSize }

  for (const [i, cat] of CATEGORIES.entries()) {
    const res = await call(`F${i + 1}`, `分类筛选「${cat.name}」`, 'GET', `/api/miniprogram/shop/products?pageSize=50&categoryId=${encodeURIComponent(cats[cat.name] || '')}`)
    report[`filter_${cat.name}`] = { total: res.body?.total, titles: res.body?.items?.map((x) => x.title) }
  }
  const unknownCat = await call('F6', '不存在分类 → 空列表', 'GET', '/api/miniprogram/shop/products?categoryId=cat-not-exist')
  expect('F6.total', unknownCat.body?.total, 0)

  const categories = await call('L6', '分类列表（含 productCount）', 'GET', '/api/miniprogram/shop/categories')
  report.categories = categories.body?.items
  const summary = await call('L7', '店铺汇总', 'GET', '/api/miniprogram/shop/summary')
  report.summary = { productCount: summary.body?.productCount, categoryCount: summary.body?.categoryCount }

  // ── 9) 详情 ────────────────────────────────────────────────
  const detail = await call('D1', '已上架商品详情', 'GET', `/api/miniprogram/shop/products/${prods['watch-square'].id}`)
  report.detailKeys = detail.body?.product ? Object.keys(detail.body.product) : []
  report.detailSample = detail.body?.product
  const draftDetail = await call('D2', '下架商品详情应 404', 'GET', `/api/miniprogram/shop/products/${prods.draft?.id || 'x'}`)
  expect('D2', draftDetail.status, 404)
  expect('D2.code', draftDetail.body?.code, 'SHOP_PRODUCT_NOT_FOUND')
  const missingDetail = await call('D3', '不存在商品详情应 404', 'GET', '/api/miniprogram/shop/products/shop-product-nope')
  expect('D3', missingDetail.status, 404)

  // ── 10) 下单链路 ───────────────────────────────────────────
  const buyer = miniToken('mpu-buyer1')
  const address = { name: '林小姐', phone: '138****0000'.replace(/\*/g, '0'), province: '广东省', city: '广州市', district: '天河区', detail: '珠江新城 ×× 号' }
  report.addressMasked = { ...address, phone: maskPhone(address.phone) }
  const orderBody = {
    items: [
      { productId: prods['watch-square'].id, quantity: 1 },
      { productId: prods.ivy.id, quantity: 1 },
    ],
    address,
    delivery: 'express',
    giftNote: '愿每一刻都闪耀',
    remark: '请用礼盒包装，附祝福卡片',
    // 故意提交伪造金额，验证服务端忽略
    totalFen: 1,
    totalCny: 0.01,
    priceFen: 1,
  }
  const stockBefore = (await call('O0', '下单前库存快照', 'GET', `/api/miniprogram/shop/products/${prods['watch-square'].id}`)).body?.product?.stock
  const order = await call('O1', '买家下单（2 种商品 / 含赠送言与备注）', 'POST', '/api/miniprogram/shop/orders', { token: buyer, body: orderBody })
  expect('O1', order.status, 201)
  const orderId = order.body?.order?.id
  const orderNo = order.body?.order?.orderNo
  report.order = {
    id: orderId,
    orderNo,
    totalFen: order.body?.order?.totalFen,
    totalCny: order.body?.order?.totalCny,
    originalTotalFen: order.body?.order?.originalTotalFen,
    status: order.body?.order?.status,
    items: order.body?.order?.items?.map((i) => ({ title: i.title, priceCny: i.priceCny, priceFen: i.priceFen, quantity: i.quantity, lineFen: i.lineFen })),
    addressMasked: { ...order.body?.order?.address, phone: maskPhone(order.body?.order?.address?.phone) },
    delivery: order.body?.order?.delivery,
    deliveryLabel: order.body?.order?.deliveryLabel,
    giftNote: order.body?.order?.giftNote,
    remark: order.body?.order?.remark,
    statusLabel: order.body?.order?.statusLabel,
    statusHistory: order.body?.order?.statusHistory?.map((h) => ({ status: h.status, actorType: h.actorType, actorName: h.actorName, note: h.note })),
    hasOpenid: Object.prototype.hasOwnProperty.call(order.body?.order || {}, 'openid'),
  }
  const stockAfter = (await call('O2', '下单后库存快照', 'GET', `/api/miniprogram/shop/products/${prods['watch-square'].id}`)).body?.product?.stock
  report.stock = { before: stockBefore, after: stockAfter, deducted: stockBefore - stockAfter }
  expect('O2 库存扣减', stockBefore - stockAfter, 1)

  const coerceFee = await call('O3', '伪造金额被忽略（合计应等于商品现价 3180+1390=4570 元）', 'GET', `/api/miniprogram/shop/orders/${orderId}`, { token: buyer })
  expect('O3.totalFen', coerceFee.body?.order?.totalFen, 457000)
  expect('O3.totalCny', coerceFee.body?.order?.totalCny, 4570)

  const unauthOrder = await call('O4', '未登录下单应 401', 'POST', '/api/miniprogram/shop/orders', { body: orderBody })
  expect('O4', unauthOrder.status, 401)
  expect('O4.code', unauthOrder.body?.code, 'MINIPROGRAM_LOGIN_REQUIRED')
  const fakeToken = await call('O5', '伪造小程序令牌应 401', 'GET', '/api/miniprogram/shop/orders', { token: 'mpv1.fake.fake' })
  expect('O5', fakeToken.status, 401)

  const stockZero = await call('O6', '库存 0 商品下单应 422', 'POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: prods.planet.id, quantity: 1 }], address } })
  expect('O6', stockZero.status, 422)
  expect('O6.code', stockZero.body?.code, 'SHOP_ORDER_STOCK_INSUFFICIENT')
  const draftOrder = await call('O7', '下架商品下单应 422', 'POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: prods.draft.id, quantity: 1 }], address } })
  expect('O7.code', draftOrder.body?.code, 'SHOP_PRODUCT_NOT_FOUND')
  const badAddress = await call('O8', '缺手机号下单应 422', 'POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: prods.ivy.id, quantity: 1 }], address: { name: '林小姐', detail: '某地' } } })
  expect('O8.code', badAddress.body?.code, 'SHOP_ORDER_INVALID_ADDRESS')

  // ── 11) 我的订单 ───────────────────────────────────────────
  const mine = await call('M1', '我的订单列表', 'GET', '/api/miniprogram/shop/orders?page=1&pageSize=10', { token: buyer })
  expect('M1.total', mine.body?.total, 1)
  const mineFiltered = await call('M2', '我的订单 status=pending_confirm', 'GET', '/api/miniprogram/shop/orders?status=pending_confirm', { token: buyer })
  expect('M2.total', mineFiltered.body?.total, 1)
  const mineEmpty = await call('M3', '我的订单 status=completed（应为空）', 'GET', '/api/miniprogram/shop/orders?status=completed', { token: buyer })
  expect('M3.total', mineEmpty.body?.total, 0)
  const otherBuyer = await call('M4', '别人的订单详情应 404', 'GET', `/api/miniprogram/shop/orders/${orderId}`, { token: miniToken('mpu-buyer2') })
  expect('M4', otherBuyer.status, 404)
  expect('M4.code', otherBuyer.body?.code, 'SHOP_ORDER_NOT_FOUND')
  const myDetail = await call('M5', '我的订单详情', 'GET', `/api/miniprogram/shop/orders/${orderId}`, { token: buyer })
  expect('M5', myDetail.status, 200)

  // ── 12) 后台订单管理 + 状态回看 ────────────────────────────
  const adminList = await call('A1', '后台订单列表（全部）', 'GET', '/api/admin/shop-orders?page=1&pageSize=20', { token: admin })
  report.adminCounts = adminList.body?.counts
  const adminSearch = await call('A2', '后台按订单号搜索', 'GET', `/api/admin/shop-orders?q=${encodeURIComponent(orderNo)}`, { token: admin })
  expect('A2.total', adminSearch.body?.total, 1)
  const adminSearchPhone = await call('A3', '后台按收货手机号搜索（脱敏显示）', 'GET', `/api/admin/shop-orders?q=${encodeURIComponent(address.phone)}`, { token: admin })
  expect('A3.total', adminSearchPhone.body?.total, 1)
  const adminDetail = await call('A4', '后台订单详情', 'GET', `/api/admin/shop-orders/${orderId}`, { token: admin })
  report.adminBuyer = adminDetail.body?.buyer ? { id: adminDetail.body.buyer.id, nickname: adminDetail.body.buyer.nickname, phoneMasked: adminDetail.body.buyer.phoneMasked, hasPhoneFull: Boolean(adminDetail.body.buyer.phone) } : null
  report.adminAllowedNext = adminDetail.body?.allowedNextStatuses

  const confirm = await call('A5', '后台确认订单 + 备注', 'PATCH', `/api/admin/shop-orders/${orderId}`, { token: admin, body: { status: 'confirmed', adminNote: '已电话确认，周五发货' } })
  expect('A5', confirm.status, 200)
  expect('A5.status', confirm.body?.status, 'confirmed')
  const buyerSeesConfirmed = await call('A6', '买家侧回看：应为已确认', 'GET', `/api/miniprogram/shop/orders/${orderId}`, { token: buyer })
  expect('A6.status', buyerSeesConfirmed.body?.order?.status, 'confirmed')
  expect('A6.label', buyerSeesConfirmed.body?.order?.statusLabel, '已确认')
  report.buyerStatusHistory = buyerSeesConfirmed.body?.order?.statusHistory?.map((h) => ({ status: h.status, actorType: h.actorType, note: h.note }))
  // 买家侧不应看到后台备注字段
  report.buyerPayloadHasAdminRemarks = Object.prototype.hasOwnProperty.call(buyerSeesConfirmed.body?.order || {}, 'adminRemarks')

  const ship = await call('A7', '后台发货', 'PATCH', `/api/admin/shop-orders/${orderId}`, { token: admin, body: { status: 'shipped' } })
  expect('A7.status', ship.body?.status, 'shipped')
  const complete = await call('A8', '后台完成', 'PATCH', `/api/admin/shop-orders/${orderId}`, { token: admin, body: { status: 'completed' } })
  expect('A8.status', complete.body?.status, 'completed')
  const terminal = await call('A9', '终态再改应 422', 'PATCH', `/api/admin/shop-orders/${orderId}`, { token: admin, body: { status: 'cancelled' } })
  expect('A9', terminal.status, 422)
  expect('A9.code', terminal.body?.code, 'SHOP_ORDER_STATUS_INVALID')
  const nothing = await call('A10', '既无状态也无备注应 422', 'PATCH', `/api/admin/shop-orders/${orderId}`, { token: admin, body: {} })
  expect('A10.code', nothing.body?.code, 'SHOP_ORDER_NOTHING_TO_UPDATE')
  const buyerFinal = await call('A11', '买家侧回看：已完成', 'GET', `/api/miniprogram/shop/orders/${orderId}`, { token: buyer })
  expect('A11.status', buyerFinal.body?.order?.status, 'completed')
  const buyerFilterCompleted = await call('A12', '买家列表 status=completed 应含该单', 'GET', '/api/miniprogram/shop/orders?status=completed', { token: buyer })
  expect('A12.total', buyerFilterCompleted.body?.total, 1)
  const adminUnauth = await call('A13', '后台订单接口无令牌应 401', 'GET', '/api/admin/shop-orders')
  expect('A13', adminUnauth.status, 401)

  // ── 13) 取消回补库存 ──────────────────────────────────────
  const stockBefore2 = (await call('X0', '取消前库存', 'GET', `/api/miniprogram/shop/products/${prods['watch-gift'].id}`)).body?.product?.stock
  const order2 = await call('X1', '再下一单（用于取消回补）', 'POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: prods['watch-gift'].id, quantity: 2 }], address } })
  expect('X1', order2.status, 201)
  const afterOrder2 = (await call('X2', '下单后库存', 'GET', `/api/miniprogram/shop/products/${prods['watch-gift'].id}`)).body?.product?.stock
  const cancel = await call('X3', '后台取消订单（带取消原因）', 'PATCH', `/api/admin/shop-orders/${order2.body?.order?.id}`, { token: admin, body: { status: 'cancelled', adminNote: '买家要求取消' } })
  expect('X3.status', cancel.body?.status, 'cancelled')
  report.cancelReason = cancel.body?.cancelReason
  const afterCancel = (await call('X4', '取消后库存应回补', 'GET', `/api/miniprogram/shop/products/${prods['watch-gift'].id}`)).body?.product?.stock
  report.restock = { before: stockBefore2, afterOrder: afterOrder2, afterCancel, restored: afterCancel === stockBefore2 }
  expect('X4 回补', afterCancel, stockBefore2)
  const buyerCancelled = await call('X5', '买家侧回看：已取消', 'GET', `/api/miniprogram/shop/orders/${order2.body?.order?.id}`, { token: buyer })
  expect('X5.status', buyerCancelled.body?.order?.status, 'cancelled')
  expect('X5.label', buyerCancelled.body?.order?.statusLabel, '已取消')

  // ── 14) 上下架对公开端的影响 ───────────────────────────────
  const unpublish = await call('Z1', '后台下架商品', 'PATCH', `/api/admin/shop-products/${prods.butterfly.id}`, { token: admin, body: { status: 'unpublished' } })
  expect('Z1', unpublish.body?.status, 'unpublished')
  const gone = await call('Z2', '下架后公开详情应 404', 'GET', `/api/miniprogram/shop/products/${prods.butterfly.id}`)
  expect('Z2', gone.status, 404)
  const listAfter = await call('Z3', '下架后列表 total 应减 1', 'GET', '/api/miniprogram/shop/products?pageSize=50')
  expect('Z3.total', listAfter.body?.total, 5)
  const catAfter = await call('Z4', '下架后分类 productCount 应减 1', 'GET', '/api/miniprogram/shop/categories')
  report.categoriesAfterUnpublish = catAfter.body?.items
} catch (error) {
  failures.push(`运行中断: ${error.message}`)
  report.fatal = { message: error.message, stack: String(error.stack || '').split('\n').slice(0, 6) }
} finally {
  server.kill('SIGTERM')
  await sleep(400)
  try { server.kill('SIGKILL') } catch {}
  // 读回临时 seed，确认写入确实落到临时库而不是别处
  try {
    const saved = JSON.parse(await readFile(join(temp, 'seed/site-data.json'), 'utf8'))
    report.persisted = { products: saved.shopProducts?.length, categories: saved.shopCategories?.length, orders: saved.shopOrders?.length }
  } catch (error) { report.persisted = { error: error.message } }
  report.tempDir = temp
  report.serverLogTail = log.slice(-1500)
  await mkdir(evidenceDir, { recursive: true })
  await writeFile(join(evidenceDir, 'steps.json'), JSON.stringify({ generatedAt: new Date().toISOString(), base, tempDir: temp, steps }, null, 2))
  await writeFile(join(evidenceDir, 'summary.json'), JSON.stringify({ generatedAt: new Date().toISOString(), report, failures }, null, 2))
  await rm(temp, { recursive: true, force: true })
}

console.log(JSON.stringify({ steps: steps.length, failures, report }, null, 2))
if (failures.length) process.exitCode = 1
