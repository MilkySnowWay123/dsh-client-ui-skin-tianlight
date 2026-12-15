// Regression tests for the pure host-side logic. No DSH boot required.
// Run: node tools/test.mjs
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { Readable, Writable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'
import { __test } from '../lib/index.js'
import { apply as hostApply } from '../lib/index.js'
import { captureSize, inspectSceneMp4 } from '../lib/we-wallpaper/host.mjs'
import { UPLOAD_DIR, UPLOAD_MAX, receiveUpload, sanitizeUploadName, uploadPath } from '../lib/upload.js'
import { listSceneProjects, sceneFilePath } from '../lib/scene-project.js'
import {
  DATA_SETTING_KEYS,
  MAX_SETTING_KEYS,
  MAX_SETTINGS_BYTES,
  SCHEMA_VERSION,
  SettingsStore,
  handleSettings,
  isDataSettingKey,
  isSettingKey,
  sanitizeSettingsState,
  stripDataSettings,
  validateSettingsPayload,
} from '../lib/settings-store.js'
import { buildTarBuffer, classifyBundleEntry, handleBundle, handleImport, isBundleBuiltinMedia, listBundleWallpapers, parseTar, validateBundleEntryName } from '../lib/bundle.js'
import { servePath } from '../lib/http-media.js'
import { SVG_MAX_BYTES, isSafeSvgBuffer, realPathInside } from '../lib/media-types.js'
import { TINY_MP4, TINY_PNG, makeMediaFixture } from './media-fixtures.mjs'
import { dataRootForProfile, migrateLegacyHostData } from '../lib/host-paths.js'
import { buildFingerprint, classifyInstallSpec, formatFingerprintLine } from '../lib/fingerprint.js'
import { verifyInstall } from './verify-install.mjs'
import { isTextPath, normalizeTextBuffer, normalizeTextTree } from './pack-text.mjs'
import * as tlInstaller from '../bin/installer.mjs'
import {
  DSH_COMPAT_MUST_MATCH,
  DSH_COMPAT_MUST_NOT_MATCH,
  DSH_COMPAT_RANGE,
  LEGACY_BROAD_RANGE,
  OFFICIAL_PEER_PACKAGES,
  satisfies,
} from './compat.mjs'
import { __test as weatherTest, handleWeatherProxy } from '../lib/weather-proxy.js'
import { isSandboxReadRequest, sandboxAuthPolicy } from '../lib/sandbox-auth.js'
import { FrameCache, handleFrameCache, handleFrameCacheStatus, sniffImageType, validCacheKey } from '../lib/media-cache.js'
import {
  buildTranscodeArgs,
  derivedOutputName,
  derivedPath,
  detectFfmpeg,
  handleTranscode,
  handleTranscodeStatus,
  listDerived,
  resolveTranscodeSource,
  resolveTranscodeSourceInfo,
  sanitizeFfmpegMessage,
  transcodeKind,
} from '../lib/transcode.js'
import {
  WEB_CSP,
  WEB_FILE_EXT,
  handleWebProject,
  isWebProject,
  listWebProjects,
  resolveWebProjectDir,
  webProjectFilePath,
} from '../lib/web-project.js'
import {
  PET_CHAT_CODES,
  PET_CHAT_MAX_BODY_BYTES,
  PET_CHAT_MAX_CHARS,
  PET_CHAT_HOST_PER_DAY,
  PET_CHAT_HOST_PER_MINUTE,
  PET_CHAT_MAX_TOKENS,
  PET_CHAT_SYSTEM_PROMPT,
  PET_CHAT_TIMEOUT_MS,
  computePetLlmCapability,
  createPetChat,
  createPetModels,
  mapProviderFailureCode,
} from '../lib/pet-chat.js'

const { parseRange, listWallpapers, listAssets, VIDEO_EXT, IMAGE_EXT, SAFE_NAME, safeJoin, engineStatus } = __test
/** Read the expected build from package.json so a version bump cannot leave the
 *  host build handshake tests asserting an old value. */
const PKG_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
let passed = 0
const failures = []

const test = (name, fn) => {
  try {
    fn()
    passed += 1
  } catch (error) {
    failures.push(name + ': ' + (error instanceof Error ? error.message : String(error)))
  }
}

/** The archive/import helpers are async; same reporting, awaited at the end. */
const testAsync = async (name, fn) => {
  try {
    await fn()
    passed += 1
  } catch (error) {
    failures.push(name + ': ' + (error instanceof Error ? error.message : String(error)))
  }
}

const tempDir = (prefix) => mkdtempSync(join(tmpdir(), prefix))
const withTempDir = (prefix, fn) => {
  const dir = tempDir(prefix)
  try {
    return fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const withTempDirAsync = async (prefix, fn) => {
  const dir = tempDir(prefix)
  try {
    return await fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// ---- fake req/res: the route modules only need method/url/headers + streams ----
function fakeRequest(method, url, headers = {}, body = null) {
  const req = Readable.from(body === null ? [] : [Buffer.isBuffer(body) ? body : Buffer.from(body)])
  req.method = method
  req.url = url
  req.headers = { ...headers }
  return req
}

function fakeResponse() {
  const chunks = []
  const res = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk)
      callback()
    },
  })
  res.writeHead = (status, headers = {}) => {
    res.status = status
    res.headers = headers
  }
  res.body = () => Buffer.concat(chunks)
  res.bodyText = () => res.body().toString('utf8')
  res.bodyJson = () => JSON.parse(res.bodyText())
  return res
}

function waitForResponse(res, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    if (res.writableFinished === true) {
      resolve(res)
      return
    }
    const timer = setTimeout(() => reject(new Error('response did not finish')), timeoutMs)
    res.on('finish', () => {
      clearTimeout(timer)
      resolve(res)
    })
    res.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}

/** Invoke one host route module directly, as the prefix handler in index.js does. */
async function callRoute(mount, method, url, headers = {}, body = null) {
  const req = fakeRequest(method, url, headers, body)
  const res = fakeResponse()
  mount(req, res)
  return waitForResponse(res)
}

/**
 * The route verification harness in tools/verify.mjs drives handlers with a bare
 * EventEmitter request (no pipe/stream methods) and emits body events afterwards.
 * Keeping this shape in the tests locks the handlers' status mapping for it.
 */
async function callRoutePlain(mount, method, url, headers = {}, body = null) {
  const req = new EventEmitter()
  req.method = method
  req.url = url
  req.headers = { ...headers }
  req.resume = () => {}
  if (body !== null) req.headers['content-length'] = String(Buffer.byteLength(body))
  const res = fakeResponse()
  mount(req, res)
  if (body !== null) req.emit('data', Buffer.isBuffer(body) ? body : Buffer.from(String(body)))
  req.emit('end')
  return waitForResponse(res)
}

const urlOf = (pathWithQuery) => new URL('http://localhost' + pathWithQuery)

// ---- parseRange ----
test('no header means no range', () => {
  assert.equal(parseRange(undefined, 100), null)
  assert.equal(parseRange(null, 100), null)
  assert.equal(parseRange('', 100), null)
})

test('malformed header falls back to a full response', () => {
  for (const bad of ['bytes=', 'bytes=-', 'items=0-1', 'bytes=abc-def', 'bytes=0-1-2', '  ']) {
    assert.equal(parseRange(bad, 100), null, bad)
  }
})

test('closed range is inclusive', () => {
  assert.deepEqual(parseRange('bytes=0-9', 100), { start: 0, end: 9 })
  assert.deepEqual(parseRange('bytes=90-99', 100), { start: 90, end: 99 })
})

test('open-ended range runs to the last byte', () => {
  assert.deepEqual(parseRange('bytes=50-', 100), { start: 50, end: 99 })
})

test('suffix range keeps the tail', () => {
  assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 })
  assert.deepEqual(parseRange('bytes=-1000', 100), { start: 0, end: 99 })
})

test('end past the file is clamped', () => {
  assert.deepEqual(parseRange('bytes=90-500', 100), { start: 90, end: 99 })
})

test('start past the file is unsatisfiable', () => {
  assert.deepEqual(parseRange('bytes=200-300', 100), { unsatisfiable: true })
  assert.deepEqual(parseRange('bytes=100-', 100), { unsatisfiable: true })
})

test('inverted range is unsatisfiable', () => {
  assert.deepEqual(parseRange('bytes=20-10', 100), { unsatisfiable: true })
})

test('whitespace around the header is tolerated', () => {
  assert.deepEqual(parseRange(' bytes=0-4 ', 100), { start: 0, end: 4 })
})

// ---- SAFE_NAME / path policy ----
test('safe names accept plain asset filenames', () => {
  for (const ok of ['bg-main.mp4', 'cat.png', 'a.webp', 'x1.jpg']) assert.ok(SAFE_NAME.test(ok), ok)
})

test('safe names reject traversal and separators', () => {
  for (const bad of ['..', '../x', 'a/b', '.hidden', '', 'a b', 'a\\b', 'a%2fb']) {
    assert.equal(SAFE_NAME.test(bad), false, bad)
  }
})

// ---- safeJoin: containment for external wallpaper roots ----
test('safeJoin keeps a plain filename inside its root', () => {
  const root = process.platform === 'win32' ? 'C:\\wallpapers' : '/wallpapers'
  const joined = safeJoin(root, 'scene.mp4')
  assert.ok(joined !== null && joined.startsWith(root))
})

test('safeJoin refuses traversal, separators and unsafe names', () => {
  const root = process.platform === 'win32' ? 'C:\\wallpapers' : '/wallpapers'
  for (const bad of ['..', '../x.mp4', 'a/b', 'a\\b', '.hidden', '', 'a b']) {
    assert.equal(safeJoin(root, bad), null, bad)
  }
})

// ---- wallpaper discovery ----
test('asset listing returns only safe names', () => {
  const assets = listAssets()
  assert.ok(Array.isArray(assets))
  for (const name of assets) assert.ok(SAFE_NAME.test(name), name)
})

test('wallpapers carry id/kind/url and exclude the companion', () => {
  const items = listWallpapers()
  assert.ok(Array.isArray(items))
  for (const item of items) {
    assert.ok(typeof item.id === 'string' && item.id !== 'cat.png')
    assert.ok(item.kind === 'video' || item.kind === 'image')
    assert.ok(item.url.startsWith('/skin-tianlight/'))
    assert.ok(Number.isInteger(item.bytes) && item.bytes >= 0, item.id + ' bytes')
    const ext = item.id.slice(item.id.lastIndexOf('.')).toLowerCase()
    assert.ok(VIDEO_EXT.has(ext) || IMAGE_EXT.has(ext), item.id)
    assert.equal(item.kind, VIDEO_EXT.has(ext) ? 'video' : 'image')
  }
})

test('videos are listed before stills', () => {
  const kinds = listWallpapers().map((item) => item.kind)
  const firstImage = kinds.indexOf('image')
  if (firstImage >= 0) assert.ok(kinds.slice(firstImage).every((kind) => kind === 'image'))
})

// ---- upload sink: name policy is the security boundary ----
test('upload names accept plain media filenames', () => {
  assert.equal(sanitizeUploadName('loop.mp4'), 'loop.mp4')
  assert.equal(sanitizeUploadName('cat.PNG'), 'cat.png')
  assert.equal(sanitizeUploadName('sky-4k.webp'), 'sky-4k.webp')
  assert.equal(sanitizeUploadName('a_b.m4v'), 'a_b.m4v')
})

test('upload names reduce a path to its basename', () => {
  assert.equal(sanitizeUploadName('C:\\tmp\\sky.mp4'), 'sky.mp4')
  assert.equal(sanitizeUploadName('../../etc/sky.png'), 'sky.png')
  assert.equal(sanitizeUploadName('../x.mp4'), 'x.mp4')
  assert.equal(sanitizeUploadName('..%2F..%2Fwall.png'), 'wall.png')
  // A filename with spaces is user-friendly to KEEP, but the storage name has no
  // spaces: the sanitizer strips them instead of failing the upload.
  assert.equal(sanitizeUploadName('my sky.mp4'), 'mysky.mp4')
  assert.equal(sanitizeUploadName('4K 壁纸.mp4'), '4K.mp4')
})

test('upload names keep decodable wide-character 4K files', () => {
  // The ASCII part can vanish entirely; the extension is what decides whether the
  // file can play, so the stem is generated instead of rejecting the upload.
  const generated = sanitizeUploadName('壁纸.mp4')
  assert.match(generated, /^upload-[a-z0-9-]+\.mp4$/)
  const long = sanitizeUploadName('x'.repeat(120) + '.MP4')
  assert.ok(long !== null && long.length <= 96 && long.endsWith('.mp4'))
})

test('upload names reject non-media, empty and traversal shapes', () => {
  for (const bad of ['', '..', 'a/b', 'noext', '.exe', 'x.exe', '%2e%2e%2f%2e%2e%2fx']) {
    assert.equal(sanitizeUploadName(bad), null, bad)
  }
})

test('uploadPath stays inside the upload directory', () => {
  assert.ok(uploadPath('sky.mp4').startsWith(UPLOAD_DIR))
  for (const bad of ['..', '../x.mp4', 'a/b', 'a\\b', '.hidden']) {
    assert.equal(uploadPath(bad), null, bad)
  }
})

test('upload cap is a 4K-friendly budget', () => {
  assert.ok(Number.isInteger(UPLOAD_MAX) && UPLOAD_MAX >= 512 * 1024 * 1024)
})

await testAsync('S3: the upload sink accepts only passive SVG images', async () => {
  await withTempDirAsync('tl-upload-svg-', async (dir) => {
    const uploadDir = join(dir, 'uploads')
    const run = (rawName, payload) =>
      new Promise((resolve) => {
        const req = Readable.from([Buffer.from(payload)])
        req.headers = { 'content-type': rawName.endsWith('.svg') ? 'image/svg+xml' : 'image/png' }
        let settled = false
        receiveUpload(
          req,
          {},
          rawName,
          (_res, status, body) => {
            if (settled === true) return
            settled = true
            resolve({ status, body })
          },
          { uploadDir },
        )
      })
    const safe = await run('art.svg', '<svg xmlns="http://www.w3.org/2000/svg"><rect width="2" height="2"/></svg>')
    assert.equal(safe.status, 200, 'a passive SVG upload is accepted')
    assert.ok(existsSync(join(uploadDir, safe.body.item.id.replace('uploads/', ''))), 'accepted SVG is written')
    const unsafe = await run('bad.svg', '<svg onload="alert(1)"><script>1</script></svg>')
    assert.equal(unsafe.status, 400, 'an active SVG upload is rejected')
    assert.match(String(unsafe.body.error), /passive image/i, 'the rejection reason is readable')
    assert.equal(
      readdirSync(uploadDir).some((name) => name.startsWith('bad')),
      false,
      'a rejected SVG leaves no partial upload behind',
    )
  })
})

// ---- scene projects: catalog + per-segment containment ----
test('scene projects are discovered from project.json', () => {
  const root = mkdtempSync(join(tmpdir(), 'tl-scene-'))
  try {
    const dir = join(root, '3122339805')
    mkdirSync(dir)
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ title: 'Night', type: 'scene', file: 'scene.pkg', preview: 'preview.jpg' }))
    writeFileSync(join(dir, 'scene.pkg'), 'pkg')
    writeFileSync(join(dir, 'preview.jpg'), 'jpg')
    const items = listSceneProjects([root])
    assert.equal(items.length, 1)
    assert.equal(items[0].kind, 'scene')
    assert.equal(items[0].title, 'Night')
    assert.ok(items[0].url.endsWith('/_scene-project/0/3122339805'))
    assert.ok(items[0].preview.endsWith('/preview.jpg'))
    assert.ok(items[0].bytes > 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('scene file paths reject traversal and executable extensions', () => {
  const root = mkdtempSync(join(tmpdir(), 'tl-scene-'))
  try {
    writeFileSync(join(root, 'scene.pkg'), 'pkg')
    mkdirSync(join(root, 'textures'))
    writeFileSync(join(root, 'textures', 'a.png'), 'png')
    assert.ok(sceneFilePath(root, ['scene.pkg']) !== null)
    assert.ok(sceneFilePath(root, ['textures', 'a.png']) !== null)
    for (const bad of [['..', 'x.json'], ['..%2Fx.json'], ['evil.html'], ['evil.js'], ['textures', '..%2F..%2Fwe-roots.json']]) {
      assert.equal(sceneFilePath(root, bad), null, bad.join('/'))
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---- v0.5.0 host settings store (`_settings`) ----
test('settings keys are the mirrored localStorage prefixes only', () => {
  for (const ok of ['tianlight.wallpaper', 'tianlight.font.family', 'dsh-tianlight:cat:v1']) {
    assert.ok(isSettingKey(ok), ok)
  }
  for (const bad of ['', 'tianlight', 'tianlight.', 'wallpaper', '../tianlight.x', 'tianlight.x\ny', 'tianlight.' + 'k'.repeat(200), 42, null]) {
    assert.equal(isSettingKey(bad), false, String(bad))
  }
})

test('settings payload rejects wrong shapes, prefixes, values and sizes', () => {
  assert.equal(validateSettingsPayload(null).ok, false)
  assert.equal(validateSettingsPayload([]).ok, false)
  assert.equal(validateSettingsPayload({ settings: [1] }).ok, false)
  assert.equal(validateSettingsPayload({ settings: null }).ok, false)
  assert.equal(validateSettingsPayload({ settings: { wallpaper: 'x' } }).ok, false)
  assert.equal(validateSettingsPayload({ settings: { 'tianlight.wallpaper': 42 } }).ok, false)
  assert.equal(validateSettingsPayload({ settings: {}, revision: -1 }).ok, false)
  assert.equal(validateSettingsPayload({ settings: {}, revision: 'x' }).ok, false)
  const tooMany = {}
  for (let index = 0; index <= MAX_SETTING_KEYS; index += 1) tooMany['tianlight.k' + index] = 'x'
  assert.equal(validateSettingsPayload({ settings: tooMany }).status, 413)
  const huge = { 'tianlight.wallpaper': 'x'.repeat(MAX_SETTINGS_BYTES + 1) }
  assert.equal(validateSettingsPayload({ settings: huge }).status, 413)
})

test('settings payload accepts strings and null tombstones', () => {
  const validated = validateSettingsPayload({
    revision: 4,
    settings: { 'tianlight.wallpaper': '{"kind":"video"}', 'dsh-tianlight:cat:v1': null },
  })
  assert.equal(validated.ok, true)
  assert.equal(validated.revision, 4)
  assert.deepEqual(validated.settings, {
    'tianlight.wallpaper': '{"kind":"video"}',
    'dsh-tianlight:cat:v1': null,
  })
})

test('settings store starts from empty defaults when the file is missing', () => {
  withTempDir('tl-settings-', (dir) => {
    const store = new SettingsStore(join(dir, 'state', 'settings.json'))
    const state = store.read()
    assert.equal(state.schemaVersion, SCHEMA_VERSION)
    assert.equal(state.revision, 0)
    assert.equal(state.updatedAt, null)
    assert.deepEqual(state.settings, {})
  })
})

test('settings store revisions only grow (last write wins) and patches merge', () => {
  withTempDir('tl-settings-', (dir) => {
    const store = new SettingsStore(join(dir, 'state', 'settings.json'))
    const first = store.put({ revision: 0, settings: { 'tianlight.wallpaper': 'a' } })
    assert.equal(first.ok, true)
    assert.equal(first.revision, 1)
    // A stale revision from a second window must not lower the counter: E3 is
    // last-write-wins, the host counter is monotonic.
    const second = store.put({ revision: 0, settings: { 'tianlight.fps': '60' } })
    assert.equal(second.ok, true)
    assert.equal(second.revision, 2)
    const state = store.read()
    assert.equal(state.revision, 2)
    assert.deepEqual(state.settings, { 'tianlight.wallpaper': 'a', 'tianlight.fps': '60' })
    assert.match(String(state.updatedAt), /^\d{4}-\d{2}-\d{2}T/)
  })
})

test('settings store survives a corrupt file and stays writable', () => {
  withTempDir('tl-settings-', (dir) => {
    const file = join(dir, 'state', 'settings.json')
    mkdirSync(join(dir, 'state'), { recursive: true })
    writeFileSync(file, '{not json at all', 'utf8')
    const store = new SettingsStore(file)
    assert.deepEqual(store.read().settings, {})
    const written = store.put({ settings: { 'tianlight.glass': '0.8' } })
    assert.equal(written.ok, true)
    assert.equal(store.read().settings['tianlight.glass'], '0.8')
  })
})

test('settings store writes atomically and DELETE clears with a new revision', () => {
  withTempDir('tl-settings-', (dir) => {
    const stateDir = join(dir, 'state')
    const store = new SettingsStore(join(stateDir, 'settings.json'))
    store.put({ settings: { 'tianlight.wallpaper': 'x' } })
    assert.deepEqual(readdirSync(stateDir), ['settings.json'])
    const cleared = store.clear()
    assert.equal(cleared.ok, true)
    assert.equal(cleared.revision, 2)
    assert.deepEqual(store.read().settings, {})
  })
})

test('stored settings snapshots are sanitized on load', () => {
  const sanitized = sanitizeSettingsState({
    revision: 'nope',
    updatedAt: 42,
    settings: {
      'tianlight.a': 'x',
      bad: 'y',
      'tianlight.b': 7,
      'tianlight.c': null,
      // Legacy file from before the data/settings split: per-browser data is dropped.
      'tianlight.petChats.v1': 'chat',
      'tianlight.life.v1': 'life',
    },
  })
  assert.equal(sanitized.revision, 0)
  assert.equal(sanitized.updatedAt, null)
  assert.deepEqual(sanitized.settings, { 'tianlight.a': 'x', 'tianlight.c': null })
})

// ---- v0.6.1: revision conflict detection + per-browser data isolation ----

test('per-browser data keys are excluded from the settings mirror', () => {
  for (const key of [
    'tianlight.petChats.v1',
    'tianlight.petMind.v1',
    'tianlight.life.v1',
    'tianlight.pet.agent.v1',
    'tianlight.cache.known',
  ]) {
    // Prefix-valid (old clients keep pushing their whole map) but explicitly data.
    assert.ok(isSettingKey(key), key)
    assert.equal(isDataSettingKey(key), true, key)
    assert.equal(DATA_SETTING_KEYS.includes(key), true, key)
  }
  assert.equal(isDataSettingKey('tianlight.wallpaper'), false)
  const mixed = validateSettingsPayload({
    settings: {
      'tianlight.wallpaper': '{"kind":"image"}',
      'tianlight.petChats.v1': 'huge-chat',
      'tianlight.petMind.v1': 'thought',
    },
  })
  assert.equal(mixed.ok, true)
  assert.deepEqual(mixed.settings, { 'tianlight.wallpaper': '{"kind":"image"}' })
  assert.equal(mixed.droppedDataKeys, 2)
})

test('settings store never stores/returns/keeps legacy data keys', () => {
  withTempDir('tl-settings-', (dir) => {
    const file = join(dir, 'state', 'settings.json')
    mkdirSync(join(dir, 'state'), { recursive: true })
    writeFileSync(
      file,
      JSON.stringify({
        schemaVersion: SCHEMA_VERSION,
        revision: 7,
        settings: { 'tianlight.wallpaper': 'a', 'tianlight.petChats.v1': 'chat', 'tianlight.life.v1': 'life' },
      }),
      'utf8',
    )
    const store = new SettingsStore(file)
    // A legacy host file is projected without its data keys immediately...
    assert.deepEqual(store.read().settings, { 'tianlight.wallpaper': 'a' })
    const written = store.put({ expectedRevision: 7, settings: { 'tianlight.fps': '60', 'tianlight.petChats.v1': 'chat2' } })
    assert.equal(written.ok, true)
    assert.deepEqual(written.settings, { 'tianlight.wallpaper': 'a', 'tianlight.fps': '60' })
    // ...and the next successful PUT rewrites the file without them.
    const onDisk = JSON.parse(readFileSync(file, 'utf8'))
    assert.deepEqual(onDisk.settings, { 'tianlight.wallpaper': 'a', 'tianlight.fps': '60' })
    // The read-only export projection strips data keys from any state document.
    assert.deepEqual(stripDataSettings({ revision: 1, settings: { 'tianlight.petMind.v1': 'x', 'tianlight.glass': '1' } }).settings, {
      'tianlight.glass': '1',
    })
  })
})

test('settings store 409s a stale expectedRevision and serializes the current state', () => {
  withTempDir('tl-settings-', (dir) => {
    const store = new SettingsStore(join(dir, 'state', 'settings.json'))
    const first = store.put({ expectedRevision: 0, settings: { 'tianlight.wallpaper': 'a' } })
    assert.equal(first.ok, true)
    assert.equal(first.revision, 1)
    // Another window wrote "y" in between; a stale write must not silently replace it.
    const conflict = store.put({ expectedRevision: 0, settings: { 'tianlight.fps': '60' } })
    assert.equal(conflict.ok, false)
    assert.equal(conflict.status, 409)
    assert.equal(conflict.conflict, true)
    assert.equal(conflict.revision, 1)
    assert.deepEqual(conflict.settings, { 'tianlight.wallpaper': 'a' })
    assert.deepEqual(store.read().settings, { 'tianlight.wallpaper': 'a' })
    // A client that merged the snapshot and retried with the new revision lands both.
    const retry = store.put({ expectedRevision: 1, settings: { 'tianlight.fps': '60' } })
    assert.equal(retry.ok, true)
    assert.equal(retry.revision, 2)
    assert.deepEqual(retry.settings, { 'tianlight.wallpaper': 'a', 'tianlight.fps': '60' })
    // v0.5.2 tombstone semantics survive the conflict path: explicit null still deletes.
    const tombstone = store.put({ expectedRevision: 2, settings: { 'tianlight.fps': null } })
    assert.equal(tombstone.ok, true)
    assert.deepEqual(tombstone.settings, { 'tianlight.wallpaper': 'a', 'tianlight.fps': null })
    // Compatibility: a pre-v0.6.1 client (no expectedRevision) keeps last-write-wins.
    const legacy = store.put({ revision: 0, settings: { 'tianlight.glass': '0.8' } })
    assert.equal(legacy.ok, true)
    assert.equal(legacy.revision, 4)
    // Malformed optimistic tokens are rejected, never treated as LWW.
    assert.equal(store.put({ expectedRevision: '1', settings: {} }).status, 400)
    assert.equal(store.put({ expectedRevision: -1, settings: {} }).status, 400)
  })
})

// ---- v0.5.0 bundle (tar.gz export/import) ----
const readTarEntries = async (buffer, options = {}) => {
  const collected = []
  await parseTar(Readable.from([buffer]), {
    ...options,
    onEntry: async (entry) => {
      const chunks = []
      for await (const chunk of entry.data) chunks.push(chunk)
      collected.push({ name: entry.name, size: entry.size, data: Buffer.concat(chunks).toString('utf8') })
    },
  })
  return collected
}

await testAsync('tar round trip preserves long names and bytes', async () => {
  const files = [
    { name: 'manifest.json', data: '{"format":"tianlight-bundle"}' },
    { name: 'settings.json', data: '{"settings":{}}' },
    { name: 'wallpapers/sky.mp4', data: 'video-bytes' },
    // >100 bytes total: exercises the ustar prefix/name split.
    { name: 'wallpapers/uploads/' + 'x'.repeat(85) + '.webp', data: 'webp-bytes' },
  ]
  const entries = await readTarEntries(buildTarBuffer(files))
  assert.deepEqual(entries.map((entry) => entry.name), files.map((file) => file.name))
  assert.deepEqual(entries.map((entry) => entry.data), files.map((file) => file.data))
  for (const entry of entries) assert.equal(entry.size, Buffer.byteLength(entry.data))
})

await testAsync('tar paths reject traversal, absolute names and backslashes', async () => {
  for (const bad of [
    '../evil.mp4',
    '/abs/evil.mp4',
    'wallpapers/../../evil.mp4',
    'wallpapers\\evil.mp4',
    'C:/evil.mp4',
    'wallpapers//evil.mp4',
    'wallpapers/./evil.mp4',
    '.',
    '..',
    '',
  ]) {
    assert.equal(validateBundleEntryName(bad), null, bad)
    assert.equal(classifyBundleEntry(bad).kind, 'invalid', bad)
  }
  assert.notEqual(validateBundleEntryName('wallpapers/uploads/sky.mp4'), null)
  assert.equal(classifyBundleEntry('wallpapers/uploads/sky.mp4').kind, 'wallpaper')
  // S3: export and import share one format table, so .svg/.avif round-trip instead
  // of being exported-but-skipped (the old hand-written IMPORT_EXT drifted).
  assert.equal(classifyBundleEntry('wallpapers/uploads/art.svg').kind, 'wallpaper')
  assert.equal(classifyBundleEntry('wallpapers/uploads/photo.avif').kind, 'wallpaper')
  assert.equal(classifyBundleEntry('notes.txt').kind, 'skip')
  assert.equal(classifyBundleEntry('settings.json').kind, 'settings')
  assert.equal(classifyBundleEntry('manifest.json').kind, 'manifest')
  // An archive that carries an unsafe entry skips that entry (per-item policy,
  // documented in V050-FEATURES D2) and never yields it to the importer.
  const malicious = buildTarBuffer([
    { name: '../evil.mp4', data: 'x' },
    { name: 'wallpapers/ok.png', data: 'png' },
  ])
  const seen = []
  const result = await parseTar(Readable.from([malicious]), {
    onEntry: async (entry) => {
      seen.push(entry.name)
    },
  })
  assert.deepEqual(seen, ['wallpapers/ok.png'])
  assert.deepEqual(result.skipped, ['../evil.mp4'])
})

await testAsync('tar parser enforces entry-count and per-file size caps', async () => {
  const many = buildTarBuffer([
    { name: 'wallpapers/a.mp4', data: 'x' },
    { name: 'wallpapers/b.mp4', data: 'y' },
  ])
  await assert.rejects(
    () => parseTar(Readable.from([many]), { limits: { entries: 1 }, onEntry: async () => {} }),
    (error) => error.status === 413,
  )
  const oversized = buildTarBuffer([{ name: 'wallpapers/a.mp4', data: '0123456789' }])
  await assert.rejects(
    () => parseTar(Readable.from([oversized]), { limits: { fileBytes: 4 }, onEntry: async () => {} }),
    (error) => error.status === 413,
  )
})

await testAsync('tar parser rejects truncated archives and bad checksums', async () => {
  const archive = buildTarBuffer([{ name: 'wallpapers/a.mp4', data: '0123456789' }])
  const truncated = archive.subarray(0, 520) // header + 8 of 10 data bytes
  await assert.rejects(
    () => parseTar(Readable.from([truncated]), { onEntry: async () => {} }),
    (error) => error.status === 400,
  )
  const corrupted = buildTarBuffer([{ name: 'manifest.json', data: '{}' }])
  corrupted[10] = 0x41 // rename one header byte, checksum no longer matches
  await assert.rejects(
    () => parseTar(Readable.from([corrupted]), { onEntry: async () => {} }),
    (error) => error.status === 400,
  )
})

await testAsync('tar parser skips directories and unrelated entries', async () => {
  const archive = buildTarBuffer([
    { name: 'wallpapers/', data: '', type: '5' },
    { name: 'notes.txt', data: 'hi' },
    { name: 'wallpapers/a.png', data: 'png' },
  ])
  const seen = []
  const result = await parseTar(Readable.from([archive]), {
    onEntry: async (entry) => {
      seen.push(entry.name)
    },
  })
  // Directories are consumed by the parser; regular files reach the importer,
  // which classifies unrelated names as `skip`.
  assert.deepEqual(seen, ['notes.txt', 'wallpapers/a.png'])
  assert.equal(classifyBundleEntry('notes.txt').kind, 'skip')
  assert.equal(result.entries, 3)
  assert.equal(result.bytes, 5) // 0 + 2 + 3 declared bytes
})

// ---- v0.5.0 pre-crop frame cache (`_frame-cache`) ----
test('frame cache keys are opaque tokens, not paths', () => {
  for (const ok of ['bg-main.mp4.16x9.1920', 'a.webp', 'x1-p', '.hidden']) assert.ok(validCacheKey(ok), ok)
  for (const bad of ['', '../x', 'a/b', 'a\\b', 'A', 'x'.repeat(121), null, 42]) {
    assert.equal(validCacheKey(bad), false, String(bad))
  }
})

test('frame cache reports misses then hits and clears', () => {
  withTempDir('tl-cache-', (dir) => {
    const cache = new FrameCache({ dir: join(dir, 'frame-cache'), maxBytes: 1024 * 1024 })
    assert.equal(cache.lookup('frame.1'), null)
    cache.noteMiss()
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)])
    assert.notEqual(cache.writeBuffer('frame.1', webp), null)
    assert.notEqual(cache.lookup('frame.1'), null)
    cache.noteHit()
    const status = cache.status()
    assert.equal(status.entries, 1)
    assert.equal(status.bytes, webp.length)
    assert.equal(status.hits, 1)
    assert.equal(status.misses, 1)
    assert.equal(status.maxBytes, 1024 * 1024)
    const cleared = cache.clear()
    assert.equal(cleared.cleared, 1)
    assert.equal(cleared.bytes, webp.length)
    assert.equal(cache.status().entries, 0)
  })
})

test('frame cache prunes the oldest entries to stay inside its budget', () => {
  withTempDir('tl-cache-', (dir) => {
    const cache = new FrameCache({ dir: join(dir, 'frame-cache'), maxBytes: 10 })
    cache.writeBuffer('first', Buffer.alloc(8, 1))
    cache.writeBuffer('second', Buffer.alloc(8, 2))
    const status = cache.status()
    assert.equal(status.entries, 1)
    assert.equal(status.bytes, 8)
  })
})

test('frame cache sniffs webp/png/jpeg bytes and rejects junk', () => {
  assert.equal(sniffImageType(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ')), 'image/webp')
  assert.equal(sniffImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), 'image/png')
  assert.equal(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg')
  assert.equal(sniffImageType(Buffer.from('not an image at all')), null)
})

// ---- v0.5.0 optional ffmpeg transcode (`_transcode`) ----
test('transcode arg builder converts video containers to H.264', () => {
  const args = buildTranscodeArgs('sky.mp4', 'sky.h264.mp4')
  for (const flag of ['-y', '-i', '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-movflags', '+faststart', '-an']) {
    assert.ok(args.includes(flag), flag)
  }
  assert.equal(args[args.indexOf('-i') + 1], 'sky.mp4')
  assert.equal(args[args.length - 1], 'sky.h264.mp4')
})

test('transcode arg builder scales GIFs to even dimensions', () => {
  const args = buildTranscodeArgs('anim.gif', 'anim.h264.mp4')
  assert.equal(args[args.indexOf('-vf') + 1], 'scale=trunc(iw/2)*2:trunc(ih/2)*2')
  assert.equal(args[args.indexOf('-pix_fmt') + 1], 'yuv420p')
  assert.equal(transcodeKind('anim.gif'), 'gif')
  assert.equal(transcodeKind('clip.webm'), 'video')
  assert.equal(transcodeKind('clip.MOV'), 'video')
  assert.equal(transcodeKind('cat.png'), null)
  assert.equal(buildTranscodeArgs('cat.png', 'out.mp4'), null)
})

test('transcode output names are deterministic and safe', () => {
  assert.equal(derivedOutputName('sky.mp4'), 'sky.h264.mp4')
  assert.equal(derivedOutputName('a.b.mov'), 'a.b.h264.mp4')
  assert.equal(derivedOutputName('my sky?.gif'), 'my-sky-.h264.mp4')
  assert.equal(derivedOutputName('.hidden'), 'hidden.h264.mp4')
  // R4B: the source directory is part of the key, so assets/x.mp4 and
  // uploads/x.mp4 no longer derive the same file and overwrite each other.
  assert.equal(derivedOutputName('sky.mp4', 'assets'), 'assets-sky.h264.mp4')
  assert.equal(derivedOutputName('sky.mp4', 'uploads'), 'uploads-sky.h264.mp4')
  assert.equal(derivedOutputName('sky.mp4', 'derived'), 'derived-sky.h264.mp4')
  assert.notEqual(derivedOutputName('x.mp4', 'assets'), derivedOutputName('x.mp4', 'uploads'))
})

test('derived catalog hides in-flight temp files', () => {
  withTempDir('tl-derived-', (dir) => {
    writeFileSync(join(dir, 'sky.h264.mp4'), 'mp4')
    writeFileSync(join(dir, 'sky.h264.part-1-abc.mp4'), 'partial')
    const items = listDerived(dir)
    assert.equal(items.length, 1)
    assert.equal(items[0].id, 'derived/sky.h264.mp4')
    assert.equal(items[0].kind, 'video')
    assert.ok(items[0].url.startsWith('/skin-tianlight/derived/'))
  })
})

await testAsync('ffmpeg detection reports absent for a missing binary (async probe)', async () => {
  const pending = detectFfmpeg({ command: 'tl-ffmpeg-not-installed-' + process.pid, force: true })
  assert.equal(typeof pending.then, 'function', 'R4B: probing must be async, not spawnSync')
  const status = await pending
  assert.equal(status.ffmpeg, false)
  assert.equal(status.version, null)
})

test('ffmpeg failure text is sanitized to one path-free line', () => {
  const multiline = sanitizeFfmpegMessage(
    'ffmpeg banner\nC:\\Users\\secret\\in.mp4: Invalid data found when processing input\nerror:   broken file\n',
  )
  assert.equal(multiline, 'error: broken file')
  const withPath = sanitizeFfmpegMessage('C:\\Users\\secret\\in.mp4: Invalid data')
  assert.ok(withPath.includes('[path]'), withPath)
  assert.equal(/[A-Za-z]:\\/.test(withPath), false)
  assert.ok(sanitizeFfmpegMessage('x'.repeat(1000)).length <= 300)
  assert.equal(sanitizeFfmpegMessage(null), '')
})

// ---- v0.5.0 web wallpapers (`_web-project`) ----
test('web projects are discovered from project.json type or html entry', () => {
  withTempDir('tl-web-', (root) => {
    const web = join(root, '1001')
    mkdirSync(web)
    writeFileSync(join(web, 'project.json'), JSON.stringify({ title: 'Rain', type: 'web', file: 'index.html', preview: 'preview.jpg' }))
    writeFileSync(join(web, 'index.html'), '<html></html>')
    writeFileSync(join(web, 'preview.jpg'), 'jpg')
    const scene = join(root, '1002')
    mkdirSync(scene)
    writeFileSync(join(scene, 'project.json'), JSON.stringify({ type: 'scene', file: 'scene.pkg' }))
    writeFileSync(join(scene, 'scene.pkg'), 'pkg')
    const htmlEntry = join(root, '1003')
    mkdirSync(htmlEntry)
    writeFileSync(join(htmlEntry, 'project.json'), JSON.stringify({ file: 'wall.html' }))
    writeFileSync(join(htmlEntry, 'wall.html'), '<html></html>')
    const items = listWebProjects([root])
    assert.equal(items.length, 2)
    const rain = items.find((item) => item.id === 'web:0:1001')
    assert.ok(rain !== undefined)
    assert.equal(rain.kind, 'web')
    assert.equal(rain.title, 'Rain')
    assert.ok(rain.url.startsWith('/skin-tianlight/_web-project/0/1001'))
    assert.ok(rain.preview.endsWith('/preview.jpg'))
    assert.ok(rain.bytes > 0)
    const fallback = items.find((item) => item.id === 'web:0:1003')
    assert.ok(fallback !== undefined)
    assert.equal(fallback.file, 'wall.html')
    assert.equal(isWebProject({ type: 'scene' }), false)
    assert.equal(isWebProject({ file: 'page.html' }), true)
    assert.notEqual(resolveWebProjectDir([root], 0, '1001'), null)
    assert.equal(resolveWebProjectDir([root], 0, '1002'), null)
    assert.equal(resolveWebProjectDir([root], 0, '../x'), null)
    assert.equal(resolveWebProjectDir([root], 9, '1001'), null)
  })
})

test('web project file paths reject traversal and executables', () => {
  withTempDir('tl-web-', (dir) => {
    mkdirSync(join(dir, 'assets'))
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ type: 'web', file: 'index.html' }))
    writeFileSync(join(dir, 'index.html'), '<html></html>')
    writeFileSync(join(dir, 'app.js'), 'console.log(1)')
    writeFileSync(join(dir, 'assets', 'sub.css'), 'body{}')
    writeFileSync(join(dir, 'evil.exe'), 'MZ')
    assert.ok(webProjectFilePath(dir, []).endsWith('index.html'))
    assert.ok(webProjectFilePath(dir, ['app.js']) !== null)
    assert.ok(webProjectFilePath(dir, ['assets', 'sub.css']) !== null)
    for (const bad of [
      ['..', 'x.html'],
      ['..%2F..%2Fpackage.json'],
      ['%2e%2e%2f%2e%2e%2fx.html'],
      ['evil.exe'],
      ['app.js%00.html'],
      ['assets'],
    ]) {
      assert.equal(webProjectFilePath(dir, bad), null, bad.join('/'))
    }
  })
})

test('web project CSP pins the page to an opaque origin', () => {
  assert.match(WEB_CSP, /default-src 'none'/)
  assert.match(WEB_CSP, /sandbox allow-scripts/)
  assert.match(WEB_CSP, /object-src 'none'/)
  assert.match(WEB_CSP, /base-uri 'none'/)
  assert.ok(WEB_FILE_EXT.has('.html') && WEB_FILE_EXT.has('.js') && WEB_FILE_EXT.has('.wasm') && WEB_FILE_EXT.has('.woff2'))
  assert.equal(WEB_FILE_EXT.has('.exe'), false)
  assert.equal(WEB_FILE_EXT.has('.pkg'), false)
})

// ---- v0.5.0 engine capabilities (`_engines`) ----
await testAsync('engine status advertises v0.5.0 capabilities with cache/settings shape', async () => {
  const status = await engineStatus(new URL('http://localhost/skin-tianlight/_engines'))
  assert.equal(status.build, PKG_VERSION)
  assert.equal(typeof status.api, 'string')
  assert.ok(status.api !== '', 'api marker')
  // A plain GET states no expectation, so the host makes no handshake verdict.
  assert.equal(status.stale, undefined)
  assert.equal(status.webwallgl, true)
  assert.equal(status.adapter, true)
  assert.ok(Number.isInteger(status.sceneProjects))
  assert.ok(Number.isInteger(status.webProjects))
  assert.ok(status.upload !== null && Number.isInteger(status.upload.max))
  assert.equal(typeof status.ffmpeg, 'boolean')
  for (const key of ['entries', 'bytes', 'hits', 'misses', 'maxBytes']) {
    assert.ok(Object.hasOwn(status.cache, key), key)
  }
  assert.ok(Number.isInteger(status.settings.revision))
  for (const key of ['settings', 'bundle', 'frameCache', 'transcode', 'webWallpapers']) {
    assert.ok(Object.hasOwn(status.capabilities, key), key)
  }
  assert.equal(status.capabilities.settings, true)
  assert.equal(status.capabilities.bundle, true)
  assert.equal(status.capabilities.frameCache, true)
  assert.equal(status.capabilities.webWallpapers, true)
  assert.equal(typeof status.capabilities.transcode, 'boolean')
})

// ---- HOST_API handshake: build numbers are diagnostics, the route contract is the gate.
// Only a contract mismatch forces a restart; a browser-half-only release must not.
await testAsync('engine status uses the HOST_API route contract for the handshake', async () => {
  const api = (await engineStatus(new URL('http://localhost/skin-tianlight/_engines'))).api
  assert.equal(api, '3', 'v2.2.0 added the _pet-models route and the model field, so the contract moved to 3')
  assert.equal((await engineStatus(new URL('http://localhost/skin-tianlight/_engines?api=' + encodeURIComponent(api)))).stale, false)
  assert.equal((await engineStatus(new URL('http://localhost/skin-tianlight/_engines?api=' + encodeURIComponent(api + '-next')))).stale, true)
})

await testAsync('engine status keeps the legacy build handshake for old clients', async () => {
  assert.equal((await engineStatus(new URL('http://localhost/skin-tianlight/_engines?build=' + PKG_VERSION))).stale, false)
  assert.equal((await engineStatus(new URL('http://localhost/skin-tianlight/_engines?build=0.4.0'))).stale, true)
  assert.equal((await engineStatus(new URL('http://localhost/skin-tianlight/_engines'))).stale, undefined)
})

await testAsync('api takes priority over the legacy build parameter when both are sent', async () => {
  const api = (await engineStatus(new URL('http://localhost/skin-tianlight/_engines'))).api
  assert.equal((await engineStatus(new URL('http://localhost/skin-tianlight/_engines?api=' + encodeURIComponent(api) + '&build=0.4.0'))).stale, false)
  assert.equal((await engineStatus(new URL('http://localhost/skin-tianlight/_engines?api=0&build=' + PKG_VERSION))).stale, true)
})

// ---- v0.5.0 route-level behaviour (fake req/res, temp dirs only) ----
await testAsync('settings route gates content type/size/JSON before writing', async () => {
  await withTempDirAsync('tl-route-', async (dir) => {
    const store = new SettingsStore(join(dir, 'state', 'settings.json'))
    const mount = (req, res) => handleSettings(req, res, store)
    const notJson = await callRoute(mount, 'PUT', '/skin-tianlight/_settings', { 'content-type': 'text/plain' }, '{}')
    assert.equal(notJson.status, 415)
    const badJson = await callRoute(mount, 'PUT', '/skin-tianlight/_settings', { 'content-type': 'application/json' }, '{broken')
    assert.equal(badJson.status, 400)
    const noSettings = await callRoute(
      mount,
      'PUT',
      '/skin-tianlight/_settings',
      { 'content-type': 'application/json' },
      JSON.stringify({ settings: [] }),
    )
    assert.equal(noSettings.status, 400)
    const tooLarge = await callRoute(
      mount,
      'PUT',
      '/skin-tianlight/_settings',
      { 'content-type': 'application/json', 'content-length': String(MAX_SETTINGS_BYTES + 1) },
      '{}',
    )
    assert.equal(tooLarge.status, 413)
    // None of the rejected requests may have reached the file.
    assert.deepEqual(store.read().settings, {})
    assert.equal(existsSync(join(dir, 'state', 'settings.json')), false)

    const put = await callRoute(
      mount,
      'PUT',
      '/skin-tianlight/_settings',
      { 'content-type': 'application/json' },
      JSON.stringify({ revision: 0, settings: { 'tianlight.wallpaper': '{"kind":"image"}' } }),
    )
    assert.equal(put.status, 200)
    assert.equal(put.bodyJson().revision, 1)

    const get = await callRoute(mount, 'GET', '/skin-tianlight/_settings')
    assert.equal(get.status, 200)
    const payload = get.bodyJson()
    assert.equal(payload.ok, true)
    assert.equal(payload.schemaVersion, 5)
    assert.equal(payload.revision, 1)
    assert.equal(payload.settings['tianlight.wallpaper'], '{"kind":"image"}')

    // v0.6.1: a stale expectedRevision is a 409 carrying the authoritative state,
    // and the rejected patch must not have been written.
    const stale = await callRoute(
      mount,
      'PUT',
      '/skin-tianlight/_settings',
      { 'content-type': 'application/json' },
      JSON.stringify({ expectedRevision: 0, settings: { 'tianlight.fps': '60' } }),
    )
    assert.equal(stale.status, 409)
    const staleBody = stale.bodyJson()
    assert.equal(staleBody.ok, false)
    assert.equal(staleBody.conflict, true)
    assert.equal(staleBody.revision, 1)
    assert.equal(staleBody.settings['tianlight.wallpaper'], '{"kind":"image"}')
    assert.equal(Object.prototype.hasOwnProperty.call(staleBody.settings, 'tianlight.fps'), false)
    assert.equal(store.read().settings['tianlight.fps'], undefined)
    const badExpected = await callRoute(
      mount,
      'PUT',
      '/skin-tianlight/_settings',
      { 'content-type': 'application/json' },
      JSON.stringify({ expectedRevision: 'soon', settings: {} }),
    )
    assert.equal(badExpected.status, 400)

    // Old clients push their whole map (data keys included) and keep last-write-wins:
    // data keys are ignored, settings keys land, and the reply is the merged state.
    const dataPut = await callRoute(
      mount,
      'PUT',
      '/skin-tianlight/_settings',
      { 'content-type': 'application/json' },
      JSON.stringify({ revision: 0, settings: { 'tianlight.petChats.v1': 'chat', 'tianlight.glass': '0.9' } }),
    )
    assert.equal(dataPut.status, 200)
    assert.equal(dataPut.bodyJson().revision, 2)
    assert.equal('tianlight.petChats.v1' in dataPut.bodyJson().settings, false)
    assert.equal(dataPut.bodyJson().settings['tianlight.glass'], '0.9')
    assert.equal(dataPut.bodyJson().settings['tianlight.wallpaper'], '{"kind":"image"}')

    const del = await callRoute(mount, 'DELETE', '/skin-tianlight/_settings')
    assert.equal(del.status, 200)
    assert.equal(del.bodyJson().revision, 3)
    const post = await callRoute(mount, 'POST', '/skin-tianlight/_settings', { 'content-type': 'application/json' }, '{}')
    assert.equal(post.status, 405)
  })
})

await testAsync('bundle export streams a tar.gz that import round-trips', async () => {
  await withTempDirAsync('tl-bundle-', async (dir) => {
    const videoPath = join(dir, 'source.mp4')
    const imagePath = join(dir, 'still.webp')
    const svgPath = join(dir, 'art.svg')
    const avifPath = join(dir, 'photo.avif')
    writeFileSync(videoPath, 'video-payload')
    writeFileSync(imagePath, 'RIFF....WEBP')
    writeFileSync(svgPath, '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>')
    writeFileSync(avifPath, 'avif-bytes')
    const files = [
      { name: 'wallpapers/clip.mp4', path: videoPath },
      { name: 'wallpapers/uploads/still.webp', path: imagePath },
      { name: 'wallpapers/uploads/art.svg', path: svgPath },
      { name: 'wallpapers/uploads/photo.avif', path: avifPath },
    ]
    const state = {
      schemaVersion: 5,
      revision: 3,
      updatedAt: '2026-11-09T00:00:00.000Z',
      settings: { 'tianlight.wallpaper': '{"kind":"video"}' },
    }
    const exported = await callRoute(
      (req, res) => handleBundle(req, res, { build: PKG_VERSION, state, files }),
      'GET',
      '/skin-tianlight/_bundle',
    )
    assert.equal(exported.status, 200)
    assert.match(String(exported.headers['content-type']), /gzip/)
    assert.match(String(exported.headers['content-disposition']), /tianlight-bundle-.*\.tar\.gz/)
    const archive = gunzipSync(exported.body())
    const names = []
    let manifestText = null
    let settingsText = null
    await parseTar(Readable.from([archive]), {
      onEntry: async (entry) => {
        const chunks = []
        for await (const chunk of entry.data) chunks.push(chunk)
        names.push(entry.name)
        if (entry.name === 'manifest.json') manifestText = Buffer.concat(chunks).toString('utf8')
        if (entry.name === 'settings.json') settingsText = Buffer.concat(chunks).toString('utf8')
      },
    })
    assert.ok(names.includes('manifest.json'))
    assert.ok(names.includes('settings.json'))
    assert.ok(names.includes('wallpapers/clip.mp4'))
    assert.ok(names.includes('wallpapers/uploads/still.webp'))
    assert.ok(names.includes('wallpapers/uploads/art.svg'))
    assert.ok(names.includes('wallpapers/uploads/photo.avif'))
    assert.equal(JSON.parse(manifestText).format, 'tianlight-bundle')
    assert.equal(JSON.parse(manifestText).version, PKG_VERSION)
    assert.equal(JSON.parse(manifestText).media.policy, 'user-uploads-only', 'manifest declares the uploads-only policy')
    assert.equal(JSON.parse(manifestText).media.formats.includes('.svg'), true)
    assert.equal(JSON.parse(manifestText).media.formats.includes('.avif'), true)
    assert.equal(JSON.parse(settingsText).revision, 3)

    const store = new SettingsStore(join(dir, 'imported-state', 'settings.json'))
    const imported = await callRoute(
      (req, res) =>
        handleImport(req, res, {
          store,
          stagingDir: join(dir, 'staging'),
          uploadDir: join(dir, 'uploads'),
        }),
      'POST',
      '/skin-tianlight/_import',
      { 'content-type': 'application/gzip' },
      exported.body(),
    )
    assert.equal(imported.status, 200)
    const result = imported.bodyJson()
    assert.equal(result.ok, true)
    assert.deepEqual(result.imported.slice().sort(), ['art.svg', 'clip.mp4', 'photo.avif', 'still.webp'])
    assert.equal(result.revision, 1)
    assert.equal(result.settings['tianlight.wallpaper'], '{"kind":"video"}')
    assert.equal(readFileSync(join(dir, 'uploads', 'clip.mp4'), 'utf8'), 'video-payload')
    assert.equal(readFileSync(join(dir, 'uploads', 'still.webp'), 'utf8'), 'RIFF....WEBP')
    assert.equal(readFileSync(join(dir, 'uploads', 'art.svg'), 'utf8'), readFileSync(svgPath, 'utf8'))
    assert.equal(readFileSync(join(dir, 'uploads', 'photo.avif'), 'utf8'), 'avif-bytes')
    assert.equal(existsSync(join(dir, 'staging')), false)
  })
})

await testAsync('bundle exports user uploads only and skips built-in demo media', async () => {
  await withTempDirAsync('tl-bundle-s3-', async (dir) => {
    const uploadDir = join(dir, 'uploads')
    mkdirSync(uploadDir, { recursive: true })
    writeFileSync(join(uploadDir, 'user-clip.mp4'), 'user-video')
    writeFileSync(join(uploadDir, 'art.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><circle r="2"/></svg>')
    writeFileSync(join(uploadDir, 'evil.svg'), '<svg><svg:script xmlns:svg="http://www.w3.org/2000/svg">1</svg:script></svg>')
    writeFileSync(join(uploadDir, 'photo.avif'), 'avif')
    // Legacy collision: a copied built-in name must not become a duplicate upload.
    writeFileSync(join(uploadDir, 'bg-main.mp4'), 'copied-demo')
    writeFileSync(join(uploadDir, 'cat.png'), 'copied-cat')
    writeFileSync(join(uploadDir, 'notes.txt'), 'not-media')

    const listed = listBundleWallpapers({ uploadDir })
    assert.deepEqual(
      listed.map((entry) => entry.name),
      [
        'wallpapers/uploads/art.svg',
        'wallpapers/uploads/bg-main.mp4',
        'wallpapers/uploads/cat.png',
        'wallpapers/uploads/photo.avif',
        'wallpapers/uploads/user-clip.mp4',
      ],
      'uploads are user content even with a demo basename; only non-media is excluded',
    )
    assert.equal(
      listed.some((entry) => entry.name.endsWith('evil.svg')),
      false,
      'S3b: an unsafe legacy upload is never exported into a new pack',
    )
    assert.equal(isBundleBuiltinMedia('bg-4k.mp4'), true)
    assert.equal(isBundleBuiltinMedia('cat.png'), true)
    assert.equal(isBundleBuiltinMedia('bg-main.mp4'), false, 'bg-main is no longer a shipped built-in')
    assert.equal(isBundleBuiltinMedia('user-clip.mp4'), false)
    // Production defaults (real asset/upload dirs) list uploads only; the check is
    // env-independent (an empty uploads dir still passes).
    const realList = listBundleWallpapers()
    assert.ok(realList.every((entry) => entry.name.startsWith('wallpapers/uploads/')), 'production export lists uploads only')

    // An OLDER bundle still contains the shipped demo files: import must skip them
    // (they already exist on disk) without copying duplicates into uploads.
    const store = new SettingsStore(join(dir, 'state', 'settings.json'))
    const legacy = gzipSync(
      buildTarBuffer([
        { name: 'wallpapers/bg-4k.mp4', data: 'demo-bytes' },
        { name: 'wallpapers/cat.png', data: 'cat-bytes' },
        { name: 'wallpapers/uploads/mine.mp4', data: 'mine-bytes' },
        { name: 'wallpapers/uploads/pet.svg', data: '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>' },
        // A USER upload may share a demo basename; it must still round-trip.
        { name: 'wallpapers/uploads/bg-4k.mp4', data: 'user-video' },
        { name: 'wallpapers/uploads/cat.png', data: 'user-cat' },
        { name: 'wallpapers/uploads/unknown.bmp', data: 'skip-bytes' },
      ]),
    )
    const imported = await callRoute(
      (req, res) => handleImport(req, res, { store, stagingDir: join(dir, 'staging'), uploadDir: join(dir, 'pool') }),
      'POST',
      '/skin-tianlight/_import',
      { 'content-type': 'application/gzip' },
      legacy,
    )
    assert.equal(imported.status, 200)
    const result = imported.bodyJson()
    assert.deepEqual(
      result.imported.slice().sort(),
      ['bg-4k.mp4', 'cat.png', 'mine.mp4', 'pet.svg'],
      'user media round-trips (even with a demo basename); legacy built-ins and unknown formats do not',
    )
    assert.equal(result.skipped.some((name) => name === 'wallpapers/bg-4k.mp4 (built-in media already installed)'), true, 'legacy built-in reported as skipped')
    assert.equal(result.skipped.some((name) => name === 'wallpapers/cat.png (built-in media already installed)'), true, 'legacy companion art reported as skipped')
    assert.equal(readFileSync(join(dir, 'pool', 'bg-4k.mp4'), 'utf8'), 'user-video', 'user upload keeps its own bytes (no duplicate demo)')
    assert.equal(readFileSync(join(dir, 'pool', 'cat.png'), 'utf8'), 'user-cat', 'user upload keeps its own bytes (no duplicate companion art)')
    assert.equal(readFileSync(join(dir, 'pool', 'mine.mp4'), 'utf8'), 'mine-bytes')
    assert.equal(existsSync(join(dir, 'staging')), false)

    // S3b: an active-content SVG in an OLD bundle is skipped per-item (readable
    // reason in `skipped`); the rest of the pack still imports and nothing unsafe
    // is published. (New imports into uploads are rejected at the upload sink.)
    const unsafeSvg = gzipSync(
      buildTarBuffer([
        { name: 'wallpapers/uploads/bad.svg', data: '<svg><svg:script xmlns:svg="http://www.w3.org/2000/svg">1</svg:script></svg>' },
        { name: 'wallpapers/uploads/good.svg', data: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="2" height="2"/></svg>' },
      ]),
    )
    const skippedSvgImport = await callRoute(
      (req, res) => handleImport(req, res, { store, stagingDir: join(dir, 'staging2'), uploadDir: join(dir, 'pool2') }),
      'POST',
      '/skin-tianlight/_import',
      { 'content-type': 'application/gzip' },
      unsafeSvg,
    )
    assert.equal(skippedSvgImport.status, 200, 'an unsafe SVG in an old bundle does not abort the import')
    const skippedSvgResult = skippedSvgImport.bodyJson()
    assert.deepEqual(skippedSvgResult.imported, ['good.svg'], 'safe SVG still imports')
    assert.ok(
      skippedSvgResult.skipped.some((name) => name.includes('bad.svg') && name.includes('unsafe SVG')),
      'unsafe SVG skip reason is readable',
    )
    assert.equal(existsSync(join(dir, 'pool2', 'bad.svg')), false, 'unsafe SVG is never published')
    assert.ok(existsSync(join(dir, 'pool2', 'good.svg')), 'safe SVG is published')
    assert.equal(existsSync(join(dir, 'staging2')), false, 'skip path leaves no staging files')

    // Shared SVG policy (used by both the upload sink and bundle import): the
    // REV-S3 bypass cases below must all be rejected after decoding/namespace
    // normalisation, and ordinary namespace-safe SVG must still pass.
    const safeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')
    assert.deepEqual(isSafeSvgBuffer(safeSvg), { ok: true, reason: null })
    const safeVariants = [
      '<svg/>',
      '<svg:svg xmlns:svg="http://www.w3.org/2000/svg"><svg:rect width="1" height="1"/></svg:svg>',
      '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><use href="#a"/><defs><rect id="a"/></defs></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><style>rect{fill:url(#grad)}</style><linearGradient id="grad"><stop offset="0"/></linearGradient></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><style>/* local only */ rect{fill:url(#grad)}</style><linearGradient id="grad"/></svg>',
    ]
    for (const payload of safeVariants) assert.equal(isSafeSvgBuffer(Buffer.from(payload)).ok, true, 'safe SVG accepted: ' + payload.slice(0, 60))
    for (const [name, payload] of [
      ['script', '<svg><script>fetch("/x")</script></svg>'],
      ['prefixed-script', '<svg:script xmlns:svg="http://www.w3.org/2000/svg">1</svg:script>'],
      ['foreign-prefixed', '<svg:foreignObject xmlns:svg="http://www.w3.org/2000/svg"><img src="x"/></svg:foreignObject>'],
      ['handler', '<svg><rect onload="x()"/></svg>'],
      ['js-url', '<svg><a href="javascript:alert(1)">x</a></svg>'],
      ['charref-js', '<svg><a href="&#106;avascript:alert(1)">x</a></svg>'],
      ['charref-js-colon', '<svg><a href="javascript&#58;alert(1)">x</a></svg>'],
      ['charref-js-hex', '<svg><a href="&#x6a;avascript&#x3a;alert(1)">x</a></svg>'],
      ['foreign', '<svg><foreignObject><img src=x/></foreignObject></svg>'],
      ['entity', '<!DOCTYPE svg [<!ENTITY x "y">]><svg>&x;</svg>'],
      ['doctype-system', '<!DOCTYPE svg SYSTEM "https://evil.example/x.dtd"><svg/>'],
      ['pi-stylesheet', '<svg><?xml-stylesheet href="https://evil.example/x.css"?></svg>'],
      ['cdata', '<svg><![CDATA[<script>1</script>]]></svg>'],
      ['external', '<svg><image href="https://evil.example/x.png"/></svg>'],
      ['feimage-external', '<svg><feImage href="https://evil.example/x.png"/></svg>'],
      ['css-external', '<svg><style>rect{fill:url(&#104;ttps://evil.example/x)}</style></svg>'],
      ['css-import', '<svg><style>@import url(https://evil.example/x.css);</style></svg>'],
      ['css-import-comment-split', '<svg><style>@im/**/port "https://evil.example/x.css";</style></svg>'],
      ['css-url-comment-split', '<svg><style>rect{fill:u/**/rl(https://evil.example/x)}</style></svg>'],
      ['css-image-set', '<svg><style>rect{background-image:image-set("https://evil.example/x.png")}</style></svg>'],
      ['css-font-src', '<svg><style>@font-face{font-family:x;src:"https://evil.example/x.woff"}</style></svg>'],
      ['css-style-attr-comment', '<svg><rect style="fill:u/**/rl(https://evil.example/x)"/></svg>'],
      // S3d: a CSS comment is not an XML comment — tags inside `/* ... */` still parse
      // as markup in SVG, so the structural deny list must see them.
      ['wrapped-script', '<svg>/*<script>alert(1)</script>*/</svg>'],
      ['wrapped-prefixed-script', '<svg>/*<svg:script xmlns:svg="http://www.w3.org/2000/svg">1</svg:script>*/</svg>'],
      ['wrapped-foreignobject', '<svg>/*<foreignObject><img src="x"/></foreignObject>*/</svg>'],
      ['wrapped-image-external', '<svg>/*<image href="https://evil.example/x.png"/>*/</svg>'],
      ['wrapped-cdata', '<svg>/*<![CDATA[<script>1</script>]]>*/</svg>'],
      ['unquoted-href', '<svg><a href=javascript:alert(1)>x</a></svg>'],
      ['css-expression', '<svg><rect style="fill:expression(alert(1))"/></svg>'],
      ['data-svg', '<svg><a href="data:image/svg+xml;base64,PHN2Zy8+">x</a></svg>'],
      ['data-html', '<svg><a href="data:text/html,<script>1</script>">x</a></svg>'],
      ['unquoted-handler', '<svg/onload=alert(1)>'],
      ['not-svg', 'just text'],
    ]) {
      assert.equal(isSafeSvgBuffer(Buffer.from(payload)).ok, false, 'unsafe SVG rejected: ' + name)
    }
    assert.equal(isSafeSvgBuffer(Buffer.alloc(SVG_MAX_BYTES + 1, 0x20)).ok, false, 'oversized SVG rejected')
  })
})

await testAsync('S3b: SVG responses carry a sandbox CSP and nosniff', async () => {
  await withTempDirAsync('tl-svg-serve-', async (dir) => {
    const svgPath = join(dir, 'look.svg')
    writeFileSync(svgPath, '<svg xmlns="http://www.w3.org/2000/svg"><rect width="2" height="2"/></svg>')
    const capture = (file, name) => {
      const headers = {}
      const res = new Writable({
        write(_chunk, _encoding, done) {
          done()
        },
      })
      res.writeHead = (status, values) => {
        headers.status = status
        Object.assign(headers, values)
      }
      servePath({ method: 'GET', headers: {} }, res, file, name)
      return new Promise((resolve) => res.on('finish', () => resolve(headers)))
    }
    const svgHeaders = await capture(svgPath, 'look.svg')
    assert.equal(svgHeaders['content-type'], 'image/svg+xml')
    assert.match(String(svgHeaders['content-security-policy']), /sandbox/i, 'direct SVG navigation is sandboxed')
    assert.match(String(svgHeaders['content-security-policy']), /default-src 'none'/i, 'SVG documents cannot load script')
    assert.equal(svgHeaders['x-content-type-options'], 'nosniff')
    // A raster upload keeps the old streaming headers (no unnecessary CSP).
    const pngPath = join(dir, 'still.png')
    writeFileSync(pngPath, 'png')
    const pngHeaders = await capture(pngPath, 'still.png')
    assert.equal(pngHeaders['content-type'], 'image/png')
    assert.equal(pngHeaders['content-security-policy'], undefined, 'non-SVG responses are unchanged')
    // S3c: the vendored WE host's own serveFile must add the same SVG fence on every
    // writeHead path (HEAD/206/200/416), not just the skin's servePath.
    const weHostSource = readFileSync(new URL('../lib/we-wallpaper/host.mjs', import.meta.url), 'utf8')
    const weServeStart = weHostSource.indexOf('function serveFile(req, res, abs, cacheControl = "no-cache") {')
    const weServe = weHostSource.slice(weServeStart, weServeStart + 3200)
    assert.ok(weServeStart > 0, 'WE host serveFile present')
    assert.match(weServe, /const type = mimeFor\(abs\);/, 'WE host computes the MIME type once')
    assert.match(weServe, /if \(type === "image\/svg\+xml"\) \{/, 'WE host applies the SVG fence')
    assert.match(weServe, /content-security-policy[^\n]*sandbox; default-src 'none'/, 'WE host SVG CSP matches servePath')
    assert.ok((weServe.match(/\.\.\.headers/g) ?? []).length >= 4, 'every WE writeHead path carries the base headers')
  })
})

test('v2.7.2: WE host bounds untrusted pkg textures and refuses symlinked project files', () => {
  const weSource = readFileSync(new URL('../lib/we-wallpaper/host.mjs', import.meta.url), 'utf8')
  assert.match(weSource, /const MAX_TEXTURE_BYTES = 256 \* 1024 \* 1024;/, 'decoded texture budget exists')
  assert.match(weSource, /decompressedLen === 0 \|\| decompressedLen > MAX_TEXTURE_BYTES/, 'LZ4 output length is capped')
  assert.match(weSource, /width \* height \* 4 > MAX_TEXTURE_BYTES/, 'RGBA expansion is capped before allocation')
  assert.match(weSource, /imageWidth > 16384 \|\| imageHeight > 16384/, 'image dimensions are capped')
  assert.match(weSource, /realPathInside\(base, candidate\) === false\) continue/, 'scene.pkg candidates stay inside the project')
  assert.match(weSource, /realPathInside\(base, abs\) === false\) continue/, 'preview candidates stay inside the project')
  assert.match(weSource, /realPathInside\(resolve\(entry\.dir\), abs\)/, 'media files stay inside the project')
  const indexSource = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
  assert.match(indexSource, /bad request target/, 'a malformed request target answers 400 instead of throwing')
})

// v2.3.1: a recorded scene video is only a cache hit when its container is
// readable. The recorder writes its index last, so a file truncated mid-finalize
// used to pass the byte-count check and stick as "ready"; recording is capped at
// 4K UHD, so a 4K desktop stays native and a 5K/8K one scales down.
test('scene video: container structure gates the cache and the capture is capped at 4K', () => {
  const box = (type, payload) => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(payload.length + 8, 0)
    head.write(type, 4, 'latin1')
    return Buffer.concat([head, payload])
  }
  const build = ({ seconds = 12, timescale = 600, moov = 'normal', mdatBytes = 1024 * 1024 } = {}) => {
    const ftyp = box('ftyp', Buffer.concat([Buffer.from('isom'), Buffer.from([0, 0, 2, 0]), Buffer.from('isomiso2')]))
    const mvhdBody = Buffer.alloc(100)
    mvhdBody.writeUInt32BE(timescale, 12)
    mvhdBody.writeUInt32BE(Math.round(seconds * timescale), 16)
    const moovBox = moov === 'none' ? Buffer.alloc(0) : moov === 'no-mvhd' ? box('moov', box('trak', Buffer.alloc(40))) : box('moov', box('mvhd', mvhdBody))
    // The real recorder lays out ftyp + mdat + moov, with the index written last.
    return Buffer.concat([ftyp, box('mdat', Buffer.alloc(mdatBytes, 0x11)), moovBox])
  }
  const source = readFileSync(new URL('../lib/we-wallpaper/host.mjs', import.meta.url), 'utf8')
  assert.match(source, /wcap-output-invalid:/, 'an unreadable recorder output is rejected by name')
  assert.match(source, /await settleRecorder\(activeRecorder/, 'the recorder process is awaited before copying')
  withTempDir('tl-scene-video-', (dir) => {
    const write = (name, bytes) => {
      const path = join(dir, name + '.mp4')
      writeFileSync(path, bytes)
      return path
    }
    const valid = build()
    assert.deepEqual(inspectSceneMp4(write('ok', valid)), { ok: true, reason: null, duration: 12 })
    assert.equal(inspectSceneMp4(write('cut-index', valid.subarray(0, valid.length - 60))).reason, 'bad-box-header')
    assert.equal(inspectSceneMp4(write('no-moov', build({ moov: 'none' }))).reason, 'moov-missing')
    assert.equal(inspectSceneMp4(write('no-mvhd', build({ moov: 'no-mvhd' }))).reason, 'mvhd-missing')
    assert.equal(inspectSceneMp4(write('short', build({ seconds: 2 }))).reason, 'duration-out-of-range:2.00s')
    assert.equal(inspectSceneMp4(write('tiny', Buffer.from('ftypisom'))).reason, 'too-small')
    assert.deepEqual(captureSize({ width: 3840, height: 2160 }), { width: 3840, height: 2160 })
    assert.deepEqual(captureSize({ width: 5120, height: 2880 }), { width: 3840, height: 2160 })
    assert.deepEqual(captureSize({ width: 5120, height: 1440 }), { width: 3840, height: 1080 })
    assert.deepEqual(captureSize({ width: 1920, height: 1080 }), { width: 1920, height: 1080 })
    assert.deepEqual(captureSize({}), { width: 1920, height: 1080 })
  })
})

await testAsync('bundle import skips unsafe entries without writing files', async () => {
  await withTempDirAsync('tl-bundle-', async (dir) => {
    const store = new SettingsStore(join(dir, 'state', 'settings.json'))
    const options = { store, stagingDir: join(dir, 'staging'), uploadDir: join(dir, 'uploads') }
    const mount = (req, res) => handleImport(req, res, options)
    const malicious = gzipSync(buildTarBuffer([{ name: '../evil.mp4', data: 'x' }]))
    const skipped = await callRoute(mount, 'POST', '/skin-tianlight/_import', { 'content-type': 'application/gzip' }, malicious)
    assert.equal(skipped.status, 200)
    const skippedResult = skipped.bodyJson()
    assert.deepEqual(skippedResult.imported, [])
    assert.deepEqual(skippedResult.skipped, ['../evil.mp4'])
    assert.equal(existsSync(join(dir, 'uploads')), false)
    assert.equal(existsSync(join(dir, 'staging')), false)

    const wrongType = await callRoute(mount, 'POST', '/skin-tianlight/_import', { 'content-type': 'text/html' }, malicious)
    assert.equal(wrongType.status, 415)

    const garbage = await callRoute(
      mount,
      'POST',
      '/skin-tianlight/_import',
      { 'content-type': 'application/gzip' },
      Buffer.from('this is not a gzip archive'),
    )
    assert.equal(garbage.status, 400)
    assert.equal(existsSync(join(dir, 'uploads')), false)
  })
})

await testAsync('bundle export/import never carries per-browser data keys', async () => {
  await withTempDirAsync('tl-bundle-data-', async (dir) => {
    // Export: a host state that still carries legacy data keys must ship settings only.
    const legacyState = {
      schemaVersion: 5,
      revision: 4,
      updatedAt: null,
      settings: {
        'tianlight.wallpaper': 'a',
        'tianlight.petChats.v1': 'chat',
        'tianlight.life.v1': 'life',
        'tianlight.petMind.v1': 'mind',
        // R4A: session-only capability document must never ship either.
        'tianlight.pet.permissions.v1': JSON.stringify({ version: 1, granted: { agentChat: true, shell: true } }),
      },
    }
    const exported = await callRoute(
      (req, res) => handleBundle(req, res, { build: PKG_VERSION, state: legacyState, files: [] }),
      'GET',
      '/skin-tianlight/_bundle',
    )
    assert.equal(exported.status, 200)
    let settingsText = null
    await parseTar(Readable.from([gunzipSync(exported.body())]), {
      onEntry: async (entry) => {
        if (entry.name !== 'settings.json') return
        const chunks = []
        for await (const chunk of entry.data) chunks.push(chunk)
        settingsText = Buffer.concat(chunks).toString('utf8')
      },
    })
    const shipped = JSON.parse(settingsText)
    assert.deepEqual(shipped.settings, { 'tianlight.wallpaper': 'a' })
    assert.equal('tianlight.pet.permissions.v1' in shipped.settings, false)
    assert.equal(shipped.revision, 4)

    // Import: an old bundle that still contains data keys or capability grants must
    // not write them back into the host settings mirror.
    const store = new SettingsStore(join(dir, 'imported-state', 'settings.json'))
    const archive = buildTarBuffer([
      {
        name: 'settings.json',
        data: JSON.stringify({
          settings: {
            'tianlight.wallpaper': 'b',
            'tianlight.petChats.v1': 'chat',
            'tianlight.petMind.v1': 'mind',
            'tianlight.pet.permissions.v1': JSON.stringify({ version: 1, granted: { agentChat: true, shell: true } }),
          },
        }),
      },
    ])
    const imported = await callRoute(
      (req, res) => handleImport(req, res, { store, stagingDir: join(dir, 'staging'), uploadDir: join(dir, 'uploads') }),
      'POST',
      '/skin-tianlight/_import',
      { 'content-type': 'application/gzip' },
      gzipSync(archive),
    )
    assert.equal(imported.status, 200)
    const result = imported.bodyJson()
    assert.deepEqual(result.settings, { 'tianlight.wallpaper': 'b' })
    assert.deepEqual(store.read().settings, { 'tianlight.wallpaper': 'b' })
  })
})

await testAsync('frame cache route stores, serves and clears entries', async () => {
  await withTempDirAsync('tl-cache-route-', async (dir) => {
    const cache = new FrameCache({ dir: join(dir, 'frame-cache') })
    const keyPath = '/skin-tianlight/_frame-cache?key=bg-main.16x9.1920'
    const mount = (req, res) => handleFrameCache(req, res, urlOf(req.url), cache)
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(8)])
    const posted = await callRoute(mount, 'POST', keyPath, { 'content-type': 'image/webp' }, webp)
    assert.equal(posted.status, 200)
    assert.equal(posted.bodyJson().bytes, webp.length)

    const hit = await callRoute(mount, 'GET', keyPath)
    assert.equal(hit.status, 200)
    assert.equal(hit.headers['content-type'], 'image/webp')
    assert.deepEqual(hit.body(), webp)

    const missing = await callRoute(mount, 'GET', '/skin-tianlight/_frame-cache?key=nope')
    assert.equal(missing.status, 404)
    const badKey = await callRoute(mount, 'GET', '/skin-tianlight/_frame-cache?key=../escape')
    assert.equal(badKey.status, 400)
    const junk = await callRoute(mount, 'POST', '/skin-tianlight/_frame-cache?key=junk', { 'content-type': 'image/webp' }, Buffer.from('not an image at all'))
    assert.equal(junk.status, 400)
    const wrongType = await callRoute(mount, 'POST', '/skin-tianlight/_frame-cache?key=other', { 'content-type': 'text/html' }, webp)
    assert.equal(wrongType.status, 415)

    const status = await callRoute(
      (req, res) => handleFrameCacheStatus(req, res, cache),
      'GET',
      '/skin-tianlight/_frame-cache/status',
    )
    assert.equal(status.status, 200)
    const statusPayload = status.bodyJson()
    assert.equal(statusPayload.entries, 1)
    assert.ok(statusPayload.hits >= 1)
    assert.ok(statusPayload.misses >= 1)

    const cleared = await callRoute(mount, 'DELETE', '/skin-tianlight/_frame-cache')
    assert.equal(cleared.status, 200)
    assert.equal(cleared.bodyJson().cleared, 1)
    assert.equal(cache.lookup('bg-main.16x9.1920'), null)
  })
})

await testAsync('web project route serves the entry page with the sandbox CSP', async () => {
  await withTempDirAsync('tl-web-route-', async (root) => {
    const projectDir = join(root, '2001')
    mkdirSync(projectDir)
    writeFileSync(join(projectDir, 'project.json'), JSON.stringify({ type: 'web', file: 'index.html' }))
    writeFileSync(join(projectDir, 'index.html'), '<html>rain</html>')
    writeFileSync(join(projectDir, 'app.js'), 'console.log(1)')
    writeFileSync(join(projectDir, 'evil.exe'), 'MZ')
    const mount = (req, res) => handleWebProject(req, res, req.url.split('?')[0].replace('/skin-tianlight/', ''), [root])
    const page = await callRoute(mount, 'GET', '/skin-tianlight/_web-project/0/2001')
    assert.equal(page.status, 200)
    assert.equal(page.bodyText(), '<html>rain</html>')
    assert.match(String(page.headers['content-type']), /text\/html/)
    assert.match(String(page.headers['content-security-policy']), /sandbox allow-scripts/)
    const script = await callRoute(mount, 'GET', '/skin-tianlight/_web-project/0/2001/app.js')
    assert.equal(script.status, 200)
    assert.match(String(script.headers['content-type']), /javascript/)
    const exe = await callRoute(mount, 'GET', '/skin-tianlight/_web-project/0/2001/evil.exe')
    assert.equal(exe.status, 404)
    const traversal = await callRoute(mount, 'GET', '/skin-tianlight/_web-project/0/2001/..%2F..%2Fpackage.json')
    assert.equal(traversal.status, 404)
    const missingProject = await callRoute(mount, 'GET', '/skin-tianlight/_web-project/0/9999')
    assert.equal(missingProject.status, 404)
  })
})

await testAsync('transcode route reports 501 without ffmpeg and 400 for unknown inputs', async () => {
  await withTempDirAsync('tl-transcode-', async (dir) => {
    const assets = join(dir, 'assets')
    mkdirSync(assets)
    writeFileSync(join(assets, 'clip.mp4'), 'not really a video')
    const options = {
      assetsDir: assets,
      uploadsDir: join(dir, 'uploads'),
      derivedDir: join(dir, 'derived'),
      command: 'tl-ffmpeg-not-installed-' + process.pid,
    }
    const mount = (req, res) => handleTranscode(req, res, urlOf(req.url), options)
    const unknown = await callRoute(mount, 'POST', '/skin-tianlight/_transcode?name=nope.mp4')
    assert.equal(unknown.status, 400)
    const unsupportedKind = await callRoute(mount, 'POST', '/skin-tianlight/_transcode?name=../x.mp4')
    assert.equal(unsupportedKind.status, 400)
    const noBinary = await callRoute(mount, 'POST', '/skin-tianlight/_transcode?name=clip.mp4')
    assert.equal(noBinary.status, 501)
    const getNotAllowed = await callRoute(mount, 'GET', '/skin-tianlight/_transcode?name=clip.mp4')
    assert.equal(getNotAllowed.status, 405)
    const status = await callRoute((req, res) => handleTranscodeStatus(req, res), 'GET', '/skin-tianlight/_transcode/status')
    assert.equal(status.status, 200)
    assert.equal(typeof status.bodyJson().ffmpeg, 'boolean')
    assert.equal(existsSync(join(dir, 'derived')), false)
  })
})

test('transcode input resolution stays inside the media directories', () => {
  withTempDir('tl-transcode-', (dir) => {
    const assets = join(dir, 'assets')
    const uploads = join(dir, 'uploads')
    mkdirSync(assets)
    mkdirSync(uploads)
    writeFileSync(join(assets, 'clip.mp4'), 'a')
    writeFileSync(join(uploads, 'sky.gif'), 'b')
    const options = { assetsDir: assets, uploadsDir: uploads, derivedDir: join(dir, 'derived') }
    assert.notEqual(resolveTranscodeSource('clip.mp4', options), null)
    assert.notEqual(resolveTranscodeSource('uploads/sky.gif', options), null)
    for (const bad of ['../clip.mp4', 'unknown/x.mp4', 'uploads/../clip.mp4', 'a/b/c.mp4', '', null]) {
      assert.equal(resolveTranscodeSource(bad, options), null, String(bad))
    }
  })
})

// ---- R4B: transcode route hardening (cap, abort on disconnect, distinct output keys) ----
await testAsync('R4B transcode: concurrency cap, client-disconnect kill, distinct output keys', async () => {
  await withTempDirAsync('tl-transcode-r4b-', async (dir) => {
    const assets = join(dir, 'assets')
    const uploads = join(dir, 'uploads')
    const derivedDir = join(dir, 'derived')
    mkdirSync(assets)
    mkdirSync(uploads)
    writeFileSync(join(assets, 'x.mp4'), 'asset-bytes')
    writeFileSync(join(uploads, 'x.mp4'), 'upload-bytes')
    const base = { assetsDir: assets, uploadsDir: uploads, derivedDir, assumeFfmpeg: true }
    const urlFor = (name) => '/skin-tianlight/_transcode?name=' + encodeURIComponent(name)
    const writeTemp = (args) => writeFileSync(args[args.length - 1], 'mp4')
    const runOk = async (args) => {
      writeTemp(args)
      return { ok: true, code: 0 }
    }
    const runOnce = (options) => (name) =>
      callRoute((req, res) => handleTranscode(req, res, urlOf(req.url), options), 'POST', urlFor(name))

    // 1) assets/x.mp4 and uploads/x.mp4 must not overwrite each other.
    const fromAssets = await runOnce({ ...base, runTranscodeImpl: runOk })('x.mp4')
    const fromUploads = await runOnce({ ...base, runTranscodeImpl: runOk })('uploads/x.mp4')
    assert.equal(fromAssets.status, 200)
    assert.equal(fromUploads.status, 200)
    assert.equal(fromAssets.bodyJson().output, 'derived/assets-x.h264.mp4')
    assert.equal(fromUploads.bodyJson().output, 'derived/uploads-x.h264.mp4')
    assert.ok(existsSync(join(derivedDir, 'assets-x.h264.mp4')), 'asset derivative exists')
    assert.ok(existsSync(join(derivedDir, 'uploads-x.h264.mp4')), 'upload derivative exists')

    // 2) concurrency cap: two running jobs, the third POST answers 429.
    let entered = 0
    const gates = []
    const pendingRun = (args) => {
      writeTemp(args)
      entered += 1
      return new Promise((resolveRun) => gates.push(() => resolveRun({ ok: true, code: 0 })))
    }
    const capped = { ...base, maxConcurrent: 2, runTranscodeImpl: pendingRun }
    const mount = (req, res) => handleTranscode(req, res, urlOf(req.url), capped)
    const first = callRoute(mount, 'POST', urlFor('x.mp4'))
    const second = callRoute(mount, 'POST', urlFor('uploads/x.mp4'))
    const waitStart = Date.now()
    while (entered < 2 && Date.now() - waitStart < 1500) await new Promise((resolveTick) => setTimeout(resolveTick, 10))
    assert.equal(entered, 2, 'both transcodes entered the runner')
    const third = await callRoute(mount, 'POST', urlFor('x.mp4'))
    assert.equal(third.status, 429)
    assert.equal(third.bodyJson().limit, 2)
    for (const gate of gates.splice(0)) gate()
    assert.equal((await first).status, 200)
    assert.equal((await second).status, 200)

    // 3) client disconnect aborts the running ffmpeg (AbortSignal reaches the runner).
    let seenSignal = null
    const held = []
    const abortRun = (_args, runOptions) => {
      seenSignal = runOptions.signal
      return new Promise((resolveRun) => held.push(() => resolveRun({ ok: false, code: null, reason: 'client disconnected', aborted: true })))
    }
    const req = fakeRequest('POST', urlFor('x.mp4'))
    const res = fakeResponse()
    void handleTranscode(req, res, urlOf(req.url), { ...base, runTranscodeImpl: abortRun }).catch(() => {})
    const abortStart = Date.now()
    while (seenSignal === null && Date.now() - abortStart < 1500) await new Promise((resolveTick) => setTimeout(resolveTick, 10))
    assert.ok(seenSignal !== null, 'runner received the abort signal')
    res.destroy()
    await new Promise((resolveTick) => setTimeout(resolveTick, 50))
    assert.equal(seenSignal.aborted, true, 'client close aborts the running transcode')
    for (const gate of held) gate()
    await new Promise((resolveTick) => setTimeout(resolveTick, 50))

    // 4) R8b (REV-R4B 1): a disconnect during the ffmpeg PROBE window must abort the
    // route before any transcode starts (the old code attached the close listener only
    // after the await, so a closed tab during a cache-miss probe still ran ffmpeg).
    let releaseProbe = null
    const probeGate = new Promise((resolveProbe) => {
      releaseProbe = resolveProbe
    })
    let probeCalls = 0
    const probeReq = fakeRequest('POST', urlFor('x.mp4'))
    const probeRes = fakeResponse()
    const pendingRoute = handleTranscode(probeReq, probeRes, urlOf(probeReq.url), {
      ...base,
      assumeFfmpeg: false,
      ffmpegStatusImpl: async () => {
        probeCalls += 1
        await probeGate
        return { ffmpeg: true, version: 'test' }
      },
      runTranscodeImpl: async () => {
        probeCalls += 100
        return { ok: true, code: 0 }
      },
    }).catch(() => {})
    const probeStart = Date.now()
    while (probeCalls === 0 && Date.now() - probeStart < 1500) await new Promise((resolveTick) => setTimeout(resolveTick, 10))
    assert.equal(probeCalls, 1, 'probe started')
    probeRes.destroy()
    releaseProbe()
    await pendingRoute
    await new Promise((resolveTick) => setTimeout(resolveTick, 50))
    assert.equal(probeCalls, 1, 'no transcode runner started after a probe-window disconnect')
  })
})

await testAsync('non-stream request shapes map malformed input to 400, never 500', async () => {
  await withTempDirAsync('tl-plainreq-', async (dir) => {
    const store = new SettingsStore(join(dir, 'state', 'settings.json'))
    const importMount = (req, res) =>
      handleImport(req, res, { store, stagingDir: join(dir, 'staging'), uploadDir: join(dir, 'uploads') })
    // Empty gzip body is malformed input, not a server fault.
    const emptyArchive = await callRoutePlain(importMount, 'POST', '/skin-tianlight/_import', { 'content-type': 'application/gzip' }, '')
    assert.equal(emptyArchive.status, 400)
    const notGzip = await callRoutePlain(importMount, 'POST', '/skin-tianlight/_import', { 'content-type': 'application/gzip' }, 'plain text')
    assert.equal(notGzip.status, 400)
    assert.equal(existsSync(join(dir, 'staging')), false)
    assert.equal(existsSync(join(dir, 'uploads')), false)

    const cache = new FrameCache({ dir: join(dir, 'frame-cache') })
    const cacheMount = (req, res) => handleFrameCache(req, res, urlOf(req.url), cache)
    const junk = await callRoutePlain(
      cacheMount,
      'POST',
      '/skin-tianlight/_frame-cache?key=plain.1',
      { 'content-type': 'image/webp' },
      'not-an-image',
    )
    assert.equal(junk.status, 400)
    assert.equal(cache.lookup('plain.1'), null)
    const emptyFrame = await callRoutePlain(
      cacheMount,
      'POST',
      '/skin-tianlight/_frame-cache?key=plain.2',
      { 'content-type': 'image/webp' },
      '',
    )
    assert.equal(emptyFrame.status, 400)
    const wrongType = await callRoutePlain(
      cacheMount,
      'POST',
      '/skin-tianlight/_frame-cache?key=plain.3',
      { 'content-type': 'text/html' },
      'x',
    )
    assert.equal(wrongType.status, 415)
    // Bytes that do not match the declared image type are malformed input too.
    const mismatch = await callRoutePlain(
      cacheMount,
      'POST',
      '/skin-tianlight/_frame-cache?key=plain.4',
      { 'content-type': 'image/webp' },
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
    )
    assert.equal(mismatch.status, 400)
    assert.equal(cache.lookup('plain.4'), null)
  })
})

// ---- index.js wiring: the prefix handler mounts every v0.5.0 route ----
await testAsync('index handler mounts the new routes and keeps the GET/HEAD gate', async () => {
  let handler = null
  const carrier = {
    register: (route) => {
      handler = route.handler
      return () => {}
    },
  }
  hostApply({
    get: (name) => (name === 'webServer' ? carrier : undefined),
    webServer: carrier,
    effect: (fn) => {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    inject: (_deps, callback) => callback(),
  })
  assert.equal(typeof handler, 'function')
  const mount = (req, res) => handler(req, res)

  const engines = await callRoute(mount, 'GET', '/skin-tianlight/_engines?build=' + PKG_VERSION)
  assert.equal(engines.status, 200)
  assert.equal(engines.bodyJson().build, PKG_VERSION)
  assert.equal(engines.bodyJson().capabilities.settings, true)

  const settings = await callRoute(mount, 'GET', '/skin-tianlight/_settings')
  assert.equal(settings.status, 200)
  assert.equal(settings.bodyJson().ok, true)

  const cacheStatus = await callRoute(mount, 'GET', '/skin-tianlight/_frame-cache/status')
  assert.equal(cacheStatus.status, 200)
  for (const key of ['entries', 'bytes', 'hits', 'misses', 'maxBytes']) assert.ok(key in cacheStatus.bodyJson(), key)

  const transcodeStatus = await callRoute(mount, 'GET', '/skin-tianlight/_transcode/status')
  assert.equal(transcodeStatus.status, 200)
  assert.equal(typeof transcodeStatus.bodyJson().ffmpeg, 'boolean')

  const bundleHead = await callRoute(mount, 'HEAD', '/skin-tianlight/_bundle')
  assert.equal(bundleHead.status, 200)
  assert.match(String(bundleHead.headers['content-type']), /gzip/)
  assert.equal(bundleHead.body().length, 0)

  const wallpapers = await callRoute(mount, 'GET', '/skin-tianlight/_wallpapers')
  assert.equal(wallpapers.status, 200)
  assert.ok(Array.isArray(wallpapers.bodyJson().items))

  const importWrongType = await callRoute(mount, 'POST', '/skin-tianlight/_import', { 'content-type': 'text/html' }, 'x')
  assert.equal(importWrongType.status, 415)

  const missingFrame = await callRoute(mount, 'GET', '/skin-tianlight/_frame-cache')
  assert.equal(missingFrame.status, 400)

  const webProject = await callRoute(mount, 'GET', '/skin-tianlight/_web-project/0/nope')
  assert.equal(webProject.status, 404)

  // The legacy GET/HEAD gate is still in force for routes that are read-only.
  const postManifest = await callRoute(mount, 'POST', '/skin-tianlight/_manifest')
  assert.equal(postManifest.status, 405)
})

// ---- v0.6.0: Wallpaper Engine library integration (temp fixtures only) ----
// The real Steam/WE install is never touched: DSH_WE_DIR points the scanner at a
// throwaway Steam tree, TIANLIGHT_WE_HOME keeps state/cache out of the repo, and
// TIANLIGHT_WE_DISABLE_SCENE_VIDEO guarantees the recorder can never spawn.
const WE_ENV_KEYS = ['DSH_WE_DIR', 'TIANLIGHT_WE_HOME', 'TIANLIGHT_WE_DISABLE_SCENE_VIDEO', 'TIANLIGHT_REPKG_PATH', 'REPKG_PATH']

const withWeEnv = async (values, fn) => {
  const saved = new Map()
  for (const key of WE_ENV_KEYS) {
    saved.set(key, process.env[key])
    delete process.env[key]
  }
  for (const [key, value] of Object.entries(values)) process.env[key] = value
  try {
    return await fn()
  } finally {
    for (const key of WE_ENV_KEYS) {
      const value = saved.get(key)
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

const writeWeProject = (dir, project, extra = {}) => {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ preview: 'preview.jpg', ...project }))
  writeFileSync(join(dir, 'preview.jpg'), 'fixture-preview-bytes')
  for (const [name, bytes] of Object.entries(extra)) writeFileSync(join(dir, name), bytes)
}

/** One throwaway WE install: 6 local projects + 3 workshop items. */
const makeWeFixture = (root) => {
  const weRoot = join(root, 'steamapps', 'common', 'wallpaper_engine')
  const workshopDir = join(root, 'steamapps', 'workshop', 'content', '431960')
  const projects = join(weRoot, 'projects', 'defaultprojects')
  writeWeProject(join(projects, '本地场景'), { title: '本地场景 静态', type: 'scene', file: 'scene.json' })
  writeWeProject(join(projects, '本地场景包'), { title: '本地场景 包', type: 'scene', file: 'scene.pkg' }, { 'scene.pkg': 'fixture-pkg' })
  writeWeProject(join(projects, '网页项目'), { title: '本地网页 壁纸', type: 'web', file: 'index.html' }, { 'index.html': '<html>local-web</html>' })
  writeWeProject(join(projects, '视频项目'), { title: '本地视频', type: 'video', file: 'wall.mp4' }, { 'wall.mp4': 'fake-mp4-bytes' })
  writeWeProject(join(projects, '音频项目'), { title: 'Audio Visualizer', type: 'audio', file: 'a.json' })
  // A project with a media file but no preview image: the panel must fall back.
  writeWeProject(join(projects, '无预览项目'), { title: '无预览 图片', type: 'image', file: 'image.png' }, { 'image.png': 'png-bytes' })
  rmSync(join(projects, '无预览项目', 'preview.jpg'), { force: true })
  writeWeProject(join(workshopDir, '1001'), { title: '工坊场景 HD', type: 'scene', file: 'scene.pkg' }, { 'scene.pkg': 'fixture-pkg' })
  writeWeProject(join(workshopDir, '2002'), { title: 'Workshop Video 4K', type: 'video', file: 'video.mp4' }, { 'video.mp4': '0123456789' })
  writeWeProject(join(workshopDir, '3003'), { title: '[中文] 工坊网页', type: 'web', file: 'index.html' }, { 'index.html': '<html>workshop-web</html>' })
  return { weRoot, workshopDir }
}

/** Mount the real host half with a carrier that records every prefix route.
 *  `services` fills the Context lookups the new write routes resolve per request
 *  (e.g. `{ llm, agentDefaultModel }` for the v2.0.0 pet chat bridge). */
const mountHostRoutes = (services = {}) => {
  const routes = []
  const carrier = {
    register: (route) => {
      routes.push(route)
      return () => {}
    },
  }
  hostApply({
    get: (name) => (name === 'webServer' ? carrier : services[name]),
    webServer: carrier,
    effect: (fn) => {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    inject: (_deps, callback) => callback(),
  })
  return routes
}

const dispatchMounted = (routes, req, res) => {
  const pathname = String(req.url).split('?')[0]
  const route = routes.find((candidate) => pathname === candidate.path || pathname.startsWith(candidate.path + '/'))
  if (route === undefined) throw new Error('no mounted route for ' + pathname)
  return route.handler(req, res)
}

const callMounted = async (routes, method, url, headers = {}, body = null) => {
  const req = fakeRequest(method, url, headers, body)
  const res = fakeResponse()
  dispatchMounted(routes, req, res)
  return waitForResponse(res)
}

await testAsync('WE library: fixture projects map into _wallpapers with kinds/urls/titles', async () => {
  await withTempDirAsync('tl-we-', async (root) => {
    const fixture = makeWeFixture(root)
    const runtime = join(root, 'runtime')
    await withWeEnv({ DSH_WE_DIR: fixture.weRoot, TIANLIGHT_WE_HOME: runtime, TIANLIGHT_WE_DISABLE_SCENE_VIDEO: '1' }, async () => {
      const routes = mountHostRoutes()
      const response = await callMounted(routes, 'GET', '/skin-tianlight/_wallpapers')
      assert.equal(response.status, 200)
      const items = response.bodyJson().items
      const weItems = items.filter((item) => item.source === 'we')
      assert.equal(weItems.length, 9, 'fixture library size')
      assert.equal(new Set(weItems.map((item) => item.id)).size, 9, 'deduped by WE id')
      // panel counters: Steam workshop vs local projects
      for (const item of weItems) assert.ok(['workshop', 'project'].includes(item.weSource), item.id + ' weSource')
      const byId = new Map(weItems.map((item) => [item.id, item]))

      const workshopScene = byId.get('we:1001')
      assert.equal(workshopScene.kind, 'image')
      assert.equal(workshopScene.weType, 'scene')
      assert.equal(workshopScene.weSource, 'workshop')
      assert.equal(workshopScene.title, '工坊场景 HD')
      assert.equal(workshopScene.url, '/api/we-wallpaper/pkg/1001')
      assert.equal(workshopScene.preview, '/api/we-wallpaper/preview/1001')
      assert.ok(workshopScene.bytes > 0)

      const workshopVideo = byId.get('we:2002')
      assert.equal(workshopVideo.kind, 'video')
      assert.equal(workshopVideo.weType, 'video')
      assert.equal(workshopVideo.weSource, 'workshop')
      assert.equal(workshopVideo.url, '/api/we-wallpaper/media/2002')
      assert.equal(workshopVideo.bytes, 10)

      const workshopWeb = byId.get('we:3003')
      assert.equal(workshopWeb.kind, 'web')
      assert.equal(workshopWeb.weSource, 'workshop')
      assert.equal(workshopWeb.title, '[中文] 工坊网页')
      assert.equal(workshopWeb.url, '/api/we-wallpaper/web/3003/index.html')

      const local = weItems.filter((item) => item.weId.startsWith('local-'))
      assert.equal(local.length, 6, 'local projects are listed too')
      for (const item of local) assert.equal(item.weSource, 'project')
      const localPkgScene = local.find((item) => item.weType === 'scene' && item.url.includes('/pkg/'))
      const localLooseScene = local.find((item) => item.weType === 'scene' && item.url.includes('/preview/'))
      assert.ok(localPkgScene !== undefined, 'local scene with scene.pkg uses /pkg')
      assert.ok(localLooseScene !== undefined, 'local loose scene falls back to the preview image')
      assert.equal(localPkgScene.url, '/api/we-wallpaper/pkg/' + encodeURIComponent('local-本地场景包'))
      const localWeb = local.find((item) => item.weType === 'web')
      assert.equal(localWeb.kind, 'web')
      assert.ok(localWeb.url.endsWith('/index.html'))
      const unknown = local.find((item) => item.weType === 'audio')
      assert.equal(unknown.kind, 'image', 'audio/unknown types degrade to a static image')
      assert.ok(unknown.url.includes('/preview/'))
      assert.ok(weItems.some((item) => item.title === '本地场景 静态'), 'Chinese titles pass through as-is')

      // A wallpaper with no preview file omits the optional preview field.
      const noPreview = byId.get('we:local-无预览项目')
      assert.ok(noPreview !== undefined, 'no-preview project is still listed')
      assert.equal(noPreview.kind, 'image')
      assert.equal(Object.hasOwn(noPreview, 'preview'), false, 'preview field is omitted when absent')

      // R7: the repository's own media is optional on a clean clone/CI, so this test
      // asserts the structural contract (WE items appended as one trailing block,
      // non-WE items keep their shape) instead of "some local wallpaper exists".
      const firstWe = items.findIndex((item) => item.source === 'we')
      assert.ok(firstWe >= 0, 'WE items are present')
      assert.equal(items.slice(firstWe).filter((item) => item.source !== 'we').length, 0, 'WE block stays at the end')
      assert.ok(
        items.every((item) => item.source === 'we' || (typeof item.id === 'string' && typeof item.url === 'string' && typeof item.kind === 'string')),
        'non-WE catalog items keep their shape',
      )
      assert.equal(items.filter((item) => item.id === 'we:1001').length, 1)
      assert.equal(__test.listWeSkinItems().length, 9)
      assert.deepEqual(__test.weLibraryStatus(), { found: true, count: 9, root: fixture.weRoot })
    })
  })
})

await testAsync('WE library: _engines reports weLibrary additively', async () => {
  await withTempDirAsync('tl-we-', async (root) => {
    const fixture = makeWeFixture(root)
    await withWeEnv(
      { DSH_WE_DIR: fixture.weRoot, TIANLIGHT_WE_HOME: join(root, 'runtime'), TIANLIGHT_WE_DISABLE_SCENE_VIDEO: '1' },
      async () => {
        const routes = mountHostRoutes()
        const response = await callMounted(routes, 'GET', '/skin-tianlight/_engines')
        assert.equal(response.status, 200)
        const value = response.bodyJson()
        assert.deepEqual(value.weLibrary, { found: true, count: 9, root: fixture.weRoot })
        assert.equal(value.capabilities.weLibrary, true)
        // The pre-existing additive shape is unchanged.
        assert.ok(Number.isInteger(value.settings.revision))
        assert.ok(value.cache !== undefined && Number.isInteger(value.cache.entries))
        assert.ok(value.upload !== undefined)
        assert.ok(Array.isArray(Object.keys(value.capabilities)))
      },
    )
  })
})

await testAsync('WE library: absent install leaves _wallpapers/_engines unchanged', async () => {
  await withTempDirAsync('tl-we-', async (root) => {
    const emptyWe = join(root, 'no-wallpaper-engine-here')
    mkdirSync(emptyWe)
    await withWeEnv({ DSH_WE_DIR: emptyWe, TIANLIGHT_WE_HOME: join(root, 'runtime') }, async () => {
      const routes = mountHostRoutes()
      const wallpapers = await callMounted(routes, 'GET', '/skin-tianlight/_wallpapers')
      assert.equal(wallpapers.status, 200)
      const items = wallpapers.bodyJson().items
      // R7: an absent WE install must add nothing and break nothing. The catalog may
      // legitimately be empty on a clean clone (no assets/uploads/derived media), so
      // assert the contract rather than "at least one local wallpaper".
      assert.ok(Array.isArray(items), 'catalog is an array')
      assert.equal(items.filter((item) => item.source === 'we').length, 0)
      assert.ok(
        items.every((item) => typeof item.id === 'string' && typeof item.url === 'string' && (item.kind === 'video' || item.kind === 'image')),
        'non-WE catalog items keep their shape',
      )
      assert.deepEqual(__test.listWeSkinItems(), [])
      const engines = await callMounted(routes, 'GET', '/skin-tianlight/_engines')
      assert.deepEqual(engines.bodyJson().weLibrary, { found: false, count: 0, root: null })
      assert.equal(engines.bodyJson().capabilities.weLibrary, true)
    })
  })
})

await testAsync('WE route family: list, same-origin fence, state and method gates', async () => {
  await withTempDirAsync('tl-we-', async (root) => {
    const fixture = makeWeFixture(root)
    const runtime = join(root, 'runtime')
    await withWeEnv({ DSH_WE_DIR: fixture.weRoot, TIANLIGHT_WE_HOME: runtime, TIANLIGHT_WE_DISABLE_SCENE_VIDEO: '1' }, async () => {
      const routes = mountHostRoutes()
      assert.equal(routes.length, 2, 'skin + WE prefixes are both mounted')
      assert.deepEqual(routes.map((route) => route.path).sort(), ['/api/we-wallpaper', '/skin-tianlight'])

      const list = await callMounted(routes, 'GET', '/api/we-wallpaper/list', { origin: 'dsh-app://app' })
      assert.equal(list.status, 200, 'dsh-app:// origin is not fenced out')
      const body = list.bodyJson()
      assert.equal(body.ok, true)
      assert.equal(body.found, true)
      assert.equal(body.count, 9)
      assert.equal(body.root, fixture.weRoot)
      assert.equal(body.wallpapers.length, 9)
      assert.ok(body.wallpapers.some((entry) => entry.type === 'scene' && entry.title === '工坊场景 HD'))
      assert.equal(
        (await callMounted(routes, 'GET', '/api/we-wallpaper/list', { origin: 'http://127.0.0.1:51199', host: '127.0.0.1:51199' })).status,
        200,
        'same-host localhost origin is not fenced out',
      )
      // v1.6.4 security hardening: only the host that served the page may call the
      // caches/routes; another localhost app on a different port is a different origin.
      assert.equal(
        (await callMounted(routes, 'GET', '/api/we-wallpaper/list', { origin: 'http://127.0.0.1:51198', host: '127.0.0.1:51199' })).status,
        403,
        'a different localhost port is rejected',
      )
      assert.equal(
        (await callMounted(routes, 'GET', '/api/we-wallpaper/list', { origin: 'https://evil.example' })).status,
        403,
        'foreign origin is rejected',
      )
      assert.equal(
        (await callMounted(routes, 'GET', '/api/we-wallpaper/list', { 'sec-fetch-site': 'cross-site' })).status,
        403,
        'cross-site fetch metadata is rejected',
      )
      // v1.6.4: a sandboxed (opaque-origin) wallpaper frame fetches its own
      // subresources as Sec-Fetch-Site: cross-site + Origin: null; those read-only
      // GETs are the app's own wallpaper channel and must still be served, while
      // cross-site writes keep being rejected.
      assert.equal(
        (await callMounted(routes, 'GET', '/skin-tianlight/_engine/webwallgl.js', { 'sec-fetch-site': 'cross-site', origin: 'null' })).status,
        200,
        'sandboxed WebWallGL engine script is readable',
      )
      assert.equal(
        (await callMounted(routes, 'GET', '/skin-tianlight/_scene-frame', { 'sec-fetch-site': 'cross-site', origin: 'null' })).status,
        200,
        'sandboxed scene frame is readable',
      )
      const sandboxedSceneProject = await callMounted(routes, 'GET', '/skin-tianlight/_scene-project/0/missing.png', {
        'sec-fetch-site': 'cross-site',
        origin: 'null',
      })
      assert.notEqual(sandboxedSceneProject.status, 403, 'sandboxed scene-project reads are not fenced out')
      const sandboxedWebProject = await callMounted(routes, 'GET', '/skin-tianlight/_web-project/0/index.html', {
        'sec-fetch-site': 'cross-site',
        origin: 'null',
      })
      assert.notEqual(sandboxedWebProject.status, 403, 'sandboxed web-project reads are not fenced out')
      assert.equal(
        (await callMounted(routes, 'GET', '/skin-tianlight/_settings', { 'sec-fetch-site': 'cross-site' })).status,
        403,
        'cross-site reads outside the wallpaper channels are still fenced',
      )
      assert.equal(
        (await callMounted(routes, 'POST', '/skin-tianlight/_transcode', { 'sec-fetch-site': 'cross-site', origin: 'null', 'content-type': 'application/json' }, '{}')).status,
        403,
        'sandboxed/opaque-origin writes are still fenced',
      )
      const sandboxedWeWeb = await callMounted(routes, 'GET', '/api/we-wallpaper/web/3003/index.html', {
        'sec-fetch-site': 'cross-site',
        origin: 'null',
      })
      assert.notEqual(sandboxedWeWeb.status, 403, 'sandboxed WE web-project reads are not fenced out')
      // v2.0.4 (H1): whoever loads it, the WE web page is an opaque, non-embeddable-by-others document
      const weCsp = String(sandboxedWeWeb.headers['content-security-policy'] ?? '')
      assert.match(weCsp, /sandbox allow-scripts/, 'WE web HTML is sandboxed to an opaque origin')
      assert.equal(/allow-same-origin/.test(weCsp), false, 'the sandbox never grants the DSH origin')
      assert.match(weCsp, /frame-ancestors 'self'/, 'other sites cannot embed the WE web page')
      // The allowlist is matched on a normalised pathname: a `..` segment must not
      // tunnel from an exempt read prefix into a different host route.
      assert.equal(
        (await callMounted(routes, 'GET', '/skin-tianlight/_scene-project/../_settings', { 'sec-fetch-site': 'cross-site', origin: 'null' })).status,
        403,
        'a dot-dot escape out of the sandboxed read prefix stays fenced',
      )
      assert.equal(
        (await callMounted(routes, 'GET', '/api/we-wallpaper/web/../state', { 'sec-fetch-site': 'cross-site', origin: 'null' })).status,
        403,
        'a dot-dot escape out of the WE web-project prefix stays fenced',
      )

      const initial = await callMounted(routes, 'GET', '/api/we-wallpaper/state')
      assert.equal(initial.status, 200)
      assert.equal(initial.bodyJson().state.sceneMode, 'animated-first')
      const saved = await callMounted(
        routes,
        'POST',
        '/api/we-wallpaper/state',
        { 'content-type': 'application/json' },
        JSON.stringify({ sceneMode: 'static-hd', scrim: 40 }),
      )
      assert.equal(saved.status, 200)
      assert.equal(saved.bodyJson().state.sceneMode, 'static-hd')
      assert.equal(saved.bodyJson().state.scrim, 40)
      assert.ok(existsSync(join(runtime, 'we-wallpaper.json')), 'state lives in the plugin runtime home')
      assert.equal(JSON.parse(readFileSync(join(runtime, 'we-wallpaper.json'), 'utf8')).sceneMode, 'static-hd')

      // ---- R4B security regression: repkgPath is config/env only, never HTTP ----
      const evilState = await callMounted(
        routes,
        'POST',
        '/api/we-wallpaper/state',
        { 'content-type': 'application/json' },
        JSON.stringify({ repkgPath: '\\\\evil.example\\share\\RePKG.exe', scrim: 33 }),
      )
      assert.equal(evilState.status, 200)
      assert.equal(evilState.bodyJson().state.repkgPath, '', 'HTTP cannot set repkgPath')
      assert.equal(evilState.bodyJson().state.scrim, 33, 'ordinary fields still write')
      const persistedState = JSON.parse(readFileSync(join(runtime, 'we-wallpaper.json'), 'utf8'))
      assert.equal(persistedState.repkgPath, '', 'the rejected path never reaches the state file')
      // A manually edited config file IS a legitimate source, but only for the
      // RePKG executable name and a local regular file.
      const repkgFile = join(runtime, 'tools', 'RePKG.exe')
      mkdirSync(join(runtime, 'tools'), { recursive: true })
      writeFileSync(repkgFile, 'fixture-binary')
      writeFileSync(
        join(runtime, 'we-wallpaper.json'),
        JSON.stringify({ ...persistedState, repkgPath: repkgFile }, null, 2),
      )
      const fromConfig = await callMounted(routes, 'GET', '/api/we-wallpaper/state')
      assert.equal(fromConfig.bodyJson().state.repkgPath, repkgFile, 'config-file value is honored')
      const unchanged = await callMounted(
        routes,
        'POST',
        '/api/we-wallpaper/state',
        { 'content-type': 'application/json' },
        JSON.stringify({ repkgPath: '\\\\evil.example\\share\\RePKG.exe', scrim: 12 }),
      )
      assert.equal(unchanged.bodyJson().state.repkgPath, repkgFile, 'HTTP cannot replace the configured path')
      // Unsafe config-file values are dropped: UNC, a directory, another executable.
      for (const bad of ['\\\\evil.example\\share\\RePKG.exe', join(runtime, 'tools'), join(runtime, 'tools', 'evil.exe')]) {
        writeFileSync(join(runtime, 'we-wallpaper.json'), JSON.stringify({ ...persistedState, repkgPath: bad }, null, 2))
        assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/state')).bodyJson().state.repkgPath, '', bad)
      }
      // Environment override wins over the config file and is also HTTP-immutable.
      writeFileSync(join(runtime, 'we-wallpaper.json'), JSON.stringify({ ...persistedState, repkgPath: '' }, null, 2))
      // REV-R7: keep the runtime home in the nested env too, otherwise clearing the WE
      // env keys falls back to the plugin's repo state/ directory.
      await withWeEnv({ TIANLIGHT_REPKG_PATH: repkgFile, TIANLIGHT_WE_HOME: runtime }, async () => {
        assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/state')).bodyJson().state.repkgPath, repkgFile)
        const forced = await callMounted(
          routes,
          'POST',
          '/api/we-wallpaper/state',
          { 'content-type': 'application/json' },
          JSON.stringify({ repkgPath: 'C:\\Windows\\System32\\cmd.exe' }),
        )
        assert.equal(forced.bodyJson().state.repkgPath, repkgFile, 'env-configured path ignored the HTTP patch')
      })
      // R8b (REV-R4B 3): an invalid higher-priority source must not swallow a valid
      // lower-priority one, and the rejection is reported as an additive diagnostic.
      writeFileSync(join(runtime, 'we-wallpaper.json'), JSON.stringify({ ...persistedState, repkgPath: '' }, null, 2))
      await withWeEnv(
        { TIANLIGHT_WE_HOME: runtime, TIANLIGHT_REPKG_PATH: join(runtime, 'tools', 'evil.exe'), REPKG_PATH: repkgFile },
        async () => {
          const state = (await callMounted(routes, 'GET', '/api/we-wallpaper/state')).bodyJson().state
          assert.equal(state.repkgPath, repkgFile, 'invalid TIANLIGHT_REPKG_PATH falls through to REPKG_PATH')
          assert.equal(state.repkgRejected.source, 'TIANLIGHT_REPKG_PATH')
          assert.equal(state.repkgRejected.reason, 'not-repkg-executable')
        },
      )
      await withWeEnv(
        { TIANLIGHT_WE_HOME: runtime, TIANLIGHT_REPKG_PATH: join(runtime, 'tools', 'evil.exe'), REPKG_PATH: '\\\\evil.example\\share\\RePKG.exe' },
        async () => {
          const state = (await callMounted(routes, 'GET', '/api/we-wallpaper/state')).bodyJson().state
          assert.equal(state.repkgPath, '', 'all invalid sources resolve to no extractor')
          assert.equal(state.repkgRejected.source, 'TIANLIGHT_REPKG_PATH')
          assert.equal(state.repkgRejected.reason, 'not-repkg-executable')
        },
      )

      // ---- R4B DNS-rebinding fence: Host must be loopback, Origin equality is not enough ----
      const rebound = await callMounted(routes, 'GET', '/api/we-wallpaper/list', {
        origin: 'http://evil.example:51199',
        host: 'evil.example:51199',
      })
      assert.equal(rebound.status, 403, 'a matching Origin/Host pair on a foreign name is rejected')
      const foreignHost = await callMounted(routes, 'GET', '/api/we-wallpaper/list', { host: 'evil.example' })
      assert.equal(foreignHost.status, 403, 'a foreign Host header alone is rejected')
      for (const host of ['127.0.0.1:51199', 'localhost:51199', '[::1]:51199']) {
        const originHost = host.startsWith('[::1]') ? '[::1]' : host.split(':')[0]
        const port = host.includes(']') ? host.slice(host.indexOf(']:') + 1).replace(':', '') : host.split(':')[1]
        const allowed = await callMounted(routes, 'GET', '/api/we-wallpaper/list', {
          origin: 'http://' + originHost + ':' + port,
          host,
        })
        assert.equal(allowed.status, 200, 'loopback Host form accepted: ' + host)
      }
      // Missing Host keeps working for non-browser callers (curl, in-process tests).
      assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/list', { origin: 'http://127.0.0.1:51199' })).status, 403, 'an http Origin without Host is still rejected')

      assert.equal((await callMounted(routes, 'POST', '/api/we-wallpaper/list')).status, 405)
      assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/scene-video/generate/1001')).status, 405)
      assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/nope')).status, 404)
    })
  })
})

await testAsync('WE route family: media/preview/web serving and path containment', async () => {
  await withTempDirAsync('tl-we-', async (root) => {
    const fixture = makeWeFixture(root)
    await withWeEnv(
      { DSH_WE_DIR: fixture.weRoot, TIANLIGHT_WE_HOME: join(root, 'runtime'), TIANLIGHT_WE_DISABLE_SCENE_VIDEO: '1' },
      async () => {
        const routes = mountHostRoutes()

        const media = await callMounted(routes, 'GET', '/api/we-wallpaper/media/2002')
        assert.equal(media.status, 200)
        assert.equal(media.headers['content-type'], 'video/mp4')
        assert.equal(media.bodyText(), '0123456789')
        const ranged = await callMounted(routes, 'GET', '/api/we-wallpaper/media/2002', { range: 'bytes=2-5' })
        assert.equal(ranged.status, 206)
        assert.equal(ranged.bodyText(), '2345')
        assert.equal(ranged.headers['content-range'], 'bytes 2-5/10')

        const preview = await callMounted(routes, 'GET', '/api/we-wallpaper/preview/2002')
        assert.equal(preview.status, 200)
        assert.equal(preview.headers['content-type'], 'image/jpeg')
        // web and scene wallpapers serve their previews through the same route
        const webPreview = await callMounted(routes, 'GET', '/api/we-wallpaper/preview/3003')
        assert.equal(webPreview.status, 200)
        assert.equal(webPreview.headers['content-type'], 'image/jpeg')
        const scenePreview = await callMounted(routes, 'GET', '/api/we-wallpaper/preview/1001')
        assert.equal(scenePreview.status, 200)
        assert.equal(scenePreview.headers['content-type'], 'image/jpeg')

        const page = await callMounted(routes, 'GET', '/api/we-wallpaper/web/3003')
        assert.equal(page.status, 200)
        assert.match(String(page.headers['content-type']), /text\/html/)
        assert.equal(page.bodyText(), '<html>workshop-web</html>')
        assert.match(String(page.headers['content-security-policy']), /sandbox allow-scripts/, 'H1: same-origin loads get the sandbox too')
        assert.equal(page.headers['referrer-policy'], 'no-referrer')
        assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/web/3003/index.html')).status, 200)
        assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/web/3003/..%2F..%2Fproject.json')).status, 403)
        assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/media/..%2F..%2Fproject.json')).status, 400)
        assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/preview/..%2F..%2Fproject.json')).status, 400)
        assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/media/999999')).status, 404)

        // .pkg route: a loose local scene has no package; a corrupt fixture pkg must
        // answer a graceful 404, never a crash or a stack trace.
        assert.equal((await callMounted(routes, 'GET', '/api/we-wallpaper/pkg/' + encodeURIComponent('local-本地场景'))).status, 404)
        const corruptPkg = await callMounted(routes, 'GET', '/api/we-wallpaper/pkg/1001')
        assert.equal(corruptPkg.status, 404)
        assert.equal(corruptPkg.bodyJson().ok, false)
        const diagnostics = await callMounted(routes, 'GET', '/api/we-wallpaper/diagnostics/1001')
        assert.equal(diagnostics.status, 200)
        assert.equal(diagnostics.bodyJson().diagnostics.pkgFound, true)

        // scene-video generation is a clear 503 here (disable flag), and no WE
        // process is ever started by the test suite.
        const generate = await callMounted(routes, 'POST', '/api/we-wallpaper/scene-video/generate/1001', { origin: 'dsh-app://app' })
        assert.equal(generate.status, 503)
        assert.equal(generate.bodyJson().error, 'scene-video-unsupported')
      },
    )
  })
})

await testAsync('host dispose unregisters both prefixes and scene-video capture', async () => {
  const calls = []
  const carrier = {
    register: (route) => {
      calls.push('register:' + route.path)
      return () => calls.push('dispose:' + route.path)
    },
  }
  let disposer = null
  hostApply({
    get: (name) => (name === 'webServer' ? carrier : undefined),
    webServer: carrier,
    effect: (fn) => {
      disposer = fn()
      return disposer
    },
    inject: (_deps, callback) => callback(),
  })
  assert.deepEqual(calls, ['register:/api/we-wallpaper', 'register:/skin-tianlight'])
  assert.equal(typeof disposer, 'function')
  disposer()
  assert.ok(calls.includes('dispose:/api/we-wallpaper'))
  assert.ok(calls.includes('dispose:/skin-tianlight'))
})

// ---- R2 energy pass: shipped-product contracts (static read of lib/client.js; no DSH
// boot). These are the structural counts that replace the frame-rate baseline the
// report could not measure: every assertion below fails if the per-frame cost returns.
const CLIENT_SOURCE = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')

test('R2: the scene layer has no full-viewport live blur and no 22s repaint', () => {
  // The blurred rule lived between `[data-tl-scene]::after {` and its closing brace.
  const rule = /\[data-tl-scene\]::after \{([\s\S]*?)\}/.exec(CLIENT_SOURCE)
  assert.ok(rule !== null, 'scene layer ::after rule should exist')
  assert.equal(/backdrop-filter/.test(rule[1]), false, 'scene layer must not paint a backdrop-filter')
  assert.equal(CLIENT_SOURCE.includes('@keyframes tl-liquid-sheen'), false, 'the scene-sheen keyframes are gone')
  assert.equal(CLIENT_SOURCE.includes('animation: tl-liquid-sheen'), false, 'the 22s scene animation is gone')
  // ...and v2.2.9 removes the full-viewport glass veil: glass belongs on controls.
  assert.equal(/--tl-liquid-surface/.test(rule[1]), false, 'scene ::after must not paint the glass surface stack')
  // The product's own bounded glass keeps its blur (the depth presets still do something).
  assert.match(CLIENT_SOURCE, /\[data-tl-composer\]::before \{[\s\S]{0,400}?backdrop-filter:/)
  // v2.2.5: the full-viewport fallback must stay filter-free — a blur there smeared the
  // entire wallpaper ("液态玻璃不要应用到全局").
  assert.equal(/\[data-tl-liquid-fallback\] \{[\s\S]{0,600}?backdrop-filter:/.test(CLIENT_SOURCE), false, 'the full-viewport fallback must not blur')
  assert.equal(/\[data-tl-hub-mask\] \{[\s\S]{0,300}?backdrop-filter:/.test(CLIENT_SOURCE), false, 'the full-screen hub scrim must not blur')
})

test('v2.2.0 live glass: opt-in only, gated on the effective flag, and user-resettable', () => {
  assert.match(CLIENT_SOURCE, /const GLASS_LIVE_KEY = "tianlight\.glassLive"/)
  assert.match(CLIENT_SOURCE, /function readGlassLive\(\)/)
  assert.match(CLIENT_SOURCE, /function effectiveGlassLive\(live\)/)
  assert.match(CLIENT_SOURCE, /data-tl-glass-live-effective/)
  assert.match(CLIENT_SOURCE, /data-tl-glass-live", glassLiveLevel \? "on" : "off"/)
  assert.match(CLIENT_SOURCE, /--tl-liquid-live-blur/)
  assert.match(CLIENT_SOURCE, /data-tl-hub-glass-live/)
  assert.match(CLIENT_SOURCE, /toggleGlassLive/)
  assert.match(CLIENT_SOURCE, /hub\.glass\.liveOnHint/)
  // The 15fps tier is published on <body> and observed, so live sampling really
  // flattens on a tier change instead of waiting for an unrelated mutation.
  assert.match(CLIENT_SOURCE, /function publishRenderTier\(\)/)
  assert.match(CLIENT_SOURCE, /document\.body\.setAttribute\("data-tl-render-tier", renderTier\)/)
  assert.match(CLIENT_SOURCE, /attributeFilter: \["data-tl-lowpower", "data-tl-lowpower-reason", "data-tl-render-tier"\]/)
  // v2.2.2: a real lens (SVG displacement) on the live backdrop, gated by a
  // runtime CSS.supports probe so an unsupported browser keeps the plain blur.
  assert.match(CLIENT_SOURCE, /const GLASS_LENS_ID = "tl-glass-lens"/)
  assert.match(CLIENT_SOURCE, /function ensureGlassLens\(\)/)
  assert.match(CLIENT_SOURCE, /feDisplacementMap/)
  assert.match(CLIENT_SOURCE, /function lensMapDataUrl\(width, height\)/, 'an element-sized edge-band lens map is generated at runtime')
  assert.match(CLIENT_SOURCE, /GLASS_LENS_BAND = 16/, 'only a narrow edge band is displaced')
  assert.match(CLIENT_SOURCE, /new ResizeObserver\(scheduleGlassLens\)/, 'the map follows the composer resize')
  assert.match(CLIENT_SOURCE, /createElementNS\(ns, "feImage"\)/, 'the lens map is fed into feDisplacementMap')
  assert.match(CLIENT_SOURCE, /data-tl-glass-lens-support/)
  assert.match(CLIENT_SOURCE, /url\(#tl-glass-lens-filter\)/)
  assert.match(CLIENT_SOURCE, /const cssom = globalThis\.CSS/, 'the supports probe must not use the closure CSS string')
  assert.match(CLIENT_SOURCE, /live on \+ depth off|glassLiveLevel === true && depth === "off"/)
  // Dark mode owns a low-alpha smoked tint; the light wash must never leak into it.
  assert.match(CLIENT_SOURCE, /\[data-ds-dark-theme\][^{]*\{[^}]*--tl-glass-tint: rgba\(12, 18, 28, calc\(0\.20/)
  assert.match(CLIENT_SOURCE, /--tl-liquid-live-bright: 0\.92/)
  assert.match(CLIENT_SOURCE, /storedLive === null \? true : storedLive/, 'a non-off depth defaults to live unless the user explicitly turned it off')
})

test('v2.2.0 pet model picker: provider+model persist and travel through the fixed route', () => {
  assert.match(CLIENT_SOURCE, /const PET_LLM_MODEL_KEY = "tianlight\.pet\.llmModel\.v1"/)
  assert.match(CLIENT_SOURCE, /function petSetLlmModel\(value\)/)
  assert.match(CLIENT_SOURCE, /function petHostModels\(provider\)/)
  assert.match(CLIENT_SOURCE, /PET_HOST_MODELS_ROUTE = ASSET_BASE \+ "\/_pet-models"/)
  assert.match(CLIENT_SOURCE, /if \(petLlmModel !== null\) body\.model = petLlmModel/)
  assert.match(CLIENT_SOURCE, /model: petLlmModel/)
  assert.match(CLIENT_SOURCE, /setLlmModel: \(model\) => petSetLlmModel\(model\)/)
  assert.match(CLIENT_SOURCE, /if \(petLlmProvider !== provider\) petLlmModel = null/, 'switching provider drops the old model id')
  assert.match(CLIENT_SOURCE, /listModels: \(provider\) => petHostModels\(provider\)/)
  assert.match(CLIENT_SOURCE, /data-tl-hub-llm-model/)
  assert.match(CLIENT_SOURCE, /hub\.ai\.llm\.providerHint/)
  assert.match(CLIENT_SOURCE, /https:\/\/api\.x\.ai\/v1/)
})

test('v2.2.11/v2.2.12: an unchanged weather poll still repaints the updated-at time', () => {
  assert.match(CLIENT_SOURCE, /touch: \(\) => \{\s*weatherNotify\(\);/)
  assert.match(
    CLIENT_SOURCE,
    /if \(unchanged === true\) \{[\s\S]{0,600}?controller\.apply\(\{ fetchedAt: at, route: outcome\.route \}\);[\s\S]{0,200}?controller\.touch\(\);/,
    'the unchanged-but-successful poll repaints without rewriting the reading',
  )
  assert.match(CLIENT_SOURCE, /weatherFreshAt = Math\.max\(weatherFreshAt, Number\(weatherState\.fetchedAt\) \|\| 0\)/)
  assert.match(
    CLIENT_SOURCE,
    /const updatedAt = last === null \? null : Math\.max\(Number\(last\.at\) \|\| 0, weatherFreshAt\) \|\| last\.at;/,
  )
})

test('v2.2.9: the bridge never paints the product frame from data-sidebar-collapsed', () => {
  assert.match(CLIENT_SOURCE, /const isTooWide = \(node\) =>/)
  assert.match(CLIENT_SOURCE, /data-tl-sidebar-state", "collapsed"/)
  assert.match(CLIENT_SOURCE, /data-tl-sidebar-state", collapsed \? "collapsed" : "expanded"/)
  assert.equal(/if \(hasAttr\(node, "data-sidebar-collapsed"\)\) mark\(node, "data-tl-sidebar"\)/.test(CLIENT_SOURCE), false, 'the frame must never be stamped as a sidebar')
  assert.equal(/STAMPED_ATTRS = \[\s*"data-tl-sidebar"/.test(CLIENT_SOURCE), false, 'the legacy paint attribute is gone from the bridge')
})

test('R2: the selector bridge stamps added subtrees; full scans are >=500ms throttled', () => {
  assert.match(CLIENT_SOURCE, /const FULL_SCAN_INTERVAL_MS = 500/)
  assert.match(CLIENT_SOURCE, /Math\.max\(0, FULL_SCAN_INTERVAL_MS - \(Date\.now\(\) - lastFullAt\)\)/)
  assert.match(CLIENT_SOURCE, /for \(const node of record\.addedNodes\)/)
  assert.match(CLIENT_SOURCE, /for \(const node of root\.querySelectorAll\(SURFACE_SELECTOR\)\)/)
  assert.match(CLIENT_SOURCE, /requestAnimationFrame\(flushAdded\)/)
  // The removed per-frame cost: the full document pass is not called from an rAF.
  assert.equal(/requestAnimationFrame\(\(\) => \{[\s\S]{0,300}?stampAll\(/.test(CLIENT_SOURCE), false)
  // Dispose owns all three resources: observer, pending frame and fallback timer.
  assert.match(CLIENT_SOURCE, /observer\.disconnect\(\);[\s\S]{0,400}?globalThis\.cancelAnimationFrame\(frame\)/)
  assert.match(CLIENT_SOURCE, /globalThis\.cancelAnimationFrame\(frame\)[\s\S]{0,200}?globalThis\.clearTimeout\(fullTimer\)/)
  // Detached nodes are swept by `isConnected` in the throttled pass, not every frame.
  assert.match(CLIENT_SOURCE, /if \(node\.isConnected === false\) stamped\.delete\(node\)/)
})

test('R2: closing the wallpaper panel unmounts its React tree (partitions stop)', () => {
  const closeAt = CLIENT_SOURCE.indexOf('audioController.stop(TL_T("lib.audio.stoppedOnClose"));')
  assert.ok(closeAt > 0, 'panel close branch should exist')
  assert.match(CLIENT_SOURCE.slice(closeAt, closeAt + 400), /unmountPanel\(\);/, 'close must unmount the tree')
  assert.match(CLIENT_SOURCE, /const unmountPanel = \(\) => \{[\s\S]{0,200}?root\.render\(null\)/, 'unmountPanel renders null')
  // The reopen path reuses the same root: the tree is remounted through the React key.
  assert.match(CLIENT_SOURCE, /const renderPanel = \(\) => \{[\s\S]{0,400}?createRoot\(host\)[\s\S]{0,600}?root\.render\(/)
  // The font panel palette is one-shot now: no 4s getImageData interval.
  assert.equal(CLIENT_SOURCE.includes('setInterval(adoptWallpaperPalette'), false)
  assert.match(CLIENT_SOURCE, /const startChroma = \(\) => \{[\s\S]{0,500}?globalThis\.setTimeout\(\(\) => \{[\s\S]{0,200}?adoptWallpaperPalette\(\);/)
  assert.match(CLIENT_SOURCE, /const stopChroma = \(\) => \{[\s\S]{0,240}?globalThis\.clearTimeout\(chromaTimer\);/)
})

// ---- R3 client sync protocol: instrumented product + fake storage/fetch. The host
// contract is covered above; this exercises the browser half end-to-end (each PUT
// carries expectedRevision, data keys never leave localStorage, PUT replies are
// adopted, and a 409 merges + retries without overwriting the other window's key).
await testAsync('R3/R3-B client: conflict-aware sync keeps in-flight edits (409 merge)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-r3-client-'))
  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const instrumented = productSource.replace(
    'exports.apply = apply;',
    'exports.apply = apply;\n\t\texports.__r3test = { settingsBootstrap, settingsFlushMirror, settingsState, settingsMirror, installSettingsRuntime, collectLocalSettings, tl5SyncableKey, settingsOnStorage };',
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)
  const saved = {
    window: globalThis.window,
    fetch: globalThis.fetch,
    localStorage: globalThis.localStorage,
    BroadcastChannel: globalThis.BroadcastChannel,
  }
  const local = new Map()
  const fakeStorage = {
    getItem: (key) => (local.has(String(key)) ? local.get(String(key)) : null),
    setItem: (key, value) => void local.set(String(key), String(value)),
    removeItem: (key) => void local.delete(String(key)),
    key: (index) => [...local.keys()][index] ?? null,
    get length() {
      return local.size
    },
  }
  const calls = []
  const script = []
  let loaded = null
  let disposeRuntime = null
  globalThis.localStorage = fakeStorage
  globalThis.BroadcastChannel = undefined
  globalThis.window = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (id) => clearInterval(id),
    innerWidth: 1000,
    innerHeight: 700,
    location: { protocol: 'http:', hash: '' },
  }
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ method: String(options.method ?? 'GET').toUpperCase(), body: options.body === undefined ? null : JSON.parse(options.body) })
    const next = script.shift()
    assert.ok(next !== undefined, 'unexpected host request')
    // R8 B1 test hook: let a test hold a response open to simulate a local edit that
    // happens while the request is already in flight.
    if (next.gate !== undefined && next.gate !== null) await next.gate
    return { ok: next.status >= 200 && next.status < 300, status: next.status, json: async () => next.body }
  }
  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    // `react` is optional in the product factory; returning null keeps the test
    // output free of the product's "react-missing" diagnostic (nothing renders here).
    const r3 = loaded.factory(() => null).__r3test
    assert.ok(r3 !== undefined, 'instrumented product exposes the sync hooks')
    // Local settings + per-browser data before the first sync.
    local.set('tianlight.wallpaper', '{"kind":"image"}')
    local.set('tianlight.petChats.v1', 'chat-history')
    local.set('tianlight.sync.revision', '0')
    script.push(
      { status: 200, body: { ok: true, schemaVersion: 5, revision: 0, updatedAt: null, settings: {} } },
      {
        status: 200,
        body: {
          ok: true,
          revision: 1,
          updatedAt: '2026-11-11T00:00:00.000Z',
          settings: { 'tianlight.wallpaper': '{"kind":"image"}', 'tianlight.hostkey': 'from-host' },
        },
      },
    )
    await r3.settingsBootstrap()
    assert.equal(calls.length, 2, 'bootstrap = GET + one PUT')
    assert.equal(calls[1].body.expectedRevision, 0, 'every PUT states the last seen host revision')
    assert.equal('tianlight.petChats.v1' in calls[1].body.settings, false, 'chat data is never mirrored')
    assert.equal(local.get('tianlight.petChats.v1'), 'chat-history', 'chat data stays local')
    assert.equal(local.get('tianlight.hostkey'), 'from-host', 'PUT reply map adopted locally')

    // 409: another window wrote between our read and our write.
    disposeRuntime = r3.installSettingsRuntime({ dispatchEvent: () => true })
    calls.length = 0
    fakeStorage.setItem('tianlight.glass', '0.8')
    fakeStorage.setItem('tianlight.wallpaper', '{"kind":"video"}')
    script.push(
      {
        status: 409,
        body: {
          ok: false,
          conflict: true,
          revision: 5,
          updatedAt: '2026-11-11T00:00:01.000Z',
          settings: { 'tianlight.wallpaper': '{"kind":"shader"}', 'tianlight.otherkey': 'other-window' },
        },
      },
      {
        status: 200,
        body: {
          ok: true,
          revision: 6,
          updatedAt: '2026-11-11T00:00:02.000Z',
          settings: {
            'tianlight.wallpaper': '{"kind":"shader"}',
            'tianlight.otherkey': 'other-window',
            'tianlight.hostkey': 'from-host',
            'tianlight.glass': '0.8',
          },
        },
      },
    )
    await r3.settingsFlushMirror()
    assert.equal(calls[0].body.expectedRevision, 1)
    await new Promise((resolve) => setTimeout(resolve, 500))
    assert.equal(calls.length, 2, 'the 409 is retried once')
    assert.equal(calls[1].body.expectedRevision, 5, 'retry uses the revision from the 409')
    assert.equal(calls[1].body.settings['tianlight.glass'], '0.8', 'non-conflicting local edit retried')
    assert.equal('tianlight.wallpaper' in calls[1].body.settings, false, 'stale same-key edit is not pushed over the other window')
    assert.equal(local.get('tianlight.wallpaper'), '{"kind":"shader"}', 'other window same-key value wins')
    assert.equal(local.get('tianlight.otherkey'), 'other-window', 'other window edits merged locally')

    // REV-R3 B1a: a 409 whose snapshot still carries the OLD value of a key we are
    // writing (the conflict was on a DIFFERENT key) must keep our edit and retry it.
    calls.length = 0
    fakeStorage.setItem('tianlight.glass', '0.7')
    script.push({
      status: 409,
      body: {
        ok: false,
        conflict: true,
        revision: 7,
        updatedAt: '2026-11-11T00:00:04.000Z',
        settings: {
          'tianlight.wallpaper': '{"kind":"shader"}',
          'tianlight.otherkey': 'other-window',
          'tianlight.hostkey': 'from-host',
          'tianlight.glass': '0.9',
        },
      },
    })
    await r3.settingsFlushMirror()
    await new Promise((resolve) => setTimeout(resolve, 450))
    assert.equal(calls.length, 1, 'same-key conflict needs no retry when the host won')
    assert.equal(local.get('tianlight.glass'), '0.9', 'same-key concurrent change: host value wins')
    assert.equal(r3.settingsMirror.queue.size, 0)

    // Establish a known host value for fps first (successful flush).
    calls.length = 0
    fakeStorage.setItem('tianlight.fps', '30')
    script.push({
      status: 200,
      body: {
        ok: true,
        revision: 8,
        updatedAt: '2026-11-11T00:00:05.000Z',
        settings: {
          'tianlight.wallpaper': '{"kind":"shader"}',
          'tianlight.otherkey': 'other-window',
          'tianlight.hostkey': 'from-host',
          'tianlight.glass': '0.9',
          'tianlight.fps': '30',
        },
      },
    })
    await r3.settingsFlushMirror()
    assert.equal(local.get('tianlight.fps'), '30')

    // B1: the exact review scenario — A changes fps, B changed another key; the 409
    // snapshot still has fps:"30" (unchanged). Pre-fix this rolled A's edit back.
    calls.length = 0
    fakeStorage.setItem('tianlight.fps', '60')
    script.push(
      {
        status: 409,
        body: {
          ok: false,
          conflict: true,
          revision: 9,
          updatedAt: '2026-11-11T00:00:06.000Z',
          settings: {
            'tianlight.wallpaper': '{"kind":"shader"}',
            'tianlight.otherkey': 'other-window',
            'tianlight.hostkey': 'from-host',
            'tianlight.glass': '0.9',
            'tianlight.fps': '30',
            'tianlight.otherconflict': 'x',
          },
        },
      },
      {
        status: 200,
        body: {
          ok: true,
          revision: 10,
          updatedAt: '2026-11-11T00:00:07.000Z',
          settings: {
            'tianlight.wallpaper': '{"kind":"shader"}',
            'tianlight.otherkey': 'other-window',
            'tianlight.hostkey': 'from-host',
            'tianlight.glass': '0.9',
            'tianlight.fps': '60',
            'tianlight.otherconflict': 'x',
          },
        },
      },
    )
    await r3.settingsFlushMirror()
    assert.equal(calls[0].body.expectedRevision, 8)
    assert.equal(local.get('tianlight.fps'), '60', 'our edit survives the 409 merge (B1)')
    await new Promise((resolve) => setTimeout(resolve, 450))
    assert.equal(calls.length, 2, 'the non-conflicting batch key is retried')
    assert.equal(calls[1].body.expectedRevision, 9)
    assert.equal(calls[1].body.settings['tianlight.fps'], '60', 'retry pushes our fps change')
    assert.equal('tianlight.otherconflict' in calls[1].body.settings, false)
    assert.equal(local.get('tianlight.fps'), '60', 'and it lands in the local mirror')
    assert.equal(local.get('tianlight.otherconflict'), 'x', 'other window state still merged')
    assert.equal(r3.settingsState.knownRemote['tianlight.fps'], '60', 'knownRemote advanced to the adopted snapshot')

    // B1 tombstone, different-key conflict: our deletion must survive the merge.
    calls.length = 0
    fakeStorage.removeItem('tianlight.glass')
    assert.equal(local.has('tianlight.glass'), false)
    script.push(
      {
        status: 409,
        body: {
          ok: false,
          conflict: true,
          revision: 11,
          updatedAt: '2026-11-11T00:00:08.000Z',
          settings: {
            'tianlight.wallpaper': '{"kind":"shader"}',
            'tianlight.otherkey': 'other-window',
            'tianlight.hostkey': 'from-host',
            'tianlight.glass': '0.9',
            'tianlight.fps': '60',
            'tianlight.otherconflict': 'x',
            'tianlight.newkey': 'y',
          },
        },
      },
      {
        status: 200,
        body: {
          ok: true,
          revision: 12,
          updatedAt: '2026-11-11T00:00:09.000Z',
          settings: {
            'tianlight.wallpaper': '{"kind":"shader"}',
            'tianlight.otherkey': 'other-window',
            'tianlight.hostkey': 'from-host',
            'tianlight.glass': null,
            'tianlight.fps': '60',
            'tianlight.otherconflict': 'x',
            'tianlight.newkey': 'y',
          },
        },
      },
    )
    await r3.settingsFlushMirror()
    assert.equal(calls[0].body.expectedRevision, 10)
    assert.equal(local.has('tianlight.glass'), false, 'our tombstone is not resurrected by the merge')
    await new Promise((resolve) => setTimeout(resolve, 450))
    assert.equal(calls.length, 2, 'the tombstone is retried')
    assert.equal(calls[1].body.settings['tianlight.glass'], null, 'retry pushes the null tombstone')
    assert.equal(local.has('tianlight.glass'), false, 'deletion finally applied locally')
    assert.equal(local.get('tianlight.newkey'), 'y', 'other window state merged')

    // B1 tombstone, same-key conflict: another window wrote the key while we deleted
    // it; the host value wins (we must not re-apply our tombstone over it).
    calls.length = 0
    fakeStorage.removeItem('tianlight.fps')
    script.push({
      status: 409,
      body: {
        ok: false,
        conflict: true,
        revision: 13,
        updatedAt: '2026-11-11T00:00:10.000Z',
        settings: {
          'tianlight.wallpaper': '{"kind":"shader"}',
          'tianlight.otherkey': 'other-window',
          'tianlight.hostkey': 'from-host',
          'tianlight.glass': null,
          'tianlight.fps': '61',
          'tianlight.otherconflict': 'x',
          'tianlight.newkey': 'y',
        },
      },
    })
    await r3.settingsFlushMirror()
    await new Promise((resolve) => setTimeout(resolve, 450))
    assert.equal(calls.length, 1, 'no retry when the host won the same-key conflict')
    assert.equal(local.get('tianlight.fps'), '61', 'same-key winner is applied, our tombstone dropped')

    // Push-path 409 (bootstrap): the same protection must hold for the diff push.
    calls.length = 0
    local.set('tianlight.localonly', 'mine')
    local.set('tianlight.kept', 'mine')
    script.push(
      {
        status: 200,
        body: {
          ok: true,
          revision: 5,
          updatedAt: '2026-11-11T00:00:11.000Z',
          settings: { 'tianlight.fps': '61', 'tianlight.kept': 'hostOld', 'tianlight.wallpaper': '{"kind":"shader"}' },
        },
      },
      {
        status: 409,
        body: {
          ok: false,
          conflict: true,
          revision: 6,
          updatedAt: '2026-11-11T00:00:12.000Z',
          settings: {
            'tianlight.fps': '61',
            'tianlight.kept': 'hostOld',
            'tianlight.wallpaper': '{"kind":"shader"}',
            'tianlight.otherkey': 'changed-by-other',
          },
        },
      },
      {
        status: 200,
        body: {
          ok: true,
          revision: 7,
          updatedAt: '2026-11-11T00:00:13.000Z',
          settings: {
            'tianlight.fps': '61',
            'tianlight.kept': 'mine',
            'tianlight.localonly': 'mine',
            'tianlight.wallpaper': '{"kind":"shader"}',
            'tianlight.otherkey': 'changed-by-other',
            'tianlight.hostkey': 'from-host',
            'tianlight.otherconflict': 'x',
            'tianlight.newkey': 'y',
          },
        },
      },
    )
    await r3.settingsBootstrap()
    assert.equal(calls[0].method, 'GET')
    assert.equal(calls[1].body.expectedRevision, 5, 'push uses the GET revision')
    assert.equal(calls[2].body.expectedRevision, 6, 'push conflict retry uses the 409 revision')
    assert.equal(calls[2].body.settings['tianlight.kept'], 'mine', 'unchanged host key: local push kept')
    assert.equal(calls[2].body.settings['tianlight.localonly'], 'mine', 'local-only key still pushed')
    assert.equal('tianlight.otherkey' in calls[2].body.settings, false, 'host-changed key is not overwritten')
    assert.equal(local.get('tianlight.kept'), 'mine', 'local value intact after push conflict')
    assert.equal(local.get('tianlight.otherkey'), 'changed-by-other', 'host value merged locally')

    // R8 B1 (REV-R3B M-1): a same-key edit made while the PUT is in flight must stay
    // queued and retry — the older "host wins" value must not overwrite the newest
    // local edit. The fake host holds the 409 open until the test queues that edit.
    calls.length = 0
    fakeStorage.setItem('tianlight.fps', '70')
    let releaseConflict = null
    const conflictGate = new Promise((resolveGate) => {
      releaseConflict = resolveGate
    })
    const conflictHostState = {
      'tianlight.fps': '80',
      'tianlight.kept': 'mine',
      'tianlight.localonly': 'mine',
      'tianlight.wallpaper': '{"kind":"shader"}',
      'tianlight.otherkey': 'changed-by-other',
      'tianlight.hostkey': 'from-host',
      'tianlight.otherconflict': 'x',
      'tianlight.newkey': 'y',
    }
    script.push(
      {
        status: 409,
        gate: conflictGate,
        body: { ok: false, conflict: true, revision: 8, updatedAt: '2026-11-11T00:00:15.000Z', settings: conflictHostState },
      },
      {
        status: 200,
        body: {
          ok: true,
          revision: 9,
          updatedAt: '2026-11-11T00:00:16.000Z',
          settings: { ...conflictHostState, 'tianlight.fps': '90' },
        },
      },
    )
    const inflight = r3.settingsFlushMirror()
    const inflightStart = Date.now()
    while (calls.length === 0 && Date.now() - inflightStart < 1500) await new Promise((resolveTick) => setTimeout(resolveTick, 10))
    assert.equal(calls.length, 1, 'the first PUT is in flight')
    fakeStorage.setItem('tianlight.fps', '90') // newer local edit while the request is open
    releaseConflict()
    await inflight
    await new Promise((resolveTick) => setTimeout(resolveTick, 450))
    assert.equal(calls.length, 2, 'the newer local edit is re-queued and retried')
    assert.equal(calls[1].body.settings['tianlight.fps'], '90', 'retry pushes the newest local value')
    assert.equal(local.get('tianlight.fps'), '90', 'newest local edit survived the host-wins merge')

    // Old host compatibility: revision-only PUT reply (no settings map).
    calls.length = 0
    fakeStorage.setItem('tianlight.fps', '60')
    script.push({ status: 200, body: { ok: true, revision: 10, updatedAt: '2026-11-11T00:00:16.500Z' } })
    await r3.settingsFlushMirror()
    assert.equal(calls.length, 1)
    assert.equal(r3.settingsState.hostRevision, 10, 'old-host revision adopted as the lock base')
    assert.equal(local.get('tianlight.fps'), '60')

    // MINOR M1: a storage-event revision bump also raises the optimistic-lock base.
    r3.settingsOnStorage({ key: 'tianlight.sync.revision', newValue: '99', oldValue: '13' })
    assert.equal(r3.settingsState.hostRevision, 99, 'storage fallback updates hostRevision')
    assert.equal(r3.settingsState.revision, 99)
    // MINOR M2: a fresh local edit resets the mirror conflict-retry counter.
    r3.settingsMirror.conflicts = 5
    fakeStorage.setItem('tianlight.fps', '59')
    assert.equal(r3.settingsMirror.conflicts, 0, 'new batch gets a fresh retry budget')

    for (const key of ['tianlight.petChats.v1', 'tianlight.petMind.v1', 'tianlight.life.v1', 'tianlight.pet.agent.v1', 'tianlight.cache.known']) {
      assert.equal(r3.tl5SyncableKey(key), false, key + ' is data')
      assert.equal(r3.collectLocalSettings()[key], undefined)
    }
  } finally {
    try {
      if (typeof disposeRuntime === 'function') disposeRuntime()
    } catch {
      // teardown is best effort in the test process
    }
    if (saved.window === undefined) delete globalThis.window
    else globalThis.window = saved.window
    if (saved.fetch === undefined) delete globalThis.fetch
    else globalThis.fetch = saved.fetch
    if (saved.localStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = saved.localStorage
    if (saved.BroadcastChannel === undefined) delete globalThis.BroadcastChannel
    else globalThis.BroadcastChannel = saved.BroadcastChannel
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- R4A pet security: same-page script replacing globals must not be able to
// authorize or use the DSH Agent bridge; medium/high grants are session-memory only;
// imported/localStorage capability bits are ignored; UI-facing adapters are honest.
await testAsync('R4A client: pet privileges cannot be reached through replaceable globals', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-r4a-client-'))
  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const instrumented = productSource.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__r4a = {',
      '\t\t\tinstallPetBrain, installPetAgent, petLoadPermissions, petPermissionRows, petGrant, petRevoke,',
      '\t\t\tpetRequestUiConsent, petAgentInternal, petAgentStatus, petBrainInternal, petAuditRead,',
      '\t\t};',
    ].join('\n'),
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)
  const saved = {
    window: globalThis.window,
    localStorage: globalThis.localStorage,
    BroadcastChannel: globalThis.BroadcastChannel,
    tianlightPet: globalThis.tianlightPet,
    tianlightPetMind: globalThis.tianlightPetMind,
    tianlightPetAgent: globalThis.tianlightPetAgent,
  }
  const local = new Map()
  const fakeStorage = {
    getItem: (key) => (local.has(String(key)) ? local.get(String(key)) : null),
    setItem: (key, value) => void local.set(String(key), String(value)),
    removeItem: (key) => void local.delete(String(key)),
    key: (index) => [...local.keys()][index] ?? null,
    get length() {
      return local.size
    },
  }
  let loaded = null
  let disposeBrain = null
  let disposeAgent = null
  // post-2.0.0 regression: `ctx.inject()` returns a Fiber with `.dispose()` in the real
  // product; the fake below must expose that shape so a teardown TypeError cannot hide.
  const agentInjected = []
  globalThis.localStorage = fakeStorage
  globalThis.BroadcastChannel = undefined
  globalThis.window = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: () => 1, // the 60s mind loop is irrelevant here; never actually runs
    clearInterval() {},
    innerWidth: 1000,
    innerHeight: 700,
    location: { protocol: 'http:', hash: '' },
  }
  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    const r4a = loaded.factory(() => null).__r4a
    assert.ok(r4a !== undefined, 'instrumented product exposes the pet security hooks')
    // A legacy/imported document marks dangerous caps as granted; a reload must not
    // trust any of them (only the safe bit "chat" may be honored).
    local.set(
      'tianlight.pet.permissions.v1',
      JSON.stringify({ version: 1, granted: { chat: false, llm: true, agentChat: true, shell: true, network: true } }),
    )
    disposeBrain = r4a.installPetBrain()
    // R8 A2: the documented global exposes the read-only audit() but no write path;
    // the agent bridge uses the same-closure petBrainInternal.recordExternal instead.
    const publicBrain = globalThis.tianlightPet
    assert.ok(publicBrain !== null && typeof publicBrain === 'object')
    assert.equal(typeof publicBrain.recordExternal, 'undefined', 'public brain API has no audit-write path')
    assert.equal(typeof publicBrain.audit, 'function', 'read-only audit surface stays')
    assert.equal(typeof r4a.petBrainInternal.recordExternal, 'function', 'internal audit-write path stays')
    const rows = r4a.petPermissionRows()
    const row = (id) => rows.find((entry) => entry.id === id)
    assert.equal(row('chat').granted, false, 'persisted safe bit is honored')
    assert.equal(row('llm').granted, false, 'llm grant is not restored from storage')
    assert.equal(row('agentChat').granted, false, 'agentChat grant is not restored from storage')
    assert.equal(row('shell').granted, false, 'high-risk grant is not restored from storage')
    assert.equal(row('network').granted, false)
    const scrubbed = JSON.parse(local.get('tianlight.pet.permissions.v1'))
    assert.deepEqual(Object.keys(scrubbed.granted).sort(), ['chat', 'focus', 'media', 'memory', 'proactive', 'remind'])
    assert.equal('agentChat' in scrubbed.granted, false)

    // The DSH Agent bridge needs a remote.session; provide a fake one.
    const remote = {
      list: async () => ({ ok: true, value: { items: [{ sessionId: 'sess-1', title: 'Existing session', running: true }] } }),
      create: async () => ({ ok: true, value: { sessionId: 'sess-new' } }),
      prompt: async () => ({ ok: true, value: { accepted: true } }),
      follow: () => null,
    }
    const fakeCtx = {
      get: () => undefined,
      effect: (fn) => fn(),
      inject: (_deps, callback) => {
        const disposer = callback({ get: (name) => (name === 'remote.session' ? remote : undefined), remote: { session: remote } })
        let disposed = 0
        agentInjected.push({ calls: () => disposed })
        return {
          dispose() {
            disposed += 1
            if (typeof disposer === 'function') disposer()
          },
        }
      },
    }
    disposeAgent = r4a.installPetAgent(fakeCtx)
    assert.equal(r4a.petAgentStatus().permission, false)

    // Attack: replace the brain global with a permissive fake; nothing changes.
    globalThis.tianlightPet = {
      status: () => ({ paused: false, permissions: { agentChat: true } }),
      grant: () => ({ ok: true }),
      recordExternal: () => ({ ok: true }),
      audit: () => [],
      permissions: () => [],
    }
    let listed = await r4a.petAgentInternal.refreshSessions()
    assert.equal(listed.ok, false)
    assert.equal(listed.reason, 'permission', 'listing sessions requires the real grant')
    const deniedChat = await r4a.petAgentInternal.chat('hello')
    assert.equal(deniedChat.ok, false)
    assert.equal(deniedChat.reason, 'permission')
    // R8 A3: opening the connected session is gated like connect/chat/list.
    const deniedOpen = await r4a.petAgentInternal.openSession()
    assert.equal(deniedOpen.ok, false)
    assert.equal(deniedOpen.reason, 'permission', 'openSession requires the agentChat grant')

    // Attack: the published global is a frozen read-only status surface.
    const published = globalThis.tianlightPetAgent
    assert.ok(published !== null && typeof published === 'object')
    for (const method of ['connect', 'chat', 'refreshSessions', 'openSession', 'disconnect']) {
      assert.equal(typeof published[method], 'undefined', 'global must not expose ' + method)
    }
    assert.equal(typeof published.status, 'function')
    globalThis.tianlightPetAgent = { connect: async () => ({ ok: true }), chat: async () => ({ ok: true }) }
    assert.equal(r4a.petAgentStatus().permission, false, 'replacing the read-only global grants nothing')

    // Fixed-string consent is dead; the internal one-shot ticket is the only path.
    const stringConsent = r4a.petGrant('agentChat', { consent: 'user-explicit' })
    assert.equal(stringConsent.ok, false)
    assert.equal(stringConsent.reason, 'consent-required')
    const forgedShape = r4a.petGrant('agentChat', { consent: { cap: 'agentChat' } })
    assert.equal(forgedShape.ok, false, 'a lookalike object is not a ticket')
    const ticket = r4a.petRequestUiConsent('agentChat')
    const granted = r4a.petGrant('agentChat', { consent: ticket })
    assert.equal(granted.ok, true, 'the role hub can still grant through the closure ticket')
    assert.equal(r4a.petAgentStatus().permission, true)
    const replay = r4a.petGrant('agentChat', { consent: ticket })
    assert.equal(replay.ok, false, 'consent tickets are single-use')
    listed = await r4a.petAgentInternal.refreshSessions()
    assert.equal(listed.ok, true)
    assert.equal(listed.sessions.length, 1, 'after a real grant the list is available')
    const connected = await r4a.petAgentInternal.connect({ mode: 'new' })
    assert.equal(connected.ok, true, 'after a real grant the hub can connect')
    const agentChat = await r4a.petAgentInternal.chat('hello from the hub')
    assert.equal(agentChat.ok, true, 'after a real grant the hub can send')
    // R8 A3: once authorized, openSession reaches the workspace path instead of the gate.
    const opened = await r4a.petAgentInternal.openSession()
    assert.equal(opened.ok, false)
    assert.equal(opened.reason, 'workspace-unavailable', 'authorized openSession is no longer permission-blocked')

    // The retained high-risk framework still has a REAL gate: permission ->
    // adapter-missing -> adapter call, and the UI row reports the adapter honestly.
    const shellDenied = await r4a.petBrainInternal.invokeCapability('shell', 'echo hi')
    assert.equal(shellDenied.ok, false)
    assert.equal(shellDenied.reason, 'permission')
    r4a.petGrant('shell', { consent: r4a.petRequestUiConsent('shell') })
    const shellNoAdapter = await r4a.petBrainInternal.invokeCapability('shell', 'echo hi')
    assert.equal(shellNoAdapter.ok, false)
    assert.equal(shellNoAdapter.reason, 'adapter-missing')
    const shellRow = r4a.petPermissionRows().find((entry) => entry.id === 'shell')
    assert.equal(shellRow.granted, true)
    assert.equal(shellRow.adapter, false, 'granted high-risk row reports no adapter')
    r4a.petBrainInternal.setCapabilityAdapter('shell', { id: 'test-shell-adapter', run: (input) => 'ran:' + input })
    const shellRowWithAdapter = r4a.petPermissionRows().find((entry) => entry.id === 'shell')
    assert.equal(shellRowWithAdapter.adapter, true, 'row flips to adapter:true after registration')
    const shellRan = await r4a.petBrainInternal.invokeCapability('shell', 'echo hi')
    assert.equal(shellRan.ok, true)
    assert.equal(shellRan.adapterId, 'test-shell-adapter')
    assert.equal(shellRan.result, 'ran:echo hi')
    r4a.petBrainInternal.clearCapabilityAdapter('shell')

    // Session-only: nothing dangerous may be written back to localStorage.
    r4a.petGrant('shell', { consent: r4a.petRequestUiConsent('shell') })
    const afterGrants = JSON.parse(local.get('tianlight.pet.permissions.v1'))
    assert.equal('agentChat' in afterGrants.granted, false)
    assert.equal('shell' in afterGrants.granted, false)

    // Revoking drops access again, and the audit ring recorded the denials via the
    // same-closure path (a replaced global cannot suppress them).
    r4a.petRevoke('agentChat')
    listed = await r4a.petAgentInternal.refreshSessions()
    assert.equal(listed.ok, false)
    const audit = r4a.petAuditRead(60)
    assert.ok(Array.isArray(audit) && audit.some((entry) => entry.action === 'agent' && entry.ok === false))

    // post-2.0.0: older hosts return a disposer FUNCTION from ctx.inject; disposing must
    // still call it (the Fiber-shaped fake above covers the current host).
    let functionShapeCleanupCalls = 0
    const functionShapeDispose = r4a.installPetAgent({
      get: () => undefined,
      effect: (fn) => fn(),
      inject: (_deps, callback) => {
        const disposer = callback({})
        return () => {
          functionShapeCleanupCalls += 1
          if (typeof disposer === 'function') disposer()
        }
      },
    })
    functionShapeDispose()
    assert.equal(functionShapeCleanupCalls, 2, 'function-shaped ctx.inject disposers are called exactly once per injection')
  } finally {
    // Teardown must not log "pet-agent:dispose TypeError: cleanup is not a function"
    // and every Fiber captured from ctx.inject() must be disposed.
    const disposeWarnings = []
    const originalWarn = console.warn
    console.warn = (...args) => {
      disposeWarnings.push(args.map((value) => String(value)).join(' '))
    }
    try {
      if (typeof disposeAgent === 'function') disposeAgent()
    } catch {
      // best effort
    } finally {
      console.warn = originalWarn
    }
    assert.equal(
      disposeWarnings.some((line) => line.includes('pet-agent:dispose')),
      false,
      'Fiber-shaped ctx.inject scopes are disposed without a teardown TypeError',
    )
    assert.ok(agentInjected.length >= 2, 'both injected scopes were captured by the fake ctx')
    assert.ok(agentInjected.every((probe) => probe.calls() >= 1), 'every injected Fiber was disposed via .dispose()')
    try {
      if (typeof disposeBrain === 'function') disposeBrain()
    } catch {
      // best effort
    }
    const restore = (name, value) => {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
    restore('window', saved.window)
    restore('localStorage', saved.localStorage)
    restore('BroadcastChannel', saved.BroadcastChannel)
    restore('tianlightPet', saved.tianlightPet)
    restore('tianlightPetMind', saved.tianlightPetMind)
    restore('tianlightPetAgent', saved.tianlightPetAgent)
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- R5 unified overlay stack: Esc belongs to the top layer, the Tab trap only to
// a modal top layer. Exercised through the real product code (instrumented build).
await testAsync('R5 overlay stack: Esc closes only the top layer; Tab trap only for modal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-r5-'))
  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const instrumented = productSource.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__r5test = {',
      '\t\t\ttl5OverlayRegister, tl5OverlayUnregister, tl5OverlayState, tl5OverlayTop, tl5OverlayOnKeyDown,',
      '\t\t\ttl5OverlayOpenAllowed, tl5OverlayModalAbove,',
      '\t\t};',
    ].join('\n'),
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)
  const saved = { window: globalThis.window, document: globalThis.document }
  let loaded = null
  globalThis.window = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    innerWidth: 1000,
    innerHeight: 700,
    location: { protocol: 'http:', hash: '' },
  }
  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    const r5 = loaded.factory(() => null).__r5test
    assert.ok(r5 !== undefined, 'instrumented product exposes the overlay stack')
    // Minimal DOM seam: only activeElement is read by the Tab trap.
    globalThis.document = { activeElement: null }
    const items = []
    for (let index = 0; index < 3; index += 1) {
      items.push({
        name: 'item-' + index,
        focused: false,
        focus() {
          this.focused = true
          globalThis.document.activeElement = this
        },
        getClientRects: () => [{}],
      })
    }
    const root = {
      isConnected: true,
      querySelectorAll: () => items,
      contains: (node) => items.includes(node),
    }
    const calls = []
    const escapes = () => ({
      key: 'Escape',
      prevented: false,
      stopped: false,
      preventDefault() {
        this.prevented = true
      },
      stopPropagation() {
        this.stopped = true
      },
    })
    const lower = r5.tl5OverlayRegister({
      id: 'wallpaper-panel',
      modal: true,
      root: () => root,
      onEscape: () => calls.push('wallpaper-panel'),
    })
    const upper = r5.tl5OverlayRegister({
      id: 'we-library-overlay',
      modal: true,
      root: () => root,
      onEscape: () => calls.push('we-library-overlay'),
    })
    assert.deepEqual(r5.tl5OverlayState().ids, ['wallpaper-panel', 'we-library-overlay'])
    assert.equal(r5.tl5OverlayTop().id, 'we-library-overlay')
    // R8b (REV-R5 F1): while the modal WE library is on top, opening the lower modal
    // wallpaper panel (Alt+W / edge handle) must be refused; opening the same top layer
    // is still allowed. This is the "no invisible layer that steals the keyboard top" rule.
    assert.equal(r5.tl5OverlayOpenAllowed('wallpaper-panel'), false, 'lower panel blocked under the modal top')
    assert.equal(r5.tl5OverlayOpenAllowed('we-library-overlay'), true, 'same layer re-open is allowed')
    assert.equal(r5.tl5OverlayModalAbove('wallpaper-panel').id, 'we-library-overlay')
    // R8b (REV-R5 5): a keyboard auto-repeat Esc must not close layer after layer.
    // R8c (REV-R8 F1): it must still be owned by the stack (prevent default AND stop
    // propagation) so the repeated key never leaks to DSH's own Esc handlers.
    const repeatedEsc = escapes()
    repeatedEsc.repeat = true
    r5.tl5OverlayOnKeyDown(repeatedEsc)
    assert.deepEqual(calls, [], 'repeat Esc is ignored by the overlay stack')
    assert.equal(repeatedEsc.prevented, true, 'repeat Esc is still default-prevented')
    assert.equal(repeatedEsc.stopped, true, 'repeat Esc does not propagate to DSH')
    const first = escapes()
    r5.tl5OverlayOnKeyDown(first)
    assert.deepEqual(calls, ['we-library-overlay'], 'Esc reaches only the top layer')
    assert.equal(first.prevented, true)
    assert.equal(calls.includes('wallpaper-panel'), false, 'the lower wallpaper panel stays open')
    upper()
    calls.length = 0
    r5.tl5OverlayOnKeyDown(escapes())
    assert.deepEqual(calls, ['wallpaper-panel'], 'after the top closes, Esc reaches the next layer')

    // Modal Tab trap: focus enters the panel and wraps from the last item.
    globalThis.document.activeElement = null
    items.forEach((item) => { item.focused = false })
    const tabIn = { key: 'Tab', shiftKey: false, prevented: false, preventDefault() { this.prevented = true } }
    r5.tl5OverlayOnKeyDown(tabIn)
    assert.equal(tabIn.prevented, true)
    assert.equal(items[0].focused, true, 'Tab from outside moves focus into the modal')
    items.forEach((item) => { item.focused = false })
    globalThis.document.activeElement = items[items.length - 1]
    const tabWrap = { key: 'Tab', shiftKey: false, prevented: false, preventDefault() { this.prevented = true } }
    r5.tl5OverlayOnKeyDown(tabWrap)
    assert.equal(tabWrap.prevented, true)
    assert.equal(items[0].focused, true, 'Tab on the last control wraps to the first')
    items.forEach((item) => { item.focused = false })
    globalThis.document.activeElement = items[0]
    const shiftWrap = { key: 'Tab', shiftKey: true, prevented: false, preventDefault() { this.prevented = true } }
    r5.tl5OverlayOnKeyDown(shiftWrap)
    assert.equal(shiftWrap.prevented, true)
    assert.equal(items[items.length - 1].focused, true, 'Shift+Tab on the first control wraps to the last')

    // Non-modal top layer (typography float / pet chat): Esc still closes it, but Tab
    // is never consumed or redirected away from the DSH composer.
    const font = r5.tl5OverlayRegister({
      id: 'font-panel',
      modal: false,
      root: () => root,
      onEscape: () => calls.push('font-panel'),
    })
    assert.equal(r5.tl5OverlayState().modal, false)
    // R8b: under a non-modal top there is no layering conflict for the other floats.
    assert.equal(r5.tl5OverlayOpenAllowed('wallpaper-panel'), true, 'non-modal top does not block other panels')
    calls.length = 0
    items.forEach((item) => { item.focused = false })
    globalThis.document.activeElement = null
    const fontTab = { key: 'Tab', shiftKey: false, prevented: false, preventDefault() { this.prevented = true } }
    r5.tl5OverlayOnKeyDown(fontTab)
    assert.equal(fontTab.prevented, false, 'a non-modal layer does not trap Tab')
    assert.equal(items.some((item) => item.focused), false, 'a non-modal layer never steals focus')
    r5.tl5OverlayOnKeyDown(escapes())
    assert.deepEqual(calls, ['font-panel'], 'Esc still closes the non-modal top layer')
    // The keyboard listener is installed only while the stack is non-empty.
    assert.equal(r5.tl5OverlayState().keyboard, true)
    lower()
    font()
    assert.equal(r5.tl5OverlayState().keyboard, false)
    assert.deepEqual(r5.tl5OverlayState().ids, [])
  } finally {
    const restore = (name, value) => {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
    restore('window', saved.window)
    restore('document', saved.document)
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- R6 wallpaper-switching correctness: static contracts on the shipped product.
// Each assertion anchors one of the reported bugs so a regression cannot silently
// reintroduce it (4K decoder leak, stale late callbacks, fps misjudgement, transform
// fight between mirroring and slide/zoom transitions).
test('R6 A: leaving the video channel releases the decoder; samplers skip hidden video', () => {
  assert.match(
    CLIENT_SOURCE,
    /const releaseVideo = \(\) => \{[\s\S]{0,900}?video\.removeAttribute\("src"\);[\s\S]{0,200}?video\.load\(\);/,
    'releaseVideo clears src and calls load()',
  )
  assert.ok((CLIENT_SOURCE.match(/releaseVideo\(\);/g) ?? []).length >= 4, 'web/scene/shader/image/no-source paths release the video')
  assert.ok((CLIENT_SOURCE.match(/sceneVideo\.hidden === false/g) ?? []).length >= 3, 'legibility + zones + shared palette sampler skip a hidden video')
  assert.ok((CLIENT_SOURCE.match(/sceneVideo\.currentSrc !== ""/g) ?? []).length >= 3, '...and a released (src-less) video')
  // S4: the panel tint and the font-panel chroma now share one sampler, so the two
  // former copies cannot drift apart; both callers must still go through it.
  assert.ok((CLIENT_SOURCE.match(/tl5SampleWallpaperPalette\(\)/g) ?? []).length >= 2, 'both palette consumers use the shared sampler')
})

test('R6 B: async wallpaper callbacks are generation-guarded', () => {
  assert.match(CLIENT_SOURCE, /let sourceGeneration = 0;/)
  assert.match(CLIENT_SOURCE, /sourceGeneration \+= 1;/)
  assert.ok((CLIENT_SOURCE.match(/if \(generation !== sourceGeneration\) return;/g) ?? []).length >= 2, 'image onload/onerror guards')
  assert.match(CLIENT_SOURCE, /const recoverFromWallpaperFailure = \(failed, generation\) => \{/, 'one guarded recovery helper')
  assert.match(CLIENT_SOURCE, /if \(generation !== sourceGeneration \|\| fallback === null\) return;/, 'the automatic fallback is generation-guarded')
  assert.match(CLIENT_SOURCE, /recoverFromWallpaperFailure\(failed, failGeneration\);/, 'scene/web failures use the guard')
  assert.match(CLIENT_SOURCE, /recoverFromWallpaperFailure\(currentChoice, sourceGeneration\);/, 'video failures use the guard')
  assert.match(CLIENT_SOURCE, /recoverFromWallpaperFailure\(choice, generation\);/, 'image failures use the guard')
  assert.ok((CLIENT_SOURCE.match(/fallbackGeneration === sourceGeneration/g) ?? []).length >= 2, 'shader fallback thens')
})

test('R6 C: a video frame rate is content, not performance evidence', () => {
  assert.match(CLIENT_SOURCE, /getVideoPlaybackQuality/)
  assert.match(CLIENT_SOURCE, /ADAPTIVE_VIDEO_DROP_RATIO/)
  assert.match(CLIENT_SOURCE, /Math\.round\(presented \/ rate\)/)
  assert.match(CLIENT_SOURCE, /if \(typeof sample\.perfLow === "boolean"\) return sample\.perfLow === true;/)
  assert.match(CLIENT_SOURCE, /scene\.dataset\.tlPerf = "low"/)
  const videoBranch = CLIENT_SOURCE.indexOf('scene.dataset.tlMedia === "video"')
  const fpsFloor = CLIENT_SOURCE.indexOf('if (fps > 0 && fps < EFFECT_BUDGET.sceneFpsFloor) return "scene-fps";')
  assert.ok(videoBranch > 0 && fpsFloor > videoBranch, '32-effects checks the video perf verdict before any fps floor')
  assert.match(CLIENT_SOURCE, /"scene-perf"/)
  assert.match(CLIENT_SOURCE, /fx\.frozenScenePerf/)
})

test('R6 D: mirroring composes with slide/zoom transitions instead of fighting them', () => {
  assert.match(CLIENT_SOURCE, /function supportsIndividualScale\(\)/)
  assert.match(CLIENT_SOURCE, /scene\.style\.setProperty\("--tl-flip"/)
  assert.match(CLIENT_SOURCE, /scale: var\(--tl-flip, 1 1\);/)
  assert.match(CLIENT_SOURCE, /video\.style\.removeProperty\("transform"\)/)
  const primaryAt = CLIENT_SOURCE.indexOf('if (supportsIndividualScale())')
  const fallbackAt = CLIENT_SOURCE.indexOf('video.style.transform = "scaleX(-1) translateZ(0)"')
  assert.ok(primaryAt > 0 && fallbackAt > primaryAt, 'inline-transform flip survives only as the legacy fallback branch')
})

// ---- R7: media fixtures are generated in a temp dir; the repo's assets/ is optional ----
test('R7 fixture: generated media drives transcode/catalog paths without repo assets', () => {
  const fixture = makeMediaFixture('tl-r7-fixture-')
  try {
    const options = { assetsDir: fixture.assetsDir, uploadsDir: fixture.uploadsDir, derivedDir: fixture.derivedDir }
    const assetInfo = resolveTranscodeSourceInfo('x.mp4', options)
    assert.ok(assetInfo !== null, 'asset fixture resolves')
    assert.equal(assetInfo.kind, 'assets')
    const uploadInfo = resolveTranscodeSourceInfo('uploads/x.mp4', options)
    assert.ok(uploadInfo !== null, 'upload fixture resolves')
    assert.equal(uploadInfo.kind, 'uploads')
    assert.equal(resolveTranscodeSource('missing.mp4', options), null)
    assert.equal(derivedOutputName(assetInfo.path, assetInfo.kind), 'assets-x.h264.mp4')
    const derived = listDerived(fixture.derivedDir)
    assert.equal(derived.length, 1)
    assert.equal(derived[0].id, 'derived/old.h264.mp4')
    assert.notEqual(derivedPath('old.h264.mp4', fixture.derivedDir), null)
    assert.equal(derivedPath('../escape.mp4', fixture.derivedDir), null)
    // The bytes are the generated ones (an empty/whitespace repo assets/ was never read).
    assert.equal(readFileSync(join(fixture.assetsDir, 'x.mp4')).equals(TINY_MP4), true)
    assert.equal(readFileSync(join(fixture.assetsDir, 'still.png')).equals(TINY_PNG), true)
  } finally {
    fixture.cleanup()
  }
})

test('R7: both harnesses are environment-independent (static guard)', () => {
  const testSource = readFileSync(new URL('./test.mjs', import.meta.url), 'utf8')
  const verifySource = readFileSync(new URL('./verify.mjs', import.meta.url), 'utf8')
  // The clean-clone regressions: no test may assert that the repo's own media exists.
  // Needles are assembled at runtime so this guard does not match its own source.
  const banned = ['items.length > 0, ' + "'existing sources still list'", 'items.some((item) => item.source' + " !== 'we')"]
  for (const needle of banned) {
    assert.equal(testSource.includes(needle), false, 'repo-asset presence assertion came back: ' + needle)
  }
  assert.match(testSource, /from '\.\/media-fixtures\.mjs'/, 'media-needing tests use the generated fixture module')
  // verify pins ffmpeg to a guaranteed-absent path and snapshots the working tree.
  assert.match(verifySource, /process\.env\.FFMPEG_PATH = FORCED_FFMPEG/, 'verify pins a deterministic absent ffmpeg')
  assert.match(verifySource, /snapshotTree\(/, 'verify snapshots the plugin tree')
  assert.match(verifySource, /verify did not write the plugin working tree/, 'verify asserts it wrote nothing')
})

// ---- R8 A: security closeout (published surfaces) ----
test('R8 A: instance/brain/agent/role-hub public surfaces expose no bypasses', () => {
  // A1: the published diagnostics object must not carry the live cordis ctx/fiber.
  assert.equal(/__dshTianlightInstance\s*\.\s*ctx\b/.test(CLIENT_SOURCE), false, 'no caller reaches the live instance ctx')
  const instanceAt = CLIENT_SOURCE.indexOf('instance = {')
  const instanceEnd = CLIENT_SOURCE.indexOf('globalThis[INSTANCE_REGISTRY_KEY] = instance;', instanceAt)
  assert.ok(instanceAt > 0 && instanceEnd > instanceAt, 'instance literal present')
  const instanceLiteral = CLIENT_SOURCE.slice(instanceAt, instanceEnd)
  assert.equal(/(?:^|\n)\s*ctx\s*,/.test(instanceLiteral), false, 'instance literal has no ctx field')
  assert.equal(/\bctx:\s*ctx\b/.test(instanceLiteral), false, 'instance literal has no ctx:ctx field')
  assert.match(CLIENT_SOURCE, /const ownerCtx = ctx;/, 'ctx stays in the apply closure')
  assert.match(CLIENT_SOURCE, /const teardownOwnedInstance = \(\) => \{/, 'teardown is closure-owned')
  assert.match(CLIENT_SOURCE, /previous\.dispose\(\)/, 'legacy (pre-R8) instances are torn down via their own dispose()')
  // A2: recordExternal is internal-only; the published brain API keeps read-only audit().
  const brainApiAt = CLIENT_SOURCE.indexOf('globalThis.tianlightPet = api')
  const brainApiStart = brainApiAt < 0 ? -1 : CLIENT_SOURCE.lastIndexOf('api = {', brainApiAt)
  const brainApiLiteral = brainApiStart < 0 ? '' : CLIENT_SOURCE.slice(brainApiStart, brainApiAt)
  assert.ok(brainApiLiteral !== '', 'published brain api literal present')
  assert.equal(/recordExternal\s*:/.test(brainApiLiteral), false, 'public tianlightPet exposes no audit-write path')
  assert.match(CLIENT_SOURCE, /recordExternal: \(entry\) => petRecordExternal\(entry\),/, 'internal bridge keeps recordExternal')
  // A3: openSession is gated like connect/chat/list.
  const openAt = CLIENT_SOURCE.indexOf('function petAgentOpenSession()')
  assert.ok(openAt > 0, 'petAgentOpenSession present')
  const openBody = CLIENT_SOURCE.slice(openAt, openAt + 320)
  assert.match(openBody, /if \(!petAgentPermitted\(\)\)/, 'openSession checks the agentChat grant')
  assert.match(openBody, /reason: "permission"/)
  // A4: synthetic (isTrusted=false) events cannot grant/connect/send.
  assert.match(CLIENT_SOURCE, /function isSyntheticUserEvent\(event\)/, 'synthetic-event helper present')
  assert.match(CLIENT_SOURCE, /event\.isTrusted === false/, 'helper depends on isTrusted')
  for (const signature of [
    /requestPermissionGrant = async \(id, risk, event\)/,
    /onLlmClick = async \(event\)/,
    /onAgentPermClick = async \(event\)/,
    /onAgentConnect = async \(event\)/,
    /sendChat = async \(event\)/,
  ]) {
    assert.match(CLIENT_SOURCE, signature, 'consent/Agent entry accepts the event: ' + String(signature))
  }
})

// ---- R8 B: review MINOR guards (sync queue, hidden-tab bridge, host identity) ----
test('R8 B: 409 queue protection, hidden-tab bridge cap and hostIdentity.api fallback', () => {
  // B1: host-wins adoption skips a key the user re-edited while the request was open.
  assert.match(
    CLIENT_SOURCE,
    /for \(const key of winners\) \{[\s\S]{0,160}?settingsMirror\.queue\.has\(key\)\) continue;/,
    'settingsResolveConflictBatch leaves queued keys to the retry path',
  )
  // B2: hidden tabs do not accumulate pendingRoots; visibilitychange runs one merged pass.
  assert.match(CLIENT_SOURCE, /document\.hidden === true/, 'bridge checks the hidden state')
  assert.match(CLIENT_SOURCE, /pendingRoots\.length > 2000/, 'pending work is hard-capped')
  assert.match(CLIENT_SOURCE, /document\.addEventListener\("visibilitychange", onVisibilityChange\)/, 'visibility listener installed')
  assert.match(CLIENT_SOURCE, /document\.removeEventListener\("visibilitychange", onVisibilityChange\)/, 'visibility listener removed on dispose')
  // B3: hostIdentity.api (reported by _engines) is consumed by the feedback label.
  assert.match(
    CLIENT_SOURCE,
    /if \(hostIdentity\.build !== ""\) return hostIdentity\.build;[\s\S]{0,400}?hostIdentity\.api !== ""\) return "api " \+ hostIdentity\.api;/,
    'hubVersionString prefers the reported hostIdentity.api',
  )
})

// ---- S2 (report §4 items 3 & 6): stable legibility decision + edge-triggered low power.
await testAsync('S2 client: legibility uses the original fill (hysteresis) and low power is edge-triggered', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-r8s2-'))
  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const instrumented = productSource.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__s2 = {',
      '\t\t\tlegibilityShouldBoost, legibilityBaseCacheKey,',
      '\t\t\tinstallLowPower, installLegibilityGuard,',
      '\t\t\tsetLowPowerTargets: (scene, rail) => { scenePlayback = scene; railPlayback = rail; },',
      '\t\t\tgetLowPowerController: () => lowPowerController,',
      '\t\t\tinstallAudioProbe: () => {',
      '\t\t\t\tconst original = audioController.stop;',
      '\t\t\t\tlet stops = 0;',
      '\t\t\t\taudioController.stop = () => { stops += 1; };',
      '\t\t\t\treturn { count: () => stops, restore: () => { audioController.stop = original; } };',
      '\t\t\t},',
      '\t\t};',
    ].join('\n'),
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    navigatorDescriptor: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    matchMedia: globalThis.matchMedia,
    lowPowerController: globalThis.lowPowerController,
    MutationObserver: globalThis.MutationObserver,
  }
  const local = new Map()
  const handlers = {}
  const bodyAttrs = new Map()
  const body = {
    hasAttribute: (name) => bodyAttrs.has(name),
    getAttribute: (name) => (bodyAttrs.has(name) ? bodyAttrs.get(name) : null),
    setAttribute: (name, value) => void bodyAttrs.set(name, String(value)),
    removeAttribute: (name) => void bodyAttrs.delete(name),
    style: {
      removed: [],
      values: {},
      setProperty(name, value) {
        this.values[name] = String(value)
      },
      getPropertyValue(name) {
        return this.values[name] ?? ''
      },
      removeProperty(name) {
        this.removed.push(name)
        delete this.values[name]
      },
    },
  }
  // S2c NIT1: a no-op MutationObserver removes the `legibility:observer` ReferenceError
  // noise and lets the test cover the observer install/disconnect branch for real.
  const observerCalls = { created: 0, observed: 0, disconnected: 0 }
  // v2.6.0 A6: the 4 s wallpaper poll is a real interval; a module that forgets to clear
  // it keeps sampling forever after the skin is disabled. Count set/clear so the test
  // proves the disposer (not just the source text) cleans it up.
  const intervalCalls = { set: 0, clear: 0 }
  globalThis.MutationObserver = class {
    constructor(callback) {
      this.callback = callback
      observerCalls.created += 1
    }
    observe() {
      observerCalls.observed += 1
    }
    disconnect() {
      observerCalls.disconnected += 1
    }
  }
  const makeTarget = () => ({
    pauses: 0,
    resumes: 0,
    userPaused: false,
    pause() {
      this.pauses += 1
    },
    resume() {
      // Mirrors the real playback contract: a user pause wins over a supervisor resume.
      if (this.userPaused === true) return
      this.resumes += 1
    },
  })
  const scene = makeTarget()
  const rail = makeTarget()
  const battery = {
    level: 0.8,
    charging: false,
    addEventListener: (name, fn) => { handlers[name] = fn },
    removeEventListener: () => {},
    fire: (name) => { if (typeof handlers[name] === 'function') handlers[name]() },
  }
  globalThis.localStorage = {
    getItem: (key) => (local.has(String(key)) ? local.get(String(key)) : null),
    setItem: (key, value) => void local.set(String(key), String(value)),
    removeItem: (key) => void local.delete(String(key)),
  }
  Object.defineProperty(globalThis, 'navigator', {
    value: { getBattery: async () => battery },
    configurable: true,
    writable: true,
  })
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  globalThis.window = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: () => {
      intervalCalls.set += 1
      return intervalCalls.set
    },
    clearInterval: () => {
      intervalCalls.clear += 1
    },
    innerWidth: 1000,
    innerHeight: 700,
    location: { protocol: 'http:', hash: '' },
  }
  let loaded = null
  const documentFake = {
    hidden: false,
    body,
    addEventListener: (name, fn) => { handlers['document:' + name] = fn },
    removeEventListener: () => {},
    dispatchEvent: () => true,
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  globalThis.document = documentFake
  let disposeLowPower = null
  let audioProbe = null
  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    const s2 = loaded.factory(() => null).__s2
    assert.ok(s2 !== undefined, 'instrumented product exposes the S2 hooks')

    // ---- 1) legibility pure decision: original-background ratio + hysteresis ---------
    assert.equal(s2.legibilityShouldBoost(4.4, 4.5, true, false), true, 'low original contrast boosts')
    assert.equal(s2.legibilityShouldBoost(4.6, 4.5, true, false), false, 'ok contrast does not start a boost')
    assert.equal(s2.legibilityShouldBoost(4.6, 4.5, true, true), true, 'inside the band a boosted panel stays boosted')
    assert.equal(s2.legibilityShouldBoost(4.8, 4.5, true, true), false, 'clearly above the band releases the boost')
    assert.equal(s2.legibilityShouldBoost(3.0, 4.5, false, true), false, 'guard off always clears')
    assert.equal(s2.legibilityShouldBoost(3.0, 4.5, true, false), true, 'guard on still boosts low contrast')
    assert.match(
      CLIENT_SOURCE,
      /const LEGIBILITY_HYSTERESIS = 0\.25;/,
      'hysteresis constant present',
    )
    assert.match(CLIENT_SOURCE, /const readBaseFill = \(host, dark, fallbackFill\) =>/, 'original-fill cache helper present')
    assert.match(CLIENT_SOURCE, /getPropertyValue\("--tl-panel-fill"\)/, 'decision reads the base panel token, not the boosted style')
    assert.match(CLIENT_SOURCE, /legibilityShouldBoost\(ratio, settings\.threshold/, 'evaluate() uses the pure decision')
    assert.match(CLIENT_SOURCE, /function legibilityBaseCacheKey\(dark, panelToken, inlineFill\)/, 'base cache key helper present')
    assert.match(CLIENT_SOURCE, /host\.style\.getPropertyValue\("--tl-panel-fill"\)/, 'cached base refreshes from the host inline token')
    assert.match(CLIENT_SOURCE, /baseKey === key/, 'cache is keyed by theme + tokens')
    assert.equal(CLIENT_SOURCE.includes('baseFillDark'), false, 'old theme-only cache key is gone')
    assert.equal(
      CLIENT_SOURCE.includes('fill = parseCssColor(style.backgroundColor) ?? fallbackFill'),
      false,
      'the boosted computed background is no longer the decision input',
    )
    // REV-S2 F2: same-theme base changes (glass amount / sidebar tint / inline fill)
    // must invalidate the cache instead of waiting for the boost to be released.
    const keyLight = s2.legibilityBaseCacheKey(false, 'rgba(250,252,255,0.9)', '')
    assert.equal(s2.legibilityBaseCacheKey(false, 'rgba(250,252,255,0.9)', ''), keyLight, 'identical inputs keep the cache')
    assert.notEqual(s2.legibilityBaseCacheKey(false, 'rgba(250,252,255,0.8)', ''), keyLight, 'same-theme token change invalidates the cache')
    assert.notEqual(s2.legibilityBaseCacheKey(false, 'rgba(250,252,255,0.9)', 'rgba(250,252,255,0.7)'), keyLight, 'same-theme inline fill change invalidates the cache')
    assert.notEqual(s2.legibilityBaseCacheKey(true, 'rgba(250,252,255,0.9)', ''), keyLight, 'theme change invalidates the cache')
    // S2c NIT3: length-prefixing keeps tokens that themselves contain separators apart.
    assert.notEqual(
      s2.legibilityBaseCacheKey(false, 'a|b', 'c'),
      s2.legibilityBaseCacheKey(false, 'a', 'b|c'),
      'cache keys cannot collide through separator characters',
    )

    // ---- 2) low power: edge-triggered, hidden page never resumes --------------------
    s2.setLowPowerTargets(scene, rail)
    audioProbe = s2.installAudioProbe()
    let notified = 0
    disposeLowPower = s2.installLowPower()
    await new Promise((resolveTick) => setTimeout(resolveTick, 0))
    const controller = s2.getLowPowerController()
    assert.ok(controller !== null && typeof controller === 'object', 'controller published')
    const unsubscribe = controller.subscribe(() => { notified += 1 })
    assert.equal(notified, 1, 'subscribe delivers one initial snapshot')
    assert.equal(scene.pauses + rail.pauses, 0, 'healthy battery: no pause')
    assert.equal(scene.resumes + rail.resumes, 0, 'healthy battery: no resume')
    assert.equal(bodyAttrs.has('data-tl-lowpower'), false)

    // Ordinary 1% changes above the threshold: no side effect at all.
    battery.level = 0.5
    battery.fire('levelchange')
    assert.equal(scene.pauses + rail.pauses, 0, 'a normal level change stays a no-op')
    assert.equal(notified, 1, 'no subscriber churn for a normal level change')

    // Crossing INTO low power pauses once.
    battery.level = 0.15
    battery.charging = false
    battery.fire('levelchange')
    assert.equal(bodyAttrs.has('data-tl-lowpower'), true, 'low power attribute set on crossing')
    assert.equal(scene.pauses, 1, 'scene paused on entering low power')
    assert.equal(rail.pauses, 1, 'rail paused on entering low power')
    assert.equal(audioProbe.count(), 1, 'audio stopped once on entering low power')
    assert.equal(notified, 2, 'one notification for the transition')
    const resumesAfterEnter = scene.resumes + rail.resumes

    // More level changes while low: still no repeated pause/resume, no notification.
    battery.level = 0.1
    battery.fire('levelchange')
    battery.level = 0.12
    battery.fire('levelchange')
    assert.equal(scene.pauses, 1, 'repeated low battery events do not pause again')
    assert.equal(audioProbe.count(), 1, 'repeated low battery events do not stop audio again')
    assert.equal(scene.resumes + rail.resumes, resumesAfterEnter, 'no resume while still low')
    assert.equal(notified, 2, 'percent-only updates stay silent')

    // Leaving low power resumes once (visible page).
    battery.charging = true
    battery.fire('chargingchange')
    assert.equal(bodyAttrs.has('data-tl-lowpower'), false, 'attribute removed on leaving')
    assert.equal(scene.resumes, 1, 'scene resumed once on leaving low power')
    assert.equal(rail.resumes, 1, 'rail resumed once on leaving low power')
    assert.equal(notified, 3)

    // Hidden page: entering and leaving low power must not resume the scene/page.
    documentFake.hidden = true
    battery.charging = false
    battery.fire('chargingchange')
    assert.equal(scene.pauses, 2, 'entering low power while hidden still pauses')
    battery.charging = true
    battery.fire('chargingchange')
    assert.equal(scene.resumes, 1, 'leaving low power while hidden must NOT resume playback')
    assert.equal(rail.resumes, 1)
    // REV-S2 F1: the supervisor remembers what it paused; becoming visible resumes
    // the scene AND the rail mirror exactly once (the rail has no visibility handler).
    documentFake.hidden = false
    handlers['document:visibilitychange']()
    assert.equal(scene.resumes, 2, 'visible after a hidden low-power exit resumes the scene once')
    assert.equal(rail.resumes, 2, 'visible after a hidden low-power exit resumes the rail mirror once')
    handlers['document:visibilitychange']()
    assert.equal(scene.resumes, 2, 'markers are cleared: a second visibility event resumes nothing')
    assert.equal(rail.resumes, 2)

    // Active low power on a visible page: re-apply only pauses, never resumes.
    battery.charging = false
    battery.fire('chargingchange')
    assert.equal(scene.pauses, 3, 're-entering low power pauses again')
    assert.equal(rail.pauses, 3)
    const pausesBeforeVisibility = scene.pauses
    const railPausesBeforeVisibility = rail.pauses
    handlers['document:visibilitychange']()
    assert.equal(scene.resumes, 2, 'active low power: visible does not resume')
    assert.equal(rail.resumes, 2)
    // NIT2: becoming visible while ACTIVE re-pauses the current targets (apply(true)),
    // it must never look like a resume.
    assert.equal(scene.pauses, pausesBeforeVisibility + 1, 'visible + active re-pauses the scene')
    assert.equal(rail.pauses, railPausesBeforeVisibility + 1, 'visible + active re-pauses the rail')

    // S2c (REV-S2b F1): a playback object can be replaced/detached by its module while
    // low power holds it. Leaving low power must never resume the stale object (an old
    // rail would restart rAF for a removed mirror); the replacement target is paused
    // through sync and resumed once.
    const staleScene = scene
    const staleSceneResumes = staleScene.resumes
    const nextScene = makeTarget()
    s2.setLowPowerTargets(nextScene, rail)
    controller.sync()
    assert.equal(nextScene.pauses, 1, 'sync pauses the replacement target while active')
    const resumesBeforeBatteryNoise = staleScene.resumes + nextScene.resumes + rail.resumes
    battery.level = 0.1
    battery.fire('levelchange')
    assert.equal(
      staleScene.resumes + nextScene.resumes + rail.resumes,
      resumesBeforeBatteryNoise,
      'an active-state battery change never resumes anything',
    )
    battery.charging = true
    battery.fire('chargingchange')
    assert.equal(staleScene.resumes, staleSceneResumes, 'stale scene target is not resumed')
    assert.equal(nextScene.resumes, 1, 'current replacement target resumes once')
    assert.equal(rail.resumes, 3, 'current rail resumes once on this leave')

    // Both targets detached (module dispose sets scenePlayback/railPlayback=null):
    // leaving low power must not touch the detached objects.
    battery.charging = false
    battery.fire('chargingchange')
    const detachedScene = nextScene
    const detachedRail = rail
    s2.setLowPowerTargets(null, null)
    battery.charging = true
    battery.fire('chargingchange')
    assert.equal(detachedScene.resumes, 1, 'detached scene target is not resumed')
    assert.equal(detachedRail.resumes, 3, 'detached rail target is not resumed')

    // A user-paused target must never be forced back to playing by the supervisor.
    const manualScene = makeTarget()
    manualScene.userPaused = true
    s2.setLowPowerTargets(manualScene, rail)
    battery.charging = false
    battery.fire('chargingchange')
    assert.equal(manualScene.pauses, 1, 'entering low power still pauses the manual target')
    battery.charging = true
    battery.fire('chargingchange')
    assert.equal(manualScene.resumes, 0, 'supervisor resume respects the user pause')

    // ---- 3) REV-S2 F6: a residual boost from a crash/hot-reload is cleared on install
    bodyAttrs.set('data-tl-legibility', 'boost')
    body.style.values['--tl-legibility-solid'] = 'rgba(1, 2, 3, 1)'
    body.style.values['--tl-legibility-shadow'] = '0 1px 2px #000'
    body.style.removed = []
    const disposeLegibility = s2.installLegibilityGuard()
    assert.equal(bodyAttrs.has('data-tl-legibility'), false, 'install clears a residual boost attribute')
    assert.ok(body.style.removed.includes('--tl-legibility-solid'), 'install clears the residual solid variable')
    assert.ok(body.style.removed.includes('--tl-legibility-shadow'), 'install clears the residual shadow variable')
    // S2c NIT1: the observer install branch is real (fake MutationObserver is a no-op
    // recorder) and dispose removes it instead of leaving a dangling observer.
    assert.ok(observerCalls.created >= 1, 'legibility observer constructed')
    assert.ok(observerCalls.observed >= 1, 'legibility observer observed the body')
    disposeLegibility()
    assert.ok(observerCalls.disconnected >= 1, 'legibility observer disconnected on dispose')
    // v2.6.0 A6: the 4 s wallpaper resample interval must be cleared by the disposer,
    // not left running against a disposed module (the v2.5.0 pet-timer assertion style).
    assert.ok(intervalCalls.set >= 1, 'the 4 s wallpaper poll is installed')
    assert.ok(intervalCalls.clear >= 1, 'the 4 s wallpaper poll is cleared on dispose (no timer leak)')
  } finally {
    try {
      if (typeof audioProbe === 'object' && audioProbe !== null) audioProbe.restore()
    } catch {
      // probe teardown is best effort
    }
    try {
      if (typeof disposeLowPower === 'function') disposeLowPower()
    } catch {
      // teardown is best effort in the test process
    }
    const restore = (name, value) => {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
    restore('window', saved.window)
    restore('document', saved.document)
    restore('localStorage', saved.localStorage)
    if (saved.navigatorDescriptor === undefined) delete globalThis.navigator
    else Object.defineProperty(globalThis, 'navigator', saved.navigatorDescriptor)
    restore('matchMedia', saved.matchMedia)
    restore('lowPowerController', saved.lowPowerController)
    restore('MutationObserver', saved.MutationObserver)
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- S1 (report §4 items 1-2): autonomous behavior respects pause/permission/life
// gates; the private mind keeps its LLM budget and payload separate from user chat.
await testAsync('S1 client: proactive speech and the private mind respect pause/permission/life gates', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-r8s1-'))
  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const instrumented = productSource.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__r8s1 = {',
      '\t\t\tinstallPetBrain, petBrainInternal, petGrant, petRevoke, petRequestUiConsent, petPause, petResume,',
      '\t\t\tpetChat, petStatus, petMindThink, petMindTick, petMindEnable, petMindStatus, petMindContext, petMindDigest,',
      '\t\t\tpetSetLLM, companionDutyBridge,',
      '\t\t\tlifeEnsureState, lifeSaveState, lifeTryProactive, lifeReplayDue, lifeGate,',
      '\t\t};',
    ].join('\n'),
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    BroadcastChannel: globalThis.BroadcastChannel,
    tianlightPet: globalThis.tianlightPet,
    tianlightPetMind: globalThis.tianlightPetMind,
    tianlightLife: globalThis.tianlightLife,
    tianlightDuty: globalThis.tianlightDuty,
    tianlightPetChats: globalThis.tianlightPetChats,
  }
  const local = new Map()
  const fakeStorage = {
    getItem: (key) => (local.has(String(key)) ? local.get(String(key)) : null),
    setItem: (key, value) => void local.set(String(key), String(value)),
    removeItem: (key) => void local.delete(String(key)),
    key: (index) => [...local.keys()][index] ?? null,
    get length() {
      return local.size
    },
  }
  let loaded = null
  globalThis.localStorage = fakeStorage
  globalThis.BroadcastChannel = undefined
  globalThis.window = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: () => 1,
    clearInterval() {},
    innerWidth: 1000,
    innerHeight: 700,
    location: { protocol: 'http:', hash: '' },
  }
  globalThis.document = {
    hidden: false,
    activeElement: null,
    body: {
      hasAttribute: () => false,
      getAttribute: () => null,
      setAttribute() {},
      removeAttribute() {},
      dataset: {},
      appendChild() {},
    },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  let disposeBrain = null
  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    const s1 = loaded.factory(() => null).__r8s1
    assert.ok(s1 !== undefined, 'instrumented product exposes the S1 hooks')
    disposeBrain = s1.installPetBrain()

    // ---- 1) proactive speech: pause / permission / life gates --------------------
    const now = Date.now()
    const sayCalls = []
    s1.companionDutyBridge.api = {
      say: (text, hold) => void sayCalls.push(String(text)),
      sayThought: () => {},
      status: () => ({ enabled: true }),
    }
    const life = s1.lifeEnsureState()
    Object.assign(life, { muteUntil: 0, wake: '00:00', sleep: '00:00', lastTalkAt: 0, lastSeenAt: now, recentLines: [] })
    life.quiet = { enabled: false, start: '23:00', end: '08:00' }
    life.focus = { active: false, endsAt: 0, minutes: 25 }
    life.budget = { dayKey: life.dayKey, used: 0, cap: 10 }
    life.deferred = []
    s1.lifeSaveState()

    s1.petPause()
    let verdict = s1.lifeTryProactive(now)
    assert.equal(verdict.spoken, false, 'paused brain: no proactive bubble')
    assert.equal(verdict.reason, 'paused', 'the pause is the recorded reason')
    assert.equal(sayCalls.length, 0, 'nothing reached the companion bridge')
    assert.equal(s1.lifeEnsureState().budget.used, 0, 'a paused attempt consumes no budget')

    // Deferred interrupts: pause postpones, resume replays exactly once.
    const replayed = []
    s1.companionDutyBridge.dutyReplay = (action) => void replayed.push(action.signalId)
    const deferredLife = s1.lifeEnsureState()
    deferredLife.deferred = [
      { signalId: 'sig-1', action: { type: 'interrupt', signalId: 'sig-1', text: 'deferred' }, queuedAt: now, priority: 60, dueAt: 0 },
    ]
    s1.lifeSaveState()
    const pausedReplay = s1.lifeReplayDue(now)
    assert.equal(pausedReplay.replayed, 0, 'paused brain replays nothing')
    assert.equal(replayed.length, 0)
    assert.equal(s1.lifeEnsureState().deferred.length, 1, 'the queued interrupt is kept for later')
    assert.ok(s1.lifeEnsureState().deferred[0].dueAt > now, 'its dueAt is pushed into the future')
    s1.petResume()
    const resumedReplay = s1.lifeReplayDue(now + 61000)
    assert.equal(resumedReplay.replayed, 1, 'after resume the queue replays once')
    assert.deepEqual(replayed, ['sig-1'])
    assert.equal(s1.lifeEnsureState().deferred.length, 0, 'replayed item leaves the queue')

    // Revoked proactive permission: still silent, still no budget spent.
    s1.petRevoke('proactive')
    verdict = s1.lifeTryProactive(now)
    assert.equal(verdict.spoken, false, 'no proactive grant: no bubble')
    assert.equal(verdict.reason, 'permission')
    assert.equal(sayCalls.length, 0)
    assert.equal(s1.lifeEnsureState().budget.used, 0)

    // Grant + awake + unfocused: the engine can speak (deterministic time search).
    assert.equal(s1.petGrant('proactive').ok, true, 'safe proactive grant works')
    let spokenResult = null
    for (let index = 0; index < 2400; index += 1) {
      const at = now + index * 30000
      const attempt = s1.lifeTryProactive(at)
      if (attempt.spoken === true) {
        spokenResult = attempt
        break
      }
      if (attempt.reason === 'budget') break
    }
    assert.ok(spokenResult !== null, 'granted/awake/unfocused: the engine speaks within the searched window')
    assert.equal(sayCalls.length, 1, 'exactly one proactive line reached the companion')
    assert.equal(s1.lifeEnsureState().budget.used, 1, 'the allowed proactive line consumed one life budget unit')

    // ---- 2) autonomous mind: pause + life gates --------------------------------
    const fakeLife = {
      quiet: false,
      awake: true,
      mutedUntil: 0,
      focus: { active: false, endsAt: 0, minutes: 25 },
      budget: { used: 0, cap: 50, remaining: 50 },
      memory: { interactions: 0, talks: 0, streakDays: 0, lastSeenAt: 0 },
      period: 'noon',
      config: { wake: '08:00', sleep: '23:00', quiet: { start: '23:00', end: '08:00' } },
    }
    s1.companionDutyBridge.life = { status: () => fakeLife, gate: () => ({ allow: true }) }
    s1.petMindEnable({ intervalMin: 5, autonomousSpeech: false, llmAssist: false })
    const initialThoughts = s1.petMindStatus().thoughtCount
    const allowLife = () => {
      fakeLife.quiet = false
      fakeLife.awake = true
      fakeLife.focus = { active: false, endsAt: 0, minutes: 25 }
    }
    s1.petPause()
    let think = await s1.petMindThink('manual')
    assert.equal(think.ok, false)
    assert.equal(think.reason, 'paused', 'paused brain does not think')
    s1.petResume()
    for (const [mutate, reason] of [
      [() => { fakeLife.quiet = true }, 'quiet-hours'],
      [() => { allowLife(); fakeLife.awake = false }, 'asleep'],
      [() => { allowLife(); fakeLife.focus = { active: true, endsAt: Date.now() + 600000, minutes: 25 } }, 'focus'],
    ]) {
      mutate()
      think = await s1.petMindThink('manual')
      assert.equal(think.ok, false, 'gated mind does not think: ' + reason)
      assert.equal(think.reason, reason)
    }
    allowLife()
    assert.equal(s1.petMindStatus().thoughtCount, initialThoughts, 'gated attempts add no thoughts')
    // The interval tick shares the same safety gate (no thought while focus is active).
    fakeLife.focus = { active: true, endsAt: Date.now() + 600000, minutes: 25 }
    s1.petMindTick()
    await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    assert.equal(s1.petMindStatus().thoughtCount, initialThoughts, 'the tick also skips while gated')
    allowLife()

    // ---- 3) local default + independent LLM budget + no chat history in payload --
    assert.equal(s1.petGrant('chat').ok, true)
    const llmTicket = s1.petRequestUiConsent('llm')
    assert.equal(s1.petGrant('llm', { consent: llmTicket }).ok, true, 'LLM granted for the test')
    const payloads = []
    const adapterReply = '窗外很安静，我慢慢把今天的光线记在心里，也想起你刚才坐下来的样子。'
    s1.petSetLLM({
      id: 's1-test-adapter',
      chat: async (payload) => {
        payloads.push(JSON.parse(JSON.stringify(payload)))
        return adapterReply
      },
    })
    think = await s1.petMindThink('manual')
    assert.equal(think.ok, true, 'default mind still thinks (local template)')
    assert.equal(think.thought.kind, 'local', 'LLM inner monologue is opt-in; default is local')
    assert.equal(payloads.length, 0, 'no LLM call without the explicit mind LLM opt-in')

    // Skin-local chat history exists (manual chat context) and must stay out of the
    // LLM inner-monologue payload.
    const chatHistory = {
      version: 1,
      activeId: 'conv-1',
      conversations: [
        {
          id: 'conv-1',
          title: 'chat',
          createdAt: now,
          updatedAt: now,
          messages: [{ id: 'm-1', role: 'user', text: 'SECRET-USER-CHAT-XYZ', at: now }],
        },
      ],
    }
    fakeStorage.setItem('tianlight.petChats.v1', JSON.stringify(chatHistory))
    const context = s1.petMindContext(now)
    assert.ok(context.messages.some((message) => message.text.includes('SECRET-USER-CHAT-XYZ')), 'chat history is visible locally')
    s1.petMindEnable({ llmAssist: true })
    think = await s1.petMindThink('manual')
    assert.equal(think.ok, true)
    assert.equal(think.thought.kind, 'llm', 'explicit opt-in uses the LLM path')
    assert.equal(payloads.length, 1, 'exactly one LLM inner-monologue call')
    const mindContent = payloads[0].messages[0].content
    assert.equal(mindContent.includes('SECRET-USER-CHAT-XYZ'), false, 'mind LLM payload carries no chat history')
    assert.equal(s1.petMindStatus().llmUsedToday, 1, 'one unit of the mind budget was charged')
    assert.equal(s1.petStatus().llm.usedToday, 0, 'the user chat quota was NOT charged by the mind')

    // Manual chat keeps its bounded-context behaviour (and charges the chat quota).
    const manual = await s1.petChat('窗外的光线今天很柔和')
    assert.equal(manual.ok, true)
    assert.equal(manual.source, 'llm', 'manual chat still uses the granted LLM adapter')
    const manualPayload = payloads[payloads.length - 1].messages[0].content
    assert.ok(manualPayload.includes('SECRET-USER-CHAT-XYZ'), 'manual chat still sends its bounded local context')
    assert.equal(s1.petStatus().llm.usedToday, 1, 'manual chat consumed one unit of the user daily quota')

    // Exhaust the independent mind budget: fall back to local, chat quota untouched.
    for (let index = 0; index < 11; index += 1) await s1.petMindThink('manual')
    const mindStatus = s1.petMindStatus()
    assert.equal(mindStatus.llmUsedToday, 12, 'mind budget reached its limit')
    assert.equal(mindStatus.llmDailyLimit, 12)
    const afterBudget = await s1.petMindThink('manual')
    assert.equal(afterBudget.ok, true)
    assert.equal(afterBudget.thought.kind, 'local', 'mind budget used up => local template fallback')
    assert.equal(s1.petStatus().llm.usedToday, 1, 'autonomous thinking never drained the user chat quota')
    const stillChat = await s1.petChat('再聊一句')
    assert.equal(stillChat.ok, true, 'user chat still works after a day of autonomous thoughts')
    assert.equal(s1.petStatus().llm.usedToday, 2, 'only manual chats charge the user quota')
  } finally {
    try {
      if (typeof disposeBrain === 'function') disposeBrain()
    } catch {
      // teardown is best effort in the test process
    }
    const restore = (name, value) => {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
    restore('window', saved.window)
    restore('document', saved.document)
    restore('localStorage', saved.localStorage)
    restore('BroadcastChannel', saved.BroadcastChannel)
    restore('tianlightPet', saved.tianlightPet)
    restore('tianlightPetMind', saved.tianlightPetMind)
    restore('tianlightLife', saved.tianlightLife)
    restore('tianlightDuty', saved.tianlightDuty)
    restore('tianlightPetChats', saved.tianlightPetChats)
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- v2.5.0: one user-facing companion switch, and "off" really means silent ----
// 2.4.0 had no user-facing off switch and no regression test for the off semantics.
// These assertions pin the four decisions the switch depends on:
//   D1 one source of truth (`tianlight.modules`; no second key, no fake hide),
//   D2 off = the module runtime disposes the companion installer,
//   D4 off = completely quiet (no thought, no audit entry, no duty interrupt),
//   D5 the disposer keeps every user datum, and A1 lets another window's write land here.
await testAsync('v2.5.0 client: the companion switch is one module call, silent when off, and cross-window aware', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-v25-'))
  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const instrumented = productSource.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__v25 = {',
      '\t\t\tmoduleController, MODULE_DEFS, TL5_SCHEMA_VERSION,',
      '\t\t\tpetCompanionOff, petMindSafety, petMindStatus, petMindThink, petMaybeProactive, petAuditRead, installPetBrain,',
      '\t\t\tlifeGate, lifeEnsureState,',
      '\t\t\tsettingsOnExternalSettings,',
      '\t\t};',
    ].join('\n'),
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
  }
  const local = new Map()
  const fakeStorage = {
    getItem: (key) => (local.has(String(key)) ? local.get(String(key)) : null),
    setItem: (key, value) => void local.set(String(key), String(value)),
    removeItem: (key) => void local.delete(String(key)),
    key: (index) => [...local.keys()][index] ?? null,
    get length() {
      return local.size
    },
  }
  const bodyAttrs = {}
  let loaded = null
  globalThis.localStorage = fakeStorage
  globalThis.window = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: () => 1,
    clearInterval() {},
    innerWidth: 1000,
    innerHeight: 700,
    location: { protocol: 'http:', hash: '' },
  }
  globalThis.document = {
    hidden: false,
    activeElement: null,
    body: {
      hasAttribute: (name) => Object.prototype.hasOwnProperty.call(bodyAttrs, name),
      getAttribute: (name) => (Object.prototype.hasOwnProperty.call(bodyAttrs, name) ? bodyAttrs[name] : null),
      setAttribute(name, value) {
        bodyAttrs[name] = String(value)
      },
      removeAttribute(name) {
        delete bodyAttrs[name]
      },
    },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  let disposeBrain = null
  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    const v25 = loaded.factory(() => null).__v25
    assert.ok(v25 !== undefined, 'instrumented product exposes the v2.5.0 hooks')

    // D1/D6 static guarantees: no second switch, no new schema key, module row untouched.
    assert.equal(productSource.includes('tianlight.petHidden'), false, 'no second "is it hidden" storage key exists')
    assert.equal(v25.TL5_SCHEMA_VERSION, 6, 'the companion switch adds no schema key (schema stays 6)')
    assert.equal(v25.MODULE_DEFS.map((def) => def.id).indexOf('companion'), 5, 'MODULE_DEFS order is unchanged')
    const companionDef = v25.MODULE_DEFS.find((def) => def.id === 'companion')
    assert.equal(companionDef.switchable, true, 'companion is still switchable: the panel switch only calls the controller')
    assert.equal(/removeItem\([^)]*(?:dsh-tianlight:cat|tianlight\.pet)/.test(productSource), false, 'no disposer removes a pet data key')

    // Seed the data the switch must never touch, then install the always-on brain half.
    const catKey = 'dsh-tianlight:cat:v1'
    const chatsKey = 'tianlight.petChats.v1'
    fakeStorage.setItem(catKey, JSON.stringify({ x: 120, y: 340, mood: 71 }))
    fakeStorage.setItem(chatsKey, JSON.stringify({ version: 1, activeId: 'c1', conversations: [{ id: 'c1', title: 't', createdAt: 1, updatedAt: 1, messages: [{ id: 'm1', role: 'user', text: 'hello', at: 1 }] }] }))
    disposeBrain = v25.installPetBrain()

    // Default state is untouched: the companion is on and nothing is gated by it.
    assert.equal(v25.moduleController.isEnabled('companion'), true)
    assert.equal(v25.petCompanionOff(), false)
    assert.notEqual(v25.petMindSafety(), 'companion-off')

    // D1: one switch — the existing module key, persisted and mirrored on the body attr.
    assert.equal(v25.moduleController.set('companion', false), true)
    assert.equal(v25.moduleController.isEnabled('companion'), false)
    assert.equal(JSON.parse(fakeStorage.getItem('tianlight.modules')).companion, false, 'tianlight.modules is the single source of truth')
    assert.equal(String(bodyAttrs['data-tl-modules'] ?? '').split(' ').includes('companion'), false, 'body[data-tl-modules] no longer lists the companion')

    // D4/A2: a hidden pet is completely quiet, and the skip reason is readable.
    assert.equal(v25.petCompanionOff(), true)
    assert.equal(v25.petMindSafety(), 'companion-off')
    assert.equal(v25.petMindStatus().skipReason, 'companion-off', 'status exposes the readable skip reason')
    const auditBefore = v25.petAuditRead(200).length
    assert.equal(v25.petMaybeProactive({ source: 'v25-test' }), false, 'proactive speech is refused while hidden')
    assert.equal(v25.petAuditRead(200).length, auditBefore, 'a refused proactive check writes no audit entry')
    const think = await v25.petMindThink('manual')
    assert.equal(think.ok, false, 'the mind never thinks while hidden')
    assert.equal(think.reason, 'companion-off')
    const gate = v25.lifeGate({ type: 'interrupt', signalId: 'v25-sig', text: 'x', choices: [] })
    assert.deepEqual(gate, { allow: false, reason: 'companion-off' }, 'the duty gate refuses while hidden')
    assert.equal(v25.lifeEnsureState().budget.used, 0, 'a refused interrupt consumes no life budget')

    // D5: switching off keeps every user datum.
    assert.ok(fakeStorage.getItem(catKey) !== null, 'position/mood data survives the switch')
    assert.ok(fakeStorage.getItem(chatsKey) !== null, 'chat data survives the switch')

    // A1: another window's write reaches the controller here, and only that key does.
    fakeStorage.setItem('tianlight.modules', JSON.stringify({ companion: true }))
    v25.settingsOnExternalSettings({ detail: { keys: ['tianlight.modules'] } })
    assert.equal(v25.moduleController.isEnabled('companion'), true, 'an external tianlight:settings write re-enables the companion in this window')
    assert.equal(v25.moduleController.set('companion', false), true)
    v25.settingsOnExternalSettings({ detail: { keys: ['tianlight.effects'] } })
    assert.equal(v25.moduleController.isEnabled('companion'), false, 'only tianlight.modules is reconciled')
    // A malformed or unrelated event must be a silent no-op (it is dispatched on body/window).
    v25.settingsOnExternalSettings({ detail: {} })
    v25.settingsOnExternalSettings({})
    v25.settingsOnExternalSettings(null)
    assert.equal(v25.moduleController.isEnabled('companion'), false)
  } finally {
    try {
      if (typeof disposeBrain === 'function') disposeBrain()
    } catch {
      // teardown is best effort in the test process
    }
    const restore = (name, value) => {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
    restore('window', saved.window)
    restore('document', saved.document)
    restore('localStorage', saved.localStorage)
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- S4: the shared client helpers (one implementation per concept) ----
await testAsync('S4 client: shared media-kind, upload and recent-list helpers behave consistently', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-s4-'))
  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const instrumented = productSource.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__s4 = {',
      '\t\t\ttl5MediaKindFromName, tl5ValidateUploadFile, tl5ReadRecent, tl5RememberRecent, tl5LowerExtension,',
      '\t\t};',
    ].join('\n'),
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)
  const saved = { window: globalThis.window, localStorage: globalThis.localStorage }
  const local = new Map()
  let loaded = null
  globalThis.localStorage = {
    getItem: (key) => (local.has(String(key)) ? local.get(String(key)) : null),
    setItem: (key, value) => void local.set(String(key), String(value)),
    removeItem: (key) => void local.delete(String(key)),
  }
  globalThis.window = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    innerWidth: 1000,
    innerHeight: 700,
    location: { protocol: 'http:', hash: '' },
  }
  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    const s4 = loaded.factory(() => null).__s4
    assert.ok(s4 !== undefined, 'instrumented product exposes the shared helpers')
    // Media kind: one table for playback/upload decisions (URLs keep query strings).
    assert.equal(s4.tl5MediaKindFromName('wall.mp4'), 'video')
    assert.equal(s4.tl5MediaKindFromName('https://x/y/clip.webm?token=1#t'), 'video')
    assert.equal(s4.tl5MediaKindFromName('old.mkv'), 'video')
    assert.equal(s4.tl5MediaKindFromName('art.SVG'), 'image')
    assert.equal(s4.tl5MediaKindFromName('photo.avif'), 'image')
    assert.equal(s4.tl5MediaKindFromName('notes.txt'), null)
    assert.equal(s4.tl5LowerExtension('a.MP4?x=1'), '.mp4')
    // Upload pre-flight: identical formats everywhere, per-UI byte caps only.
    assert.deepEqual(s4.tl5ValidateUploadFile({ name: 'a.mp4', size: 10 }, 100), { ok: true, name: 'a.mp4', size: 10, kind: 'video' })
    assert.deepEqual(s4.tl5ValidateUploadFile({ name: 'p.png', size: 10 }, 100), { ok: true, name: 'p.png', size: 10, kind: 'image' })
    assert.equal(s4.tl5ValidateUploadFile({ name: 'a.mp4', size: 101 }, 100).code, 'too-big')
    assert.equal(s4.tl5ValidateUploadFile({ name: 'a.exe', size: 10 }, 100).code, 'type')
    assert.equal(s4.tl5ValidateUploadFile({ name: 'a.mp4', size: 0 }, 100).code, 'empty')
    assert.equal(s4.tl5ValidateUploadFile(null, 100).code, 'empty')
    // Recent list: one key, newest first, de-duplicated, bounded at 64.
    assert.deepEqual(s4.tl5ReadRecent(), [])
    assert.deepEqual(s4.tl5RememberRecent('a.mp4'), ['a.mp4'])
    assert.deepEqual(s4.tl5RememberRecent('b.png'), ['b.png', 'a.mp4'])
    assert.deepEqual(s4.tl5RememberRecent('a.mp4'), ['a.mp4', 'b.png'], 're-selecting moves the URL to the front')
    assert.equal(local.get('tianlight.recent'), JSON.stringify(['a.mp4', 'b.png']))
    for (let index = 0; index < 80; index += 1) s4.tl5RememberRecent('u' + index + '.mp4')
    assert.equal(s4.tl5ReadRecent().length, 64, 'recent list is bounded')
    assert.equal(s4.tl5ReadRecent()[0], 'u79.mp4')
  } finally {
    const restore = (name, value) => {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
    restore('window', saved.window)
    restore('localStorage', saved.localStorage)
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- R8b (REV-R4B/R5/R6 follow-ups) ----
test('R8b A: host listeners/trust order/RePKG fallback are robust', () => {
  const transcodeSource = readFileSync(new URL('../lib/transcode.js', import.meta.url), 'utf8')
  const indexSource = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
  const weHostSource = readFileSync(new URL('../lib/we-wallpaper/host.mjs', import.meta.url), 'utf8')
  // R4B 1: the disconnect listener is armed before the (up to 2.5s) ffmpeg probe await.
  const closeAt = transcodeSource.indexOf("res.once?.('close', onClose)")
  const probeAwaitAt = transcodeSource.indexOf('await probeStatus(detectOptions)')
  assert.ok(closeAt >= 0 && probeAwaitAt > closeAt, 'close listener armed before the ffmpeg probe')
  assert.match(transcodeSource, /res\.destroyed === true \|\| res\.writableEnded === true/, 'probe-window disconnect bails out')
  // R4B 2: Host allowlist first, dsh-app trust second, in BOTH fences.
  const indexHost = indexSource.indexOf('isAllowedLocalHost(req.headers?.host)')
  const indexApp = indexSource.indexOf("origin.startsWith('dsh-app://')")
  assert.ok(indexHost >= 0 && indexApp > indexHost, 'index.js checks Host before dsh-app')
  const weHost = weHostSource.indexOf('isAllowedLocalHost(')
  const weApp = weHostSource.indexOf('dsh-app://')
  assert.ok(weHost >= 0 && weApp > weHost, 'we host checks Host before dsh-app')
  // R4B 3: invalid env falls through and reports the rejection.
  assert.match(weHostSource, /function classifyRepkgPath\(/, 'RePKG rejects are classified')
  assert.match(weHostSource, /if \(result\.path !== ""\) return \{ path: result\.path, rejected \};/, 'valid lower source is not swallowed')
  assert.match(weHostSource, /repkgRejected/, 'rejection surfaced as a diagnostic')
})

test('R8b B: overlay layering, Esc repeat, editor detection and arm expiry are enforced', () => {
  assert.match(CLIENT_SOURCE, /function tl5OverlayModalAbove\(id\)/, 'layering fence helper present')
  assert.match(CLIENT_SOURCE, /function tl5OverlayOpenAllowed\(id\)/, 'open-allowed helper present')
  assert.match(CLIENT_SOURCE, /event\.repeat === true/, 'Esc repeat guard present')
  assert.match(CLIENT_SOURCE, /composedPath/, 'editable detection uses composedPath')
  assert.match(CLIENT_SOURCE, /isContentEditable === true/, 'any contenteditable value counts as editing')
  assert.match(CLIENT_SOURCE, /\[role="textbox"\]/, 'role=textbox counts as editing')
  assert.match(CLIENT_SOURCE, /CONFIRM_ARM_TIMEOUT_MS/, 'destructive arm expiry constant present')
  assert.match(CLIENT_SOURCE, /disarmPendingConfirms\(\)/, 'other card actions disarm pending confirms')
  // R8c (REV-R8 F2): a capture-phase click/change fence disarms on ANY other card action.
  assert.match(CLIENT_SOURCE, /onAnyCardAction/, 'hub-wide capture disarm fence present')
  assert.match(CLIENT_SOURCE, /addEventListener\("click", onAnyCardAction, true\)/, 'click fence is capture-phase')
  assert.match(CLIENT_SOURCE, /addEventListener\("change", onAnyCardAction, true\)/, 'change fence is capture-phase')
  assert.match(CLIENT_SOURCE, /\[data-tl-hub-confirm='true'\]/, 'armed confirm button itself is excluded from disarming')
  assert.equal(CLIENT_SOURCE.includes('tl5OverlayHas'), false, 'dead tl5OverlayHas helper is gone')
  assert.match(CLIENT_SOURCE, /tl5OverlayOpenAllowed\("wallpaper-panel"\)/, 'wallpaper panel open path is fenced')
  assert.match(CLIENT_SOURCE, /tl5OverlayOpenAllowed\("font-panel"\)/, 'font panel open paths are fenced')
  assert.match(CLIENT_SOURCE, /tl5OverlayModalAbove\("wallpaper-panel"\)/, 'focusFirst respects a higher modal')
})

test('R8b C: wallpaper probe baseline, iframe token and video-event generation guards', () => {
  assert.match(CLIENT_SOURCE, /fpsQualityPrimed/, 'fps probe takes a quality baseline')
  assert.match(CLIENT_SOURCE, /fpsQualityWindows/, 'first window is baseline-only')
  assert.match(CLIENT_SOURCE, /sceneFrameToken/, 'per-mount scene token exists')
  assert.match(CLIENT_SOURCE, /data\.token !== sceneFrameToken/, 'parent rejects stale scene messages')
  assert.match(CLIENT_SOURCE, /bindVideoEvents\(sourceGeneration\)/, 'video handlers bind to the source generation')
  assert.match(CLIENT_SOURCE, /if \(generation !== sourceGeneration\) return;/, 'late video events are dropped')
  const sceneFrame = readFileSync(new URL('../lib/scene-frame.html', import.meta.url), 'utf8')
  assert.match(sceneFrame, /const mountToken = params\.get\("token"\) \|\| "";/, 'adapter reads the mount token')
  assert.match(sceneFrame, /Object\.assign\(\{ __tlScene: true, token: mountToken \}, payload\)/, 'adapter echoes the token')
})

// ---- v2.0.0: companion AI chat bridge (host half) ----
// The browser half cannot call a model (remote.llm exposes only provider reads),
// so the route under test is the only path from the pet to a model. These tests use
// a fake llm service: no DSH boot, no network, no credential, no real model.
const fakeLlmService = (options = {}) => {
  const calls = { stream: [], resolveModelInfo: [], listModels: [] }
  const providers =
    options.providers ?? [
      { id: 'deepseek-official', name: 'DeepSeek' },
      { id: 'deepseek-account', name: 'DeepSeek Account' },
    ]
  const service = {
    listProviders: () => (options.listProviders !== undefined ? options.listProviders() : providers.map((entry) => ({ ...entry }))),
    listModels: async (provider) => {
      calls.listModels.push(provider)
      if (options.listModels !== undefined) return options.listModels(provider)
      return [
        { id: provider + '-default', name: provider + ' default' },
        { id: provider + '-pro', name: provider + ' pro' },
      ]
    },
    resolveModelInfo: async (provider, model, signal) => {
      calls.resolveModelInfo.push({ provider, model, signal })
      if (options.resolveModelInfo !== undefined) return options.resolveModelInfo(provider, model, signal)
      return {
        provider,
        id: model,
        name: model,
        reasoning: { efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }] },
      }
    },
    stream: (request) => {
      calls.stream.push(request)
      if (options.stream !== undefined) return options.stream(request)
      return (async function* () {
        yield { type: 'text-delta', index: 0, text: 'meow' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
  return { service, calls }
}
const fakeAgentDefaultModel = (selection = { provider: 'deepseek-official', model: 'deepseek-flash' }) => ({
  currentSelection: () => ({ ...selection }),
})
const petChatContext = (llm, selection) => ({
  get: (name) => (name === 'llm' ? llm : name === 'agentDefaultModel' ? fakeAgentDefaultModel(selection) : undefined),
})
const callPetChat = async (mount, ctx, options = {}) => {
  const req = fakeRequest(
    options.method ?? 'POST',
    '/skin-tianlight/_pet-chat',
    { 'content-type': 'application/json', ...(options.headers ?? {}) },
    options.body === undefined ? JSON.stringify({ text: 'hi' }) : options.body,
  )
  const res = fakeResponse()
  mount(ctx, req, res)
  return waitForResponse(res)
}
const callPetModels = async (mount, ctx, provider) => {
  const url = new URL('http://127.0.0.1/skin-tianlight/_pet-models' + (provider === '' ? '' : '?provider=' + encodeURIComponent(provider)))
  const req = fakeRequest('GET', url.pathname + url.search, {})
  const res = fakeResponse()
  mount(ctx, req, res, url)
  return waitForResponse(res)
}

await testAsync('pet chat bridge: success assembles text-delta only and pins the fixed prompt', async () => {
  const { service, calls } = fakeLlmService()
  const runtime = createPetChat()
  const response = await callPetChat(runtime.handle, petChatContext(service), { body: JSON.stringify({ text: 'hello' }) })
  assert.equal(response.status, 200)
  const value = response.bodyJson()
  assert.deepEqual(Object.keys(value).sort(), ['finish', 'model', 'ok', 'text'], 'success body carries exactly the four contract fields')
  assert.equal(value.ok, true)
  assert.equal(value.text, 'meow')
  assert.equal(value.finish, 'stop')
  assert.deepEqual(value.model, { provider: 'deepseek-official', model: 'deepseek-flash' })
  assert.equal(calls.resolveModelInfo.length, 1)
  assert.equal(calls.resolveModelInfo[0].provider, 'deepseek-official')
  assert.equal(calls.resolveModelInfo[0].model, 'deepseek-flash')
  const request = calls.stream[0]
  assert.equal(request.system, PET_CHAT_SYSTEM_PROMPT, 'the system prompt is a server constant')
  assert.equal(request.messages.length, 1)
  assert.equal(request.messages[0].role, 'user')
  assert.deepEqual(request.messages[0].content, [{ type: 'text', text: 'hello' }])
  assert.equal(request.maxTokens, PET_CHAT_MAX_TOKENS)
  assert.equal(PET_CHAT_MAX_TOKENS, 600, 'the output budget is exactly the 600 contract cap')
  assert.equal(PET_CHAT_TIMEOUT_MS, 20000, 'the whole-call deadline is the documented 20s')
  assert.equal(request.reasoningEffort, 'off', 'the lowest advertised effort is selected')
  assert.equal('purpose' in request, false, 'purpose is omitted (0.2.0/0.2.1 only allow two values)')
  assert.equal('sessionId' in request, false, 'no session identity is sent')
  assert.equal('tools' in request, false, 'no tool can be handed to the model')
  assert.equal(request.provider, 'deepseek-official')
})

await testAsync('pet chat bridge: provider override must be registered; model follows the provider catalogue', async () => {
  const { service, calls } = fakeLlmService()
  const runtime = createPetChat()
  const ctx = petChatContext(service)
  const allowed = await callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: 'hi', provider: 'deepseek-account' }) })
  assert.equal(allowed.status, 200)
  assert.equal(allowed.bodyJson().model.provider, 'deepseek-account')
  assert.equal(calls.listModels[0], 'deepseek-account', 'a provider-only override asks that provider for its first model')
  assert.equal(calls.stream[0].model, 'deepseek-account-default', 'the catalog model is used instead of the default provider model')
  const denied = await callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: 'hi', provider: 'evil-route' }) })
  assert.equal(denied.status, 400)
  assert.deepEqual(denied.bodyJson(), { ok: false, code: 'provider-not-allowed' })
})

await testAsync('pet chat bridge: explicit provider+model reaches that exact route (Grok/Claude style)', async () => {
  const { service, calls } = fakeLlmService({
    providers: [
      { id: 'deepseek-official', name: 'DeepSeek' },
      { id: 'anthropic', name: 'Anthropic' },
      { id: 'xai', name: 'xAI' },
    ],
  })
  const runtime = createPetChat()
  const ctx = petChatContext(service)
  const response = await callPetChat(runtime.handle, ctx, {
    body: JSON.stringify({ text: 'hi', provider: 'anthropic', model: 'claude-sonnet-4-5' }),
  })
  assert.equal(response.status, 200)
  assert.deepEqual(response.bodyJson().model, { provider: 'anthropic', model: 'claude-sonnet-4-5' })
  assert.equal(calls.stream[0].provider, 'anthropic')
  assert.equal(calls.stream[0].model, 'claude-sonnet-4-5', 'the selected model is forwarded, not the DeepSeek default')
  assert.equal(calls.listModels.length, 0, 'an explicit model needs no catalogue read')
  const grok = await callPetChat(runtime.handle, ctx, {
    body: JSON.stringify({ text: 'hi', provider: 'xai', model: 'grok-4' }),
  })
  assert.equal(grok.status, 200)
  assert.equal(calls.stream[1].model, 'grok-4')
})

await testAsync('pet chat bridge: a model the provider does not serve is a clean unconfigured-model', async () => {
  const { service } = fakeLlmService({
    resolveModelInfo: async (provider, model) => {
      if (model === 'removed-model') throw new Error('UNKNOWN_MODEL')
      return { provider, id: model, name: model }
    },
  })
  const runtime = createPetChat()
  const response = await callPetChat(runtime.handle, petChatContext(service), {
    body: JSON.stringify({ text: 'hi', model: 'removed-model' }),
  })
  assert.equal(response.status, 409)
  assert.deepEqual(response.bodyJson(), { ok: false, code: 'unconfigured-model' })
})

await testAsync('pet model catalogue: lists providers and one provider models (read-only metadata)', async () => {
  const { service, calls } = fakeLlmService({ providers: [{ id: 'anthropic', name: 'Anthropic' }, { id: 'xai', name: 'xAI' }] })
  const runtime = createPetModels()
  const ctx = { get: (name) => (name === 'llm' ? service : undefined) }
  const list = await callPetModels(runtime.handle, ctx, '')
  assert.equal(list.status, 200)
  assert.deepEqual(list.bodyJson(), { ok: true, providers: [{ id: 'anthropic', name: 'Anthropic' }, { id: 'xai', name: 'xAI' }] })
  const models = await callPetModels(runtime.handle, ctx, 'anthropic')
  assert.equal(models.status, 200)
  assert.deepEqual(models.bodyJson(), {
    ok: true,
    provider: 'anthropic',
    models: [
      { id: 'anthropic-default', name: 'anthropic default' },
      { id: 'anthropic-pro', name: 'anthropic pro' },
    ],
  })
  assert.deepEqual(calls.listModels, ['anthropic'], 'only the requested provider is interrogated')
  const unknown = await callPetModels(runtime.handle, ctx, 'missing')
  assert.equal(unknown.status, 400)
  assert.deepEqual(unknown.bodyJson(), { ok: false, code: 'provider-not-allowed' })
})

await testAsync('pet model catalogue: per-provider cache, single-flight and minute budget', async () => {
  const { service, calls } = fakeLlmService({
    listModels: async (provider) => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return [{ id: provider + '-one', name: provider + ' one' }]
    },
  })
  const runtime = createPetModels({ perMinute: 30, cacheTtlMs: 10000 })
  const ctx = { get: (name) => (name === 'llm' ? service : undefined) }
  const first = await callPetModels(runtime.handle, ctx, 'deepseek-official')
  assert.equal(first.status, 200)
  for (let index = 0; index < 4; index += 1) {
    const cached = await callPetModels(runtime.handle, ctx, 'deepseek-official')
    assert.equal(cached.status, 200)
  }
  assert.equal(calls.listModels.length, 1, 'a fresh per-provider cache answers repeated reads without a new call')
  const parallelRuntime = createPetModels({ perMinute: 30 })
  const parallel = await Promise.all(Array.from({ length: 8 }, () => callPetModels(parallelRuntime.handle, ctx, 'deepseek-official')))
  assert.equal(parallel.every((response) => response.status === 200), true)
  assert.equal(calls.listModels.length, 2, 'concurrent reads for one provider are coalesced')
  const limitedRuntime = createPetModels({ perMinute: 3, cacheTtlMs: 10000 })
  const statuses = []
  for (let index = 0; index < 4; index += 1) statuses.push((await callPetModels(limitedRuntime.handle, ctx, 'deepseek-official')).status)
  assert.deepEqual(statuses, [200, 200, 200, 429], 'the fourth request in the minute is rate-limited')
})

await testAsync('pet model catalogue: failures are stable codes, not provider internals', async () => {
  const rejecting = fakeLlmService({ listModels: async () => { throw new Error('boom: secret-ish detail') } })
  const runtime = createPetModels()
  const ctx = { get: (name) => (name === 'llm' ? rejecting.service : undefined) }
  const failed = await callPetModels(runtime.handle, ctx, 'deepseek-official')
  assert.equal(failed.status, 502)
  assert.deepEqual(failed.bodyJson(), { ok: false, code: 'models-unavailable' })
  const noService = await callPetModels(runtime.handle, { get: () => undefined }, 'deepseek-official')
  assert.equal(noService.status, 503)
  assert.deepEqual(noService.bodyJson(), { ok: false, code: 'host-unavailable' })
  const slow = fakeLlmService({ listModels: () => new Promise(() => {}) })
  const timeoutRuntime = createPetModels({ timeoutMs: 10 })
  const timedOut = await callPetModels(timeoutRuntime.handle, { get: (name) => (name === 'llm' ? slow.service : undefined) }, 'deepseek-official')
  assert.equal(timedOut.status, 504, 'catalogue timeout is a gateway timeout, matching _pet-chat')
  assert.deepEqual(timedOut.bodyJson(), { ok: false, code: 'models-unavailable' })
})

await testAsync('pet chat bridge: a route without effort metadata sends no reasoningEffort', async () => {
  const { service, calls } = fakeLlmService({ resolveModelInfo: async (provider, model) => ({ provider, id: model, name: model }) })
  const runtime = createPetChat()
  const response = await callPetChat(runtime.handle, petChatContext(service), { body: JSON.stringify({ text: 'hi' }) })
  assert.equal(response.status, 200)
  assert.equal('reasoningEffort' in calls.stream[0], false)
})

await testAsync('pet chat bridge: method/content-type/json/size/text validation', async () => {
  const { service } = fakeLlmService()
  const runtime = createPetChat()
  const ctx = petChatContext(service)
  const wrongMethod = await callPetChat(runtime.handle, ctx, { method: 'GET', body: null })
  assert.equal(wrongMethod.status, 405)
  assert.deepEqual(wrongMethod.bodyJson(), { ok: false, code: 'invalid-request' })
  const wrongType = await callPetChat(runtime.handle, ctx, {
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ text: 'hi' }),
  })
  assert.equal(wrongType.status, 415)
  const badJson = await callPetChat(runtime.handle, ctx, { body: '{oops' })
  assert.equal(badJson.status, 400)
  const emptyText = await callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: '   ' }) })
  assert.equal(emptyText.status, 400)
  const notObject = await callPetChat(runtime.handle, ctx, { body: JSON.stringify(['hi']) })
  assert.equal(notObject.status, 400)
  const declared = await callPetChat(runtime.handle, ctx, {
    headers: { 'content-length': String(PET_CHAT_MAX_BODY_BYTES + 1) },
    body: JSON.stringify({ text: 'hi' }),
  })
  assert.equal(declared.status, 413)
  assert.deepEqual(declared.bodyJson(), { ok: false, code: 'too-large' })
  const oversized = 'a'.repeat(PET_CHAT_MAX_BODY_BYTES + 1024)
  const streamed = await callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: oversized }) })
  assert.equal(streamed.status, 413)
  assert.equal(streamed.bodyJson().code, 'too-large')
  const tooLongText = 'b'.repeat(PET_CHAT_MAX_CHARS + 1)
  const longText = await callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: tooLongText }) })
  assert.equal(longText.status, 413)
})

await testAsync('pet chat bridge: one request at a time; the second is rejected busy', async () => {
  let releaseFirst = null
  const gate = new Promise((resolve) => {
    releaseFirst = resolve
  })
  const { service } = fakeLlmService({
    stream: () =>
      (async function* () {
        yield { type: 'text-delta', index: 0, text: 'a' }
        await gate
        yield { type: 'finish', reason: { kind: 'stop' } }
      })(),
  })
  const runtime = createPetChat()
  const ctx = petChatContext(service)
  const first = callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: 'first' }) })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const second = await callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: 'second' }) })
  assert.equal(second.status, 429)
  assert.deepEqual(second.bodyJson(), { ok: false, code: 'busy' })
  releaseFirst()
  const firstResponse = await first
  assert.equal(firstResponse.status, 200)
  assert.equal(runtime.status().busy, false, 'the gate is released after the call settles')
})

await testAsync('pet chat bridge: a client disconnect aborts the model request without a response', async () => {
  let aborted = false
  let sawAbort = null
  const abortedPromise = new Promise((resolve) => {
    sawAbort = resolve
  })
  const { service } = fakeLlmService({
    stream: (request) =>
      (async function* () {
        yield { type: 'text-delta', index: 0, text: 'x' }
        await new Promise((resolve) => {
          const onAbort = () => {
            aborted = true
            sawAbort()
            resolve()
          }
          if (request.signal.aborted === true) onAbort()
          else request.signal.addEventListener('abort', onAbort, { once: true })
        })
        yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED' } } }
      })(),
  })
  const runtime = createPetChat()
  const req = fakeRequest(
    'POST',
    '/skin-tianlight/_pet-chat',
    { 'content-type': 'application/json' },
    JSON.stringify({ text: 'bye' }),
  )
  const res = fakeResponse()
  runtime.handle(petChatContext(service), req, res)
  await new Promise((resolve) => setTimeout(resolve, 20))
  res.emit('close')
  await abortedPromise
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(aborted, true, 'the model request signal was aborted')
  assert.equal(res.writableFinished, false, 'no response is written to a disconnected client')
  assert.equal(runtime.status().busy, false, 'the gate is released on disconnect')
})

await testAsync('pet chat bridge: the 20s deadline aborts the stream and returns timeout', async () => {
  let aborted = false
  const { service } = fakeLlmService({
    stream: (request) =>
      (async function* () {
        await new Promise((resolve) => {
          const onAbort = () => {
            aborted = true
            resolve()
          }
          if (request.signal.aborted === true) onAbort()
          else request.signal.addEventListener('abort', onAbort, { once: true })
          setTimeout(resolve, 500)
        })
        yield { type: 'finish', reason: { kind: aborted ? 'aborted' : 'stop', failure: { code: 'ABORTED' } } }
      })(),
  })
  const runtime = createPetChat({ timeoutMs: 30 })
  const response = await callPetChat(runtime.handle, petChatContext(service), { body: JSON.stringify({ text: 'slow' }) })
  assert.equal(response.status, 504)
  assert.deepEqual(response.bodyJson(), { ok: false, code: 'timeout' })
  assert.equal(aborted, true, 'the deadline aborted the in-flight request')
})

await testAsync('pet chat bridge: the deadline also covers a stalled request body', async () => {
  const runtime = createPetChat({ timeoutMs: 30 })
  const req = new EventEmitter()
  req.method = 'POST'
  req.url = '/skin-tianlight/_pet-chat'
  req.headers = { 'content-type': 'application/json' }
  req.resume = () => {}
  req.destroy = () => {}
  const res = fakeResponse()
  runtime.handle(petChatContext(fakeLlmService().service), req, res)
  await waitForResponse(res)
  assert.equal(res.status, 504)
  assert.deepEqual(res.bodyJson(), { ok: false, code: 'timeout' })
  assert.equal(runtime.status().busy, false, 'a stalled body cannot hold the gate forever')
})

await testAsync('pet chat bridge: a hung resolveModelInfo is raced against the deadline', async () => {
  const { service } = fakeLlmService({ resolveModelInfo: () => new Promise(() => {}) })
  const runtime = createPetChat({ timeoutMs: 30 })
  const response = await callPetChat(runtime.handle, petChatContext(service), { body: JSON.stringify({ text: 'x' }) })
  assert.equal(response.status, 504)
  assert.equal(response.bodyJson().code, 'timeout')
  assert.equal(runtime.status().busy, false)
})

await testAsync('pet chat bridge: the gate is released after a timeout and the next call succeeds', async () => {
  let firstCall = true
  const { service } = fakeLlmService({
    stream: (request) => {
      if (firstCall === true) {
        firstCall = false
        return (async function* () {
          await new Promise((resolve) => {
            request.signal.addEventListener('abort', resolve, { once: true })
            setTimeout(resolve, 500)
          })
          yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED' } } }
        })()
      }
      return (async function* () {
        yield { type: 'text-delta', index: 0, text: 'again' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  })
  const runtime = createPetChat({ timeoutMs: 30 })
  const ctx = petChatContext(service)
  const timedOut = await callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: 'slow' }) })
  assert.equal(timedOut.status, 504)
  const recovered = await callPetChat(runtime.handle, ctx, { body: JSON.stringify({ text: 'retry' }) })
  assert.equal(recovered.status, 200)
  assert.equal(recovered.bodyJson().text, 'again')
})

await testAsync('pet chat bridge: model override, non-stop finish passthrough and output truncation', async () => {
  const { service, calls } = fakeLlmService({
    resolveModelInfo: async (provider, model) => ({ provider, id: model, name: model }),
    stream: () =>
      (async function* () {
        const chunk = 'x'.repeat(500)
        for (let index = 0; index < 10; index += 1) yield { type: 'text-delta', index: 0, text: chunk }
        yield { type: 'finish', reason: { kind: 'max-tokens' } }
      })(),
  })
  const runtime = createPetChat()
  const response = await callPetChat(runtime.handle, petChatContext(service), {
    body: JSON.stringify({ text: 'x', model: 'custom-model' }),
  })
  assert.equal(response.status, 200)
  assert.equal(calls.stream[0].model, 'custom-model', 'a model override is passed through after validation')
  assert.equal(response.bodyJson().finish, 'max-tokens', 'the finish kind is passed through')
  assert.equal(response.bodyJson().text.length, PET_CHAT_MAX_CHARS, 'assembled text is capped at 4000 chars')
})

await testAsync('pet chat bridge: provider failure codes map to the stable companion vocabulary', async () => {
  const cases = [
    ['MISSING_CREDENTIAL', 'missing-credential'],
    ['INVALID_CREDENTIAL', 'missing-credential'],
    ['AUTH', 'missing-credential'],
    ['ACCOUNT_SIGN_IN_REQUIRED', 'missing-credential'],
    ['QUOTA', 'quota'],
    ['ACCOUNT_QUOTA', 'quota'],
    ['RATE_LIMIT', 'rate-limit'],
    ['TIMEOUT', 'timeout'],
    ['NO_ADAPTER', 'unconfigured-model'],
    ['UNKNOWN_MODEL', 'unconfigured-model'],
    // v2.3.0 / DSH 0.2.2-rc.5: the content-safety refusal is its own companion code.
    ['CONTENT_REFUSED', 'refused'],
    ['SOMETHING_NEW', 'llm-error'],
  ]
  for (const [rawCode, expected] of cases) {
    const { service } = fakeLlmService({
      stream: () =>
        (async function* () {
          yield { type: 'finish', reason: { kind: 'error', failure: { code: rawCode } } }
        })(),
    })
    const runtime = createPetChat()
    const response = await callPetChat(runtime.handle, petChatContext(service), { body: JSON.stringify({ text: 'x' }) })
    assert.deepEqual(Object.keys(response.bodyJson()).sort(), ['code', 'ok'], 'failure body carries exactly {ok,code}')
    assert.equal(response.bodyJson().ok, false, rawCode)
    assert.equal(response.bodyJson().code, expected, rawCode)
  }
  assert.equal(mapProviderFailureCode('INVALID_MODEL_MAX_TOKENS'), 'unconfigured-model')
  assert.equal(mapProviderFailureCode('CONTENT_REFUSED'), 'refused')
  assert.equal(mapProviderFailureCode(undefined), 'llm-error')
})

await testAsync('pet chat bridge: a CONTENT_REFUSED finish is terminal and carries no partial text', async () => {
  // The adapter may have streamed half a reply before the refusal. The page must never
  // receive that half: the response is { ok:false, code:'refused' } with HTTP 422 (not
  // 502 — a safety refusal is not a gateway failure).
  const { service } = fakeLlmService({
    stream: () =>
      (async function* () {
        yield { type: 'text-delta', index: 0, text: '半截回答' }
        yield { type: 'finish', reason: { kind: 'error', failure: { code: 'CONTENT_REFUSED' } } }
      })(),
  })
  const response = await callPetChat(createPetChat().handle, petChatContext(service), { body: JSON.stringify({ text: '敏感话题' }) })
  assert.equal(response.status, 422, 'a refusal is 422, not 502')
  assert.deepEqual(Object.keys(response.bodyJson()).sort(), ['code', 'ok'], 'the refusal body carries exactly {ok,code}')
  assert.equal(response.bodyJson().ok, false)
  assert.equal(response.bodyJson().code, 'refused')
  assert.equal('text' in response.bodyJson(), false, 'the partial answer is discarded')
  assert.equal(PET_CHAT_CODES.REFUSED, 'refused')
})

const FONT_SIZE_WRITER_SOURCE = (() => {
  const start = CLIENT_SOURCE.indexOf('function tl5WriteFontSize(')
  const end = CLIENT_SOURCE.indexOf('function tl5ThemeFontSize(')
  assert.ok(start > 0, 'the client ships one font-size writer')
  assert.ok(end > start, 'the writer precedes the seed reader')
  return CLIENT_SOURCE.slice(start, end)
})()

const loadFontSizeWriter = () =>
  new Function('note', FONT_SIZE_WRITER_SOURCE + '\nreturn tl5WriteFontSize;')(() => {})

test('typography: setFontSize uses the 0.2.1+ (role, px) signature and adapts to old hosts', () => {
  const write = loadFontSizeWriter()
  // 0.2.1+ / 0.2.2 / rc.5: setFontSize(role, px) — two declared parameters.
  const modern = []
  assert.equal(write({ setFontSize: (role, px) => modern.push([role, px]) }, 15), true)
  assert.deepEqual(modern, [['text', 15]], 'the modern signature receives ("text", 15)')
  // 0.2.0: setFontSize(px) — one declared parameter.
  const legacy = []
  assert.equal(write({ setFontSize: (px) => legacy.push(px) }, 15), true)
  assert.deepEqual(legacy, [15], 'the legacy signature receives (15)')
  // Sizes are integers clamped to the product range 10..22.
  const clamped = []
  assert.equal(write({ setFontSize: (role, px) => clamped.push([role, px]) }, 9.6), true)
  assert.deepEqual(clamped, [['text', 10]], '9.6 rounds and clamps to the 10..22 range')
  const high = []
  assert.equal(write({ setFontSize: (role, px) => high.push([role, px]) }, 40), true)
  assert.deepEqual(high, [['text', 22]])
  // A missing or unusable service degrades instead of throwing.
  assert.equal(write(null, 15), false)
  assert.equal(write(undefined, 15), false)
  assert.equal(write({}, 15), false)
  assert.equal(
    write(
      {
        setFontSize: () => {
          throw new Error('nope')
        },
      },
      15,
    ),
    false,
    'a throwing host is reported, not propagated',
  )
})

// ---- v2.3.0 appearance model: pure helpers extracted from the product ----------
// The helpers are top-level function declarations inside the single factory closure,
// so each one can be sliced by name and evaluated with the couple of stubs it reads.
const appearanceHelperSource = (name) => {
  const start = CLIENT_SOURCE.indexOf('function ' + name + '(')
  assert.ok(start > 0, name + ' is present in the product')
  const rest = CLIENT_SOURCE.slice(start + 1)
  const endMatch = /\n\t\t(?:\/\/#region|function |const |let |\/\*\*)/.exec(rest)
  assert.ok(endMatch !== null, 'cannot find the end of ' + name)
  return CLIENT_SOURCE.slice(start, start + 1 + endMatch.index)
}
const appearanceConstSource = (name) => {
  const match = new RegExp('const ' + name + ' = [^;]+;').exec(CLIENT_SOURCE)
  assert.ok(match !== null, name + ' is declared')
  return match[0]
}
const loadAppearanceHelpers = () => {
  const source = [
    appearanceConstSource('TL5_APPEARANCE_MODES'),
    appearanceConstSource('TL5_APPEARANCE_SKY_SOURCES'),
    appearanceConstSource('TL5_APPEARANCE_TRANSITIONS'),
    appearanceConstSource('TL5_APPEARANCE_CLOCK_DEFAULTS'),
    appearanceConstSource('APPEARANCE_SELF_WRITE_WINDOW_MS'),
    appearanceHelperSource('tl5IsClockTime'),
    appearanceHelperSource('tl5AppearanceDefaults'),
    appearanceHelperSource('normalizeAppearanceValue'),
    appearanceHelperSource('appearanceClockMinutes'),
    appearanceHelperSource('appearanceFormatClock'),
    appearanceHelperSource('appearanceMinuteOfDay'),
    appearanceHelperSource('appearanceSkyWindow'),
    appearanceHelperSource('appearanceBoundariesForDay'),
    appearanceHelperSource('appearanceSchemeNow'),
    appearanceHelperSource('appearanceNextBoundary'),
    appearanceHelperSource('appearanceFogLift'),
    appearanceHelperSource('appearanceNightLift'),
    appearanceHelperSource('appearanceConflictDecision'),
    appearanceHelperSource('appearanceModeWallpaperResolution'),
    appearanceHelperSource('appearanceChoiceMatchesSlot'),
    appearanceHelperSource('appearanceManualWallpaperPatch'),
    appearanceHelperSource('appearanceWallpapersEnabled'),
  ].join('\n')
  return new Function(
    'tl5IsPlainObject',
    'tl5Json',
    source +
      '\nreturn { tl5AppearanceDefaults, normalizeAppearanceValue, appearanceSkyWindow, appearanceSchemeNow, appearanceNextBoundary, appearanceFogLift, appearanceNightLift, appearanceConflictDecision, appearanceModeWallpaperResolution, appearanceChoiceMatchesSlot, appearanceManualWallpaperPatch, appearanceWallpapersEnabled, tl5IsClockTime };',
  )(
    (value) => value !== null && typeof value === 'object' && Array.isArray(value) === false,
    (value) => JSON.stringify(value),
  )
}

test('appearance: the stored model repairs to canonical follow/light/dark/sky', () => {
  const model = loadAppearanceHelpers()
  const defaults = model.tl5AppearanceDefaults()
  assert.deepEqual(defaults, {
    v: 1,
    mode: 'follow',
    sky: { source: 'auto', lightAt: '06:30', darkAt: '18:30' },
    transition: 'reveal',
    wallpapers: { enabled: false, light: null, dark: null },
  })
  assert.deepEqual(model.normalizeAppearanceValue(null), defaults)
  assert.deepEqual(model.normalizeAppearanceValue('broken'), defaults)
  // Invalid fields fall back one by one; valid ones survive.
  const repaired = model.normalizeAppearanceValue({
    v: 9,
    mode: 'auto',
    sky: { source: 'moon', lightAt: '25:99', darkAt: '18:05' },
    transition: 'zoom',
    wallpapers: { light: '  night.png  ', dark: 42 },
  })
  assert.equal(repaired.mode, 'follow', 'unknown mode falls back to follow')
  assert.equal(repaired.sky.source, 'auto', 'unknown sky source falls back to auto')
  assert.equal(repaired.sky.lightAt, '06:30', 'malformed clock falls back')
  assert.equal(repaired.sky.darkAt, '18:05', 'valid clock survives')
  assert.equal(repaired.transition, 'reveal', 'unknown transition falls back')
  assert.deepEqual(repaired.wallpapers, { enabled: false, light: 'night.png', dark: null })
  assert.deepEqual(
    model.normalizeAppearanceValue({ wallpapers: { enabled: true, light: 'a.png', dark: 'b.png' } }).wallpapers,
    { enabled: true, light: 'a.png', dark: 'b.png' },
    'an explicit opt-in and both slots survive',
  )
  assert.equal(repaired.v, 1, 'the schema version is always 1')
  assert.equal(model.tl5IsClockTime('00:00'), true)
  assert.equal(model.tl5IsClockTime('23:59'), true)
  assert.equal(model.tl5IsClockTime('24:00'), false)
  assert.equal(model.tl5IsClockTime('7:05'), false)
})

test('v2.7.1/2.7.2: a manual pick updates only an already configured mode slot while the feature is ON', () => {
  const model = loadAppearanceHelpers()
  assert.equal(model.appearanceWallpapersEnabled({ wallpapers: { enabled: true } }), true)
  assert.equal(model.appearanceWallpapersEnabled({ wallpapers: { enabled: false } }), false)
  assert.equal(model.appearanceWallpapersEnabled({ wallpapers: {} }), false, 'an old model without the field is off')
  assert.equal(model.appearanceWallpapersEnabled(null), false)
  const state = { wallpapers: { enabled: true, light: null, dark: 'we:old' } }
  assert.deepEqual(model.appearanceManualWallpaperPatch(state, 'dark', 'we:new'), { dark: 'we:new' }, 'a manual library pick replaces the current mode slot')
  assert.equal(model.appearanceManualWallpaperPatch(state, 'dark', 'we:old'), null, 'the same id is a no-op')
  assert.deepEqual(model.appearanceManualWallpaperPatch(state, 'dark', null), { dark: null }, 'null id clears the slot')
  // Non-library picks (URL / shader / dropped file) have no stable id: clear.
  const cleared = model.appearanceManualWallpaperPatch({ wallpapers: { enabled: true, light: null, dark: 'we:old' } }, 'dark', '')
  assert.deepEqual(cleared, { dark: null })
  assert.equal(model.appearanceManualWallpaperPatch(state, 'light', 'anything'), null, 'an unconfigured slot stays "follow current"')
  assert.equal(model.appearanceManualWallpaperPatch(null, 'dark', 'x'), null)
  // v2.7.2 data-retention rule: with the opt-in OFF the controller must not touch the
  // slots at all. 2.7.1 deleted a stored slot on a URL/Shader/Auto pick even though the
  // release notes promised the slot data is kept until the user enables the feature.
  const disabled = { wallpapers: { enabled: false, light: null, dark: 'we:old' } }
  assert.equal(model.appearanceManualWallpaperPatch(disabled, 'dark', 'we:new'), null, 'OFF: a library pick does not rewrite the slot')
  assert.equal(model.appearanceManualWallpaperPatch(disabled, 'dark', null), null, 'OFF: a URL/Shader/Auto pick cannot delete the slot')
  const legacy = { wallpapers: { light: null, dark: 'we:old' } }
  assert.equal(model.appearanceManualWallpaperPatch(legacy, 'dark', null), null, 'a pre-2.7.1 model (no enabled field) is OFF too')
})

test('v2.7.2: a slot is resolved as unavailable / missing / apply, and only "apply" paints', () => {
  const model = loadAppearanceHelpers()
  // A transient catalog failure (host restart, 5xx, offline) resolves null. It must NOT
  // be read as "the wallpaper was deleted": that deleted the user slot in 2.7.1.
  assert.deepEqual(model.appearanceModeWallpaperResolution(null, 'we:1'), { kind: 'unavailable' })
  assert.deepEqual(model.appearanceModeWallpaperResolution(undefined, 'we:1'), { kind: 'unavailable' })
  assert.deepEqual(model.appearanceModeWallpaperResolution('broken', 'we:1'), { kind: 'unavailable' })
  // A readable catalog without the entry is "missing": the caller keeps the slot and
  // reports once instead of deleting it.
  assert.deepEqual(model.appearanceModeWallpaperResolution([], 'we:1'), { kind: 'missing' })
  assert.deepEqual(
    model.appearanceModeWallpaperResolution([{ id: 'we:2', kind: 'video', url: '/x' }], 'we:1'),
    { kind: 'missing' },
  )
  assert.deepEqual(model.appearanceModeWallpaperResolution([{ id: null }], 'we:1'), { kind: 'missing' })
  // A hit returns the entry for the existing apply path.
  const hit = model.appearanceModeWallpaperResolution(
    [{ id: 'we:2', kind: 'video', url: '/x' }, { id: 'we:1', kind: 'image', url: '/y' }],
    'we:1',
  )
  assert.equal(hit.kind, 'apply')
  assert.equal(hit.entry.url, '/y')
  // No slot at all: nothing to resolve (the caller returns before ever fetching).
  assert.deepEqual(model.appearanceModeWallpaperResolution([{ id: 'we:1' }], null), { kind: 'empty' })
  assert.deepEqual(model.appearanceModeWallpaperResolution([{ id: 'we:1' }], ''), { kind: 'empty' })
  // v2.7.3: a legacy WE-library slot stores the raw numeric id; the catalog id is
  // `we:<id>`. It must resolve without rewriting the stored value.
  const legacyWe = model.appearanceModeWallpaperResolution([{ id: 'we:3283673017', kind: 'image', url: '/x' }], '3283673017')
  assert.equal(legacyWe.kind, 'apply', 'a raw numeric WE slot still resolves')
  assert.equal(legacyWe.entry.id, 'we:3283673017')
  assert.equal(model.appearanceModeWallpaperResolution([{ id: 'we:12' }], '0012').kind, 'missing', 'leading-zero ids are not guessed')
  assert.equal(model.appearanceModeWallpaperResolution([{ id: 'we:12' }], '12x').kind, 'missing', 'non-numeric ids are not normalized')
})

test('v2.7.2: "already applied" is an exact/path match, never a substring match', () => {
  const model = loadAppearanceHelpers()
  assert.equal(model.appearanceChoiceMatchesSlot({ url: 'bg-4k.mp4' }, 'bg-4k.mp4'), true, 'exact id')
  assert.equal(model.appearanceChoiceMatchesSlot({ url: '/skin-tianlight/uploads/bg-4k.mp4' }, 'bg-4k.mp4'), true, 'library path')
  assert.equal(model.appearanceChoiceMatchesSlot({ url: '/skin-tianlight/bg-4k.mp4' }, 'bg-4k'), false, 'a substring is NOT the slot')
  assert.equal(model.appearanceChoiceMatchesSlot({ url: '/skin-tianlight/bg-4k.mp4' }, '4k.mp4'), false, 'a suffix-only fragment is NOT the slot')
  assert.equal(model.appearanceChoiceMatchesSlot({ url: '/skin-tianlight/other.mp4' }, 'bg-4k.mp4'), false)
  assert.equal(model.appearanceChoiceMatchesSlot(null, 'bg-4k.mp4'), false)
  assert.equal(model.appearanceChoiceMatchesSlot({}, 'bg-4k.mp4'), false)
  assert.equal(model.appearanceChoiceMatchesSlot({ url: '/x' }, null), false)
  assert.equal(model.appearanceChoiceMatchesSlot({ url: '/x' }, ''), false)
})

test('v2.7.2: late-mounted rail registers with low power; legibility retry/timer are bounded and owned', () => {
  // zones: a rail that mounts while low power is ALREADY active must register with the
  // supervisor, otherwise leaving low power never resumes the mirror (P1).
  assert.match(CLIENT_SOURCE, /lowPowerController\.sync\(\);[\s\S]{0,500}zones:lowpower-sync/, 'zones registers the late rail with the low-power supervisor')
  // legibility: one permanently absent zone must not reset the retry budget forever.
  assert.match(CLIENT_SOURCE, /if \(missing === 0\) zoneMisses = 0;/, 'only a fully-available run clears the zone retry budget')
  assert.ok(CLIENT_SOURCE.includes('if (sampled > 0) zoneMisses = 0;') === false, 'the unbounded reset is gone')
  // legibility: the 0 ms prewarm task is owned and cancelled on dispose.
  assert.match(CLIENT_SOURCE, /let warmTimer = 0;/, 'the prewarm timer is tracked')
  assert.match(CLIENT_SOURCE, /warmTimer = window\.setTimeout\(\(\) => \{\n\s*warmTimer = 0;/, 'the tracked timer clears its own id')
  assert.match(CLIENT_SOURCE, /window\.clearTimeout\(warmTimer\);/, 'dispose cancels the prewarm timer')
  assert.match(CLIENT_SOURCE, /if \(legibilityDisposed === true\) return;/, 'post-dispose scheduling/prewarm is a no-op')
  // legibility: inline component overrides are restored for disconnected elements and
  // for elements that enter a stable non-solvable state (gradient/noFill/noText).
  assert.match(CLIENT_SOURCE, /if \(element\.isConnected === false\) restoreComponent\(element\);/, 'disconnected overrides are restored')
  assert.ok(CLIENT_SOURCE.includes('componentCaches.keys()') === false, 'a WeakMap is never iterated')
  assert.match(CLIENT_SOURCE, /skipped = skipped \|\| "gradient";\n\s*\/\/ v2\.7\.2[\s\S]{0,120}restoreComponent\(element\);/, 'gradient skip restores the override')
  assert.match(CLIENT_SOURCE, /skipped = skipped \|\| "noFill";[\s\S]{0,80}restoreComponent\(element\);/, 'noFill skip restores the override')
  assert.match(CLIENT_SOURCE, /skipped = skipped \|\| "noText";[\s\S]{0,80}restoreComponent\(element\);/, 'noText skip restores the override')
})

test('v2.7.2: slot application invalidates in-flight work before its early returns; WE ids and system applies are canonical', () => {
  // The token must be taken at the top of the function, before the enabled/empty/current
  // early returns; otherwise a dark→light flip cannot cancel the dark request.
  assert.match(
    CLIENT_SOURCE,
    /function appearanceApplyModeWallpaper\(scheme\) \{\n\s*try \{\n[\s\S]{0,420}const token = \+\+appearanceSlotToken;\n\s*if \(appearanceWallpapersEnabled\(\) !== true\) return;/,
    'the slot token is taken before every early return',
  )
  // Toggling the opt-in / editing a slot must not perform a redundant setTheme + reveal.
  assert.match(CLIENT_SOURCE, /if \(modeChanged \|\| normalized\.mode !== tl5Scheme\(\)\) \{\n\s*const switchStart/, 'setTheme only runs for a real scheme change')
  // sky branch follows the same "other mode's slot does not repaint" rule.
  assert.match(CLIENT_SOURCE, /if \(modeChanged \|\| skyChanged \|\| wallpapersChanged\) \{/, 'sky mode uses the current-mode slot rule')
  // The WE library lists raw ids; slots are resolved against catalog ids.
  assert.match(CLIENT_SOURCE, /id\.indexOf\("we:"\) === 0 \? id : "we:" \+ id/, 'WE library slot ids are normalized to the catalog form')
  // A finished transcode auto-apply is a system write, not a manual slot pick.
  assert.match(CLIENT_SOURCE, /wallpaperController\.apply\(\{ kind: found\.kind, url: found\.url \}, \{ updateSlot: false/, 'transcode auto-apply never rewrites the slot')
  // An adopted external sky model re-arms the single sky timer.
  assert.match(CLIENT_SOURCE, /if \(stored\.mode === "sky"\) appearanceScheduleSky\(\);/, 'external sky edits re-arm the timer')
  // The manual pick belongs to the intent mode in fixed light/dark (host flip is async).
  assert.match(CLIENT_SOURCE, /function appearanceCurrentSlotKey\(\) \{/, 'slot key helper exists')
  assert.match(CLIENT_SOURCE, /const scheme = appearanceCurrentSlotKey\(\);/, 'manual picks use the intent mode')
})

test('v2.7.2: failure recovery, pause kill-switch, splash teardown, still-resume and zone reapply', () => {
  // A failed persisted wallpaper (deleted upload / stale URL / unsupported codec) must
  // recover instead of leaving a blank background.
  assert.match(CLIENT_SOURCE, /const recoverFromWallpaperFailure = \(failed, generation\) => \{/, 'wallpaper failure recovery helper exists')
  assert.match(CLIENT_SOURCE, /recoverFromWallpaperFailure\(currentChoice, sourceGeneration\);/, 'video errors recover')
  assert.match(CLIENT_SOURCE, /recoverFromWallpaperFailure\(choice, generation\);/, 'image errors recover')
  // The pause switch is a kill switch for autonomous output.
  assert.match(CLIENT_SOURCE, /companionDutyBridge\.paused = \(\) => petPaused === true;/, 'duty pause bridge exists')
  assert.match(CLIENT_SOURCE, /action\.type === "speak" && typeof companionDutyBridge\.paused === "function"/, 'speaks are dropped while paused')
  assert.match(CLIENT_SOURCE, /reason: "paused", dueAt \};/, 'life gate defers interrupts while paused')
  assert.match(CLIENT_SOURCE, /if \(companionDutyBridge\.api === null\) return \{ replayed: 0, deferred: true, reason: "companion-off" \};/, 'deferred queue survives companion-off')
  assert.match(CLIENT_SOURCE, /if \(petCompanionOff\(\) === true\) return petChatDenied\("companion-off"\);/, 'chat is denied while companion off')
  // Splash teardown races: Esc during the font awaits must not create audio/GL afterwards.
  assert.match(CLIENT_SOURCE, /if \(destroyed\) return false\s*\n\s*const from = Math\.max/, 'splash audio cannot start after dispose')
  assert.match(CLIENT_SOURCE, /if \(destroyed \|\| simple\) return\s*\n\s*film\.dataset\.stage = 'mask'/, 'splash boot stops after dispose')
  // A pinned still frame must be cleared by an explicit user resume.
  assert.match(CLIENT_SOURCE, /owner === "user" && videoStill !== null/, 'user resume clears a pinned still')
  // Re-enabling the wallpaper module must re-apply zone framing on the new scene node.
  assert.match(CLIENT_SOURCE, /refresh: \(\) => applyZones\(zones\)/, 'zones expose refresh for remount')
  assert.match(CLIENT_SOURCE, /zoneController\.refresh\(\)/, 'wallpaper remount re-applies zone framing')
  // The splash film pauses a shader wallpaper instead of competing with it for the GPU.
  assert.match(CLIENT_SOURCE, /document\.body\.setAttribute\("data-tl-splash-active", ""\)/, 'splash marks the scene as busy')
  assert.match(CLIENT_SOURCE, /removeAttribute\("data-tl-splash-active"\)/, 'splash clears the busy marker on restore')
  assert.match(CLIENT_SOURCE, /hasAttribute\("data-tl-splash-active"\)\) \{\s*\n\s*shaderRaf = globalThis\.requestAnimationFrame\(step\)/, 'shader painting pauses during the film')
})

test('v2.8.0: the DSH 0.3.0 auth bridge admits only opaque read-only sandbox wallpaper resources', () => {
  const req = (method, url, headers = {}) => ({ method, url: new URL('http://127.0.0.1:45678' + url), headers })
  const opaque = (method, url) => req(method, url, { origin: 'null', 'sec-fetch-site': 'cross-site' })
  const subresource = (method, url) => req(method, url, { 'sec-fetch-site': 'cross-site' })
  const allowed = [
    opaque('GET', '/skin-tianlight/_engine/webwallgl.js'),
    subresource('GET', '/skin-tianlight/_engine/webwallgl.js'),
    opaque('GET', '/skin-tianlight/_scene-frame?project=x'),
    subresource('HEAD', '/skin-tianlight/_scene-project/0/Name/scene.pkg'),
    opaque('GET', '/skin-tianlight/_web-project/0/Name/index.html'),
    subresource('GET', '/skin-tianlight/_web-project/0/Name/app.js'),
    opaque('GET', '/api/we-wallpaper/web/123/index.html'),
    subresource('GET', '/api/we-wallpaper/web/123/asset.png'),
  ]
  for (const request of allowed) {
    assert.equal(isSandboxReadRequest(request), true, 'allowed: ' + request.method + ' ' + request.url.pathname)
    assert.equal(sandboxAuthPolicy(request), 'anonymous', 'policy: ' + request.url.pathname)
  }
  // A Node-style raw request (`url` is a string) takes the same decision.
  assert.equal(
    isSandboxReadRequest({ method: 'GET', url: '/skin-tianlight/_engine/webwallgl.js', headers: { 'sec-fetch-site': 'cross-site' } }),
    true,
    'raw Node request URL string is supported',
  )
  const denied = [
    // Same-origin requests keep the normal DSH auth path (cookie/token).
    req('GET', '/skin-tianlight/_engine/webwallgl.js'),
    req('GET', '/api/we-wallpaper/web/123/index.html'),
    // Writes are never in the sandbox channel, even with opaque headers.
    opaque('POST', '/skin-tianlight/_web-project/0/Name/index.html'),
    opaque('PUT', '/skin-tianlight/_scene-project/0/Name/scene.pkg'),
    // Read routes outside the old 0.2.x sandbox allowlist stay authenticated.
    opaque('GET', '/skin-tianlight/_engines'),
    opaque('GET', '/skin-tianlight/_settings'),
    opaque('GET', '/skin-tianlight/_wallpapers'),
    opaque('GET', '/skin-tianlight/_upload?name=x'),
    opaque('GET', '/api/we-wallpaper/list'),
    opaque('GET', '/api/we-wallpaper/preview/123'),
    opaque('GET', '/api/we-wallpaper/media/123'),
    opaque('GET', '/api/we-wallpaper/web/../list'),
    // A normal third-party page's CORS fetch carries its real Origin; 0.2.x relied on
    // PNA for it and 0.3.0 must not turn it into an unauthenticated channel.
    req('GET', '/skin-tianlight/_scene-project/0/Name/scene.pkg', { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }),
    req('GET', '/skin-tianlight/_engine/webwallgl.js', { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' }),
    // Path normalisation: traversal cannot tunnel from an allowed prefix to a read route.
    opaque('GET', '/skin-tianlight/_web-project/../_settings'),
    opaque('GET', '/skin-tianlight/_web-project/%2e%2e/_settings'),
  ]
  for (const request of denied) {
    assert.equal(isSandboxReadRequest(request), false, 'denied: ' + request.method + ' ' + request.url.pathname)
    assert.equal(sandboxAuthPolicy(request), 'required', 'policy required: ' + request.url.pathname)
  }
  // The route registration passes the policy and a prepended authorize listener; both
  // are no-ops on 0.2.x where the event never fires and `auth` is ignored.
  const indexSource = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
  assert.ok((indexSource.match(/auth: sandboxAuthPolicy/g) ?? []).length >= 2, 'both prefix registrations carry the auth policy')
  assert.match(indexSource, /ctx\.on\(\s*'webserver\/authorize'/, 'authorize listener is registered')
  assert.match(indexSource, /\{ prepend: true \}/, 'the listener is prepended before DSH auth')
  assert.match(indexSource, /isSandboxReadRequest\(request\) \? \{ kind: 'allow' \} : undefined/, 'the listener only admits sandbox reads')
})

test('v2.8.0: the reasoning rheostat resolves both model-catalog Remotes (0.2.x session, 0.3.0 models)', () => {
  assert.match(CLIENT_SOURCE, /const resolveRemoteModels = \(\) => \{/, 'dedicated remote.models resolver exists')
  assert.match(CLIENT_SOURCE, /ctx\.inject\(\["remote\.models"\]/, 'rheostat waits for the models Remote service')
  assert.match(CLIENT_SOURCE, /typeof session\?\.modelCatalog === "function"/, 'legacy remote.session.modelCatalog path is kept')
  assert.match(CLIENT_SOURCE, /typeof models\?\.catalog === "function"/, '0.3.0 remote.models.catalog path exists')
  assert.match(CLIENT_SOURCE, /models\.catalog\(\)/, 'the models catalog is called through the new Remote')
  assert.ok(!CLIENT_SOURCE.includes('remote.session.modelCatalog 尚未挂载'), 'the fault text no longer names only the removed 0.2.x API')
  // 0.3.0 serves the catalog from the models Remote; the session Remote only keeps selectModel.
  assert.match(CLIENT_SOURCE, /session\.selectModel\(\{/, 'model selection still goes through session.selectModel')
})

test('v2.8.0: smoke assertions gate the verdict instead of printing FAIL and exiting 0', () => {
  const smoke = readFileSync(new URL('./smoke-dsh.mjs', import.meta.url), 'utf8')
  assert.ok(smoke.includes('wallpaper-guard assertion(s) failed'), 'guard-block failures throw')
  assert.ok(smoke.includes("' assertion(s) failed: '"), 'end-of-run assertion failures throw')
  assert.ok(
    smoke.indexOf('wallpaper-guard assertion(s) failed') < smoke.lastIndexOf("console.log('smoke: PASS')"),
    'the gate runs before the PASS verdict',
  )
})

test('v2.7.1: per-mode wallpapers are opt-in and a manual pick keeps the current slot in sync', () => {
  // Disabled slots are data only: a theme switch must never apply them.
  assert.match(CLIENT_SOURCE, /if \(appearanceWallpapersEnabled\(\) !== true\) return;/, 'the mode-wallpaper path is gated by the opt-in flag')
  // The scene forwards every manual pick to the appearance controller; the controller
  // only rewrites an already configured slot for the current mode.
  assert.match(CLIENT_SOURCE, /globalThis\.tianlightAppearance\.manualWallpaper\(choice, typeof meta\.id === "string" \? meta\.id : null\)/, 'manual picks sync the mode slot')
  assert.match(CLIENT_SOURCE, /source !== "mode-wallpaper" && meta\.source !== "rotation"/, 'system applies are excluded from the sync')
  assert.match(CLIENT_SOURCE, /manualWallpaper: \(choice, id\) => appearanceManualWallpaper\(choice, id\)/, 'the controller exposes manualWallpaper')
  // Both surfaces that can configure slots expose the opt-in switch.
  assert.match(CLIENT_SOURCE, /"data-tl-theme-wallpapers": ""/, 'wallpaper panel exposes the theme-wallpaper switch')
  assert.match(CLIENT_SOURCE, /"data-tl-hub-appearance-wallpaper-toggle": ""/, 'role hub exposes the theme-wallpaper switch')
})

test('v2.7.2: slot application is token-guarded, never deletes data, and adopts external edits', () => {
  // The async catalog answer must be discarded when a newer pick/switch owns the scene.
  assert.match(CLIENT_SOURCE, /const token = \+\+appearanceSlotToken;/, 'every slot application takes a monotonic token')
  assert.match(CLIENT_SOURCE, /if \(token !== appearanceSlotToken\) return;/, 'a stale catalog answer is dropped')
  assert.match(CLIENT_SOURCE, /appearanceSlotToken \+= 1;\n\s*appearanceSlotNotice\.clear\(\);/, 'a manual pick invalidates in-flight slot work')
  // A missing entry keeps the slot: the old path wrote `wallpapers[key] = null`.
  assert.ok(
    CLIENT_SOURCE.includes('appearanceState.wallpapers[scheme === "dark" ? "dark" : "light"] = null;') === false,
    'no code path deletes a per-mode slot automatically',
  )
  // The recipe / #tl= share-link apply is a batch config apply, not a manual slot pick.
  assert.match(CLIENT_SOURCE, /wallpaperController\.apply\(verdict\.choice, \{ updateSlot: false \}\)/, 'recipe import never rewrites the mode slot')
  // Another window's write is adopted instead of being overwritten by a stale model.
  assert.match(CLIENT_SOURCE, /const adoptExternalAppearance = \(\) => \{/, 'appearance adopts external settings changes')
  assert.match(CLIENT_SOURCE, /globalThis\.window\.addEventListener\("storage", onStorage\)/, 'cross-tab storage changes are observed')
  assert.match(CLIENT_SOURCE, /document\.addEventListener\("tianlight:settings", onExternalSettings\)/, 'host-sync broadcasts are observed')
  assert.match(CLIENT_SOURCE, /appearanceState = stored;/, 'the in-memory model is replaced by the stored one')
})

test('appearance: 随天光 follows the sun, falls back to the clock and crosses midnight', () => {
  const model = loadAppearanceHelpers()
  const sun = { sunrise: 6 * 60 + 41, sunset: 17 * 60 + 58 } // 06:41 / 17:58
  const sky = { source: 'auto', lightAt: '06:30', darkAt: '18:30' }
  const at = (hours, minutes) => new Date(2026, 10, 20, hours, minutes, 0, 0).getTime()
  // Sunrise is the light boundary, sunset the dark one.
  const window = model.appearanceSkyWindow(sun, sky)
  assert.deepEqual(window, { light: 401, dark: 1078, source: 'sun' })
  assert.equal(model.appearanceSchemeNow(at(6, 40), sun, sky), 'dark', 'before sunrise is night')
  assert.equal(model.appearanceSchemeNow(at(6, 42), sun, sky), 'light', 'after sunrise is day')
  assert.equal(model.appearanceSchemeNow(at(17, 57), sun, sky), 'light')
  assert.equal(model.appearanceSchemeNow(at(17, 59), sun, sky), 'dark')
  assert.equal(model.appearanceSchemeNow(at(23, 0), sun, sky), 'dark')
  // Next boundary instants.
  const first = model.appearanceNextBoundary(at(6, 40), sun, sky)
  assert.equal(first.minutes, 401)
  assert.equal(first.scheme, 'light')
  assert.equal(first.at, at(6, 41))
  const second = model.appearanceNextBoundary(at(6, 42), sun, sky)
  assert.equal(second.minutes, 1078)
  assert.equal(second.scheme, 'dark')
  const afterSunset = model.appearanceNextBoundary(at(17, 59), sun, sky)
  assert.equal(afterSunset.minutes, 401, 'after sunset the next boundary is tomorrow sunrise')
  assert.equal(afterSunset.at, new Date(2026, 10, 21, 6, 41).getTime())
  // No annualised location -> the user's manual clock, and a cross-midnight window still
  // alternates (22:00 light, 06:00 dark).
  const clockSky = { source: 'auto', lightAt: '22:00', darkAt: '06:00' }
  assert.deepEqual(model.appearanceSkyWindow(null, clockSky), { light: 1320, dark: 360, source: 'clock' })
  assert.equal(model.appearanceSchemeNow(at(23, 30), null, clockSky), 'light')
  assert.equal(model.appearanceSchemeNow(at(3, 0), null, clockSky), 'light')
  assert.equal(model.appearanceSchemeNow(at(7, 0), null, clockSky), 'dark')
  const cross = model.appearanceNextBoundary(at(23, 30), null, clockSky)
  assert.equal(cross.minutes, 360)
  assert.equal(cross.scheme, 'dark')
  assert.equal(cross.at, new Date(2026, 10, 21, 6, 0).getTime())
  // `auto` without sun times (no location / fetch failed) is exactly the clock fallback.
  assert.deepEqual(model.appearanceSkyWindow(null, sky), { light: 390, dark: 1110, source: 'clock' })
})

test('appearance: fog/night lift formulas and the DSH-conflict rule', () => {
  const model = loadAppearanceHelpers()
  // 晨雾: bright wallpaper needs none; a very dark one ramps to 1; unknown is mid.
  assert.equal(model.appearanceFogLift(0.8), 0)
  assert.equal(model.appearanceFogLift(0.42), 0)
  assert.equal(model.appearanceFogLift(0.1), 1)
  assert.equal(model.appearanceFogLift(0), 1)
  assert.equal(model.appearanceFogLift(null), 0.55)
  assert.equal(model.appearanceFogLift(undefined), 0.55)
  assert.ok(Math.abs(model.appearanceFogLift(0.26) - 0.5) < 1e-9, 'midpoint is half fog')
  // 夜雾: asymmetric — mid/dark wallpapers must stay pixel-identical (lift 0).
  assert.equal(model.appearanceNightLift(0.2), 0)
  assert.equal(model.appearanceNightLift(0.38), 0)
  assert.equal(model.appearanceNightLift(0.68), 1)
  assert.equal(model.appearanceNightLift(null), 0)
  assert.ok(Math.abs(model.appearanceNightLift(0.53) - 0.5) < 1e-9, 'midpoint is half night veil')
  // Conflict rule: our own write is ignored, a DSH-side edit switches to follow.
  const decide = model.appearanceConflictDecision
  assert.equal(decide('follow', 'dark', { target: 'dark', at: 100 }, 200), 'ignore', 'follow never fights anyone')
  assert.equal(decide('dark', 'dark', { target: 'dark', at: 100 }, 200), 'ignore', 'our own write')
  assert.equal(decide('dark', 'light', { target: 'dark', at: 100 }, 200), 'follow', 'external edit')
  assert.equal(decide('dark', 'dark', { target: 'dark', at: 100 }, 100 + 1501), 'follow', 'a stale self-write is not ours')
  assert.equal(decide('sky', 'system', { target: 'light', at: 100 }, 200), 'follow', 'following the system is an external edit')
})

await testAsync('pet chat bridge: missing or unusable Host services degrade to stable codes', async () => {
  const noServices = await callPetChat(createPetChat().handle, { get: () => undefined }, { body: JSON.stringify({ text: 'x' }) })
  assert.equal(noServices.status, 503)
  assert.equal(noServices.bodyJson().code, 'host-unavailable')
  const { service } = fakeLlmService()
  const noDefaults = await callPetChat(createPetChat().handle, { get: (name) => (name === 'llm' ? service : undefined) }, { body: JSON.stringify({ text: 'x' }) })
  assert.equal(noDefaults.status, 409)
  assert.equal(noDefaults.bodyJson().code, 'unconfigured-model')
  const emptyProviders = fakeLlmService({ listProviders: () => [] })
  const noProviders = await callPetChat(createPetChat().handle, petChatContext(emptyProviders.service), { body: JSON.stringify({ text: 'x' }) })
  assert.equal(noProviders.bodyJson().code, 'unconfigured-model')
  const ghost = await callPetChat(createPetChat().handle, petChatContext(service, { provider: 'ghost', model: 'm' }), { body: JSON.stringify({ text: 'x' }) })
  assert.equal(ghost.bodyJson().code, 'unconfigured-model')
})

test('pet chat capability: _engines reports availability, reason, provider and model', async () => {
  const { service } = fakeLlmService()
  const healthy = await engineStatus(urlOf('/skin-tianlight/_engines'), petChatContext(service))
  assert.deepEqual(healthy.capabilities.petLlm, {
    available: true,
    reason: null,
    provider: 'deepseek-official',
    model: 'deepseek-flash',
  })
  assert.deepEqual(computePetLlmCapability(undefined), {
    available: false,
    reason: 'no-llm-service',
    provider: null,
    model: null,
  })
  assert.equal(computePetLlmCapability({ get: (name) => (name === 'llm' ? service : undefined) }).reason, 'no-default-model')
  assert.equal(
    computePetLlmCapability(petChatContext(fakeLlmService({ listProviders: () => [] }).service)).reason,
    'no-providers',
  )
  assert.equal(
    computePetLlmCapability(petChatContext(service, { provider: 'ghost', model: 'm' })).reason,
    'unconfigured-model',
  )
  // The old one-argument form still works and reports the service as absent.
  assert.equal((await engineStatus(urlOf('/skin-tianlight/_engines'))).capabilities.petLlm.available, false)
})

await testAsync('pet chat bridge is mounted on the skin route behind the loopback Host fence', async () => {
  const { service } = fakeLlmService()
  const routes = mountHostRoutes({ llm: service, agentDefaultModel: fakeAgentDefaultModel() })
  const evilHost = await callMounted(
    routes,
    'POST',
    '/skin-tianlight/_pet-chat',
    { 'content-type': 'application/json', host: 'evil.example:58733' },
    JSON.stringify({ text: 'hi' }),
  )
  assert.equal(evilHost.status, 403)
  for (const host of ['127.0.0.1:58733', 'localhost:58733', '[::1]:58733']) {
    const loopback = await callMounted(
      routes,
      'POST',
      '/skin-tianlight/_pet-chat',
      { 'content-type': 'application/json', host },
      JSON.stringify({ text: 'hi' }),
    )
    assert.equal(loopback.status, 200, host)
    assert.equal(loopback.bodyJson().ok, true, host)
  }
  const engines = await callMounted(routes, 'GET', '/skin-tianlight/_engines')
  assert.equal(engines.bodyJson().capabilities.petLlm.available, true)
  assert.equal(engines.bodyJson().capabilities.petLlm.provider, 'deepseek-official')
  // v2.2.0: the read-only catalogue goes through the SAME dispatch table, GET/HEAD
  // gate and loopback/origin fence — not just the handler unit.
  const models = await callMounted(routes, 'GET', '/skin-tianlight/_pet-models?provider=deepseek-official')
  assert.equal(models.status, 200)
  assert.deepEqual(models.bodyJson(), {
    ok: true,
    provider: 'deepseek-official',
    models: [
      { id: 'deepseek-official-default', name: 'deepseek-official default' },
      { id: 'deepseek-official-pro', name: 'deepseek-official pro' },
    ],
  })
  const head = await callMounted(routes, 'HEAD', '/skin-tianlight/_pet-models?provider=deepseek-official')
  assert.equal(head.status, 200)
  const post = await callMounted(routes, 'POST', '/skin-tianlight/_pet-models?provider=deepseek-official', { 'content-type': 'application/json' }, '{}')
  assert.equal(post.status, 405)
  const evil = await callMounted(routes, 'GET', '/skin-tianlight/_pet-models?provider=deepseek-official', { host: 'evil.example:58733' })
  assert.equal(evil.status, 403)
  const foreign = await callMounted(routes, 'GET', '/skin-tianlight/_pet-models?provider=deepseek-official', {
    host: '127.0.0.1:58733',
    origin: 'http://evil.example',
  })
  assert.equal(foreign.status, 403)
  const unknown = await callMounted(routes, 'GET', '/skin-tianlight/_pet-models?provider=missing')
  assert.equal(unknown.status, 400)
  assert.deepEqual(unknown.bodyJson(), { ok: false, code: 'provider-not-allowed' })
})

// ---- v2.0.0 client wiring: built-in DSH adapter, AI/local labels, provider picker ----
test('v2.0.0 client half wires the built-in dsh adapter, labels and provider picker', () => {
  // The browser cannot call a model: the built-in adapter must target the host route.
  assert.match(CLIENT_SOURCE, /PET_HOST_LLM_ROUTE = ASSET_BASE \+ "\/_pet-chat"/, 'built-in adapter posts the host route')
  assert.match(CLIENT_SOURCE, /id: "dsh", chat: petHostLlmChat/, 'auto-registers the built-in dsh adapter')
  assert.match(CLIENT_SOURCE, /function petHostLlmProbe\(/, 'host capability probe exists')
  assert.match(CLIENT_SOURCE, /const capabilities = payload\.capabilities/, 'probe reads the engine capabilities object')
  assert.match(CLIENT_SOURCE, /const petLlm = capabilities[^;]*capabilities\.petLlm/, 'probe reads capabilities.petLlm')
  // The auto-registered adapter never bypasses the user grant/quota path: it is only
  // installed into `petAdapter`, which petChat consults after petGranted("llm") and
  // petLlmQuota(); assert the adapter does NOT call itself or fetch directly.
  const probeAt = CLIENT_SOURCE.indexOf('function petHostLlmProbe(')
  const probeRegion = probeAt >= 0 ? CLIENT_SOURCE.slice(probeAt, probeAt + 9000) : ''
  assert.ok(probeRegion.includes('petAdapter === null'), 'probe fills only an empty adapter slot')
  assert.ok(probeRegion.includes('petAdapter.id === "dsh"'), 'probe removes only its own built-in adapter')
  assert.equal(probeRegion.includes('petGranted('), false, 'the probe itself grants nothing')
  // Source labels and localized hints consumed by the bubble and the hub.
  assert.match(CLIENT_SOURCE, /pet\.chat\.source\.ai/, 'AI reply label key exists')
  assert.match(CLIENT_SOURCE, /pet\.chat\.source\.local/, 'local reply label key exists')
  assert.match(CLIENT_SOURCE, /pet\.chat\.llmHint\.unconfiguredModel/, 'unconfigured-model hint exists')
  assert.match(CLIENT_SOURCE, /function petLlmHintText\(/, 'shared hint resolver exists')
  assert.match(CLIENT_SOURCE, /const lines = \[label, text\]/, 'chat bubble starts with the AI/local label line')
  assert.match(CLIENT_SOURCE, /sayChat\(reply, replySource, llmError\)/, 'bubble receives source + llmError')
  // Role hub: provider picker backed exclusively by remote.llm.listProviders().
  assert.match(CLIENT_SOURCE, /data-tl-hub-llm-provider/, 'hub provider select exists')
  assert.match(CLIENT_SOURCE, /remote\.llm/, 'hub resolves the remote.llm namespace')
  assert.match(CLIENT_SOURCE, /listProviders\(\)/, 'hub reads remote.llm.listProviders()')
  assert.match(CLIENT_SOURCE, /hub\.ai\.llmHint/, 'hub has its own hint keys')
  assert.match(CLIENT_SOURCE, /setLlmProvider/, 'hub writes the chosen provider through the brain bridge')
  // An explicit detach is honoured for the page lifetime: no background probe may
  // silently re-register the built-in adapter after clearLLM().
  assert.match(CLIENT_SOURCE, /petLlmAutoSuppressed = true/, 'explicit clearLLM suppresses auto re-registration')
  assert.match(CLIENT_SOURCE, /petAdapter === null && petLlmAutoSuppressed !== true/, 'auto-registration honours the suppression flag')
  // No model-call remote may be used from the page, and no DSH package import.
  assert.equal(/remote\.llm\.(stream|complete|chat|prompt)/.test(CLIENT_SOURCE), false, 'no model call is attempted from the page')
  assert.equal(/require\(["']@deepseek-ai\//.test(CLIENT_SOURCE), false, 'the client bundle requires no DSH package')
  assert.equal(/from\s+["']@deepseek-ai\//.test(CLIENT_SOURCE), false, 'the client bundle imports no DSH package')
})

// ---- v2.0.1: DSH compatibility range must admit every 0.2.x build and block 0.3.x ----
// The harness reads `engines.dsh` (0.2.1/0.2.2) or `peerDependencies` (0.2.0) with
// includePrerelease: true; catalog/storefront consumers use plain semver. The
// explicit `||` branches are what make both agree on rc/alpha releases.
const SKIN_MANIFEST = JSON.parse(readFileSync(new URL('../skin.json', import.meta.url), 'utf8'))
const PACKAGE_MANIFEST = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('DSH compatibility range matches 0.2.0/0.2.1/0.2.2/0.3.0 stable and prerelease builds', () => {
  for (const version of DSH_COMPAT_MUST_MATCH) {
    assert.equal(satisfies(version, DSH_COMPAT_RANGE), true, version + ' must match (plain semver)')
    assert.equal(satisfies(version, DSH_COMPAT_RANGE, { includePrerelease: true }), true, version + ' must match (harness includePrerelease)')
  }
  for (const version of ['0.2.0-rc.2', '0.2.1-alpha.1', '0.2.1-rc.5', '0.2.2-rc.1', '0.2.2', '0.2.2-rc.5', '0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2']) {
    assert.equal(satisfies(version, DSH_COMPAT_RANGE), true, version + ' must match')
  }
  // v2.8.0: every measured build is listed, and the manager-facing single string keeps the
  // newest measured RELEASE-CANDIDATE line. `dshCompatibility` is validated by the manager
  // catalog as `X.Y.ZrcN`, so an alpha cannot live there; the alpha evidence is
  // `dshCompatibilityTested` + docs/COMPAT-EVIDENCE.md.
  assert.ok(SKIN_MANIFEST.dshCompatibilityTested.includes('0.2.2-rc.5'), 'skin.json lists the measured rc.5')
  assert.ok(SKIN_MANIFEST.dshCompatibilityTested.includes('0.2.3-alpha.3'), 'skin.json lists the measured 0.2.3-alpha.3')
  assert.ok(SKIN_MANIFEST.dshCompatibilityTested.includes('0.3.0-alpha.1'), 'skin.json lists the measured 0.3.0-alpha.1')
  assert.ok(SKIN_MANIFEST.dshCompatibilityTested.includes('0.3.0-rc.1'), 'skin.json lists the measured 0.3.0-rc.1')
  assert.ok(SKIN_MANIFEST.dshCompatibilityTested.includes('0.3.0-rc.2'), 'skin.json lists the measured 0.3.0-rc.2')
  assert.equal(SKIN_MANIFEST.dshCompatibility, '0.3.0rc2', 'the manager-facing single string keeps the newest rc line')
  assert.equal(SKIN_MANIFEST.dshCompatibilityRange, DSH_COMPAT_RANGE, 'the measured build did not widen the gate')
})

test('DSH compatibility range blocks 0.4.x and later (0.4 not yet verified)', () => {
  // v2.8.0: 0.3.x is verified and admitted; the next unverified line stays blocked by the
  // harness gate until a real 0.4 build passes the same checklist.
  for (const version of DSH_COMPAT_MUST_NOT_MATCH) {
    assert.equal(satisfies(version, DSH_COMPAT_RANGE), false, version + ' must not match (plain semver)')
    assert.equal(satisfies(version, DSH_COMPAT_RANGE, { includePrerelease: true }), false, version + ' must not match (includePrerelease)')
  }
  for (const version of ['0.4.0-0', '0.4.0-alpha.1', '0.4.0-rc.1', '0.4.0', '0.4.1']) {
    assert.equal(satisfies(version, DSH_COMPAT_RANGE), false, version + ' must not match')
  }
})

test('the compatibility declaration is identical in package.json engines, peers and skin.json', () => {
  assert.equal(SKIN_MANIFEST.dshCompatibilityRange, DSH_COMPAT_RANGE, 'skin.json range')
  assert.equal(PACKAGE_MANIFEST.engines.dsh, DSH_COMPAT_RANGE, 'package.json engines.dsh')
  for (const name of OFFICIAL_PEER_PACKAGES) {
    assert.equal(PACKAGE_MANIFEST.peerDependencies[name], DSH_COMPAT_RANGE, 'peerDependencies[' + name + ']')
  }
})

test('regression evidence: the old broad range silently excluded 0.2.1/0.2.2 prereleases', () => {
  for (const version of ['0.2.1-rc.5', '0.2.2-rc.1']) {
    assert.equal(satisfies(version, LEGACY_BROAD_RANGE), false, version + ' must not match the legacy range')
  }
  // only the 0.2.0 tuple carried a prerelease comparator in the legacy range
  assert.equal(satisfies('0.2.0-rc.2', LEGACY_BROAD_RANGE), true)
})

// ---- v2.0.1: author default appearance (presets/tianlight-default.json) ----
const DEFAULT_APPEARANCE_FILE = JSON.parse(readFileSync(new URL('../presets/tianlight-default.json', import.meta.url), 'utf8'))
const DEFAULT_APPEARANCE_EMBEDDED = /const TL5_DEFAULT_APPEARANCE_JSON = String\.raw`([^`]+)`/.exec(CLIENT_SOURCE)

test('default appearance: the preset file and the embedded client constant are identical', () => {
  assert.equal(DEFAULT_APPEARANCE_FILE.format, 'tianlight-default-appearance')
  assert.equal(DEFAULT_APPEARANCE_FILE.version, 1)
  assert.ok(DEFAULT_APPEARANCE_EMBEDDED !== null, 'client must embed TL5_DEFAULT_APPEARANCE_JSON')
  assert.deepEqual(JSON.parse(DEFAULT_APPEARANCE_EMBEDDED[1]), DEFAULT_APPEARANCE_FILE.appearance)
})

test('default appearance keeps only appearance keys and points the wallpaper at the bundled asset', () => {
  const keys = Object.keys(DEFAULT_APPEARANCE_FILE.appearance)
  assert.deepEqual(keys, [
    'tianlight.wallpaper',
    'tianlight.zones',
    'tianlight.layers',
    'tianlight.glass',
    'tianlight.glassDepth',
    'tianlight.glassLive',
    // v2.3.0: «restore default appearance» must return the mode selector to follow, so
    // the appearance model is part of the author default.
    'tianlight.appearance',
    'tianlight.font.family',
    'tianlight.effects',
    'tianlight.context',
    'tianlight.legibility',
    // v2.4.0: the per-zone surface depth + guard mode are part of the author default, so
    // «restore default appearance» also returns both depth sliders to "follow wallpaper".
    'tianlight.surfaces',
    'tianlight.playback',
    'tianlight.petMedia.v1',
  ])
  for (const banned of [
    'tianlight.weather',
    'tianlight.pet.permissions.v1',
    'tianlight.petChats.v1',
    'tianlight.petMind.v1',
    'tianlight.life.v1',
    'tianlight.pet.agent.v1',
    'tianlight.recent',
    'tianlight.font.position',
    'dsh-tianlight:cat:v1',
    'tianlight.pet.ai.v1',
    'tianlight.pet.llmProvider.v1',
    'tianlight.pet.llmModel.v1',
    'tianlight.panel.advancedSeen',
    'tianlight.language',
    'tianlight.modules',
  ]) {
    assert.equal(keys.includes(banned), false, banned + ' must not be part of the default appearance')
  }
  assert.deepEqual(JSON.parse(DEFAULT_APPEARANCE_FILE.appearance['tianlight.wallpaper']), {
    kind: 'video',
    url: '/skin-tianlight/bg-4k.mp4',
  })
  assert.equal(DEFAULT_APPEARANCE_FILE.appearance['tianlight.petMedia.v1'], null, 'default look = built-in cat.png')
  const defaultAppearance = JSON.parse(DEFAULT_APPEARANCE_FILE.appearance['tianlight.appearance'])
  assert.deepEqual(defaultAppearance.wallpapers, { enabled: false, light: null, dark: null }, 'theme wallpapers are opt-in on a fresh install')
  assert.equal(DEFAULT_APPEARANCE_FILE.appearance['tianlight.glassLive'], '0', 'restoring the author look turns live off')
})

test('default appearance is applied only on a fresh install and is reachable from the role hub', () => {
  assert.match(CLIENT_SOURCE, /function tl5ApplyDefaultAppearance\(\)/, 'client must expose the default-appearance writer')
  assert.match(CLIENT_SOURCE, /Object\.keys\(localBefore\)\.length === 0 && remoteHasValues === false/, 'fresh-install guard must inspect local and host state')
  assert.match(CLIENT_SOURCE, /data-tl-hub-appearance-reset/, 'role hub must expose the restore-default-appearance button')
  assert.match(CLIENT_SOURCE, /hub\.appearance\.reset/)
})

// ---- v2.7.0: readability guard ships off -------------------------------------
test('v2.7.0 default: the author default disables the readability guard and the auto surfaces', () => {
  const legibility = JSON.parse(DEFAULT_APPEARANCE_FILE.appearance['tianlight.legibility'])
  const surfaces = JSON.parse(DEFAULT_APPEARANCE_FILE.appearance['tianlight.surfaces'])
  assert.equal(legibility.enabled, false, 'a fresh install does not brighten/dim panels by itself')
  assert.equal(legibility.threshold, 4.5, 'the threshold itself is unchanged')
  assert.equal(surfaces.guard, 'off', 'the automatic zone guard is off by default')
  assert.deepEqual(surfaces.sidebar, { alpha: null }, 'no default dark fill for the sidebar')
  assert.deepEqual(surfaces.workspace, { alpha: null }, 'no default dark fill for the conversation')
})

// ---- v2.4.0: legibility surfaces (tianlight.surfaces v1) -------------------
// The guard's decision table is pure: no DOM, no canvas, no timers. The product is
// loaded once through the same loader stub the i18n audit uses, and the named
// functions are pulled out of the factory exports.
const surfacesProbe = await (async () => {
  const instrumented = CLIENT_SOURCE.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__surfaces = {',
      '\t\t\ttl5SurfacesDefaults, normalizeSurfacesValue, repairSurfacesSetting,',
      '\t\t\ttl5SurfacesCap, tl5SurfacesTarget, tl5SurfacesEffectiveGuard,',
      '\t\t\tsurfacesDecideZone, surfacesSolveAlpha, surfacesZoneRatio, surfacesCompositeColor,',
      '\t\t\tsurfacesClusterStats, readTl5RecipeObject,',
      // v2.6.0 measurement chain (A2/A3/A4/A7/A9)
      '\t\t\twallpaperSourceRect, surfacesVeilOverlay, surfacesStackOverlay,',
      '\t\t\tsurfacesCompositePixel, surfacesScreenStats, roundSurfacesAlpha,',
      '\t\t\tsurfacesGlyphDilution, surfacesGlyphRatio, surfacesOverlayTextLuminance, surfacesProbeEmulation, surfacesSolveGlassAlpha,',
      '\t\t\tsurfacesMaskStats, surfacesSolveComponentFill,',
      '\t\t\tsurfacesBackdropBlurPx, surfacesBlurredBackgroundCluster, SURFACES_BLUR_MAX_PX,',
      '\t\t\tsurfacesBackdropFilter, surfacesApplyColorFilter, surfacesFilterHasColor,',
      '\t\t\tSURFACES_PROBE_GLYPH_COVERAGE, SURFACES_PROBE_CORE_FRACTION,',
      '\t\t\tSURFACES_SOLVE_MARGIN, SURFACES_SAMPLE_WIDTH, SURFACES_SAMPLE_HEIGHT,',
      '\t\t\tSURFACES_SELFCHECK_WIDTH, SURFACES_LIFT_POLL_MS, SURFACES_LIFT_DELTA,',
      '\t\t\tSURFACES_INK_MAX_COLORS, SURFACES_PANEL_ALPHA_CAP,',
      '\t\t};',
    ].join('\n'),
  )
  assert.notEqual(instrumented, CLIENT_SOURCE, 'surfaces instrumentation point present')
  const dir = mkdtempSync(join(tmpdir(), 'tl-surfaces-'))
  const file = join(dir, 'client.mjs')
  writeFileSync(file, instrumented)
  const previousWindow = globalThis.window
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (spec) => { loaded = spec } } }
  try {
    await import(pathToFileURL(file).href + '?stamp=' + Date.now())
    const exportsObj = loaded.factory(() => {
      throw new Error('no imports expected')
    })
    return exportsObj.__surfaces ?? null
  } finally {
    globalThis.window = previousWindow
  }
})()

test('v2.7.0 default: a missing setting key falls back to off, stored explicit choices win', () => {
  assert.ok(surfacesProbe !== null, 'client must expose the surfaces pure functions')
  assert.match(CLIENT_SOURCE, /const LEGIBILITY_DEFAULTS = \{ enabled: false, threshold: 4\.5, boost: 0\.12 \};/, 'legibility default is off')
  assert.match(CLIENT_SOURCE, /return \{ v: SURFACES_VERSION, guard: "off"/, 'surfaces default guard is off')
  // No hidden migration: the stored explicit values are read verbatim by the normalizers.
  assert.match(CLIENT_SOURCE, /if \(typeof source\.enabled === "boolean"\) model\.enabled = source\.enabled;/, 'legibility.enabled is read, not rewritten')
  assert.match(CLIENT_SOURCE, /next\.guard = SURFACES_GUARDS\.indexOf\(raw\.guard\) >= 0 \? raw\.guard : next\.guard;/, 'surfaces.guard is read, not rewritten')
  assert.equal(surfacesProbe.normalizeSurfacesValue({ guard: 'auto' }).guard, 'auto', 'explicit auto survives an upgrade')
  assert.equal(surfacesProbe.normalizeSurfacesValue({ guard: 'strong' }).guard, 'strong', 'explicit strong survives an upgrade')
  assert.equal(surfacesProbe.normalizeSurfacesValue({ guard: 'off' }).guard, 'off')
})

// ---- v2.7.0: wallpaper-panel UX pass ----------------------------------------
test('v2.7.0 wallpaper panel: current wallpaper on the pick screen, one page of cards, keyboard-reachable file inputs', () => {
  // The pick view now carries the same two orientation lines the advanced view had.
  assert.match(CLIENT_SOURCE, /"data-tl-pick-info": ""/, 'pick view exposes the current-wallpaper/quality row')
  assert.match(CLIENT_SOURCE, /const pickInfoText =/, 'the row reuses currentTitle + qualityNote')
  // Management buttons (hide/favorite/mode slots) are advanced-only and must not
  // cover the pick thumbnail (WALLPAPER-UI.md:147).
  assert.match(CLIENT_SOURCE, /view === "advanced"\s*\n\s*\? React\.createElement\(\s*\n\s*React\.Fragment,/, 'card management is advanced-only')
  // Long lists render one page and grow on demand.
  assert.match(CLIENT_SOURCE, /const PANEL_LIST_PAGE = 48;/, 'one grid page is 48 cards')
  assert.match(CLIENT_SOURCE, /const shownItems = sortedItems\.slice\(0, listRenderCap\);/, 'the grid renders a slice, not the whole library')
  assert.match(CLIENT_SOURCE, /t\("lib\.list\.more", \{ n: remainingItems \}\)/, 'a show-more control exists')
  // File inputs stay focusable (visually hidden, not display:none).
  assert.equal((CLIENT_SOURCE.match(/className: "tl-wall-file-input"/g) ?? []).length, 2, 'upload and bundle import both use the sr-only input class')
  assert.ok(/type: "file"[\s\S]{0,240}?style: \{ display: "none" \}/.test(CLIENT_SOURCE) === false, 'no file input is removed from the focus order')
  // Filter/source state is exposed to assistive tech, not colour alone.
  assert.match(CLIENT_SOURCE, /"aria-pressed": sourceTab === value && composer === "none"/, 'source chips expose aria-pressed')
  assert.match(CLIENT_SOURCE, /"aria-pressed": view === value/, 'view switch exposes aria-pressed')
  // Async work started in the panel cannot apply after close.
  assert.match(CLIENT_SOURCE, /if \(aliveRef\.current !== true\) return;/, 'URL/frame async work checks the alive ref')
  // Stale list requests are cancelled.
  assert.match(CLIENT_SOURCE, /listWallpapers\(controller === null \? null : \{ signal: controller\.signal \}\)/, 'the list request is abortable')
})

test('v2.4.0 surfaces: the stored model normalizes to v1 (bad alpha -> null, bad guard -> off)', () => {
  assert.ok(surfacesProbe !== null, 'client must expose the surfaces pure functions')
  const defaults = surfacesProbe.tl5SurfacesDefaults()
  // v2.7.0: the shipped guard default is off (no automatic zone deepening on a
  // fresh install / missing key); explicit auto/strong values are still preserved.
  assert.deepEqual(defaults, { v: 1, guard: 'off', sidebar: { alpha: null }, workspace: { alpha: null } })
  assert.deepEqual(surfacesProbe.normalizeSurfacesValue(null), defaults)
  assert.deepEqual(surfacesProbe.normalizeSurfacesValue('nope'), defaults)
  const normalized = surfacesProbe.normalizeSurfacesValue({
    v: 9,
    guard: 'strong',
    sidebar: { alpha: 0.5 },
    workspace: { alpha: 'nope' },
    extra: true,
  })
  assert.equal(normalized.v, 1)
  assert.equal(normalized.guard, 'strong', 'an explicit strong guard survives normalization')
  assert.equal(normalized.sidebar.alpha, 0.5)
  assert.equal(normalized.workspace.alpha, null, 'a non-numeric alpha falls back to "follow wallpaper"')
  assert.equal('extra' in normalized, false)
  assert.equal(surfacesProbe.normalizeSurfacesValue({ sidebar: { alpha: 2 } }).sidebar.alpha, 1)
  assert.equal(surfacesProbe.normalizeSurfacesValue({ sidebar: { alpha: -3 } }).sidebar.alpha, 0)
  assert.equal(surfacesProbe.normalizeSurfacesValue({ guard: 'bogus' }).guard, 'off')
  assert.equal(surfacesProbe.normalizeSurfacesValue({ guard: 'auto' }).guard, 'auto', 'explicit auto is not overridden')
  assert.equal(surfacesProbe.normalizeSurfacesValue({ guard: 'off' }).guard, 'off')
  // repair: canonical input is left alone, anything else is rewritten
  assert.equal(surfacesProbe.repairSurfacesSetting(JSON.stringify(defaults)), null)
  assert.equal(surfacesProbe.repairSurfacesSetting('{oops'), JSON.stringify(defaults))
  assert.equal(
    surfacesProbe.repairSurfacesSetting(JSON.stringify({ guard: 'off', sidebar: { alpha: 0.4 } })),
    JSON.stringify({ v: 1, guard: 'off', sidebar: { alpha: 0.4 }, workspace: { alpha: null } }),
  )
})

test('v2.4.0 surfaces: caps, targets and the effective guard follow the documented table', () => {
  assert.equal(surfacesProbe.tl5SurfacesCap('sidebar', 'auto'), 0.62)
  assert.equal(surfacesProbe.tl5SurfacesCap('workspace', 'auto'), 0.58)
  assert.equal(surfacesProbe.tl5SurfacesCap('sidebar', 'strong'), 0.7)
  assert.equal(surfacesProbe.tl5SurfacesCap('workspace', 'strong'), 0.66)
  assert.equal(surfacesProbe.tl5SurfacesCap('panel', 'auto'), 1, 'v2.6.0: the panel fill-alpha solve may go opaque')
  assert.ok(surfacesProbe.tl5SurfacesCap('sidebar', 'strong') <= 0.72, 'never above the absolute ceiling')
  assert.equal(surfacesProbe.tl5SurfacesTarget('auto', 4.5), 4.5)
  assert.equal(surfacesProbe.tl5SurfacesTarget('strong', 4.5), 6)
  assert.equal(surfacesProbe.tl5SurfacesTarget('off', 4.5), 0)
  assert.equal(surfacesProbe.tl5SurfacesEffectiveGuard({ guard: 'strong' }, true), 'strong')
  assert.equal(surfacesProbe.tl5SurfacesEffectiveGuard({ guard: 'strong' }, false), 'off', 'the panel switch wins')
  assert.equal(surfacesProbe.tl5SurfacesEffectiveGuard({ guard: 'bogus' }, true), 'off', 'v2.7.0: unknown -> off')
  assert.equal(surfacesProbe.tl5SurfacesEffectiveGuard(null, true), 'off', 'v2.7.0: missing -> off')
})

test('v2.4.0 surfaces: the guard raises alpha toward the fill colour, never past the cap', () => {
  const lightFill = { r: 250, g: 252, b: 255 }
  const darkFill = { r: 9, g: 16, b: 28 }
  const darkInk = (() => {
    // relative luminance of the dark theme's #eaf3ff text
    const s = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
    return 0.2126 * s(234) + 0.7152 * s(243) + 0.0722 * s(255)
  })()
  // Light theme: a dark wallpaper needs more fill; the ratio grows with alpha.
  const low = surfacesProbe.surfacesZoneRatio(lightFill, { r: 30, g: 30, b: 30 }, 0.03, 0.1)
  const high = surfacesProbe.surfacesZoneRatio(lightFill, { r: 30, g: 30, b: 30 }, 0.03, 0.6)
  assert.ok(high > low, 'light: raising the fill alpha raises the ratio')
  // Dark theme: a bright wallpaper needs more fill.
  assert.ok(
    surfacesProbe.surfacesZoneRatio(darkFill, { r: 240, g: 240, b: 240 }, darkInk, 0.5) >
      surfacesProbe.surfacesZoneRatio(darkFill, { r: 240, g: 240, b: 240 }, darkInk, 0.1),
    'dark: raising the fill alpha raises the ratio',
  )
  const solved = surfacesProbe.surfacesSolveAlpha(darkFill, { r: 240, g: 240, b: 240 }, darkInk, 4.5, 0, 0.62)
  assert.ok(solved.met === true && solved.alpha <= 0.62)
  assert.ok(solved.ratio >= 4.5, 'the solved alpha reaches the target')
  assert.ok(
    surfacesProbe.surfacesZoneRatio(darkFill, { r: 240, g: 240, b: 240 }, darkInk, solved.alpha - 0.02) < 4.5,
    'the solved alpha is the minimum, not an arbitrary overshoot',
  )
  const impossible = surfacesProbe.surfacesSolveAlpha(darkFill, { r: 240, g: 240, b: 240 }, darkInk, 21, 0, 0.62)
  assert.equal(impossible.met, false, 'an impossible target reports met:false instead of faking it')
  assert.equal(impossible.alpha, 0.62, 'and it stops at the hard cap')
  assert.equal(surfacesProbe.surfacesClusterStats([]), null, 'an empty sample is invalid, not a fake PASS')
})

test('v2.6.0 B: the component guard ships ON with a per-surface calibration allowlist', () => {
  // v2.6.0 B2 (user-authorised decision-band gate): the guard is on, but only the
  // surfaces whose estimate passed the gate may take part. The allowlist is the switch
  // that keeps an uncalibrated surface from ever writing pixels.
  assert.match(CLIENT_SOURCE, /const SURFACES_COMPONENT_GUARD_ENABLED = true;/, 'the guard ships on after calibration')
  assert.match(CLIENT_SOURCE, /SURFACES_COMPONENT_GUARD_ENABLED !== true \|\| globalThis.__tlComponentGuardOff === true/, 'the evaluation honours the switch')
  assert.match(CLIENT_SOURCE, /const SURFACES_COMPONENT_READY = \{ composer: true, model: false, bubble: false, menu: true \};/, 'only the gated surfaces are allowed to solve')
  assert.ok(CLIENT_SOURCE.includes('阶段 B') && CLIENT_SOURCE.includes('不加设置键'), 'the switch and the no-new-setting rule are documented in the code')
})

test('v2.6.0 B: the glass solver handles translucent ink and never fakes met', () => {
  const fill = { r: 250, g: 252, b: 255 }
  const backdrop = { r: 30, g: 38, b: 48 }
  const ink = { r: 24, g: 30, b: 40, a: 1 }
  const solved = surfacesProbe.surfacesSolveGlassAlpha(fill, backdrop, ink, 5, 0.3, 1)
  assert.equal(solved.met, true, 'a reachable target is solved')
  assert.ok(solved.alpha > 0.3, 'the floor alpha was not enough')
  assert.ok(solved.ratio >= 5, 'the solved alpha reaches the target: ' + solved.ratio)
  const lower = surfacesProbe.surfacesSolveGlassAlpha(fill, backdrop, ink, 5, solved.alpha - 0.02, solved.alpha - 0.02)
  assert.ok(lower.ratio < 5, 'the solved alpha is the minimum: ' + lower.ratio)
  const flat = { r: 128, g: 128, b: 128 }
  const impossible = surfacesProbe.surfacesSolveGlassAlpha(flat, flat, { r: 128, g: 128, b: 128, a: 1 }, 5, 0.38, 1)
  assert.equal(impossible.met, false, 'a flat backdrop cannot reach the target')
  assert.equal(impossible.alpha, 1, 'and it reports the cap instead of pretending')
  // A translucent grey placeholder can never reach 5:1 on a light fill: the SOLVER must say so
  // instead of pretending a higher alpha fixed it (darkening a light fill lightens the text).
  const translucent = surfacesProbe.surfacesSolveGlassAlpha(fill, backdrop, { r: 24, g: 30, b: 40, a: 0.62 }, 5, 0.52, 1)
  assert.equal(translucent.met, false, 'translucent ink over a light fill is reported unreachable, not faked')
})

test('v2.6.0 B2: rendered-glyph mask statistics reproduce the probe 2%/55% clusters', () => {
  const levels = 64
  const mask = (total, share) => {
    const counts = new Array(levels + 1).fill(0)
    counts[levels] = Math.round(total * share)
    counts[0] = total - counts[levels]
    return counts
  }
  const total = 1000
  const black = { r: 0, g: 0, b: 0, a: 1 }
  const white = { r: 255, g: 255, b: 255 }
  // Light scheme, dark glyphs on white glass: the darkest 2% is the glyph core (pure ink).
  const light = surfacesProbe.surfacesMaskStats(mask(total, 0.2), black, white, false)
  assert.ok(Math.abs(light.text.r - 0) < 0.5, 'light text cluster is the ink core: ' + light.text.r)
  assert.ok(Math.abs(light.background.r - 255) < 0.5, 'light background cluster is the glass: ' + light.background.r)
  assert.ok(Math.abs(light.ratio - 21) < 0.2, 'black on white is 21:1: ' + light.ratio)
  // Dark scheme, light glyphs on a dark glass: the brightest 2% is the glyph core.
  const dark = surfacesProbe.surfacesMaskStats(mask(total, 0.2), { r: 255, g: 255, b: 255, a: 1 }, { r: 0, g: 0, b: 0 }, true)
  assert.ok(Math.abs(dark.text.r - 255) < 0.5, 'dark text cluster is the ink core: ' + dark.text.r)
  assert.ok(Math.abs(dark.background.r - 0) < 0.5, 'dark background cluster is the glass: ' + dark.background.r)
  // A sparse mask (2% of the rect in glyph core) still reports the core, not a diluted average.
  const sparse = surfacesProbe.surfacesMaskStats(mask(total, 0.02), black, white, false)
  assert.ok(Math.abs(sparse.text.r - 0) < 0.5, 'the 2% tail is the core even when the text is sparse')
})

test('v2.6.0 B2: the canvas coverage tail is gamma-corrected without touching the endpoints', () => {
  const levels = 64
  const counts = new Array(levels + 1).fill(0)
  counts[32] = 600 // half coverage
  counts[0] = 400
  const black = { r: 0, g: 0, b: 0, a: 1 }
  const white = { r: 255, g: 255, b: 255 }
  const stats = surfacesProbe.surfacesMaskStats(counts, black, white, false)
  // A plain 50% blend would report 127.5; gamma 0.9 pushes the mid coverage to 0.536,
  // i.e. a darker glyph core (the canvas tail is thinner than the DOM's).
  assert.ok(stats.text.r < 127.5, 'mid coverage is lifted by the gamma: ' + stats.text.r)
  assert.ok(stats.text.r > 90 && stats.text.r < 126, 'lift magnitude stays small: ' + stats.text.r)
  // Endpoints must not move: pure background stays pure, pure ink stays pure.
  const core = new Array(levels + 1).fill(0)
  core[levels] = 20
  core[0] = 980
  const pure = surfacesProbe.surfacesMaskStats(core, black, white, false)
  assert.ok(Math.abs(pure.text.r - 0) < 0.5, 'full coverage is untouched: ' + pure.text.r)
  assert.ok(Math.abs(pure.background.r - 255) < 0.5, 'empty coverage is untouched: ' + pure.background.r)
})

test('v2.6.0 B2: translucent placeholder ink is composited over the glass before the cluster split', () => {
  const levels = 64
  const counts = new Array(levels + 1).fill(0)
  counts[levels] = 400
  counts[0] = 600
  const bg = { r: 250, g: 252, b: 255 }
  const solid = surfacesProbe.surfacesMaskStats(counts, { r: 90, g: 98, b: 110, a: 1 }, bg, false)
  const translucent = surfacesProbe.surfacesMaskStats(counts, { r: 90, g: 98, b: 110, a: 0.55 }, bg, false)
  assert.ok(translucent.ratio < solid.ratio, 'a translucent glyph core is closer to the glass than an opaque one')
  // The glyph core colour is exactly ink*alpha + bg*(1-alpha).
  const expected = 0.55 * 90 + 0.45 * 250
  assert.ok(Math.abs(translucent.text.r - expected) < 0.6, 'composited core red: ' + translucent.text.r + ' vs ' + expected)
})

test('v2.6.0 B2: the component solver only touches below-threshold glass and never fakes met', () => {
  const levels = 64
  const counts = new Array(levels + 1).fill(0)
  counts[levels] = 300
  counts[0] = 700
  const sample = { ink: { r: 20, g: 26, b: 34, a: 1 }, mask: { counts }, backdrop: { r: 12, g: 18, b: 26 } }
  const fill = { r: 252, g: 253, b: 255 }
  const dark = false
  // A failing glass is deepened until the worst text clears threshold + margin.
  const solved = surfacesProbe.surfacesSolveComponentFill(fill, [sample], 4.5, 0.3, 1, dark)
  assert.equal(solved.changed, true, 'a below-threshold glass is raised')
  assert.ok(solved.afterRatio >= 5, 'the solved alpha reaches threshold + 0.5: ' + solved.afterRatio)
  assert.ok(solved.alpha > 0.3 && solved.alpha <= 1)
  // A glass that already passes the threshold is left untouched (R7: zero pixel diff).
  const passing = surfacesProbe.surfacesSolveComponentFill(fill, [sample], 4.5, 0.95, 1, dark)
  assert.equal(passing.changed, false, 'an already-legible glass is not darkened')
  assert.equal(passing.alpha, 0.95)
  // An unreachable text (ink == backdrop) must keep the shipped alpha and say so.
  const flat = { r: 128, g: 128, b: 128 }
  const stuckSample = { ink: { r: 128, g: 128, b: 128, a: 1 }, mask: { counts }, backdrop: flat }
  const stuck = surfacesProbe.surfacesSolveComponentFill(flat, [stuckSample], 4.5, 0.38, 1, dark)
  assert.equal(stuck.unreachable, true, 'a flat backdrop is reported unreachable')
  assert.equal(stuck.changed, false, 'an unreachable text is never "fixed" by darkening pixels')
  assert.equal(stuck.alpha, 0.38)
})

test('v2.6.0 B4: the component backdrop blur is read from the computed filter chain', () => {
  assert.equal(surfacesProbe.surfacesBackdropBlurPx('none'), 0)
  assert.equal(surfacesProbe.surfacesBackdropBlurPx(''), 0)
  assert.equal(surfacesProbe.surfacesBackdropBlurPx(undefined), 0)
  assert.equal(surfacesProbe.surfacesBackdropBlurPx('blur(14px) saturate(1.25)'), 14)
  assert.equal(surfacesProbe.surfacesBackdropBlurPx('url(#tl-glass-lens-filter) blur(22px) saturate(1.6) brightness(1) contrast(1.04)'), 22)
  assert.equal(surfacesProbe.surfacesBackdropBlurPx('blur(3.5px)'), 3.5)
  // Largest wins when a lens filter adds its own blur; a huge value is clamped.
  assert.equal(surfacesProbe.surfacesBackdropBlurPx('blur(2px) blur(18px)'), 18)
  assert.equal(surfacesProbe.surfacesBackdropBlurPx('blur(999px)'), surfacesProbe.SURFACES_BLUR_MAX_PX)
  assert.equal(surfacesProbe.surfacesBackdropBlurPx('brightness(1.2)'), 0)
})

test('v2.6.0 B4: the component background uses the blurred neighbour 55% cluster, not the local mean', () => {
  // A hard vertical edge: left half dark, right half bright. The probe's 55% background
  // over a rect hugging the edge sees the neighbour through the glass blur.
  const width = 40
  const height = 10
  const grid = new Float32Array(width * height * 3)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = x < width / 2 ? 20 : 220
      const index = (y * width + x) * 3
      grid[index] = value
      grid[index + 1] = value
      grid[index + 2] = value
    }
  }
  const darkBox = { x0: 8, y0: 0, x1: 16, y1: height }
  assert.ok(Math.abs(surfacesProbe.surfacesBlurredBackgroundCluster(grid, width, height, 0, 0, darkBox, true).r - 20) < 1e-6)
  const blurred = surfacesProbe.surfacesBlurredBackgroundCluster(grid, width, height, 3, 3, darkBox, true)
  assert.ok(blurred.r > 20, 'blur pulls the bright neighbour into the dark rect: ' + blurred.r)
  assert.ok(blurred.r < 60, 'but the cluster is still on the dark side: ' + blurred.r)
  // Light scheme takes the brightest 55%: a rect on the bright side is pulled down by the
  // dark neighbour, but stays on the bright side.
  const lightBox = { x0: 24, y0: 0, x1: 32, y1: height }
  assert.ok(Math.abs(surfacesProbe.surfacesBlurredBackgroundCluster(grid, width, height, 0, 0, lightBox, false).r - 220) < 1e-6)
  const lightBlurred = surfacesProbe.surfacesBlurredBackgroundCluster(grid, width, height, 3, 3, lightBox, false)
  assert.ok(lightBlurred.r < 220 && lightBlurred.r > 150, 'bright-side cluster is pulled toward the edge: ' + lightBlurred.r)
  // Uniform area: blur is a no-op.
  const flat = new Float32Array(width * height * 3).fill(128)
  assert.ok(Math.abs(surfacesProbe.surfacesBlurredBackgroundCluster(flat, width, height, 4, 4, darkBox, true).r - 128) < 0.5)
  // An empty box never invents a colour.
  assert.equal(surfacesProbe.surfacesBlurredBackgroundCluster(grid, width, height, 2, 2, { x0: 10, y0: 10, x1: 10, y1: 10 }, true), null)
})

test('v2.6.0 C1: the live glass colour filters are parsed and applied in CSS order', () => {
  const live = surfacesProbe.surfacesBackdropFilter('url("#tl-glass-lens-filter") blur(18px) saturate(1.6) brightness(0.92) contrast(1.04)')
  assert.equal(live.blur, 18)
  assert.equal(live.saturate, 1.6)
  assert.equal(live.brightness, 0.92)
  assert.equal(live.contrast, 1.04)
  assert.equal(surfacesProbe.surfacesFilterHasColor(live), true)
  const neutral = surfacesProbe.surfacesBackdropFilter('blur(14px)')
  assert.deepEqual(neutral, { blur: 14, saturate: 1, brightness: 1, contrast: 1 })
  assert.equal(surfacesProbe.surfacesFilterHasColor(neutral), false)
  // Percentage factors are normalized to CSS factors.
  const pct = surfacesProbe.surfacesBackdropFilter('brightness(92%) saturate(150%) contrast(50%)')
  assert.equal(pct.brightness, 0.92)
  assert.equal(pct.saturate, 1.5)
  assert.equal(pct.contrast, 0.5)
  // Saturate 0 is grayscale; brightness halves; contrast(2) pushes 63/255 to 0.
  const grey = surfacesProbe.surfacesApplyColorFilter({ r: 255, g: 0, b: 0 }, { blur: 0, saturate: 0, brightness: 1, contrast: 1 })
  assert.ok(Math.abs(grey.r - grey.g) < 1e-6 && Math.abs(grey.g - grey.b) < 1e-6, 'saturate(0) is grayscale')
  const half = surfacesProbe.surfacesApplyColorFilter({ r: 200, g: 100, b: 50 }, { blur: 0, saturate: 1, brightness: 0.5, contrast: 1 })
  assert.equal(half.r, 100)
  assert.equal(half.g, 50)
  const highContrast = surfacesProbe.surfacesApplyColorFilter({ r: 63, g: 63, b: 63 }, { blur: 0, saturate: 1, brightness: 1, contrast: 2 })
  assert.ok(Math.abs(highContrast.r - 0) < 1e-6, 'contrast(2) pushes 0.247 to 0: ' + highContrast.r)
  // The cluster path applies the filter too (red -> grayscale).
  const width = 20
  const height = 6
  const red = new Float32Array(width * height * 3)
  for (let index = 0; index < red.length; index += 3) {
    red[index] = 255
  }
  const cluster = surfacesProbe.surfacesBlurredBackgroundCluster(red, width, height, 0, 0, { x0: 0, y0: 0, x1: width, y1: height }, true, {
    blur: 0,
    saturate: 0,
    brightness: 1,
    contrast: 1,
  })
  assert.ok(Math.abs(cluster.r - cluster.g) < 1e-6 && Math.abs(cluster.g - cluster.b) < 1e-6, 'the cluster honours saturate(0)')
})

test('v2.6.0 B4/C1: the composer path feeds the ::before filter into its backdrop sample', () => {
  assert.match(CLIENT_SOURCE, /const backdropFilter = cachedFilter !== null && cachedFilter !== undefined \? cachedFilter : componentBackdropFilter\(element\);/)
  assert.match(CLIENT_SOURCE, /getComputedStyle\(element, "::before"\)/)
  assert.match(CLIENT_SOURCE, /componentWallpaperAt\(frame, veil, dark, \{ left, top, right, bottom \}, backdropFilter\)/)
  assert.match(CLIENT_SOURCE, /surfacesBackdropFilter\(style\.backdropFilter/)
  assert.match(CLIENT_SOURCE, /surfacesApplyColorFilter\(/)
  // The shipped blur tokens the model has to honour (off 12/14px, live 22/18px).
  assert.match(CLIENT_SOURCE, /--tl-glass-blur: 12px;/)
  assert.match(CLIENT_SOURCE, /--tl-glass-blur: 14px;/)
  assert.match(CLIENT_SOURCE, /--tl-glass-blur-live: 22px;/)
  assert.match(CLIENT_SOURCE, /--tl-glass-blur-live: 18px;/)
})

test('v2.4.0 surfaces: the decision table covers auto/strong/off, hysteresis and null alpha', () => {
  const fill = { r: 250, g: 252, b: 255 }
  const sample = { r: 96, g: 96, b: 96 }
  const ink = 0.02
  const decide = (patch) =>
    surfacesProbe.surfacesDecideZone({
      zone: 'sidebar',
      guard: 'auto',
      threshold: 4.5,
      dark: false,
      userAlpha: null,
      baseAlpha: 0.8,
      fill,
      sample,
      inkLuminance: ink,
      boosted: false,
      cap: 0.62,
      ...patch,
    })
  // null alpha = follow the formula: nothing is written when the formula already passes.
  const pass = decide({ baseAlpha: 0.98 })
  assert.equal(pass.overridden, false, 'a passing formula writes no inline alpha')
  assert.equal(pass.appliedAlpha, 0.98)
  assert.equal(pass.boosted, false)
  // a failing formula is deepened.
  const raised = decide({ baseAlpha: 0.1 })
  assert.equal(raised.boosted, true)
  assert.equal(raised.overridden, true)
  assert.ok(raised.appliedAlpha > 0.1 && raised.appliedAlpha <= 0.62)
  // hysteresis: inside the band a boosted zone stays boosted, clear above it releases.
  const insideBand = decide({ baseAlpha: 0.1, boosted: true, threshold: 4.5 })
  const target = 4.5
  const bandEntry = decide({ baseAlpha: 0.1, threshold: target })
  assert.equal(bandEntry.boosted, true)
  assert.equal(insideBand.boosted, true, 'a boosted zone does not flicker at the threshold')
  // guard off: never intervene, even with boosted=true.
  const off = decide({ baseAlpha: 0.05, guard: 'off', boosted: true })
  assert.equal(off.boosted, false, 'guard off releases the zone')
  assert.equal(off.overridden, false, 'guard off keeps the formula value')
  assert.equal(off.target, 0)
  // strong: the same zone is deepened further than auto.
  const strong = decide({ baseAlpha: 0.05, guard: 'strong' })
  const auto = decide({ baseAlpha: 0.05 })
  assert.ok(strong.appliedAlpha >= auto.appliedAlpha, 'strong never asks for less than auto')
  assert.equal(strong.target, 6)
  // an explicit user alpha is honoured even when it already passes.
  const manual = decide({ userAlpha: 0.3, baseAlpha: 0.1 })
  assert.equal(manual.overridden, true)
  assert.ok(manual.appliedAlpha >= 0.3)
  assert.equal(manual.ratio >= 4.5, true)
  // the cap wins over a very low floor.
  const capped = decide({ baseAlpha: 0, threshold: 7, guard: 'strong' })
  assert.ok(capped.appliedAlpha <= 0.7)
})

// ---- v2.6.0: readability floor (A1-A9) ------------------------------------
// The v2.6.0 acceptance turns the model's own numbers into a gate, so the pure
// measurement chain (geometry, veil, ink statistics, solver) is covered here.

test('v2.6.0 A2: wallpaperSourceRect maps a cover crop with the focal point to source pixels', () => {
  const rect = surfacesProbe.wallpaperSourceRect({
    mediaW: 1600,
    mediaH: 900,
    view: { w: 1280, h: 900 },
    fit: 'cover',
    focalX: 38,
    focalY: 50,
    crop: { w: 1, h: 1, x: 0, y: 0 },
  })
  assert.ok(rect !== null, 'a 16:9 cover image in a 16:10 viewport is valid')
  // scale = 1 (height-fit), so the visible window is 1280x900 source pixels; focal 38%
  // moves the window 121.6 px into the image (all values must be within 1 source px).
  assert.ok(Math.abs(rect.x - 121.6) <= 1, 'focal 38% offsets the window: ' + rect.x)
  assert.ok(Math.abs(rect.y - 0) <= 1)
  assert.ok(Math.abs(rect.w - 1280) <= 1)
  assert.ok(Math.abs(rect.h - 900) <= 1)
  assert.ok(rect.x >= 0 && rect.x + rect.w <= 1600, 'the source rect stays inside the media')
})

test('v2.6.0 A2: wallpaperSourceRect handles crop windows, contain letterbox and fill', () => {
  // crop window = 50% at (25%, 25%): the element box is 2560x1800, cover scale 2.
  const cropped = surfacesProbe.wallpaperSourceRect({
    mediaW: 1600,
    mediaH: 900,
    view: { w: 1280, h: 900 },
    fit: 'cover',
    focalX: 50,
    focalY: 50,
    crop: { w: 0.5, h: 0.5, x: 0.25, y: 0.25 },
  })
  assert.ok(cropped !== null)
  assert.ok(Math.abs(cropped.x - 480) <= 1, 'crop window x: ' + cropped.x)
  assert.ok(Math.abs(cropped.y - 225) <= 1, 'crop window y: ' + cropped.y)
  assert.ok(Math.abs(cropped.w - 640) <= 1 && Math.abs(cropped.h - 450) <= 1)
  // contain cannot fill a wider viewport: the letterbox is not wallpaper -> null.
  assert.equal(
    surfacesProbe.wallpaperSourceRect({ mediaW: 1200, mediaH: 900, view: { w: 1280, h: 900 }, fit: 'contain', focalX: 50, focalY: 50 }),
    null,
  )
  const contained = surfacesProbe.wallpaperSourceRect({ mediaW: 1200, mediaH: 900, view: { w: 1200, h: 900 }, fit: 'contain', focalX: 50, focalY: 50 })
  assert.ok(contained !== null && Math.abs(contained.w - 1200) <= 1, 'contain with no letterbox is sampled')
  const filled = surfacesProbe.wallpaperSourceRect({ mediaW: 800, mediaH: 600, view: { w: 1600, h: 600 }, fit: 'fill', focalX: 50, focalY: 50 })
  assert.ok(filled !== null && Math.abs(filled.w - 800) <= 1 && Math.abs(filled.h - 600) <= 1, 'fill maps per axis')
  // 1920x1080 video in 1280x900: cover scale 0.8333 -> 1536x1080 source window.
  const video = surfacesProbe.wallpaperSourceRect({ mediaW: 1920, mediaH: 1080, view: { w: 1280, h: 900 }, fit: 'cover', focalX: 50, focalY: 50 })
  assert.ok(video !== null && Math.abs(video.w - 1536) <= 1 && Math.abs(video.h - 1080) <= 1)
  assert.equal(surfacesProbe.wallpaperSourceRect({ mediaW: 0, mediaH: 900, view: { w: 1280, h: 900 } }), null, 'invalid input never invents a rect')
  assert.equal(surfacesProbe.wallpaperSourceRect(null), null)
})

test('v2.6.0 A3: the veil is evaluated per position and matches the two CSS layers', () => {
  const centre = surfacesProbe.surfacesVeilOverlay(0.5, 0.52, false, 0, 0)
  assert.ok(centre.a > 0.1 && centre.a < 0.17, 'centre effective alpha = radial over linear: ' + centre.a.toFixed(3))
  const rail = surfacesProbe.surfacesVeilOverlay(0.09, 0.5, false, 0, 0)
  assert.ok(rail.a < centre.a, 'the left-edge 晨雾 is weaker than the centre (A3.1)')
  const dense = surfacesProbe.surfacesVeilOverlay(0.5, 0.52, false, 1, 0)
  assert.ok(dense.a > centre.a + 0.2, 'day-lift 1 raises 晨雾')
  const night = surfacesProbe.surfacesVeilOverlay(0.5, 0.1, true, 0, 1)
  assert.ok(night.a > 0.3 && night.a < 0.34, 'night veil 0.30 + the blue band: ' + night.a.toFixed(3))
  const top = surfacesProbe.surfacesVeilOverlay(0.5, 0, true, 0, 1)
  assert.ok(top.a > night.a, 'the blue band is strongest at the very top')
  const noNight = surfacesProbe.surfacesVeilOverlay(0.5, 1, true, 0, 0)
  assert.ok(Math.abs(noNight.a - 0.3) < 0.005, 'bottom edge: the shipped gradient only, no night veil')
  assert.equal(surfacesProbe.surfacesVeilOverlay.length, 5, 'the model has no fog-scale input (A3 option 1)')
})

test('v2.6.0 A3: compositing the veil is identity at alpha 0 and monotone in the base', () => {
  const base = { r: 100, g: 120, b: 140 }
  assert.deepEqual(surfacesProbe.surfacesCompositePixel(base, { r: 0, g: 0, b: 0, a: 0 }), base, 'alpha 0 is the identity')
  const black = surfacesProbe.surfacesCompositePixel({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255, a: 0.3 })
  const white = surfacesProbe.surfacesCompositePixel({ r: 255, g: 255, b: 255 }, { r: 255, g: 255, b: 255, a: 0.3 })
  assert.ok(black.r < white.r, 'a darker base stays darker under the same veil')
  assert.ok(Math.abs(black.r - 76.5) < 0.6, '0.3 white over black is 76.5: ' + black.r.toFixed(2))
  // two layers stack top-over-bottom into one effective overlay.
  const stacked = surfacesProbe.surfacesStackOverlay({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 0.5 })
  assert.ok(Math.abs(stacked.a - 0.75) < 1e-9, 'top over bottom: 0.5 + 0.5*(1-0.5) = 0.75')
  assert.ok(Math.abs(stacked.r - 85) < 1, 'the effective colour is premultiplied: ' + stacked.r.toFixed(2))
})

test('v2.6.0 A4/A9: region stats split the decision cluster from the probe background', () => {
  const pixels = []
  for (let index = 0; index < 92; index += 1) pixels.push([20, 20, 20])
  for (let index = 0; index < 8; index += 1) pixels.push([240, 240, 240])
  const dark = surfacesProbe.surfacesScreenStats(pixels, true)
  assert.equal(dark.pixels, 100)
  assert.ok(Math.abs(dark.worst.r - 240) < 1, 'dark theme: the brightest 8% is the risk')
  assert.ok(Math.abs(dark.background.r - 20) < 1, 'dark theme background is the dark 55%')
  const light = surfacesProbe.surfacesScreenStats(pixels, false)
  assert.ok(Math.abs(light.worst.r - 20) < 1, 'light theme: the darkest 8% is the risk')
  assert.ok(light.background.r > 40 && light.background.r < 70, 'light background = the bright 55% (8 bright + 47 dark): ' + light.background.r.toFixed(1))
  assert.equal(surfacesProbe.surfacesScreenStats([], true), null, 'an empty sample is invalid, not a fake PASS')
  assert.equal(surfacesProbe.surfacesClusterStats([]), null)
})

test('v2.6.0 A1: auto is no longer gated by theme or night-lift', () => {
  const light = surfacesProbe.surfacesDecideZone({
    zone: 'workspace',
    guard: 'auto',
    threshold: 4.5,
    dark: false,
    userAlpha: null,
    baseAlpha: 0,
    fill: { r: 250, g: 252, b: 255 },
    sample: { r: 40, g: 40, b: 40 },
    background: { r: 40, g: 40, b: 40 },
    inkLuminance: 0.03,
    boosted: false,
    cap: 0.58,
  })
  assert.equal(light.boosted, true, 'old gate: auto never participated in the light theme; now it does')
  assert.equal(light.target, 4.5, 'R1: the auto target is still the user threshold')
  assert.equal(light.solveTarget, 5, 'the solver adds the 0.5 safety margin')
  const dark = surfacesProbe.surfacesDecideZone({
    zone: 'workspace',
    guard: 'auto',
    threshold: 4.5,
    dark: true,
    userAlpha: null,
    baseAlpha: 0,
    fill: { r: 6, g: 12, b: 22 },
    sample: { r: 150, g: 150, b: 150 },
    background: { r: 150, g: 150, b: 150 },
    inkLuminance: 0.86,
    boosted: false,
    cap: 0.58,
  })
  assert.equal(dark.boosted, true, 'old gate: dark theme needed night-lift >= 0.999; mid wallpapers now participate')
  const strong = surfacesProbe.surfacesDecideZone({
    zone: 'sidebar',
    guard: 'strong',
    threshold: 4.5,
    dark: false,
    userAlpha: null,
    baseAlpha: 0,
    fill: { r: 250, g: 252, b: 255 },
    sample: { r: 40, g: 40, b: 40 },
    background: { r: 40, g: 40, b: 40 },
    inkLuminance: 0.03,
    boosted: false,
    cap: 0.7,
  })
  assert.equal(strong.target, 6, 'R1: strong keeps its own target (threshold + 1.5)')
  assert.equal(strong.solveTarget, 6.5, 'strong uses the same margin on top of its target')
})

test('v2.7.0: guard off (and an unknown guard) never writes a zone alpha', () => {
  for (const guard of ['off', 'bogus', undefined]) {
    const off = surfacesProbe.surfacesDecideZone({
      zone: 'workspace',
      guard,
      threshold: 4.5,
      dark: true,
      userAlpha: null,
      baseAlpha: 0,
      fill: { r: 6, g: 12, b: 22 },
      sample: { r: 240, g: 240, b: 240 },
      background: { r: 240, g: 240, b: 240 },
      inkLuminance: 0.86,
      boosted: false,
      cap: 0.58,
    })
    assert.equal(off.target, 0, 'off means no target: no automatic deepening (' + String(guard) + ')')
    assert.equal(off.boosted, false, 'off never boosts (' + String(guard) + ')')
    assert.equal(off.overridden, false, 'off never writes an inline alpha (' + String(guard) + ')')
    assert.equal(off.appliedAlpha, 0, 'the formula value (transparent) is left untouched (' + String(guard) + ')')
    assert.equal(off.decisionMet, true, 'off is reported as "not intervening", not as a failed measurement')
  }
  // An explicit user alpha is still honoured while the guard is off.
  const manual = surfacesProbe.surfacesDecideZone({
    zone: 'workspace',
    guard: 'off',
    threshold: 4.5,
    dark: true,
    userAlpha: 0.4,
    baseAlpha: 0,
    fill: { r: 6, g: 12, b: 22 },
    sample: { r: 240, g: 240, b: 240 },
    background: { r: 240, g: 240, b: 240 },
    inkLuminance: 0.86,
    boosted: false,
    cap: 0.58,
  })
  assert.equal(manual.overridden, true, 'an explicit depth is user data, not a guard decision')
  assert.equal(manual.appliedAlpha, 0.4)
  assert.equal(manual.boosted, false, 'off still never auto-deepens on top of the manual value')
})

test('v2.6.0 A7: the solve lands in [target, target + 1.0] — margin, never overshoot', () => {
  const samples = [30, 60, 90, 120, 150, 180, 210, 240].map((value) => ({ r: value, g: value, b: value }))
  const fills = { light: { r: 250, g: 252, b: 255 }, dark: { r: 9, g: 16, b: 28 } }
  const inks = { light: 0.03, dark: 0.86 }
  let checked = 0
  for (const guard of ['auto', 'strong']) {
    for (const theme of ['light', 'dark']) {
      const dark = theme === 'dark'
      for (const zone of ['sidebar', 'workspace']) {
        const cap = surfacesProbe.tl5SurfacesCap(zone, guard)
        for (const sample of samples) {
          // shipped light rail formula; dark zones start transparent
          const baseAlpha = dark ? 0 : 0.8
          const decision = surfacesProbe.surfacesDecideZone({
            zone,
            guard,
            threshold: 4.5,
            dark,
            userAlpha: null,
            baseAlpha,
            fill: fills[theme],
            sample,
            background: sample,
            inkLuminance: inks[theme],
            boosted: false,
            cap,
          })
          if (decision.boosted !== true) continue
          checked += 1
          const atCap = decision.appliedAlpha >= decision.cap - 1e-6
          const inBand = decision.ratio >= decision.target - 1e-6 && decision.ratio <= decision.target + 1 + 1e-6
          const exception = atCap === true && decision.decisionMet === false
          assert.ok(
            inBand === true || exception === true,
            guard + '/' + zone + '/' + theme + ' sample ' + sample.r + ': ratio ' + decision.ratio + ' target ' + decision.target + ' alpha ' + decision.appliedAlpha + ' cap ' + decision.cap,
          )
        }
      }
    }
  }
  assert.ok(checked >= 8, 'the grid actually exercised the solver (' + checked + ' boosts)')
})

test('v2.6.0 A7: an explicit user alpha is the documented exception, not an overshoot bug', () => {
  const decision = surfacesProbe.surfacesDecideZone({
    zone: 'sidebar',
    guard: 'auto',
    threshold: 4.5,
    dark: false,
    userAlpha: 0.6,
    baseAlpha: 0.1,
    fill: { r: 250, g: 252, b: 255 },
    sample: { r: 180, g: 180, b: 180 },
    background: { r: 180, g: 180, b: 180 },
    inkLuminance: 0.03,
    boosted: false,
    cap: 0.62,
  })
  assert.equal(decision.overridden, true, 'a manual alpha is written')
  assert.ok(decision.appliedAlpha >= 0.6, 'the manual value is never silently lowered')
})

test('v2.6.0 A9: the decision uses the adverse ink while the report uses the probe-comparable ink', () => {
  const decision = surfacesProbe.surfacesDecideZone({
    zone: 'sidebar',
    guard: 'auto',
    threshold: 4.5,
    dark: false,
    userAlpha: null,
    baseAlpha: 0.8,
    fill: { r: 250, g: 252, b: 255 },
    sample: { r: 120, g: 120, b: 120 },
    background: { r: 120, g: 120, b: 120 },
    inkLuminance: 0.18,
    displayInkLuminance: 0.02,
    boosted: false,
    cap: 0.62,
  })
  assert.ok(decision.ratio < decision.screenRatio, 'the adverse ink makes the conservative number lower')
  assert.ok(Math.abs(decision.screenRatio - decision.ratio) > 1, 'the two numbers answer different questions and must not be conflated')
})

test('v2.6.0 A4/R7: no pixel budget is spent where the screen already passes and the cap cannot help', () => {
  // The light rail's shipped formula (0.80 + 0.20 * day-lift at day-lift 1 = 1.0)
  // already sits at/above the guard cap. Here the secondary (lightest) text is just
  // under the threshold, but the primary/probe number is 12:1+: boosting cannot change
  // a pixel except by adding a text shadow, which R7 forbids on a passing screen.
  const decision = surfacesProbe.surfacesDecideZone({
    zone: 'sidebar',
    guard: 'auto',
    threshold: 4.5,
    dark: false,
    userAlpha: null,
    baseAlpha: 0.9,
    fill: { r: 252, g: 253, b: 255 },
    sample: { r: 90, g: 90, b: 90 },
    background: { r: 150, g: 150, b: 150 },
    inkLuminance: 0.18,
    displayInkLuminance: 0.02,
    boosted: false,
    cap: 0.62,
  })
  assert.equal(decision.boosted, false, 'an unattainable boost is not faked')
  assert.equal(decision.unreachable, true, 'the decision records that the cap cannot reach the target')
  assert.equal(decision.met, true, 'the screen口径 number does pass')
  assert.equal(decision.appliedAlpha, 0.9, 'no inline alpha replaced the formula value')
  assert.equal(decision.overridden, false, 'nothing is written to the DOM')
  assert.equal(decision.secondaryBelow, true, 'the secondary-text gap stays visible as a diagnostic')
})

test('v2.6.0 A9: the reported number predicts the probe glyph core, not the ideal CSS ink', () => {
  const fill = { r: 252, g: 253, b: 255 }
  const background = { r: 150, g: 150, b: 150 }
  const ideal = surfacesProbe.surfacesZoneRatio(fill, background, 0.02, 0.9)
  const predicted = surfacesProbe.surfacesGlyphRatio(fill, background, 0.02, 0.9, false, 'sidebar')
  assert.ok(predicted < ideal, 'the probe measures antialiased glyph cores, so it is lower than the ideal ink ratio')
  assert.ok(predicted > 1, 'the predicted value is still a real contrast ratio')
  // Calibration anchors from the v2.6.0-session matrix (light-dark sidebar measured 6.50:1).
  const lightDarkSidebar = surfacesProbe.surfacesGlyphRatio({ r: 252, g: 253, b: 255 }, { r: 0, g: 0, b: 0 }, 0.014, 1, false, 'sidebar')
  assert.ok(Math.abs(lightDarkSidebar - 6.5) <= 0.1, 'light theme sidebar anchor: ' + lightDarkSidebar.toFixed(2))
  // Calibration ranges: dark ≈0.54-0.72, light sidebar ≈0.90, light workspace grows with the background.
  assert.ok(surfacesProbe.surfacesGlyphDilution(true, 'sidebar', 0.05) >= 0.54)
  assert.ok(surfacesProbe.surfacesGlyphDilution(true, 'sidebar', 0.05) <= 0.72)
  assert.equal(surfacesProbe.surfacesGlyphDilution(false, 'sidebar', 0.5), 0.902)
  assert.ok(
    surfacesProbe.surfacesGlyphDilution(false, 'workspace', 0.9) > surfacesProbe.surfacesGlyphDilution(false, 'workspace', 0.2),
    'a brighter background means less relative antialias dilution',
  )
})

test('v2.6.0 A9.3: the wallpaper 2% tail explains the light-trees vs light-bright residual', () => {
  // v2.6.0-a9on2 (clean 50-shot matrix) anchors: both are light workspace, same body ink
  // and alpha, but the probe's 2% text cluster is pulled down by the dark tree texture in
  // one scene and not in the other. The tail-aware model must move the dilution in the
  // right direction (and stay inside the old 0.72–0.88 clamp).
  const treesBg = 0.8713 // composite background luminance (fill over 55% cluster)
  const treesTail = 0.0093 // darkest 2% of the trees wallpaper
  const brightBg = 0.945
  const brightTail = 0.69 // no dark texture in the bright wallpaper
  const treesD = surfacesProbe.surfacesGlyphDilution(false, 'workspace', treesBg, treesTail)
  const brightD = surfacesProbe.surfacesGlyphDilution(false, 'workspace', brightBg, brightTail)
  assert.ok(treesD > surfacesProbe.surfacesGlyphDilution(false, 'workspace', treesBg), 'a dark wallpaper tail must dilute less (darker text cluster)')
  assert.ok(brightD < surfacesProbe.surfacesGlyphDilution(false, 'workspace', brightBg), 'a bright wallpaper tail must not add the same dilution')
  assert.ok(treesD >= 0.72 && treesD <= 0.88 && brightD >= 0.72 && brightD <= 0.88, 'the calibrated tail model stays inside the shipped clamp')
  // The tail must only affect the workspace; the sidebar calibration is frozen.
  assert.equal(
    surfacesProbe.surfacesGlyphDilution(false, 'sidebar', 0.5, 0.01),
    surfacesProbe.surfacesGlyphDilution(false, 'sidebar', 0.5),
    'sidebar calibration is unchanged by the workspace tail term',
  )
})

test('v2.6.0 A9.4: overlay text moves only the reported cluster, in the probe direction', () => {
  // Light workspace: a typed composer line adds ~737 glyph pixels of pure dark ink.
  const light = surfacesProbe.surfacesOverlayTextLuminance({
    textLuminance: 0.165,
    dark: false,
    rectArea: 900000,
    typed: { glyphPixels: 737, inkLuminance: 0.014 },
  })
  assert.ok(light.textLuminance < 0.165, 'light overlay text darkens the cluster')
  assert.ok(light.applied.typed !== undefined, 'typed overlay is recorded')
  // Dark workspace: the same typed line is bright and raises the brightest cluster.
  const dark = surfacesProbe.surfacesOverlayTextLuminance({
    textLuminance: 0.555,
    dark: true,
    rectArea: 900000,
    typed: { glyphPixels: 737, inkLuminance: 0.888 },
  })
  assert.ok(dark.textLuminance > 0.555, 'dark overlay text brightens the cluster')
  // No overlay: byte-identical input, empty applied.
  const none = surfacesProbe.surfacesOverlayTextLuminance({ textLuminance: 0.13, dark: false, rectArea: 900000 })
  assert.equal(none.textLuminance, 0.13)
  assert.deepEqual(none.applied, {})
  // An overlay that is not more extreme than the cluster must not move it.
  const inert = surfacesProbe.surfacesOverlayTextLuminance({
    textLuminance: 0.13,
    dark: false,
    rectArea: 900000,
    menu: { glyphPixels: 1637, inkLuminance: 0.2 },
  })
  assert.equal(inert.textLuminance, 0.13)
  assert.deepEqual(inert.applied, {})
  // v2.8.0: the menu/dark coefficient was jointly recalibrated on the 0.2.2-rc.5 and
  // 0.3.0-rc.2 clean matrices (DSH 0.3.0's model menu changed the brightest cluster).
  const menuDark = surfacesProbe.surfacesOverlayTextLuminance({
    textLuminance: 0.554,
    dark: true,
    rectArea: 900000,
    menu: { glyphPixels: 1632, inkLuminance: 0.888 },
  })
  assert.equal(menuDark.applied.menu.k, 1.26, 'dark menu overlay uses the jointly recalibrated coefficient')
  const menuLight = surfacesProbe.surfacesOverlayTextLuminance({
    textLuminance: 0.165,
    dark: false,
    rectArea: 900000,
    menu: { glyphPixels: 1632, inkLuminance: 0.014 },
  })
  assert.equal(menuLight.applied.menu.k, 1.83, 'light menu overlay coefficient is unchanged')
})

test('v2.6.0 A9.3: the stats expose the same-side 2% wallpaper cluster used by the model', () => {
  // 100 pixels: two dark (the 2% tail) + 98 bright. Light theme takes the darkest 2%.
  const pixels = []
  for (let index = 0; index < 2; index += 1) pixels.push([40, 40, 40])
  for (let index = 0; index < 98; index += 1) pixels.push([240, 240, 240])
  const stats = surfacesProbe.surfacesScreenStats(pixels, false)
  assert.ok(stats !== null && stats.probeTail !== undefined, 'stats carry probeTail')
  assert.equal(Math.round(stats.probeTail.r), 40, 'light theme probeTail is the darkest 2% mean')
  assert.equal(Math.round(stats.probeTail.g), 40)
  assert.equal(Math.round(stats.probeTail.b), 40)
  // Dark theme takes the brightest 2%.
  const darkStats = surfacesProbe.surfacesScreenStats(pixels, true)
  assert.equal(Math.round(darkStats.probeTail.r), 240, 'dark theme probeTail is the brightest 2% mean')
})

test('v2.6.0 A9: the probe emulation takes the same extreme tail the pixel probe takes', () => {
  // Uniform dark background (luma ~0.05), one bright text colour covering a large area:
  // the extreme-top 2% must be glyph cores, the opposite 55% must be the background.
  const bins = { counts: [], r: [], g: [], b: [] }
  for (let index = 0; index < 256; index += 1) {
    bins.counts.push(0)
    bins.r.push(0)
    bins.g.push(0)
    bins.b.push(0)
  }
  const darkLuma = 0.05
  const darkBin = Math.min(255, Math.floor(darkLuma * 256))
  bins.counts[darkBin] = 10000
  bins.r[darkBin] = 40 * 10000
  bins.g[darkBin] = 40 * 10000
  bins.b[darkBin] = 40 * 10000
  const dense = surfacesProbe.surfacesProbeEmulation({
    dark: true,
    fill: { r: 0, g: 0, b: 0 },
    alpha: 0,
    rectArea: 100000,
    bins,
    textEntries: [{ luma: 0.9, areaEm: 50000 }], // generous glyph area -> text tail is the core
    areaEm: 50000,
  })
  assert.ok(dense !== null, 'the emulation returns a result for a valid histogram')
  assert.ok(dense.textFraction > 0.02, 'dense text fills the 2% tail: ' + dense.textFraction)
  assert.ok(dense.textLuminance > 0.6, 'the text tail is the glyph core: ' + dense.textLuminance)
  assert.ok(dense.ratio > 5, 'dense bright text on a dark background reads as high contrast: ' + dense.ratio)
  // Sparse text: the 2% tail is dominated by the background itself -> ratio collapses to ~1.
  const sparse = surfacesProbe.surfacesProbeEmulation({
    dark: true,
    fill: { r: 0, g: 0, b: 0 },
    alpha: 0,
    rectArea: 100000,
    bins,
    textEntries: [{ luma: 0.9, areaEm: 5 }],
    areaEm: 5,
  })
  assert.ok(sparse.textFraction < 0.02, 'sparse text does not fill the tail: ' + sparse.textFraction)
  assert.ok(sparse.ratio < 1.5, 'sparse text on a flat dark background is not a readable screen: ' + sparse.ratio)
  assert.equal(surfacesProbe.surfacesProbeEmulation({ dark: true, bins: { counts: [] } }), null, 'empty histograms are invalid')
})

test('v2.6.0 A9: the published snapshot mirrors zones/panel and carries the budget evidence', () => {
  assert.match(CLIENT_SOURCE, /zones: status\.zones,/, 'the referee reads model.zones at the top level')
  assert.match(CLIENT_SOURCE, /panel: status\.panel,/, 'the panel snapshot is mirrored too')
  assert.match(CLIENT_SOURCE, /perf: \{[\s\S]{0,120}ms: Math\.round\(elapsed \* 100\) \/ 100/, 'per-evaluation ms is recorded (A2.5)')
  assert.match(CLIENT_SOURCE, /inkNodes: \(zones\.sidebar\?\.inkNodes \?\? 0\)/, 'ink node count is recorded (A2.5)')
  assert.match(CLIENT_SOURCE, /secondaryBelow:/, 'the secondary-text diagnostic reaches the snapshot')
})

test('v2.6.0 A8: the panel reports the composited contrast and the opaque fiction is gone', () => {
  const fill = { r: 10, g: 18, b: 32 }
  const sample = { r: 235, g: 235, b: 235 }
  const ink = 0.86
  const solved = surfacesProbe.surfacesSolveAlpha(fill, sample, ink, 5, 0.96, 1)
  const composite = surfacesProbe.surfacesZoneRatio(fill, sample, ink, solved.alpha)
  assert.ok(Math.abs(solved.ratio - composite) < 0.01, 'the reported ratio is the real composite')
  const opaque = surfacesProbe.surfacesZoneRatio(fill, fill, ink, 1)
  assert.ok(composite < opaque, 'the opaque assumption would have reported a much higher number (' + opaque.toFixed(1) + ' vs ' + composite.toFixed(1) + ')')
  assert.ok(/\bboostFillFor\s*\(/.test(CLIENT_SOURCE) === false, 'the opaque tint helper is gone')
  assert.ok(CLIENT_SOURCE.includes('--tl-panel-fill: var(--tl-legibility-solid)') === false, 'the reverse-bomb token override is gone')
  assert.ok(CLIENT_SOURCE.includes('--tl-wall-tint: var(--tl-legibility-solid)') === false, 'the panel fill is not rewritten')
  assert.match(CLIENT_SOURCE, /panelBoostFor\(sample, inkLuminance, panelTarget, colors\.fill\.a, dark\)/, 'the panel runs the shared fill-alpha solve')
  assert.match(CLIENT_SOURCE, /const SURFACES_PANEL_ALPHA_CAP = 1;/, 'panel cap is its own definition')
})

test('v2.6.0 A5/A3: a missing host clears its zone, and the fog-budget coupling is gone', () => {
  assert.match(
    CLIENT_SOURCE,
    /if \(host === null\) \{[\s\S]{0,400}?surfaceBoosted\[zone\] = false;[\s\S]{0,200}?applyZoneAlpha\(zone, null\);/,
    'the host-missing branch clears the zone state (A5)',
  )
  assert.ok(!/setProperty\("--tl-surf-fog-scale"/.test(CLIENT_SOURCE), 'the guard no longer writes a global fog scale')
  assert.ok(!/--tl-surf-fog-scale\s*:/.test(CLIENT_SOURCE), 'the CSS no longer declares the fog scale')
  assert.ok(CLIENT_SOURCE.includes('surfacesFogSample') === false, 'the centre-strength fog model is gone')
  assert.match(CLIENT_SOURCE, /surfacesVeilOverlay\(/, 'the positional veil model drives the sampler')
})

test('v2.6.0 A6: the wallpaper poll is 4 s, gated and disposed with the module', () => {
  assert.match(CLIENT_SOURCE, /const SURFACES_LIFT_POLL_MS = 4000;/)
  assert.match(CLIENT_SOURCE, /window\.setInterval\(liftTick, SURFACES_LIFT_POLL_MS\)/)
  assert.match(CLIENT_SOURCE, /if \(document\.hidden === true\) return;/, 'hidden pages do not resample')
  assert.match(CLIENT_SOURCE, /data-tl-lowpower[\s\S]{0,80}data-tl-render-tier/, 'low power / 15 fps skip the cadence')
  assert.match(CLIENT_SOURCE, /window\.clearInterval\(liftPoll\)/, 'the disposer clears the interval')
  assert.match(CLIENT_SOURCE, /SURFACES_LIFT_DELTA = 0\.03/)
  assert.match(CLIENT_SOURCE, /typeof appearanceApplyLift === "function"/, 'lift is recomputed through the appearance sampler')
})

test('v2.6.0 A2.5: sampling resolution and the diagnostics budget line are in the product', () => {
  assert.match(CLIENT_SOURCE, /const SURFACES_SAMPLE_WIDTH = 320;/)
  assert.match(CLIENT_SOURCE, /const SURFACES_SAMPLE_HEIGHT = 180;/)
  assert.match(CLIENT_SOURCE, /const SURFACES_SELFCHECK_WIDTH = 320;/)
  assert.match(CLIENT_SOURCE, /canvas\.width = SURFACES_SAMPLE_WIDTH;/)
  assert.match(CLIENT_SOURCE, /inkNodes,/)
  assert.match(CLIENT_SOURCE, /ms: Math\.round\(elapsed \* 100\) \/ 100/)
  assert.ok(CLIENT_SOURCE.includes('canvas.width = 64;') === false, 'the 64x36 sampling layer is gone')
  assert.match(CLIENT_SOURCE, /inkCaches = \{ sidebar: \{ key: "", host: null, value: null \}, workspace: \{ key: "", host: null, value: null \} \}/, 'each zone keeps its own ink cache, so the two zones do not evict each other')
  assert.match(CLIENT_SOURCE, /cache\.key = key;\n\s*cache\.host = host;/, 'ink sampling is cached by (theme, font-size, wallpaper id, dom size)')
})

test('v2.6.0 A9.1: the lab ships three high-frequency wallpapers at 16:9 and 4:3 plus the model recorder', () => {
  const smoke = readFileSync(new URL('../tools/smoke-dsh.mjs', import.meta.url), 'utf8')
  for (const family of ['hf-clouds', 'hf-horizon', 'hf-trees']) {
    assert.ok(smoke.includes(family), 'high-frequency wallpaper family present: ' + family)
  }
  assert.ok(smoke.includes('1600') && smoke.includes('1200'), '16:9 and 4:3 sources')
  assert.ok(smoke.includes('surfaces-dom.json'), 'the model snapshot + zone-rect recorder is wired')
  assert.ok(smoke.includes('matrix-scope'), 'the fast hf lab scope exists')
})

await testAsync('v2.6.0 A9.2: the model-vs-probe referee compares on the same rect and fails closed', async () => {
  const referee = await import('../tools/model-vs-probe.mjs')
  assert.equal(typeof referee.compareRegion, 'function', 'the referee exports a pure comparison')
  assert.deepEqual(referee.compareRegion({ modelRatio: 5, probeRatio: 5, tolerance: 0.2 }), { deviation: 0, pass: true })
  assert.equal(referee.compareRegion({ modelRatio: 5.4, probeRatio: 5, tolerance: 0.2 }).pass, false, 'a 0.4 deviation fails the gate')
  assert.deepEqual(
    referee.rectToAbsolute({ x: 0.02, y: 0.1, w: 0.16, h: 0.2 }, { w: 1280, h: 900 }),
    { x: 25.6, y: 90, w: 204.8, h: 180 },
    'normalized rects map to the same pixels the model sampled',
  )
  assert.equal(referee.rectToAbsolute({ x: -1, y: 0, w: 0.1, h: 0.1 }, { w: 1000, h: 1000 }), null, 'an off-viewport rect is invalid')
  assert.equal(existsSync(new URL('../tools/model-vs-probe.mjs', import.meta.url)), true)
})

test('v2.4.0 presets: recipe v3 accepts an optional surfaces section and still reads v1/v2', () => {
  assert.ok(typeof surfacesProbe.readTl5RecipeObject === 'function', 'recipe reader must be reachable')
  const read = surfacesProbe.readTl5RecipeObject
  // v3 with only the new section: a shareable recipe in its own right.
  const v3 = read({
    format: 'tianlight-preset',
    version: 3,
    surfaces: { v: 1, guard: 'strong', sidebar: { alpha: 0.58 }, workspace: { alpha: 0.54 } },
  })
  assert.ok(v3 !== null && v3.count === 1, 'the surfaces section alone is a valid v3 recipe')
  // v1/v2 keep importing exactly as before.
  const v2 = read({ format: 'tianlight-recipe', version: 2, glass: 1, layers: { version: 2, slots: [] } })
  assert.ok(v2 !== null && v2.count === 2, 'a v2 recipe still counts its old sections')
  const v1 = read({ format: 'tianlight-preset', version: 1 })
  assert.equal(v1, null, 'an empty recipe is still refused')
  // a version above the supported range is refused instead of half-applied.
  assert.equal(read({ format: 'tianlight-preset', version: 4, surfaces: { guard: 'off' } }), null)
  // a foreign format is refused.
  assert.equal(read({ format: 'other-format', version: 3, surfaces: { guard: 'off' } }), null)
})

test('v2.4.0 presets: the factory recipe validates the surfaces fields key by key', () => {
  const shipped = JSON.parse(readFileSync(new URL('../presets/bright-wallpaper-dark.json', import.meta.url), 'utf8'))
  assert.equal(shipped.format, 'tianlight-preset')
  assert.equal(shipped.version, 3)
  assert.deepEqual(shipped.surfaces, { v: 1, guard: 'strong', sidebar: { alpha: 0.58 }, workspace: { alpha: 0.54 } })
  // the curated copy in CURATED_PRESETS must match the shipped file.
  assert.match(CLIENT_SOURCE, /id: "bright-wallpaper-dark"/, 'the curated preset list carries the factory recipe')
  assert.match(CLIENT_SOURCE, /surfaces: \{ v: 1, guard: "strong", sidebar: \{ alpha: 0\.58 \}, workspace: \{ alpha: 0\.54 \} \}/)
  // the apply path only copies an enum guard and a numeric-or-null alpha.
  assert.match(CLIENT_SOURCE, /SURFACES_GUARDS\.indexOf\(value\.surfaces\.guard\) >= 0/)
  assert.match(CLIENT_SOURCE, /entry\.alpha !== null && Number\.isFinite\(entry\.alpha\) === false/)
  // the export path writes the section.
  assert.match(CLIENT_SOURCE, /recipe\.surfaces = surfacesController\.read\(\)/)
  // v3 is accepted, v4 is not.
  assert.match(CLIENT_SOURCE, /version < 1 \|\| version > 3/)
})


// ---- v2.0.1: persistent user data (see lib/host-paths.js header for the DSH evidence) ----
test('v2.0.1 persistent data root is <DSH profile dir>/tianlight', () => {
  const profileDir = join(tmpdir(), 'tl-profile-test')
  assert.equal(dataRootForProfile(profileDir), join(profileDir, 'tianlight'))
  assert.equal(dataRootForProfile('   '), null)
  assert.equal(dataRootForProfile(null), null)
})

test('v2.0.1 migration copies legacy data once, keeps the originals and records it', () => {
  const root = mkdtempSync(join(tmpdir(), 'tl-migrate-'))
  const legacyRoot = join(root, 'legacy')
  mkdirSync(join(legacyRoot, 'state'), { recursive: true })
  writeFileSync(join(legacyRoot, 'state', 'settings.json'), '{"schemaVersion":5}', 'utf8')
  mkdirSync(join(legacyRoot, 'assets', 'uploads'), { recursive: true })
  writeFileSync(join(legacyRoot, 'assets', 'uploads', 'a.png'), 'png', 'utf8')
  writeFileSync(join(legacyRoot, 'we-roots.json'), '[]', 'utf8')
  const legacy = {
    state: join(legacyRoot, 'state'),
    uploads: join(legacyRoot, 'assets', 'uploads'),
    derived: join(legacyRoot, 'assets', 'derived'),
    rootsFile: join(legacyRoot, 'we-roots.json'),
  }
  const targetRoot = join(root, 'data')
  const target = {
    state: join(targetRoot, 'state'),
    uploads: join(targetRoot, 'uploads'),
    derived: join(targetRoot, 'derived'),
    rootsFile: join(targetRoot, 'we-roots.json'),
  }
  const first = migrateLegacyHostData({ root: targetRoot, legacy, target })
  assert.ok(first !== null, 'a persistent root must produce a migration result')
  assert.equal(first.actions.length, 3, 'state + uploads + we-roots.json are copied')
  assert.equal(readFileSync(join(targetRoot, 'state', 'settings.json'), 'utf8'), '{"schemaVersion":5}')
  assert.ok(existsSync(join(targetRoot, 'uploads', 'a.png')), 'uploaded wallpaper copied')
  assert.ok(existsSync(join(targetRoot, 'we-roots.json')), 'we-roots.json copied')
  // The legacy files are the downgrade path: they must stay untouched.
  assert.ok(existsSync(join(legacyRoot, 'state', 'settings.json')), 'legacy settings kept')
  assert.ok(existsSync(join(legacyRoot, 'assets', 'uploads', 'a.png')), 'legacy uploads kept')
  const record = JSON.parse(readFileSync(join(targetRoot, 'migration.json'), 'utf8'))
  assert.equal(record.schema, 1)
  assert.equal(record.actions.length, 3)
  // Second startup: destinations exist, so nothing is copied or overwritten again.
  const second = migrateLegacyHostData({ root: targetRoot, legacy, target })
  assert.deepEqual(second.actions, [])
  rmSync(root, { recursive: true, force: true })
})

// ---- v2.0.1: exact build fingerprint + install verification ----
const sha256Text = (text) => createHash('sha256').update(text).digest('hex')

test('v2.0.1 fingerprint identifies the exact running build', () => {
  const fingerprint = buildFingerprint({ hostApi: '2' })
  assert.equal(fingerprint.version, PKG_VERSION)
  assert.match(fingerprint.clientSha256, /^[0-9a-f]{64}$/)
  assert.equal(fingerprint.clientShort, fingerprint.clientSha256.slice(0, 12))
  assert.equal(fingerprint.hostApi, '2')
  assert.ok(['local-link', 'tarball', 'git', 'registry', 'unknown'].includes(fingerprint.installMethod))
  assert.ok(fingerprint.commit === null || /^[0-9a-f]{40,64}$/i.test(fingerprint.commit))
  const line = formatFingerprintLine(fingerprint)
  assert.ok(line.includes(PKG_VERSION), 'line carries the version')
  assert.ok(line.includes('HOST_API 2'), 'line carries HOST_API')
  assert.ok(line.includes(fingerprint.clientShort), 'line carries the client sha prefix')
})

test('v2.0.1 install-method classification covers link/tarball/git/registry', () => {
  assert.equal(classifyInstallSpec('link:D:/plugins/x'), 'local-link')
  assert.equal(classifyInstallSpec('workspace:*'), 'local-link')
  assert.equal(classifyInstallSpec('file:./x.tgz'), 'tarball')
  assert.equal(classifyInstallSpec('https://github.com/o/r/releases/download/v1/x.tgz'), 'tarball')
  assert.equal(classifyInstallSpec('git+https://github.com/o/r.git#main'), 'git')
  assert.equal(classifyInstallSpec('github:o/r'), 'git')
  assert.equal(classifyInstallSpec('^2.0.1'), 'registry')
  assert.equal(classifyInstallSpec('2.0.1'), 'registry')
  assert.equal(classifyInstallSpec(''), 'unknown')
})

test('v2.0.1 verify-install says 完全一致 on match and lists differences otherwise', () => {
  const root = mkdtempSync(join(tmpdir(), 'tl-verify-install-'))
  const installDir = join(root, 'install')
  mkdirSync(join(installDir, 'lib'), { recursive: true })
  writeFileSync(join(installDir, 'package.json'), '{"version":"2.0.1"}')
  writeFileSync(join(installDir, 'lib', 'client.js'), 'client-bytes')
  const sumsFile = join(root, 'SHA256SUMS.txt')
  writeFileSync(
    sumsFile,
    [
      sha256Text('{"version":"2.0.1"}') + '  package.json',
      sha256Text('client-bytes') + '  lib/client.js',
      '0'.repeat(64) + '  dsh-client-ui-skin-tianlight.tgz',
      '',
    ].join('\n'),
  )
  const clean = verifyInstall(installDir, sumsFile)
  assert.equal(clean.ok, true, 'a matching install is complete')
  assert.equal(clean.matched, 2)
  assert.equal(clean.skippedAssets, 1, 'the release .tgz line is not an installed file')
  writeFileSync(join(installDir, 'lib', 'client.js'), 'tampered')
  mkdirSync(join(installDir, 'state'), { recursive: true })
  writeFileSync(join(installDir, 'state', 'settings.json'), '{}')
  writeFileSync(join(installDir, 'extra.txt'), 'unexpected')
  const dirty = verifyInstall(installDir, sumsFile)
  assert.equal(dirty.ok, false)
  assert.equal(dirty.mismatched.length, 1)
  assert.equal(dirty.extra.includes('extra.txt'), true, 'unexpected package files are reported')
  assert.equal(dirty.extra.includes('state/settings.json'), false, 'runtime user data is ignored')
  rmSync(root, { recursive: true, force: true })
})


// ---- v2.0.3: one-command installer (bin/installer.mjs) ------------------------
const installerProfile = () => ({
  name: 'dsh-profile-desktop',
  private: true,
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
  dependencies: {},
})

test('installer: DSH home resolves --dsh-home, then DSH_HOME, then ~/.dsh', () => {
  // resolve(), not join(): on Windows a rooted path gains the current drive letter
  assert.equal(tlInstaller.resolveDshHome({ dshHome: '/x/home', env: { DSH_HOME: '/y' }, home: '/h' }), resolve('/x/home'))
  assert.equal(tlInstaller.resolveDshHome({ env: { DSH_HOME: '/y' }, home: '/h' }), resolve('/y'))
  assert.equal(tlInstaller.resolveDshHome({ env: {}, home: '/h' }), join('/h', '.dsh'))
})

test('installer: profile choice prefers --profile, then desktop, then the only profile', () => {
  assert.deepEqual(tlInstaller.pickProfile(['desktop', 'web'], 'web'), { ok: true, profile: 'web' })
  assert.equal(tlInstaller.pickProfile(['desktop'], 'nope').reason, 'profile-missing')
  assert.deepEqual(tlInstaller.pickProfile(['desktop', 'web']), { ok: true, profile: 'desktop' })
  assert.deepEqual(tlInstaller.pickProfile(['web']), { ok: true, profile: 'web' })
  assert.equal(tlInstaller.pickProfile(['a', 'b']).reason, 'profile-ambiguous')
  assert.equal(tlInstaller.pickProfile([]).reason, 'no-profiles')
})

test('installer: install plan registers an exact version once and unregisters legacy names', () => {
  const manifest = installerProfile()
  manifest.dsh.profile.bundles.push('@dsh-external/dsh-client-ui-skin-tianlight', '@local/dsh-enable-tianlight')
  manifest.dependencies['@dsh-external/dsh-client-ui-skin-tianlight'] = 'link:D:/dev/tianlight'
  manifest.dependencies['@local/dsh-enable-tianlight'] = 'link:D:/dev/enable'
  const snapshot = JSON.stringify(manifest)
  const plan = tlInstaller.planInstall(manifest, '2.0.3')
  assert.equal(plan.ok, true)
  assert.equal(JSON.stringify(manifest), snapshot, 'the input manifest is not mutated')
  assert.deepEqual(plan.manifest.dependencies, { 'dsh-client-ui-skin-tianlight': '2.0.3' })
  assert.deepEqual(plan.manifest.dsh.profile.bundles, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-client-ui-skin-tianlight'])
  const again = tlInstaller.planInstall(plan.manifest, '2.0.3')
  assert.equal(again.changes.length, 0, 'a second run is a no-op')
  assert.equal(tlInstaller.planInstall({ name: 'x' }, '2.0.3').reason, 'not-a-profile', 'base bundles are never guessed')
})

test('installer: uninstall plan removes current and legacy registrations only', () => {
  const manifest = tlInstaller.planInstall(installerProfile(), '2.0.3').manifest
  manifest.dependencies.other = '1.0.0'
  const plan = tlInstaller.planUninstall(manifest)
  assert.deepEqual(plan.manifest.dependencies, { other: '1.0.0' })
  assert.deepEqual(plan.manifest.dsh.profile.bundles, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'])
})

test('installer: patch scan reports a disabled row and a hand-inserted row, nothing else', () => {
  const text = [
    '# comment',
    '- id: agent-default-model',
    '  config:',
    '    disabled: true',
    "- id: 'ui-skin-tianlight'",
    '  disabled: true',
    '- insert:',
    '    - id: ui-skin-tianlight',
    "      name: 'dsh-client-ui-skin-tianlight'",
    '',
  ].join('\r\n')
  assert.deepEqual(tlInstaller.scanPatchText(text), ['disabled', 'manual-insert'])
  assert.deepEqual(tlInstaller.scanPatchText('- id: ui-skin-tianlight\n  disabled: false\n'), [])
})

test('installer: DSH process detection matches the process name, never its own command line', () => {
  assert.equal(tlInstaller.tasklistHasDsh('"DeepSeek Harness.exe","4242","Console","1","300,000 K"\r\n'), true)
  assert.equal(tlInstaller.tasklistHasDsh('"node.exe","1","Console","1","1 K"\r\n"cmd.exe","2"'), false)
  assert.equal(tlInstaller.psHasDsh('  77 /Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness\n'), true)
  assert.equal(tlInstaller.psHasDsh('  77 node\n  78 npm exec\n'), false)
  assert.equal(tlInstaller.psHasDsh('  77 DeepSeek Harness\n', [77]), false, 'own pids are ignored')
})

test('installer: install swaps files in, parks the previous copy, never follows a dev link', () => {
  const root = mkdtempSync(join(tmpdir(), 'tl-installer-'))
  const src = join(root, 'pkg')
  mkdirSync(join(src, 'lib'), { recursive: true })
  writeFileSync(join(src, 'package.json'), JSON.stringify({ name: 'dsh-client-ui-skin-tianlight', version: '2.0.3', private: true, files: ['lib', 'missing.txt'] }))
  writeFileSync(join(src, 'lib', 'client.js'), 'v2.0.3 client')
  const profile = join(root, 'profiles', 'desktop')
  const target = join(profile, 'node_modules', 'dsh-client-ui-skin-tianlight')
  mkdirSync(join(target, 'lib'), { recursive: true })
  writeFileSync(join(target, 'package.json'), JSON.stringify({ name: 'dsh-client-ui-skin-tianlight', version: '2.0.2' }))
  writeFileSync(join(target, 'lib', 'client.js'), 'v2.0.2 client')
  mkdirSync(join(profile, 'tianlight', 'state'), { recursive: true })
  writeFileSync(join(profile, 'tianlight', 'state', 'settings.json'), JSON.stringify({ revision: 7 }))
  writeFileSync(join(profile, 'package.json'), JSON.stringify(installerProfile()))

  const entries = tlInstaller.packageEntries(src)
  assert.deepEqual(entries, ['package.json', 'lib'], 'only existing published entries are copied')
  assert.equal(tlInstaller.countFiles(src, entries), 2)
  const backup = tlInstaller.makeBackupDir(profile)
  assert.equal(existsSync(join(backup, 'package.json')), true, 'the profile manifest is backed up')
  const result = tlInstaller.installFiles({ srcRoot: src, profileDir: profile, backupDir: backup, entries })
  assert.equal(result.previous.kind, 'dir')
  assert.equal(readFileSync(join(target, 'lib', 'client.js'), 'utf8'), 'v2.0.3 client')
  assert.equal(readFileSync(join(backup, 'previous-package', 'lib', 'client.js'), 'utf8'), 'v2.0.2 client', 'old copy kept for rollback')
  assert.equal(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).private, undefined, 'installed manifest drops private')
  assert.deepEqual(tlInstaller.compareTrees(src, target, entries), [])
  writeFileSync(join(target, 'lib', 'client.js'), 'tampered')
  assert.deepEqual(tlInstaller.compareTrees(src, target, entries), [{ path: 'lib/client.js', problem: 'differs' }])

  // a `link:` development install: only the link goes away, the linked tree is untouched
  const dev = join(root, 'dev-tree')
  mkdirSync(dev, { recursive: true })
  writeFileSync(join(dev, 'keep.txt'), 'source')
  rmSync(target, { recursive: true, force: true })
  symlinkSync(dev, target, process.platform === 'win32' ? 'junction' : 'dir')
  assert.equal(tlInstaller.inspectInstalled(profile).kind, 'link')
  tlInstaller.installFiles({ srcRoot: src, profileDir: profile, backupDir: tlInstaller.makeBackupDir(profile), entries })
  assert.equal(readFileSync(join(dev, 'keep.txt'), 'utf8'), 'source', 'linked development tree is never touched')
  assert.equal(tlInstaller.inspectInstalled(profile).kind, 'dir')

  // a link that ended up inside a backup folder is unlinked by pruning, never descended into
  const staleBackup = join(profile, '.tianlight-installer', 'backups', '0000-stale-link')
  mkdirSync(staleBackup, { recursive: true })
  symlinkSync(dev, join(staleBackup, 'previous-package'), process.platform === 'win32' ? 'junction' : 'dir')
  tlInstaller.pruneBackups(profile, 0)
  assert.equal(readFileSync(join(dev, 'keep.txt'), 'utf8'), 'source', 'pruning never deletes through a link')
  assert.equal(existsSync(staleBackup), false)

  // uninstall keeps user data; backups are pruned to the newest three
  tlInstaller.removeInstalledFiles({ profileDir: profile, backupDir: tlInstaller.makeBackupDir(profile) })
  assert.equal(tlInstaller.inspectInstalled(profile).kind, 'missing')
  assert.equal(tlInstaller.inspectUserData(profile).revision, 7, 'user data survives uninstall')
  for (let i = 0; i < 3; i += 1) mkdirSync(join(profile, '.tianlight-installer', 'backups', `0000-extra-${i}`), { recursive: true })
  tlInstaller.pruneBackups(profile)
  assert.equal(readdirSync(join(profile, '.tianlight-installer', 'backups')).length, 3)
  rmSync(root, { recursive: true, force: true })
})

test('installer: a Windows junction reported as a plain directory is still a link', () => {
  // Node 24 on Windows: lstat(junction).isSymbolicLink() === false and isDirectory() === true,
  // so detection must not rely on isSymbolicLink(); the real path decides.
  const dirStat = { isSymbolicLink: () => false, isDirectory: () => true }
  // linkTargetOf() builds its expected path with the host's own join()/dirname(), so the
  // fixture must speak the host's separators too — otherwise only the separator differs
  // and a plain directory looks like a link on Windows.
  const pkgPath = join('/p', 'node_modules', 'x')
  const devPath = join('/dev', 'tianlight')
  const realDir = { lstat: () => dirStat, realpath: (p) => p, platform: 'win32' }
  assert.equal(tlInstaller.linkTargetOf(pkgPath, realDir), null, 'a real directory is not a link')
  const junction = { lstat: () => dirStat, realpath: (p) => (p === pkgPath ? devPath : p), platform: 'win32' }
  assert.equal(tlInstaller.linkTargetOf(pkgPath, junction), devPath, 'a directory whose real path is elsewhere is a link')
  const caseOnly = { lstat: () => dirStat, realpath: (p) => p.toLowerCase(), platform: 'win32' }
  assert.equal(tlInstaller.linkTargetOf(pkgPath.toUpperCase(), caseOnly), null, 'Windows path case differences are not links')
})

test('installer: the package exposes the CLI as its npx bin and ships it', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(manifest.bin?.['dsh-client-ui-skin-tianlight'], 'bin/cli.mjs')
  assert.equal(manifest.files.includes('bin'), true)
  const cli = readFileSync(new URL('../bin/cli.mjs', import.meta.url), 'utf8')
  assert.equal(cli.startsWith('#!/usr/bin/env node'), true, 'npm needs the shebang to build the bin shim')
  assert.equal(/cordis\.patch\.yml['"]?\s*,\s*['"]?utf8|writeFileSync\([^)]*cordis/.test(cli), false, 'the CLI never writes cordis.patch.yml')
})


// ---- v2.0.4 security regressions (v2.0.3 acceptance report H1/M1/M2/M3) -------
test('v2.0.4 M1: an SVG event handler hidden behind a quoted ">" is rejected', () => {
  const ns = 'xmlns="http://www.w3.org/2000/svg"'
  const verdict = (body) => isSafeSvgBuffer(Buffer.from(`<svg ${ns}>${body}</svg>`))
  assert.equal(verdict('<image href="#x" alt=">" onload="alert(1)"/>').ok, false, 'quoted > before onload')
  assert.equal(verdict("<image href='#x' alt='>' onload='alert(1)'/>").ok, false, 'single-quoted variant')
  assert.equal(verdict('<g a=">"><script>alert(1)</script></g>').ok, false, 'quoted > before a script element')
  assert.equal(verdict('<rect width="1" height="1" fill="#fff"/><text>a &gt; b</text>').ok, true, 'a passive SVG still passes')
})

test('v2.0.4 M2: project/upload paths refuse a junction or symlink that leads outside the root', () => {
  const root = mkdtempSync(join(tmpdir(), 'tl-realpath-'))
  const project = join(root, 'project')
  const outside = join(root, 'outside')
  mkdirSync(project, { recursive: true })
  mkdirSync(outside, { recursive: true })
  writeFileSync(join(project, 'project.json'), JSON.stringify({ type: 'web', file: 'index.html' }))
  writeFileSync(join(project, 'index.html'), '<html></html>')
  writeFileSync(join(outside, 'secret.png'), 'TOP-SECRET-OUTSIDE')
  symlinkSync(outside, join(project, 'linkdir'), process.platform === 'win32' ? 'junction' : 'dir')
  assert.equal(realPathInside(project, join(project, 'index.html')), true)
  assert.equal(realPathInside(project, join(project, 'linkdir', 'secret.png')), false)
  assert.equal(webProjectFilePath(project, ['linkdir', 'secret.png']), null, 'web-project route')
  assert.equal(sceneFilePath(project, ['linkdir', 'secret.png']), null, 'scene-project route')
  assert.notEqual(webProjectFilePath(project, ['index.html']), null, 'real files inside still resolve')
  assert.equal(safeJoin(project, 'linkdir'), null, 'safeJoin follows the link before trusting it')
  assert.notEqual(safeJoin(project, 'index.html'), null)
  assert.notEqual(safeJoin(project, 'not-yet-created.png'), null, 'a new upload target is still allowed')
  rmSync(root, { recursive: true, force: true })
})

await testAsync('v2.0.4 M3: the host enforces its own per-minute and per-day pet-chat budget', async () => {
  const { service, calls } = fakeLlmService()
  let clock = Date.parse('2026-11-13T10:00:00')
  const runtime = createPetChat({ perMinute: 3, perDay: 5, now: () => clock })
  const ctx = petChatContext(service)
  for (let i = 0; i < 3; i += 1) assert.equal((await callPetChat(runtime.handle, ctx)).status, 200)
  const limited = await callPetChat(runtime.handle, ctx)
  assert.equal(limited.status, 429)
  assert.deepEqual(limited.bodyJson(), { ok: false, code: 'rate-limit' })
  assert.equal(calls.stream.length, 3, 'a refused call never reaches the model')
  clock += 61000
  for (let i = 0; i < 2; i += 1) assert.equal((await callPetChat(runtime.handle, ctx)).status, 200)
  clock += 61000
  assert.equal((await callPetChat(runtime.handle, ctx)).status, 429, 'the day budget is spent')
  clock += 24 * 3600 * 1000
  assert.equal((await callPetChat(runtime.handle, ctx)).status, 200, 'a new local day resets the budget')
  assert.equal(PET_CHAT_HOST_PER_MINUTE >= 6 && PET_CHAT_HOST_PER_DAY >= 132, true, 'host ceiling stays above what the UI can spend')
})

test('v2.0.4 H2: DSH peers are optional so npx never installs the DSH tree', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  for (const name of Object.keys(manifest.peerDependencies)) {
    assert.equal(manifest.peerDependenciesMeta?.[name]?.optional, true, name + ' is an optional peer')
  }
})

test('v2.0.4 L1: a failed install leaves no staging copy behind; stale ones are cleaned', () => {
  const root = mkdtempSync(join(tmpdir(), 'tl-staging-'))
  const src = join(root, 'pkg')
  mkdirSync(join(src, 'lib'), { recursive: true })
  writeFileSync(join(src, 'package.json'), JSON.stringify({ name: 'dsh-client-ui-skin-tianlight', version: '2.0.4', files: ['lib'] }))
  writeFileSync(join(src, 'lib', 'client.js'), 'new')
  const profile = join(root, 'profiles', 'desktop')
  const modules = join(profile, 'node_modules')
  mkdirSync(join(modules, tlInstaller.STAGING_PREFIX + '99999', 'lib'), { recursive: true })
  writeFileSync(join(profile, 'package.json'), JSON.stringify(installerProfile()))
  const entries = tlInstaller.packageEntries(src)
  // a backup dir that cannot receive the parked package makes the swap fail
  mkdirSync(join(modules, 'dsh-client-ui-skin-tianlight'), { recursive: true })
  writeFileSync(join(modules, 'dsh-client-ui-skin-tianlight', 'package.json'), '{"version":"2.0.3"}')
  const badBackup = join(root, 'missing', 'deeper')
  assert.throws(() => tlInstaller.installFiles({ srcRoot: src, profileDir: profile, backupDir: badBackup, entries }))
  const leftovers = readdirSync(modules).filter((name) => name.startsWith(tlInstaller.STAGING_PREFIX))
  assert.deepEqual(leftovers, [], 'stale and failed staging copies are gone')
  assert.equal(readFileSync(join(modules, 'dsh-client-ui-skin-tianlight', 'package.json'), 'utf8'), '{"version":"2.0.3"}', 'the old copy stays in place')
  assert.equal(tlInstaller.isUncPath('\\\\server\\share'), true)
  assert.equal(tlInstaller.isUncPath('//server/share'), true)
  assert.equal(tlInstaller.isUncPath('C:\\Users\\u\\.dsh'), false)
  rmSync(root, { recursive: true, force: true })
})

test('v2.0.4 L2: shipped binaries match the checksums published in docs/THIRD-PARTY.md', () => {
  const notes = readFileSync(new URL('../docs/THIRD-PARTY.md', import.meta.url), 'utf8')
  for (const rel of ['vendor/we-wallpaper/wcap/wcap-x64.exe', 'vendor/webwallgl/webwallgl.global.min.js']) {
    const digest = createHash('sha256').update(readFileSync(new URL('../' + rel, import.meta.url))).digest('hex')
    assert.equal(notes.includes(digest), true, rel + ' checksum is published and current')
  }
  assert.match(notes, /Copyright \(c\) Xalcon @ mmowned\.com[\s\S]*Permission is hereby granted/, 'RePKG MIT text is included')
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(manifest.files.includes('docs/THIRD-PARTY.md'), true, 'the notices ship in the npm package')
})

// ---- A · 破晓 opening animation (59-splash): behaviour + lifecycle ----
await testAsync('splash A: once per session, opt-out, accessibility, skip, 3s guard, error and dispose', async () => {
  const saved = {}
  const savedKeys = [
    'window', 'document', 'localStorage', 'sessionStorage', 'matchMedia', 'Element',
    'setTimeout', 'clearTimeout', 'addEventListener', 'removeEventListener',
  ]
  for (const key of savedKeys) saved[key] = globalThis[key]

  const dir = mkdtempSync(join(tmpdir(), 'tl-splash-test-'))
  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const splashStart = productSource.indexOf('//#region splash')
  const splashEnd = productSource.indexOf('//#endregion', splashStart)
  assert.ok(splashStart > 0 && splashEnd > splashStart, 'splash region exists')
  const splashSource = productSource.slice(splashStart, splashEnd)
  assert.match(splashSource, /const SPLASH_DURATION_MS = 1700;/, '1.7s timeline')
  assert.match(splashSource, /const SPLASH_HARD_STOP_MS = 3000;/, '3s hard stop')
  assert.match(splashSource, /sessionStorage\?\.getItem\(SPLASH_SESSION_KEY\)/, 'session-scoped playback')
  assert.equal(/fetch\s*\(|XMLHttpRequest|WebSocket|new Image|\.src\s*=/.test(splashSource), false, 'the splash loads nothing')
  assert.equal(/setInterval\s*\(/.test(splashSource), false, 'the splash owns no repeating timer')
  assert.match(productSource, /data-tl-hub-splash-toggle/, 'role hub exposes the toggle')
  assert.match(productSource, /data-tl-hub-splash-motion/, 'role hub exposes the reduced-motion override')
  assert.match(productSource, /"hub\.splash\.hint"/, 'localized hint is wired')

  const instrumented = productSource.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__splashTest = {',
      '\t\t\tinstallSplash, installSplashEntry, readSplashEnabled, setSplashEnabled,',
      '\t\t\treadSplashStyle, setSplashStyle, readSplashSound, setSplashSound, readSplashForceMotion, setSplashForceMotion, splashPlan, splashStatus,',
      '\t\t\tSPLASH_ENABLED_KEY, SPLASH_STYLE_KEY, SPLASH_LAST_FULL_KEY, SPLASH_SOUND_KEY, SPLASH_FORCE_MOTION_KEY,',
      '\t\t\tSPLASH_SESSION_KEY, SPLASH_DURATION_MS, SPLASH_HARD_STOP_MS, SPLASH_FILM_DURATION_MS, SPLASH_FILM_HARD_STOP_MS,',
      '\t\t};',
    ].join('\n'),
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)

  let loaded = null
  let matchMediaMatches = false
  let animateShouldThrow = false
  const animationRecords = []
  const docListeners = []
  const globalListeners = new Map()
  let timerSeq = 0
  const timers = new Map()

  class FakeAnimation {
    constructor(keyframes, options) {
      this.keyframes = keyframes
      this.options = options
      this.id = ''
      this.canceled = false
    }
    cancel() {
      this.canceled = true
    }
    play() {}
    pause() {}
    finish() {}
  }

  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase()
      this.attributes = new Map()
      this.children = []
      this.parentNode = null
      this.textContent = ''
    }
    setAttribute(name, value) {
      this.attributes.set(String(name), String(value))
    }
    getAttribute(name) {
      return this.attributes.has(String(name)) ? this.attributes.get(String(name)) : null
    }
    hasAttribute(name) {
      return this.attributes.has(String(name))
    }
    removeAttribute(name) {
      this.attributes.delete(String(name))
    }
    appendChild(child) {
      child.parentNode = this
      this.children.push(child)
      return child
    }
    removeChild(child) {
      const index = this.children.indexOf(child)
      if (index >= 0) this.children.splice(index, 1)
      child.parentNode = null
    }
    remove() {
      if (this.parentNode !== null) this.parentNode.removeChild(this)
    }
    addEventListener() {}
    removeEventListener() {}
    animate(keyframes, options) {
      if (animateShouldThrow) throw new Error('injected animation failure')
      const animation = new FakeAnimation(keyframes, options)
      animationRecords.push({ element: this, animation })
      return animation
    }
    getAnimations() {
      return []
    }
  }

  const body = new FakeElement('body')
  body.setAttribute('data-dsh-tianlight', '')
  const appRoot = new FakeElement('root')
  appRoot.setAttribute('id', 'root')
  const documentFake = {
    hidden: false,
    body,
    documentElement: new FakeElement('html'),
    createElement: (tag) => new FakeElement(tag),
    getElementById: (id) => (id === 'root' ? appRoot : null),
    addEventListener(type, fn, capture) {
      if (!docListeners.some((entry) => entry.type === type && entry.fn === fn && entry.capture === (capture === true))) {
        docListeners.push({ type, fn, capture: capture === true })
      }
    },
    removeEventListener(type, fn, capture) {
      const index = docListeners.findIndex((entry) => entry.type === type && entry.fn === fn && entry.capture === (capture === true))
      if (index >= 0) docListeners.splice(index, 1)
    },
    dispatchEvent: () => true,
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  const makeStorage = () => {
    const map = new Map()
    return {
      getItem: (key) => (map.has(String(key)) ? map.get(String(key)) : null),
      setItem: (key, value) => void map.set(String(key), String(value)),
      removeItem: (key) => void map.delete(String(key)),
      clear: () => map.clear(),
      key: (index) => [...map.keys()][index] ?? null,
      get length() {
        return map.size
      },
    }
  }
  const local = makeStorage()
  const session = makeStorage()
  const fakeWindow = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener: (type, fn) => {
      if (!globalListeners.has(type)) globalListeners.set(type, [])
      globalListeners.get(type).push(fn)
    },
    removeEventListener: (type, fn) => {
      const list = globalListeners.get(type)
      if (!list) return
      const index = list.indexOf(fn)
      if (index >= 0) list.splice(index, 1)
    },
    dispatchEvent: () => true,
    innerWidth: 1920,
    innerHeight: 1080,
    location: { protocol: 'http:', hash: '' },
  }
  globalThis.window = fakeWindow
  globalThis.document = documentFake
  globalThis.localStorage = local
  globalThis.sessionStorage = session
  globalThis.Element = class Element {}
  globalThis.Element.prototype.animate = function animate() {}
  globalThis.matchMedia = (query) => ({
    matches: query === '(prefers-reduced-motion: reduce)' && matchMediaMatches === true,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })
  globalThis.addEventListener = fakeWindow.addEventListener
  globalThis.removeEventListener = fakeWindow.removeEventListener

  const overlay = () => body.children.find((child) => child.hasAttribute && child.hasAttribute('data-tl-splash')) ?? null
  const documentListener = (type) => docListeners.find((entry) => entry.type === type)
  const resetScenario = () => {
    assert.equal(overlay(), null, 'no overlay leaks between scenarios')
    assert.equal(docListeners.length, 0, 'no document listeners leak between scenarios')
    assert.equal(timers.size, 0, 'no timers leak between scenarios')
    assert.equal(globalListeners.get('error')?.length ?? 0, 0, 'no error guards leak between scenarios')
    assert.equal(globalListeners.get('unhandledrejection')?.length ?? 0, 0, 'no rejection guards leak between scenarios')
    animationRecords.length = 0
    animateShouldThrow = false
    matchMediaMatches = false
    session.clear()
    local.clear()
    local.setItem('tianlight.splash', '1')
    body.removeAttribute('data-tl-lowpower')
    appRoot.removeAttribute('data-tl-splash-blur')
  }

  let activeDispose = null
  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    const splash = loaded.factory(() => null).__splashTest
    assert.ok(splash !== undefined, 'instrumented product exposes the splash hooks')

    // Replace timers only after the async import: no real delay is used below.
    globalThis.setTimeout = (fn, delay) => {
      timerSeq += 1
      timers.set(timerSeq, { fn, delay })
      return timerSeq
    }
    globalThis.clearTimeout = (id) => timers.delete(id)
    const runDelay = (delay) => {
      const found = [...timers.entries()].find(([, timer]) => timer.delay === delay)
      assert.ok(found !== undefined, 'expected a ' + delay + 'ms timer')
      timers.delete(found[0])
      found[1].fn()
    }

    // 1) default on + one play per session + a new session can play again.
    resetScenario()
    assert.equal(splash.readSplashEnabled(), true, 'default is on')
    activeDispose = splash.installSplash()
    assert.ok(overlay() !== null, 'first page session shows the overlay')
    assert.equal(overlay().getAttribute('aria-hidden'), 'true', 'overlay is decorative for AT')
    assert.equal(session.getItem(splash.SPLASH_SESSION_KEY), '1', 'session marker written')
    assert.equal(splash.splashStatus().active, true, 'status reports active')
    assert.ok(timers.size >= 3, '3s guard, normal end and reveal are armed')
    assert.equal(timers.has(timerSeq), true)
    assert.ok(animationRecords.length >= 10, 'the A timeline uses finite WAAPI effects')
    for (const record of animationRecords) {
      for (const frame of record.animation.keyframes) {
        for (const key of Object.keys(frame)) {
          assert.ok(['opacity', 'transform', 'filter'].includes(key), 'only transform/opacity/filter animate (saw ' + key + ')')
        }
      }
      assert.equal(Number.isFinite(record.animation.options.duration), true, 'finite animation duration')
      assert.equal(record.animation.options.duration + record.animation.options.delay <= splash.SPLASH_DURATION_MS, true, 'no effect exceeds 1.7s')
      assert.equal(record.animation.options.iterations === undefined || record.animation.options.iterations <= 1, true, 'no looping effect')
    }
    activeDispose()
    activeDispose = null
    assert.equal(overlay(), null, 'dispose removes the overlay')
    assert.equal(timers.size, 0, 'dispose clears the timers')
    assert.equal(splash.splashStatus().active, false)
    assert.equal(splash.splashStatus().reason, 'disposed')

    activeDispose = splash.installSplash()
    assert.equal(overlay(), null, 'the same session never replays after refresh/hot reload')
    activeDispose()
    activeDispose = null
    assert.equal(splash.splashStatus().reason, 'seen')
    session.clear()
    activeDispose = splash.installSplash()
    assert.ok(overlay() !== null, 'a new DSH page session can play once again')
    activeDispose()
    activeDispose = null

    // 2) setting off + reduced motion + low power all skip, but consume the session.
    resetScenario()
    splash.setSplashEnabled(false)
    assert.equal(splash.readSplashEnabled(), false, 'toggle persists off')
    activeDispose = splash.installSplash()
    assert.equal(overlay(), null, 'off means no overlay')
    assert.equal(splash.splashStatus().reason, 'disabled')
    assert.equal(session.getItem(splash.SPLASH_SESSION_KEY), '1', 'a skipped session is marked too')
    activeDispose()
    activeDispose = null

    resetScenario()
    matchMediaMatches = true
    activeDispose = splash.installSplash()
    assert.equal(overlay(), null, 'reduced motion skips the splash entirely')
    assert.equal(splash.splashStatus().reason, 'reduced-motion')
    activeDispose()
    activeDispose = null

    resetScenario()
    body.setAttribute('data-tl-lowpower', '')
    activeDispose = splash.installSplash()
    assert.equal(overlay(), null, 'low power skips the splash entirely')
    assert.equal(splash.splashStatus().reason, 'low-power')
    activeDispose()
    activeDispose = null

    // 3) pointerdown and any key both end immediately and eat the event.
    resetScenario()
    activeDispose = splash.installSplash()
    assert.ok(overlay() !== null)
    const pointerListener = documentListener('pointerdown')
    assert.ok(pointerListener !== undefined, 'pointerdown listener installed')
    let prevented = 0
    let stopped = 0
    pointerListener.fn({ preventDefault: () => { prevented += 1 }, stopPropagation: () => { stopped += 1 } })
    assert.equal(overlay(), null, 'pointerdown removes the overlay immediately')
    assert.equal(prevented, 1)
    assert.equal(stopped, 1)
    assert.equal(docListeners.length, 0, 'skip removes both document listeners')
    assert.equal(timers.size, 0, 'skip clears timers')
    activeDispose()
    activeDispose = null

    resetScenario()
    activeDispose = splash.installSplash()
    const keyListener = documentListener('keydown')
    assert.ok(keyListener !== undefined, 'keydown listener installed')
    keyListener.fn({ preventDefault: () => {}, stopPropagation: () => {} })
    assert.equal(overlay(), null, 'any key skips the overlay')
    assert.equal(splash.splashStatus().reason, 'skipped')
    activeDispose()
    activeDispose = null

    // 4) page errors remove the overlay; a broken animate() call removes it too.
    resetScenario()
    activeDispose = splash.installSplash()
    const errorListener = (globalListeners.get('error') ?? [])[0]
    assert.equal(typeof errorListener, 'function', 'page error guard installed')
    errorListener(new Error('injected page failure'))
    assert.equal(overlay(), null, 'error removes the overlay')
    assert.equal(splash.splashStatus().reason, 'error')
    assert.equal(timers.size, 0)
    assert.equal(docListeners.length, 0)
    activeDispose()
    activeDispose = null

    resetScenario()
    animateShouldThrow = true
    const realWarn = console.warn
    console.warn = () => {}
    try {
      activeDispose = splash.installSplash()
    } finally {
      console.warn = realWarn
    }
    activeDispose()
    activeDispose = null
    assert.equal(overlay(), null, 'a failing WAAPI call never leaves a black canvas')
    assert.equal(splash.splashStatus().reason, 'error')
    assert.equal(timers.size, 0, 'animation failure clears its hard-stop timer too')
    assert.equal(globalListeners.get('error')?.length ?? 0, 0, 'animation failure removes its global guards')

    // 5) the 3s hard stop wins even if the normal end timer never fires.
    resetScenario()
    activeDispose = splash.installSplash()
    assert.ok(overlay() !== null)
    runDelay(splash.SPLASH_HARD_STOP_MS)
    assert.equal(overlay(), null, '3s hard stop removes the overlay')
    assert.equal(splash.splashStatus().reason, 'timeout')
    assert.equal(timers.size, 0)
    assert.equal(docListeners.length, 0)
    activeDispose()
    activeDispose = null

    // 6) normal end: 1.7s reveal + 50ms cleanup, including the real #root blur.
    resetScenario()
    activeDispose = splash.installSplash()
    runDelay(1300)
    assert.equal(appRoot.hasAttribute('data-tl-splash-blur'), true, 'reveal adds the scoped blur attribute')
    const rootAnimation = animationRecords.find((record) => record.element === appRoot)
    assert.ok(rootAnimation !== undefined, '#root receives the reveal animation')
    assert.equal(rootAnimation.animation.id, 'tl-splash-reveal')
    assert.equal(rootAnimation.animation.options.duration, splash.SPLASH_DURATION_MS - 1300, 'reveal runs for the last 400ms')
    runDelay(splash.SPLASH_DURATION_MS + 50)
    assert.equal(overlay(), null, 'normal end removes the overlay')
    assert.equal(appRoot.hasAttribute('data-tl-splash-blur'), false, 'normal end removes the root attribute')
    assert.equal(rootAnimation.animation.canceled, true, 'normal end cancels the root filter')
    assert.equal(timers.size, 0)
    activeDispose()
    activeDispose = null

    // 7) dispose after the reveal tears down node, filters, timers and listeners.
    resetScenario()
    activeDispose = splash.installSplash()
    runDelay(1300)
    const rootAnimationForDispose = animationRecords.find((record) => record.element === appRoot)
    activeDispose()
    activeDispose = null
    assert.equal(overlay(), null, 'dispose removes the overlay node')
    assert.equal(appRoot.hasAttribute('data-tl-splash-blur'), false, 'dispose removes the root blur attribute')
    assert.equal(rootAnimationForDispose.animation.canceled, true, 'dispose cancels the root filter')
    assert.equal(animationRecords.every((record) => record.animation.canceled === true), true, 'dispose cancels every splash animation')
    assert.equal(timers.size, 0, 'dispose clears every timer')
    assert.equal(docListeners.length, 0, 'dispose removes every document listener')
    assert.equal(globalListeners.get('error')?.length ?? 0, 0, 'dispose removes the error guard')
    assert.equal(globalListeners.get('unhandledrejection')?.length ?? 0, 0, 'dispose removes the rejection guard')
    assert.equal(splash.splashStatus().active, false)
    assert.equal(splash.splashStatus().reason, 'disposed')

    // 8) four-way style: defaults, migration from the old boolean, sound.
    splash.setSplashStyle('long-once')
    local.clear()
    assert.equal(splash.readSplashStyle(), 'long-once', 'default is long-once')
    local.setItem('tianlight.splash', '0')
    assert.equal(splash.readSplashStyle(), 'off', 'legacy 0 is off')
    local.setItem('tianlight.splash', '1')
    assert.equal(splash.readSplashStyle(), 'long-once', 'legacy 1 keeps the long-once default')
    assert.equal(splash.setSplashStyle('long'), 'long')
    assert.equal(local.getItem(splash.SPLASH_STYLE_KEY), 'long')
    assert.equal(local.getItem(splash.SPLASH_ENABLED_KEY), '1')
    assert.equal(splash.setSplashStyle('simple'), 'simple')
    assert.equal(splash.setSplashStyle('off'), 'off')
    assert.equal(local.getItem(splash.SPLASH_ENABLED_KEY), '0')
    assert.equal(splash.setSplashStyle('bogus'), 'long-once')
    assert.equal(splash.readSplashSound(), false, 'sound defaults off')
    assert.equal(splash.setSplashSound(true), true)
    assert.equal(splash.readSplashSound(), true)
    assert.equal(splash.setSplashSound(false), false)
    assert.equal(splash.readSplashSound(), false)
    assert.equal(splash.readSplashForceMotion(), false, 'reduced-motion override defaults off')
    assert.equal(splash.setSplashForceMotion(true), true)
    assert.equal(splash.readSplashForceMotion(), true)
    assert.equal(
      splash.splashPlan({ style: 'long', seen: false, reduced: true, low: false, forceMotion: true }).mode,
      'long',
      'explicit override allows the film under reduced motion',
    )
    assert.equal(
      splash.splashPlan({ style: 'long', seen: false, reduced: true, low: false, forceMotion: false }).reason,
      'reduced-motion',
    )
    assert.equal(
      splash.splashPlan({ style: 'long', seen: false, reduced: false, low: true, forceMotion: true }).reason,
      'low-power',
      'override does not defeat low power',
    )
    assert.equal(splash.setSplashForceMotion(false), false)

    // 9) daily cadence planner: first full of the day, compact after, cross-day reset.
    assert.equal(splash.splashPlan({ style: 'long-once', seen: false, reduced: false, low: false, today: '2026-11-14', lastFull: '' }).mode, 'long')
    assert.equal(splash.splashPlan({ style: 'long-once', seen: false, reduced: false, low: false, today: '2026-11-14', lastFull: '2026-11-14' }).mode, 'simple')
    assert.equal(splash.splashPlan({ style: 'long-once', seen: false, reduced: false, low: false, today: '2026-11-15', lastFull: '2026-11-14' }).mode, 'long')
    assert.equal(splash.splashPlan({ style: 'long', seen: false, reduced: false, low: false, today: '2026-11-14', lastFull: '2026-11-14' }).mode, 'long')
    assert.equal(splash.splashPlan({ style: 'simple', seen: false, reduced: false, low: false, today: '2026-11-14', lastFull: '' }).mode, 'simple')
    assert.equal(splash.splashPlan({ style: 'off', seen: false, reduced: false, low: false, today: '2026-11-14', lastFull: '' }).mode, 'none')
    assert.equal(splash.splashPlan({ style: 'long', seen: true, reduced: false, low: false }).reason, 'seen')
    assert.equal(splash.splashPlan({ style: 'long', seen: false, reduced: true, low: false }).reason, 'reduced-motion')
    assert.equal(splash.splashPlan({ style: 'long', seen: false, reduced: false, low: true }).reason, 'low-power')

    // 9b) decision table: style x daily cadence x reduced motion x forceMotion x low
    // power x invalid style. The pure planner and the four-way entry point are
    // asserted against the SAME table, so the v2.1.7 merge of the three duplicated
    // guard chains into one plan cannot drift.
    const today = (() => {
      const d = new Date()
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
    })()
    const DECISION_TABLE = [
      { name: 'off, plain', row: { style: 'off', seen: false, reduced: false, low: false, forceMotion: false, today, lastFull: '' }, mode: 'none', reason: 'disabled' },
      { name: 'off before reduced-motion', row: { style: 'off', seen: false, reduced: true, low: false, forceMotion: false, today, lastFull: '' }, mode: 'none', reason: 'disabled' },
      { name: 'off but already seen', row: { style: 'off', seen: true, reduced: false, low: false, forceMotion: false, today, lastFull: '' }, mode: 'none', reason: 'seen' },
      { name: 'simple, plain', row: { style: 'simple', seen: false, reduced: false, low: false, forceMotion: false, today, lastFull: '' }, mode: 'simple', reason: 'simple' },
      { name: 'simple under reduced-motion', row: { style: 'simple', seen: false, reduced: true, low: false, forceMotion: false, today, lastFull: '' }, mode: 'none', reason: 'reduced-motion' },
      { name: 'simple under reduced-motion + override', row: { style: 'simple', seen: false, reduced: true, low: false, forceMotion: true, today, lastFull: '' }, mode: 'simple', reason: 'simple' },
      { name: 'simple in low power (override does not help)', row: { style: 'simple', seen: false, reduced: false, low: true, forceMotion: true, today, lastFull: '' }, mode: 'none', reason: 'low-power' },
      { name: 'long-once, first of the day', row: { style: 'long-once', seen: false, reduced: false, low: false, forceMotion: false, today, lastFull: '' }, mode: 'long', reason: 'daily-first' },
      { name: 'long-once, already played today', row: { style: 'long-once', seen: false, reduced: false, low: false, forceMotion: false, today, lastFull: today }, mode: 'simple', reason: 'daily' },
      { name: 'long-once, played yesterday', row: { style: 'long-once', seen: false, reduced: false, low: false, forceMotion: false, today, lastFull: '2026-01-01' }, mode: 'long', reason: 'daily-first' },
      { name: 'long-once already seen this session', row: { style: 'long-once', seen: true, reduced: false, low: false, forceMotion: false, today, lastFull: '' }, mode: 'none', reason: 'seen' },
      { name: 'long, every launch', row: { style: 'long', seen: false, reduced: false, low: false, forceMotion: false, today, lastFull: today }, mode: 'long', reason: 'long' },
      { name: 'long under reduced-motion', row: { style: 'long', seen: false, reduced: true, low: false, forceMotion: false, today, lastFull: '' }, mode: 'none', reason: 'reduced-motion' },
      { name: 'long under reduced-motion + override', row: { style: 'long', seen: false, reduced: true, low: false, forceMotion: true, today, lastFull: '' }, mode: 'long', reason: 'long' },
      { name: 'long in low power', row: { style: 'long', seen: false, reduced: false, low: true, forceMotion: false, today, lastFull: '' }, mode: 'none', reason: 'low-power' },
      { name: 'long already seen + reduced', row: { style: 'long', seen: true, reduced: true, low: true, forceMotion: false, today, lastFull: '' }, mode: 'none', reason: 'seen' },
    ]
    for (const entry of DECISION_TABLE) {
      const plan = splash.splashPlan(entry.row)
      assert.equal(plan.mode, entry.mode, 'decision table mode: ' + entry.name)
      assert.equal(plan.reason, entry.reason, 'decision table reason: ' + entry.name)
    }
    // Invalid style values are normalized before the planner ever sees them.
    splash.setSplashStyle('simple')
    assert.equal(splash.splashPlan({ style: 'bogus', seen: false, reduced: false, low: false, forceMotion: false }).mode, 'simple', 'invalid style falls back to the stored one (simple)')
    splash.setSplashStyle('off')
    assert.equal(splash.splashPlan({ style: 'bogus', seen: false, reduced: false, low: false, forceMotion: false }).reason, 'disabled', 'invalid style falls back to the stored one (off)')

    // 9c) the same guards through the four-way entry point (the code v2.1.7 merges).
    resetScenario()
    splash.setSplashStyle('off')
    activeDispose = splash.installSplashEntry()
    assert.equal(splash.splashStatus().reason, 'disabled', 'entry: off reports disabled')
    assert.equal(overlay(), null, 'entry: off draws nothing')
    activeDispose()
    activeDispose = null

    resetScenario()
    splash.setSplashStyle('simple')
    activeDispose = splash.installSplashEntry()
    assert.equal(splash.splashStatus().reason, 'playing', 'entry: simple starts the compact splash')
    assert.ok(overlay() !== null, 'entry: simple draws the overlay')
    activeDispose()
    activeDispose = null

    resetScenario()
    splash.setSplashStyle('simple')
    local.setItem(splash.SPLASH_LAST_FULL_KEY, today)
    activeDispose = splash.installSplashEntry()
    assert.ok(overlay() !== null, 'entry: simple path also runs when the daily film is spent')
    activeDispose()
    activeDispose = null

    resetScenario()
    splash.setSplashStyle('long')
    session.setItem(splash.SPLASH_SESSION_KEY, '1')
    activeDispose = splash.installSplashEntry()
    assert.equal(splash.splashStatus().reason, 'seen', 'entry: a second decision this session reports seen')
    assert.equal(splash.splashStatus().mode, 'long', 'entry: the seen branch keeps the long mode for long styles')
    assert.equal(overlay(), null, 'entry: seen draws nothing')
    activeDispose()
    activeDispose = null

    resetScenario()
    splash.setSplashStyle('simple')
    matchMediaMatches = true
    activeDispose = splash.installSplashEntry()
    assert.equal(splash.splashStatus().reason, 'reduced-motion', 'entry: reduced motion skips without the override')
    assert.equal(overlay(), null, 'entry: reduced motion draws nothing')
    activeDispose()
    activeDispose = null

    resetScenario()
    splash.setSplashStyle('simple')
    body.setAttribute('data-tl-lowpower', '')
    activeDispose = splash.installSplashEntry()
    assert.equal(splash.splashStatus().reason, 'low-power', 'entry: low power wins over the style')
    assert.equal(overlay(), null, 'entry: low power draws nothing')
    body.removeAttribute('data-tl-lowpower')
    activeDispose()
    activeDispose = null
    session.clear()
    local.clear()

    // 10) the long film is a separate fragment with a bounded lifecycle.
    assert.match(productSource, /installSplashFilm/, 'long film installer is wired')
    assert.match(productSource, /WEBGL_lose_context/, 'long film releases the GPU context')
    assert.match(productSource, /audioCtx\.close/, 'long film closes AudioContext on dispose')
    assert.match(productSource, /__tlSplashFilm/, 'long film exposes a diagnostic handle')
    assert.match(productSource, /onSkipHint/, 'the long film exposes the explicit skip hint')
    assert.equal(splash.SPLASH_FILM_DURATION_MS, 18500)
    assert.equal(splash.SPLASH_FILM_HARD_STOP_MS, 23500)
  } finally {
    try {
      if (activeDispose !== null) activeDispose()
    } catch {
      // the test is already reporting a failure
    }
    for (const key of savedKeys) {
      if (saved[key] === undefined) delete globalThis[key]
      else globalThis[key] = saved[key]
    }
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---- weather proxy (v2.0.5 route): validation, fixed host, deadline, concurrency ----
function fakeJsonResponse() {
  const res = {
    status: 0,
    headers: {},
    body: '',
    writeHead(status, headers) {
      this.status = status
      this.headers = headers
    },
    end(body) {
      this.body = body === undefined ? '' : String(body)
    },
  }
  return res
}

await testAsync('weather proxy: coordinates are validated, bounded and the host is fixed', async () => {
  const { coordinate, forecastPath, FORECAST_HOST } = weatherTest
  assert.equal(weatherTest.FORECAST_HOST, 'api.open-meteo.com', 'the only upstream host is a constant')
  assert.equal(coordinate('31.2304', 90), '31.2304')
  assert.equal(coordinate('  -0.123456  ', 180), '-0.1235', 'trimmed and rounded to 4 decimals')
  assert.equal(coordinate('90', 90), '90', 'the poles are inside the range')
  assert.equal(coordinate('90.0001', 90), null, 'out of range')
  assert.equal(coordinate('-180.0001', 180), null)
  assert.equal(coordinate('', 90), null)
  assert.equal(coordinate('   ', 90), null)
  assert.equal(coordinate('abc', 90), null)
  assert.equal(coordinate('1e999', 90), null, 'Infinity is rejected')
  assert.equal(coordinate('1'.repeat(40), 90), null, 'over-long input is rejected before Number()')
  assert.equal(coordinate(31.2, 90), null, 'non-strings are rejected')
  const path = forecastPath('31.2304', '121.4737')
  // v2.3.0: the appearance scheduler reads sunrise/sunset from the SAME forecast request.
  assert.match(
    path,
    /^\/v1\/forecast\?latitude=31\.2304&longitude=121\.4737&current=.*&timezone=auto&daily=sunrise,sunset&forecast_days=1$/,
  )
  assert.equal(path.includes('http'), false, 'the path is relative; the host is supplied by the module')
  assert.equal(forecastPath('1&x=2', '3').includes('&x=2'), false, 'a coordinate cannot inject a query parameter')
})

await testAsync('weather proxy: deadline, size cap, status, json and the in-flight cap', async () => {
  const { requestJson, MAX_BYTES, MAX_INFLIGHT, resetInflight, inflight } = weatherTest
  const { EventEmitter } = await import('node:events')
  const makeResponse = (status, body) => {
    const response = new EventEmitter()
    response.statusCode = status
    response.resume = () => {}
    setImmediate(() => {
      if (body !== undefined) response.emit('data', Buffer.from(body))
      response.emit('end')
    })
    return response
  }
  const makeRequest = (respond) => {
    const request = new EventEmitter()
    request.destroyed = false
    request.destroy = () => {
      request.destroyed = true
    }
    request.end = () => {
      if (respond) respond(request)
    }
    return request
  }

  // Deadline: no response ever arrives; the hard wall clock still settles it.
  let timeoutRequest = null
  const noAnswer = () => {
    timeoutRequest = makeRequest()
    return timeoutRequest
  }
  await assert.rejects(requestJson('https', '/x', 20, noAnswer), (error) => error.code === 'timeout')
  assert.equal(timeoutRequest.destroyed, true, 'a timed-out socket is destroyed')

  // A fake transport that answers through the real callback shape.
  const sendResponse = (status, body) => (options, callback) => {
    const request = makeRequest()
    setImmediate(() => callback(makeResponse(status, body)))
    return request
  }
  // A non-200 status is a typed failure, not a JSON parse error.
  await assert.rejects(requestJson('https', '/x', 200, sendResponse(503)), (error) => error.code === 'status')
  // Invalid JSON has its own code.
  await assert.rejects(requestJson('https', '/x', 200, sendResponse(200, 'not json')), (error) => error.code === 'json')
  // Oversize payload is destroyed, not buffered.
  let oversizeRequest = null
  await assert.rejects(
    requestJson('https', '/x', 200, (options, callback) => {
      oversizeRequest = makeRequest()
      setImmediate(() => callback(makeResponse(200, 'x'.repeat(MAX_BYTES + 1))))
      return oversizeRequest
    }),
    (error) => error.code === 'oversize',
  )
  assert.equal(oversizeRequest.destroyed, true, 'an oversized upstream is aborted')

  // Invalid parameters never touch the network and answer 400.
  resetInflight()
  const invalid = fakeJsonResponse()
  await handleWeatherProxy(new URL('http://127.0.0.1/skin-tianlight/_weather?latitude=999&longitude=0'), invalid, {
    requestJson: () => {
      throw new Error('must not be called')
    },
  })
  assert.equal(invalid.status, 400)
  assert.match(invalid.body, /"error":"invalid"/)

  // Two requests may be upstream at once; the third is refused with 429.
  resetInflight()
  const pending = []
  const deps = { requestJson: () => new Promise((resolve) => pending.push(resolve)) }
  const url = new URL('http://127.0.0.1/skin-tianlight/_weather?latitude=1&longitude=2')
  const first = handleWeatherProxy(url, fakeJsonResponse(), deps)
  const second = handleWeatherProxy(url, fakeJsonResponse(), deps)
  const third = fakeJsonResponse()
  await handleWeatherProxy(url, third, deps)
  assert.equal(third.status, 429, 'the third concurrent request is refused')
  assert.match(third.body, /"error":"busy"/)
  assert.equal(inflight(), MAX_INFLIGHT)
  for (const resolve of pending) resolve({ ok: true })
  await Promise.all([first, second])
  assert.equal(inflight(), 0, 'the in-flight counter is released on every path')

  // Success keeps the transport name for diagnostics.
  resetInflight()
  const ok = fakeJsonResponse()
  await handleWeatherProxy(url, ok, { requestJson: async () => ({ temperature_2m: 12 }) })
  assert.equal(ok.status, 200)
  assert.match(ok.body, /"transport":"https"/)
  resetInflight()
})

await testAsync('version: the film title uses the same version as package.json', async () => {
  const clientSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const match = /const TL_BUILD_VERSION = "([^"]+)";/.exec(clientSource)
  assert.ok(match !== null, 'TL_BUILD_VERSION is declared in lib/client.js')
  assert.equal(match[1], PKG_VERSION, 'the film title version must match package.json (got ' + match[1] + ')')
  assert.equal(clientSource.includes('TIANLIGHT 2.0.4'), false, 'the stale 2.0.4 title is gone from the product')
})

test('release tooling bumps TL_BUILD_VERSION with the film title', () => {
  const releaseSource = readFileSync(new URL('../tools/release.mjs', import.meta.url), 'utf8')
  const constantsSource = readFileSync(new URL('../src/10-constants.js', import.meta.url), 'utf8')
  const owned = /const OWNED_FILES = \[([\s\S]*?)\]/.exec(releaseSource)
  assert.ok(owned !== null, 'OWNED_FILES is declared in release.mjs')
  assert.ok(owned[1].includes("'src/10-constants.js'"), 'src/10-constants.js is an owned release file')
  assert.ok(
    releaseSource.includes('const constantsPattern = /(const TL_BUILD_VERSION = ")[^"]+(")/'),
    'release.mjs rewrites TL_BUILD_VERSION from the target version',
  )
  assert.ok(releaseSource.includes('TL_BUILD_VERSION -> '), 'the dry-run plan names the film title version line')
  assert.match(constantsSource, /const TL_BUILD_VERSION = "[^"]+";/, 'the declaration exists in src/10-constants.js')
})

test('pack output normalizes CRLF text files to LF', () => {
  withTempDir('tl-pack-text-', (dir) => {
    writeFileSync(join(dir, 'README.md'), 'a\r\nb\r\n')
    writeFileSync(join(dir, 'LICENSE'), 'x\r\n')
    writeFileSync(join(dir, 'vendor.ps1'), 'y\r\n')
    const binary = Buffer.from([0, 13, 10, 1, 2, 3])
    writeFileSync(join(dir, 'bg.mp4'), binary)
    const changed = normalizeTextTree(dir)
    assert.equal(changed, 3, 'three CRLF text files were rewritten')
    assert.equal(readFileSync(join(dir, 'README.md'), 'utf8'), 'a\nb\n')
    assert.equal(readFileSync(join(dir, 'LICENSE'), 'utf8'), 'x\n')
    assert.equal(readFileSync(join(dir, 'vendor.ps1'), 'utf8'), 'y\n')
    assert.deepEqual(readFileSync(join(dir, 'bg.mp4')), binary, 'binary media is byte-identical')
    assert.equal(normalizeTextBuffer(Buffer.from('x\r\ny\r\n')).toString('utf8'), 'x\ny\n')
    assert.equal(isTextPath('vendor/we-wallpaper/wcap/LICENSE'), true)
    assert.equal(isTextPath('assets/bg-4k.mp4'), false)
    assert.equal(isTextPath('vendor/we-wallpaper/wcap/wcap-x64.exe'), false)
    const packSource = readFileSync(new URL('../tools/pack.mjs', import.meta.url), 'utf8')
    assert.match(packSource, /normalizeTextTree\(OUT\)/, 'pack.mjs calls the normalizer on its output')
  })
})

// ---- long film wrapper: every exit restores the page and clears what it owns ----
await testAsync('splash film wrapper: normal/skip/fallback/hard-stop/dispose/error all restore the page', async () => {
  const saved = {}
  const savedKeys = [
    'window', 'document', 'localStorage', 'sessionStorage', 'matchMedia', 'Element',
    'setTimeout', 'clearTimeout', 'addEventListener', 'removeEventListener', 'MutationObserver',
  ]
  for (const key of savedKeys) saved[key] = globalThis[key]

  const productSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const filmStart = productSource.indexOf('function createSplashFilmRuntime(options) {')
  const installStart = productSource.indexOf('function installSplashFilm(options) {', filmStart)
  assert.ok(filmStart > 0 && installStart > filmStart, 'film runtime and wrapper are present')
  const stub = [
    'function createSplashFilmRuntime(options) {',
    '\t\t\twindow.__filmRuntimeOptions = options;',
    '\t\t\treturn window.__filmRuntimeApi;',
    '\t\t}',
    '',
    '\t\t',
  ].join('\n')
  let instrumented = productSource.slice(0, filmStart) + stub + productSource.slice(installStart)
  instrumented = instrumented.replace(
    'exports.apply = apply;',
    [
      'exports.apply = apply;',
      '\t\texports.__filmTest = { installSplashFilm, PLUGIN_ID, TL_BUILD_VERSION };',
    ].join('\n'),
  )
  assert.notEqual(instrumented, productSource, 'instrumentation point present')
  const dir = mkdtempSync(join(tmpdir(), 'tl-film-test-'))
  const clientFile = join(dir, 'client.mjs')
  writeFileSync(clientFile, instrumented)

  let timerSeq = 0
  const timers = new Map()
  const globalListeners = new Map()
  const observers = []
  let loaded = null
  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback
      this.connected = false
    }
    observe() {
      this.connected = true
      observers.push(this)
    }
    disconnect() {
      this.connected = false
    }
    takeRecords() {
      return []
    }
  }
  globalThis.MutationObserver = FakeMutationObserver

  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase()
      this.attributes = new Map()
      this.children = []
      this.parentNode = null
      this.textContent = ''
      this.style = { visibility: '' }
      this.dataset = {}
      this.hidden = false
      this.listeners = new Map()
      this.id = ''
    }
    setAttribute(name, value) {
      this.attributes.set(String(name), String(value))
      if (name === 'id') this.id = String(value)
    }
    getAttribute(name) {
      return this.attributes.has(String(name)) ? this.attributes.get(String(name)) : null
    }
    hasAttribute(name) {
      return this.attributes.has(String(name))
    }
    removeAttribute(name) {
      this.attributes.delete(String(name))
    }
    appendChild(child) {
      child.parentNode = this
      this.children.push(child)
      return child
    }
    removeChild(child) {
      const index = this.children.indexOf(child)
      if (index >= 0) this.children.splice(index, 1)
      child.parentNode = null
    }
    remove() {
      if (this.parentNode !== null) this.parentNode.removeChild(this)
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, [])
      this.listeners.get(type).push(fn)
    }
    removeEventListener(type, fn) {
      const list = this.listeners.get(type)
      if (!list) return
      const index = list.indexOf(fn)
      if (index >= 0) list.splice(index, 1)
    }
    dispatch(type, event) {
      for (const fn of this.listeners.get(type) ?? []) fn(event)
    }
    querySelector(selector) {
      if (selector === '#skipHint') return this._skipHint ?? null
      if (selector === '.tc-l0') return this._label ?? null
      if (selector === '.controls') return null
      return null
    }
    querySelectorAll(selector) {
      if (selector === 'video') return this._videos ?? []
      return []
    }
  }
  class FakeVideo extends FakeElement {
    constructor() {
      super('video')
      this.paused = true
      this.playCalls = 0
      this.pauseCalls = 0
    }
    play() {
      this.playCalls += 1
      this.paused = false
      this.dispatch('play', { currentTarget: this })
      return Promise.resolve()
    }
    pause() {
      this.pauseCalls += 1
      this.paused = true
    }
  }

  const body = new FakeElement('body')
  body.setAttribute('data-dsh-tianlight', '')
  const appRoot = new FakeElement('root')
  appRoot.setAttribute('id', 'root')
  const scene = new FakeElement('div')
  const video = new FakeVideo()
  scene._videos = [video]
  let sceneAvailable = true
  const documentFake = {
    hidden: false,
    body,
    documentElement: new FakeElement('html'),
    createElement: (tag) => {
      const element = new FakeElement(tag)
      if (String(tag).toLowerCase() === 'div') {
        element._skipHint = { textContent: '' }
        element._label = { textContent: '' }
      }
      return element
    },
    getElementById: (id) => {
      if (id === 'root') return appRoot
      if (id === 'film') return body.children.find((child) => child.id === 'film') ?? null
      return null
    },
    querySelector: (selector) => (selector === '[data-tl-scene]' && sceneAvailable ? scene : null),
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  }
  const makeStorage = () => {
    const map = new Map()
    return {
      getItem: (key) => (map.has(String(key)) ? map.get(String(key)) : null),
      setItem: (key, value) => void map.set(String(key), String(value)),
      removeItem: (key) => void map.delete(String(key)),
      clear: () => map.clear(),
      key: (index) => [...map.keys()][index] ?? null,
      get length() {
        return map.size
      },
    }
  }
  const fakeWindow = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
    addEventListener: (type, fn) => {
      if (!globalListeners.has(type)) globalListeners.set(type, [])
      globalListeners.get(type).push(fn)
    },
    removeEventListener: (type, fn) => {
      const list = globalListeners.get(type)
      if (!list) return
      const index = list.indexOf(fn)
      if (index >= 0) list.splice(index, 1)
    },
    location: { protocol: 'http:', hash: '' },
    innerWidth: 1600,
    innerHeight: 900,
    devicePixelRatio: 1,
  }
  globalThis.window = fakeWindow
  globalThis.document = documentFake
  globalThis.localStorage = makeStorage()
  globalThis.sessionStorage = makeStorage()
  globalThis.addEventListener = fakeWindow.addEventListener
  globalThis.removeEventListener = fakeWindow.removeEventListener
  globalThis.setTimeout = (fn, delay) => {
    timerSeq += 1
    timers.set(timerSeq, { fn, delay })
    return timerSeq
  }
  globalThis.clearTimeout = (id) => timers.delete(id)
  const runDelay = (delay) => {
    const found = [...timers.entries()].find(([, timer]) => timer.delay === delay)
    assert.ok(found !== undefined, 'expected a ' + delay + 'ms timer')
    timers.delete(found[0])
    found[1].fn()
  }
  const filmOverlay = () => body.children.find((child) => child.id === 'film') ?? null
  const resetScene = () => {
    for (const child of [...body.children]) body.removeChild(child)
    appRoot.style.visibility = ''
    scene.style.visibility = ''
    sceneAvailable = true
    observers.length = 0
    video.paused = true
    video.playCalls = 0
    video.pauseCalls = 0
    video.listeners.clear()
    timers.clear()
    globalListeners.clear()
    globalThis.__tlSplashFilm = null
    fakeWindow.__filmRuntimeApi = null
    fakeWindow.__filmRuntimeOptions = null
  }

  let api = null
  const fakeRuntime = () => {
    api = {
      disposed: 0,
      dispose() {
        this.disposed += 1
        // The real runtime removes its own host; the wrapper only calls dispose().
        const host = body.children.find((child) => child.id === 'film')
        if (host !== undefined) body.removeChild(host)
      },
      skip() {},
      state: () => ({}),
    }
    fakeWindow.__filmRuntimeApi = api
    return api
  }

  try {
    await import(pathToFileURL(clientFile).href + '?stamp=' + Date.now())
    const film = loaded.factory(() => null).__filmTest
    assert.ok(film !== undefined, 'instrumented product exposes the film wrapper')

    // 1) normal end: a wallpaper that starts during the film is held, then resumed.
    resetScene()
    fakeRuntime()
    const doneReasons = []
    const handle = film.installSplashFilm({ onDone: (reason) => doneReasons.push(reason) })
    assert.ok(filmOverlay() !== null, 'the film host is appended')
    assert.equal(appRoot.style.visibility, 'hidden', 'the app tree is hidden while the film plays')
    assert.equal(scene.style.visibility, 'hidden', 'the wallpaper scene is hidden')
    video.play()
    assert.equal(video.paused, true, 'a play request during the film is held paused')
    assert.equal(timers.has(23500) || [...timers.values()].some((timer) => timer.delay === 23500), true, 'the hard stop is armed')
    fakeWindow.__filmRuntimeOptions.onDone()
    assert.equal(filmOverlay(), null, 'normal end removes the overlay')
    assert.equal(appRoot.style.visibility, '', 'normal end restores #root')
    assert.equal(scene.style.visibility, '', 'normal end restores the scene')
    assert.equal(video.paused, false, 'normal end resumes the wallpaper that asked to play')
    assert.equal(api.disposed, 1, 'the runtime is disposed')
    assert.equal(timers.size, 0, 'normal end clears the root/hard timers')
    assert.equal(globalListeners.get('error')?.length ?? 0, 0, 'normal end removes the page-error guard')
    assert.deepEqual(doneReasons, ['done'])
    assert.equal(globalThis.__tlSplashFilm, null)
    handle.dispose()
    assert.equal(api.disposed, 1, 'finishOnce is idempotent')

    // 2) a video that was already playing is paused and resumed.
    resetScene()
    video.paused = false
    fakeRuntime()
    film.installSplashFilm({})
    assert.equal(video.paused, true, 'an already-playing wallpaper is paused')
    assert.equal(video.pauseCalls, 1)
    fakeWindow.__filmRuntimeOptions.onDone()
    assert.equal(video.paused, false, 'it is resumed on exit')
    assert.equal(video.playCalls, 1)

    // 3) a user-paused wallpaper stays paused.
    resetScene()
    fakeRuntime()
    film.installSplashFilm({})
    assert.equal(video.paused, true)
    fakeWindow.__filmRuntimeOptions.onDone()
    assert.equal(video.paused, true, 'a wallpaper that never asked to play is not started')
    assert.equal(video.playCalls, 0)

    // 3b) the wallpaper module mounts the scene AFTER the splash: it must be found.
    resetScene()
    sceneAvailable = false
    scene._videos = []
    fakeRuntime()
    film.installSplashFilm({})
    assert.equal(scene.style.visibility, '', 'the scene does not exist at install time')
    assert.equal(observers.length, 1, 'a body watcher waits for the scene')
    // The wallpaper mounts: the scene appears with its video already playing.
    scene._videos = [video]
    sceneAvailable = true
    video.paused = false
    observers[0].callback()
    assert.equal(observers[0].connected, false, 'the watcher disconnects once the scene is found')
    assert.equal(scene.style.visibility, 'hidden', 'a scene mounted later is hidden')
    assert.equal(video.paused, true, 'a video mounted later is held paused')
    fakeWindow.__filmRuntimeOptions.onDone()
    assert.equal(scene.style.visibility, '', 'the late scene is restored')
    assert.equal(video.paused, false, 'the late video resumes')
    assert.equal(timers.size, 0)

    // 4) a performance/GL fallback ends after the 1.8s grace period, not before.
    resetScene()
    fakeRuntime()
    const fallbackReasons = []
    film.installSplashFilm({ onFallback: (reason) => fallbackReasons.push(reason) })
    fakeWindow.__filmRuntimeOptions.onFallback('performance')
    assert.deepEqual(fallbackReasons, ['performance'])
    assert.ok(filmOverlay() !== null, 'the simple mark keeps the overlay for its animation')
    runDelay(1800)
    assert.equal(filmOverlay(), null, 'the fallback grace timer removes the overlay')
    assert.equal(appRoot.style.visibility, '', 'fallback restores #root')
    assert.equal(scene.style.visibility, '', 'fallback restores the scene')
    assert.equal(timers.size, 0, 'fallback clears every timer')

    // 5) the 23.5s hard stop wins even when the runtime never calls onDone.
    resetScene()
    fakeRuntime()
    film.installSplashFilm({})
    runDelay(23500)
    assert.equal(filmOverlay(), null, 'the hard stop removes the overlay')
    assert.equal(appRoot.style.visibility, '', 'the hard stop restores #root')
    assert.equal(api.disposed, 1)
    assert.equal(timers.size, 0)

    // 6) an explicit dispose during playback behaves like the hard stop.
    resetScene()
    fakeRuntime()
    const disposes = []
    const live = film.installSplashFilm({ onDone: (reason) => disposes.push(reason) })
    live.dispose()
    assert.equal(filmOverlay(), null, 'dispose removes the overlay immediately')
    assert.equal(appRoot.style.visibility, '', 'dispose restores #root')
    assert.equal(scene.style.visibility, '', 'dispose restores the scene')
    assert.deepEqual(disposes, ['disposed'])
    assert.equal(timers.size, 0)

    // 7) only an error thrown by this skin's bundle ends the film early.
    resetScene()
    fakeRuntime()
    film.installSplashFilm({})
    const errorGuard = (globalListeners.get('error') ?? [])[0]
    assert.equal(typeof errorGuard, 'function', 'a page-error guard is installed')
    errorGuard({ filename: 'http://127.0.0.1/assets/index.js' })
    assert.ok(filmOverlay() !== null, 'an unrelated page error does not cut the film')
    errorGuard({ filename: 'http://127.0.0.1/plugins/??dsh-client-ui-skin-tianlight/client.js' })
    assert.equal(filmOverlay(), null, 'an error from the skin bundle ends the film')
    assert.equal(appRoot.style.visibility, '', 'the error exit restores #root')
    assert.equal(timers.size, 0)

    // 8) the runtime hooks the new recovery paths (source-level guard).
    assert.match(productSource, /canvas\.addEventListener\('webglcontextlost'/, 'context loss is handled')
    assert.match(productSource, /enterSimple\('context-lost'\)/, 'context loss falls back to the simple mark')
    assert.match(productSource, /enterSimple\('render-error'\)/, 'a frame error falls back instead of freezing')
    assert.match(productSource, /function loop\(now\) \{\n\t\t\t    if \(!playing\) return\n\t\t\t    try \{/, 'the frame loop is exception-safe')
  } finally {
    for (const key of savedKeys) {
      if (saved[key] === undefined) delete globalThis[key]
      else globalThis[key] = saved[key]
    }
    rmSync(dir, { recursive: true, force: true })
  }
})

// v2.2.4: the loader call is evaluated before any factory body runs, so the envelope
// guards it instead of throwing an uncaught error owned by nobody. This is the only
// fail-hard point the skin cannot wrap in try/catch; the test pins the fail-soft path.
await testAsync('the client envelope reports a missing module loader instead of throwing', async () => {
  const savedWindow = globalThis.window
  const savedWarn = console.warn
  const warnings = []
  try {
    delete globalThis.window
    console.warn = (...args) => warnings.push(args.map((part) => String(part)).join(' '))
    await import(new URL('../lib/client.js', import.meta.url).href + '?envelope-guard=' + Date.now())
  } finally {
    console.warn = savedWarn
    if (savedWindow === undefined) delete globalThis.window
    else globalThis.window = savedWindow
  }
  assert.equal(warnings.length, 1, 'exactly one diagnostic, no uncaught error')
  assert.match(warnings[0], /client module loader contract missing/, 'the missing contract is named')
  assert.match(warnings[0], /__ModuleLoader__/, 'the expected contract is named')
})

// ---- v2.2.12: weather refresh (single-flight, parallel routes, retry, staleness) ----
// The network state machine was factored into `createWeatherRuntime(deps)` so it can
// be extracted from the built bundle and driven with fake fetch/timers — no DSH boot,
// no real network. The model (cache split, summary, chip) is extracted the same way.
const WEATHER_MODEL_SOURCE = (() => {
  const start = CLIENT_SOURCE.indexOf('const WEATHER_KEY = "tianlight.weather";')
  const end = CLIENT_SOURCE.indexOf('function installWeatherChip()')
  assert.ok(start > 0, 'the weather model starts at WEATHER_KEY')
  assert.ok(end > start, 'the weather model precedes installWeatherChip')
  return CLIENT_SOURCE.slice(start, end)
})()

const WEATHER_RUNTIME_SOURCE = (() => {
  const start = CLIENT_SOURCE.indexOf('function createWeatherRuntime(')
  const end = CLIENT_SOURCE.indexOf('function installContextRuntime(')
  assert.ok(start > 0, 'createWeatherRuntime is present')
  assert.ok(end > start, 'createWeatherRuntime precedes installContextRuntime')
  return CLIENT_SOURCE.slice(start, end)
})()

function makeMemoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    key: (index) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
    dump: () => Object.fromEntries(map),
  }
}

/** Evaluate the extracted weather model against a private localStorage copy. */
function loadWeatherModel(seed = {}) {
  const storage = makeMemoryStorage(seed)
  const savedStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const savedGlobal = globalThis.tianlightWeather
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
  const translate = (key, params) => (params === undefined ? key : key + JSON.stringify(params))
  const diagnostics = []
  const factory = new Function(
    'note',
    'TL_T',
    'tl5Diag',
    WEATHER_MODEL_SOURCE +
      '\nreturn { weatherController, weatherState, readWeatherSettings, readWeatherCache, weatherConfigFromState, weatherCacheFromState, weatherSummary, weatherStaleInfo, weatherChipState, weatherChipVisibleParts, weatherChipDetail, normalizeWeatherForecast, WEATHER_KEY, WEATHER_CACHE_KEY };',
  )
  const api = factory(
    () => {},
    translate,
    (channel, data) => diagnostics.push({ channel, data }),
  )
  return {
    ...api,
    storage,
    translate,
    diagnostics,
    restore: () => {
      if (savedStorage === undefined) delete globalThis.localStorage
      else Object.defineProperty(globalThis, 'localStorage', savedStorage)
      if (savedGlobal === undefined) delete globalThis.tianlightWeather
      else globalThis.tianlightWeather = savedGlobal
    },
  }
}

function weatherPayload(temperature = 20.5, code = 2, isDay = 1) {
  return { current: { temperature_2m: temperature, weather_code: code, is_day: isDay, time: '2026-11-17T14:15' } }
}

function jsonResponse(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload }
}

function makeWeatherFetch(routes) {
  const calls = { direct: 0, host: 0, geocode: 0, urls: [] }
  const run = (handler, init) => {
    if (handler === 'hang') {
      return new Promise((resolve, reject) => {
        const signal = init !== undefined && init !== null ? init.signal : null
        const abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
        if (signal !== null && signal !== undefined && signal.aborted === true) abort()
        else if (signal !== null && signal !== undefined) signal.addEventListener('abort', abort)
      })
    }
    if (handler === 'fail') return Promise.reject(Object.assign(new Error('network down'), { code: 'ECONNRESET' }))
    if (typeof handler === 'function') return handler(init)
    if (handler === undefined) return Promise.reject(new Error('unexpected route'))
    return Promise.resolve(jsonResponse(handler))
  }
  const fetchImpl = (url, init) => {
    calls.urls.push(url)
    if (url.includes('/_weather')) {
      calls.host += 1
      return run(routes.host, init)
    }
    if (url.includes('geocoding')) {
      calls.geocode += 1
      return run(routes.geocode, init)
    }
    calls.direct += 1
    return run(routes.direct, init)
  }
  return { fetchImpl, calls }
}

function makeClock(start = 1763337600000) {
  const state = { value: start }
  return {
    now: () => state.value,
    advance: (ms) => {
      state.value += ms
    },
    set: (value) => {
      state.value = value
    },
  }
}

function makeFakeController(initial = {}) {
  const state = {
    enabled: true,
    provider: 'open-meteo',
    city: '',
    latitude: 23.1083,
    longitude: 112.4912,
    intervalMin: 30,
    last: null,
    lastError: '',
    fetchedAt: 0,
    route: '',
    ...initial,
  }
  let notifications = 0
  return {
    state: () => ({ ...state, last: state.last === null ? null : { ...state.last } }),
    apply: (patch) => {
      Object.assign(state, patch)
      notifications += 1
      return { ...state }
    },
    touch: () => {
      notifications += 1
      return { ...state }
    },
    notifications: () => notifications,
    raw: state,
  }
}

function createWeatherEngine(options = {}) {
  const createWeatherRuntime = new Function(WEATHER_RUNTIME_SOURCE + '\nreturn createWeatherRuntime;')()
  const clock = options.clock ?? makeClock()
  const controller = options.controller ?? makeFakeController(options.state)
  const documentRef = options.document ?? { hidden: false }
  const limits = {
    intervals: [15, 30, 60, 120],
    routes: ['direct', 'host-https', 'host-http'],
    directTimeoutMs: 200,
    hostTimeoutMs: 200,
    totalBudgetMs: 400,
    headStartMs: 5,
    retryDelaysMs: [25, 30, 40],
    wakeGapMs: 40,
    busyWaitMs: 5,
    apiVersion: 2,
    ...(options.limits ?? {}),
  }
  const runtime = createWeatherRuntime({
    controller,
    normalize: (payload) => {
      if (payload === null || typeof payload !== 'object' || payload.current === null || typeof payload.current !== 'object') return null;
      return {
        code: Number(payload.current.weather_code),
        temperatureC: Number(payload.current.temperature_2m),
        isDay: payload.current.is_day === 1,
        at: clock.now(),
        observedAt: 0,
      }
    },
    ambience: options.ambience ?? (() => {}),
    coerceCoordinate: (value, limit) => {
      const number = Number(value)
      return Number.isFinite(number) && Math.abs(number) <= limit ? number : null
    },
    fetch: options.fetchImpl,
    AbortController,
    document: documentRef,
    navigator: { geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: 1, longitude: 2 } }) } },
    clock: clock.now,
    timers: { setTimeout, clearTimeout, setInterval, clearInterval },
    endpoints: {
      forecast: 'https://api.open-meteo.com/v1/forecast',
      geocode: 'https://geocoding-api.open-meteo.com/v1/search',
      host: '/skin-tianlight',
    },
    limits,
    alive: options.alive ?? (() => true),
    note: () => {},
    diag: () => {},
  })
  return { runtime, controller, documentRef, limits, clock }
}

const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const waitFor = async (predicate, timeoutMs = 1500) => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return true
    await waitMs(5)
  }
  return false
}

const ensureWeatherRuntime = () => new Function(WEATHER_RUNTIME_SOURCE + '\nreturn createWeatherRuntime;')()

test('v2.2.12: the client asks the host route for API version 2', () => {
  assert.match(CLIENT_SOURCE, /const WEATHER_API_VERSION = 2;/)
  assert.match(CLIENT_SOURCE, /"&api=" \+\s*String\(limits\.apiVersion\)/)
  assert.match(CLIENT_SOURCE, /const WEATHER_CACHE_KEY = "tianlight\.weather\.cache";/)
  assert.match(CLIENT_SOURCE, /function migrateLegacyWeatherReadings\(parsed, cache, config\)/)
})

await testAsync('v2.2.12: three concurrent refreshes are ONE attempt and the same success', async () => {
  const clock = makeClock()
  const { fetchImpl, calls } = makeWeatherFetch({
    direct: () =>
      new Promise((resolve) => {
        setTimeout(() => resolve(jsonResponse(weatherPayload(21))), 25)
      }),
    host: 'hang',
  })
  const { runtime, controller } = createWeatherEngine({ clock, fetchImpl, state: { route: 'direct' } })
  const results = await Promise.all([runtime.refresh(), runtime.refresh(), runtime.refresh()])
  assert.equal(calls.direct, 1, 'exactly one direct request (one attempt) for three callers')
  assert.ok(calls.host <= 1, 'the losing transport is started at most once')
  for (const result of results) {
    assert.equal(result.ok, true)
    assert.equal(result.transport, 'direct')
    assert.equal(result.error, '')
  }
  assert.equal(controller.state().fetchedAt, clock.now(), 'the success time is the injected clock')
  assert.equal(controller.state().last.temperatureC, 21)
  runtime.stop()
})

await testAsync('v2.2.12: a manual refresh during an automatic poll joins it and never reports aborted', async () => {
  const clock = makeClock()
  let release = null
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const { fetchImpl, calls } = makeWeatherFetch({
    direct: () => gate.then(() => jsonResponse(weatherPayload(18))),
    host: 'hang',
  })
  const { runtime } = createWeatherEngine({ clock, fetchImpl, state: { route: 'direct' } })
  runtime.start()
  const manual = runtime.refresh()
  await waitMs(10)
  release()
  const result = await manual
  assert.equal(result.ok, true, 'the manual caller gets the success, not an abort')
  assert.notEqual(result.error, 'aborted')
  assert.equal(calls.direct, 1, 'the manual call did not start a second attempt')
  runtime.stop()
})

await testAsync('v2.2.12: a failure does not move the success watermark, and visibility retries once stale', async () => {
  const clock = makeClock()
  let mode = 'ok'
  const { fetchImpl, calls } = makeWeatherFetch({
    direct: () => (mode === 'ok' ? Promise.resolve(jsonResponse(weatherPayload(19))) : Promise.reject(new Error('down'))),
    host: 'fail',
  })
  const { runtime, controller } = createWeatherEngine({
    clock,
    fetchImpl,
    state: { route: 'direct' },
    limits: { retryDelaysMs: [2000, 3000, 4000] },
  })
  const first = await runtime.refresh()
  assert.equal(first.ok, true)
  const successAt = runtime.state().lastWeatherSuccessAt
  assert.ok(successAt > 0, 'a success records the watermark')
  mode = 'fail'
  const failed = await runtime.refresh()
  assert.equal(failed.ok, false)
  assert.equal(failed.error, 'network')
  assert.equal(runtime.state().lastWeatherSuccessAt, successAt, 'a failure must not advance the watermark')
  assert.equal(controller.state().lastError, 'network')
  const before = calls.direct
  runtime.visible()
  await waitMs(15)
  assert.equal(calls.direct, before, 'a visible window does not refetch before the interval passes')
  clock.advance(31 * 60000)
  runtime.visible()
  assert.equal(await waitFor(() => calls.direct > before), true, 'after the interval a visible window refetches')
  runtime.stop()
})

await testAsync('v2.2.12: a retry that comes due while hidden keeps its level and runs when visible', async () => {
  const clock = makeClock()
  const documentRef = { hidden: false }
  const { fetchImpl, calls } = makeWeatherFetch({ direct: 'fail', host: 'fail' })
  const { runtime } = createWeatherEngine({
    clock,
    fetchImpl,
    document: documentRef,
    limits: { retryDelaysMs: [20, 60, 90] },
  })
  const failed = await runtime.refresh()
  assert.equal(failed.ok, false)
  assert.equal(runtime.state().retryStep, 0, 'scheduling a retry does not consume a level')
  documentRef.hidden = true
  await waitMs(45)
  assert.equal(runtime.state().retryPending, true, 'the due retry is parked while hidden')
  assert.equal(runtime.state().retryStep, 0, 'the parked retry consumed no backoff level')
  const before = calls.direct
  documentRef.hidden = false
  runtime.visible()
  assert.equal(await waitFor(() => calls.direct > before), true, 'the parked retry runs as soon as the window is visible')
  assert.equal(runtime.state().retryPending, false)
  assert.equal(runtime.state().retryStep, 1, 'the real attempt consumes one level')
  runtime.stop()
})

await testAsync('v2.2.12: a hanging direct route does not delay the host fallback', async () => {
  const clock = makeClock()
  const { fetchImpl, calls } = makeWeatherFetch({
    direct: 'hang',
    host: () =>
      new Promise((resolve) => {
        setTimeout(() => resolve(jsonResponse({ ok: true, apiVersion: 2, transport: 'https', payload: weatherPayload(17) })), 20)
      }),
  })
  const { runtime, controller } = createWeatherEngine({
    clock,
    fetchImpl,
    limits: { directTimeoutMs: 400, hostTimeoutMs: 400, totalBudgetMs: 700 },
  })
  const started = Date.now()
  const result = await runtime.refresh()
  const elapsed = Date.now() - started
  assert.equal(result.ok, true)
  assert.equal(result.transport, 'host-https')
  assert.ok(elapsed < 300, 'the answer is not serialized behind the direct timeout (took ' + elapsed + 'ms)')
  assert.equal(calls.direct, 1)
  assert.equal(controller.state().route, 'host-https', 'the working route is remembered for the next attempt')
  runtime.stop()
})

await testAsync('v2.2.12: an upstream 429 is reported as upstream-429, not network', async () => {
  const clock = makeClock()
  const fetchImpl = (url, init) => {
    if (url.includes('/_weather')) return Promise.reject(new Error('host down'))
    return Promise.resolve(jsonResponse({ error: true, reason: 'rate limited' }, 429))
  }
  const { runtime, controller } = createWeatherEngine({ clock, fetchImpl })
  const result = await runtime.refresh()
  assert.equal(result.ok, false)
  assert.equal(result.error, 'upstream-429')
  assert.equal(controller.state().lastError, 'upstream-429')
  runtime.stop()
})

await testAsync('v2.2.12: an old host route reports host-stale instead of a bare network error', async () => {
  const clock = makeClock()
  const { fetchImpl } = makeWeatherFetch({
    direct: 'fail',
    host: { ok: false, error: 'timeout' },
  })
  const { runtime, controller } = createWeatherEngine({ clock, fetchImpl })
  const result = await runtime.refresh()
  assert.equal(result.ok, false)
  assert.equal(result.error, 'host-stale')
  assert.equal(controller.state().lastError, 'host-stale')
  runtime.stop()
})

test('v2.2.12: the weather model moved readings out of the synced key', () => {
  const legacy = {
    enabled: true,
    provider: 'open-meteo',
    city: '肇庆',
    latitude: 23.1083,
    longitude: 112.4912,
    intervalMin: 30,
    last: { code: 2, temperatureC: 20.7, isDay: false, at: 1794843579101 },
    lastError: 'timeout',
  }
  const model = loadWeatherModel({ 'tianlight.weather': JSON.stringify(legacy) })
  try {
    const config = JSON.parse(model.storage.getItem('tianlight.weather'))
    const cache = JSON.parse(model.storage.getItem('tianlight.weather.cache'))
    assert.equal('last' in config, false, 'the synced key no longer carries readings')
    assert.equal('lastError' in config, false)
    assert.equal(config.city, '肇庆', 'the configuration survives the migration')
    assert.equal(cache.last.code, 2, 'the reading moved into the local-only cache')
    assert.equal(cache.lastError, 'timeout')
    assert.equal(cache.fetchedAt, 1794843579101)
    assert.equal(model.weatherState.last.temperatureC, 20.7, 'the migrated reading is visible immediately')
    assert.equal(model.weatherState.lastError, 'timeout')
  } finally {
    model.restore()
  }
})

test('v2.2.12: writing a reading never touches the synced key', () => {
  const model = loadWeatherModel()
  try {
    model.weatherController.apply({ enabled: true, city: 'A', latitude: 1, longitude: 2 })
    const configAfterConfig = model.storage.getItem('tianlight.weather')
    assert.deepEqual(Object.keys(JSON.parse(configAfterConfig)).sort(), [
      'city',
      'enabled',
      'intervalMin',
      'latitude',
      'longitude',
      'provider',
    ])
    model.weatherController.apply({
      last: { code: 0, temperatureC: 25, isDay: true, at: 1000, observedAt: 900 },
      lastError: '',
      fetchedAt: 1000,
      route: 'direct',
    })
    assert.equal(model.storage.getItem('tianlight.weather'), configAfterConfig, 'the synced key is untouched')
    const cache = JSON.parse(model.storage.getItem('tianlight.weather.cache'))
    assert.equal(cache.last.code, 0)
    assert.equal(cache.fetchedAt, 1000)
    assert.equal(cache.route, 'direct')
    assert.equal(model.weatherSummary().updatedAt, 1000)
    assert.equal(model.weatherSummary().route, 'direct')
  } finally {
    model.restore()
  }
})

test('v2.2.12: stale is 2 intervals or 3 hours, whichever comes first', () => {
  const model = loadWeatherModel()
  try {
    const now = 1763337600000
    assert.equal(model.weatherStaleInfo(now - 30 * 60000, 30, now).stale, false)
    assert.equal(model.weatherStaleInfo(now - 61 * 60000, 30, now).stale, true)
    assert.equal(model.weatherStaleInfo(now - 2 * 3600000, 120, now).stale, false, 'a 2h interval tolerates 2h')
    assert.equal(model.weatherStaleInfo(now - 3 * 3600000 - 1000, 120, now).stale, true, 'the 3h cap wins for long intervals')
    assert.equal(model.weatherStaleInfo(null, 30, now).stale, false, 'no reading is never "stale"')
    assert.equal(model.weatherStaleInfo(now - 3600000 - 1000, 30, now).stale, true)
  } finally {
    model.restore()
  }
})

test('v2.2.12: the chip keeps the temperature when the data is stale or the refresh failed', () => {
  const model = loadWeatherModel()
  try {
    const last = { code: 2, temperatureC: 25, isDay: true, at: 1000, observedAt: 900 }
    const base = { enabled: true, runtime: true, hasLocation: true, last, updatedAt: 1000 }
    assert.equal(model.weatherChipState({ ...base, error: '', stale: false }), 'ready')
    assert.equal(model.weatherChipState({ ...base, error: '', stale: true }), 'stale')
    assert.equal(model.weatherChipState({ ...base, error: 'timeout', stale: false }), 'stale', 'old data + failure is not "error"')
    assert.equal(model.weatherChipState({ ...base, last: null, error: 'timeout' }), 'error')
    const parts = model.weatherChipVisibleParts('stale', { ...base, error: 'timeout' })
    assert.equal(parts.temp, '25°C', 'the temperature stays visible')
    assert.equal(parts.desc.length > 0, true)
    const detail = model.weatherChipDetail('stale', { ...base, error: 'upstream-429' })
    assert.match(detail, /429/, 'the upstream status is named')
    assert.match(detail, /weather\.chip\.detailStaleError/, 'the stale wording is used')
  } finally {
    model.restore()
  }
})

test('v2.2.12: the reading cache is a per-browser data key (never mirrored)', () => {
  assert.match(
    CLIENT_SOURCE,
    /const TL5_DATA_KEYS = \[[\s\S]{0,900}?"tianlight\.weather\.cache"/,
    'the client data-key list owns the reading cache',
  )
  const stripped = stripDataSettings({
    settings: { 'tianlight.weather.cache': '{"last":1}', 'tianlight.weather': '{"enabled":true}' },
  })
  assert.equal('tianlight.weather.cache' in stripped.settings, false, 'the host strips it from the mirror')
  assert.equal('tianlight.weather' in stripped.settings, true, 'the configuration still travels')
})

await testAsync('v2.2.12: the host route races https against http and answers with the faster one', async () => {
  const { resetInflight } = weatherTest
  resetInflight()
  const started = Date.now()
  const res = fakeJsonResponse()
  const seen = []
  await handleWeatherProxy(new URL('http://127.0.0.1/skin-tianlight/_weather?latitude=1&longitude=2'), res, {
    requestJson: (transport) => {
      seen.push(transport)
      if (transport === 'https') {
        return new Promise((resolve) => {
          setTimeout(() => resolve({ current: { temperature_2m: 1 } }), 600)
        })
      }
      return new Promise((resolve) => {
        setTimeout(() => resolve(weatherPayload(12)), 20)
      })
    },
  })
  const elapsed = Date.now() - started
  assert.equal(res.status, 200)
  assert.match(res.body, /"transport":"http"/)
  assert.match(res.body, /"via":"direct"/)
  assert.match(res.body, /"apiVersion":2/)
  assert.deepEqual(seen.slice().sort(), ['http', 'https'], 'both transports are started')
  assert.ok(elapsed < 400, 'the hanging https does not block the http answer (took ' + elapsed + 'ms)')
  resetInflight()
})

test('v2.2.12: the host honours the system proxy environment variables', async () => {
  const { parseProxy, proxyFromEnv, proxyFromServerValue, parseRegistryQuery } = weatherTest
  assert.deepEqual(parseProxy('127.0.0.1:7890'), { host: '127.0.0.1', port: 7890, scheme: 'http', auth: '' })
  assert.deepEqual(parseProxy('http://127.0.0.1:7890/'), { host: '127.0.0.1', port: 7890, scheme: 'http', auth: '' })
  assert.equal(parseProxy('socks5://127.0.0.1:7890'), null, 'SOCKS is not supported and is ignored')
  assert.equal(parseProxy('not a proxy'), null)
  assert.equal(parseProxy('http://user:pass@127.0.0.1:7890').auth.startsWith('Basic '), true)
  assert.equal(proxyFromEnv({ HTTPS_PROXY: 'http://127.0.0.1:7890' }).port, 7890)
  assert.equal(proxyFromEnv({ https_proxy: '127.0.0.1:7891' }).port, 7891)
  assert.equal(proxyFromEnv({ ALL_PROXY: 'http://127.0.0.1:7892' }).port, 7892)
  assert.equal(proxyFromEnv({ NO_PROXY: '*' }), null)
  assert.equal(proxyFromServerValue('http=127.0.0.1:1;https=127.0.0.1:2').port, 2, 'https entry wins')
  assert.equal(proxyFromServerValue('127.0.0.1:3').port, 3)
  assert.equal(
    parseRegistryQuery('    ProxyEnable    REG_DWORD    0x0\r\n    ProxyServer    REG_SZ    127.0.0.1:4\r\n'),
    null,
    'a disabled proxy is ignored',
  )
  assert.equal(
    parseRegistryQuery('    ProxyEnable    REG_DWORD    0x1\r\n    ProxyServer    REG_SZ    http=127.0.0.1:4\r\n').port,
    4,
  )
})

await testAsync('v2.2.12: plain HTTP through a configured proxy uses the absolute-URI form', async () => {
  const { default: http } = await import('node:http')
  const { resetInflight, resetProxyCache } = weatherTest
  const seen = []
  // Track every socket: a keep-alive connection held by the global agent makes
  // server.close() wait forever on Linux and the whole check step hangs.
  const sockets = new Set()
  const track = (socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    socket.on('error', () => {})
  }
  const server = http.createServer((request, response) => {
    seen.push(request.url)
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(weatherPayload(13)))
  })
  server.on('connection', track)
  server.on('connect', (request, socket) => {
    // The https attempt tunnels; answer the CONNECT and close so its TLS fails fast.
    seen.push('CONNECT ' + request.url)
    track(socket)
    socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const savedProxy = process.env.HTTP_PROXY
  resetInflight()
  resetProxyCache()
  process.env.HTTP_PROXY = 'http://127.0.0.1:' + port
  try {
    const res = fakeJsonResponse()
    await handleWeatherProxy(new URL('http://127.0.0.1/skin-tianlight/_weather?latitude=1&longitude=2'), res, {})
    assert.equal(res.status, 200)
    assert.match(res.body, /"via":"proxy"/)
    assert.match(res.body, /"transport":"http"/)
    assert.equal(
      seen.some((line) => line.startsWith('http://api.open-meteo.com/v1/forecast')),
      true,
      'the proxy received an absolute-URI request for the fixed host',
    )
    assert.equal(res.body.includes('temperature_2m'), true)
  } finally {
    if (savedProxy === undefined) delete process.env.HTTP_PROXY
    else process.env.HTTP_PROXY = savedProxy
    resetProxyCache()
    resetInflight()
    for (const socket of sockets) {
      try {
        socket.destroy()
      } catch {
        // already gone
      }
    }
    await Promise.race([new Promise((resolve) => server.close(resolve)), waitMs(1500)])
  }
})

await testAsync('v2.2.12: HTTPS through a proxy opens a CONNECT tunnel to the fixed host', async () => {
  const { default: http } = await import('node:http')
  const { default: net } = await import('node:net')
  const { startRequestJson } = weatherTest
  const authority = []
  const sockets = new Set()
  const track = (socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    socket.on('error', () => {})
  }
  const origin = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(weatherPayload(3)))
  })
  origin.on('connection', track)
  await new Promise((resolve) => origin.listen(0, '127.0.0.1', resolve))
  const proxy = http.createServer()
  proxy.on('connection', track)
  proxy.on('connect', (request, socket) => {
    authority.push(request.url)
    track(socket)
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    const upstream = net.connect(origin.address().port, '127.0.0.1')
    track(upstream)
    socket.pipe(upstream).pipe(socket)
  })
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve))
  // Stand-in for node:tls: the tunnel plumbing (CONNECT + HTTP over the tunnelled
  // socket) is what is under test here; skip the handshake that needs a real cert.
  const fakeTls = {
    connect: () => {
      const socket = net.connect(origin.address().port, '127.0.0.1')
      track(socket)
      setImmediate(() => socket.emit('secureConnect'))
      return socket
    },
  }
  try {
    const payload = await startRequestJson(
      'https',
      '/v1/forecast?latitude=1&longitude=2',
      2000,
      null,
      { host: '127.0.0.1', port: proxy.address().port, scheme: 'http', auth: '' },
      fakeTls,
    ).promise
    assert.equal(payload.current.temperature_2m, 3)
    assert.deepEqual(authority, ['api.open-meteo.com:443'], 'the tunnel is opened to the fixed host only')
  } finally {
    // The piped tunnel sockets never close on their own (nothing is written through
    // them), so destroy them explicitly; otherwise close() waits forever on Linux.
    for (const socket of sockets) {
      try {
        socket.destroy()
      } catch {
        // already gone
      }
    }
    await Promise.race([new Promise((resolve) => proxy.close(resolve)), waitMs(1500)])
    await Promise.race([new Promise((resolve) => origin.close(resolve)), waitMs(1500)])
  }
})

test('v2.2.12: the hub names the refresh route, the reason and the two timestamps', () => {
  assert.match(CLIENT_SOURCE, /hub\.weather\.refreshedVia/)
  assert.match(CLIENT_SOURCE, /hub\.weather\.refreshFailed/)
  assert.match(CLIENT_SOURCE, /hub\.weather\.staleFailed/)
  assert.match(CLIENT_SOURCE, /hub\.weather\.recentSuccess/)
  assert.match(CLIENT_SOURCE, /hub\.weather\.restartHint/)
  assert.match(CLIENT_SOURCE, /hub\.weather\.reason\.upstream/)
  assert.match(CLIENT_SOURCE, /data-tl-weather-stale/)
  assert.match(CLIENT_SOURCE, /fetchWeather\(changed === true \? "enable" : "manual"\)/)
})

await testAsync('v2.2.12: every dynamic hub weather key resolves in both dictionaries', async () => {
  // HUB_WEATHER_STATE_KEYS / HUB_WEATHER_REASON_KEYS are used through TL_T(map[state]),
  // which the static i18n audit cannot see. A missing entry ships a raw key to the UI
  // (the "hub.weather.state.stale" leak this test was written for), so check them by
  // loading the product's dictionaries.
  const pattern = (name) => new RegExp('const ' + name + ' = \\{([\\s\\S]*?)\\};')
  const blocks = ['HUB_WEATHER_STATE_KEYS', 'HUB_WEATHER_REASON_KEYS'].map((name) => pattern(name).exec(CLIENT_SOURCE))
  for (const match of blocks) assert.ok(match !== null, 'the weather key map exists in the product')
  const keys = [...blocks.map((match) => match[1]).join('\n').matchAll(/"([a-z]+\.[A-Za-z0-9_.]+)"/g)].map((match) => match[1])
  assert.ok(keys.length >= 10, 'collected the map keys (got ' + keys.length + ')')
  const instrumented = CLIENT_SOURCE.replace('exports.apply = apply;', 'exports.apply = apply;\n\t\texports.__tl5Strings = TL5_STRINGS;')
  assert.notEqual(instrumented, CLIENT_SOURCE, 'the product exposes its dictionaries for this check')
  const dir = mkdtempSync(join(tmpdir(), 'tl-dyn-keys-'))
  const file = join(dir, 'client.mjs')
  writeFileSync(file, instrumented)
  const savedWindow = globalThis.window
  let loaded = null
  globalThis.window = {
    __ModuleLoader__: { load: (spec) => { loaded = spec } },
  }
  try {
    await import(pathToFileURL(file).href + '?dynamic=' + Date.now())
    assert.ok(loaded !== null, 'the loader received the module')
    const exportsObj = loaded.factory(() => {
      throw new Error('no imports expected')
    })
    const zh = exportsObj.__tl5Strings.zh
    const en = exportsObj.__tl5Strings.en
    for (const key of keys) {
      assert.equal(typeof zh[key], 'string', 'zh dictionary has ' + key)
      assert.equal(typeof en[key], 'string', 'en dictionary has ' + key)
    }
  } finally {
    if (savedWindow === undefined) delete globalThis.window
    else globalThis.window = savedWindow
    rmSync(dir, { recursive: true, force: true })
  }
})

console.log(`tests: ${passed} passed, ${failures.length} failed`)
for (const failure of failures) console.log('  FAIL ' + failure)
// Every test cleans up after itself, but a leaked socket, keep-alive connection or
// timer must never hang the whole check step: a Linux CI runner once waited 25
// minutes on one. The suite owns nothing after this point, so exit explicitly.
process.exit(failures.length > 0 ? 1 : 0)
