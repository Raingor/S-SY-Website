// Synthetic HTTP regression. Optional --ui needs a local Playwright and an existing build.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = join(import.meta.dirname, '..')
const temp = await mkdtemp(join(tmpdir(), 'sy-shop-gifts-'))
const seed = join(temp, 'seed/site-data.json')
const persisted = async () => JSON.parse(await readFile(seed, 'utf8'))
const password = randomUUID()
const secret = randomUUID()
const ui = process.argv.includes('--ui')
const orders = '/api/miniprogram/shop/orders'
const adminOrders = '/api/admin/shop-orders'
const profile = '/api/miniprogram/shop/profile'
const stamp = '2026-01-01T00:00:00.000Z'
const address = { name: '测试收件人', phone: '00000000000', detail: '隔离样本地址' }
const items = [{ productId: 'sample', skuId: 'sample-a', quantity: 2, priceFen: 1 }]
const fixture = syntheticContentFixture()
fixture.shopProfile = { name: '测试店铺', freeShipping: false, shippingFeeCny: 4.5 }
fixture.shopProducts = [{
  id: 'sample', title: '规格样本', status: 'published', priceCny: 80, stock: 99, images: ['images/sample.webp'],
  specSchema: [{ name: '款式', options: ['A'] }], createdAt: stamp, updatedAt: stamp,
  skus: [{ id: 'sample-a', name: '测试 A', specs: { 款式: 'A' }, priceCny: 13.25, stock: 30 }],
}]
fixture.miniprogramUsers = ['first', 'second'].map(id => ({ id, openid: `synthetic-${id}`, nickname: '测试买家' }))
const historical = { id: 'legacy', orderNo: 'OLD', userId: 'first', items: [], address, giftNote: '旧订单的祝福', totalFen: 500, totalCny: 5, status: 'completed', createdAt: stamp }
fixture.shopOrders = [historical]
function testBuyer(sub) {
  const iat = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ sub, iat, exp: iat + 3600 })).toString('base64url')
  return `mpv1.${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`
}
const buyer = testBuyer('first')
let server, base
const statuses = {}
async function start() {
  const listener = net.createServer().listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const port = listener.address().port
  await new Promise(resolve => listener.close(resolve))
  base = `http://127.0.0.1:${port}`
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: temp, stdio: ['ignore', 'ignore', 'inherit'],
    env: { HOME: temp, PATH: process.env.PATH, PORT: String(port), SY_STORAGE: 'json', SY_ADMIN_PASSWORD: password, SY_MINIPROGRAM_TOKEN_SECRET: secret },
  })
  for (let i = 0; i < 100 && server.exitCode === null; i++) {
    try { if ((await fetch(base + '/api/health')).ok) return } catch {}
    await sleep(100)
  }
  throw new Error('Isolated server did not start')
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode) return
  const done = once(server, 'exit')
  server.kill()
  await done
}
async function request(path, token, method = 'GET', body, expected = 200) {
  const res = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  assert.equal(res.status, expected, `${method} ${path}: ${res.status} ${data.code || ''}`)
  statuses[res.status] = (statuses[res.status] || 0) + 1
  return data
}
const create = (extra, status = 201) => request(orders, buyer, 'POST', { items, address, ...extra }, status)
const login = async () => (await request('/api/auth/login', null, 'POST', { password })).token
const gift = ({ giftBoxType, giftBoxLabel, giftCard, giftNote }) => ({ giftBoxType, giftBoxLabel, giftCard, giftNote })
const empty = { giftBoxType: '', giftBoxLabel: '', giftCard: null, giftNote: '' }
const selected = { giftBoxType: 'standard', giftBoxLabel: '标准礼盒', giftCard: true, giftNote: '生日快乐！\n愿你天天开心 🎁' }

