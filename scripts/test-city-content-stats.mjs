// 城市卡统计必须来自 /api/content 的真实发布内容，而不是城市上的手填 museumCount。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

const root = fileURLToPath(new URL('..', import.meta.url))
const audioFile = 'a'.repeat(32) + '.mp3'
const previewFile = 'a'.repeat(32) + '-preview.m4a'
const track = (extra) => ({ status: 'published', language: 'zh-CN', unlockMode: 'membership', previewSeconds: 60, audioFile, previewFile, sort: 1, ...extra })
const fixture = {
  settings: { siteName: 'City stats fixture', siteUrl: 'http://fixture.invalid' },
  countries: [{ id: 'greece', name: '希腊', enabled: true }],
  cities: [
    { id: 'athens', name: '雅典', countryId: 'greece', status: 'published', museumCount: 100, guidePointCount: 999, audioMinutes: 100 },
    { id: 'santorini', name: '圣托里尼', countryId: 'greece', status: 'published' },
    { id: 'delphi', name: '德尔斐', countryId: 'greece', status: 'published' },
    { id: 'drafty', name: '草稿城', countryId: 'greece', status: 'draft' },
    { id: 'archived', name: '归档城', countryId: 'greece', status: 'archived' },
  ],
  attractions: [
    {
      id: 'athens-spot', name: '雅典点', city: 'athens', countryId: 'greece', status: 'published', summary: 'fixture',
      exhibits: [{ id: 'hall', name: '厅', status: 'published' }, { id: 'hidden-hall', name: '藏', status: 'unpublished' }],
      highlights: [
        { id: 'h1', name: '亮点一' },
        { id: 'blank', name: '   ' },
        { id: 'hidden', name: '隐藏亮点', status: 'unpublished' },
        { id: 'tw', nameTw: '繁體亮點' },
      ],
    },
    { id: 'athens-hidden', name: '未发布点', city: 'athens', countryId: 'greece', status: 'unpublished', summary: 'hidden', highlights: [{ name: '不应计入' }], exhibits: [] },
    { id: 'santo-spot', name: '圣岛点', city: 'santorini', countryId: 'greece', status: 'published', summary: 'fixture', highlights: [{ id: 's1', name: '圣岛亮点' }], exhibits: [] },
    { id: 'archived-spot', name: '归档城点', city: 'archived', countryId: 'greece', status: 'published', summary: 'fixture', highlights: [{ name: '无公开城市' }], exhibits: [] },
  ],
  audioRoutes: [
    { id: 'route-1', attractionId: 'athens-spot', status: 'published', title: '路线', pointIds: ['hall'], sort: 1 },
    { id: 'route-hidden', attractionId: 'athens-spot', status: 'unpublished', title: '下架路线', pointIds: ['hall'], sort: 2 },
  ],
  audioAlbums: [{ id: 'album-1', countryId: 'greece', status: 'published', title: '文史', sort: 1 }],
  audioTracks: [
    track({ id: 't-online', category: 'online', attractionId: 'athens-spot', exhibitId: 'hall', durationSeconds: 90, title: '展厅讲解' }),
    track({ id: 't-hidden-exhibit', category: 'online', attractionId: 'athens-spot', exhibitId: 'hidden-hall', durationSeconds: 30, title: '下架展厅' }),
    track({ id: 't-missing', category: 'online', attractionId: 'athens-spot', durationSeconds: null, title: '缺时长' }),
    track({ id: 't-copy', category: 'online', attractionId: 'athens-spot', durationSeconds: '约7分钟', title: '文案时长' }),
    track({ id: 't-route', category: 'route', attractionId: 'athens-spot', routeId: 'route-1', durationSeconds: 40, title: '路线讲解' }),
    track({ id: 't-route-off', category: 'route', attractionId: 'athens-spot', routeId: 'route-hidden', durationSeconds: 80, title: '下架路线讲解' }),
    track({ id: 't-dup', category: 'online', attractionId: 'athens-spot', durationSeconds: 50, sort: 1, title: '重复音轨甲' }),
    track({ id: 't-dup', category: 'online', attractionId: 'santo-spot', durationSeconds: 999, sort: 2, title: '重复音轨乙' }),
    track({ id: 't-unpub', category: 'online', attractionId: 'athens-hidden', durationSeconds: 70, title: '未发布景点' }),
    track({ id: 't-santo', category: 'online', attractionId: 'santo-spot', durationSeconds: 61, title: '圣岛讲解' }),
    track({ id: 't-herit', category: 'heritage', albumId: 'album-1', durationSeconds: 500, title: '文史节目' }),
    track({ id: 't-album', category: 'online', attractionId: 'athens-spot', albumId: 'album-1', durationSeconds: 25, title: '专辑关联' }),
    track({ id: 't-expert', category: 'expert', attractionId: 'athens-spot', durationSeconds: 15, title: '名师' }),
    track({ id: 't-arch', category: 'online', attractionId: 'archived-spot', durationSeconds: 33, title: '归档城讲解' }),
  ],
  audioUploads: [
    { audioFile, previewFile, durationSeconds: 90, previewSeconds: 60 },
    { audioFile, previewFile, durationSeconds: 120, previewSeconds: 60 },
  ],
}
for (const key of ['routes', 'destinations', 'sampleItineraries', 'customTrips', 'leads', 'guides', 'miniprogramUsers']) fixture[key] = []

