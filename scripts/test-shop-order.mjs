// 回归：商品订单（下单 / 我的订单 / 库存扣减与回补 / 后台订单管理）。
// 运行：node scripts/test-shop-order.mjs
// 覆盖：
//   1. 金额服务端自算（前端传错价、传错总额都不生效）
//   2. 未登录 / 伪造令牌（小程序与后台两套鉴权）
//   3. 下架商品、不存在商品、库存不足、数量非法、地址缺失都不能下单，且不扣库存
//      —— 数量必须是正整数（1.9 不静默截断）；「最多 20 种」先合并再判种类，行数上限另算；
//         分类下架后其商品同样不可下单。
//   4. 并发下单不超卖（库存 1 件，5 单并发只允许 1 单成功）
//   5. 取消回补库存，且只回补一次（终态不可再改）
//   6. 只能看自己的订单（别人的订单返回 404，不出现在列表里）
//   7. 后台列表筛选（状态 / 时间 / 订单号 / 手机号）、分页、详情、状态流转留痕、后台备注
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, cp, mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import { createHmac } from 'node:crypto'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = resolve(new URL('..', import.meta.url).pathname)
// 依赖预检：新 clone / worktree 里往往没有 node_modules，symlink 到不存在的目标后
// server 起不来，只剩下看不出原因的「server not ready」。这里直接给出可操作的错误并退出。
// 不自动安装依赖，也不提交 node_modules。
try {
  await access(join(root, 'node_modules'))
} catch {
  console.error(`✗ 缺少依赖目录：${join(root, 'node_modules')}`)
  console.error('  请先在仓库根目录执行 `npm install` 后重跑本脚本（脚本不会自动安装依赖）。')
  process.exit(1)
}
const temp = await mkdtemp(join(tmpdir(), 'sy-shop-order-'))
const listener = net.createServer()
await new Promise((r) => listener.listen(0, '127.0.0.1', r))
const port = listener.address().port
await new Promise((r) => listener.close(r))
const base = `http://127.0.0.1:${port}`

await mkdir(join(temp, 'seed'), { recursive: true })
for (const file of ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs', 'planner-deposit.mjs']) {
  await cp(join(root, file), join(temp, file))
}
await symlink(join(root, 'node_modules'), join(temp, 'node_modules'), 'dir')

const fixture = syntheticContentFixture()
const stamp = '2026-01-01T00:00:00.000Z'
const product = (id, extra) => ({ id, title: `商品 ${id}`, subtitle: '', priceCny: 10, originalPriceCny: null, images: [`images/${id}.webp`], categoryId: '', stock: 5, status: 'published', sort: 1, detailSections: [], createdAt: stamp, updatedAt: stamp, ...extra })
fixture.shopCategories = [
  // 已下架分类：用来验证「商品可见性继承分类可见性」（其商品既不公开也不可下单）。
  { id: 'cat-off', name: '下架分类', sort: 1, status: 'unpublished', createdAt: stamp, updatedAt: stamp },
]
fixture.shopProducts = [
  // 用于并发下单：库存只有 1 件。
  product('prod-stock1', { title: '限量一件', priceCny: 88, stock: 1 }),
  // 用于金额自算：售价 129、划线价 199。
  product('prod-price', { title: '香氛蜡烛', priceCny: 129, originalPriceCny: 199, stock: 5 }),
  // 用于取消回补：库存 3。
  product('prod-restock', { title: '礼盒', priceCny: 50, stock: 3 }),
  // 库存为 0（仍上架，属于「缺货」）。
  product('prod-zero', { title: '缺货商品', priceCny: 20, stock: 0 }),
  // 已下架。
  product('prod-draft', { title: '下架商品', priceCny: 99, stock: 10, status: 'unpublished' }),
  // 属于已下架分类：商品本身上架，但不公开也不可下单。
  product('prod-off-cat', { title: '下架分类里的商品', priceCny: 30, categoryId: 'cat-off' }),
  // 用于「种类上限」：21 种不同商品才能构成超限。
  ...Array.from({ length: 21 }, (_, i) => product(`prod-kind-${i + 1}`, { title: `种类 ${i + 1}`, priceCny: 1, stock: 20, sort: 10 + i })),
]
fixture.shopOrders = []
fixture.miniprogramUsers = [
  { id: 'mpu-buyer1', openid: 'openid-buyer1', nickname: '买家一号', phone: '+8613800138001', createdAt: stamp, updatedAt: stamp },
  { id: 'mpu-buyer2', openid: 'openid-buyer2', nickname: '买家二号', phone: '+8613800138002', createdAt: stamp, updatedAt: stamp },
]
await writeFile(join(temp, 'seed/site-data.json'), JSON.stringify(fixture))

