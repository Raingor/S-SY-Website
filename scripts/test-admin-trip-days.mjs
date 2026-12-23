import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/admin-vue/AdminApp.vue', import.meta.url), 'utf8')
const sandbox = {
  window: { location: { origin: 'http://fixture.invalid' } },
  sessionStorage: { getItem: () => null },
  VisitorGuideEditor: {}, ShopSkuEditor: {}, attractionEditorFieldGroups: [], attractionFieldGroup: () => 'hidden', matchesAttractionAudio: () => true,
}
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1]
vm.runInNewContext(script.replace(/^import .*$/gm, '').replace('export default {', 'globalThis.component = {') + '\nglobalThis.fields = fields', sandbox)
const { component, fields } = sandbox
const writes = []
const messages = []
const admin = {
  ...component.methods,
  active: 'customTrips', currentMenu: fields.customTrips,
  data: { attractions: [{ id: 'acropolis', name: '雅典卫城' }, { id: 'parthenon', name: '帕特农神庙' }] },
  captureListPosition() {}, $nextTick(fn) { fn() }, $set(target, key, value) { target[key] = value },
  $refs: { editForm: { validate(done) { done(true) }, clearValidate() {} } },
  $message: { success() {}, error(message) { messages.push(message) } },
  async loadAll() {},
  async request(path, options) {
    const payload = JSON.parse(options.body)
    writes.push({ path, method: options.method, payload })
    return { ...payload, id: 'fixture' }
  },
}
const clone = value => JSON.parse(JSON.stringify(value))
const notices = [{ title: '出发前', items: ['带好证件'] }]
const row = { id: 'fixture', client: '合成客户', status: 'archived', period: '2027-01-01 ~ 2027-01-02', notices }

admin.startCreate()
assert.equal(admin.editor.fields.find(f => f.key === 'days').type, 'tripDays')
assert.equal(admin.editor.fields.find(f => f.key === 'notices').type, 'tripNotices')
assert.ok(!admin.editor.fields.some(f => f.type === 'json'))
assert.equal(admin.form.days.length, 0)
assert.equal(admin.form.notices.length, 0)
assert.ok(!('days' in admin.jsonFields))
assert.ok(!('notices' in admin.jsonFields))
assert.deepEqual(Array.from(admin.tripServiceOptionsFor({ services: [] }), o => o.value), ['接送', '包车', '陪同', '讲解', '酒店', '门票', '机票', '船票', '餐厅'])
assert.deepEqual(Array.from(admin.tripPeriodOptionsFor({})), ['上午', '中午', '下午', '晚上'])
admin.fillTemplate()
assert.ok(admin.form.days[0].slots.length >= 2)
assert.ok(admin.form.days[0].slots.some(s => s.desc && s.services.length && s.attractionIds.length))
assert.ok(admin.form.notices.length > 0)
admin.syncTripPeriod(null)
assert.equal(admin.form.period, '')
admin.dateRange = row.period.split(' ~ ')
admin.syncTripPeriod(admin.dateRange)
assert.equal(admin.form.period, row.period)
admin.removeArrayEntry('days', 0)
admin.removeTripNoticeGroup(0)
admin.addTripDay()
admin.addTripDay()
admin.addTripSlot(admin.form.days[0])
admin.form.days[0].date = '0101'
admin.form.days[0].city = '雅典'
admin.form.days[0].slots[1].period = '上午'
admin.form.days[0].slots[1].time = '09:30'
admin.form.days[0].slots[1].text = '早餐'
admin.form.days[0].slots[1].desc = '酒店自助早餐'
admin.form.days[0].slots[1].services.push('餐厅')
admin.form.days[0].slots[1].attractionIds.push('acropolis')
admin.form.days[0].slots[0].services.push('接送')
assert.equal(admin.form.days[1].slots[0].services.length, 0)
admin.addTripNoticeGroup()
admin.form.notices[0].title = '出发前'
admin.form.notices[0].items[0] = '带好证件'
admin.addTripNoticeItem(admin.form.notices[0])
admin.form.notices[0].items[1] = '确认护照'
admin.removeTripNoticeItem(admin.form.notices[0], 1)
const entered = clone(admin.form.days)
const enteredNotices = clone(admin.form.notices)
admin.fillTemplate()
assert.deepEqual(clone(admin.form.days), entered)
assert.deepEqual(clone(admin.form.notices), enteredNotices)
await admin.saveEditor(true)
assert.equal(writes[0].method, 'POST')
assert.deepEqual(writes[0].payload.days, entered)
assert.deepEqual(writes[0].payload.notices, enteredNotices)
assert.deepEqual(clone(admin.form.days), entered)
console.log('PASS empty → sample → two days, services/attractions, notices, template preservation and reopen')