async function checkAdmin(orderNo) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    page.setDefaultTimeout(8000)
    await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort())
    await page.goto(base + '/manage-9f3k7')
    await page.locator('.login-screen input').fill(password)
    await page.locator('.login-submit').click()
    await page.getByText('商品与售卖', { exact: true }).first().click()
    await page.locator('.el-menu-item').getByText('商品订单', { exact: true }).first().click()
    const row = page.locator('tr').filter({ hasText: orderNo })
    assert.match(await row.innerText(), /标准礼盒\s*附祝福卡 · 有赠言/)
    assert.match(await page.locator('tr').filter({ hasText: 'OLD' }).innerText(), /礼盒未指定\s*卡片未指定 · 有赠言/)
    await row.getByText('查看').click()
    const meta = page.locator('.shop-order-meta')
    await meta.getByText('标准礼盒', { exact: true }).waitFor()
    assert.ok((await meta.innerText()).includes(selected.giftNote))
    assert.ok((await meta.innerText()).includes('附祝福卡'))
    await page.locator('.shop-order-detail .el-loading-mask').waitFor({ state: 'hidden' })
    assert.equal(await meta.evaluate(el => getComputedStyle(el).display), 'grid')
    assert.equal(await meta.locator('.shop-order-gift-note').evaluate(el => getComputedStyle(el).whiteSpace), 'pre-wrap')
    await meta.screenshot({ path: join(root, 'diagnostics/shop-gifts/admin.png'), animations: 'disabled' })
    console.log('PASS admin list and detail', await page.evaluate(() => [innerWidth, innerHeight]))
  } finally { await browser.close() }
}

