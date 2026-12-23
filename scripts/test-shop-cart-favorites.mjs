// 回归：服务端购物车与收藏（隔离 JSON 数据、真实 HTTP、重启持久化）。
// 运行：node scripts/test-shop-cart-favorites.mjs
// 价格为独立合成值，仅验证所有金额由服务端商品/SKU重算，不代表正式商品映射。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createHmac } from 'node:crypto'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = resolve(new URL('..', import.meta.url).pathname)
const temp = await mkdtemp(join(tmpdir(), 'sy-shop-cart-favorites-'))
const listener = net.createServer()
await new Promise((resolveListen) => listener.listen(0, '127.0.0.1', resolveListen))
const port = listener.address().port
await new Promise((resolveClose) => listener.close(resolveClose))
const base = `http://127.0.0.1:${port}`

await mkdir(join(temp, 'seed'), { recursive: true })
for (const file of ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs', 'planner-deposit.mjs']) {
  await cp(join(root, file), join(temp, file))
}
await symlink(join(root, 'node_modules'), join(temp, 'node_modules'), 'dir')

const fixture = syntheticContentFixture()
const stamp = '2026-01-01T00:00:00.000Z'
const product = (id, title, priceCny, stock, extra = {}) => ({
  id, title, subtitle: '', priceCny, originalPriceCny: null, images: [`images/${id}.webp`], categoryId: '', stock,
  status: 'published', sort: 1, detailSections: [], createdAt: stamp, updatedAt: stamp, ...extra,
})
fixture.shopCategories = [
  { id: 'cat-hidden-later', name: '待隐藏分类', sort: 1, status: 'published', createdAt: stamp, updatedAt: stamp },
]
fixture.shopProducts = [
  // 独立合成价格，避免把业主已授权但待正式名册的价格映射伪装成已应用。
  product('prod-old', '旧商品兼容样本', 8.5, 10),
  product('prod-sku', '规格价格样本', 9999, 999, {
    specSchema: [{ name: '颜色', options: ['绿', '金', '白'] }],
    skus: [
      { id: 'sku-green', name: '绿色', specs: { 颜色: '绿' }, priceCny: 11.25, originalPriceCny: 15.5, stock: 4, image: '' },
      { id: 'sku-gold', name: '金色', specs: { 颜色: '金' }, priceCny: 21.75, originalPriceCny: null, stock: 2, image: '' },
      { id: 'sku-white-removed-later', name: '白色', specs: { 颜色: '白' }, priceCny: 6.25, originalPriceCny: null, stock: 3, image: '' },
    ],
  }),
  product('prod-category', '分类隐藏样本', 42.4, 5, { categoryId: 'cat-hidden-later' }),
  product('prod-unpublish-later', '后续下架样本', 17.3, 5),
  product('prod-draft', '初始下架样本', 100, 5, { status: 'unpublished' }),
]
fixture.shopOrders = []
fixture.miniprogramUsers = [
  { id: 'mpu-buyer1', openid: 'openid-buyer1', nickname: '买家一号', phone: '+8613800138001', createdAt: stamp, updatedAt: stamp },
  { id: 'mpu-buyer2', openid: 'openid-buyer2', nickname: '买家二号', phone: '+8613800138002', createdAt: stamp, updatedAt: stamp },
]
await writeFile(join(temp, 'seed/site-data.json'), JSON.stringify(fixture))

