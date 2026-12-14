const textValue = (value) => value == null ? '' : String(value).trim()

function firstText(record, keys) {
  for (const key of keys) {
    const value = textValue(record?.[key])
    if (value) return value
  }
  return ''
}

export function bookingDateValue(value) {
  const text = textValue(value)
  const match = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
  if (!match) return text
  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`
}

export function isBookingDateOnly(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(textValue(value))
}

export function normalizeMiniProgramBooking(record) {
  const source = record && typeof record === 'object' && !Array.isArray(record) ? record : {}
  return {
    ...source,
    bookingDate: bookingDateValue(source.bookingDate),
    duration: firstText(source, ['duration', 'serviceLength']),
    travelers: firstText(source, ['travelers', 'people']),
    route: firstText(source, ['route', 'requirements', 'description']),
  }
}

export function miniProgramBookingPayload(record) {
  const payload = { ...record }
  for (const [key, aliases] of Object.entries({ duration: ['serviceLength'], travelers: ['people'], route: ['requirements', 'description'] })) {
    for (const alias of aliases) {
      if (Object.prototype.hasOwnProperty.call(payload, alias)) payload[alias] = payload[key]
    }
  }
  return payload
}

export function bookingContactTypeLabel(value) {
  const type = textValue(value)
  return ({ phone: '手机号', wechat: '微信' })[type] || type || '未标注'
}
