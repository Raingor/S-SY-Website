import { createHash, randomBytes } from 'node:crypto'

export const PLANNER_DEPOSIT_CONTENT_DEFAULTS = Object.freeze({
  shared: Object.freeze({
    eyebrow: 'PLANNER SERVICE',
    title: '旅行规划师｜定制行程方案费',
    feeNote: '按计划出行天数选择对应档位，支付后启动专属行程定制服务。',
    feePrompt: '此金额为行程方案设计服务费，可抵扣后续总服务费。',
    cta: '支付定制方案费',
    selected: '所选服务档位',
    amount: '方案费用',
    depositEmphasis: '此金额为行程方案设计服务费，可抵扣后续总服务费。',
    rulesTitle: '费用说明',
    ruleNonRefundable: '本费用为定制行程方案设计服务费。',
    ruleCredit: '支付成功并经服务端确认后，该笔费用可全额抵扣后续总服务费。',
    ruleStarts: '服务确认支付成功后开始定制工作。',
  }),
  tiers: Object.freeze([
    Object.freeze({ id: 'tier-1d', label: '1 天', title: '旅行规划师｜定制行程方案费', intro: '按计划出行天数选择对应档位，支付成功后开始规划师定制服务。', purposeTitle: '费用用途', purpose: '用于旅行规划师专属行程方案设计服务；服务端确认支付成功后启动定制工作。' }),
    Object.freeze({ id: 'tier-2-5d', label: '2–5 天', title: '旅行规划师｜定制行程方案费', intro: '按计划出行天数选择对应档位，支付成功后开始规划师定制服务。', purposeTitle: '费用用途', purpose: '用于旅行规划师专属行程方案设计服务；服务端确认支付成功后启动定制工作。' }),
    Object.freeze({ id: 'tier-6-9d', label: '6–9 天', title: '旅行规划师｜定制行程方案费', intro: '按计划出行天数选择对应档位，支付成功后开始规划师定制服务。', purposeTitle: '费用用途', purpose: '用于旅行规划师专属行程方案设计服务；服务端确认支付成功后启动定制工作。' }),
    Object.freeze({ id: 'tier-10d-plus', label: '10 天以上', title: '旅行规划师｜定制行程方案费', intro: '按计划出行天数选择对应档位，支付成功后开始规划师定制服务。', purposeTitle: '费用用途', purpose: '用于旅行规划师专属行程方案设计服务；服务端确认支付成功后启动定制工作。' }),
  ]),
})

const plannerContentText = (value, fallback, max = 500) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback

export function normalizePlannerDepositContent(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const incomingShared = source.shared && typeof source.shared === 'object' && !Array.isArray(source.shared) ? source.shared : {}
  const shared = Object.fromEntries(Object.entries(PLANNER_DEPOSIT_CONTENT_DEFAULTS.shared).map(([key, fallback]) => [key, plannerContentText(incomingShared[key], fallback)]))
  const incomingTiers = Array.isArray(source.tiers) ? source.tiers : []
  const tiers = PLANNER_DEPOSIT_CONTENT_DEFAULTS.tiers.map((fallback) => {
    const incoming = incomingTiers.find((item) => item && item.id === fallback.id) || {}
    return {
      id: fallback.id,
      label: plannerContentText(incoming.label, fallback.label, 80),
      title: plannerContentText(incoming.title, fallback.title, 160),
      intro: plannerContentText(incoming.intro, fallback.intro, 1000),
      purposeTitle: plannerContentText(incoming.purposeTitle, fallback.purposeTitle, 120),
      purpose: plannerContentText(incoming.purpose, fallback.purpose, 1000),
    }
  })
  return { shared, tiers }
}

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
  description: '本费用为定制行程方案设计服务费；支付成功并经服务端确认后开始定制工作，该笔费用可全额抵扣后续总服务费。',
})

export function plannerQuoteVersion(serviceFees = []) {
  const source = JSON.stringify({ tiers: PLANNER_DEPOSIT_TIERS, terms: PLANNER_DEPOSIT_TERMS, serviceFees })
  return `planner-deposit-v1-${createHash('sha256').update(source).digest('hex').slice(0, 16)}`
}

export function plannerDepositConfig(serviceFees, enabled, contentInput) {
  const content = normalizePlannerDepositContent(contentInput)
  const safeFees = Array.isArray(serviceFees) && serviceFees.length === PLANNER_DEPOSIT_TIERS.length ? serviceFees : [168, 368, 568, 668]
  const quoteVersion = plannerQuoteVersion(safeFees)
  const tiers = PLANNER_DEPOSIT_TIERS.map((tier, index) => ({ ...tier, label: content.tiers[index].label, amountFen: safeFees[index] * 100, quoteVersion }))
  return {
    enabled: Boolean(enabled),
    quoteVersion,
    currency: 'CNY',
    amountUnit: 'fen',
    terms: PLANNER_DEPOSIT_TERMS,
    content,
    tiers,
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
  if (order.paymentRecord == null) {
    order.paymentRecord = {
      transactionId: transaction.transaction_id,
      orderNo: order.orderNo,
      amountFen: order.amountFen,
      currency: order.currency,
      tierId: order.tierId,
      status: 'success',
      paidAt: order.paidAt,
    }
  }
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
