// 契约边界探测（只读诊断）：专门验证 docs/shop-commerce.md 里「写得像保证、实现可能不同」的条款。
// 运行：node diagnostics/shop-e2e/probe-contract.mjs
// 产出：diagnostics/shop-e2e/evidence/probe-summary.json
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
const assetDir = '/Users/mac-2312-r/workspace/wwwroot/M-Projects/SY/Lola-Rose-小程序设计稿/assets'
const SERVER_FILES = ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs']

const temp = await mkdtemp(join(tmpdir(), 'sy-shop-probe-'))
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
fixture.miniprogramUsers = [{ id: 'mpu-buyer1', openid: 'openid-buyer1-synthetic', nickname: '探针买家', phone: '+8613800138001', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }]
await writeFile(join(temp, 'seed/site-data.json'), JSON.stringify(fixture))

const listener = net.createServer()
await new Promise((r) => listener.listen(0, '127.0.0.1', r))
const port = listener.address().port
await new Promise((r) => listener.close(r))
const base = `http://127.0.0.1:${port}`
const password = '{{SECRET_psrhyc7l}}'
const tokenSecret = '{{SECRET_wviw6oke}}'
const server = spawn(process.execPath, ['server.mjs'], { cwd: temp, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), SY_STORAGE: 'json', SY_ADMIN_PASSWORD: password, SY_MINIPROGRAM_TOKEN_SECRET: tokenSecret }, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
server.stderr.on('data', (c) => { log += c })

async function waitForServer() {
  for (let i = 0; i < 150; i += 1) { try { if ((await fetch(`${base}/api/health`)).ok) return } catch {} await sleep(100) }
  throw new Error('server not ready: ' + log.slice(-600))
}
async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  const text = res.status === 204 ? '' : await res.text()
  let payload = null
  if (text) { try { payload = JSON.parse(text) } catch { payload = { raw: text.slice(0, 200) } } }
  return { status: res.status, body: payload }
}
function miniToken(userId) {
  const now = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: now, exp: now + 3600 })).toString('base64url')
  return `mpv1.${payload}.${createHmac('sha256', tokenSecret).update(payload).digest('base64url')}`
}

