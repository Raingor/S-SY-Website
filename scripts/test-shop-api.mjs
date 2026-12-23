// 回归：商品售卖（shop）后台 CRUD 与小程序只读契约。
// 运行：node scripts/test-shop-api.mjs
// 覆盖：上架过滤、分页、详情取不到下架商品、后台写接口鉴权，以及价格/库存/分类派生字段。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = resolve(new URL('..', import.meta.url).pathname)
const temp = await mkdtemp(join(tmpdir(), 'sy-shop-api-'))
const listener = net.createServer()
await new Promise((r) => listener.listen(0, '127.0.0.1', r))
const port = listener.address().port
await new Promise((r) => listener.close(r))
const base = `http://127.0.0.1:${port}`

await mkdir(join(temp, 'seed'), { recursive: true })
for (const file of ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs', 'planner-deposit.mjs']) await cp(join(root, file), join(temp, file))
await symlink(join(root, 'node_modules'), join(temp, 'node_modules'), 'dir')

const fixture = syntheticContentFixture()
const stamp = '2026-01-0{n}T00:00:00.000Z'
fixture.shopCategories = [
  { id: 'cat-perfume', name: '香氛', sort: 1, status: 'published', createdAt: stamp.replace('{n}', '1'), updatedAt: stamp.replace('{n}', '1') },
  { id: 'cat-hidden', name: '停售分类', sort: 2, status: 'unpublished', createdAt: stamp.replace('{n}', '2'), updatedAt: stamp.replace('{n}', '2') },
]
// 5 上架 + 2 下架：分页与上架过滤都要能从这份数据上区分出来。
fixture.shopProducts = [
  { id: 'prod-a', title: '商品 A', subtitle: '副标题 A', priceCny: 129, originalPriceCny: 199, images: ['images/prod-a.webp', 'images/prod-a-2.webp'], categoryId: 'cat-perfume', stock: 3, status: 'published', sort: 1, detailSections: [{ image: '', html: '<p>详情 A</p>' }], createdAt: stamp.replace('{n}', '1'), updatedAt: stamp.replace('{n}', '1') },
  { id: 'prod-b', title: '商品 B', priceCny: 59.9, originalPriceCny: 39.9, images: ['images/prod-b.webp'], categoryId: 'cat-perfume', stock: 0, status: 'published', sort: 2, detailSections: [], createdAt: stamp.replace('{n}', '2'), updatedAt: stamp.replace('{n}', '2') },
  { id: 'prod-c', title: '商品 C', priceCny: 388, images: ['images/prod-c.webp'], categoryId: '', stock: 10, status: 'published', sort: 3, detailSections: [], createdAt: stamp.replace('{n}', '3'), updatedAt: stamp.replace('{n}', '3') },
  { id: 'prod-d', title: '商品 D', priceCny: 10, images: ['images/prod-d.webp'], categoryId: 'cat-hidden', stock: 1, status: 'published', sort: 4, detailSections: [], createdAt: stamp.replace('{n}', '4'), updatedAt: stamp.replace('{n}', '4') },
  { id: 'prod-e', title: '商品 E', priceCny: 1168, images: ['images/prod-e.webp'], categoryId: 'cat-perfume', stock: 2, status: 'published', sort: 5, detailSections: [], createdAt: stamp.replace('{n}', '5'), updatedAt: stamp.replace('{n}', '5') },
  { id: 'prod-draft', title: '下架商品', priceCny: 88, images: ['images/prod-draft.webp'], categoryId: 'cat-perfume', stock: 5, status: 'unpublished', sort: 6, detailSections: [], createdAt: stamp.replace('{n}', '6'), updatedAt: stamp.replace('{n}', '6') },
  { id: 'prod-draft-2', title: '另一个下架商品', priceCny: 99, images: ['images/prod-draft-2.webp'], categoryId: '', stock: 0, status: 'unpublished', sort: 7, detailSections: [], createdAt: stamp.replace('{n}', '7'), updatedAt: stamp.replace('{n}', '7') },
]
await writeFile(join(temp, 'seed/site-data.json'), JSON.stringify(fixture))

const password = '{{SECRET_bltmqvjs}}'
const server = spawn(process.execPath, ['server.mjs'], { cwd: temp, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), SY_STORAGE: 'json', SY_ADMIN_PASSWORD: password }, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
server.stderr.on('data', (c) => { log += c })
async function waitForServer() {
  for (let i = 0; i < 100; i += 1) { try { if ((await fetch(`${base}/api/health`)).ok) return } catch {} await sleep(100) }
  throw new Error('server not ready: ' + log.slice(-600))
}
async function json(path, options = {}, token) {
  const r = await fetch(base + path, { ...options, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } })
  const raw = r.status === 204 ? '' : await r.text()
  let body = null
  if (raw) { try { body = JSON.parse(raw) } catch { body = { raw } } }
  return { status: r.status, body }
}
try {
  await waitForServer()

  // ── 4) 后台写接口鉴权：没有令牌、伪造令牌都必须 401，且不写入数据。
  for (const [method, path, payload] of [
    ['GET', '/api/admin/shop-products', undefined],
    ['POST', '/api/admin/shop-products', { title: '未授权新增', priceCny: 1, images: ['images/x.webp'] }],
    ['PATCH', '/api/admin/shop-products/prod-a', { status: 'unpublished' }],
    ['DELETE', '/api/admin/shop-products/prod-a', undefined],
    ['GET', '/api/admin/shop-categories', undefined],
    ['POST', '/api/admin/shop-categories', { name: '未授权分类' }],
  ]) {
    const anonymous = await json(path, { method, body: payload ? JSON.stringify(payload) : undefined })
    assert.equal(anonymous.status, 401, `${method} ${path} 无令牌必须 401`)
    const forged = await json(path, { method, body: payload ? JSON.stringify(payload) : undefined }, 'forged-token')
    assert.equal(forged.status, 401, `${method} ${path} 伪造令牌必须 401`)
  }

  const session = await json('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) })
  assert.equal(session.status, 200)
  const token = session.body.token

  // 鉴权失败没有留下任何写入。
  const afterAuthProbe = await json('/api/admin/shop-products', {}, token)
  assert.equal(afterAuthProbe.status, 200)
  assert.equal(afterAuthProbe.body.length, 7, '401 请求不得新增商品')
  assert.equal(await json('/api/miniprogram/shop/products/prod-a').then((r) => r.status), 200, '401 的 PATCH 不得把商品下架')

  // ── 后台列表：包含草稿，按 sort 升序。
  assert.deepEqual(afterAuthProbe.body.map((item) => item.id), ['prod-a', 'prod-b', 'prod-c', 'prod-d', 'prod-e', 'prod-draft', 'prod-draft-2'])

  // ── 1) 上架过滤：公开列表与详情都只见已上架商品。
  const list = await json('/api/miniprogram/shop/products')
  assert.equal(list.status, 200)
  assert.equal(list.body.total, 5, '只统计已上架商品')
  assert.deepEqual(list.body.items.map((item) => item.id), ['prod-a', 'prod-b', 'prod-c', 'prod-d', 'prod-e'])
  assert.equal(list.body.items.some((item) => item.status === 'unpublished' || item.id.startsWith('prod-draft')), false)
  assert.equal(list.body.page, 1)
  assert.equal(list.body.pageSize, 10)
  assert.equal(list.body.hasMore, false)
  assert.equal(list.body.sort, 'recommend')

  // ── 价格口径：元为源头，分由服务端下发（前端不需要自己换算）。
  const first = list.body.items[0]
  assert.equal(first.title, '商品 A')
  assert.equal(first.subtitle, '副标题 A')
  assert.equal(first.priceCny, 129)
  assert.equal(first.priceFen, 12900)
  assert.equal(first.originalPriceCny, 199)
  assert.equal(first.originalPriceFen, 19900)
  assert.equal(first.inStock, true)
  assert.equal(first.stock, 3)
  assert.deepEqual(first.images, ['./images/prod-a.webp', './images/prod-a-2.webp'])
  assert.equal(first.coverImage, './images/prod-a.webp', '第一张主图即列表封面')
  assert.equal(first.detailHtml, '<p>详情 A</p>')
  assert.equal(first.detailSections.length, 1)
  // 划线价低于售价时不作为划线价下发。
  const second = list.body.items[1]
  assert.equal(second.priceCny, 59.9)
  assert.equal(second.priceFen, 5990)
  assert.equal(second.originalPriceCny, null)
  assert.equal(second.originalPriceFen, null)
  assert.equal(second.inStock, false, '库存 0 即缺货，但仍可上架展示')

  // ── 2) 分页：page / pageSize / total / hasMore，越界参数被收敛。
  const page1 = await json('/api/miniprogram/shop/products?page=1&pageSize=2')
  assert.deepEqual(page1.body.items.map((item) => item.id), ['prod-a', 'prod-b'])
  assert.equal(page1.body.total, 5)
  assert.equal(page1.body.pageSize, 2)
  assert.equal(page1.body.hasMore, true)
  const page3 = await json('/api/miniprogram/shop/products?page=3&pageSize=2')
  assert.deepEqual(page3.body.items.map((item) => item.id), ['prod-e'])
  assert.equal(page3.body.hasMore, false)
  const pageBeyond = await json('/api/miniprogram/shop/products?page=99&pageSize=2')
  assert.deepEqual(pageBeyond.body.items, [])
  assert.equal(pageBeyond.body.total, 5)
  const clampedLow = await json('/api/miniprogram/shop/products?page=0&pageSize=0')
  assert.equal(clampedLow.body.page, 1, 'page=0 收敛为第 1 页')
  assert.equal(clampedLow.body.pageSize, 10, 'pageSize=0 回落为默认 10')
  const clampedHigh = await json('/api/miniprogram/shop/products?pageSize=999')
  assert.equal(clampedHigh.body.pageSize, 50)

  // 排序参数：非法值回落到 recommend。
  const priceAsc = await json('/api/miniprogram/shop/products?sort=price-asc&pageSize=5')
  assert.deepEqual(priceAsc.body.items.map((item) => item.id), ['prod-d', 'prod-b', 'prod-a', 'prod-c', 'prod-e'])
  const priceDesc = await json('/api/miniprogram/shop/products?sort=price-desc&pageSize=5')
  assert.deepEqual(priceDesc.body.items.map((item) => item.id), ['prod-e', 'prod-c', 'prod-a', 'prod-b', 'prod-d'])
  const newest = await json('/api/miniprogram/shop/products?sort=newest&pageSize=2')
  assert.deepEqual(newest.body.items.map((item) => item.id), ['prod-e', 'prod-d'])
  const bogusSort = await json('/api/miniprogram/shop/products?sort=cheapest')
  assert.equal(bogusSort.body.sort, 'recommend')

  // 分类筛选：只筛选已上架商品，且下架分类不会出现在分类列表。
  const byCategory = await json('/api/miniprogram/shop/products?categoryId=cat-perfume')
  assert.deepEqual(byCategory.body.items.map((item) => item.id), ['prod-a', 'prod-b', 'prod-e'])
  assert.equal(byCategory.body.categoryId, 'cat-perfume')
  const hiddenCategory = await json('/api/miniprogram/shop/products?categoryId=cat-hidden')
  assert.equal(hiddenCategory.body.total, 1, '商品所属分类下架不影响商品本身是否上架')

  const categories = await json('/api/miniprogram/shop/categories')
  assert.equal(categories.status, 200)
  assert.deepEqual(categories.body.items.map((item) => item.id), ['cat-perfume'], '未上架分类不下发')
  assert.equal(categories.body.items[0].name, '香氛')
  assert.equal(categories.body.items[0].productCount, 3, '只统计已上架商品')

  const summary = await json('/api/miniprogram/shop/summary')
  assert.equal(summary.status, 200)
  assert.equal(summary.body.productCount, 5)
  assert.equal(summary.body.categoryCount, 1)

  // ── 3) 详情：已上架可取；下架/不存在都 404，且不泄露草稿内容。
  const detail = await json('/api/miniprogram/shop/products/prod-a')
  assert.equal(detail.status, 200)
  assert.equal(detail.body.product.id, 'prod-a')
  assert.equal(detail.body.product.priceFen, 12900)
  const draftDetail = await json('/api/miniprogram/shop/products/prod-draft')
  assert.equal(draftDetail.status, 404, '下架商品详情必须 404')
  assert.equal(draftDetail.body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal(JSON.stringify(draftDetail.body).includes('下架商品'), false, '404 不能回传草稿标题')
  assert.equal((await json('/api/miniprogram/shop/products/no-such-product')).status, 404)

  // 公开接口只读：没有写入口，POST 不会新增商品（落到静态回退，不是 201）。
  const writeProbe = await json('/api/miniprogram/shop/products', { method: 'POST', body: JSON.stringify({ title: '偷偷新增' }) })
  assert.notEqual(writeProbe.status, 201, '公开接口不得接受写入')
  assert.equal((await json('/api/admin/shop-products', {}, token)).body.length, 7, '公开接口的 POST 不会写入商品')
  assert.equal((await json('/api/miniprogram/shop/products')).body.total, 5)

  // ── 后台 CRUD：新增（自动 id）→ 局部编辑 → 上下架切换 → 删除。
  const missingTitle = await json('/api/admin/shop-products', { method: 'POST', body: JSON.stringify({ priceCny: 10, images: ['images/x.webp'] }) }, token)
  assert.equal(missingTitle.status, 422)
  assert.match(missingTitle.body.error, /商品标题/)
  const missingImage = await json('/api/admin/shop-products', { method: 'POST', body: JSON.stringify({ title: '没有主图', priceCny: 10 }) }, token)
  assert.equal(missingImage.status, 422)
  assert.match(missingImage.body.error, /主图/)
  const negativePrice = await json('/api/admin/shop-products', { method: 'POST', body: JSON.stringify({ title: '负价', priceCny: -1, images: ['images/x.webp'] }) }, token)
  assert.equal(negativePrice.status, 422)

  const created = await json('/api/admin/shop-products', { method: 'POST', body: JSON.stringify({ title: '新商品', subtitle: '新副标题', priceCny: 259.5, originalPriceCny: 399, images: ['images/new-1.webp', 'images/new-1.webp', 'images/new-2.webp'], categoryId: 'cat-perfume', stock: 8, detailSections: [{ image: 'images/new-detail.webp', html: '<p>详情</p>' }], sort: 8 }) }, token)
  assert.equal(created.status, 201)
  assert.equal(created.body.id.startsWith('shop-product-'), true, '自动生成 id')
  assert.equal(created.body.status, 'unpublished', '缺省状态下架，避免误发布')
  assert.equal(created.body.priceFen, 25950)
  assert.equal(created.body.originalPriceCny, 399)
  assert.equal(created.body.coverImage, 'images/new-1.webp')
  assert.deepEqual(created.body.images, ['images/new-1.webp', 'images/new-2.webp'], '重复主图被去重')
  assert.equal(created.body.inStock, true)
  const newId = created.body.id

  // 下架商品不出现在公开列表。
  assert.equal((await json('/api/miniprogram/shop/products')).body.total, 5)
  assert.equal((await json(`/api/miniprogram/shop/products/${newId}`)).status, 404)

  // 上架后立即可见；局部 PATCH 不清空未提交的字段。
  const published = await json(`/api/admin/shop-products/${newId}`, { method: 'PATCH', body: JSON.stringify({ status: 'published' }) }, token)
  assert.equal(published.status, 200)
  assert.equal(published.body.title, '新商品', '局部 PATCH 保留标题')
  assert.equal(published.body.priceCny, 259.5)
  assert.equal(published.body.createdAt, created.body.createdAt, 'createdAt 不变')
  assert.equal((await json('/api/miniprogram/shop/products')).body.total, 6)
  assert.equal((await json(`/api/miniprogram/shop/products/${newId}`)).status, 200)

  // 排序权重可单独改（后台列表行内排序）。
  const resorted = await json(`/api/admin/shop-products/${newId}`, { method: 'PATCH', body: JSON.stringify({ sort: 0 }) }, token)
  assert.equal(resorted.status, 200)
  assert.equal(resorted.body.sort, 0)
  const reordered = await json('/api/miniprogram/shop/products')
  assert.equal(reordered.body.items[0].id, newId, 'sort 最小者排在前面')

  // ── 分类：同名冲突、占用中的分类不能删。
  const duplicateCategory = await json('/api/admin/shop-categories', { method: 'POST', body: JSON.stringify({ name: '香氛' }) }, token)
  assert.equal(duplicateCategory.status, 422)
  assert.match(duplicateCategory.body.error, /同名分类/)
  const inUse = await json('/api/admin/shop-categories/cat-perfume', { method: 'DELETE' }, token)
  assert.equal(inUse.status, 409)
  assert.equal(inUse.body.code, 'SHOP_CATEGORY_IN_USE')
  const createdCategory = await json('/api/admin/shop-categories', { method: 'POST', body: JSON.stringify({ name: '礼盒', sort: 9, status: 'published' }) }, token)
  assert.equal(createdCategory.status, 201)
  assert.equal(createdCategory.body.id.startsWith('shop-category-'), true)
  assert.equal((await json('/api/miniprogram/shop/categories')).body.items.map((item) => item.name).includes('礼盒'), true)
  assert.equal((await json(`/api/admin/shop-categories/${createdCategory.body.id}`, { method: 'DELETE' }, token)).status, 204)

  // ── 删除商品：公开列表随之减少。
  assert.equal((await json(`/api/admin/shop-products/${newId}`, { method: 'DELETE' }, token)).status, 204)
  assert.equal((await json('/api/admin/shop-products', {}, token)).body.length, 7)
  assert.equal((await json('/api/miniprogram/shop/products')).body.total, 5)

  console.log('shop API contract PASS')
} finally {
  server.kill('SIGTERM')
}
