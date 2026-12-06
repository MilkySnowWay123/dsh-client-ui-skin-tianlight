#!/usr/bin/env node
// Deterministic BEFORE/AFTER capture + measurement lab for the Tianlight
// wallpaper panel (`[data-tl-wall]`, src/70b-wallpaper-sidebar-panel.js).
//
// It reuses the runtime-lab machinery of tools/smoke-dsh.mjs (throwaway DSH home,
// packaged skin, DSH web + headless Edge over CDP) but measures the WALLPAPER PANEL
// instead of the appearance matrix: open/view-switch/apply latency, thumbnail
// request + decode counts, natural-vs-displayed (over-decode) sizes, panel scroll
// overflow, clipped controls, key button labels, console errors.
//
// Usage (DSH installed as a desktop asar: run through Electron-as-node):
//   $env:ELECTRON_RUN_AS_NODE='1'
//   & 'D:\dsh\DeepSeek Harness.exe' --expose-internals tools/panel-lab.mjs `
//       --dsh 'D:\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai' `
//       --out screenshots/v2.7.0-before
//
// Usage (plain node, non-asar install):
//   node tools/panel-lab.mjs --dsh <node_modules/@deepseek-ai> --out <dir>
//
// Options:
//   --dsh <dir>        DSH packages root (…/node_modules/@deepseek-ai); env DSH_PKGS_ROOT
//   --out <dir>        screenshot + metrics directory (default screenshots/panel-lab)
//   --skin <dir>       use an already-packed skin directory (else run tools/pack.mjs)
//   --chrome <path>    browser binary (default: Edge/Chrome auto-detect, env CHROME_PATH)
//   --port <n>         fixed DSH web port (default: a free port)
//   --viewports a,b    default 1280x900,1024x700,900x650
//   --themes a,b       default light,dark
//   --langs a,b        default en,zh   (seeded through tianlight.language + reload)
//   --only <substr>    capture only states whose id contains <substr> (debug runs)
//   --no-fixtures      do not add the synthetic wallpaper catalog (shipped default only)
//   --no-shipped       skip the shipped-catalog reference capture
//   --no-titlebar      skip the synthetic Windows-titlebar clearance capture
//   --no-apply         skip the wallpaper apply-latency phase
//   --we-dir <path>    explicit Wallpaper Engine install dir for the host scanner
//   --warm            reuse one page load for the matrix; default reloads before every
//                     state so open latency and thumbnail transfer are COLD and comparable
//   --keep             keep the throwaway work dir (logs/DSH home/chrome profile)
//
// The lab isolates the host Wallpaper Engine scanner with `DSH_WE_DIR=<work>/no-we`
// (an intentionally invalid install dir), so a developer's real Steam/WE library can
// never leak into the catalog, the request counts or the screenshots. Pass --we-dir to
// exercise a fixture WE library on purpose.
//
// Every written file lives under --out; the throwaway home lives under the OS temp
// dir and is removed at the end unless --keep. The repository, the real DSH profile,
// src/, lib/ and package.json are never modified. Child processes use file-backed
// stdio (no pipes), which also works in the confined DSH sandbox.
//
// Exit codes: 0 = all requested states captured, 1 = at least one capture failed,
// 2 = the lab could not start (missing DSH/browser/pack/install).

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = dirname(HERE)
const SKIN_PACKAGE = 'dsh-client-ui-skin-tianlight'
const SKIN_ATTR = 'data-dsh-tianlight'
const PANEL_HOST = '[data-tl-wall]'
const PANEL_HANDLE = '[data-tl-wall-handle]'
const DSH_BOOT_BUDGET_MS = 120_000
const APPLY_BUDGET_MS = 20_000

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// ---- options ----------------------------------------------------------------
const argv = process.argv.slice(2)
const option = (name, fallback = null) => {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] !== undefined && argv[index + 1].startsWith('--') === false ? argv[index + 1] : fallback
}
const flag = (name) => argv.includes(name)
const dshArg = option('--dsh', process.env.DSH_PKGS_ROOT ?? null)
const chromeArg = option('--chrome', null)
const portArg = option('--port', null)
const skinArg = option('--skin', null)
const outArg = option('--out', null)
const onlyArg = option('--only', null)
const viewportArg = option('--viewports', '1280x900,1024x700,900x650')
const themeArg = option('--themes', 'light,dark')
const langArg = option('--langs', 'en,zh')
const fixturesEnabled = !flag('--no-fixtures')
const shippedEnabled = !flag('--no-shipped')
const titlebarEnabled = !flag('--no-titlebar')
const applyEnabled = !flag('--no-apply')
const weDirArg = option('--we-dir', null)
const warmStates = flag('--warm')
const keep = flag('--keep')

const VIEWPORTS = viewportArg.split(',').map((entry) => {
  const match = /^(\d+)x(\d+)$/.exec(entry.trim())
  if (match === null) fail('--viewports entries must look like 1280x900, got ' + JSON.stringify(entry))
  return { width: Number(match[1]), height: Number(match[2]) }
})
const THEMES = themeArg.split(',').map((entry) => entry.trim())
const LANGS = langArg.split(',').map((entry) => entry.trim())
for (const theme of THEMES) if (['light', 'dark'].includes(theme) === false) fail('--themes takes light|dark, got ' + JSON.stringify(theme))
for (const lang of LANGS) if (['en', 'zh'].includes(lang) === false) fail('--langs takes en|zh, got ' + JSON.stringify(lang))
if (VIEWPORTS.length === 0) fail('--viewports is empty')
const only = onlyArg === null ? null : onlyArg

function fail(message) {
  console.error('panel-lab: ' + message)
  process.exit(2)
}

// ---- locate the harness -----------------------------------------------------
/** The dsh CLI entry (`lib/bin.js`) under a node_modules/@deepseek-ai tree. */
function resolveDshBin(root) {
  const candidates = [
    join(root, 'dsh', 'lib', 'bin.js'),
    join(root, 'lib', 'bin.js'),
    join(root, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'),
  ]
  for (const candidate of candidates) if (existsSync(candidate)) return candidate
  return null
}

if (dshArg === null) fail('pass --dsh <node_modules/@deepseek-ai of a DSH install> (or set DSH_PKGS_ROOT)')
const dshRoot = resolve(dshArg)
const dshBin = resolveDshBin(dshRoot)
if (dshBin === null) fail('no dsh CLI found under ' + dshRoot + ' (expected dsh/lib/bin.js)')
const dshVersion = (() => {
  try {
    return JSON.parse(readFileSync(join(dirname(dshBin), '..', 'package.json'), 'utf8')).version ?? '?'
  } catch {
    return '?'
  }
})()

// ---- locate a browser -------------------------------------------------------
function findChrome() {
  const fromEnv = [chromeArg, process.env.CHROME_PATH, process.env.CHROME_BIN].filter((value) => typeof value === 'string' && value !== '')
  const env = process.env
  const candidates =
    process.platform === 'win32'
      ? [
          `${env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'}\\Microsoft\\Edge\\Application\\msedge.exe`,
          `${env.ProgramFiles ?? 'C:\\Program Files'}\\Microsoft\\Edge\\Application\\msedge.exe`,
          `${env.ProgramFiles ?? 'C:\\Program Files'}\\Google\\Chrome\\Application\\chrome.exe`,
          `${env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'}\\Google\\Chrome\\Application\\chrome.exe`,
          `${env.LOCALAPPDATA ?? ''}\\Google\\Chrome\\Application\\chrome.exe`,
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']
  for (const value of [...fromEnv, ...candidates]) if (existsSync(value)) return value
  return null
}

const chrome = findChrome()
if (chrome === null) fail('no Chrome/Edge found; pass --chrome <path> or set CHROME_PATH')

// ---- process helpers --------------------------------------------------------
function killTree(child) {
  if (child === null || child === undefined || child.pid === undefined || child.exitCode !== null) return
  try {
    child.kill('SIGKILL')
  } catch {
    // already gone
  }
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    } else {
      process.kill(-child.pid, 'SIGKILL')
    }
  } catch {
    // a refused tree kill is fine: the direct child is already terminated
  }
}

/** Spawn with stdio redirected into `<dir>/<name>.log`; returns the log path. */
function spawnLogged(command, args, { cwd, env, logPath, detached = false }) {
  const fd = openSync(logPath, 'w')
  let child
  try {
    child = spawn(command, args, { cwd, env, stdio: ['ignore', fd, fd], detached, windowsHide: true })
  } finally {
    closeSync(fd)
  }
  return child
}

async function pollFile(file, test, timeoutMs, intervalMs = 200) {
  const started = Date.now()
  let last = ''
  while (Date.now() - started < timeoutMs) {
    try {
      last = readFileSync(file, 'utf8')
    } catch {
      last = ''
    }
    const found = test(last)
    if (found !== null && found !== undefined) return found
    await sleep(intervalMs)
  }
  return null
}

// ---- throwaway DSH home -----------------------------------------------------
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const work = join(tmpdir(), 'tl-panel-lab-' + stamp)
const home = join(work, 'home')
const distRoot = join(work, 'dist')
const logs = join(work, 'logs')
mkdirSync(logs, { recursive: true })
// A developer's real Wallpaper Engine / Steam library must never be scanned by a lab
// run: it is not deterministic and its previews are personal content. `DSH_WE_DIR` is
// the host scanner's documented install-dir override; an invalid dir means "no WE".
const weDir = weDirArg === null ? join(work, 'no-wallpaper-engine') : resolve(weDirArg)

async function startDsh(port, tag) {
  const logPath = join(logs, tag + '.log')
  const child = spawnLogged(process.execPath, [dshBin, 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: work,
    // DSH_WE_DIR: keep the host Wallpaper Engine scanner deterministic (see header).
    env: { ...process.env, DSH_HOME: home, DSH_WE_DIR: weDir, NO_COLOR: '1', ELECTRON_RUN_AS_NODE: '1' },
    logPath,
    detached: process.platform !== 'win32',
  })
  const launch = await pollFile(
    logPath,
    (text) => {
      const match = /https?:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+/.exec(text)
      return match === null ? null : match[0]
    },
    DSH_BOOT_BUDGET_MS,
  )
  if (launch === null) {
    killTree(child)
    throw new Error('dsh web did not print a launch URL within ' + DSH_BOOT_BUDGET_MS + ' ms; see ' + logPath)
  }
  return { child, launch, logPath }
}