try {
  await mkdir(join(temp, 'seed'))
  for (const file of ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs', 'planner-deposit.mjs', ...(ui ? ['index.html', 'dist/index.html'] : [])]) {
    await cp(join(root, file), join(temp, file))
  }
  await symlink(join(root, 'node_modules'), join(temp, 'node_modules'), 'dir')
  await writeFile(seed, JSON.stringify(fixture))
  await start()
  const options = { boxTypes: [{ type: 'standard', label: '标准礼盒' }], cardEnabled: true, noteMaxLength: 200 }
  assert.deepEqual((await request(profile)).giftOptions, options)
  const admin = await login()
  assert.equal((await request(orders, null, 'POST', { items, address, giftCard: true }, 401)).code, 'MINIPROGRAM_LOGIN_REQUIRED')
  await request(adminOrders, null, 'GET', undefined, 401)
  const old = (await request(orders + '/legacy', buyer)).order
  assert.deepEqual(gift(old), { ...empty, giftNote: historical.giftNote })
  assert.equal(old.shopSnapshot, null)
  assert.equal(old.feeBreakdown.payableFen, 500)
  assert.deepEqual(gift(await request(adminOrders + '/legacy', admin)), gift(old))
  console.log('PASS public options, authentication and legacy snapshot')

  const before = await persisted()
  for (const [field, values, code] of [
    ['giftBoxType', ['classic', ' standard ', null, true, 0, [], {}], 'SHOP_GIFT_BOX_INVALID'],
    ['giftCard', ['true', 0, null, [], {}], 'SHOP_GIFT_CARD_INVALID'],
    ['giftNote', [null, 7, false, [], {}], 'SHOP_GIFT_NOTE_INVALID'],
  ]) {
    for (const value of values) assert.equal((await create({ [field]: value }, 422)).code, code)
  }
  const long = '🎁'.repeat(201)
  assert.equal((await create({ giftCard: false, giftNote: '非空' }, 422)).code, 'SHOP_GIFT_CARD_INVALID')
  for (const extra of [{ giftCard: true }, { giftBoxType: '' }, { giftBoxType: 'standard' }]) {
    assert.equal((await create({ ...extra, giftNote: long }, 422)).code, 'SHOP_GIFT_NOTE_INVALID')
  }
  assert.equal((await create({ items: [{ productId: 'sample', quantity: 1 }], ...selected }, 422)).code, 'SHOP_SKU_REQUIRED')
  assert.deepEqual((await persisted()).shopOrders, before.shopOrders)
  assert.deepEqual((await persisted()).shopProducts, before.shopProducts)
  console.log('PASS invalid inputs leave orders and stock unchanged')

  const { order } = await create({ ...selected, giftNote: `  ${selected.giftNote}  `, giftBoxLabel: '忽略', giftFeeFen: 200, discountFen: 400, totalFen: 1, remark: '业务备注' })
  assert.deepEqual(gift(order), selected)
  assert.equal(order.status, 'pending_confirm')
  assert.equal(order.remark, '业务备注')
  assert.equal(order.totalFen, 3100)
  assert.deepEqual(order.feeBreakdown, { goodsFen: 2650, goodsCny: 26.5, shippingFen: 450, shippingCny: 4.5, discountFen: 0, discountCny: 0, payableFen: 3100, payableCny: 31 })
  assert.deepEqual(order.items[0].specs, { 款式: 'A' })
  assert.equal(order.items[0].priceFen, 1325)
  assert.equal((await persisted()).shopProducts[0].skus[0].stock, 28)
  assert.equal('giftFeeFen' in order, false)
  console.log('PASS authoritative label, SKU price, shipping, stock and pending confirmation')

  const boundary = '🎁'.repeat(200)
  for (const [input, expected] of [
    [{}, empty],
    [{ giftBoxType: '', giftCard: false, giftNote: '  ' }, { ...empty, giftCard: false }],
    [{ giftCard: true }, { ...empty, giftCard: true }],
    [{ giftBoxType: 'standard' }, { ...selected, giftCard: null, giftNote: '' }],
    [{ giftNote: long }, { ...empty, giftNote: boundary }],
    [{ giftNote: boundary, giftCard: true }, { ...empty, giftCard: true, giftNote: boundary }],
  ]) {
    const result = (await create(input)).order
    assert.deepEqual(gift(result), expected)
    assert.deepEqual(result.feeBreakdown, order.feeBreakdown)
  }
  console.log('PASS optional box/card, explicit false, Unicode boundary and old-client truncation')

  const detail = '/' + order.id
  assert.equal((await request(orders + detail, testBuyer('second'), 'GET', undefined, 404)).code, 'SHOP_ORDER_NOT_FOUND')
  assert.equal((await request(orders, testBuyer('second'))).total, 0)
  const updated = await request(adminOrders + detail, admin, 'PATCH', { status: 'confirmed', giftCard: false, giftNote: '忽略', giftBoxType: '' })
  assert.deepEqual(gift(updated), selected)
  assert.equal(updated.status, 'confirmed')
  await request('/api/admin/shop-profile', admin, 'PATCH', { name: '更名后', shippingFeeCny: 9 })
  const saved = await persisted()
  assert.deepEqual(gift(saved.shopOrders.find(row => row.id === order.id)), selected)
  assert.deepEqual(saved.shopOrders.find(row => row.id === historical.id), historical)
  await stop()
  await start()
  const nextAdmin = await login()
  for (const [path, token] of [[orders, buyer], [adminOrders, nextAdmin]]) {
    const list = await request(path, token)
    assert.deepEqual(gift(list.items.find(row => row.id === order.id)), selected)
    const result = await request(path + detail, token)
    const row = result.order || result
    assert.deepEqual(gift(row), selected)
    assert.equal(row.shopSnapshot.name, '测试店铺')
    assert.deepEqual(row.feeBreakdown, order.feeBreakdown)
    assert.equal(row.status, 'confirmed')
  }
  assert.deepEqual((await persisted()).shopOrders, saved.shopOrders)
  console.log('PASS buyer isolation, admin PATCH, disk, restart, buyer/admin lists and details')
  if (ui) await checkAdmin(order.orderNo)
  const cancelled = await request(adminOrders + detail, nextAdmin, 'PATCH', { status: 'cancelled' })
  assert.deepEqual(gift(cancelled), selected)
  assert.equal((await persisted()).shopProducts[0].skus[0].stock, 18)
  console.log('PASS cancel restores SKU stock', statuses)
} finally {
  await stop()
  await rm(temp, { recursive: true, force: true })
}
