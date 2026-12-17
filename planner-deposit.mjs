import { createHash, randomBytes } from 'node:crypto'

export const PLANNER_DEPOSIT_TIERS = Object.freeze([
  { id: 'tier-1d', label: '1天', amountFen: 16800 },
  { id: 'tier-2-5d', label: '2–5天', amountFen: 36800 },
  { id: 'tier-6-9d', label: '6–9天', amountFen: 56800 },
  { id: 'tier-10d-plus', label: '10天以上', amountFen: 66800 },
])

export const PLANNER_DEPOSIT_TERMS = Object.freeze({
  isDeposit: true,
  refundable: false,
  fullServiceFeeOffset: true,
  serviceStartsAfterVerifiedPayment: true,
  description: '此款为定金，不是服务总价；定金不可退，后续确认的规划师服务费全额抵扣；经服务端确认支付后开始服务。',
})

export function plannerQuoteVersion(serviceFees = []) {
  const source = JSON.stringify({ tiers: PLANNER_DEPOSIT_TIERS, terms: PLANNER_DEPOSIT_TERMS, serviceFees })
  return `planner-deposit-v1-${createHash('sha256').update(source).digest('hex').slice(0, 16)}`
}

export function plannerDepositConfig(serviceFees, enabled) {
  const safeFees = Array.isArray(serviceFees) && serviceFees.length === PLANNER_DEPOSIT_TIERS.length ? serviceFees : [168, 368, 568, 668]
  const quoteVersion = plannerQuoteVersion(safeFees)
  return {
    enabled: Boolean(enabled),
    quoteVersion,
    currency: 'CNY',
    amountUnit: 'fen',
    terms: PLANNER_DEPOSIT_TERMS,
    tiers: PLANNER_DEPOSIT_TIERS.map((tier, index) => ({ ...tier, amountFen: safeFees[index] * 100, quoteVersion })),
  }
}

export function plannerKeyHash(value) {
  return createHash('sha256').update(String(value)).digest('hex')
}

export function newPlannerOrderId() {
  return `planner-${Date.now().toString(36)}-${randomBytes(10).toString('hex')}`
}

export function newPlannerOutTradeNo() {
  return `SYPL${Date.now().toString(36).toUpperCase()}${randomBytes(8).toString('hex').toUpperCase()}`
}

export function plannerPublicOrder(order) {
  const {
    userId, openid, phone, idempotencyKeyHashes, intentIdHashes, prepayId,
    transactionId, providerTradeState, providerTradeStateDescription,
    serviceRecord, offsetLedgerEntry, audit,
    ...safe
  } = order
  return safe
}

export function plannerAdminOrder(order) {
  const safe = plannerPublicOrder(order)
  return {
    ...safe,
    audit: Array.isArray(order.audit) ? order.audit : [],
    offsetReference: order.offsetReference || '',
    offsetAppliedAt: order.offsetAppliedAt || null,
    reviewReason: order.reviewReason || '',
  }
}

export function plannerOrderSummary(order) {
  const safe = plannerPublicOrder(order)
  return {
    id: safe.id,
    orderNo: safe.orderNo,
    status: safe.status,
    tierId: safe.tierId,
    tierLabel: safe.tierLabel,
    quoteVersion: safe.quoteVersion,
    amountFen: safe.amountFen,
    currency: safe.currency,
    createdAt: safe.createdAt,
    updatedAt: safe.updatedAt,
    expiresAt: safe.expiresAt,
    paymentState: safe.status === 'pending_payment' ? 'pending' : safe.status,
    serviceStatus: safe.serviceStatus,
    fulfillmentStatus: safe.fulfillmentStatus,
    offsetStatus: safe.offsetStatus,
  }
}

export function validPlannerUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''))
}

export function newPlannerOrderNumber() {
  return newPlannerOutTradeNo()
}

export function providerTransactionMatches(order, transaction, config) {
  return transaction?.out_trade_no === order.orderNo
    && transaction?.appid === config.appid
    && transaction?.mchid === config.mchid
    && transaction?.amount?.currency === 'CNY'
    && Number(transaction?.amount?.total) === Number(order.amountFen)
    && transaction?.payer?.openid === order.openid
    && Boolean(transaction?.transaction_id)
}

export function applyPlannerPaymentSuccess(order, transaction, now = new Date().toISOString()) {
  if (order.status === 'paid') return false
  if (order.status !== 'pending_payment') return false
  order.status = 'paid'
  order.transactionId = transaction.transaction_id
  order.paidAt = transaction.success_time || now
  order.providerTradeState = 'SUCCESS'
  order.updatedAt = now
  // The service handoff and full-fee offset are created with the paid transition,
  // in the same persisted record, and never duplicated by later notifications.
  if (!order.serviceRecord) {
    order.serviceRecord = { id: `planner-service-${order.id}`, createdAt: now, status: 'ready' }
  }
  order.serviceStatus = 'ready'
  order.fulfillmentStatus = order.fulfillmentStatus === 'delivered' ? 'delivered' : 'queued'
  if (!order.offsetLedgerEntry) {
    order.offsetLedgerEntry = {
      id: `planner-offset-${order.id}`,
      orderId: order.id,
      userId: order.userId,
      amountFen: order.amountFen,
      currency: order.currency,
      serviceFeeOffset: true,
      createdAt: now,
    }
  }
  order.offsetStatus = 'available'
  return true
}

export function applyPlannerPaymentNonSuccess(order, transaction, now = new Date().toISOString()) {
  if (order.status !== 'pending_payment') return false
  const state = transaction?.trade_state
  order.providerTradeState = state || ''
  order.providerTradeStateDescription = String(transaction?.trade_state_desc || '').slice(0, 160)
  order.lastPaymentCheckAt = now
  order.updatedAt = now
  if (['CLOSED', 'REVOKED'].includes(state)) {
    order.status = 'closed'
    order.closedAt = now
  } else if (state === 'PAYERROR') {
    order.status = 'payment_failed'
    order.failedAt = now
  }
  return true
}