async function freePort() {
  const { createServer } = await import('node:net')
  return await new Promise((resolvePort, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => resolvePort(port))
    })
  })
}

async function portFree(port) {
  const { connect } = await import('node:net')
  return await new Promise((ok) => {
    const socket = connect({ host: '127.0.0.1', port })
    socket.once('connect', () => {
      socket.destroy()
      ok(false)
    })
    socket.once('error', () => ok(true))
  })
}

async function stopDsh(instance, port, label) {
  const child = instance?.child ?? null
  if (child === null) return
  const exited = new Promise((ok) => {
    if (child.exitCode !== null) {
      ok()
      return
    }
    child.once('exit', () => ok())
    setTimeout(ok, 8_000)
  })
  killTree(child)
  await exited
  const started = Date.now()
  while (Date.now() - started < 15_000) {
    if (await portFree(port)) return
    await sleep(250)
  }
  console.error('panel-lab: the ' + label + ' dsh web process still listens on ' + port + ' after the kill')
}

// ---- minimal CDP client -----------------------------------------------------
class Cdp {
  constructor(webSocketUrl) {
    this.url = webSocketUrl
    this.socket = null
    this.seq = 0
    this.pending = new Map()
    this.consoleErrors = []
    this.exceptions = []
    this.consoleCount = 0
    this.seedId = null
    this.network = []
    this.byRequest = new Map()
  }

  async connect(timeoutMs = 20_000) {
    const socket = new WebSocket(this.url)
    this.socket = socket
    await new Promise((ok, bad) => {
      const timer = setTimeout(() => bad(new Error('CDP websocket open timeout')), timeoutMs)
      socket.onopen = () => {
        clearTimeout(timer)
        ok()
      }
      socket.onerror = () => {
        clearTimeout(timer)
        bad(new Error('CDP websocket error'))
      }
    })
    socket.onmessage = (event) => this.onMessage(JSON.parse(event.data))
    await this.send('Page.enable')
    await this.send('Runtime.enable')
    await this.send('Log.enable')
    await this.send('Network.enable', { maxTotalBufferSize: 200_000_000 })
    await this.send('Performance.enable')
    return this
  }

  onMessage(message) {
    if (message.id !== undefined && this.pending.has(message.id)) {
      const { ok, bad } = this.pending.get(message.id)
      this.pending.delete(message.id)
      if (message.error !== undefined) bad(new Error('CDP ' + message.error.message))
      else ok(message.result)
      return
    }
    if (message.method === 'Runtime.consoleAPICalled') {
      this.consoleCount += 1
      if (message.params.type === 'error' || message.params.type === 'assert') {
        this.consoleErrors.push({
          kind: 'console',
          level: message.params.type,
          text: (message.params.args ?? []).map((arg) => String(arg.value ?? arg.description ?? arg.type)).join(' '),
          url: message.params.stackTrace?.callFrames?.[0]?.url ?? null,
        })
      }
      return
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails ?? {}
      this.exceptions.push({
        kind: 'exception',
        text: detail.text ?? '',
        description: detail.exception?.description ?? '',
        url: detail.url ?? detail.stackTrace?.callFrames?.[0]?.url ?? null,
      })
      return
    }
    if (message.method === 'Log.entryAdded') {
      const entry = message.params.entry ?? {}
      if (entry.level === 'error') this.consoleErrors.push({ kind: 'log', level: entry.level, text: entry.text ?? '', url: entry.url ?? null })
      return
    }
    // ---- network accounting (wallpaper list + thumbnail requests) ----
    if (message.method === 'Network.requestWillBeSent') {
      const params = message.params ?? {}
      const entry = {
        requestId: params.requestId,
        url: params.request?.url ?? '',
        type: params.type ?? 'Other',
        method: params.request?.method ?? 'GET',
        startMs: Date.now(),
        status: null,
        encodedBytes: null,
        failed: null,
      }
      this.byRequest.set(params.requestId, entry)
      this.network.push(entry)
      if (this.network.length > 6000) this.network.splice(0, 2000)
      return
    }
    if (message.method === 'Network.responseReceived') {
      const params = message.params ?? {}
      const entry = this.byRequest.get(params.requestId)
      if (entry !== undefined) {
        entry.status = params.response?.status ?? null
        entry.mimeType = params.response?.mimeType ?? null
        entry.fromCache = params.response?.fromDiskCache === true || params.response?.fromMemoryCache === true
      }
      return
    }
    if (message.method === 'Network.loadingFinished') {
      const params = message.params ?? {}
      const entry = this.byRequest.get(params.requestId)
      if (entry !== undefined) entry.encodedBytes = params.encodedDataLength ?? null
      return
    }
    if (message.method === 'Network.loadingFailed') {
      const params = message.params ?? {}
      const entry = this.byRequest.get(params.requestId)
      if (entry !== undefined) entry.failed = params.errorText ?? 'failed'
    }
  }

  send(method, params = {}, timeoutMs = 30_000) {
    const id = ++this.seq
    return new Promise((ok, bad) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        bad(new Error('CDP timeout ' + method))
      }, timeoutMs)
      this.pending.set(id, {
        ok: (value) => {
          clearTimeout(timer)
          ok(value)
        },
        bad: (error) => {
          clearTimeout(timer)
          bad(error)
        },
      })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  async eval(expression, timeoutMs = 30_000) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, timeoutMs)
    if (result.exceptionDetails !== undefined) {
      const detail = result.exceptionDetails
      throw new Error('page JS error: ' + String(detail.exception?.description ?? detail.text))
    }
    return result.result?.value
  }

  async waitFor(expression, timeoutMs, intervalMs = 150) {
    const started = Date.now()
    let last = null
    while (Date.now() - started <= timeoutMs) {
      try {
        last = await this.eval('(() => { try { return (' + expression + ') } catch (error) { return "JS_ERROR: " + String(error) } })()')
      } catch (error) {
        last = 'CDP_ERROR: ' + error.message
      }
      if (last === true) return { ok: true, elapsedMs: Date.now() - started, last }
      await sleep(intervalMs)
    }
    return { ok: false, elapsedMs: Date.now() - started, last }
  }

  async seed(style, lang = 'en') {
    if (this.seedId !== null) {
      await this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: this.seedId })
      this.seedId = null
    }
    const source = `(() => {
      try {
        localStorage.setItem('tianlight.lowpower', 'off');
        localStorage.setItem('tianlight.splash.forceMotion', '1');
        localStorage.setItem('tianlight.splash.style', ${JSON.stringify(style)});
        sessionStorage.removeItem('tianlight.splash.seen.v1');
        localStorage.setItem('tianlight.language', ${JSON.stringify(lang)});
      } catch (error) { /* storage can be blocked; the lab then fails loudly */ }
    })()`
    const result = await this.send('Page.addScriptToEvaluateOnNewDocument', { source })
    this.seedId = result.identifier ?? null
  }

  async reload() {
    await this.send('Page.reload', { ignoreCache: false })
  }

  async screenshot(path) {
    const shot = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, Buffer.from(shot.data, 'base64'))
    return path
  }

  networkIndex() {
    return this.network.length
  }

  networkSlice(index) {
    return this.network.slice(index)
  }

  consoleMark() {
    return { errors: this.consoleErrors.length, exceptions: this.exceptions.length }
  }

  consoleSlice(mark) {
    return {
      consoleErrors: this.consoleErrors.slice(mark.errors),
      exceptions: this.exceptions.slice(mark.exceptions),
      totalConsoleCalls: this.consoleCount,
    }
  }

  async metrics() {
    try {
      const result = await this.send('Performance.getMetrics')
      const map = {}
      for (const metric of result.metrics ?? []) map[metric.name] = metric.value
      return map
    } catch {
      return {}
    }
  }

  close() {
    try {
      this.socket?.close()
    } catch {
      // already closed
    }
  }
}

