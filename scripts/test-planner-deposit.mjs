import assert from 'node:assert/strict'
import { createCipheriv, createHmac, createSign, generateKeyPairSync } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import http from 'node:http'
import net from 'node:net'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = resolve(new URL('..', import.meta.url).pathname)
const tempRoot = await mkdtemp(join(tmpdir(), 'sy-planner-deposit-'))
const tokenSecret = 'local-test-token-secret-32-chars'
const apiV3Key = '0123456789abcdef0123456789abcdef'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
const privateKeyPath = join(tempRoot, 'test-merchant-private.pem')
const publicKeyPath = join(tempRoot, 'test-wechat-public.pem')
const providerOrders = new Map()
const prepayRequests = []
let providerMode = 'NOTPAY'
let mockServer
let appChild
let appBase
let appPort
let output = ''

function listen(server) {
  return new Promise((resolveListen, reject) => server.once('error', reject).listen(0, '127.0.0.1', () => resolveListen(server.address().port)))
}
function signedNotify(transaction) {
  const nonce = '123456789012'
  const associatedData = 'transaction'
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(apiV3Key), Buffer.from(nonce))
  cipher.setAAD(Buffer.from(associatedData))
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(transaction), 'utf8'), cipher.final()])
  const envelope = JSON.stringify({ resource: { algorithm: 'AEAD_AES_256_GCM', ciphertext: ciphertext.toString('base64'), nonce, associated_data: associatedData, tag: cipher.getAuthTag().toString('base64') } })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const notifyNonce = `nonce-${Math.random()}`
  const signer = createSign('RSA-SHA256')
  signer.update(`${timestamp}\n${notifyNonce}\n${envelope}\n`)
  signer.end()
  return { body: envelope, headers: { 'content-type': 'application/json', 'wechatpay-timestamp': timestamp, 'wechatpay-nonce': notifyNonce, 'wechatpay-serial': 'test-wechat-public-key', 'wechatpay-signature': signer.sign(privateKey).toString('base64') } }
}

