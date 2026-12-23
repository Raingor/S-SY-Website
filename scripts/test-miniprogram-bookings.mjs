import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import net from 'node:net'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { normalizeMiniProgramBooking, miniProgramBookingPayload, bookingDateValue, isBookingDateOnly, bookingContactTypeLabel } from '../src/admin-vue/booking-fields.mjs'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = resolve(new URL('..', import.meta.url).pathname)
const dependencyRoot = process.env.SY_TEST_NODE_MODULES || join(root, 'node_modules')
const tempRoot = await mkdtemp(join(tmpdir(), 'sy-miniprogram-bookings-'))
const listener = net.createServer()
await new Promise((resolveListen, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolveListen))
const { port } = listener.address()
await new Promise((resolveClose, reject) => listener.close((error) => error ? reject(error) : resolveClose()))
const base = `http://127.0.0.1:${port}`
const miniProgramTokenSecret = crypto.randomBytes(32).toString('hex')
const adminPassword = `qa-${crypto.randomBytes(24).toString('base64url')}`
const adminSessionSecret = crypto.randomBytes(32).toString('hex')
let child
let logs = ''

async function request(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data = response.status === 204 ? null : await response.json()
  return { response, data }
}

function assertStatus(result, status, label) {
  assert.equal(result.response.status, status, `${label}: expected HTTP ${status}, got ${result.response.status}: ${JSON.stringify(result.data)}`)
}

function miniProgramToken(userId) {
  const encoded = Buffer.from(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')
  const signature = crypto.createHmac('sha256', miniProgramTokenSecret).update(encoded).digest('base64url')
  return `mpv1.${encoded}.${signature}`
}

async function prepare() {
  await mkdir(join(tempRoot, 'seed'), { recursive: true })
  for (const file of ['server.mjs', 'storage.mjs', 'wechat-pay.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'planner-deposit.mjs']) {
    await cp(file === 'server.mjs' && process.env.SY_TEST_SERVER_FILE ? resolve(process.env.SY_TEST_SERVER_FILE) : join(root, file), join(tempRoot, file))
  }
  await symlink(dependencyRoot, join(tempRoot, 'node_modules'), 'dir')
  const fixture = syntheticContentFixture()
  fixture.leads = []
  fixture.miniprogramUsers = [{
    id: 'booking-qa-user', openid: 'synthetic-openid', phone: '+15550001001', nickname: 'Synthetic QA',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', travelers: [], documents: [], coupons: [],
  }, { id: 'booking-unbound-user', nickname: 'Synthetic unbound user', travelers: [], documents: [], coupons: [] }]
  await writeFile(join(tempRoot, 'seed/site-data.json'), JSON.stringify(fixture))
}

function start() {
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: tempRoot,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      PORT: String(port),
      SY_STORAGE: 'json',
      SY_ADMIN_PASSWORD: adminPassword,
      SY_ADMIN_SESSION_SECRET: adminSessionSecret,
      SY_MINIPROGRAM_TOKEN_SECRET: miniProgramTokenSecret,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => { logs += chunk.toString() })
  child.stderr.on('data', (chunk) => { logs += chunk.toString() })
}

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`server exited before ready: ${logs.slice(-1000)}`)
    try { if ((await fetch(`${base}/api/health`)).ok) return } catch {}
    await sleep(50)
  }
  throw new Error(`server did not start: ${logs.slice(-1000)}`)
}

async function stop() {
  if (!child || child.exitCode !== null) return
  child.kill('SIGTERM')
  await new Promise((resolveExit) => child.once('exit', resolveExit))
}