async function attach(debugPort, pagePort, timeoutMs = 30_000) {
  const started = Date.now()
  let last = null
  while (Date.now() - started <= timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`)
      const targets = await response.json()
      const target = targets.find((entry) => entry.type === 'page' && entry.url.includes(`127.0.0.1:${pagePort}`))
      if (target !== undefined && typeof target.webSocketDebuggerUrl === 'string') {
        return await new Cdp(target.webSocketDebuggerUrl).connect()
      }
      last = `no page target yet (${targets.length} target(s))`
    } catch (error) {
      last = error instanceof Error ? error.message : String(error)
    }
    await sleep(250)
  }
  throw new Error('could not attach to Chrome on :' + debugPort + ': ' + last)
}

// ---- deterministic PNG fixtures ---------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    table[index] = value >>> 0
  }
  return table
})()

function crc32(buffer) {
  let value = 0xffffffff
  for (let index = 0; index < buffer.length; index += 1) value = CRC_TABLE[(value ^ buffer[index]) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

/**
 * A deterministic smooth-gradient PNG (truecolor, no dependencies). `hue` is in
 * turns; brightness shifts help distinguish cards. Smooth fields compress well, so
 * the 4K fixture stays a few hundred KB while still decoding to 8.3 MP.
 */
function makePng(width, height, hue, bright = 1) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  const rowLength = width * 3 + 1
  const raw = Buffer.alloc(rowLength * height)
  const tau = Math.PI * 2
  let offset = 0
  for (let y = 0; y < height; y += 1) {
    raw[offset] = 0
    offset += 1
    for (let x = 0; x < width; x += 1) {
      const u = x / width
      const v = y / height
      const wave = Math.sin(u * tau * 1.3 + hue * tau) * 0.5 + Math.sin(v * tau * 0.9 + hue * 3) * 0.5
      const r = Math.max(0, Math.min(255, Math.round(110 + bright * 80 * Math.sin((hue + u * 0.9) * tau) + wave * 26)))
      const g = Math.max(0, Math.min(255, Math.round(120 + bright * 70 * Math.sin((hue + 0.33 + v * 0.7) * tau) + wave * 22)))
      const b = Math.max(0, Math.min(255, Math.round(135 + bright * 70 * Math.sin((hue + 0.66 + u * 0.4) * tau) + wave * 20)))
      raw[offset] = r
      raw[offset + 1] = g
      raw[offset + 2] = b
      offset += 3
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 1 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const FIXTURES = [
  { name: 'lab-00-4k.png', width: 3840, height: 2160, hue: 0.55, bright: 1.1 },
  { name: 'lab-01-sunrise.png', width: 960, height: 600, hue: 0.08, bright: 1.15 },
  { name: 'lab-02-clouds.png', width: 960, height: 600, hue: 0.52, bright: 1.05 },
  { name: 'lab-03-forest.png', width: 960, height: 600, hue: 0.3, bright: 0.9 },
  { name: 'lab-04-night.png', width: 960, height: 600, hue: 0.62, bright: 0.55 },
  { name: 'lab-05-harbor.png', width: 960, height: 600, hue: 0.45, bright: 0.95 },
  { name: 'lab-06-meadow.png', width: 960, height: 600, hue: 0.22, bright: 1.1 },
  { name: 'lab-07-desert.png', width: 1200, height: 900, hue: 0.11, bright: 1.1 },
  { name: 'lab-08-portrait.png', width: 600, height: 1200, hue: 0.72, bright: 0.9 },
  { name: 'lab-09-very-long-filename-for-clipping-and-overflow-testing.png', width: 960, height: 600, hue: 0.01, bright: 1 },
]

function writeFixtures(assetsDir) {
  mkdirSync(assetsDir, { recursive: true })
  const written = []
  for (const fixture of FIXTURES) {
    const target = join(assetsDir, fixture.name)
    const existed = existsSync(target)
    if (!existed) writeFileSync(target, makePng(fixture.width, fixture.height, fixture.hue, fixture.bright))
    written.push({ name: fixture.name, width: fixture.width, height: fixture.height, bytes: statSync(target).size, existed })
  }
  return written
}

// ---- page-side probes -------------------------------------------------------
/** Open the panel from the edge handle and time every first-paint milestone. */
const OPEN_PROBE = String.raw`(async () => {
  const now = () => performance.now();
  const raf = () => new Promise((done) => requestAnimationFrame(() => done()));
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const q = (selector, root) => (root || document).querySelector(selector);
  const all = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const host = () => q('[data-tl-wall]');
  const handle = q('[data-tl-wall-handle]');
  if (handle === null) return { ok: false, reason: 'no wallpaper handle' };
  if (host() !== null && host().hasAttribute('data-tl-open')) return { ok: false, reason: 'panel already open' };
  // Lab diagnostics: record what removes data-tl-open and the events around it.
  globalThis.__tlLabCloseLog = [];
  globalThis.__tlLabEvents = [];
  try {
    const mo = new MutationObserver((records) => {
      for (const record of records) {
        const target = record.target;
        if (target instanceof Element && target.matches('[data-tl-wall]')) {
          globalThis.__tlLabCloseLog.push({
            at: Math.round(performance.now()),
            open: target.hasAttribute('data-tl-open'),
            active: document.activeElement === null ? '' : String(document.activeElement.tagName) + ':' + String(document.activeElement.className || '').slice(0, 60),
          });
        }
      }
    });
    mo.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-tl-open'] });
  } catch (error) {
    globalThis.__tlLabCloseLog.push({ error: String(error) });
  }
  for (const type of ['click', 'keydown', 'pointerdown']) {
    document.addEventListener(type, (event) => {
      globalThis.__tlLabEvents.push({
        type,
        at: Math.round(performance.now()),
        target: event.target instanceof Element ? String(event.target.tagName) + '.' + String(event.target.className || '').slice(0, 50) : '',
        key: event.key === undefined ? '' : String(event.key),
        trusted: event.isTrusted,
      });
    }, true);
  }
  const t0 = now();
  handle.click();
  const waitFor = async (test, budget) => {
    const started = now();
    while (now() - started <= budget) {
      let value = false;
      try { value = test(); } catch (error) { value = false; }
      if (value) return now() - t0;
      await raf();
    }
    return -1;
  };
  const result = { ok: true, visibility: document.visibilityState, handleLabel: String(handle.textContent || '').trim(), timeOrigin: performance.timeOrigin, href: String(location.href) };
  result.openAttrMs = await waitFor(() => host() !== null && host().hasAttribute('data-tl-open'), 3000);
  result.innerMs = await waitFor(() => q('[data-tl-wall] [data-tl-view]') !== null, 3000);
  const inner = q('[data-tl-wall] [data-tl-view]');
  result.view = inner === null ? null : inner.getAttribute('data-tl-view');
  result.statusMs = await waitFor(() => q('[data-tl-wall] [data-tl-pick-status]') !== null, 3000);
  result.cardsMs = await waitFor(() => all('[data-tl-wall] [data-tl-wall-card]').length > 1, 8000);
  result.thumbMs = await waitFor(() => {
    const nodes = all('[data-tl-wall] img, [data-tl-wall] video');
    return nodes.some((node) => node.tagName === 'IMG' ? node.complete === true && node.naturalWidth > 0 : node.readyState >= 1);
  }, 8000);
  result.visibleThumbsMs = await waitFor(() => {
    const hostNode = host();
    if (hostNode === null) return false;
    const box = hostNode.getBoundingClientRect();
    const images = all('[data-tl-wall] img').filter((node) => {
      const r = node.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && r.bottom > box.top && r.top < box.bottom;
    });
    return images.length === 0 || images.every((node) => node.complete === true);
  }, 6000);
  if (document.fonts !== undefined && document.fonts.status !== 'loaded') {
    await Promise.race([document.fonts.ready, sleep(2000)]);
  }
  await raf();
  await raf();
  result.settledMs = now() - t0;
  result.cardCount = all('[data-tl-wall] [data-tl-wall-card]').length;
  return result;
})()`

/** Read the panel's layout, overflow, thumbnail and labelling facts. */
const PANEL_FACTS = String.raw`(() => {
  const q = (selector, root) => (root || document).querySelector(selector);
  const all = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const text = (node) => String(node === null || node === undefined ? '' : (node.textContent || '')).replace(/\s+/g, ' ').trim();
  const rectOf = (node) => { const r = node.getBoundingClientRect(); return { left: Math.round(r.left * 100) / 100, top: Math.round(r.top * 100) / 100, right: Math.round(r.right * 100) / 100, bottom: Math.round(r.bottom * 100) / 100, width: Math.round(r.width * 100) / 100, height: Math.round(r.height * 100) / 100 }; };
  const hosts = all('[data-tl-wall]');
  // The skin re-mounts its host on a module reload, and a stale closed host can
  // survive next to the live one. Measure the OPEN host (fall back to the first).
  const host = hosts.find((node) => node.hasAttribute('data-tl-open')) || hosts[0];
  if (host === undefined || host === null) return { open: false, reason: 'no wall host' };
  const inner = q('.tl-wall-inner', host);
  const sticky = q('.tl-wall-sticky', host);
  const hostRect = rectOf(host);
  const tiny = 0.75;
  const isShown = (node) => {
    const cs = getComputedStyle(node);
    const r = node.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && r.width > 1 && r.height > 1;
  };
  const interactiveSelector = 'button, [role=button], a[href], input, select, textarea, summary';
  const interactive = all(interactiveSelector, host).filter(isShown);
  const labelOf = (node) => {
    const aria = node.getAttribute('aria-label');
    if (aria !== null && aria.trim() !== '') return aria.trim().slice(0, 100);
    const title = node.getAttribute('title');
    if (title !== null && title.trim() !== '') return title.trim().slice(0, 100);
    const own = text(node);
    if (own !== '') return own.slice(0, 100);
    const placeholder = node.getAttribute('placeholder');
    return placeholder === null ? node.tagName.toLowerCase() : String(placeholder).slice(0, 100);
  };
  const controls = interactive.map((node) => {
    const r = node.getBoundingClientRect();
    return {
      label: labelOf(node),
      tag: node.tagName.toLowerCase(),
      classes: String(node.className || '').slice(0, 100),
      top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right),
      clippedTop: r.top < hostRect.top - 1,
      clippedBottom: r.bottom > hostRect.bottom + 1,
      outsideX: r.left < hostRect.left - 2 || r.right > hostRect.right + 2,
      textClipped: node.scrollWidth > node.clientWidth + 1,
      inViewport: r.bottom > 0 && r.top < innerHeight + 0.5 && r.right > 0 && r.left < innerWidth + 0.5,
      aboveFold: r.top < innerHeight && r.bottom > 0,
    };
  });
  const images = all('img', host).map((node) => {
    const r = node.getBoundingClientRect();
    return {
      src: String(node.currentSrc || node.src || '').replace(location.origin, '').slice(-90),
      decoded: node.complete === true && node.naturalWidth > 0,
      broken: node.complete === true && node.naturalWidth === 0,
      complete: node.complete === true,
      naturalWidth: node.naturalWidth, naturalHeight: node.naturalHeight,
      cssWidth: Math.round(r.width * 100) / 100, cssHeight: Math.round(r.height * 100) / 100,
      loading: node.getAttribute('loading'), alt: node.getAttribute('alt'),
      inViewport: r.width > 1 && r.top < innerHeight && r.bottom > 0,
    };
  });
  const videos = all('video', host).map((node) => {
    const r = node.getBoundingClientRect();
    return {
      src: String(node.currentSrc || node.src || '').replace(location.origin, '').slice(-90),
      readyState: node.readyState, networkState: node.networkState,
      videoWidth: node.videoWidth, videoHeight: node.videoHeight,
      preload: node.getAttribute('preload'), paused: node.paused,
      frameDecoded: node.dataset !== undefined && node.dataset.tlThumb !== undefined,
      cssWidth: Math.round(r.width * 100) / 100, cssHeight: Math.round(r.height * 100) / 100,
      inViewport: r.width > 1 && r.top < innerHeight && r.bottom > 0,
    };
  });
  const groups = all('[data-tl-group]', host).filter((node) => getComputedStyle(node).display !== 'none').map((node) => {
    const r = node.getBoundingClientRect();
    const title = q('.tl-wall-group-title', node);
    return { group: node.getAttribute('data-tl-group'), open: node.open === true, title: title === null ? '' : text(title), top: Math.round(r.top), height: Math.round(r.height), inViewport: r.top < innerHeight && r.bottom > 0 };
  });
  const sections = inner === null ? [] : Array.from(inner.children).filter((node) => getComputedStyle(node).display !== 'none').map((node) => {
    const r = node.getBoundingClientRect();
    const attrs = Array.from(node.attributes).filter((attr) => attr.name.startsWith('data-tl')).map((attr) => attr.name + (attr.value === '' ? '' : '=' + attr.value)).slice(0, 5);
    return { node: node.tagName.toLowerCase(), classes: String(node.className || '').slice(0, 80), attrs, top: Math.round(r.top), height: Math.round(r.height) };
  });
  const cards = all('[data-tl-wall-card]', host).map((node) => {
    const r = node.getBoundingClientRect();
    return { name: text(q('.tl-wall-name', node)) || text(node).slice(0, 60), url: node.getAttribute('data-tl-url'), kind: node.getAttribute('data-tl-kind') || 'auto', active: node.hasAttribute('data-active'), top: Math.round(r.top), bottom: Math.round(r.bottom), inViewport: r.top < innerHeight && r.bottom > 0 };
  });
  const cs = getComputedStyle(host);
  const labels = all('.tl-wall-view-switch button', host).map((node) => text(node));
  return {
    open: host.hasAttribute('data-tl-open'),
    hostCount: hosts.length,
    timeOrigin: performance.timeOrigin,
    href: String(location.href),
    closeLog: Array.isArray(globalThis.__tlLabCloseLog) ? globalThis.__tlLabCloseLog.slice(-10) : [],
    labEvents: Array.isArray(globalThis.__tlLabEvents) ? globalThis.__tlLabEvents.slice(-12) : [],
    view: inner === null ? null : inner.getAttribute('data-tl-view'),
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, visibility: document.visibilityState },
    host: { rect: hostRect, scrollWidth: host.scrollWidth, scrollHeight: host.scrollHeight, clientWidth: host.clientWidth, clientHeight: host.clientHeight, scrollTop: host.scrollTop, offsetWidth: host.offsetWidth, offsetHeight: host.offsetHeight, overflowY: cs.overflowY, overflowX: cs.overflowX, transform: cs.transform, zIndex: cs.zIndex, backgroundColor: cs.backgroundColor, borderLeftWidth: cs.borderLeftWidth, borderRightWidth: cs.borderRightWidth },
    inner: inner === null ? null : { rect: rectOf(inner), scrollHeight: inner.scrollHeight, clientHeight: inner.clientHeight },
    sticky: sticky === null ? null : { rect: rectOf(sticky), position: getComputedStyle(sticky).position },
    document: { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, bodyScrollWidth: document.body === null ? null : document.body.scrollWidth, horizontalScroll: document.documentElement.scrollWidth > innerWidth + 1 },
    chrome: { hasWindowsTitlebar: document.documentElement.hasAttribute('data-windows-titlebar'), titlebarHeight: getComputedStyle(document.documentElement).getPropertyValue('--dsh-windows-titlebar-height').trim(), fullscreen: document.documentElement.hasAttribute('data-fullscreen') },
    scheme: { dark: document.body.hasAttribute('data-ds-dark-theme'), skinAttr: document.body.getAttribute('data-dsh-tianlight') },
    labels: {
      title: text(q('.tl-font-title', host)),
      moreSettings: text(q('[data-tl-more-settings]', host)),
      backQuick: text(q('[data-tl-back-quick]', host)),
      viewSwitch: labels,
      filters: all('.tl-wall-filter-chip', host).map((node) => text(node)),
      closeAria: (q('.tl-font-close', host) === null ? null : q('.tl-font-close', host).getAttribute('aria-label')),
      handle: text(q('[data-tl-wall-handle]')),
      languageKey: (() => { try { return localStorage.getItem('tianlight.language'); } catch (error) { return null; } })(),
    },
    controls: controls.slice(0, 250),
    clippedControls: controls.filter((control) => control.clippedTop || control.clippedBottom || control.outsideX).slice(0, 40),
    textClippedControls: controls.filter((control) => control.textClipped).slice(0, 40),
    controlsOutsideViewport: controls.filter((control) => control.inViewport === false).slice(0, 40),
    visibleLabels: Array.from(new Set(controls.filter((control) => control.inViewport).map((control) => control.label))).slice(0, 80),
    controlCount: controls.length,
    cardCount: cards.length,
    visibleCardCount: cards.filter((card) => card.inViewport).length,
    firstCardTop: cards.length === 0 ? null : cards[0].top,
    firstWallpaperCardTop: (() => { const first = cards.find((card) => card.kind !== 'auto'); return first === undefined ? null : first.top; })(),
    cards,
    images,
    videos,
    imageStats: { total: images.length, decoded: images.filter((image) => image.decoded).length, broken: images.filter((image) => image.broken).length, pending: images.filter((image) => image.complete !== true).length, inViewport: images.filter((image) => image.inViewport).length },
    videoStats: { total: videos.length, metadata: videos.filter((video) => video.readyState >= 1).length, frameDecoded: videos.filter((video) => video.readyState >= 2 || video.frameDecoded).length, inViewport: videos.filter((video) => video.inViewport).length },
    groups,
    sections,
    inUseCount: all('[data-tl-in-use]', host).length,
    activeCards: all('[data-tl-wall-card][data-active]', host).length,
    scroll: { canScroll: host.scrollHeight > host.clientHeight + 1, overflowPx: host.scrollHeight - host.clientHeight, horizontalOverflowPx: host.scrollWidth - host.clientWidth },
    resources: performance.getEntriesByType('resource').filter((entry) => entry.name.indexOf('/skin-tianlight/') >= 0 || entry.name.indexOf('/_wallpapers') >= 0 || entry.name.indexOf('/api/') >= 0).slice(-90).map((entry) => ({ name: String(entry.name).replace(location.origin, ''), initiatorType: entry.initiatorType, duration: Math.round(entry.duration * 10) / 10, transferSize: entry.transferSize, encodedBodySize: entry.encodedBodySize, decodedBodySize: entry.decodedBodySize })),
  };
})()`

const SWITCH_PROBE_TEMPLATE = String.raw`(async () => {
  const raf = () => new Promise((done) => requestAnimationFrame(() => done()));
  const want = VIEW_JSON;
  const q = (selector) => document.querySelector(selector);
  const inner = q('[data-tl-wall] [data-tl-view]');
  const t0 = performance.now();
  const trigger = want === 'advanced' ? q('[data-tl-wall] [data-tl-more-settings]') : q('[data-tl-wall] [data-tl-back-quick]');
  if (trigger === null) return { ok: false, reason: 'view trigger missing', want };
  trigger.click();
  const waitFor = async (test, budget) => {
    const started = performance.now();
    while (performance.now() - started <= budget) {
      let value = false;
      try { value = test(); } catch (error) { value = false; }
      if (value) return performance.now() - t0;
      await raf();
    }
    return -1;
  };
  const applied = await waitFor(() => q('[data-tl-wall] [data-tl-view]') !== null && q('[data-tl-wall] [data-tl-view]').getAttribute('data-tl-view') === want, 4000);
  const groups = await waitFor(() => document.querySelectorAll('[data-tl-wall] [data-tl-group]').length > 0, 3000);
  await raf();
  await raf();
  return { ok: applied >= 0, want, appliedMs: applied, groupsMs: groups, settledMs: performance.now() - t0 };
})()`

const SCROLL_PROBE = String.raw`(async () => {
  const raf = () => new Promise((done) => requestAnimationFrame(() => done()));
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const host = document.querySelector('[data-tl-wall]');
  if (host === null) return { ok: false, reason: 'no host' };
  const before = { scrollTop: host.scrollTop, scrollHeight: host.scrollHeight, clientHeight: host.clientHeight };
  const t0 = performance.now();
  host.scrollTop = host.scrollHeight;
  const waitFor = async (test, budget) => {
    const started = performance.now();
    while (performance.now() - started <= budget) {
      let value = false;
      try { value = test(); } catch (error) { value = false; }
      if (value) return performance.now() - t0;
      await raf();
    }
    return -1;
  };
  const loadedMs = await waitFor(() => {
    const box = host.getBoundingClientRect();
    const images = Array.from(host.querySelectorAll('img')).filter((node) => {
      const r = node.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && r.bottom > box.top && r.top < box.bottom;
    });
    return images.length === 0 || images.every((node) => node.complete === true);
  }, 5000);
  await sleep(250);
  await raf();
  await raf();
  return { ok: true, before, after: { scrollTop: host.scrollTop, scrollHeight: host.scrollHeight, clientHeight: host.clientHeight }, loadedMs, settledMs: performance.now() - t0 };
})()`

const APPLY_PROBE_TEMPLATE = String.raw`(async () => {
  const raf = () => new Promise((done) => requestAnimationFrame(() => done()));
  const q = (selector) => document.querySelector(selector);
  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const scene = q('[data-tl-scene]');
  const host = q('[data-tl-wall]');
  if (scene === null) return { ok: false, reason: 'no scene' };
  if (host === null) return { ok: false, reason: 'no panel' };
  const target = all('[data-tl-wall-card]').find((node) => String(node.getAttribute('data-tl-url') || '').indexOf(NEEDLE_JSON) >= 0);
  if (target === undefined) return { ok: false, reason: 'target card not found', needle: NEEDLE_JSON };
  const cardName = String((target.querySelector('.tl-wall-name') || {}).textContent || '').trim();
  const cardUrl = target.getAttribute('data-tl-url');
  const before = {
    media: scene.getAttribute('data-tl-media'), file: scene.getAttribute('data-tl-file'), state: scene.getAttribute('data-tl-state'), play: scene.getAttribute('data-tl-play'),
    width: scene.getAttribute('data-tl-width'), height: scene.getAttribute('data-tl-height'),
    sceneBackground: getComputedStyle(scene).backgroundImage,
  };
  const t0 = performance.now();
  target.click();
  const waitFor = async (test, budget) => {
    const started = performance.now();
    while (performance.now() - started <= budget) {
      let value = false;
      try { value = test(); } catch (error) { value = false; }
      if (value) return performance.now() - t0;
      await raf();
    }
    return -1;
  };
  const ringMs = await waitFor(() => target.hasAttribute('data-active'), 2000);
  const activeCountMs = await waitFor(() => all('[data-tl-wall] [data-tl-in-use]').length > 0, 2500);
  const fileMs = await waitFor(() => scene.getAttribute('data-tl-file') === (cardUrl || '').slice((cardUrl || '').lastIndexOf('/') + 1), 6000);
  const photoReadyMs = await waitFor(() => q('[data-tl-scene] [data-tl-photo][data-tl-ready]') !== null, 12000);
  const naturalSizeMs = await waitFor(() => {
    const width = Number(scene.getAttribute('data-tl-width') || 0);
    const height = Number(scene.getAttribute('data-tl-height') || 0);
    return width > 0 && height > 0;
  }, 12000);
  const stateMs = await waitFor(() => ['ready', 'playing'].indexOf(String(scene.getAttribute('data-tl-state') || '')) >= 0, 12000);
  await raf();
  await raf();
  const paintMs = performance.now() - t0;
  const photo = q('[data-tl-scene] [data-tl-photo]');
  return {
    ok: true,
    target: { name: cardName, url: cardUrl, kind: target.getAttribute('data-tl-kind') },
    before,
    ringMs, activeCountMs, fileMs, photoReadyMs, naturalSizeMs, stateMs, paintMs,
    after: {
      media: scene.getAttribute('data-tl-media'), file: scene.getAttribute('data-tl-file'), state: scene.getAttribute('data-tl-state'), play: scene.getAttribute('data-tl-play'),
      width: scene.getAttribute('data-tl-width'), height: scene.getAttribute('data-tl-height'),
      photoReady: photo === null ? null : photo.hasAttribute('data-tl-ready'),
      photoRole: photo === null ? null : photo.getAttribute('data-tl-photo-role'),
      photoHidden: photo === null ? null : photo.hidden,
      videoHidden: q('[data-tl-scene] video') === null ? null : q('[data-tl-scene] video').hidden,
      sceneBackground: getComputedStyle(scene).backgroundImage,
      activeCards: all('[data-tl-wall-card][data-active]').length,
      inUse: all('[data-tl-wall] [data-tl-in-use]').length,
    },
  };
})()`

const CLOSE_PROBE = String.raw`(() => {
  const host = document.querySelector('[data-tl-wall]');
  if (host === null) return { ok: true, already: true };
  const close = host.querySelector('.tl-font-close');
  if (close !== null) close.click();
  return { ok: true, clicked: close !== null };
})()`

const MODAL_PROBE = String.raw`(() => {
  const visible = (node) => {
    const r = node.getBoundingClientRect();
    const cs = getComputedStyle(node);
    return r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  };
  const dialogs = Array.from(document.querySelectorAll('[role=dialog]')).filter((node) => {
    if (visible(node) === false) return false;
    // The skin's own panel also registers role=dialog. Never let the lab click its
    // close button as if it were a product modal (that closed the panel between the
    // screenshot and the measurements in earlier runs).
    return node.closest('[data-tl-wall], [data-tl-font-panel], [data-tl-hub], [data-tl-menu], [data-tl-settings]') === null;
  });
  if (dialogs.length === 0) return { found: false, dialogs: 0 };
  const labels = ['关闭', 'Close', '×', '✕', '我知道了', '知道了', '继续', 'Continue', '开始使用', '稍后', '以后', '跳过', 'Not now', 'Later', 'Skip', 'Got it', 'Dismiss'];
  const buttons = Array.from(document.querySelectorAll('button, [role=button]')).filter(visible);
  for (const button of buttons) {
    const text = String(button.textContent || '').trim();
    const aria = String(button.getAttribute('aria-label') || '').trim();
    if (button.closest('[data-tl-wall], [data-tl-font-panel], [data-tl-hub], [data-tl-menu], [data-tl-settings]') !== null) continue;
    const inDialog = button.closest('[role=dialog]') !== null;
    if (inDialog === false) continue;
    if (labels.indexOf(text) >= 0 || labels.indexOf(aria) >= 0 || /^(close|关闭|dismiss)/i.test(aria)) {
      const r = button.getBoundingClientRect();
      return { found: true, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), dialogs: dialogs.length, label: text || aria };
    }
  }
  return { found: false, dialogs: dialogs.length };
})()`

// ---- lab helpers ------------------------------------------------------------
function sanitizeId(value) {
  return String(value).replace(/[^a-z0-9-]+/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
}

function stripOrigin(url) {
  try {
    const parsed = new URL(url)
    return parsed.pathname + (parsed.search === '' ? '' : '?' + parsed.searchParams.toString())
  } catch {
    return String(url)
  }
}

function summarizeNetwork(entries, consoleMark, consoleSlice) {
  const byType = {}
  const relevant = []
  let bytes = 0
  let fromCacheCount = 0
  let failedCount = 0
  for (const entry of entries) {
    byType[entry.type] = (byType[entry.type] ?? 0) + 1
    if (typeof entry.encodedBytes === 'number') bytes += entry.encodedBytes
    if (entry.fromCache === true) fromCacheCount += 1
    if (typeof entry.failed === 'string') failedCount += 1
    const path = stripOrigin(entry.url)
    if (/^\/(skin-tianlight|_wallpapers|api)\//.test(path) || path.indexOf('/skin-tianlight') === 0) {
      relevant.push({
        path,
        type: entry.type,
        status: entry.status,
        encodedBytes: entry.encodedBytes,
        failed: entry.failed,
        fromCache: entry.fromCache === true,
      })
    }
  }
  return {
    totalRequests: entries.length,
    byType,
    transferBytes: bytes,
    fromCacheRequests: fromCacheCount,
    failedRequests: failedCount,
    relevantRequests: relevant.slice(0, 150),
    consoleErrors: consoleSlice === undefined ? 0 : consoleSlice.consoleErrors.length,
    consoleMark,
  }
}

function perfDelta(before, after) {
  const keys = ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'LayoutCount', 'RecalcStyleCount', 'JSHeapUsedSize', 'Nodes']
  const out = {}
  for (const key of keys) {
    if (typeof before?.[key] === 'number' && typeof after?.[key] === 'number') out[key] = Math.round((after[key] - before[key]) * 1000) / 1000
  }
  return out
}

async function evalJson(cdp, expression, timeoutMs = 60_000) {
  return await cdp.eval(expression, timeoutMs)
}

async function dismissModals(cdp) {
  let clicks = 0
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const target = await evalJson(cdp, MODAL_PROBE, 10_000)
    if (target === null || target.found !== true) break
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 })
    clicks += 1
    await sleep(360)
  }
  return clicks
}

/** Park the pointer in the top-left corner: a resting pointer over a card highlights
 *  it, and the companion cat pops a speech bubble when the pointer sits on it — both
 *  would make "BEFORE" frames depend on where the last click landed. */
async function parkMouse(cdp) {
  try {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' })
  } catch {
    // a closed page cannot be moved; the caller fails loudly later
  }
}

async function setViewport(cdp, width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
    screenWidth: width,
    screenHeight: height,
  })
  await sleep(120)
}

/** Wait until the freshly loaded page is past the splash and has a rendered shell. */
async function waitForApp(cdp, composerBudget = 15_000) {
  const applied = await cdp.waitFor(`document.body !== null && document.body.hasAttribute(${JSON.stringify(SKIN_ATTR)})`, 40_000)
  const composer = await cdp.waitFor('(() => { const el = document.querySelector("[data-tl-composer], [data-composer-card]"); if (el === null) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()', composerBudget)
  const root = await cdp.waitFor('(() => { const el = document.querySelector("#root"); if (el === null) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()', 10_000)
  await sleep(300)
  return { applied: applied.ok, appliedMs: applied.elapsedMs, composer: composer.ok, root: root.ok }
}

/** Reload with the splash disabled (the film would add 18.5 s to every boot). */
async function seedAndReload(cdp, lang) {
  await cdp.seed('off', lang)
  await cdp.reload()
  const ready = await waitForApp(cdp)
  const modalClicks = await dismissModals(cdp)
  const languageKey = await cdp.eval('(() => { try { return localStorage.getItem("tianlight.language"); } catch (error) { return null; } })()', 10_000)
  return { ...ready, modalClicks, languageKey }
}

/** Reload one state on a clean page so every capture starts cold (cache disabled). */
async function reloadForState(cdp) {
  await cdp.reload()
  const ready = await waitForApp(cdp)
  const modalClicks = await dismissModals(cdp)
  return { ...ready, modalClicks }
}

async function ensureTheme(cdp, mode) {
  const result = await evalJson(
    cdp,
    `(() => {
      const api = globalThis.tianlightAppearance;
      if (api === null || api === undefined) return { api: false };
      try { api.apply({ transition: 'off' }); } catch (transitionError) { return { api: true, transitionError: String(transitionError) }; }
      try { api.apply({ mode: ${JSON.stringify(mode)} }); } catch (modeError) { return { api: true, modeError: String(modeError) }; }
      return { api: true, state: typeof api.state === 'function' ? api.state() : null };
    })()`,
    15_000,
  )
  const wantDark = mode === 'dark'
  const flip = await cdp.waitFor(`document.body !== null && document.body.hasAttribute('data-ds-dark-theme') === ${wantDark}`, 6000)
  if (flip.ok) return { requested: mode, applied: true, fallback: false, api: result }
  // Fallback: drive the scheme attribute the skin's CSS keys off, so the capture still
  // exercises both schemes; flagged in metrics so nobody mistakes it for a real flip.
  await cdp.eval(`(() => { document.body.toggleAttribute('data-ds-dark-theme', ${wantDark}); return document.body.hasAttribute('data-ds-dark-theme'); })()`, 10_000)
  return { requested: mode, applied: false, fallback: true, api: result, flipLast: flip.last }
}

async function openPanel(cdp) {
  return await evalJson(cdp, OPEN_PROBE, 45_000)
}

async function panelFacts(cdp) {
  return await evalJson(cdp, PANEL_FACTS, 30_000)
}

async function closePanel(cdp) {
  await evalJson(cdp, CLOSE_PROBE, 10_000)
  const closed = await cdp.waitFor(`(() => { const host = document.querySelector('[data-tl-wall]'); return host === null || host.hasAttribute('data-tl-open') === false; })()`, 4000)
  await sleep(120)
  return closed.ok
}

// ---- capture phases ---------------------------------------------------------
async function capturePanelState(context, spec) {
  const { cdp, outDir, run } = context
  const { id, width, height, theme, lang, catalog, titlebar, bottomShot } = spec
  const started = Date.now()
  const state = {
    id,
    catalog,
    viewport: { width, height },
    theme,
    lang,
    titlebar: titlebar === true ? 40 : null,
    capturedAt: new Date().toISOString(),
  }
  await setViewport(cdp, width, height)
  if (warmStates !== true) {
    try {
      state.reload = await reloadForState(cdp)
    } catch (error) {
      state.reload = { error: error instanceof Error ? error.message : String(error) }
    }
  }
  state.themeState = await ensureTheme(cdp, theme)
  if (state.themeState.fallback === true) state.theme = theme + '(attr-fallback)'
  if (titlebar === true) {
    await cdp.eval(`(() => { const html = document.documentElement; html.setAttribute('data-windows-titlebar', ''); html.style.setProperty('--dsh-windows-titlebar-height', '40px'); return true; })()`, 10_000)
    await sleep(120)
  }
  const mark = cdp.consoleMark()
  const networkMark = cdp.networkIndex()
  const perfBefore = await cdp.metrics()
  // Dismiss a product first-run/login dialog BEFORE opening the panel. The panel's
  // scrim is a full-viewport layer above that dialog, so clicking the dialog's close
  // button while the panel is open would hit the scrim and close the panel instead.
  state.preModalClicks = await dismissModals(cdp)
  const open = await openPanel(cdp)
  if (open === null || open.ok !== true) throw new Error('panel did not open: ' + JSON.stringify(open))
  await sleep(320)
  // A modal that appears a second after opening is left alone: the panel is above it,
  // and clicking through it would only close the panel. Screenshot notes the state.
  await parkMouse(cdp)
  await sleep(160)
  const baseName = sanitizeId(`${width}x${height}-${state.theme}-${lang}-${catalog}${titlebar === true ? '-titlebar' : ''}`)
  const pickShot = join(outDir, baseName + '-pick.png')
  await cdp.screenshot(pickShot)
  const pick = await panelFacts(cdp)
  if (pick.labels !== undefined && pick.labels.languageKey !== lang) {
    console.log('panel-lab: WARNING ' + id + ' languageKey=' + String(pick.labels.languageKey) + ' (expected ' + lang + ')')
  }
  const perfAfterPick = await cdp.metrics()
  const pickConsole = cdp.consoleSlice(mark)
  state.pick = {
    screenshot: pickShot,
    open,
    facts: pick,
    preModalClicks: state.preModalClicks,
    network: summarizeNetwork(cdp.networkSlice(networkMark), mark, pickConsole),
    perf: perfDelta(perfBefore, perfAfterPick),
    console: pickConsole,
  }
  if (bottomShot === true) {
    const bottomMark = cdp.networkIndex()
    const bottomConsoleMark = cdp.consoleMark()
    const scroll = await evalJson(cdp, SCROLL_PROBE, 20_000)
    await parkMouse(cdp)
    await sleep(140)
    const bottomShotPath = join(outDir, baseName + '-pick-bottom.png')
    await cdp.screenshot(bottomShotPath)
    const bottomFacts = await panelFacts(cdp)
    state.pickBottom = {
      screenshot: bottomShotPath,
      scroll,
      facts: bottomFacts,
      network: summarizeNetwork(cdp.networkSlice(bottomMark), bottomConsoleMark, cdp.consoleSlice(bottomConsoleMark)),
      console: cdp.consoleSlice(bottomConsoleMark),
    }
    // The scroll position must not leak into the advanced first screen.
    await cdp.eval('(() => { const host = document.querySelector("[data-tl-wall]"); if (host !== null) host.scrollTop = 0; return true; })()', 10_000)
    await sleep(180)
  }
  // ---- advanced view ----
  if (bottomShot !== true) {
    await cdp.eval('(() => { const host = document.querySelector("[data-tl-wall]"); if (host !== null) host.scrollTop = 0; return true; })()', 10_000)
    await sleep(120)
  }
  const switchMark = cdp.networkIndex()
  const switchConsoleMark = cdp.consoleMark()
  const switchInfo = await evalJson(cdp, SWITCH_PROBE_TEMPLATE.split('VIEW_JSON').join(JSON.stringify('advanced')), 20_000)
  await sleep(500)
  await parkMouse(cdp)
  await sleep(160)
  const advancedShot = join(outDir, baseName + '-advanced.png')
  await cdp.screenshot(advancedShot)
  const advanced = await panelFacts(cdp)
  const perfAfterAdvanced = await cdp.metrics()
  state.advanced = {
    screenshot: advancedShot,
    switch: switchInfo,
    facts: advanced,
    network: summarizeNetwork(cdp.networkSlice(switchMark), switchConsoleMark, cdp.consoleSlice(switchConsoleMark)),
    perf: perfDelta(perfAfterPick, perfAfterAdvanced),
    console: cdp.consoleSlice(switchConsoleMark),
  }
  state.durationMs = Date.now() - started
  if (titlebar === true) {
    await cdp.eval(`(() => { const html = document.documentElement; html.removeAttribute('data-windows-titlebar'); html.style.removeProperty('--dsh-windows-titlebar-height'); return true; })()`, 10_000)
  }
  await closePanel(cdp)
  run.capturedStates += 1
  console.log(
    'panel-lab: ' +
      state.id +
      '  open=' +
      String(open.innerMs) +
      'ms list=' +
      String(open.cardsMs) +
      'ms thumb=' +
      String(open.thumbMs) +
      'ms cards=' +
      String(pick.cardCount) +
      ' scroll=' +
      String(pick.scroll.overflowPx) +
      'px' +
      (state.pickBottom === undefined ? '' : ' bottomThumbs=' + String(state.pickBottom.facts.imageStats.decoded) + '/' + String(state.pickBottom.facts.imageStats.total)) +
      ' advancedScroll=' +
      String(advanced.scroll.overflowPx) +
      'px',
  )
  return state
}

async function captureApply(context) {
  const { cdp, outDir } = context
  const state = { id: 'apply-4k-image', capturedAt: new Date().toISOString(), target: 'lab-00-4k.png' }
  await setViewport(cdp, 1280, 900)
  if (warmStates !== true) {
    try {
      state.reload = await reloadForState(cdp)
    } catch (error) {
      state.reload = { error: error instanceof Error ? error.message : String(error) }
    }
  }
  state.themeState = await ensureTheme(cdp, 'light')
  const open = await openPanel(cdp)
  if (open === null || open.ok !== true) throw new Error('panel did not open for the apply phase: ' + JSON.stringify(open))
  await sleep(320)
  const mark = cdp.consoleMark()
  const networkMark = cdp.networkIndex()
  const perfBefore = await cdp.metrics()
  const probe = await evalJson(cdp, APPLY_PROBE_TEMPLATE.split('NEEDLE_JSON').join(JSON.stringify('lab-00-4k')), 45_000)
  await sleep(500)
  await parkMouse(cdp)
  await sleep(160)
  const shot = join(outDir, '1280x900-light-' + (state.lang ?? 'en') + '-apply-4k.png')
  await cdp.screenshot(shot)
  const perfAfter = await cdp.metrics()
  state.probe = probe
  state.screenshot = shot
  state.network = summarizeNetwork(cdp.networkSlice(networkMark), mark, cdp.consoleSlice(mark))
  state.perf = perfDelta(perfBefore, perfAfter)
  state.console = cdp.consoleSlice(mark)
  await closePanel(cdp)
  console.log('panel-lab: apply ' + (probe.ok === true ? 'ring=' + probe.ringMs + 'ms ready=' + probe.photoReadyMs + 'ms paint=' + probe.paintMs + 'ms scene=' + probe.after.width + 'x' + probe.after.height : 'FAILED ' + JSON.stringify(probe)))
  return state
}

function deriveFindings(states) {
  const findings = []
  for (const state of states) {
    if (state.pick === undefined) continue
    const pick = state.pick.facts
    const advanced = state.advanced === undefined ? null : state.advanced.facts
    const id = state.id
    if (pick.scroll.overflowPx > 1) findings.push({ kind: 'panel-scroll', state: id, view: 'pick', detail: 'panel scrollHeight ' + pick.host.scrollHeight + ' > clientHeight ' + pick.host.clientHeight + ' (+' + pick.scroll.overflowPx + 'px)' })
    if (pick.scroll.horizontalOverflowPx > 1) findings.push({ kind: 'horizontal-overflow', state: id, view: 'pick', detail: 'panel scrollWidth ' + pick.host.scrollWidth + ' > clientWidth ' + pick.host.clientWidth })
    if (pick.firstWallpaperCardTop !== null && pick.firstWallpaperCardTop > state.viewport.height) {
      findings.push({ kind: 'first-card-below-fold', state: id, view: 'pick', detail: 'first real wallpaper card top ' + pick.firstWallpaperCardTop + 'px > viewport height ' + state.viewport.height + 'px' })
    }
    if (pick.clippedControls.length > 0) {
      const outside = pick.clippedControls.filter((control) => control.outsideX === true)
      if (outside.length > 0) findings.push({ kind: 'horizontally-clipped-controls', state: id, view: 'pick', count: outside.length, labels: outside.slice(0, 5).map((control) => control.label) })
    }
    if (pick.textClippedControls.length > 0) findings.push({ kind: 'text-clipped-controls', state: id, view: 'pick', count: pick.textClippedControls.length, labels: pick.textClippedControls.slice(0, 5).map((control) => control.label) })
    if (pick.document.horizontalScroll === true) findings.push({ kind: 'document-horizontal-scroll', state: id, detail: 'document scrollWidth ' + pick.document.scrollWidth + ' > viewport ' + pick.viewport.width })
    for (const image of pick.images) {
      if (image.decoded === true && image.naturalWidth >= 3000 && image.cssWidth > 0) {
        const decodedPixels = image.naturalWidth * image.naturalHeight
        const displayedPixels = image.cssWidth * image.cssHeight
        findings.push({ kind: 'thumbnail-over-decode', state: id, detail: image.src.split('/').pop() + ' decodes ' + image.naturalWidth + 'x' + image.naturalHeight + ' into ' + image.cssWidth + 'x' + image.cssHeight + ' css px (x' + (Math.round((decodedPixels / Math.max(1, displayedPixels)) * 10) / 10) + ')' })
      }
    }
    for (const video of pick.videos) {
      if (video.videoWidth >= 3000 && video.cssWidth > 0) {
        findings.push({ kind: 'video-thumbnail-over-decode', state: id, detail: video.src.split('/').pop() + ' decodes ' + video.videoWidth + 'x' + video.videoHeight + ' into ' + video.cssWidth + 'x' + video.cssHeight + ' css px' })
      }
    }
    if (advanced !== null) {
      if (advanced.scroll.overflowPx > 1) findings.push({ kind: 'panel-scroll', state: id, view: 'advanced', detail: 'advanced scrollHeight ' + advanced.host.scrollHeight + ' > clientHeight ' + advanced.host.clientHeight + ' (+' + advanced.scroll.overflowPx + 'px)' })
      const outsideAdvanced = advanced.clippedControls.filter((control) => control.outsideX === true)
      if (outsideAdvanced.length > 0) findings.push({ kind: 'horizontally-clipped-controls', state: id, view: 'advanced', count: outsideAdvanced.length, labels: outsideAdvanced.slice(0, 5).map((control) => control.label) })
      if (advanced.textClippedControls.length > 0) findings.push({ kind: 'text-clipped-controls', state: id, view: 'advanced', count: advanced.textClippedControls.length, labels: advanced.textClippedControls.slice(0, 5).map((control) => control.label) })
      if (advanced.document.horizontalScroll === true) findings.push({ kind: 'document-horizontal-scroll', state: id, view: 'advanced', detail: 'document scrollWidth ' + advanced.document.scrollWidth + ' > viewport ' + advanced.viewport.width })
    }
    const errors = [...(state.pick.console.consoleErrors ?? []), ...(state.pick.console.exceptions ?? []), ...((state.advanced?.console?.consoleErrors) ?? []), ...((state.advanced?.console?.exceptions) ?? [])]
    if (errors.length > 0) findings.push({ kind: 'console-errors', state: id, count: errors.length, first: String(errors[0].text ?? errors[0].description ?? '').slice(0, 200) })
  }
  return findings
}

function deriveSummary(states) {
  const stat = (values) => {
    const sorted = values.filter((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0).sort((left, right) => left - right)
    if (sorted.length === 0) return null
    const at = (quantile) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * quantile)))]
    return { count: sorted.length, min: Math.round(sorted[0]), median: Math.round(at(0.5)), max: Math.round(sorted[sorted.length - 1]) }
  }
  const rows = states.map((state) => {
    const pick = state.pick === undefined ? null : state.pick.facts
    const advanced = state.advanced === undefined ? null : state.advanced.facts
    const firstRealCard = pick === null ? undefined : pick.cards.find((card) => card.kind !== 'auto')
    const errors = [...(state.pick?.console?.consoleErrors ?? []), ...(state.pick?.console?.exceptions ?? []), ...(state.advanced?.console?.consoleErrors ?? []), ...(state.advanced?.console?.exceptions ?? [])]
    return {
      id: state.id,
      viewport: state.viewport,
      theme: state.theme,
      lang: state.lang,
      catalog: state.catalog,
      titlebar: state.titlebar,
      openInnerMs: state.pick?.open?.innerMs ?? null,
      listMs: state.pick?.open?.cardsMs ?? null,
      firstThumbMs: state.pick?.open?.thumbMs ?? null,
      settledMs: state.pick?.open?.settledMs ?? null,
      switchAdvancedMs: state.advanced?.switch?.appliedMs ?? null,
      panelWidth: pick?.host?.rect?.width ?? null,
      pickScrollOverflowPx: pick?.scroll?.overflowPx ?? null,
      pickHorizontalOverflowPx: pick?.scroll?.horizontalOverflowPx ?? null,
      advancedScrollOverflowPx: advanced?.scroll?.overflowPx ?? null,
      cardCount: pick?.cardCount ?? null,
      visibleCards: pick?.visibleCardCount ?? null,
      firstCardTop: pick?.firstCardTop ?? null,
      firstRealCardTop: firstRealCard === undefined ? null : firstRealCard.top,
      firstRealCardVisible: firstRealCard === undefined ? null : firstRealCard.inViewport === true,
      imagesTotal: pick?.imageStats?.total ?? null,
      imagesDecoded: pick?.imageStats?.decoded ?? null,
      videoThumbs: pick?.videoStats?.total ?? null,
      pickRequests: state.pick?.network?.totalRequests ?? null,
      pickTransferBytes: state.pick?.network?.transferBytes ?? null,
      pickCacheServedRequests: state.pick?.network?.fromCacheRequests ?? null,
      controlsOutsideX: pick === null ? null : pick.clippedControls.filter((control) => control.outsideX === true).length,
      textClippedControls: pick?.textClippedControls?.length ?? null,
      consoleErrors: errors.length,
      title: pick?.labels?.title ?? null,
      closeAria: pick?.labels?.closeAria ?? null,
      viewSwitch: pick?.labels?.viewSwitch ?? null,
      filters: pick?.labels?.filters ?? null,
      visibleLabels: pick?.visibleLabels ?? null,
    }
  })
  return {
    rows,
    latency: {
      openInnerMs: stat(rows.map((row) => row.openInnerMs)),
      listMs: stat(rows.map((row) => row.listMs)),
      firstThumbMs: stat(rows.map((row) => row.firstThumbMs)),
      settledMs: stat(rows.map((row) => row.settledMs)),
      switchAdvancedMs: stat(rows.map((row) => row.switchAdvancedMs)),
    },
    pickNetwork: {
      requests: stat(rows.map((row) => row.pickRequests)),
      transferBytes: stat(rows.map((row) => row.pickTransferBytes)),
      cacheServedRequests: stat(rows.map((row) => row.pickCacheServedRequests)),
    },
    overDecode: states.flatMap((state) => {
      if (state.pick === undefined) return []
      const out = []
      for (const image of state.pick.facts.images) {
        if (image.decoded !== true || image.naturalWidth < 3000 || image.cssWidth <= 0) continue
        out.push({ state: state.id, path: image.src.split('/').pop(), natural: image.naturalWidth + 'x' + image.naturalHeight, displayed: Math.round(image.cssWidth) + 'x' + Math.round(image.cssHeight), factor: Math.round((image.naturalWidth * image.naturalHeight) / Math.max(1, image.cssWidth * image.cssHeight) * 10) / 10 })
      }
      for (const video of state.pick.facts.videos) {
        if (video.videoWidth < 3000 || video.cssWidth <= 0) continue
        out.push({ state: state.id, path: video.src.split('/').pop(), natural: video.videoWidth + 'x' + video.videoHeight, displayed: Math.round(video.cssWidth) + 'x' + Math.round(video.cssHeight), factor: Math.round((video.videoWidth * video.videoHeight) / Math.max(1, video.cssWidth * video.cssHeight) * 10) / 10 })
      }
      return out
    }),
  }
}

// ---- main -------------------------------------------------------------------
let dsh = null
let bootstrap = null
let browser = null
let cdp = null
let runPort = null
let exitCode = 0
const startedAt = new Date()
const outDir = resolve(outArg ?? join(ROOT, 'screenshots', 'panel-lab'))
const run = {
  tool: 'tools/panel-lab.mjs',
  schema: 'tianlight-panel-lab v1',
  startedAt: startedAt.toISOString(),
  finishedAt: null,
  durationMs: null,
  dshVersion,
  dshRoot,
  chrome,
  node: process.version,
  electron: process.versions.electron ?? null,
  platform: process.platform,
  arch: process.arch,
  repoHead: (() => {
    try {
      const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8', windowsHide: true })
      return result.status === 0 ? String(result.stdout).trim() : null
    } catch {
      return null
    }
  })(),
  skin: null,
  fixtures: [],
  weScanner: { isolation: weDirArg === null ? 'disabled-by-env' : 'explicit-dir', DSH_WE_DIR: weDir },
  workDir: work,
  keep,
  outDir,
  viewports: VIEWPORTS,
  themes: THEMES,
  langs: LANGS,
  only,
  captureCacheDisabled: true,
  reloadPerState: warmStates !== true,
  splash: 'off (seeded through localStorage)',
  appearanceTransition: 'off (forced through the appearance controller; a headless GPU-less view transition can deadlock)',
  capturedStates: 0,
  failedStates: [],
  states: [],
  apply: null,
}
const requested = (label) => only === null || label.indexOf(only) >= 0

try {
  mkdirSync(outDir, { recursive: true })
  console.log('panel-lab: DSH ' + dshVersion + ' from ' + dirname(dshBin))
  console.log('panel-lab: browser ' + chrome)
  console.log('panel-lab: work dir ' + work)

  // 1. bootstrap the throwaway home (creates profiles/<name> with the base bundles)
  const bootstrapPort = portArg === null ? await freePort() : Number(portArg)
  if (!Number.isInteger(bootstrapPort) || bootstrapPort <= 0) fail('--port must be a positive integer')
  bootstrap = await startDsh(bootstrapPort, 'bootstrap')
  await stopDsh(bootstrap, bootstrapPort, 'bootstrap')
  if (!existsSync(join(home, 'profiles'))) throw new Error('dsh web did not create ' + join(home, 'profiles'))

  // 2. pack the skin (or use a provided build) and install it into that home
  let packed
  if (skinArg !== null) {
    packed = resolve(skinArg)
    if (!existsSync(packed)) throw new Error('--skin directory is missing: ' + packed)
    console.log('panel-lab: using provided skin build ' + packed)
  } else {
    const pack = spawnSync(process.execPath, [join(HERE, 'pack.mjs'), '--out', distRoot], {
      cwd: ROOT,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    })
    if (pack.status !== 0) throw new Error('node tools/pack.mjs failed (status ' + String(pack.status) + ')')
    packed = join(distRoot, SKIN_PACKAGE + '-' + JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version)
  }
  if (!existsSync(packed)) throw new Error('pack output missing: ' + packed)
  const hashes = {}
  for (const file of ['lib/client.js', 'lib/index.js', 'package.json', 'skin.json']) {
    try {
      hashes[file] = createHash('sha256').update(readFileSync(join(packed, file))).digest('hex')
    } catch {
      hashes[file] = null
    }
  }
  run.skin = { path: packed, version: (() => { try { return JSON.parse(readFileSync(join(packed, 'package.json'), 'utf8')).version ?? '?' } catch { return '?' } })(), sha256: hashes }
  const install = spawnSync(process.execPath, [join(packed, 'bin', 'cli.mjs'), 'install', '--dsh-home', home, '--lang', 'en', '--force'], {
    cwd: work,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  if (install.status !== 0) throw new Error('installer failed (status ' + String(install.status) + ')')
  console.log('panel-lab: installed ' + SKIN_PACKAGE + '@' + run.skin.version + ' into a throwaway DSH home')

  // 3. start the real instance and attach a headless browser
  runPort = await freePort()
  dsh = await startDsh(runPort, 'dsh')
  const chromeProfile = join(work, 'chrome')
  const devtoolsPortFile = join(chromeProfile, 'DevToolsActivePort')
  const chromeLog = join(logs, 'chrome.log')
  browser = spawnLogged(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--user-data-dir=' + chromeProfile,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      '--mute-audio',
      '--hide-scrollbars',
      '--window-size=1280,900',
      '--force-device-scale-factor=1',
      '--force-color-profile=srgb',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      dsh.launch,
    ],
    { cwd: work, logPath: chromeLog, detached: process.platform !== 'win32' },
  )
  const devtoolsPort = await pollFile(
    devtoolsPortFile,
    (text) => {
      const first = text.split(/\r?\n/)[0]?.trim() ?? ''
      return /^\d+$/.test(first) ? Number(first) : null
    },
    30_000,
  )
  if (devtoolsPort === null) throw new Error('Chrome did not expose a DevTools port; see ' + chromeLog)
  cdp = await attach(devtoolsPort, runPort)
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  console.log('panel-lab: attached CDP (cache disabled for reproducible request counts)')
  console.log('panel-lab: WE scanner ' + (weDirArg === null ? 'isolated (DSH_WE_DIR points at an invalid dir)' : 'explicit dir ' + weDir))

  // instaed of the film, start every page on the compact splash off
  const enSeeded = await seedAndReload(cdp, 'en')
  run.firstBoot = enSeeded
  if (enSeeded.applied !== true) throw new Error('the skin did not apply after the seed reload')

  // locate the installed skin assets dir (fixtures + shipped catalog reference)
  const profiles = join(home, 'profiles')
  const profileName = readdirSync(profiles).find((name) => existsSync(join(profiles, name, 'node_modules', SKIN_PACKAGE, 'assets')))
  if (profileName === undefined) throw new Error('installed skin assets not found under ' + profiles)
  const assetsDir = join(profiles, profileName, 'node_modules', SKIN_PACKAGE, 'assets')

  const context = { cdp, outDir, run }

  // 4. shipped-catalog reference (before any fixture is added)
  if (shippedEnabled && requested('shipped')) {
    for (const spec of [
      { id: 'shipped-1280x900-light-en', width: 1280, height: 900, theme: 'light', lang: 'en', catalog: 'shipped', closeBefore: true },
    ]) {
      try {
        run.states.push(await capturePanelState(context, spec))
      } catch (error) {
        run.failedStates.push({ id: spec.id, error: error instanceof Error ? error.message : String(error) })
        console.error('panel-lab: FAILED ' + spec.id + ': ' + (error instanceof Error ? error.message : String(error)))
        await closePanel(cdp).catch(() => {})
      }
    }
  }

  // 5. deterministic fixture catalog: a realistic library on top of the shipped one
  if (fixturesEnabled) {
    run.fixtures = writeFixtures(assetsDir)
    console.log('panel-lab: fixtures ' + run.fixtures.length + ' files (1×3840x2160, 1×1200x900, 1×600x1200, 6×960x600) in ' + assetsDir)
  }

  // 5b. synthetic Windows-titlebar clearance (web has no titlebar; the desktop preload
  //     marks <html data-windows-titlebar> and the skin moves the panel below it).
  if (titlebarEnabled && requested('titlebar')) {
    const id = '1024x700-light-en-titlebar'
    try {
      run.states.push(
        await capturePanelState(context, {
          id,
          width: 1024,
          height: 700,
          theme: 'light',
          lang: 'en',
          catalog: fixturesEnabled ? 'fixtures' : 'shipped',
          titlebar: true,
        }),
      )
    } catch (error) {
      run.failedStates.push({ id, error: error instanceof Error ? error.message : String(error) })
      console.error('panel-lab: FAILED ' + id + ': ' + (error instanceof Error ? error.message : String(error)))
      await closePanel(cdp).catch(() => {})
    }
  }

  // 6. language / theme / viewport matrix. A page reload is needed only when the
  //    language changes (localization is read once at module init), so the combos are
  //    grouped by language and the viewport is applied with CDP emulation.
  const combos = []
  for (const lang of LANGS) {
    for (const theme of THEMES) {
      for (const viewport of VIEWPORTS) {
        const id = `${viewport.width}x${viewport.height}-${theme}-${lang}-${fixturesEnabled ? 'fixtures' : 'shipped'}`
        if (!requested(id)) continue
        combos.push({ id, lang, theme, width: viewport.width, height: viewport.height, catalog: fixturesEnabled ? 'fixtures' : 'shipped', bottomShot: viewport.width >= 1280 })
      }
    }
  }
  let currentLang = 'en'
  for (const combo of combos) {
    if (combo.lang !== currentLang) {
      const seeded = await seedAndReload(cdp, combo.lang)
      if (seeded.applied !== true) throw new Error('the skin did not apply after the ' + combo.lang + ' reload')
      currentLang = combo.lang
      console.log('panel-lab: language -> ' + combo.lang + ' (modal clicks: ' + String(seeded.modalClicks) + ')')
    }
    try {
      run.states.push(await capturePanelState(context, combo))
    } catch (error) {
      run.failedStates.push({ id: combo.id, error: error instanceof Error ? error.message : String(error) })
      console.error('panel-lab: FAILED ' + combo.id + ': ' + (error instanceof Error ? error.message : String(error)))
      await closePanel(cdp).catch(() => {})
    }
  }

  // 7. apply-to-paint latency: 4K fixture image, the app's still-wallpaper path
  if (applyEnabled && fixturesEnabled && requested('apply')) {
    try {
      const applyState = await captureApply(context)
      applyState.lang = currentLang
      run.apply = applyState
    } catch (error) {
      run.failedStates.push({ id: 'apply-4k-image', error: error instanceof Error ? error.message : String(error) })
      console.error('panel-lab: FAILED apply phase: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  run.findings = deriveFindings(run.states)
  run.summary = deriveSummary(run.states)
  if (run.states.length === 0 && run.apply === null) {
    exitCode = 1
    throw new Error('no states were captured')
  }
  console.log('panel-lab: captured ' + String(run.states.length) + ' states, ' + String(run.failedStates.length) + ' failed' + (run.apply === null ? '' : ', apply phase captured'))
} catch (error) {
  exitCode = 1
  console.error('panel-lab: FAILED: ' + (error instanceof Error ? error.message : String(error)))
} finally {
  run.finishedAt = new Date().toISOString()
  run.durationMs = Date.now() - startedAt.getTime()
  if (run.states.length > 0 || run.apply !== null) {
    try {
      writeFileSync(join(outDir, 'metrics.json'), JSON.stringify(run, null, 2) + '\n', 'utf8')
      console.log('panel-lab: wrote ' + join(outDir, 'metrics.json'))
    } catch (error) {
      console.error('panel-lab: could not write metrics.json: ' + (error instanceof Error ? error.message : String(error)))
    }
  }
  cdp?.close()
  killTree(browser)
  killTree(dsh?.child ?? null)
  killTree(bootstrap?.child ?? null)
  if (keep) {
    console.log('panel-lab: kept work dir ' + work)
  } else {
    for (let attempt = 0; attempt < 6 && existsSync(work); attempt += 1) {
      try {
        rmSync(work, { recursive: true, force: true })
      } catch (error) {
        if (attempt === 5) console.error('panel-lab: could not remove ' + work + ' (' + (error instanceof Error ? error.message : String(error)) + ')')
        else await sleep(800)
      }
    }
  }
  if (exitCode === 0) console.log('panel-lab: PASS')
  else console.log('panel-lab: FAIL')
  process.exit(exitCode)
}