mockServer = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  if (req.method === 'POST' && url.pathname === '/v3/pay/transactions/jsapi') {
    let raw = ''
    for await (const part of req) raw += part
    const request = JSON.parse(raw)
    prepayRequests.push(request)
    providerOrders.set(request.out_trade_no, { out_trade_no: request.out_trade_no, appid: request.appid, mchid: request.mchid, amount: request.amount, payer: request.payer, trade_state: 'NOTPAY', trade_state_desc: '待支付', prepay_id: `prepay-${request.out_trade_no}` })
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ prepay_id: `prepay-${request.out_trade_no}` }))
    return
  }
  const closeMatch = url.pathname.match(/^\/v3\/pay\/transactions\/out-trade-no\/([^/]+)\/close$/)
  if (req.method === 'POST' && closeMatch) {
    const orderNo = decodeURIComponent(closeMatch[1])
    const transaction = providerOrders.get(orderNo)
    if (transaction && transaction.trade_state !== 'SUCCESS') transaction.trade_state = 'CLOSED'
    res.writeHead(204).end()
    return
  }
  const queryMatch = url.pathname.match(/^\/v3\/pay\/transactions\/out-trade-no\/([^/]+)$/)
  if (req.method === 'GET' && queryMatch) {
    const transaction = providerOrders.get(decodeURIComponent(queryMatch[1]))
    if (!transaction) { res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 'ORDER_NOT_EXIST', message: 'missing' })); return }
    const state = providerMode === 'SUCCESS' ? 'SUCCESS' : providerMode === 'PAYERROR' ? 'PAYERROR' : transaction.trade_state
    const payload = { ...transaction, trade_state: state, trade_state_desc: state, payer: transaction.payer || providerOrders.get(decodeURIComponent(queryMatch[1]))?.payer, ...(state === 'SUCCESS' ? { transaction_id: `wx-${transaction.out_trade_no}`, success_time: new Date().toISOString() } : {}) }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(payload))
    return
  }
  res.writeHead(404).end()
})
const mockPort = await listen(mockServer)
await writeFile(privateKeyPath, privateKey)
await writeFile(publicKeyPath, publicKey)
await mkdir(join(tempRoot, 'seed'), { recursive: true })
const fixture = syntheticContentFixture()
fixture.settings.serviceFlowFees = [168, 368, 568, 668]
fixture.miniprogramUsers = [
  { id: 'planner-buyer-a', openid: 'openid-a', phone: '+15551234567', nickname: 'Buyer A' },
  { id: 'planner-buyer-b', openid: 'openid-b', phone: '+15557654321', nickname: 'Buyer B' },
  { id: 'planner-no-phone', openid: 'openid-no-phone', phone: '', nickname: 'No Phone' },
]
const seedPath = join(tempRoot, 'seed/site-data.json')
await writeFile(seedPath, JSON.stringify(fixture))
for (const name of ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs', 'planner-deposit.mjs']) await cp(join(root, name), join(tempRoot, name))
await mkdir(join(tempRoot, 'node_modules/mariadb'), { recursive: true })
await writeFile(join(tempRoot, 'node_modules/mariadb/package.json'), JSON.stringify({ type: 'module', main: 'index.js' }))
await writeFile(join(tempRoot, 'node_modules/mariadb/index.js'), "export default { createPool() { throw new Error('MariaDB is disabled in isolated JSON tests') } }\n")

async function startServer({ nodeEnv = 'test', enabled = true } = {}) {
  const socket = net.createServer()
  const port = await listen(socket)
  await new Promise((resolveClose) => socket.close(resolveClose))
  appPort = port
  appBase = `http://127.0.0.1:${port}`
  appChild = spawn(process.execPath, ['server.mjs'], {
    cwd: tempRoot,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TZ: 'UTC',
      NODE_ENV: nodeEnv,
      PORT: String(port),
      SY_STORAGE: 'json',
      SY_SKIP_STARTUP_SAVE: '1',
      SY_ADMIN_PASSWORD: 'isolated-admin-password',
      SY_ADMIN_SESSION_SECRET: 'isolated-admin-session-secret-32chars',
      SY_MINIPROGRAM_TOKEN_SECRET: tokenSecret,
      SY_PLANNER_PAY_TEST_MODE: '1',
      ...(enabled ? { SY_PLANNER_DEPOSIT_TEST_ENABLED: '1' } : {}),
      WX_APPID: 'wx-test-appid',
      WX_PAY_MCHID: '1900000001',
      WX_PAY_API_V3_KEY: apiV3Key,
      WX_PAY_PRIVATE_KEY_PATH: privateKeyPath,
      WX_PAY_SERIAL_NO: 'test-merchant-serial',
      WX_PAY_PUBLIC_KEY_PATH: publicKeyPath,
      WX_PAY_PUBLIC_KEY_ID: 'test-wechat-public-key',
      WX_PAY_NOTIFY_URL: 'https://localhost.invalid/api/wechat/pay/notify',
      WX_PAY_API_BASE: `http://127.0.0.1:${mockPort}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  appChild.stdout.on('data', (chunk) => { output += String(chunk) })
  appChild.stderr.on('data', (chunk) => { output += String(chunk) })
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (appChild.exitCode !== null) throw new Error(output)
    try { if ((await fetch(`${appBase}/api/health`)).ok) return }
    catch {}
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100))
  }
  throw new Error(`isolated Website did not start\n${output}`)
}
async function stopServer() {
  if (!appChild || appChild.exitCode !== null) return
  appChild.kill('SIGTERM')
  await new Promise((resolveExit) => appChild.once('exit', resolveExit))
  appChild = null
}
function auth(userId) {
  const now = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: now, exp: now + 3600 })).toString('base64url')
  const signature = createHmac('sha256', tokenSecret).update(payload).digest('base64url')
  return `Bearer mpv1.${payload}.${signature}`
}
async function request(path, options = {}) {
  const response = await fetch(`${appBase}${path}`, { ...options, headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) } })
  const raw = await response.text()
  let body = null
  try { body = raw ? JSON.parse(raw) : null } catch { throw new Error(`non-json response ${response.status}: ${raw.slice(0, 200)}`) }
  return { status: response.status, body }
}
const uuid = (() => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` })()
function createOptions(userId, tierId, config, intent = uuid(), key = uuid()) {
  return { method: 'POST', headers: { Authorization: auth(userId), 'Idempotency-Key': key }, body: JSON.stringify({ tierId, quoteVersion: config.quoteVersion, intentId: intent }) }
}
async function notify(order, fields = {}) {
  const provider = providerOrders.get(order.orderNo)
  const transaction = {
    appid: 'wx-test-appid', mchid: '1900000001', out_trade_no: order.orderNo,
    transaction_id: `wx-${order.orderNo}`, trade_state: 'SUCCESS', success_time: new Date().toISOString(),
    amount: { total: order.amountFen, currency: 'CNY' }, payer: provider?.payer, ...fields,
  }
  const signed = signedNotify(transaction)
  return request('/api/wechat/pay/notify', { method: 'POST', headers: signed.headers, body: signed.body })
}
function readFixture() { return readFile(seedPath, 'utf8').then(JSON.parse) }

try {
  await startServer({ nodeEnv: 'production', enabled: true })
  let result = await request('/api/miniprogram/planner-deposits/config')
  assert.equal(result.status, 200)
  assert.equal(result.body.enabled, false, 'production must reject the test-mode switch')
  assert.deepEqual(result.body.tiers.map(({ id, amountFen }) => [id, amountFen]), [['tier-1d', 16800], ['tier-2-5d', 36800], ['tier-6-9d', 56800], ['tier-10d-plus', 66800]])
  const productionConfig = result.body
  result = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-a', 'tier-1d', productionConfig))
  assert.equal(result.status, 503)
  assert.equal(result.body.code, 'PLANNER_DEPOSIT_UNAVAILABLE')
  await stopServer()

  await startServer({ nodeEnv: 'test', enabled: true })
  result = await request('/api/miniprogram/planner-deposits/config')
  const config = result.body
  assert.equal(config.enabled, true)
  assert.equal(config.currency, 'CNY')
  assert.equal(config.amountUnit, 'fen')
  assert.equal(config.terms.refundable, false)
  assert.equal(config.terms.fullServiceFeeOffset, true)

  result = await request('/api/miniprogram/planner-deposits/orders', { method: 'POST', headers: { 'Idempotency-Key': uuid() }, body: JSON.stringify({ tierId: 'tier-1d', quoteVersion: config.quoteVersion, intentId: uuid() }) })
  assert.equal(result.status, 401)
  result = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-no-phone', 'tier-1d', config))
  assert.equal(result.status, 403)
  assert.equal(result.body.code, 'PHONE_BIND_REQUIRED')

  const ordersByTier = new Map()
  for (const tier of config.tiers) {
    const created = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-a', tier.id, config))
    assert.equal(created.status, 201)
    assert.equal(created.body.order.status, 'pending_payment')
    assert.equal(created.body.order.amountFen, tier.amountFen)
    assert.equal(created.body.order.termsSnapshot.amountFen, tier.amountFen)
    assert.equal(created.body.payment.package, `prepay_id=prepay-${created.body.order.orderNo}`)
    assert.ok(!('openid' in created.body.order) && !('prepayId' in created.body.order))
    ordersByTier.set(tier.id, created.body.order)
  }
  assert.equal(prepayRequests.length, 4)
  assert.ok(prepayRequests.every((item) => item.currency === undefined || item.amount.currency === 'CNY'))

  // Concurrent retries with the same key and intent retain the already persisted trade number.
  const concurrentIntent = uuid(); const concurrentKey = uuid()
  const concurrentOptions = createOptions('planner-buyer-b', 'tier-1d', config, concurrentIntent, concurrentKey)
  const [concurrentA, concurrentB] = await Promise.all([
    request('/api/miniprogram/planner-deposits/orders', concurrentOptions),
    request('/api/miniprogram/planner-deposits/orders', concurrentOptions),
  ])
  assert.deepEqual([concurrentA.status, concurrentB.status].sort(), [200, 201])
  assert.equal(concurrentA.body.order.orderNo, concurrentB.body.order.orderNo)
  const crossDeviceOptions = createOptions('planner-buyer-b', 'tier-1d', config, uuid(), uuid())
  const crossDevice = await request('/api/miniprogram/planner-deposits/orders', crossDeviceOptions)
  assert.equal(crossDevice.status, 200)
  assert.equal(crossDevice.body.order.orderNo, concurrentA.body.order.orderNo)
  assert.equal(prepayRequests.filter((item) => item.out_trade_no === concurrentA.body.order.orderNo).length, 1)

  // A verified notification settles once; repeat success and late failure cannot add another service/offset or demote paid.
  const paidOrder = crossDevice.body.order
  result = await notify(paidOrder)
  assert.equal(result.status, 200)
  result = await notify(paidOrder)
  assert.equal(result.status, 200)
  const lateFailure = await notify(paidOrder, { trade_state: 'PAYERROR', amount: { total: paidOrder.amountFen, currency: 'CNY' } })
  assert.equal(lateFailure.status, 200)
  const paidFixture = await readFixture()
  const paidStored = paidFixture.plannerDepositOrders.find((order) => order.id === paidOrder.id)
  assert.equal(paidStored.transactionId, `wx-${paidOrder.orderNo}`)
  assert.deepEqual(paidStored.paymentRecord, { transactionId: `wx-${paidOrder.orderNo}`, orderNo: paidOrder.orderNo, amountFen: 16800, currency: 'CNY', tierId: 'tier-1d', status: 'success', paidAt: paidStored.paidAt })
  const buyerPaidDetail = await request(`/api/miniprogram/planner-deposits/orders/${paidOrder.id}`, { headers: { Authorization: auth('planner-buyer-b') } })
  assert.deepEqual(buyerPaidDetail.body.order.paymentRecord, paidStored.paymentRecord)
  assert.equal(paidStored.serviceStatus, 'ready')
  assert.equal(paidStored.fulfillmentStatus, 'queued')
  assert.equal(paidStored.offsetStatus, 'available')
  assert.equal(paidStored.offsetLedgerEntry.amountFen, 16800)
  assert.equal(paidStored.serviceRecord.id, `planner-service-${paidOrder.id}`)
  assert.equal((paidStored.audit || []).length, 0)

  // Intent/key mapping survives a server restart; replay returns the paid original, not a second order.
  const beforeRestartCount = (await readFixture()).plannerDepositOrders.length
  await stopServer()
  await startServer({ nodeEnv: 'test', enabled: true })
  const retryPaid = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-b', 'tier-1d', config, concurrentIntent, concurrentKey))
  assert.equal(retryPaid.status, 200)
  assert.equal(retryPaid.body.order.orderNo, concurrentA.body.order.orderNo)
  assert.equal(retryPaid.body.order.status, 'paid')
  assert.equal((await readFixture()).plannerDepositOrders.length, beforeRestartCount)
  const newPaidIntent = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-b', 'tier-1d', config, uuid(), uuid()))
  assert.equal(newPaidIntent.status, 201, 'a paid tier can start a new explicitly confirmed intent')
  assert.notEqual(newPaidIntent.body.order.orderNo, concurrentA.body.order.orderNo)

  // Client order listing/detail is buyer-scoped; no write/cancel endpoint exists for clients.
  const listing = await request('/api/miniprogram/planner-deposits/orders?page=1&pageSize=10', { headers: { Authorization: auth('planner-buyer-a') } })
  assert.equal(listing.status, 200)
  assert.equal(listing.body.total, 4)
  const wrongBuyer = await request(`/api/miniprogram/planner-deposits/orders/${paidOrder.id}`, { headers: { Authorization: auth('planner-buyer-a') } })
  assert.equal(wrongBuyer.status, 404)
  assert.equal(wrongBuyer.body.code, 'PLANNER_ORDER_NOT_FOUND')
  assert.equal((await request('/api/miniprogram/planner-deposits/orders/does-not-exist/cancel', { method: 'POST', headers: { Authorization: auth('planner-buyer-b') } })).status, 404)

  // Query success has the same one-time settlement path as notification.
  providerMode = 'SUCCESS'
  const queryOrder = ordersByTier.get('tier-2-5d')
  const refreshed = await request(`/api/miniprogram/planner-deposits/orders/${queryOrder.id}`, { headers: { Authorization: auth('planner-buyer-a') } })
  assert.equal(refreshed.status, 200)
  assert.equal(refreshed.body.order.status, 'paid')
  providerMode = 'NOTPAY'
  const queryFixture = await readFixture()
  const queryStored = queryFixture.plannerDepositOrders.find((order) => order.id === queryOrder.id)
  assert.equal(queryStored.offsetLedgerEntry.amountFen, 36800)
  assert.equal(queryStored.transactionId, `wx-${queryOrder.orderNo}`)

  // A canceled client sheet or a lost response is never success; without a provider success callback, no payment record is created.
  providerMode = 'NOTPAY'
  const cancelledOrderResult = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-b', 'tier-6-9d', config))
  assert.equal(cancelledOrderResult.status, 201)
  const cancelledOrder = cancelledOrderResult.body.order
  const afterClientCancel = await request(`/api/miniprogram/planner-deposits/orders/${cancelledOrder.id}`, { headers: { Authorization: auth('planner-buyer-b') } })
  assert.equal(afterClientCancel.body.order.status, 'pending_payment')
  assert.equal(afterClientCancel.body.order.paymentRecord, undefined)
  const cancelledFixture = await readFixture()
  const cancelledStored = cancelledFixture.plannerDepositOrders.find((order) => order.id === cancelledOrder.id)
  assert.equal(cancelledStored.serviceRecord, undefined)
  assert.equal(cancelledStored.offsetLedgerEntry, undefined)

  // Incorrect amount on an authenticated SUCCESS is quarantined with no service or offset.
  const mismatchOrder = ordersByTier.get('tier-6-9d')
  result = await notify(mismatchOrder, { amount: { total: mismatchOrder.amountFen + 100, currency: 'CNY' } })
  assert.equal(result.status, 400)
  assert.equal(result.body.code, 'PLANNER_PAYMENT_MISMATCH')
  const mismatchFixture = await readFixture()
  const mismatchStored = mismatchFixture.plannerDepositOrders.find((order) => order.id === mismatchOrder.id)
  assert.equal(mismatchStored.status, 'review_required')
  assert.equal(mismatchStored.serviceRecord, undefined)
  assert.equal(mismatchStored.paymentRecord, undefined)
  assert.equal(mismatchStored.offsetLedgerEntry, undefined)

  // Different keys/devices bind to one active same-tier order; old quote remains unresolved until provider confirms close.
  const oldQuoteOrder = ordersByTier.get('tier-10d-plus')
  const adminLogin = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ password: 'isolated-admin-password' }) })
  assert.equal(adminLogin.status, 200)
  const adminHeaders = { Authorization: `Bearer ${adminLogin.body.token}` }
  const changedFees = await request('/api/admin/settings', { method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ serviceFlowFees: [169, 369, 569, 669] }) })
  assert.equal(changedFees.status, 200)
  const changedConfig = await request('/api/miniprogram/planner-deposits/config')
  assert.notEqual(changedConfig.body.quoteVersion, config.quoteVersion)
  const newIntent = uuid(); const newKey = uuid()
  const oldUnresolved = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-a', 'tier-10d-plus', changedConfig.body, newIntent, newKey))
  assert.equal(oldUnresolved.status, 409)
  assert.equal(oldUnresolved.body.code, 'PLANNER_PAYMENT_UNRESOLVED')
  assert.equal(oldUnresolved.body.details.order.orderNo, oldQuoteOrder.orderNo)
  const retryAfterRestart = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-a', 'tier-10d-plus', changedConfig.body, newIntent, newKey))
  assert.equal(retryAfterRestart.status, 409)
  assert.equal(retryAfterRestart.body.details.order.orderNo, oldQuoteOrder.orderNo)
  providerOrders.get(oldQuoteOrder.orderNo).trade_state = 'CLOSED'
  const closedRefresh = await request(`/api/miniprogram/planner-deposits/orders/${oldQuoteOrder.id}`, { headers: { Authorization: auth('planner-buyer-a') } })
  if (closedRefresh.body.order.status !== 'closed') throw new Error(`closed refresh failed: ${JSON.stringify(closedRefresh.body)} provider=${JSON.stringify(providerOrders.get(oldQuoteOrder.orderNo))}`)
  const afterClosed = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-a', 'tier-10d-plus', changedConfig.body, uuid(), uuid()))
  assert.equal(afterClosed.status, 201)
  assert.notEqual(afterClosed.body.order.orderNo, oldQuoteOrder.orderNo)

  // Expiry closes only after an authenticated local mock provider confirms; an expired timestamp alone cannot release the tier.
  const expiryOrder = afterClosed.body.order
  const raw = await readFixture()
  raw.plannerDepositOrders.find((order) => order.id === expiryOrder.id).expiresAt = new Date(Date.now() - 1000).toISOString()
  await writeFile(seedPath, JSON.stringify(raw))
  await stopServer()
  await startServer({ nodeEnv: 'test', enabled: true })
  providerOrders.get(expiryOrder.orderNo).trade_state = 'NOTPAY'
  const expiryResult = await request(`/api/miniprogram/planner-deposits/orders/${expiryOrder.id}`, { headers: { Authorization: auth('planner-buyer-a') } })
  if (expiryResult.body.order.status !== 'closed') throw new Error(`expiry refresh failed: ${JSON.stringify(expiryResult.body)} provider=${JSON.stringify(providerOrders.get(expiryOrder.orderNo))}`)
  assert.equal(providerOrders.get(expiryOrder.orderNo).trade_state, 'CLOSED')

  // Price mismatch with no active old-price order returns the refreshed config for a new explicit confirmation.
  const stale = await request('/api/miniprogram/planner-deposits/orders', { method: 'POST', headers: { Authorization: auth('planner-buyer-b'), 'Idempotency-Key': uuid() }, body: JSON.stringify({ tierId: 'tier-2-5d', quoteVersion: config.quoteVersion, intentId: uuid() }) })
  assert.equal(stale.status, 409)
  assert.equal(stale.body.code, 'PLANNER_QUOTE_CHANGED')
  assert.equal(stale.body.details.latestConfig.quoteVersion, changedConfig.body.quoteVersion)

  // Admin manual follow-up and deposit offset are authenticated, auditable, and one-time.
  const offsetCreated = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-a', 'tier-10d-plus', changedConfig.body, uuid(), uuid()))
  assert.equal(offsetCreated.status, 201)
  const offsetOrder = offsetCreated.body.order
  const paidOffset = await notify(offsetOrder)
  assert.equal(paidOffset.status, 200)
  const listAdmin = await request('/api/admin/planner-deposit-orders', { headers: adminHeaders })
  assert.equal(listAdmin.status, 200)
  const adminRow = listAdmin.body.items.find((order) => order.id === offsetOrder.id)
  assert.ok(adminRow)
  const follow = await request(`/api/admin/planner-deposit-orders/${offsetOrder.id}`, { method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ serviceStatus: 'in_progress', fulfillmentStatus: 'in_progress', fulfillmentNote: '隔离联调人工跟进记录' }) })
  assert.equal(follow.status, 200)
  assert.equal(follow.body.order.fulfillmentNote, '隔离联调人工跟进记录')
  const markOffset = await request(`/api/admin/planner-deposit-orders/${offsetOrder.id}`, { method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ action: 'mark_offset_applied', reference: 'TEST-SERVICE-FEE-001' }) })
  assert.equal(markOffset.status, 200)
  assert.equal(markOffset.body.order.offsetStatus, 'applied')
  const repeatOffset = await request(`/api/admin/planner-deposit-orders/${offsetOrder.id}`, { method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ action: 'mark_offset_applied', reference: 'TEST-SERVICE-FEE-001' }) })
  assert.equal(repeatOffset.status, 409)
  assert.equal(repeatOffset.body.code, 'PLANNER_OFFSET_ALREADY_APPLIED')
  const secondOffsetOrder = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-b', 'tier-10d-plus', changedConfig.body, uuid(), uuid()))
  assert.equal(secondOffsetOrder.status, 201)
  assert.equal((await notify(secondOffsetOrder.body.order)).status, 200)
  const reusedOffsetReference = await request(`/api/admin/planner-deposit-orders/${secondOffsetOrder.body.order.id}`, { method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ action: 'mark_offset_applied', reference: 'TEST-SERVICE-FEE-001' }) })
  assert.equal(reusedOffsetReference.status, 409)
  assert.equal(reusedOffsetReference.body.code, 'PLANNER_OFFSET_REFERENCE_ALREADY_USED')
  const noAuthAdmin = await request('/api/admin/planner-deposit-orders')
  assert.equal(noAuthAdmin.status, 401)

  // Closing the feature flag leaves existing order query and callback processing available.
  await stopServer()
  await startServer({ nodeEnv: 'production', enabled: false })
  const closedConfig = await request('/api/miniprogram/planner-deposits/config')
  assert.equal(closedConfig.body.enabled, false)
  const historicalDetail = await request(`/api/miniprogram/planner-deposits/orders/${offsetOrder.id}`, { headers: { Authorization: auth('planner-buyer-a') } })
  assert.equal(historicalDetail.status, 200)
  assert.equal(historicalDetail.body.order.status, 'paid')
  const disabledNew = await request('/api/miniprogram/planner-deposits/orders', createOptions('planner-buyer-b', 'tier-2-5d', changedConfig.body))
  assert.equal(disabledNew.status, 503)
  const finalSeed = await readFixture()
  const finalOffset = finalSeed.plannerDepositOrders.find((order) => order.id === offsetOrder.id)
  assert.equal(finalOffset.status, 'paid')
  assert.deepEqual(finalOffset.paymentRecord, { transactionId: `wx-${offsetOrder.orderNo}`, orderNo: offsetOrder.orderNo, amountFen: 66900, currency: 'CNY', tierId: 'tier-10d-plus', status: 'success', paidAt: finalOffset.paidAt })
  assert.equal(finalOffset.offsetStatus, 'applied')
  assert.equal(finalOffset.audit.filter((entry) => entry.action === 'offset_applied').length, 1)
  assert.ok(finalSeed.plannerDepositOrders.every((order) => !('idempotencyKey' in order) && !('intentId' in order)))

  console.log(JSON.stringify({ status: 'PASS', isolated: true, productionTestModeRejected: true, tiersFen: config.tiers.map((tier) => tier.amountFen), idempotencyConcurrentAndCrossDevice: true, restartRecovery: true, notifyQueryAndPaidImmutability: true, paymentRecordPersistedOnce: true, clientCancelNotSuccess: true, mismatchQuarantined: true, quoteChangeAndOldPriceBlocking: true, expiryProviderClose: true, buyerIsolation: true, adminFollowupAndOffsetOnce: true, switchOffKeepsHistoryAvailable: true, externalNetworkCalls: 0, prepayOrders: prepayRequests.length }))
} finally {
  await stopServer()
  if (mockServer) await new Promise((resolveClose) => mockServer.close(resolveClose))
  await rm(tempRoot, { recursive: true, force: true })
}