const history = [{ date: '0101', city: null, custom: 12, slots: [{ period: '黄昏', time: null, text: '原文', desc: '说明', services: ['陪同', '夜游'], attractionIds: ['x'], extra: { flag: false } }] }, { slots: null }, {}]
const historyNotices = [{ title: '服务须知', items: ['第一条'], custom: 7 }]
admin.openEditor({ ...row, days: JSON.stringify([{ ...history[0], slots: JSON.stringify(history[0].slots) }, ...history.slice(1)]), notices: JSON.stringify(historyNotices) }, false)
assert.deepEqual(clone(admin.form.days), history)
assert.deepEqual(clone(admin.form.notices), historyNotices)
assert.equal(admin.editor.daysError, '')
assert.equal(admin.editor.noticesError, '')
assert.ok(admin.tripServiceOptionsFor(history[0].slots[0]).some(o => o.value === '夜游'))
assert.ok(admin.tripAttractionOptionsFor(history[0].slots[0]).some(o => o.value === 'x'))
assert.ok(admin.tripPeriodOptionsFor(history[0].slots[0]).includes('黄昏'))
admin.form.days[0].slots[0].text = '更新'
admin.form.days[0].slots[0].desc = '更新说明'
admin.form.days[0].slots[0].services.push('包车')
admin.form.days[0].slots[0].attractionIds = ['acropolis']
admin.addTripSlot(admin.form.days[1])
admin.addTripSlot(admin.form.days[2])
admin.form.days[1].slots[0].period = '中午'
admin.removeArrayEntry('days', 1)
admin.form.notices[0].items.push('第二条')
await admin.saveEditor(true)
assert.equal(writes[1].method, 'PATCH')
assert.equal(writes[1].path, '/admin/customTrips/fixture')
const edited = clone(history[0])
edited.slots[0].text = '更新'
edited.slots[0].desc = '更新说明'
edited.slots[0].services = ['陪同', '夜游', '包车']
edited.slots[0].attractionIds = ['acropolis']
assert.deepEqual(writes[1].payload.days[0], edited)
assert.equal(writes[1].payload.days.length, 2)
assert.equal(writes[1].payload.days[1].slots.length, 1)
assert.equal(writes[1].payload.status, 'archived')
assert.deepEqual(writes[1].payload.notices, [{ title: '服务须知', items: ['第一条', '第二条'], custom: 7 }])
admin.openEditor({ ...row, days: [{ date: '0101', city: '雅典', slots: [{ period: '上午', text: '旧标题' }] }], notices: [] }, false)
const legacySlot = admin.form.days[0].slots[0]
admin.$set(legacySlot, 'desc', '新增说明')
admin.$set(legacySlot, 'services', ['餐厅'])
admin.$set(legacySlot, 'attractionIds', [])
await admin.saveEditor(true)
assert.deepEqual(writes[2].payload.days[0].slots[0], { period: '上午', text: '旧标题', desc: '新增说明', services: ['餐厅'], attractionIds: [] })
console.log('PASS history, nested JSON, legacy services/period/attractionIds and unknown fields preserved and editable')

const writeCountBeforeNulls = writes.length
admin.openEditor({ ...row, days: null, notices: null }, false)
assert.equal(admin.form.days, null)
assert.equal(admin.form.notices, null)
await admin.saveEditor(true)
assert.equal(writes[writeCountBeforeNulls].payload.days, null)
assert.equal(writes[writeCountBeforeNulls].payload.notices, null)
admin.addTripDay()
assert.equal(admin.form.days.length, 1)
admin.addTripNoticeGroup()
assert.equal(admin.form.notices.length, 1)
for (const [value, expected] of [['', []], ['  ', []], ['[]', []], [[], []]]) {
  admin.openEditor({ ...row, notices: value }, false)
  assert.equal(admin.editor.noticesError, '')
  assert.deepEqual(clone(admin.form.notices), expected)
}
assert.deepEqual(messages, [])
console.log('PASS null/empty compatibility and add from null')

const malformedDays = ['[bad', '{}', [null], [{ slots: [null] }], [{ slots: '[]' }, { slots: 'bad' }], [{ slots: [{ text: {} }] }], [{ slots: [{ desc: {} }] }], [{ slots: [{ services: '接送' }] }], [{ slots: [{ attractionIds: {} }] }]]
const writesBeforeMalformedDays = writes.length
for (const days of malformedDays) {
  admin.openEditor({ ...row, days }, false)
  assert.deepEqual(clone(admin.form.days), days)
  admin.fillTemplate()
  assert.deepEqual(clone(admin.form.days), days)
  await admin.saveEditor(true)
  assert.equal(admin.recordEditorTab, 'schedule')
  assert.match(messages.at(-1), /格式异常/)
}
assert.equal(messages.length, malformedDays.length)
assert.equal(writes.length, writesBeforeMalformedDays)
console.log('PASS invalid days and slots remain intact and block saves')

messages.length = 0
const malformedNotices = ['[bad', '{}', [null], [{ title: {}, items: [] }], [{ title: 'x', items: 'bad' }], [{ title: 'x', items: [{}] }], [{ title: 'x', items: ['ok', null] }]]
const writesBeforeMalformedNotices = writes.length
for (const badNotices of malformedNotices) {
  admin.openEditor({ ...row, notices: badNotices }, false)
  assert.deepEqual(clone(admin.form.notices), badNotices)
  assert.match(admin.editor.noticesError, /须知格式异常/)
  admin.fillTemplate()
  assert.deepEqual(clone(admin.form.notices), badNotices)
  await admin.saveEditor(true)
  assert.equal(admin.recordEditorTab, 'schedule')
  assert.match(messages.at(-1), /须知格式异常/)
}
assert.equal(messages.length, malformedNotices.length)
assert.equal(writes.length, writesBeforeMalformedNotices)
console.log('PASS invalid notices remain intact and block saves')
