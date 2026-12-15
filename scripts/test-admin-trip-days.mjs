import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/admin-vue/AdminApp.vue', import.meta.url), 'utf8')
const sandbox = {
  window: { location: { origin: 'http://fixture.invalid' } },
  sessionStorage: { getItem: () => null },
  VisitorGuideEditor: {}, attractionEditorFieldGroups: [], attractionFieldGroup: () => 'hidden', matchesAttractionAudio: () => true,
}
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1]
vm.runInNewContext(script.replace(/^import .*$/gm, '').replace('export default {', 'globalThis.component = {') + '\nglobalThis.fields = fields', sandbox)
const { component, fields } = sandbox
const writes = []
const messages = []
const admin = {
  ...component.methods,
  active: 'customTrips', currentMenu: fields.customTrips,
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
assert.equal(admin.form.days.length, 0)
assert.ok(!('days' in admin.jsonFields))
admin.fillTemplate()
assert.ok(admin.form.days[0].slots.length)
admin.syncTripPeriod(null)
assert.equal(admin.form.period, '')
admin.dateRange = row.period.split(' ~ ')
admin.syncTripPeriod(admin.dateRange)
assert.equal(admin.form.period, row.period)
admin.removeArrayEntry('days', 0)
admin.addTripDay()
admin.addTripDay()
admin.addTripSlot(admin.form.days[0])
admin.form.days[0].date = '0101'
admin.form.days[0].slots[1].text = '午餐'
admin.form.days[0].slots[0].services.push('接送')
assert.equal(admin.form.days[1].slots[0].services.length, 0)
admin.jsonFields.notices = JSON.stringify(notices)
const entered = clone(admin.form.days)
admin.fillTemplate()
await admin.saveEditor(true)
assert.equal(writes[0].method, 'POST')
assert.deepEqual(writes[0].payload.days, entered)
assert.deepEqual(writes[0].payload.notices, notices)
assert.deepEqual(clone(admin.form.days), entered)
console.log('PASS empty → sample → two days, independent slots, date range, template preservation and reopen')

const history = [{ date: '0101', city: null, custom: 12, slots: [{ period: '黄昏', time: null, text: '原文', desc: '说明', services: ['陪同'], attractionIds: ['x'], extra: { flag: false } }] }, { slots: null }, {}]
admin.openEditor({ ...row, days: JSON.stringify([{ ...history[0], slots: JSON.stringify(history[0].slots) }, ...history.slice(1)]) }, false)
assert.deepEqual(clone(admin.form.days), history)
admin.form.days[0].slots[0].text = '更新'
admin.addTripSlot(admin.form.days[1])
admin.addTripSlot(admin.form.days[2])
admin.removeArrayEntry('days', 1)
await admin.saveEditor(true)
assert.equal(writes[1].method, 'PATCH')
assert.equal(writes[1].path, '/admin/customTrips/fixture')
const edited = clone(history[0])
edited.slots[0].text = '更新'
assert.deepEqual(writes[1].payload.days[0], edited)
assert.equal(writes[1].payload.days.length, 2)
assert.equal(writes[1].payload.days[1].slots.length, 1)
assert.equal(writes[1].payload.status, 'archived')
assert.deepEqual(writes[1].payload.notices, notices)
admin.openEditor({ ...row, days: null }, false)
await admin.saveEditor(true)
assert.equal(writes[2].payload.days, null)
admin.addTripDay()
assert.equal(admin.form.days.length, 1)
assert.deepEqual(messages, [])
console.log('PASS history, nested JSON, custom period, nulls, missing slots, updates and additional fields')

const malformed = ['[bad', '{}', [null], [{ slots: [null] }], [{ slots: '[]' }, { slots: 'bad' }], [{ slots: [{ text: {} }] }]]
for (const days of malformed) {
  admin.openEditor({ ...row, days }, false)
  admin.fillTemplate()
  assert.deepEqual(clone(admin.form.days), days)
  await admin.saveEditor(true)
  assert.equal(admin.recordEditorTab, 'schedule')
  assert.match(messages.at(-1), /格式异常/)
}
assert.equal(messages.length, malformed.length)
assert.equal(writes.length, 3)
console.log('PASS invalid days and slots remain intact and block saves')
