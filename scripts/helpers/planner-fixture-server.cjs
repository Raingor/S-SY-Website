'use strict'

const http = require('node:http')
const crypto = require('node:crypto')

const HOST = '127.0.0.1'
const PORT = 48871
const quoteVersion = 'fixture-planner-v1'
const tiers = [
  { id: 'tier-1d', label: '1天', amountFen: 16800, quoteVersion },
  { id: 'tier-2-5d', label: '2–5天', amountFen: 36800, quoteVersion },
  { id: 'tier-6-9d', label: '6–9天', amountFen: 56800, quoteVersion },
  { id: 'tier-10d-plus', label: '10天以上', amountFen: 66800, quoteVersion },
]
const terms = {
  isDeposit: true,
  refundable: false,
  fullServiceFeeOffset: true,
  serviceStartsAfterVerifiedPayment: true,
  description: 'fixture only: deposit, not total price; non-refundable; offsets the full later service fee; service starts after verified payment.',
}
const orders = []
const keyMap = new Map()
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:48871')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  if (req.method === 'OPTIONS') { res.writeHead(204).end(); return }
  const url = new URL(req.url, `http://${HOST}:${PORT}`)
  if (url.pathname === '/health' || url.pathname === '/api/health') {
    res.writeHead(200).end(JSON.stringify({ ok: true, fixture: true, bind: `${HOST}:${PORT}`, externalNetwork: false }))
    return
  }
  if (url.pathname === '/api/miniprogram/planner-deposits/config' && req.method === 'GET') {
    res.writeHead(200).end(JSON.stringify({ enabled: false, testOnly: true, quoteVersion, currency: 'CNY', amountUnit: 'fen', terms, tiers }))
    return
  }
  const auth = String(req.headers.authorization || '')
  const buyer = auth === 'Bearer fixture-buyer-a' ? 'fixture-buyer-a' : auth === 'Bearer fixture-buyer-b' ? 'fixture-buyer-b' : ''
  if (url.pathname.startsWith('/api/miniprogram/planner-deposits/orders') && !buyer) {
    res.writeHead(401).end(JSON.stringify({ code: 'MINIPROGRAM_LOGIN_REQUIRED', error: 'fixture auth: use Bearer fixture-buyer-a or fixture-buyer-b' }))
    return
  }
  if (url.pathname === '/api/miniprogram/planner-deposits/orders' && req.method === 'POST') {
    let raw = ''
    req.on('data', (chunk) => { raw += chunk; if (raw.length > 8192) req.destroy() })
    req.on('end', () => {
      let input
      try { input = JSON.parse(raw || '{}') } catch { res.writeHead(400).end(JSON.stringify({ code: 'INVALID_JSON', error: 'invalid JSON' })); return }
      const tier = tiers.find((item) => item.id === input.tierId)
      const idempotencyKey = String(req.headers['idempotency-key'] || '')
      const intentId = String(input.intentId || '')
      if (!tier) { res.writeHead(422).end(JSON.stringify({ code: 'PLANNER_TIER_INVALID', error: 'invalid tier' })); return }
      if (!idempotencyKey || !intentId) { res.writeHead(422).end(JSON.stringify({ code: 'PLANNER_IDEMPOTENCY_KEY_INVALID', error: 'Idempotency-Key and intentId are required' })); return }
      if (input.quoteVersion !== quoteVersion) { res.writeHead(409).end(JSON.stringify({ code: 'PLANNER_QUOTE_CHANGED', error: 'fixture quote changed', details: { latestConfig: { enabled: false, quoteVersion, currency: 'CNY', amountUnit: 'fen', terms, tiers } } })); return }
      const mapKey = `${buyer}:${idempotencyKey}:${intentId}`
      let order = keyMap.get(mapKey)
      if (!order) {
        const now = new Date().toISOString()
        order = {
          id: `fixture-${crypto.randomBytes(6).toString('hex')}`,
          orderNo: `TEST-${crypto.randomBytes(8).toString('hex').toUpperCase()}`,
          status: 'pending_payment', tierId: tier.id, tierLabel: tier.label, quoteVersion,
          amountFen: tier.amountFen, currency: 'CNY', termsSnapshot: { ...terms, tierId: tier.id, tierLabel: tier.label, amountFen: tier.amountFen, quoteVersion, currency: 'CNY' },
          createdAt: now, updatedAt: now, expiresAt: new Date(Date.now() + 7200000).toISOString(),
          paymentState: 'pending', serviceStatus: 'not_started', fulfillmentStatus: 'not_started', offsetStatus: 'not_created',
          buyerId: buyer,
        }
        orders.push(order)
        keyMap.set(mapKey, order)
      }
      const { buyerId, ...safeOrder } = order
      res.writeHead(201).end(JSON.stringify({ order: safeOrder, payment: null, paymentState: 'unavailable', fixture: true }))
    })
    return
  }
  if (url.pathname === '/api/miniprogram/planner-deposits/orders' && req.method === 'GET') {
    const items = orders.filter((order) => order.buyerId === buyer).map(({ buyerId, ...order }) => order)
    res.writeHead(200).end(JSON.stringify({ items, total: items.length, page: 1, pageSize: 10, hasMore: false, fixture: true }))
    return
  }
  const detail = url.pathname.match(/^\/api\/miniprogram\/planner-deposits\/orders\/([^/]+)$/)
  if (detail && req.method === 'GET') {
    const order = orders.find((item) => item.id === decodeURIComponent(detail[1]) && item.buyerId === buyer)
    if (!order) { res.writeHead(404).end(JSON.stringify({ code: 'PLANNER_ORDER_NOT_FOUND', error: 'order not found' })); return }
    const { buyerId, ...safeOrder } = order
    res.writeHead(200).end(JSON.stringify({ order: safeOrder, paymentState: 'pending', fixture: true }))
    return
  }
  if (url.pathname.startsWith('/api/miniprogram/planner-deposits/orders/') && req.method !== 'GET') {
    res.writeHead(405).end(JSON.stringify({ code: 'METHOD_NOT_ALLOWED', error: 'client fixture is query-only for existing orders' }))
    return
  }
  res.writeHead(404).end(JSON.stringify({ code: 'NOT_FOUND', error: 'fixture route not found' }))
})

server.on('error', (error) => {
  console.error(`planner fixture failed to bind ${HOST}:${PORT}: ${error.code || error.message}`)
  process.exitCode = 1
})
server.listen(PORT, HOST, () => {
  console.log(`planner deposit fixture listening at http://${HOST}:${PORT}; no external network, no real payment; Ctrl-C to stop`)
})

function shutdown() {
  server.close(() => process.exit(0))
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
