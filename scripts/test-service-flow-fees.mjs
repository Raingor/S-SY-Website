import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import net from 'node:net'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = resolve(new URL('..', import.meta.url).pathname)
const tempRoot = await mkdtemp(join(tmpdir(), 'sy-service-flow-fees-'))
const defaults = [388, 588, 788, 1168]
let child
let output = ''
try {
  await mkdir(join(tempRoot, 'seed'), { recursive: true })
  for (const file of ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs']) await cp(join(root, file), join(tempRoot, file))
  await symlink(join(root, 'node_modules'), join(tempRoot, 'node_modules'), 'dir')
  const fixture = syntheticContentFixture()
  // Historical malformed values must never escape through the public contract.
  fixture.settings.serviceFlowFees = ['388', 588, 788, 1168]
  await writeFile(join(tempRoot, 'seed/site-data.json'), JSON.stringify(fixture))
  const socket = net.createServer()
  await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve))
  const { port } = socket.address()
  await new Promise((resolve) => socket.close(resolve))
  const base = `http://127.0.0.1:${port}`
  child = spawn(process.execPath, ['server.mjs'], { cwd: tempRoot, env: { PATH: process.env.PATH, HOME: process.env.HOME, SY_STORAGE: 'json', PORT: String(port), SY_ADMIN_PASSWORD: 'test-admin-password', SY_SKIP_STARTUP_SAVE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', (data) => { output += data })
  child.stderr.on('data', (data) => { output += data })
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
    if (child.exitCode !== null) throw new Error(output)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert(ready, output)
  const publicContent = () => JSON.parse(execFileSync('curl', ['--fail', '--silent', '--show-error', `${base}/api/content`], { encoding: 'utf8' }))
  assert.deepEqual(publicContent().serviceFlow, { fees: defaults })
  assert.equal(Object.hasOwn(publicContent().settings, 'serviceFlowFees'), false)
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'test-admin-password' }) })
  assert.equal(login.status, 200)
  const { token } = await login.json()
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
  const settings = await fetch(`${base}/api/admin/settings`, { headers }).then((response) => response.json())
  assert.deepEqual(settings.serviceFlowFees, defaults)
  async function patch(fees) {
    const response = await fetch(`${base}/api/admin/settings`, { method: 'PATCH', headers, body: JSON.stringify({ serviceFlowFees: fees }) })
    assert.equal(response.status, 200)
    return response.json()
  }
  const changed = [399, 599, 799, 1199]
  assert.deepEqual((await patch(changed)).serviceFlowFees, changed)
  assert.deepEqual(publicContent().serviceFlow, { fees: changed })
  assert.deepEqual(JSON.parse(await readFile(join(tempRoot, 'seed/site-data.json'), 'utf8')).settings.serviceFlowFees, changed)
  for (const invalid of [[], [388, 588, 788], ['388', 588, 788, 1168], [0, 588, 788, 1168], [-1, 588, 788, 1168], [388.5, 588, 788, 1168], '388,588,788,1168', null, [Number.MAX_SAFE_INTEGER + 1, 588, 788, 1168]]) {
    await patch(invalid)
    assert.deepEqual(publicContent().serviceFlow, { fees: defaults })
  }
  await patch(defaults)
  assert.deepEqual(publicContent().serviceFlow, { fees: defaults })
  const response = await fetch(`${base}/api/content`)
  assert.match(response.headers.get('cache-control'), /no-store/)
  console.log(JSON.stringify({ status: 'PASS', curlDefault: { serviceFlow: { fees: defaults } }, curlAfterSave: { serviceFlow: { fees: changed } }, restored: { serviceFlow: { fees: defaults } }, malformedAndInvalidFallback: true, noStore: true, persisted: true }))
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM')
    await new Promise((resolve) => child.once('exit', resolve))
  }
  await rm(tempRoot, { recursive: true, force: true })
}