const password = 'cart-favorites-test-only'
const tokenSecret = 'cart-favorites-synthetic-only'
let server = null
let log = ''
function startServer() {
  log = ''
  server = spawn(process.execPath, ['server.mjs'], {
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
  server.stderr.on('data', (chunk) => { log += chunk })
  server.stdout.on('data', (chunk) => { log += chunk })
  return server
}
async function stopServer() {
  if (!server || server.exitCode !== null) return
  const current = server
  const exited = new Promise((resolveExit) => current.once('exit', resolveExit))
  current.kill('SIGTERM')
  await exited
  server = null
}
async function waitForServer() {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) return } catch {}
    await sleep(100)
  }
  throw new Error(`server not ready: ${log.slice(-1200)}`)
}
async function json(path, options = {}, token) {
  const response = await fetch(base + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
  })
  const raw = response.status === 204 ? '' : await response.text()
  let body = null
  if (raw) { try { body = JSON.parse(raw) } catch { body = { raw } } }
  return { status: response.status, body }
}
function miniToken(userId) {
  const now = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: now, exp: now + 3600 })).toString('base64url')
  const signature = createHmac('sha256', tokenSecret).update(payload).digest('base64url')
  return `mpv1.${payload}.${signature}`
}
const add = (token, productId, quantity, skuId, extra = {}) => json('/api/miniprogram/shop/cart/items', { method: 'POST', body: JSON.stringify({ productId, ...(skuId !== undefined ? { skuId } : {}), quantity, ...extra }) }, token)
const patch = (token, productId, quantityOrPatch, skuId) => json('/api/miniprogram/shop/cart/items', { method: 'PATCH', body: JSON.stringify({ productId, ...(skuId !== undefined ? { skuId } : {}), ...quantityOrPatch }) }, token)
const removeCart = (token, productId, skuId) => json(`/api/miniprogram/shop/cart/items?productId=${encodeURIComponent(productId)}${skuId !== undefined ? `&skuId=${encodeURIComponent(skuId)}` : ''}`, { method: 'DELETE' }, token)
const order = (token, items, extra = {}) => json('/api/miniprogram/shop/orders', { method: 'POST', body: JSON.stringify({ items, address: { name: '合成买家', phone: '13800138000', province: '', city: '', district: '', detail: '隔离测试地址' }, delivery: 'express', ...extra }) }, token)
const findLine = (cart, productId, skuId = '') => cart.items.find((item) => item.productId === productId && item.skuId === skuId)
const summary = []
const pass = (label, detail = '') => summary.push(`${label}${detail ? ` — ${detail}` : ''}`)

