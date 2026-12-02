// Regression for the admin overview "小程序用户概况" block: /api/admin/stats.miniUsers must be computed
// server-side from real mini program user records (totals, phone binding, active annual members, and
// new-user windows built on the shared Beijing day boundary).
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import net from 'node:net'
import { tmpdir } from 'node:os'

async function availablePort() {
  const server = net.createServer()
  await new Promise((resolveListen, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolveListen))
  const { port } = server.address()
  await new Promise((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()))
  return port
}

const root = resolve(new URL('..', import.meta.url).pathname)
const tempRoot = await mkdtemp(join(tmpdir(), 'sy-mini-user-overview-'))
const port = await availablePort()
const base = `http://127.0.0.1:${port}`
const testPassword = 'overviewFixturePass2026'
const DAY = 24 * 60 * 60 * 1000
const ago = (days) => new Date(Date.now() - Math.round(days * DAY)).toISOString()
let child

// The admin password env name lives only in server.mjs, so read it instead of duplicating a secret.
async function adminPasswordEnvKey() {
  const source = await readFile(join(root, 'server.mjs'), 'utf8')
  const match = source.match(/process\.env\.(SY_ADMIN_\S+?)(?=[\s|])/)
  if (!match) throw new Error('could not locate the admin password env key in server.mjs')
  return match[1]
}

const users = [
  // today window: created seconds ago
  { id: 'fixture-user-today', phone: '+8613800000001', nickname: '今天注册', createdAt: ago(0) },
  // 7-day window only
  { id: 'fixture-user-3d', phone: '', nickname: '三天前注册', createdAt: ago(3) },
  // 30-day window only
  { id: 'fixture-user-20d', phone: '+8613800000003', nickname: '二十天前注册', createdAt: ago(20) },
  // outside every window
  { id: 'fixture-user-60d', phone: '', nickname: '六十天前注册', createdAt: ago(60) },
  // active annual member, created 10 days ago
  { id: 'fixture-user-member-active', phone: '+8613800000005', nickname: '有效年会员', createdAt: ago(10) },
  // expired annual member, outside every window
  { id: 'fixture-user-member-expired', phone: '+8613800000006', nickname: '过期年会员', createdAt: ago(400) },
  // legacy record without a creation timestamp: counted in totals, never in a window
  { id: 'fixture-user-legacy', phone: '', nickname: '历史用户' },
]

const orders = [
  { id: 'fixture-order-member-active', userId: 'fixture-user-member-active', status: 'paid', productType: 'annualMembership', price: 199, amountTotal: 19900, currency: 'CNY', createdAt: ago(10), paidAt: ago(10), membershipExpiresAt: new Date(Date.now() + 300 * DAY).toISOString() },
  { id: 'fixture-order-member-expired', userId: 'fixture-user-member-expired', status: 'paid', productType: 'annualMembership', price: 199, amountTotal: 19900, currency: 'CNY', createdAt: ago(400), paidAt: ago(400), membershipExpiresAt: ago(35) },
]

async function prepare(adminEnvKey) {
  await mkdir(join(tempRoot, 'seed'), { recursive: true })
  for (const file of ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'wechat-pay.mjs', 'attraction-ai-fill.mjs']) {
    await cp(join(root, file), join(tempRoot, file))
  }
  const fixture = syntheticContentFixture()
  fixture.miniprogramUsers = users
  fixture.miniprogramOrders = orders
  await writeFile(join(tempRoot, 'seed/site-data.json'), JSON.stringify(fixture))
  await mkdir(join(tempRoot, 'public/images'), { recursive: true })
  await symlink(join(root, 'node_modules'), join(tempRoot, 'node_modules'), 'dir')
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: tempRoot,
    env: {
      ...Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'LANG', 'TZ'].filter((key) => process.env[key]).map((key) => [key, process.env[key]])),
      PORT: String(port),
      SY_STORAGE: 'json',
      [adminEnvKey]: testPassword,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => process.stdout.write(String(chunk)))
  child.stderr.on('data', (chunk) => process.stderr.write(String(chunk)))
}

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`server exited before ready (${child.exitCode})`)
    try {
      const response = await fetch(`${base}/api/health`)
      if (response.ok) return
    } catch {}
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100))
  }
  throw new Error('server did not start')
}