try {
  assert.equal(bookingDateValue('2027/1/15'), '2027-01-15')
  assert.equal(bookingDateValue('周五 19:00–20:00'), '周五 19:00–20:00')
  assert.equal(isBookingDateOnly('2027-01-15'), true)
  assert.equal(isBookingDateOnly('周五 19:00–20:00'), false)
  assert.equal(bookingContactTypeLabel('wechat'), '微信')
  assert.deepEqual(
    (({ bookingDate, duration, travelers, route }) => ({ bookingDate, duration, travelers, route }))(
      normalizeMiniProgramBooking({ bookingDate: '2027-01-15', duration: '半日陪同', people: '3-5人', route: '合成需求' }),
    ),
    { bookingDate: '2027-01-15', duration: '半日陪同', travelers: '3-5人', route: '合成需求' },
  )
  assert.deepEqual(
    (({ bookingDate, duration, travelers, route }) => ({ bookingDate, duration, travelers, route }))(
      normalizeMiniProgramBooking({ bookingDate: '2027-1-15', serviceLength: '1日陪同', travelers: '2人', requirements: '历史字段需求' }),
    ),
    { bookingDate: '2027-01-15', duration: '1日陪同', travelers: '2人', route: '历史字段需求' },
  )

  const legacyRecord = { serviceLength: '半日陪同', people: '2人', requirements: 'Legacy requirement' }
  const legacyEdit = { ...normalizeMiniProgramBooking(legacyRecord), duration: '全天陪同', travelers: '4人', route: '' }
  const legacyPayload = miniProgramBookingPayload(legacyEdit)
  assert.equal(legacyPayload.serviceLength, '全天陪同', 'legacy duration alias stays in sync after editing')
  assert.equal(legacyPayload.people, '4人', 'existing people alias stays in sync after editing')
  assert.equal(legacyPayload.requirements, '', 'clearing a requirement also clears its existing alias')
  assert.equal(normalizeMiniProgramBooking(legacyPayload).route, '', 'cleared canonical requirement does not return from a stale alias')

  await prepare()
  start()
  await waitForServer()

  const sessionToken = miniProgramToken('booking-qa-user')
  const adminLogin = await request('/api/auth/login', { method: 'POST', body: { password: adminPassword } })
  assertStatus(adminLogin, 200, 'synthetic admin login')
  assert.ok(adminLogin.data.token, 'admin session token returned')

  // Match the guide-booking payload sent by pages/guide/guide.js; all values here are synthetic.
  const submitted = {
    source: 'miniprogram', platform: 'wechat-miniprogram', leadType: 'guide-booking',
    guideSlug: 'synthetic-guide', guideId: 'synthetic-guide', countryId: 'greece', destination: 'Synthetic destination',
    bookingDate: '2027-01-15', duration: '半日陪同', travelers: '3-5人', people: '3-5人',
    route: 'Synthetic request: Acropolis guide', contactType: 'wechat', contact: 'synthetic-wechat-contact',
  }
  const anonymous = await request('/api/leads', { method: 'POST', body: submitted })
  assertStatus(anonymous, 401, 'booking still requires a mini-program login')
  const unbound = await request('/api/leads', { method: 'POST', token: miniProgramToken('booking-unbound-user'), body: submitted })
  assertStatus(unbound, 403, 'booking still requires a bound phone')
  assert.equal(unbound.data.code, 'PHONE_BIND_REQUIRED')

  const created = await request('/api/leads', { method: 'POST', token: sessionToken, body: submitted })
  assertStatus(created, 201, 'mini-program appointment submission')
  const leadId = created.data.id
  assert.ok(leadId, 'created lead ID returned')
  assert.equal(created.data.contact, submitted.contact, 'selected contact is retained instead of being replaced by the bound phone')
  assert.equal(created.data.contactType, 'wechat', 'selected contact type is retained')
  for (const key of ['bookingDate', 'duration', 'travelers', 'route']) assert.equal(created.data[key], submitted[key], `API response preserves ${key}`)
  assert.ok(created.data.createdAt, 'submission timestamp is recorded separately from the appointment date')
  assert.notEqual(created.data.createdAt.slice(0, 10), created.data.bookingDate, 'submission timestamp and appointment date remain separate values')

  const userLeads = await request('/api/miniprogram/leads?leadType=guide-booking', { token: sessionToken })
  assertStatus(userLeads, 200, 'mini-program my appointments readback')
  const userRecord = userLeads.data.items.find((item) => item.id === leadId)
  assert.ok(userRecord, 'submitted appointment appears in the user lead endpoint')
  for (const key of ['bookingDate', 'duration', 'travelers', 'route', 'contactType', 'contact']) assert.equal(userRecord[key], submitted[key], `user endpoint preserves ${key}`)

  const adminList = await request('/api/admin/miniprogram-bookings', { token: adminLogin.data.token })
  assertStatus(adminList, 200, 'admin mini-program appointment list')
  const adminRecord = adminList.data.find((item) => item.id === leadId)
  assert.ok(adminRecord, 'submitted appointment appears in the admin list')
  for (const key of ['bookingDate', 'duration', 'travelers', 'route', 'contactType', 'contact']) assert.equal(adminRecord[key], submitted[key], `admin endpoint preserves ${key}`)

  const contactCases = [
    { leadType: 'business-travel', contactType: 'wechat', contact: 'synthetic-business-wechat', businessCycle: '4-7天', duration: '全程陪同', languageNeeds: '会议口译', industryNeeds: 'Synthetic meeting', route: '商务行程与企业拜访咨询' },
    { leadType: 'vehicle-consultation', contactType: 'wechat', contact: 'synthetic-vehicle-wechat', bookingDate: '2027-02-01', duration: '半日', vehicleType: '商务车型', route: 'Synthetic airport transfer' },
    { leadType: 'customization', contactType: 'phone', contact: '+15550001002', bookingDate: '2027-01-15', duration: '5-6天', route: 'Synthetic trip', description: 'Synthetic trip', childAge: '8岁', carDistance: '单日不超过2小时', themes: ['history'], budget: '1.5万以内' },
    { leadType: 'live-booking', contactType: 'phone', contact: '+15550001003', bookingDate: '周五 19:00–20:00', clientName: 'Synthetic caller', requirements: 'Synthetic live questions', description: 'Synthetic live questions', liveBooking: true },
    { leadType: 'mini-program-booking', contactType: 'wechat', contact: 'synthetic-general-wechat', bookingDate: '2027-04-01', duration: '全天', route: 'Synthetic general appointment' },
  ]
  for (const contactCase of contactCases) {
    const result = await request('/api/leads', { method: 'POST', token: sessionToken, body: { source: 'miniprogram', platform: 'wechat-miniprogram', countryId: 'greece', destination: 'Synthetic appointment', travelers: '2人', people: '2人', ...contactCase } })
    assertStatus(result, 201, `submit ${contactCase.leadType}`)
    for (const [key, value] of Object.entries(contactCase)) assert.deepEqual(result.data[key], value, `${contactCase.leadType} preserves ${key}`)
  }

  const blankContact = await request('/api/leads', { method: 'POST', token: sessionToken, body: { ...submitted, contact: '   ' } })
  assertStatus(blankContact, 201, 'appointment with empty contact keeps the existing bound-phone fallback')
  assert.equal(blankContact.data.contact, '+15550001001')
  assert.equal(blankContact.data.contactType, 'phone')

  const nonAppointment = await request('/api/leads', { method: 'POST', token: sessionToken, body: { ...submitted, leadType: 'knowledge-base', contact: 'synthetic-non-appointment-contact' } })
  assertStatus(nonAppointment, 201, 'unrelated mini-program lead keeps previous behavior')
  assert.equal(nonAppointment.data.contact, '+15550001001')
  assert.equal(nonAppointment.data.contactType, 'phone')

  const edited = await request(`/api/admin/leads/${encodeURIComponent(leadId)}`, {
    method: 'PATCH', token: adminLogin.data.token,
    body: { bookingDate: '2027-01-16', duration: '全天陪同', travelers: '4人', route: 'Synthetic updated requirement', contactType: 'phone', contact: 'synthetic-phone-contact', status: 'contacted' },
  })
  assertStatus(edited, 200, 'admin appointment edit')
  for (const [key, value] of Object.entries({ bookingDate: '2027-01-16', duration: '全天陪同', travelers: '4人', route: 'Synthetic updated requirement', contactType: 'phone', contact: 'synthetic-phone-contact', status: 'contacted' })) {
    assert.equal(edited.data[key], value, `edited ${key} is returned`)
  }

  await stop()
  start()
  await waitForServer()
  const persisted = await request('/api/admin/miniprogram-bookings', { token: adminLogin.data.token })
  assertStatus(persisted, 200, 'admin list after isolated service restart')
  const persistedRecord = persisted.data.find((item) => item.id === leadId)
  assert.ok(persistedRecord, 'appointment remains in isolated storage after restart')
  for (const [key, value] of Object.entries({ bookingDate: '2027-01-16', duration: '全天陪同', travelers: '4人', route: 'Synthetic updated requirement', contactType: 'phone', contact: 'synthetic-phone-contact', status: 'contacted' })) {
    assert.equal(persistedRecord[key], value, `persisted ${key} survives restart`)
  }

  console.log('PASS synthetic mini-program submit → API storage → user/admin readback → status/content edit → isolated restart persistence; booking field aliases and date-only formatting')
} finally {
  await stop()
  await rm(tempRoot, { recursive: true, force: true })
}