const tempRoot = await mkdtemp(join(tmpdir(), 'sy-city-stats-'))
await cp(join(root, 'seed/content-demo.json'), join(tempRoot, 'seed/content-demo.json')).catch(async () => {
  const { mkdir } = await import('node:fs/promises')
  await mkdir(join(tempRoot, 'seed'), { recursive: true })
  await cp(join(root, 'seed/content-demo.json'), join(tempRoot, 'seed/content-demo.json'))
})
for (const file of ['server.mjs', 'storage.mjs', 'admin-session.mjs', 'heritage-content.mjs', 'private-map.mjs', 'attraction-ai-fill.mjs', 'wechat-pay.mjs']) await cp(join(root, file), join(tempRoot, file))
await symlink(join(root, 'node_modules'), join(tempRoot, 'node_modules'), 'dir')
await writeFile(join(tempRoot, 'seed/site-data.json'), JSON.stringify(fixture), { mode: 0o600 })
const port = await new Promise((resolve, reject) => {
  const socket = net.createServer()
  socket.once('error', reject)
  socket.listen(0, '127.0.0.1', () => { const { port: chosen } = socket.address(); socket.close((error) => error ? reject(error) : resolve(chosen)) })
})
const base = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server.mjs'], { cwd: tempRoot, env: { ...process.env, PORT: String(port), SY_STORAGE: 'json', SY_SKIP_STARTUP_SAVE: '1', SY_ADMIN_PASSWORD: 'city-stats-fixture' }, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
server.stdout.on('data', (chunk) => { log += chunk })
server.stderr.on('data', (chunk) => { log += chunk })
const content = async (query = '') => {
  const response = await fetch(`${base}/api/content${query}`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  return response.json()
}
try {
  let ready = false
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {} await sleep(100) }
  assert(ready, `isolated JSON server failed: ${log}`)
  const first = await content()
  const again = await content()
  assert.deepEqual(again.cityStats, first.cityStats, 'repeated reads stay stable until content changes')
  const athens = first.cities.find((city) => city.id === 'athens')
  const santorini = first.cities.find((city) => city.id === 'santorini')
  const delphi = first.cities.find((city) => city.id === 'delphi')
  const draft = first.cities.find((city) => city.id === 'drafty')
  assert.equal(first.cities.some((city) => city.id === 'archived'), false, 'archived cities stay out of the public list')
  assert.equal(athens.museumCount, 100, 'editorial museum count is not replaced')
  assert.equal(athens.audioMinutes, 100, 'editorial audio minutes stay untouched')
  assert.deepEqual(athens.stats, {
    attractionCount: 1, highlightCount: 2, audioTrackCount: 6, audioDurationSeconds: 195, audioMinutes: 3, audioMissingDurationCount: 2,
    audioByCategory: { route: 1, online: 4, expert: 1 },
  })
  assert.deepEqual(santorini.stats, {
    attractionCount: 1, highlightCount: 1, audioTrackCount: 1, audioDurationSeconds: 61, audioMinutes: 1, audioMissingDurationCount: 0,
    audioByCategory: { route: 0, online: 1, expert: 0 },
  })
  assert.deepEqual(delphi.stats, {
    attractionCount: 0, highlightCount: 0, audioTrackCount: 0, audioDurationSeconds: 0, audioMinutes: 0, audioMissingDurationCount: 0,
    audioByCategory: { route: 0, online: 0, expert: 0 },
  })
  assert.equal(draft.stats.attractionCount, 0)
  assert.deepEqual(first.cityStats.find((city) => city.cityId === 'athens'), { cityId: 'athens', name: '雅典', status: 'published', ...athens.stats })
  assert.equal(first.cityStatsMeta.heritageExcluded, true)
  assert.equal(first.cityStatsMeta.heritageEpisodeCount, 1, 'heritage episodes are visible but not added to a city')
  assert.equal(first.cityStatsMeta.unassignedPublishedAttractionCount, 1)
  assert.equal(first.cityStatsMeta.duplicateAudioTrackRows, 1)
  assert.equal(first.cityStatsMeta.albumLinkedAudioSkipped, 1)
  assert.equal(athens.stats.audioDurationSeconds + santorini.stats.audioDurationSeconds, 256, 'city totals are not the site-wide sum copied onto each city')
  const spot = first.attractions.find((item) => item.id === 'athens-spot')
  assert.deepEqual(spot.highlights.map((item) => item.id), ['h1', 'blank', 'tw'])
  assert.equal(first.attractions.some((item) => item.id === 'athens-hidden'), false)
  assert.equal(spot.audioGuides.some((item) => item.id === 't-online' && item.exhibitId === 'hall'), true, 'published exhibit audio stays inside the attraction')
  assert.equal(spot.audioGuides.some((item) => item.id === 't-hidden-exhibit' || item.id === 't-route-off' || item.id === 't-herit'), false)
  assert.equal(spot.audioGuides.every((item) => item.fullUrl == null), true)
  assert.equal(JSON.stringify(first.cityStats).includes('fullUrl'), false)
  assert.equal(JSON.stringify(athens.stats).includes('previewUrl'), false)
  const slim = await content('?includeAttractionDetails=false')
  assert.equal(slim.attractionDetails, undefined)
  assert.deepEqual(slim.cityStats, first.cityStats)
  const otherCountry = await content('?country=italy')
  assert.deepEqual(otherCountry.cityStats, [])
  const login = await (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'city-stats-fixture' }) })).json()
  assert.ok(login.token)
  const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` }
  const patch = async (path, body) => {
    const response = await fetch(`${base}${path}`, { method: 'PATCH', headers: auth, body: JSON.stringify(body) })
    assert.equal(response.status, 200, `${path} ${await response.clone().text()}`)
    return response.json()
  }
  await patch('/api/admin/attractions/santo-spot', { highlights: [{ id: 's1', name: '圣岛亮点' }, { id: 's2', name: '新增亮点' }] })
  const added = await content()
  assert.equal(added.cities.find((city) => city.id === 'santorini').stats.highlightCount, 2)
  assert.deepEqual(added.cities.find((city) => city.id === 'athens').stats, athens.stats, 'another city does not change')
  await patch('/api/admin/audioTracks/t-santo', { durationSeconds: 120 })
  const longer = await content()
  assert.deepEqual(longer.cities.find((city) => city.id === 'santorini').stats, {
    ...added.cities.find((city) => city.id === 'santorini').stats, audioDurationSeconds: 120, audioMinutes: 2,
  })
  await patch('/api/admin/attractions/athens-spot', { status: 'unpublished' })
  const hidden = await content()
  assert.deepEqual(hidden.cities.find((city) => city.id === 'athens').stats, delphi.stats)
  assert.equal(hidden.attractions.some((item) => item.id === 'athens-spot'), false)
  assert.equal(hidden.cities.find((city) => city.id === 'athens').museumCount, 100, 'hiding an attraction does not rewrite the editorial city number')
  console.log('PASS city isolation, publish filters, duplicate audio, missing duration, empty city, rounding and fresh reads')
} finally {
  server.kill()
  await rm(tempRoot, { recursive: true, force: true })
}
