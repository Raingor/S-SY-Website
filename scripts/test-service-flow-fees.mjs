import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import net from 'node:net'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = resolve(new URL('..', import.meta.url).pathname)
const defaults = [168, 368, 568, 668]
const changed = [188, 388, 588, 688]
const sourceFiles = ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs', 'planner-deposit.mjs']

async function startIsolatedServer(settingsPatch = {}) {
  const tempRoot = await mkdtemp(join(tmpdir(), 'sy-service-flow-fees-'))
  let child
  let output = ''
  try {
    await mkdir(join(tempRoot, 'seed'), { recursive: true })
    for (const file of sourceFiles) await cp(join(root, file), join(tempRoot, file))
    await symlink(join(root, 'node_modules'), join(tempRoot, 'node_modules'), 'dir')
    const fixture = syntheticContentFixture()
    fixture.settings = { ...fixture.settings, ...settingsPatch }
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
    return {
      base,
      child,
      tempRoot,
      async close() {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill('SIGTERM')
          await new Promise((resolve) => child.once('exit', resolve))
        }
        await rm(tempRoot, { recursive: true, force: true })
      },
    }
  } catch (error) {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM')
      await new Promise((resolve) => child.once('exit', resolve))
    }
    await rm(tempRoot, { recursive: true, force: true })
    throw error
  }
}

let missingConfig
let malformedConfig
try {
  missingConfig = await startIsolatedServer({ serviceFlowFees: undefined })
  const { base, tempRoot } = missingConfig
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
    return response
  }
  const saved = await patch(changed)
  assert.equal(saved.status, 200)
  assert.deepEqual((await saved.json()).serviceFlowFees, changed)
  assert.deepEqual(publicContent().serviceFlow, { fees: changed })
  assert.deepEqual(JSON.parse(await readFile(join(tempRoot, 'seed/site-data.json'), 'utf8')).settings.serviceFlowFees, changed)
  const savedBeforeInvalid = JSON.parse(await readFile(join(tempRoot, 'seed/site-data.json'), 'utf8')).settings.serviceFlowFees
  for (const invalid of [[], [168, 368, 668], ['168', 368, 568, 668], [0, 368, 568, 668], [-1, 368, 568, 668], [168.5, 368, 568, 668], '168,368,568,668', null, [Number.MAX_SAFE_INTEGER + 1, 368, 568, 668]]) {
    const response = await patch(invalid)
    assert.equal(response.status, 422)
    assert.deepEqual(publicContent().serviceFlow, { fees: changed })
    assert.deepEqual(JSON.parse(await readFile(join(tempRoot, 'seed/site-data.json'), 'utf8')).settings.serviceFlowFees, savedBeforeInvalid)
  }
  const restored = await patch(defaults)
  assert.equal(restored.status, 200)
  assert.deepEqual((await restored.json()).serviceFlowFees, defaults)
  assert.deepEqual(publicContent().serviceFlow, { fees: defaults })
  assert.deepEqual((await fetch(`${base}/api/admin/settings`, { headers }).then((response) => response.json())).serviceFlowFees, defaults)
  const cacheResponse = await fetch(`${base}/api/content`)
  assert.match(cacheResponse.headers.get('cache-control'), /no-store/)

  malformedConfig = await startIsolatedServer({ serviceFlowFees: ['168', 368, 568, 668] })
  const malformedPublic = await fetch(`${malformedConfig.base}/api/content`).then((response) => response.json())
  assert.deepEqual(malformedPublic.serviceFlow, { fees: defaults })
  const malformedLogin = await fetch(`${malformedConfig.base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'test-admin-password' }) })
  assert.equal(malformedLogin.status, 200)
  const malformedToken = (await malformedLogin.json()).token
  const malformedAdmin = await fetch(`${malformedConfig.base}/api/admin/settings`, { headers: { Authorization: `Bearer ${malformedToken}` } }).then((response) => response.json())
  assert.deepEqual(malformedAdmin.serviceFlowFees, defaults)
  const malformedStored = JSON.parse(await readFile(join(malformedConfig.tempRoot, 'seed/site-data.json'), 'utf8')).settings.serviceFlowFees
  assert.deepEqual(malformedStored, ['168', 368, 568, 668])
  console.log(JSON.stringify({ status: 'PASS', isolatedLocalHttpGet: defaults, validAdminSave: changed, missingAndMalformedConfigFallback: true, invalidPatchRejectedWithoutOverwritingSavedValue: true, malformedStoragePreserved: true, noStore: true }))
} finally {
  if (malformedConfig) await malformedConfig.close()
  if (missingConfig) await missingConfig.close()
}
