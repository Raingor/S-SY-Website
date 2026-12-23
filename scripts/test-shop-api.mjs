// 回归：商品售卖（shop）后台 CRUD 与小程序只读契约。
// 运行：node scripts/test-shop-api.mjs
// 覆盖：上架过滤、分页、详情取不到下架商品、后台写接口鉴权，以及价格/库存/分类派生字段。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, cp, mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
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
// prod-d 属于「已下架分类」 cat-hidden：商品本身上架，但按「商品可见性继承分类可见性」不公开。
// prod-c / prod-e 特意共用同一个 sort 与同一个 createdAt，用来验证排序有可重复的次级排序键。
fixture.shopProducts = [
  { id: 'prod-a', title: '商品 A', subtitle: '副标题 A', priceCny: 129, originalPriceCny: 199, images: ['images/prod-a.webp', 'images/prod-a-2.webp'], categoryId: 'cat-perfume', stock: 3, status: 'published', sort: 1, detailSections: [{ image: '', html: '<p>详情 A</p>' }], createdAt: stamp.replace('{n}', '1'), updatedAt: stamp.replace('{n}', '1') },
  { id: 'prod-b', title: '商品 B', priceCny: 59.9, originalPriceCny: 39.9, images: ['images/prod-b.webp'], categoryId: 'cat-perfume', stock: 0, status: 'published', sort: 2, detailSections: [], createdAt: stamp.replace('{n}', '2'), updatedAt: stamp.replace('{n}', '2') },
  { id: 'prod-c', title: '商品 C', priceCny: 388, images: ['images/prod-c.webp'], categoryId: '', stock: 10, status: 'published', sort: 3, detailSections: [], createdAt: stamp.replace('{n}', '3'), updatedAt: stamp.replace('{n}', '3') },
  { id: 'prod-d', title: '商品 D', priceCny: 10, images: ['images/prod-d.webp'], categoryId: 'cat-hidden', stock: 1, status: 'published', sort: 4, detailSections: [], createdAt: stamp.replace('{n}', '4'), updatedAt: stamp.replace('{n}', '4') },
  { id: 'prod-e', title: '商品 E', priceCny: 1168, images: ['images/prod-e.webp'], categoryId: 'cat-perfume', stock: 2, status: 'published', sort: 3, detailSections: [], createdAt: stamp.replace('{n}', '3'), updatedAt: stamp.replace('{n}', '3') },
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
  assert.deepEqual(afterAuthProbe.body.map((item) => item.id), ['prod-a', 'prod-b', 'prod-c', 'prod-e', 'prod-d', 'prod-draft', 'prod-draft-2'])

  // ── 1) 上架过滤：公开列表与详情都只见已上架商品。
  const list = await json('/api/miniprogram/shop/products')
  assert.equal(list.status, 200)
  assert.equal(list.body.total, 4, '只统计已上架且分类可见的商品（prod-d 属于已下架分类，不下发）')
  assert.deepEqual(list.body.items.map((item) => item.id), ['prod-a', 'prod-b', 'prod-c', 'prod-e'])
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

  // ── 2) 分页：page / pageSize / total / hasMore，越界参数被收敛（不截断）。
  const page1 = await json('/api/miniprogram/shop/products?page=1&pageSize=2')
  assert.deepEqual(page1.body.items.map((item) => item.id), ['prod-a', 'prod-b'])
  assert.equal(page1.body.total, 4)
  assert.equal(page1.body.pageSize, 2)
  assert.equal(page1.body.hasMore, true)
  const page2 = await json('/api/miniprogram/shop/products?page=2&pageSize=2')
  assert.deepEqual(page2.body.items.map((item) => item.id), ['prod-c', 'prod-e'])
  assert.equal(page2.body.hasMore, false)
  const pageBeyond = await json('/api/miniprogram/shop/products?page=99&pageSize=2')
  assert.deepEqual(pageBeyond.body.items, [])
  assert.equal(pageBeyond.body.total, 4)
  const clampedLow = await json('/api/miniprogram/shop/products?page=0&pageSize=0')
  assert.equal(clampedLow.body.page, 1, 'page=0 收敛为第 1 页')
  assert.equal(clampedLow.body.pageSize, 10, 'pageSize=0 回落为默认 10')
  const clampedHigh = await json('/api/miniprogram/shop/products?pageSize=999')
  assert.equal(clampedHigh.body.pageSize, 50)

  // 非法分页参数不截断：非整数、负数一律回落默认值（不是 Math.trunc 后的 1 / 2）。
  for (const [label, query, expectedPage, expectedSize] of [
    ['pageSize=-5', 'pageSize=-5', 1, 10],
    ['pageSize=2.9', 'pageSize=2.9', 1, 10],
    ['pageSize=abc', 'pageSize=abc', 1, 10],
    ['pageSize=', 'pageSize=', 1, 10],
    ['page=2.9', 'page=2.9', 1, 10],
    ['page=-3', 'page=-3', 1, 10],
    ['page=abc&pageSize=3', 'page=abc&pageSize=3', 1, 3],
  ]) {
    const result = await json(`/api/miniprogram/shop/products?${query}`)
    assert.equal(result.status, 200, `${label} 应正常 200`)
    assert.equal(result.body.page, expectedPage, `${label} 的 page 应收敛为 ${expectedPage}，实际 ${result.body.page}`)
    assert.equal(result.body.pageSize, expectedSize, `${label} 的 pageSize 应收敛为 ${expectedSize}，实际 ${result.body.pageSize}`)
  }

  // 排序参数：非法值回落到 recommend。
  const priceAsc = await json('/api/miniprogram/shop/products?sort=price-asc&pageSize=5')
  assert.deepEqual(priceAsc.body.items.map((item) => item.id), ['prod-b', 'prod-a', 'prod-c', 'prod-e'])
  const priceDesc = await json('/api/miniprogram/shop/products?sort=price-desc&pageSize=5')
  assert.deepEqual(priceDesc.body.items.map((item) => item.id), ['prod-e', 'prod-c', 'prod-a', 'prod-b'])
  // prod-c / prod-e 的 createdAt 与 sort 完全相同：默认与 newest 都必须给出可重复的顺序（同级按 id 升序）。
  const newest = await json('/api/miniprogram/shop/products?sort=newest&pageSize=2')
  assert.deepEqual(newest.body.items.map((item) => item.id), ['prod-c', 'prod-e'], '同毫秒/同权重时按 id 升序稳定排序')
  const newestAgain = await json('/api/miniprogram/shop/products?sort=newest&pageSize=2')
  assert.deepEqual(newestAgain.body.items.map((item) => item.id), newest.body.items.map((item) => item.id), '同一份数据两次请求的顺序必须一致')
  const tieBreak = await json('/api/miniprogram/shop/products?sort=recommend&pageSize=50')
  const tieOrder = tieBreak.body.items.filter((item) => ['prod-c', 'prod-e'].includes(item.id)).map((item) => item.id)
  assert.deepEqual(tieOrder, ['prod-c', 'prod-e'], '排序权重与 createdAt 都相同时按 id 升序')
  const bogusSort = await json('/api/miniprogram/shop/products?sort=cheapest')
  assert.equal(bogusSort.body.sort, 'recommend')

  // 分类筛选：只筛选可见商品，且下架分类不会出现在分类列表，其商品也不再公开。
  const byCategory = await json('/api/miniprogram/shop/products?categoryId=cat-perfume')
  assert.deepEqual(byCategory.body.items.map((item) => item.id), ['prod-a', 'prod-b', 'prod-e'])
  assert.equal(byCategory.body.categoryId, 'cat-perfume')
  const hiddenCategory = await json('/api/miniprogram/shop/products?categoryId=cat-hidden')
  assert.equal(hiddenCategory.body.total, 0, '分类下架后，其商品不出现在任何公开列表，也不能用隐藏的 categoryId 筛出来')

  const categories = await json('/api/miniprogram/shop/categories')
  assert.equal(categories.status, 200)
  assert.deepEqual(categories.body.items.map((item) => item.id), ['cat-perfume'], '未上架分类不下发')
  assert.equal(categories.body.items[0].name, '香氛')
  assert.equal(categories.body.items[0].productCount, 3, '只统计已上架商品')

  const summary = await json('/api/miniprogram/shop/summary')
  assert.equal(summary.status, 200)
  assert.equal(summary.body.productCount, 4, 'summary.productCount 与分类 tab 合计一致：不含下架分类里的商品')
  assert.equal(summary.body.categoryCount, 1)
  // 无分类商品（prod-c）归「全部」，不进任何 tab，所以分类合计 = 有分类的可见商品数。
  assert.equal(summary.body.categories.reduce((sum, item) => sum + item.productCount, 0), 3, '分类 productCount 不含下架分类里的商品')

  // ── 3) 详情：已上架可取；下架/不存在都 404，且不泄露草稿内容。
  const detail = await json('/api/miniprogram/shop/products/prod-a')
  assert.equal(detail.status, 200)
  assert.equal(detail.body.product.id, 'prod-a')
  assert.equal(detail.body.product.priceFen, 12900)
  // 分类下架 ⇒ 其商品详情也不公开（避免「列表有、tab 找不到」的孤儿商品）。
  const orphanDetail = await json('/api/miniprogram/shop/products/prod-d')
  assert.equal(orphanDetail.status, 404, '所属分类已下架的商品详情必须 404')
  assert.equal(orphanDetail.body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal(JSON.stringify(orphanDetail.body).includes('商品 D'), false, '404 不能回传商品标题')
  const draftDetail = await json('/api/miniprogram/shop/products/prod-draft')
  assert.equal(draftDetail.status, 404, '下架商品详情必须 404')
  assert.equal(draftDetail.body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal(JSON.stringify(draftDetail.body).includes('下架商品'), false, '404 不能回传草稿标题')
  assert.equal((await json('/api/miniprogram/shop/products/no-such-product')).status, 404)

  // 公开接口只读：没有写入口，POST 不会新增商品（落到静态回退，不是 201）。
  const writeProbe = await json('/api/miniprogram/shop/products', { method: 'POST', body: JSON.stringify({ title: '偷偷新增' }) })
  assert.notEqual(writeProbe.status, 201, '公开接口不得接受写入')
  assert.equal((await json('/api/admin/shop-products', {}, token)).body.length, 7, '公开接口的 POST 不会写入商品')
  assert.equal((await json('/api/miniprogram/shop/products')).body.total, 4)
  // 后台仍能看与管：下架分类里的商品在后台列表里照旧存在（只是不公开）。
  assert.equal((await json('/api/admin/shop-products', {}, token)).body.some((item) => item.id === 'prod-d'), true, '后台仍可看到下架分类里的商品')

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
  assert.equal((await json('/api/miniprogram/shop/products')).body.total, 4)
  assert.equal((await json(`/api/miniprogram/shop/products/${newId}`)).status, 404)

  // 上架后立即可见；局部 PATCH 不清空未提交的字段。
  const published = await json(`/api/admin/shop-products/${newId}`, { method: 'PATCH', body: JSON.stringify({ status: 'published' }) }, token)
  assert.equal(published.status, 200)
  assert.equal(published.body.title, '新商品', '局部 PATCH 保留标题')
  assert.equal(published.body.priceCny, 259.5)
  assert.equal(published.body.createdAt, created.body.createdAt, 'createdAt 不变')
  assert.equal((await json('/api/miniprogram/shop/products')).body.total, 5)
  assert.equal((await json(`/api/miniprogram/shop/products/${newId}`)).status, 200)

  // 排序权重可单独改（后台列表行内排序）。
  const resorted = await json(`/api/admin/shop-products/${newId}`, { method: 'PATCH', body: JSON.stringify({ sort: 0 }) }, token)
  assert.equal(resorted.status, 200)
  assert.equal(resorted.body.sort, 0)
  const reordered = await json('/api/miniprogram/shop/products')
  assert.equal(reordered.body.items[0].id, newId, 'sort 最小者排在前面')

  // ── 分类：同名冲突、占用中的分类不能删；分类下架会连带隐藏其商品（改回上架即恢复）。
  const duplicateCategory = await json('/api/admin/shop-categories', { method: 'POST', body: JSON.stringify({ name: '香氛' }) }, token)
  assert.equal(duplicateCategory.status, 422)
  assert.match(duplicateCategory.body.error, /同名分类/)
  const inUse = await json('/api/admin/shop-categories/cat-perfume', { method: 'DELETE' }, token)
  assert.equal(inUse.status, 409)
  assert.equal(inUse.body.code, 'SHOP_CATEGORY_IN_USE')
  // 分类下架 ⇒ 该分类下 3 个已上架商品全部退出公开接口；重新上架 ⇒ 恢复。
  await json('/api/admin/shop-categories/cat-perfume', { method: 'PATCH', body: JSON.stringify({ status: 'unpublished' }) }, token)
  const afterCategoryOff = await json('/api/miniprogram/shop/products?pageSize=50')
  assert.deepEqual(afterCategoryOff.body.items.map((item) => item.id), ['prod-c'], '分类下架后只剩无分类商品公开')
  assert.equal((await json('/api/miniprogram/shop/categories')).body.items.length, 0)
  assert.equal((await json('/api/miniprogram/shop/summary')).body.productCount, 1)
  assert.equal((await json('/api/miniprogram/shop/products/prod-a')).status, 404, '分类下架后商品详情也必须 404')
  await json('/api/admin/shop-categories/cat-perfume', { method: 'PATCH', body: JSON.stringify({ status: 'published' }) }, token)
  assert.equal((await json('/api/miniprogram/shop/products?pageSize=50')).body.items.length, 5, '分类重新上架后商品恢复公开')
  const createdCategory = await json('/api/admin/shop-categories', { method: 'POST', body: JSON.stringify({ name: '礼盒', sort: 9, status: 'published' }) }, token)
  assert.equal(createdCategory.status, 201)
  assert.equal(createdCategory.body.id.startsWith('shop-category-'), true)
  assert.equal((await json('/api/miniprogram/shop/categories')).body.items.map((item) => item.name).includes('礼盒'), true)
  assert.equal((await json(`/api/admin/shop-categories/${createdCategory.body.id}`, { method: 'DELETE' }, token)).status, 204)

  // ── 删除商品：公开列表随之减少。
  assert.equal((await json(`/api/admin/shop-products/${newId}`, { method: 'DELETE' }, token)).status, 204)
  assert.equal((await json('/api/admin/shop-products', {}, token)).body.length, 7)
  assert.equal((await json('/api/miniprogram/shop/products')).body.total, 4)

  console.log('shop API contract PASS')
} finally {
  server.kill('SIGTERM')
}