const password = 'shop-order-admin-pass'
const tokenSecret = 'test-shop-order-token-secret'
const server = spawn(process.execPath, ['server.mjs'], {
  cwd: temp,
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    PORT: String(port),
    SY_STORAGE: 'json',
    SY_ADMIN_PASSWORD: password,
    SY_MINIPROGRAM_TOKEN_SECRET: tokenSecret,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let log = ''
server.stderr.on('data', (c) => { log += c })
server.stdout.on('data', (c) => { log += c })

async function waitForServer() {
  for (let i = 0; i < 150; i += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) return } catch {}
    await sleep(100)
  }
  throw new Error('server not ready: ' + log.slice(-800))
}
async function json(path, options = {}, token) {
  const r = await fetch(base + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
  })
  const raw = r.status === 204 ? '' : await r.text()
  let body = null
  if (raw) { try { body = JSON.parse(raw) } catch { body = { raw } } }
  return { status: r.status, body }
}
function miniToken(userId) {
  const now = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: now, exp: now + 3600 })).toString('base64url')
  const signature = createHmac('sha256', tokenSecret).update(payload).digest('base64url')
  return `mpv1.${payload}.${signature}`
}
const address = { name: '张三', phone: '138 0013 8000', province: '广东省', city: '深圳市', district: '南山区', detail: '科技园 1 号 A 座 1001' }
const createOrder = (token, items, extra = {}) => json('/api/miniprogram/shop/orders', { method: 'POST', body: JSON.stringify({ items, address, delivery: 'express', ...extra }) }, token)

const summary = []
function pass(label, detail = '') { summary.push(`  ✓ ${label}${detail ? ` — ${detail}` : ''}`) }