const out = {}
try {
  await waitForServer()
  const admin = (await call('POST', '/api/auth/login', { body: { password } })).body.token
  const buyer = miniToken('mpu-buyer1')
  const address = { name: '探针', phone: '+86 138-0013-8000', province: '广东省', city: '广州市', district: '天河区', detail: '测试路 1 号' }

  // 图片：只传一张，够用
  const buf = await readFile(join(assetDir, 'ivy-green.jpg'))
  const up = await call('POST', '/api/admin/upload-image', { token: admin, body: { data: `data:image/jpeg;base64,${buf.toString('base64')}`, prefix: 'probe', updateSettings: false } })
  const imgPath = up.body.path
  out.uploadResponse = up.body

  const catPub = await call('POST', '/api/admin/shop-categories', { token: admin, body: { name: '上架分类', sort: 1, status: 'published' } })
  const catHidden = await call('POST', '/api/admin/shop-categories', { token: admin, body: { name: '下架分类', sort: 2, status: 'unpublished' } })
  const mk = async (title, extra = {}) => (await call('POST', '/api/admin/shop-products', { token: admin, body: { title, priceCny: 100, images: [imgPath], stock: 5, status: 'published', sort: 1, categoryId: catPub.body.id, ...extra } })).body
  const pA = await mk('探针商品 A', { priceCny: 199, originalPriceCny: 99 })   // 划线价 < 售价，应被置 null
  const pHiddenCat = await mk('下架分类里的商品', { categoryId: catHidden.body.id })
  const pTie1 = await mk('同权重商品 1', { sort: 77 })
  const pTie2 = await mk('同权重商品 2', { sort: 77 })
  const pStock1 = await mk('库存探针', { stock: 1 })

  out.drawPriceSuppressed = { originalPriceCny: pA.originalPriceCny, priceCny: pA.priceCny, expectedNull: pA.originalPriceCny === null }

  // ① 图片「两种形态」：商品接口 vs 订单条目
  const prodDetail = await call('GET', `/api/miniprogram/shop/products/${pA.id}`)
  const order = await call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: pA.id, quantity: 1 }], address } })
  out.imageForms = {
    uploadResponsePath: up.body.path,
    uploadResponseUrl: up.body.url,
    productCoverImage: prodDetail.body.product.coverImage,
    productImages: prodDetail.body.product.images,
    orderItemCoverImage: order.body.order.items[0].coverImage,
    sameString: prodDetail.body.product.coverImage === order.body.order.items[0].coverImage,
  }

  // ② 赠言 / 备注长度上限（文档写 ≤200 / ≤500）
  const longNote = await call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: pTie1.id, quantity: 1 }], address, giftNote: '礼'.repeat(300), remark: '注'.repeat(800) } })
  out.textLengthLimits = {
    doc: 'giftNote ≤200 字、remark ≤500 字',
    status: longNote.status,
    giftNoteLength: longNote.body?.order?.giftNote?.length,
    remarkLength: longNote.body?.order?.remark?.length,
    capped: longNote.body?.order?.giftNote?.length <= 200 && longNote.body?.order?.remark?.length <= 500,
  }

  // ③ 「最多 20 种」：21 行但只有 2 种商品
  const dupLines = Array.from({ length: 21 }, (_, i) => ({ productId: i % 2 ? pTie1.id : pTie2.id, quantity: 1 }))
  const dupRes = await call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: dupLines, address } })
  out.mergeLimit = { doc: '同 productId 合并数量；最多 20 种', linesSent: 21, distinctKinds: 2, status: dupRes.status, code: dupRes.body?.code, error: dupRes.body?.error }

  // ④ 数量 1.9 是否按整数校验（文档：数量非 1–99 整数 → 报错）
  const frac = await call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: pTie2.id, quantity: 1.9 }], address } })
  out.fractionalQuantity = { doc: '数量非 1–99 整数 → SHOP_ORDER_INVALID_QUANTITY', status: frac.status, code: frac.body?.code, storedQuantity: frac.body?.order?.items?.[0]?.quantity, lineFen: frac.body?.order?.items?.[0]?.lineFen, priceFen: frac.body?.order?.items?.[0]?.priceFen }

  // ⑤ 分页参数边界：负数 / 0 / 小数
  const negPage = await call('GET', '/api/miniprogram/shop/products?page=-3&pageSize=-5')
  const zeroSize = await call('GET', '/api/miniprogram/shop/products?pageSize=0')
  const fracSize = await call('GET', '/api/miniprogram/shop/products?pageSize=2.9')
  out.paginationEdges = {
    doc: 'page 最小 1，非法/小于 1 收敛为 1；pageSize 0 或非法回落 10，>50 收敛 50',
    pageNeg3_pageSizeNeg5: { page: negPage.body.page, pageSize: negPage.body.pageSize, items: negPage.body.items.length },
    pageSize0: { pageSize: zeroSize.body.pageSize },
    pageSize2_9: { pageSize: fracSize.body.pageSize },
    beyondLastPage: null,
  }
  const beyond = await call('GET', '/api/miniprogram/shop/products?page=99&pageSize=10')
  out.paginationEdges.beyondLastPage = { status: beyond.status, page: beyond.body.page, items: beyond.body.items.length, total: beyond.body.total, hasMore: beyond.body.hasMore }

  // ⑥ 下架分类：其商品是否仍公开可见、仍可按该分类 id 筛选
  const hiddenDetail = await call('GET', `/api/miniprogram/shop/products/${pHiddenCat.id}`)
  const hiddenFilter = await call('GET', `/api/miniprogram/shop/products?categoryId=${catHidden.body.id}`)
  const catListAfter = await call('GET', '/api/miniprogram/shop/categories')
  out.unpublishedCategory = {
    doc: '只有上架分类下发小程序；商品只返回已上架',
    productDetailStatus: hiddenDetail.status,
    productTitle: hiddenDetail.body?.product?.title,
    filterByHiddenCategoryTotal: hiddenFilter.body?.total,
    hiddenCategoryInCategoryList: catListAfter.body.items.some((c) => c.id === catHidden.body.id),
    visibleInAllList: (await call('GET', '/api/miniprogram/shop/products?pageSize=50')).body.items.some((p) => p.id === pHiddenCat.id),
  }

  // ⑦ 排序稳定性：同权重商品
  const tieSort = await call('GET', '/api/miniprogram/shop/products?pageSize=50&sort=recommend')
  out.sortTies = { order: tieSort.body.items.filter((p) => [pTie1.id, pTie2.id].includes(p.id)).map((p) => ({ title: p.title, sort: p.sort })), tieBreak: 'createdAt 倒序（文档）' }

  // ⑧ 并发不超卖（文档承诺：库存 1 件 + 5 单并发只 1 单成功）
  const stockBefore = (await call('GET', `/api/miniprogram/shop/products/${pStock1.id}`)).body.product.stock
  const conc = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: pStock1.id, quantity: 1 }], address } })))
  out.concurrency = {
    doc: '库存 1 件 + 5 单并发只 1 单 201，其余 422 SHOP_ORDER_STOCK_INSUFFICIENT',
    stockBefore,
    statuses: conc.map((r) => r.status),
    codes: conc.map((r) => r.body?.code || 'ok'),
    success: conc.filter((r) => r.status === 201).length,
    stockAfter: (await call('GET', `/api/miniprogram/shop/products/${pStock1.id}`)).body.product.stock,
  }

  // ⑨ 后台订单条目字段（列表 vs 详情结构差异）
  const adminList = await call('GET', '/api/admin/shop-orders?pageSize=5', { token: admin })
  const first = adminList.body.items[0]
  const adminOne = await call('GET', `/api/admin/shop-orders/${first.id}`, { token: admin })
  out.adminShape = {
    listTopLevelKeys: Object.keys(adminList.body),
    listItemKeys: Object.keys(first),
    detailKeys: Object.keys(adminOne.body),
    detailIsObject: !Array.isArray(adminOne.body),
    countsIsGlobal: { counts: adminList.body.counts },
    statusFilteredCounts: (await call('GET', '/api/admin/shop-orders?status=cancelled', { token: admin })).body.counts,
  }

  // ⑩ 到店自提 / 零价商品 / 数量上限
  const pickup = await call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: pTie1.id, quantity: 1 }], address, delivery: 'pickup' } })
  out.deliveryPickup = { delivery: pickup.body?.order?.delivery, label: pickup.body?.order?.deliveryLabel }
  const zeroPrice = await mk('零价商品', { priceCny: 0 })
  const zeroOrder = await call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: zeroPrice.id, quantity: 1 }], address } })
  out.zeroPriceOrder = { status: zeroOrder.status, totalFen: zeroOrder.body?.order?.totalFen, totalCny: zeroOrder.body?.order?.totalCny }
  const tooMany = await call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: Array.from({ length: 21 }, (_, i) => ({ productId: i % 2 ? pTie1.id : pTie2.id, quantity: 1 })), address } })
  out.tooManyDistinct = { code: tooMany.body?.code }
  const q99 = await call('POST', '/api/miniprogram/shop/orders', { token: buyer, body: { items: [{ productId: pTie2.id, quantity: 99 }], address } })
  out.quantity99 = { status: q99.status, code: q99.body?.code, available: q99.body?.available }

  // ⑪ 商品接口是否暴露库存/销量：给设计稿字段缺口用
  out.productFieldsForGapCheck = Object.keys(prodDetail.body.product)
  out.summaryPayload = (await call('GET', '/api/miniprogram/shop/summary')).body
} catch (error) {
  out.fatal = { message: error.message, stack: String(error.stack || '').split('\n').slice(0, 5) }
} finally {
  server.kill('SIGTERM')
  await sleep(300)
  try { server.kill('SIGKILL') } catch {}
  out.tempDir = temp
  await mkdir(evidenceDir, { recursive: true })
  await writeFile(join(evidenceDir, 'probe-summary.json'), JSON.stringify({ generatedAt: new Date().toISOString(), ...out }, null, 2))
  await rm(temp, { recursive: true, force: true })
}
console.log(JSON.stringify(out, null, 2))