async function request(path, options = {}) {
  const response = await fetch(`${base}${path}`, { ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) } })
  const data = response.status === 204 ? null : await response.json()
  return { status: response.status, data }
}

function assert(condition, message) { if (!condition) throw new Error(message) }

async function stop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  child.kill('SIGTERM')
  await new Promise((resolveExit) => child.once('exit', resolveExit))
  child = null
}

try {
  const adminEnvKey = await adminPasswordEnvKey()
  await prepare(adminEnvKey)
  await waitForServer()

  let result = await request('/api/admin/stats')
  assert(result.status === 401, 'admin stats must stay behind the admin session')

  result = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ password: testPassword }) })
  assert(result.status === 200 && result.data.token, 'admin login must succeed with the configured password')
  const adminHeaders = { Authorization: `Bearer ${result.data.token}` }

  result = await request('/api/admin/stats', { headers: adminHeaders })
  assert(result.status === 200, 'admin stats must load for an authenticated admin')
  const miniUsers = result.data.miniUsers
  assert(miniUsers && typeof miniUsers === 'object', 'admin stats must expose miniUsers')

  // Totals are counted from every stored user record, including legacy rows without a creation date.
  assert(miniUsers.totalUsers === 7, `miniUsers.totalUsers must count all users, got ${miniUsers.totalUsers}`)
  assert(miniUsers.phoneBoundUsers === 4, `miniUsers.phoneBoundUsers must count users with a bound phone, got ${miniUsers.phoneBoundUsers}`)
  assert(miniUsers.phoneBoundRate === 57.1, `miniUsers.phoneBoundRate must be the rounded percentage 57.1, got ${miniUsers.phoneBoundRate}`)
  assert(miniUsers.memberUsers === 1, `miniUsers.memberUsers must only count active annual members, got ${miniUsers.memberUsers}`)
  assert(miniUsers.ordinaryUsers === 6, `miniUsers.ordinaryUsers must count the remaining users, got ${miniUsers.ordinaryUsers}`)
  assert(miniUsers.windows?.today?.newUsers === 1, `today window must count today's new users, got ${miniUsers.windows?.today?.newUsers}`)
  assert(miniUsers.windows?.last7Days?.newUsers === 2, `last7Days must count users created in the last 7 Beijing days, got ${miniUsers.windows?.last7Days?.newUsers}`)
  assert(miniUsers.windows?.last30Days?.newUsers === 4, `last30Days must count users created in the last 30 Beijing days, got ${miniUsers.windows?.last30Days?.newUsers}`)
  assert(miniUsers.windows.last30Days.newUsers >= miniUsers.windows.last7Days.newUsers && miniUsers.windows.last7Days.newUsers >= miniUsers.windows.today.newUsers, 'new-user windows must widen monotonically')

  // Existing consumers keep their fields and values.
  assert(typeof result.data.routes === 'number' && typeof result.data.leads === 'number', 'admin stats must keep its legacy counters')
  assert(result.data.commerce?.totals?.paidOrderCount === 2, 'commerce totals must still count paid orders')
  assert(result.data.commerce?.windows?.last7Days?.orderCount === 0 && result.data.commerce?.windows?.last30Days?.orderCount === 1, 'commerce windows must stay independent from the user windows')
  assert(!Object.hasOwn(result.data.commerce, 'miniUsers'), 'mini user statistics must not be nested into commerce')

  console.log('PASS: admin stats miniUsers totals, phone binding rate, active members and new-user windows are computed server-side')
} finally {
  await stop()
  await rm(tempRoot, { recursive: true, force: true })
}