try {
  await waitForServer()
  const buyer1 = miniToken('mpu-buyer1')
  const buyer2 = miniToken('mpu-buyer2')
  const forged = miniToken('mpu-does-not-exist')

  // ── 2) 未登录 / 伪造令牌 ────────────────────────────────────────────────
  const anonCreate = await createOrder(undefined, [{ productId: 'prod-price', quantity: 1 }])
  assert.equal(anonCreate.status, 401, '未登录下单必须 401')
  assert.equal(anonCreate.body.code, 'MINIPROGRAM_LOGIN_REQUIRED')
  const forgedCreate = await createOrder(forged, [{ productId: 'prod-price', quantity: 1 }])
  assert.equal(forgedCreate.status, 401, '令牌 sub 指向不存在的用户必须 401')
  const anonList = await json('/api/miniprogram/shop/orders')
  assert.equal(anonList.status, 401, '未登录看订单列表必须 401')
  const anonDetail = await json('/api/miniprogram/shop/orders/anything')
  assert.equal(anonDetail.status, 401, '未登录看订单详情必须 401')
  const afterAnon = await json('/api/admin/shop-orders', {}, (await json('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) })).body.token)
  assert.equal(afterAnon.status, 200)
  assert.equal(afterAnon.body.total, 0, '未登录/伪造令牌的下单请求不能留下任何订单')
  pass('未登录与伪造令牌被拒绝', `${anonCreate.status}/${forgedCreate.status}/401，且无订单写入`)

  // ── 3) 下单前校验（都不应扣库存、不应产生订单）────────────────────────
  const cases = [
    ['下架商品', [{ productId: 'prod-draft', quantity: 1 }], 'SHOP_PRODUCT_NOT_FOUND'],
    ['不存在商品', [{ productId: 'prod-nope', quantity: 1 }], 'SHOP_PRODUCT_NOT_FOUND'],
    ['库存为 0', [{ productId: 'prod-zero', quantity: 1 }], 'SHOP_ORDER_STOCK_INSUFFICIENT'],
    ['库存不足（要 3 只有 1）', [{ productId: 'prod-stock1', quantity: 3 }], 'SHOP_ORDER_STOCK_INSUFFICIENT'],
    ['数量为 0', [{ productId: 'prod-price', quantity: 0 }], 'SHOP_ORDER_INVALID_QUANTITY'],
    ['数量超上限', [{ productId: 'prod-price', quantity: 100 }], 'SHOP_ORDER_INVALID_QUANTITY'],
    ['空购物车', [], 'SHOP_ORDER_EMPTY'],
  ]
  for (const [label, items, code] of cases) {
    const result = await createOrder(buyer1, items)
    assert.equal(result.status, 422, `${label} 必须 422，实际 ${result.status} ${JSON.stringify(result.body)}`)
    assert.equal(result.body.code, code, `${label} 错误码应为 ${code}，实际 ${result.body.code}`)
  }
  const badAddress = await createOrder(buyer1, [{ productId: 'prod-price', quantity: 1 }], { address: { name: '', phone: '', detail: '' } })
  assert.equal(badAddress.status, 422)
  assert.equal(badAddress.body.code, 'SHOP_ORDER_INVALID_ADDRESS')
  // 校验失败一律不扣库存。
  const stockedAfterFailures = (await json('/api/miniprogram/shop/products/prod-stock1')).body.product
  assert.equal(stockedAfterFailures.stock, 1, '下单校验失败不能扣库存')
  assert.equal(stockedAfterFailures.inStock, true)
  pass('下架 / 不存在 / 缺货 / 库存不足 / 数量非法 / 空车 / 地址缺失均被拒绝', '7+1 个用例全为 422 且库存未变')

  // ── 3b) 数量必须是正整数：非整数 / 脏字符串 / 布尔一律 422（不静默截断，也不扣库存）──
  const fractional = await createOrder(buyer1, [{ productId: 'prod-price', quantity: 1.9 }])
  assert.equal(fractional.status, 422, `quantity:1.9 必须 422（不能截断成 1 件），实际 ${fractional.status} ${JSON.stringify(fractional.body)}`)
  assert.equal(fractional.body.code, 'SHOP_ORDER_INVALID_QUANTITY')
  assert.equal(fractional.body.productId, 'prod-price', '数量非法时应回带 productId 便于前端定位')
  for (const [label, value] of [['2.5', 2.5], ['"2abc"', '2abc'], ['"1.9"', '1.9'], ['true', true], ['null', null]]) {
    const dirty = await createOrder(buyer1, [{ productId: 'prod-price', quantity: value }])
    assert.equal(dirty.status, 422, `quantity=${label} 必须 422，实际 ${dirty.status} ${JSON.stringify(dirty.body)}`)
    assert.equal(dirty.body.code, 'SHOP_ORDER_INVALID_QUANTITY', `quantity=${label} 的错误码`)
  }
  const stockAfterBadQuantity = (await json('/api/miniprogram/shop/products/prod-price')).body.product.stock
  assert.equal(stockAfterBadQuantity, 5, '被拒绝的数量不得扣库存（也不能按截断后的值扣）')
  // 纯数字字符串是合法的（小程序表单容易传 "3"），并严格按 3 件计价。
  const stringQuantity = await createOrder(buyer1, [{ productId: 'prod-kind-1', quantity: '3' }])
  assert.equal(stringQuantity.status, 201, `quantity:"3" 应被接受，实际 ${stringQuantity.status} ${JSON.stringify(stringQuantity.body)}`)
  assert.equal(stringQuantity.body.order.items[0].quantity, 3)
  assert.equal(stringQuantity.body.order.items[0].lineFen, 300)
  assert.equal(stringQuantity.body.order.items[0].lineCny, 3, '行小计要同时给分与元（三口径对齐）')
  pass('数量必须是正整数', '1.9 / 2.5 / "2abc" / "1.9" / true / null 全 422 且库存不变；"3" 按 3 件成交')

  // ── 3c) 「最多 20 种」：先按 productId 合并，再判种类数；行数上限另有限制与独立错误码 ──
  const mergedLines = await createOrder(buyer1, Array.from({ length: 21 }, (_, i) => ({ productId: i % 2 ? 'prod-kind-1' : 'prod-kind-2', quantity: 1 })))
  assert.equal(mergedLines.status, 201, `21 行但只有 2 种商品必须 201，实际 ${mergedLines.status} ${JSON.stringify(mergedLines.body)}`)
  assert.equal(mergedLines.body.order.items.length, 2, '同一商品的多行必须合并成一条明细')
  assert.deepEqual(mergedLines.body.order.items.map((item) => item.productId), ['prod-kind-2', 'prod-kind-1'])
  assert.deepEqual(mergedLines.body.order.items.map((item) => item.quantity), [11, 10], '合并后数量应是 11 与 10')
  assert.equal(mergedLines.body.order.totalFen, 21 * 100, '合并后金额按总件数计算')
  const tooManyKinds = await createOrder(buyer1, Array.from({ length: 21 }, (_, i) => ({ productId: `prod-kind-${i + 1}`, quantity: 1 })))
  assert.equal(tooManyKinds.status, 422, '21 种不同商品必须 422')
  assert.equal(tooManyKinds.body.code, 'SHOP_ORDER_TOO_MANY_ITEMS')
  assert.match(tooManyKinds.body.error, /20 种商品/, '文案必须写「种」（与判定一致），不能写「行」')
  const tooManyLines = await createOrder(buyer1, Array.from({ length: 120 }, (_, i) => ({ productId: i % 2 ? 'prod-kind-1' : 'prod-kind-2', quantity: 1 })))
  assert.equal(tooManyLines.status, 422, '120 行明细必须 422')
  assert.equal(tooManyLines.body.code, 'SHOP_ORDER_TOO_MANY_LINES', '行数上限必须有自己的错误码，不能复用「种类」的')
  assert.match(tooManyLines.body.error, /100 行/, '行数上限的文案要说清是「行」')
  pass('「20 种」按种类判、行数另有上限', '21 行/2 种→201 合并为 11+10；21 种→422 种类；120 行→422 行数')

  // ── 3d) 分类下架 ⇒ 其商品不可下单（否则会出现顾客看不到却能提交的孤儿商品）──
  const orphanOrder = await createOrder(buyer1, [{ productId: 'prod-off-cat', quantity: 1 }])
  assert.equal(orphanOrder.status, 422, '所属分类已下架的商品不能下单')
  assert.equal(orphanOrder.body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal(orphanOrder.body.productId, 'prod-off-cat')
  pass('分类下架的商品不可下单', '422 SHOP_PRODUCT_NOT_FOUND，与下架商品一致')

  // ── 1) 金额一律服务端自算 ────────────────────────────────────────────────
  const priceOrder = await createOrder(buyer1, [{ productId: 'prod-price', quantity: 2 }], {
    // 故意塞入伪造金额字段：必须全部被忽略。
    priceFen: 1, totalFen: 1, totalCny: 0.01, originalTotalFen: 1,
  })
  assert.equal(priceOrder.status, 201, `正常下单必须 201，实际 ${priceOrder.status} ${JSON.stringify(priceOrder.body)}`)
  const order = priceOrder.body.order
  assert.equal(order.status, 'pending_confirm', '新订单状态必须是 pending_confirm（客服线下确认付款）')
  assert.equal(order.items.length, 1)
  assert.equal(order.items[0].priceCny, 129, '单价必须取服务端商品价（129），不采信前端')
  assert.equal(order.items[0].priceFen, 12900)
  assert.equal(order.items[0].quantity, 2)
  assert.equal(order.totalFen, 25800, '总额必须服务端重算 = 12900 × 2')
  assert.equal(order.totalCny, 258)
  assert.equal(order.originalTotalFen, 39800, '划线价汇总必须是 19900 × 2')
  assert.equal(order.items[0].originalPriceFen, 19900)
  assert.match(order.orderNo, /^SO\d{18}$/, `订单号应是可读格式 SO+18 位数字，实际 ${order.orderNo}`)
  assert.deepEqual(order.address, { name: '张三', phone: '13800138000', province: '广东省', city: '深圳市', district: '南山区', detail: '科技园 1 号 A 座 1001' }, '收货信息应做快照并清掉手机号空格')
  assert.equal(order.giftNote, '')
  // 库存 5 → 3
  const afterPrice = (await json('/api/miniprogram/shop/products/prod-price')).body.product
  assert.equal(afterPrice.stock, 3, '下单成功应扣减库存 5 → 3')
  pass('金额服务端自算', `前端传 totalFen=1 / priceCny=0.01 被忽略，实际 totalFen=${order.totalFen}，谎价无效`)

  // ── 4) 并发不超卖：库存 1，5 单并发 ────────────────────────────────────
  const burst = await Promise.all(Array.from({ length: 5 }, () => createOrder(buyer1, [{ productId: 'prod-stock1', quantity: 1 }])))
  const succeeded = burst.filter((r) => r.status === 201)
  const oversold = burst.filter((r) => r.status === 422 && r.body.code === 'SHOP_ORDER_STOCK_INSUFFICIENT')
  const unexpected = burst.filter((r) => r.status !== 201 && !(r.status === 422 && r.body.code === 'SHOP_ORDER_STOCK_INSUFFICIENT'))
  console.log(`  并发结果：201×${succeeded.length} / 422库存不足×${oversold.length}${unexpected.length ? ` / 其它×${unexpected.length}` : ''}`)
  assert.equal(unexpected.length, 0, `并发下单出现非预期响应：${JSON.stringify(unexpected.map((r) => [r.status, r.body?.code]))}`)
  assert.equal(succeeded.length, 1, `库存 1 件并发 5 单必须只成功 1 单，实际 ${succeeded.length} 单`)
  assert.equal(oversold.length, 4, `其余 4 单必须是库存不足，实际 ${oversold.length} 单`)
  const burntStock = (await json('/api/miniprogram/shop/products/prod-stock1')).body.product
  assert.equal(burntStock.stock, 0, '并发生效后库存必须正好为 0，不能为负')
  assert.equal(burntStock.inStock, false)
  const stockOneOrders = (await json('/api/miniprogram/shop/orders?pageSize=50', {}, buyer1)).body.items.filter((row) => row.items.some((item) => item.productId === 'prod-stock1'))
  assert.equal(stockOneOrders.length, 1, '并发下也只能生成 1 张库存 1 件的订单')
  pass('并发不超卖', '库存 1 + 5 并发 → 201×1、库存不足×4，库存落 0 不为负')

  // ── 6) 只能看自己的订单 ─────────────────────────────────────────────────
  const list2 = await json('/api/miniprogram/shop/orders', {}, buyer2)
  assert.equal(list2.status, 200)
  assert.equal(list2.body.total, 0, '别人的订单不应出现在我的列表里')
  const peek = await json(`/api/miniprogram/shop/orders/${encodeURIComponent(order.id)}`, {}, buyer2)
  assert.equal(peek.status, 404, '看别人的订单必须 404')
  assert.equal(peek.body.code, 'SHOP_ORDER_NOT_FOUND')
  const mine = await json(`/api/miniprogram/shop/orders/${encodeURIComponent(order.id)}`, {}, buyer1)
  assert.equal(mine.status, 200, '看自己的订单必须 200')
  assert.equal(mine.body.order.id, order.id)
  assert.equal(mine.body.order.orderNo, order.orderNo)
  assert.equal(mine.body.order.openid, undefined, '小程序响应不能下发 openid')
  pass('只能看自己的订单', '买家二号看买家一号的订单 404，自己的 200')

  // 小程序列表分页
  const paged = await json('/api/miniprogram/shop/orders?page=1&pageSize=1', {}, buyer1)
  assert.equal(paged.status, 200)
  assert.equal(paged.body.pageSize, 1)
  assert.equal(paged.body.items.length, 1)
  assert.ok(paged.body.total >= 2, '买家一号应有多张订单')
  assert.equal(paged.body.hasMore, true)
  // 订单列表与商品列表用同一套参数收敛规则：非整数 / 负数回落默认 10，不截断。
  for (const [label, query] of [['pageSize=-5', 'pageSize=-5'], ['pageSize=2.9', 'pageSize=2.9'], ['pageSize=abc', 'pageSize=abc'], ['page=-3', 'page=-3'], ['page=2.9', 'page=2.9']]) {
    const odd = await json(`/api/miniprogram/shop/orders?${query}`, {}, buyer1)
    assert.equal(odd.status, 200, `${label} 应正常 200`)
    assert.equal(odd.body.pageSize, 10, `${label} 的 pageSize 应回落为 10，实际 ${odd.body.pageSize}`)
    assert.equal(odd.body.page, 1, `${label} 的 page 应收敛为 1，实际 ${odd.body.page}`)
  }
  const oversized = await json('/api/miniprogram/shop/orders?pageSize=999', {}, buyer1)
  assert.equal(oversized.body.pageSize, 50, 'pageSize 超过上限收敛为 50')
  pass('我的订单分页', `total=${paged.body.total}, pageSize=1, hasMore=${paged.body.hasMore}；非法 pageSize 回落 10`)

  // ── 5) 取消回补库存 ─────────────────────────────────────────────────────
  const restockOrder = await createOrder(buyer1, [{ productId: 'prod-restock', quantity: 2 }])
  assert.equal(restockOrder.status, 201)
  const restockId = restockOrder.body.order.id
  const beforeCancel = (await json('/api/miniprogram/shop/products/prod-restock')).body.product
  assert.equal(beforeCancel.stock, 1, '礼盒下单 2 件后应从 3 降到 1')

  const adminToken = (await json('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) })).body.token
  // ── 7) 后台鉴权 ─────────────────────────────────────────────────────────
  for (const [method, path, payload] of [
    ['GET', '/api/admin/shop-orders', undefined],
    ['GET', `/api/admin/shop-orders/${encodeURIComponent(restockId)}`, undefined],
    ['PATCH', `/api/admin/shop-orders/${encodeURIComponent(restockId)}`, { status: 'confirmed' }],
  ]) {
    const anonymous = await json(path, { method, body: payload ? JSON.stringify(payload) : undefined })
    assert.equal(anonymous.status, 401, `${method} ${path} 无令牌必须 401`)
    const withForged = await json(path, { method, body: payload ? JSON.stringify(payload) : undefined }, 'forged-admin-token')
    assert.equal(withForged.status, 401, `${method} ${path} 伪造令牌必须 401`)
  }
  // 伪造令牌那次 PATCH 不能改状态。
  const untouched = await json(`/api/admin/shop-orders/${encodeURIComponent(restockId)}`, {}, adminToken)
  assert.equal(untouched.status, 200)
  assert.equal(untouched.body.status, 'pending_confirm', '未授权 PATCH 不能改动订单状态')
  pass('后台订单接口鉴权', 'GET 列表 / GET 详情 / PATCH 状态：无令牌与伪造令牌都 401，且未落写')

  const cancelled = await json(`/api/admin/shop-orders/${encodeURIComponent(restockId)}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled', adminNote: '客户电话取消' }) }, adminToken)
  assert.equal(cancelled.status, 200, `取消必须 200，实际 ${cancelled.status} ${JSON.stringify(cancelled.body)}`)
  assert.equal(cancelled.body.status, 'cancelled')
  assert.equal(cancelled.body.cancelReason, '客户电话取消')
  const historyAfterCancel = cancelled.body.statusHistory
  assert.equal(historyAfterCancel.length, 2, '状态流转记录应为「下单 + 取消」两条')
  assert.equal(historyAfterCancel[1].status, 'cancelled')
  assert.equal(historyAfterCancel[1].actorType, 'admin')
  assert.equal(historyAfterCancel[1].actorName, '后台管理员')
  assert.equal(historyAfterCancel[1].note, '客户电话取消')
  assert.ok(historyAfterCancel[1].at, '流转记录必须带时间')
  const afterCancel = (await json('/api/miniprogram/shop/products/prod-restock')).body.product
  assert.equal(afterCancel.stock, 3, '取消后库存必须回补 1 → 3')
  assert.equal(afterCancel.inStock, true)
  // 终态不可再改，也不能二次回补。
  const cancelAgain = await json(`/api/admin/shop-orders/${encodeURIComponent(restockId)}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) }, adminToken)
  assert.equal(cancelAgain.status, 422, '已取消订单不能再次取消')
  assert.equal(cancelAgain.body.code, 'SHOP_ORDER_STATUS_INVALID')
  const stockStillThree = (await json('/api/miniprogram/shop/products/prod-restock')).body.product
  assert.equal(stockStillThree.stock, 3, '重复取消不能二次回补库存')
  pass('取消回补库存', '3 →(下单 2)→ 1 →(取消)→ 3，重复取消 422 且不再回补')

  // ── 7) 状态流转顺序 ────────────────────────────────────────────────────
  const flowOrder = (await createOrder(buyer1, [{ productId: 'prod-price', quantity: 1 }])).body.order
  const skip = await json(`/api/admin/shop-orders/${encodeURIComponent(flowOrder.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'shipped' }) }, adminToken)
  assert.equal(skip.status, 422, '待确认不能直接跳到已发货')
  assert.equal(skip.body.code, 'SHOP_ORDER_STATUS_INVALID')
  assert.deepEqual(skip.body.allowedNextStatuses, ['confirmed', 'cancelled'], '应告知允许的下一步')
  for (const next of ['confirmed', 'shipped', 'completed']) {
    const step = await json(`/api/admin/shop-orders/${encodeURIComponent(flowOrder.id)}`, { method: 'PATCH', body: JSON.stringify({ status: next }) }, adminToken)
    assert.equal(step.status, 200, `待确认 → ${next} 必须成功`)
    assert.equal(step.body.status, next)
  }
  const afterComplete = await json(`/api/admin/shop-orders/${encodeURIComponent(flowOrder.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) }, adminToken)
  assert.equal(afterComplete.status, 422, '已完成订单不能取消')
  const flowDetail = await json(`/api/admin/shop-orders/${encodeURIComponent(flowOrder.id)}`, {}, adminToken)
  assert.deepEqual(flowDetail.body.statusHistory.map((row) => row.status), ['pending_confirm', 'confirmed', 'shipped', 'completed'], '完整流转记录应被保留')
  assert.deepEqual(flowDetail.body.allowedNextStatuses, [], '终态没有下一步')
  pass('状态流转校验', '待确认→已发货被拒（422 并给出允许项）；待确认→已确认→已发货→已完成全程留痕')

  // ── 7) 后台备注（不改状态也要留痕）──────────────────────────────────────
  const remarkOnly = await json(`/api/admin/shop-orders/${encodeURIComponent(flowOrder.id)}`, { method: 'PATCH', body: JSON.stringify({ adminNote: '客户想要顺丰' }) }, adminToken)
  assert.equal(remarkOnly.status, 200, '只写后台备注也必须成功')
  assert.equal(remarkOnly.body.status, 'completed', '只写备注不能改变状态')
  assert.equal(remarkOnly.body.adminNote, '客户想要顺丰')
  assert.equal(remarkOnly.body.adminRemarks.length, 1)
  assert.equal(remarkOnly.body.adminRemarks[0].by, '后台管理员')
  assert.ok(remarkOnly.body.adminRemarks[0].at)
  const remarkHistory = remarkOnly.body.statusHistory.at(-1)
  assert.equal(remarkHistory.status, 'completed', '备注不应伪造新状态')
  assert.match(remarkHistory.note, /后台备注：客户想要顺丰/)
  const nothing = await json(`/api/admin/shop-orders/${encodeURIComponent(flowOrder.id)}`, { method: 'PATCH', body: JSON.stringify({}) }, adminToken)
  assert.equal(nothing.status, 422, '空 PATCH 必须 422')
  assert.equal(nothing.body.code, 'SHOP_ORDER_NOTHING_TO_UPDATE')
  pass('后台备注留痕', '仅备注不改状态，adminRemarks 与流转记录都记到「后台管理员」')

  // ── 7) 后台列表：状态 / 时间 / 订单号 / 手机号 / 分页 ────────────────────
  const all = await json('/api/admin/shop-orders?pageSize=100', {}, adminToken)
  assert.equal(all.status, 200)
  const allTotal = all.body.total
  assert.ok(allTotal >= 4, `后台列表应能看到全部订单，实际 ${allTotal}`)
  for (const key of ['all', 'pending_confirm', 'confirmed', 'shipped', 'completed', 'cancelled']) {
    assert.equal(typeof all.body.counts[key], 'number', `counts 缺少 ${key}`)
  }
  assert.equal(all.body.counts.all, allTotal, 'counts.all 应等于总数')
  assert.equal(all.body.counts.cancelled, 1, '已取消应有 1 单')

  const byStatus = await json('/api/admin/shop-orders?status=cancelled&pageSize=100', {}, adminToken)
  assert.equal(byStatus.status, 200)
  assert.equal(byStatus.body.total, 1)
  assert.ok(byStatus.body.items.every((row) => row.status === 'cancelled'))
  const badStatus = await json('/api/admin/shop-orders?status=not-a-status', {}, adminToken)
  assert.equal(badStatus.body.status, '', '非法状态应被收敛为空（不过滤）')
  assert.equal(badStatus.body.total, allTotal)

  const byOrderNo = await json(`/api/admin/shop-orders?q=${encodeURIComponent(flowOrder.orderNo)}`, {}, adminToken)
  assert.equal(byOrderNo.body.total, 1, '按订单号应能精确找到 1 单')
  assert.equal(byOrderNo.body.items[0].id, flowOrder.id)
  const byPhone = await json(`/api/admin/shop-orders?q=${encodeURIComponent('13800138000')}`, {}, adminToken)
  assert.ok(byPhone.body.total >= 1, '按收货手机号应能筛出订单')
  assert.equal(byPhone.body.total, allTotal, '同一收货手机号下应有全部订单')
  const byBuyerPhone = await json(`/api/admin/shop-orders?q=${encodeURIComponent('13800138002')}`, {}, adminToken)
  assert.equal(byBuyerPhone.body.total, 0, '买家二号的手机号没有订单')

  const today = new Date().toISOString().slice(0, 10)
  const byToday = await json(`/api/admin/shop-orders?from=${today}&to=${today}&pageSize=100`, {}, adminToken)
  assert.equal(byToday.body.total, allTotal, '当天时间范围应包含全部订单（to 按整天计）')
  const byOldDay = await json('/api/admin/shop-orders?from=2020-01-01&to=2020-01-02', {}, adminToken)
  assert.equal(byOldDay.body.total, 0, '历史时间范围不应命中今天下的单')

  const page1 = await json('/api/admin/shop-orders?page=1&pageSize=2', {}, adminToken)
  assert.equal(page1.body.items.length, 2)
  assert.equal(page1.body.total, allTotal)
  assert.equal(page1.body.hasMore, true)
  const lastPage = await json(`/api/admin/shop-orders?page=${Math.ceil(allTotal / 2)}&pageSize=2`, {}, adminToken)
  assert.equal(lastPage.body.hasMore, false)
  // 后台详情带买家信息 / 商品清单 / 金额 / 收货信息
  const detail = await json(`/api/admin/shop-orders/${encodeURIComponent(order.id)}`, {}, adminToken)
  assert.equal(detail.status, 200)
  assert.equal(detail.body.buyer.nickname, '买家一号')
  assert.equal(detail.body.buyer.phone, '+8613800138001', '后台需要可拨打的完整手机号')
  assert.equal(detail.body.buyer.phoneMasked, '+86****8001')
  assert.equal(detail.body.items[0].title, '香氛蜡烛')
  assert.equal(detail.body.totalFen, 25800)
  assert.equal(detail.body.address.name, '张三')
  const missing = await json('/api/admin/shop-orders/shop-order-does-not-exist', {}, adminToken)
  assert.equal(missing.status, 404, '不存在的订单 404')
  assert.equal(missing.body.code, 'SHOP_ORDER_NOT_FOUND')
  pass('后台列表与详情', `状态/时间/订单号/手机号筛选与分页可用；counts=${JSON.stringify(all.body.counts)}`)
} catch (error) {
  console.error('\n✗ 失败：', error.message)
  if (log) console.error('--- server log tail ---\n' + log.slice(-2500))
  server.kill('SIGKILL')
  process.exitCode = 1
} finally {
  if (!process.exitCode) {
    console.log('\n商品订单回归通过：')
    console.log(summary.join('\n'))
    server.kill('SIGKILL')
  }
}