try {
  startServer()
  await waitForServer()
  const buyer1 = miniToken('mpu-buyer1')
  const buyer2 = miniToken('mpu-buyer2')
  const adminLogin = await json('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) })
  assert.equal(adminLogin.status, 200, `isolated admin login: ${JSON.stringify(adminLogin.body)}`)
  const admin = adminLogin.body.token

  for (const [method, path, payload] of [
    ['GET', '/api/miniprogram/shop/cart'],
    ['POST', '/api/miniprogram/shop/cart/items', { productId: 'prod-old', quantity: 1 }],
    ['PATCH', '/api/miniprogram/shop/cart/items', { productId: 'prod-old', selected: false }],
    ['DELETE', '/api/miniprogram/shop/cart/items?productId=prod-old'],
    ['PATCH', '/api/miniprogram/shop/cart/selection', { selected: false }],
    ['GET', '/api/miniprogram/shop/favorites'],
    ['POST', '/api/miniprogram/shop/favorites', { productId: 'prod-old' }],
    ['DELETE', '/api/miniprogram/shop/favorites/prod-old'],
  ]) {
    const response = await json(path, { method, ...(payload ? { body: JSON.stringify(payload) } : {}) })
    assert.equal(response.status, 401, `${method} ${path} must require the buyer token`)
    assert.equal(response.body.code, 'MINIPROGRAM_LOGIN_REQUIRED')
  }
  assert.equal((await json('/api/miniprogram/shop/cart', {}, miniToken('missing-user'))).status, 401)
  pass('购物车与收藏认证', '匿名、伪造身份与不存在用户均 401')

  const publicList = await json('/api/miniprogram/shop/products?sort=price-asc&pageSize=20')
  assert.equal(publicList.status, 200)
  const listSkuProduct = publicList.body.items.find((item) => item.id === 'prod-sku')
  assert.equal(listSkuProduct.priceFromFen, 625, 'listing uses lowest current server SKU price')
  assert.equal(listSkuProduct.priceFen, 999900, 'base price remains a separate compatibility field')
  const detail = await json('/api/miniprogram/shop/products/prod-sku')
  assert.equal(detail.status, 200)
  assert.equal(detail.body.product.skus.find((item) => item.id === 'sku-green').priceFen, 1125)
  assert.deepEqual(detail.body.product.skus.find((item) => item.id === 'sku-green').specs, { 颜色: '绿' })
  pass('列表与详情价格', '起价、SKU 单价和规格均来自服务端商品记录')

  const cartBefore = await json('/api/miniprogram/shop/cart', {}, buyer1)
  assert.equal(cartBefore.status, 200)
  assert.equal(cartBefore.body.cart.total, 0)
  assert.equal((await json('/api/miniprogram/shop/cart', {}, buyer2)).body.cart.total, 0)
  for (const invalidQuantity of [true, false, null, '', '  ']) {
    const invalidOrder = await order(buyer1, [{ productId: 'prod-old', quantity: invalidQuantity }])
    assert.equal(invalidOrder.status, 422, `checkout rejects ${String(invalidQuantity)} as a quantity`)
    assert.equal(invalidOrder.body.code, 'SHOP_ORDER_INVALID_QUANTITY')
  }

  const missingSku = await add(buyer1, 'prod-sku', 1)
  assert.equal(missingSku.status, 422)
  assert.equal(missingSku.body.code, 'SHOP_SKU_REQUIRED')
  const wrongSku = await add(buyer1, 'prod-sku', 1, 'sku-from-another-product')
  assert.equal(wrongSku.status, 422)
  assert.equal(wrongSku.body.code, 'SHOP_SKU_NOT_FOUND')
  const decimalAdd = await add(buyer1, 'prod-old', 1.2)
  assert.equal(decimalAdd.status, 422)
  assert.equal(decimalAdd.body.code, 'SHOP_CART_INVALID_QUANTITY')
  for (const invalidQuantity of [true, false, null, '', '  ']) {
    const invalid = await add(buyer1, 'prod-old', invalidQuantity)
    assert.equal(invalid.status, 422, `cart rejects ${String(invalidQuantity)} as a quantity`)
    assert.equal(invalid.body.code, 'SHOP_CART_INVALID_QUANTITY')
  }
  const nullCartItem = await json('/api/miniprogram/shop/cart/items', { method: 'POST', body: 'null' }, buyer1)
  assert.equal(nullCartItem.status, 422)
  assert.equal(nullCartItem.body.code, 'SHOP_CART_INVALID_ITEM')
  assert.equal((await add(buyer1, 'prod-old', '2')).status, 200, 'numeric string quantity remains supported')
  assert.equal((await patch(buyer1, 'prod-old', { quantity: true })).body.code, 'SHOP_CART_INVALID_QUANTITY')
  assert.equal((await patch(buyer1, 'prod-old', { quantity: null })).body.code, 'SHOP_CART_INVALID_QUANTITY')
  assert.equal((await removeCart(buyer1, 'prod-old')).status, 200)
  const outOfStock = await add(buyer1, 'prod-sku', 5, 'sku-green')
  assert.equal(outOfStock.status, 422)
  assert.equal(outOfStock.body.code, 'SHOP_ORDER_STOCK_INSUFFICIENT')
  const initialDraft = await add(buyer1, 'prod-draft', 1)
  assert.equal(initialDraft.status, 422)
  assert.equal(initialDraft.body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal((await add(buyer1, 'missing-product', 1)).body.code, 'SHOP_PRODUCT_NOT_FOUND')
  pass('加购身份与数量校验', '漏 SKU、错误 SKU、小数、超当前库存、下架/不存在商品均拒绝')

  const firstGreen = await add(buyer1, 'prod-sku', 1, 'sku-green', { priceFen: 1, priceCny: 0.01, lineFen: 1, totalFen: 1 })
  assert.equal(firstGreen.status, 200)
  const concurrentGreen = await Promise.all([
    add(buyer1, 'prod-sku', 1, 'sku-green', { priceFen: 2, totalFen: 2 }),
    add(buyer1, 'prod-sku', 1, 'sku-green', { priceFen: 3, totalFen: 3 }),
  ])
  assert.deepEqual(concurrentGreen.map((item) => item.status), [200, 200])
  let cartResponse = await json('/api/miniprogram/shop/cart', {}, buyer1)
  let cart = cartResponse.body.cart
  assert.equal(cart.total, 1, 'the composite productId+skuId identity merges same SKU')
  assert.equal(findLine(cart, 'prod-sku', 'sku-green').quantity, 3)
  assert.equal(findLine(cart, 'prod-sku', 'sku-green').unitPriceFen, 1125, 'client price fields are ignored')
  assert.equal(findLine(cart, 'prod-sku', 'sku-green').lineFen, 3375)
  const overflowAdd = await add(buyer1, 'prod-sku', 2, 'sku-green')
  assert.equal(overflowAdd.status, 422, 'merged cart quantity cannot exceed live stock')
  assert.equal(overflowAdd.body.code, 'SHOP_ORDER_STOCK_INSUFFICIENT')
  assert.equal((await add(buyer1, 'prod-sku', 1, 'sku-gold')).status, 200, 'different SKU is a distinct line')
  assert.equal((await add(buyer1, 'prod-old', 2)).status, 200, 'legacy no-SKU product remains supported')
  assert.equal((await add(buyer1, 'prod-sku', 1, 'sku-white-removed-later')).status, 200)
  assert.equal((await add(buyer1, 'prod-category', 1)).status, 200)
  assert.equal((await add(buyer1, 'prod-unpublish-later', 1)).status, 200)

  cart = (await json('/api/miniprogram/shop/cart', {}, buyer1)).body.cart
  assert.equal(cart.total, 6)
  assert.equal(findLine(cart, 'prod-sku', 'sku-green').quantity, 3)
  assert.equal(findLine(cart, 'prod-sku', 'sku-gold').unitPriceFen, 2175)
  assert.equal(findLine(cart, 'prod-old').unitPriceFen, 850)
  assert.equal(cart.selectedGoodsFen, 3375 + 2175 + 1700 + 625 + 4240 + 1730)
  assert.equal(cart.selectedGoodsCny, cart.selectedGoodsFen / 100)
  assert.equal(cart.selectedLineCount, 6)
  assert.equal(cart.selectedQuantity, 9)
  assert.equal(cart.selectedUnavailableCount, 0)

  assert.equal((await patch(buyer1, 'prod-sku', { quantity: 2.5 }, 'sku-green')).body.code, 'SHOP_CART_INVALID_QUANTITY')
  assert.equal((await patch(buyer1, 'prod-sku', { quantity: true }, 'sku-green')).body.code, 'SHOP_CART_INVALID_QUANTITY')
  assert.equal((await patch(buyer1, 'prod-sku', { quantity: null }, 'sku-green')).body.code, 'SHOP_CART_INVALID_QUANTITY')
  assert.equal((await patch(buyer1, 'prod-sku', { quantity: 0 }, 'sku-green')).status, 422)
  assert.equal((await patch(buyer1, 'prod-sku', { quantity: 100 }, 'sku-green')).status, 422)
  const setQuantity = await patch(buyer1, 'prod-sku', { quantity: 4, priceFen: 1, totalFen: 1 }, 'sku-green')
  assert.equal(setQuantity.status, 200)
  assert.equal(findLine(setQuantity.body.cart, 'prod-sku', 'sku-green').quantity, 4)
  assert.equal(findLine(setQuantity.body.cart, 'prod-sku', 'sku-green').lineFen, 4500)
  const deselect = await patch(buyer1, 'prod-sku', { selected: false }, 'sku-green')
  assert.equal(deselect.status, 200)
  assert.equal(findLine(deselect.body.cart, 'prod-sku', 'sku-green').selected, false)
  const select = await patch(buyer1, 'prod-sku', { selected: true }, 'sku-green')
  assert.equal(select.status, 200)
  assert.equal(findLine(select.body.cart, 'prod-sku', 'sku-green').selected, true)
  assert.equal((await patch(buyer1, 'prod-sku', { selected: 'true' }, 'sku-green')).body.code, 'SHOP_CART_INVALID_SELECTION')
  const missingPatch = await patch(buyer1, 'missing-product', { quantity: 1 })
  assert.equal(missingPatch.status, 404)
  assert.equal(missingPatch.body.code, 'SHOP_CART_ITEM_NOT_FOUND')
  const missingDelete = await removeCart(buyer1, 'missing-product')
  assert.equal(missingDelete.status, 404)
  assert.equal(missingDelete.body.code, 'SHOP_CART_ITEM_NOT_FOUND')
  assert.equal((await removeCart(buyer2, 'prod-sku', 'sku-green')).body.code, 'SHOP_CART_ITEM_NOT_FOUND', 'another buyer cannot delete this user cart row')
  const deselectAll = await json('/api/miniprogram/shop/cart/selection', { method: 'PATCH', body: JSON.stringify({ selected: false }) }, buyer1)
  assert.equal(deselectAll.status, 200)
  assert.equal(deselectAll.body.cart.selectedLineCount, 0)
  const selectAll = await json('/api/miniprogram/shop/cart/selection', { method: 'PATCH', body: JSON.stringify({ selected: true }) }, buyer1)
  assert.equal(selectAll.status, 200)
  assert.equal(selectAll.body.cart.selectedLineCount, 6)
  assert.equal((await json('/api/miniprogram/shop/cart/selection', { method: 'PATCH', body: JSON.stringify({ selected: 'yes' }) }, buyer1)).body.code, 'SHOP_CART_INVALID_SELECTION')
  assert.equal((await json('/api/miniprogram/shop/cart', {}, buyer2)).body.cart.total, 0, 'buyer data is isolated')
  const adminProducts = await json('/api/admin/shop-products', {}, admin)
  const currentSkuProduct = adminProducts.body.find((item) => item.id === 'prod-sku')
  assert.equal(currentSkuProduct.skus.find((item) => item.id === 'sku-green').stock, 4, 'cart operations never reserve or deduct stock')
  assert.equal(adminProducts.body.find((item) => item.id === 'prod-old').stock, 10)
  const repricedSkus = currentSkuProduct.skus.map((sku) => sku.id === 'sku-green' ? { ...sku, priceCny: 12.75 } : sku)
  assert.equal((await json('/api/admin/shop-products/prod-sku', { method: 'PATCH', body: JSON.stringify({ skus: repricedSkus }) }, admin)).status, 200)
  cart = (await json('/api/miniprogram/shop/cart', {}, buyer1)).body.cart
  assert.equal(findLine(cart, 'prod-sku', 'sku-green').unitPriceFen, 1275, 'cart reads the current server SKU price')
  assert.equal((await json('/api/admin/shop-products/prod-sku', { method: 'PATCH', body: JSON.stringify({ skus: currentSkuProduct.skus }) }, admin)).status, 200)
  const lowStockSkus = currentSkuProduct.skus.map((sku) => sku.id === 'sku-green' ? { ...sku, stock: 2 } : sku)
  assert.equal((await json('/api/admin/shop-products/prod-sku', { method: 'PATCH', body: JSON.stringify({ skus: lowStockSkus }) }, admin)).status, 200)
  cart = (await json('/api/miniprogram/shop/cart', {}, buyer1)).body.cart
  assert.equal(findLine(cart, 'prod-sku', 'sku-green').availability.code, 'SHOP_ORDER_STOCK_INSUFFICIENT', 'existing cart row remains and reflects current insufficient stock')
  assert.equal(cart.selectedUnavailableCount, 1)
  assert.equal((await json('/api/admin/shop-products/prod-sku', { method: 'PATCH', body: JSON.stringify({ skus: currentSkuProduct.skus }) }, admin)).status, 200)
  assert.equal(findLine((await json('/api/miniprogram/shop/cart', {}, buyer1)).body.cart, 'prod-sku', 'sku-green').availability.available, true)
  assert.equal((await json('/api/miniprogram/shop/cart/items', { method: 'POST', body: 'null' }, buyer1)).body.code, 'SHOP_CART_INVALID_ITEM')
  pass('购物车合并、修改、选中和数量', '同 SKU 合并、不同 SKU 分行、全选仅选择可下单行、价格伪造无效、加购后按实时价格/库存展示且不预扣')

  // 收藏以用户+productId去重；并发重复添加不能留下重复关系。
  const parallelFavorites = await Promise.all([
    json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: 'prod-old' }) }, buyer1),
    json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: 'prod-old' }) }, buyer1),
  ])
  assert.deepEqual(parallelFavorites.map((item) => item.status), [200, 200])
  const buyer1Favorites = await json('/api/miniprogram/shop/favorites', {}, buyer1)
  assert.equal(buyer1Favorites.body.total, 1)
  assert.equal(buyer1Favorites.body.items[0].productId, 'prod-old')
  const favoriteCreatedAt = buyer1Favorites.body.items[0].createdAt
  const duplicateFavorite = await json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: 'prod-old' }) }, buyer1)
  assert.equal(duplicateFavorite.status, 200)
  assert.equal(duplicateFavorite.body.favorite.createdAt, favoriteCreatedAt, 'duplicate add keeps the original row and timestamp')
  assert.equal((await json('/api/miniprogram/shop/favorites', {}, buyer2)).body.total, 0)
  assert.equal((await json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: 'prod-category' }) }, buyer1)).status, 200)
  assert.equal((await json('/api/miniprogram/shop/favorites', { method: 'POST', body: 'null' }, buyer1)).body.code, 'SHOP_FAVORITE_INVALID_PRODUCT')
  assert.equal((await json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: 'prod-draft' }) }, buyer1)).body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal((await json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: '' }) }, buyer1)).body.code, 'SHOP_FAVORITE_INVALID_PRODUCT')
  assert.equal((await json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: 'prod-unpublish-later' }) }, buyer1)).status, 200)
  assert.equal((await json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: 'prod-old' }) }, buyer2)).status, 200)
  const firstFavoriteDelete = await json('/api/miniprogram/shop/favorites/prod-old', { method: 'DELETE' }, buyer1)
  const repeatFavoriteDelete = await json('/api/miniprogram/shop/favorites/prod-old', { method: 'DELETE' }, buyer1)
  assert.equal(firstFavoriteDelete.status, 204)
  assert.equal(repeatFavoriteDelete.status, 204)
  assert.equal((await json('/api/miniprogram/shop/favorites', {}, buyer1)).body.total, 2, 'buyer 1 retains the other later product relations')
  assert.equal((await json('/api/miniprogram/shop/favorites', {}, buyer2)).body.total, 1, 'buyer 1 delete never touches buyer 2')
  assert.equal((await json('/api/miniprogram/shop/favorites/no-such-product', { method: 'DELETE' }, buyer1)).status, 204)
  pass('收藏幂等与隔离', '并发重复新增去重；重复删除204；同商品的不同用户记录互不影响')

  // 详情中保留失效行，不吞掉商品下架、分类隐藏和 SKU 删除事实。
  const patchCategory = await json('/api/admin/shop-categories/cat-hidden-later', { method: 'PATCH', body: JSON.stringify({ status: 'unpublished' }) }, admin)
  assert.equal(patchCategory.status, 200)
  const patchUnpublished = await json('/api/admin/shop-products/prod-unpublish-later', { method: 'PATCH', body: JSON.stringify({ status: 'unpublished' }) }, admin)
  assert.equal(patchUnpublished.status, 200)
  const skuProduct = (await json('/api/admin/shop-products', {}, admin)).body.find((item) => item.id === 'prod-sku')
  const removeSku = await json('/api/admin/shop-products/prod-sku', { method: 'PATCH', body: JSON.stringify({ skus: skuProduct.skus.filter((item) => item.id !== 'sku-white-removed-later') }) }, admin)
  assert.equal(removeSku.status, 200)
  cart = (await json('/api/miniprogram/shop/cart', {}, buyer1)).body.cart
  const categoryLine = findLine(cart, 'prod-category')
  assert.ok(categoryLine, 'hidden-category cart row remains visible to its owner')
  assert.equal(categoryLine.availability.available, false)
  assert.equal(categoryLine.availability.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.ok(categoryLine.product, 'a still-published product stays visible while its category tab is hidden')
  const unpublishedLine = findLine(cart, 'prod-unpublish-later')
  assert.ok(unpublishedLine)
  assert.equal(unpublishedLine.product, null)
  assert.equal(unpublishedLine.availability.code, 'SHOP_PRODUCT_NOT_FOUND')
  const removedSkuLine = findLine(cart, 'prod-sku', 'sku-white-removed-later')
  assert.ok(removedSkuLine)
  assert.equal(removedSkuLine.availability.code, 'SHOP_SKU_NOT_FOUND')
  assert.equal(removedSkuLine.sku, null)
  assert.equal((await add(buyer1, 'prod-category', 1)).body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal((await add(buyer1, 'prod-unpublish-later', 1)).body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal((await patch(buyer1, 'prod-category', { quantity: 1 })).body.code, 'SHOP_PRODUCT_NOT_FOUND')
  assert.equal((await patch(buyer1, 'prod-sku', { quantity: 1 }, 'sku-white-removed-later')).body.code, 'SHOP_SKU_NOT_FOUND')
  const hiddenOrder = await order(buyer1, [{ productId: 'prod-category', quantity: 1 }])
  assert.equal(hiddenOrder.status, 422)
  assert.equal(hiddenOrder.body.code, 'SHOP_PRODUCT_NOT_FOUND')
  const unpublishedOrder = await order(buyer1, [{ productId: 'prod-unpublish-later', quantity: 1 }])
  assert.equal(unpublishedOrder.status, 422)
  assert.equal(unpublishedOrder.body.code, 'SHOP_PRODUCT_NOT_FOUND')
  const removedSkuOrder = await order(buyer1, [{ productId: 'prod-sku', skuId: 'sku-white-removed-later', quantity: 1 }])
  assert.equal(removedSkuOrder.status, 422)
  assert.equal(removedSkuOrder.body.code, 'SHOP_SKU_NOT_FOUND')
  const selectedAfterHide = await json('/api/miniprogram/shop/cart/selection', { method: 'PATCH', body: JSON.stringify({ selected: true }) }, buyer1)
  assert.equal(selectedAfterHide.status, 200)
  assert.equal(findLine(selectedAfterHide.body.cart, 'prod-category').selected, false)
  assert.equal(findLine(selectedAfterHide.body.cart, 'prod-unpublish-later').selected, false)
  assert.equal(findLine(selectedAfterHide.body.cart, 'prod-sku', 'sku-white-removed-later').selected, false)
  pass('当前可售状态与失效项', '隐藏分类、下架商品、已删除 SKU 均不可加购/改量/下单；GET 保留不可用行并标明错误码')

  // 收藏记录也保留关系身份；商品下架后返回不可用状态，不凭空删除。
  const staleFavorite = await json('/api/miniprogram/shop/favorites', {}, buyer1)
  assert.ok(staleFavorite.body.items.some((item) => item.productId === 'prod-unpublish-later' && item.product === null && item.availabilityCode === 'SHOP_PRODUCT_NOT_FOUND'))
  assert.ok(staleFavorite.body.items.some((item) => item.productId === 'prod-category' && item.available === true && item.canOrder === false && item.availabilityCode === 'SHOP_PRODUCT_NOT_FOUND'), 'published hidden-category favorites remain visible but cannot order')

  // 失效行仍可明确删除；SKU 商品身份按 (productId, skuId) 区分。
  for (const [productId, skuId] of [
    ['prod-sku', 'sku-white-removed-later'], ['prod-category', undefined], ['prod-unpublish-later', undefined],
  ]) assert.equal((await removeCart(buyer1, productId, skuId)).status, 200)
  cart = (await json('/api/miniprogram/shop/cart', {}, buyer1)).body.cart
  assert.equal(cart.total, 3)
  assert.ok(findLine(cart, 'prod-sku', 'sku-green'))
  assert.ok(findLine(cart, 'prod-sku', 'sku-gold'))
  assert.ok(findLine(cart, 'prod-old'))
  assert.equal((await removeCart(buyer1, 'prod-sku', 'sku-green')).status, 200)
  cart = (await json('/api/miniprogram/shop/cart', {}, buyer1)).body.cart
  assert.equal(cart.total, 2)
  assert.ok(findLine(cart, 'prod-sku', 'sku-gold'), 'deleting one SKU row preserves another SKU row')
  assert.equal((await add(buyer1, 'prod-sku', 1, 'sku-green')).status, 200)

  // 下单依然使用服务端实时价格；客户端价字段不影响订单金额，且库存只在下单时扣减。
  const skuOrder = await order(buyer1, [{ productId: 'prod-sku', skuId: 'sku-gold', quantity: 1, priceFen: 1, priceCny: 0.01, lineFen: 1 }], { totalFen: 1, totalCny: 0.01 })
  assert.equal(skuOrder.status, 201)
  assert.equal(skuOrder.body.order.items[0].priceFen, 2175)
  assert.equal(skuOrder.body.order.items[0].lineFen, 2175)
  assert.equal(skuOrder.body.order.totalFen, 2175)
  assert.equal(skuOrder.body.order.items[0].specs['颜色'], '金')
  const afterSkuOrder = (await json('/api/admin/shop-products', {}, admin)).body.find((item) => item.id === 'prod-sku')
  assert.equal(afterSkuOrder.skus.find((item) => item.id === 'sku-gold').stock, 1)
  assert.equal(afterSkuOrder.skus.find((item) => item.id === 'sku-green').stock, 4)
  const legacyOrder = await order(buyer1, [{ productId: 'prod-old', quantity: 1, priceFen: 1 }], { totalFen: 1 })
  assert.equal(legacyOrder.status, 201)
  assert.equal(legacyOrder.body.order.items[0].skuId, '')
  assert.equal(legacyOrder.body.order.items[0].priceFen, 850)
  assert.equal(legacyOrder.body.order.totalFen, 850)
  pass('订单价格与库存边界', 'SKU 与旧商品订单都忽略客户端金额；SKU/基础库存仅在正式下单扣减')

  // 删除一位用户的收藏不影响另一位；持久化回读前为 buyer1 留一条收藏。
  assert.equal((await json('/api/miniprogram/shop/favorites/prod-old', { method: 'DELETE' }, buyer2)).status, 204)
  assert.equal((await json('/api/miniprogram/shop/favorites/prod-unpublish-later', { method: 'DELETE' }, buyer1)).status, 204)
  assert.equal((await json('/api/miniprogram/shop/favorites', { method: 'POST', body: JSON.stringify({ productId: 'prod-sku' }) }, buyer1)).status, 200)
  const persistedBeforeRestart = JSON.parse(await readFile(join(temp, 'seed/site-data.json'), 'utf8'))
  const persistedCart = persistedBeforeRestart.shopCarts.find((item) => item.userId === 'mpu-buyer1')
  assert.ok(persistedCart)
  assert.equal(persistedCart.items.length, 3)
  assert.ok(persistedCart.items.some((item) => item.productId === 'prod-sku' && item.skuId === 'sku-gold'))
  assert.deepEqual(persistedBeforeRestart.shopFavorites.map((item) => [item.userId, item.productId]).sort(), [['mpu-buyer1', 'prod-category'], ['mpu-buyer1', 'prod-sku']])
  await stopServer()
  startServer()
  await waitForServer()
  cart = (await json('/api/miniprogram/shop/cart', {}, buyer1)).body.cart
  assert.equal(cart.total, 3)
  assert.equal(findLine(cart, 'prod-sku', 'sku-gold').unitPriceFen, 2175)
  assert.equal((await json('/api/miniprogram/shop/favorites', {}, buyer1)).body.total, 2)
  assert.equal((await json('/api/miniprogram/shop/favorites', {}, buyer2)).body.total, 0)
  assert.equal((await json('/api/miniprogram/shop/cart', {}, buyer2)).body.cart.total, 0)
  const persistedAfterRestart = JSON.parse(await readFile(join(temp, 'seed/site-data.json'), 'utf8'))
  assert.equal(persistedAfterRestart.shopCarts.find((item) => item.userId === 'mpu-buyer1').items.length, 3)
  pass('重启持久化', 'HTTP 回读与 JSON 原文在真实服务重启后保持；两位买家数据分离')

  console.log(`PASS shop cart/favorites (${summary.length} groups)`)
  for (const item of summary) console.log(`  ✓ ${item}`)
  console.log('  evidence: isolated SY_STORAGE=json; no production connection; synthetic prices are not the pending 168/368/568/668 catalog mapping')
} finally {
  await stopServer()
  await rm(temp, { recursive: true, force: true })
}
