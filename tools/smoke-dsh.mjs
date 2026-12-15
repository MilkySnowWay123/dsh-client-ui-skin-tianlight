#!/usr/bin/env node
// Runtime smoke test for the Tianlight skin against a real DSH web build.
//
//   node tools/smoke-dsh.mjs --dsh <node_modules/@deepseek-ai> [--chrome <path>] [--port <n>] [--keep]
//
// The same command runs locally and in the `smoke` job of
// .github/workflows/dsh-canary.yml. It uses Node built-ins plus an installed Chrome
// or Edge; there is no npm dependency and the repository is never modified: every
// file it writes lives under a temporary directory (or under smoke-artifacts/ when a
// case fails).
//
// What it proves, in order:
//   1. pack the skin (`node tools/pack.mjs`) and install it into a THROWAWAY DSH home
//      with the shipped installer;
//   2. start `dsh web` on that home and drive a headless Chrome through CDP;
//   3. `body` carries the skin attribute (skin applied at all);
//   4. splash style "off"  -> the composer is visible within 10 s;
//   5. splash style "long" -> the film starts, ends within 25 s, and #root is visible;
//   6. no console error / page exception comes from this plugin.
//
// A failure keeps a screenshot plus the console dump under smoke-artifacts/<stamp>/
// and exits 1; success prints one PASS line per assertion and exits 0.
//
// Child processes are started with stdio redirected to FILES, not pipes: a confined
// host (the DSH sandbox) gives child processes no named pipes, so a piped spawn
// fails with EPERM there while the file form works everywhere.

import { spawn, spawnSync } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HF_WALLPAPERS, hfWallpaperSvg } from './fixtures/hf-wallpapers.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = dirname(HERE)
const SKIN_PACKAGE = 'dsh-client-ui-skin-tianlight'
const SKIN_ATTR = 'data-dsh-tianlight'
const SPLASH_STYLE_KEY = 'tianlight.splash.style'
const SPLASH_SEEN_KEY = 'tianlight.splash.seen.v1'
const COMPOSER_SELECTOR = '[data-tl-composer], [data-composer-card]'
const COMPOSER_BUDGET_MS = 10_000
const FILM_BUDGET_MS = 25_000
const FILM_START_BUDGET_MS = 10_000
const APPLY_BUDGET_MS = 20_000
const DSH_BOOT_BUDGET_MS = 120_000

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// ---- options ----------------------------------------------------------------
const argv = process.argv.slice(2)
const option = (name, fallback = null) => {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] !== undefined && argv[index + 1].startsWith('--') === false ? argv[index + 1] : fallback
}
const keep = argv.includes('--keep')
const dshArg = option('--dsh', process.env.DSH_PKGS_ROOT ?? null)
const chromeArg = option('--chrome', null)
const portArg = option('--port', null)
const matrixDir = option('--matrix', null)
// v2.6.0 acceptance §A9.1: matrix scope. `hf` captures ONLY the six high-frequency
// wallpapers (clouds / horizon / backlit trees, each 16:9 + 4:3) for both schemes, and
// skips the v2.3.0 smooth-gradient wallpapers plus the transition extras: this is the
// fast iteration loop for the §A9 legibility work. `full` (the default) keeps the v2.3.0
// matrix exactly as it was and appends the high-frequency block after it.
const matrixScope = option('--matrix-scope', 'full')
if (['full', 'hf'].includes(matrixScope) === false) fail('--matrix-scope takes full|hf')
// v2.5.0 acceptance: the companion switch (panel section + pet menu) gets its OWN run and
// its OWN directory. Keeping it out of captureMatrix leaves the appearance pixel baselines
// (screenshots/v2.4.0 and earlier) directly comparable.
const petSwitchDir = option('--pet-switch', null)
// v2.3.0 acceptance: run the SAME lab against an already-packed skin directory. This is
// how the pre-2.3.0 build is screenshotted for the dark pixel-parity comparison.
const skinArg = option('--skin', null)
// `--scheme-attr` lets the matrix force the scheme by body attribute on a build that has
// no appearance controller (the pre-2.3.0 baseline).
const schemeAttrMode = argv.includes('--scheme-attr')
// v2.4.0 lab option: force the appearance transition for a run. The reveal transition is
// a full-page view-transition snapshot; a headless browser without a GPU can deadlock on
// it (CDP Runtime.evaluate then times out at 30 s), which says nothing about the skin.
// The mode assertions only need the theme write, so a lab that cannot snapshot the page
// runs them with `--appearance-transition off` and records that setting next to the
// result. Default: unset, i.e. the product's own stored setting (the shipped `reveal`).
const appearanceTransition = option('--appearance-transition', null)
if (appearanceTransition !== null && ['off', 'reveal', 'fade'].includes(appearanceTransition) === false) {
  fail('--appearance-transition takes off|reveal|fade')
}
// v2.3.2 compatibility evidence: record the runtime DOM facts the §2.3 table asks for
// (slot contract, stamped hooks, model pill, settings, pet/hub, sampled --dsw-* tokens)
// into one JSON file, and optionally send ONE chat message first so the bubble hook can
// be counted for real instead of being inferred from source.
const domFile = option('--dom', null)
// v2.6.0 阶段 B：--no-component-guard 关掉该轮的组件玻璃求解（「改动前」对比用）。
const noComponentGuard = argv.includes('--no-component-guard')
// v2.6.0 C1 质量轮：显式跑一档玻璃深度 / 实时模糊，用于「live blur」组件的标定。
// 默认不写 localStorage，保持 shipped 默认 off（与之前的矩阵逐像素可比）。
const glassDepthArg = option('--glass-depth', null)
if (glassDepthArg !== null && ['off', 'frosted', 'soft', 'real'].includes(glassDepthArg) === false) {
  fail('--glass-depth takes off|frosted|soft|real')
}
const glassLiveArg = option('--glass-live', null)
if (glassLiveArg !== null && ['on', 'off'].includes(glassLiveArg) === false) fail('--glass-live takes on|off')
// v2.7.0: the readability guard now ships off by default. The historical contrast /
// A9 acceptance matrices were captured with the guard ON; this option re-seeds the
// explicit auto/strong settings so the feature itself can be re-verified, while the
// default (no option) run proves the new off default.
const surfacesGuardArg = option('--surfaces-guard', null)
if (surfacesGuardArg !== null && ['auto', 'strong', 'off'].includes(surfacesGuardArg) === false) {
  fail('--surfaces-guard takes auto|strong|off')
}
const sendText = option('--send', null)
// v2.4.0 acceptance §5.1: seed a real 6-turn session so the contrast probe can measure
// actual bubbles instead of falling back to the hero headline. The lab has no model, so
// the session is written in the product's own on-disk format (tools/fixtures/).
const seedTurns = option('--seed-session', null)
// v2.4.0 acceptance §5.1, product-supported path: import a DeepSeek chat export ZIP via
// the sidebar action. The host creates and registers the Session itself, so it is
// listable — unlike a hand-written session file (see docs/ACCEPTANCE-v2.4.0.md §4.3).
const exportFile = option('--import-export', null)
// v2.4.0 acceptance §5.1, route B: a local Anthropic-Messages stub gives the lab a model,
// so six messages become six REAL turns. No credential, no network.
const stubModel = argv.includes('--stub-model')
const turnCount = Math.max(0, Math.min(12, Number(option('--turns', '0')) || 0))
// v2.5.0 lab option: a slower host can take > 6 s to boot the bundle, and the long-film
// assertion measures "reload + 18.5 s film" against a 25 s budget. When the acceptance
// target is NOT the film (e.g. the companion-switch capture) a slow machine would fail an
// assertion about a feature that is not under test here. This skips ONLY the long-film
// start/end assertions; the splash-off composer budget, skin apply, appearance, DOM facts
// and the screenshot phases all still run. CI never passes this flag.
const skipSplashFilm = argv.includes('--skip-splash-film')

function fail(message) {
  console.error('smoke: ' + message)
  process.exit(2)
}

// ---- locate the harness -----------------------------------------------------
/** The dsh CLI entry (`lib/bin.js`) under a node_modules/@deepseek-ai tree. */
function resolveDshBin(root) {
  const candidates = [
    join(root, 'dsh', 'lib', 'bin.js'), // <node_modules>/@deepseek-ai
    join(root, 'lib', 'bin.js'), // the @deepseek-ai/dsh package itself
    join(root, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'), // an install prefix
  ]
  for (const candidate of candidates) if (existsSync(candidate)) return candidate
  return null
}

if (dshArg === null) fail('pass --dsh <node_modules/@deepseek-ai of a DSH install> (or set DSH_PKGS_ROOT)')
const dshBin = resolveDshBin(resolve(dshArg))
if (dshBin === null) fail('no dsh CLI found under ' + resolve(dshArg) + ' (expected dsh/lib/bin.js)')
const dshVersion = (() => {
  try {
    const manifest = JSON.parse(readFileSync(join(dirname(dshBin), '..', 'package.json'), 'utf8'))
    return manifest.version ?? '?'
  } catch {
    return '?'
  }
})()

// ---- locate a browser -------------------------------------------------------
/** First existing path: the explicit option, then env, then the platform's usual installs. */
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
/** A process tree kill that works without pipes (Windows uses taskkill /T). */
function killTree(child) {
  if (child === null || child === undefined || child.pid === undefined || child.exitCode !== null) return
  // TerminateProcess through the handle first: this needs no helper process, so a
  // confined host that cannot spawn arbitrary helpers still stops the child.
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

/** Poll a file until `test(text)` is true; returns the match or null on timeout. */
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
const work = join(tmpdir(), 'tl-smoke-' + stamp)
const home = join(work, 'home')
const distRoot = join(work, 'dist')
const logs = join(work, 'logs')
mkdirSync(logs, { recursive: true })

/** Start `dsh web` and resolve its launch URL (the token line on stdout). */
async function startDsh(port, tag) {
  const logPath = join(logs, tag + '.log')
  const child = spawnLogged(process.execPath, [dshBin, 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: work,
    env: { ...process.env, DSH_HOME: home, NO_COLOR: '1' },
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

/** A free TCP port from the operating system. */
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

/** true once nothing accepts a connection on 127.0.0.1:`port`. */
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

/** Kill a dsh web process tree and wait until its port is released. */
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
  throw new Error('the ' + label + ' dsh web process still listens on ' + port + ' after the kill')
}

const bootstrapPort = portArg === null ? await freePort() : Number(portArg)
if (!Number.isInteger(bootstrapPort) || bootstrapPort <= 0) fail('--port must be a positive integer')

// ---- minimal CDP client -----------------------------------------------------
class Cdp {
  constructor(webSocketUrl) {
    this.url = webSocketUrl
    this.socket = null
    this.seq = 0
    this.pending = new Map()
    this.consoleErrors = []
    this.consoleWarnings = []
    this.exceptions = []
    this.consoleCount = 0
    this.seedId = null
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
      } else if (message.params.type === 'warning') {
        // note() goes through console.warn. Plugin warnings are collected so a swallowed
        // internal error (for example a TypeError inside an evaluate pass) cannot pass as
        // "no console error".
        this.consoleWarnings.push({
          kind: 'console',
          level: 'warning',
          text: (message.params.args ?? []).map((arg) => String(arg.value ?? arg.description ?? arg.type)).join(' '),
          url: message.params.stackTrace?.callFrames?.[0]?.url ?? null,
        })
      }
    } else if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails ?? {}
      this.exceptions.push({
        kind: 'exception',
        text: detail.text ?? '',
        description: detail.exception?.description ?? '',
        url: detail.url ?? detail.stackTrace?.callFrames?.[0]?.url ?? null,
      })
    } else if (message.method === 'Log.entryAdded') {
      const entry = message.params.entry ?? {}
      if (entry.level === 'error') {
        this.consoleErrors.push({ kind: 'log', level: entry.level, text: entry.text ?? '', url: entry.url ?? null })
      }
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

  /** Poll a JS expression until it is truthy; returns {ok, elapsedMs, last}. */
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

  /** Replace the pre-load localStorage/sessionStorage seed (one script, replaced each case). */
  async seed(style) {
    if (this.seedId !== null) {
      await this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: this.seedId })
      this.seedId = null
    }
    const source = `(() => {
      try {
        localStorage.setItem('tianlight.lowpower', 'off');
        localStorage.setItem('tianlight.splash.forceMotion', '1');
        localStorage.setItem(${JSON.stringify(SPLASH_STYLE_KEY)}, ${JSON.stringify(style)});
        sessionStorage.removeItem(${JSON.stringify(SPLASH_SEEN_KEY)});
      } catch (error) { /* storage can be blocked; the assertion then fails loudly */ }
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

  close() {
    try {
      this.socket?.close()
    } catch {
      // already closed
    }
  }
}

/** Attach to the page target whose URL is on `debugPort` and mentions `pagePort`. */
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

// ---- assertions -------------------------------------------------------------
const results = []
const assert = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}${detail === undefined ? '' : '  ->  ' + detail}`)
  return ok
}

const SKIN_ERROR_PATTERN = new RegExp(SKIN_PACKAGE + '|tianlight', 'i')
/**
 * v2.4.0: a 409 on `_settings` is the DOCUMENTED optimistic-concurrency path — the client
 * merges the host's authoritative state and re-pushes, and the settings tests assert the
 * merge. The browser still logs "Failed to load resource: 409", which is not a skin
 * failure; counting it made the lab flaky (two writers at boot). Record it, do not fail.
 */
const isExpectedConflict = (entry) =>
  String(entry.text ?? '').includes('409') && String(entry.url ?? '').includes('/_settings')
const pluginErrors = (cdp) =>
  [...cdp.consoleErrors, ...cdp.exceptions]
    .filter((entry) => SKIN_ERROR_PATTERN.test(String(entry.text) + ' ' + String(entry.url ?? '') + ' ' + String(entry.description ?? '')))
    .filter((entry) => isExpectedConflict(entry) === false)
/**
 * Plugin warnings. `note()` intentionally goes to console.warn so a caught internal
 * error is visible without crashing the page; a regression test must see them too.
 */
const pluginWarnings = (cdp) =>
  [...(cdp.consoleWarnings ?? [])].filter((entry) => String(entry.text).includes('[ui-skin-tianlight]'))
const expectedConflicts = (cdp) =>
  [...cdp.consoleErrors, ...cdp.exceptions].filter((entry) => isExpectedConflict(entry) === true)

/** Save the failure evidence and return the directory. */
function saveEvidence(cdp, label) {
  const dir = join(ROOT, 'smoke-artifacts', stamp)
  mkdirSync(dir, { recursive: true })
  const evidence = { label, stamp, dshVersion, chrome, port: runPort, consoleErrors: cdp.consoleErrors, exceptions: cdp.exceptions, results }
  writeFileSync(join(dir, 'console.json'), JSON.stringify(evidence, null, 2) + '\n', 'utf8')
  return dir
}

// ---- v2.3.0 screenshot matrix (optional: --matrix <dir>) ---------------------
// Runs in the SAME lab instance as the smoke assertions: three synthetic wallpapers
// (bright / mid / dark, SVG so no encoder is needed) × two schemes × the scenes the
// release notes promise contract. Each shot is written as PNG; `matrix.json` lists the
// files so a reviewer (or tools/contrast-probe.mjs) can check them without a browser.
const MATRIX_WALLPAPERS = [
  { id: 'matrix-bright', luma: 'bright', svg: ['#a9d3f5', '#cfe6fa', '#eef6fd', '#fbf4e8'] },
  { id: 'matrix-mid', luma: 'mid', svg: ['#5b7fa6', '#7d9dbb', '#93b0c9', '#6f8ba6'] },
  { id: 'matrix-dark', luma: 'dark', svg: ['#0b1220', '#101a2b', '#16233a', '#0d1524'] },
]

/** Write one SVG wallpaper per luma and report its host-relative path. */
function ensureMatrixWallpapers(assetsDir) {
  const paths = {}
  for (const entry of MATRIX_WALLPAPERS) {
    const name = entry.id + '.svg'
    const [a, b, c, d] = entry.svg
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="900" viewBox="0 0 1280 900">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1">' +
      `<stop offset="0" stop-color="${a}"/><stop offset="0.38" stop-color="${b}"/>` +
      `<stop offset="0.7" stop-color="${c}"/><stop offset="1" stop-color="${d}"/>` +
      '</linearGradient></defs><rect width="1280" height="900" fill="url(#g)"/></svg>'
    writeFileSync(join(assetsDir, name), svg, 'utf8')
    paths[entry.luma] = '/skin-tianlight/' + name
  }
  return paths
}

/**
 * v2.6.0 §A9.1: write the three high-frequency wallpaper families into the installed
 * skin's assets/ dir, exactly like the v2.3.0 wallpapers above:
 *   - clouds  (`hf-clouds-169` / `hf-clouds-43`): light gaps inside mid-tone cloud masses;
 *   - horizon (`hf-horizon-169` / `hf-horizon-43`): a narrow bright band over a dark,
 *     finely textured foreground;
 *   - trees   (`hf-trees-169` / `hf-trees-43`): backlit silhouettes with fine branches.
 * Each family is generated at 16:9 (1600x900) and 4:3 (1200x900). They are NOT smooth
 * gradients: hundreds of small shapes per file, so a guard that only samples averages
 * fails on them. `tools/fixtures/hf-wallpapers.mjs` generates them deterministically
 * (same bytes every run, no encoder, no network).
 */
function ensureHfWallpapers(assetsDir) {
  const paths = {}
  for (const entry of HF_WALLPAPERS) {
    const name = entry.id + '.svg'
    writeFileSync(join(assetsDir, name), hfWallpaperSvg(entry), 'utf8')
    paths[entry.id] = '/skin-tianlight/' + name
  }
  return paths
}

/**
 * Close the first-run / preview modals so the interface (and the composer) is usable.
 *
 * The product's preview notice ignored a synthetic `.click()`, so this clicks by REAL
 * pointer coordinates, which is what a user does. Hoisted out of the matrix because the
 * turn-sending path needs it too: an open dialog owns focus, and every keystroke went to
 * the dialog instead of the composer (that was the reason the 6-turn lab produced no text).
 */
async function dismissProductModals(cdp) {
  const locate = async () =>
    cdp.eval(
      '(() => {' +
        'const strong = ["\u5173\u95ed", "Close", "\u2715", "\u00d7"];' +
        'const soft = ["\u7ee7\u7eed", "Continue", "\u6211\u77e5\u9053\u4e86", "\u77e5\u9053\u4e86", "\u5f00\u59cb\u4f7f\u7528", "Got it", "Dismiss"];' +
        'const wantedLabel = /^(close|\u5173\u95ed|dismiss)/i;' +
        'const visible = (node) => {' +
        'const r = node.getBoundingClientRect();' +
        'const style = getComputedStyle(node);' +
        'return r.width > 4 && r.height > 4 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;' +
        '};' +
        'const dialogs = [...document.querySelectorAll("[role=dialog]")].filter(visible);' +
        'const candidates = [...document.querySelectorAll("button, [role=button]")].filter(visible);' +
        'for (const button of candidates) {' +
        'const text = String(button.textContent ?? "").trim();' +
        'const label = String(button.getAttribute("aria-label") ?? "").trim();' +
        'const inDialog = button.closest("[role=dialog]") !== null;' +
        // Soft labels are first-run/preview dialogs; only accept them INSIDE a dialog so a
        // chat message button named "继续"/"好的" can never be clicked by the dismiss pass.
        'if (strong.includes(text) || wantedLabel.test(label) || (inDialog === true && soft.includes(text))) {' +
        'const r = button.getBoundingClientRect();' +
        'return { found: true, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), dialogs: dialogs.length, inDialog: inDialog };' +
        '}' +
        '}' +
        'return { found: false, dialogs: dialogs.length };' +
        '})()',
      5_000,
    )
  let clicked = false
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const target = await locate()
    if (target === null || target.found !== true) break
    clicked = true
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 })
    await sleep(320)
  }
  return clicked
}

/** v2.3.0: capture the appearance matrix into `dir`. */
async function captureMatrix(cdp, dir) {
  mkdirSync(dir, { recursive: true })
  // Locate the installed skin so its assets/ dir can receive the synthetic wallpapers.
  const profiles = join(home, 'profiles')
  const profileName = readdirSync(profiles).find((name) => existsSync(join(profiles, name, 'node_modules', SKIN_PACKAGE, 'assets')))
  if (profileName === undefined) throw new Error('installed skin assets not found under ' + profiles)
  const assetsDir = join(profiles, profileName, 'node_modules', SKIN_PACKAGE, 'assets')
  const wallpapers = ensureMatrixWallpapers(assetsDir)
  // v2.6.0 §A9.1: the high-frequency families, written next to the smooth ones above.
  const hfWallpapers = ensureHfWallpapers(assetsDir)

  const shots = []
  /** Per-shot real region rectangles for the 6-turn conversation (contrast probe input). */
  const sessionFactsAll = []
  /** v2.6.0 阶段 B: component rectangles (composer / model / bubble / menu) for the glass probe. */
  const componentsDomAll = []
  /**
   * v2.6.0 B2 calibration: per component text sample, the skin's rendered-glyph estimate
   * plus the coverage histogram, so `tools/component-calibrate.mjs` can compare it with the
   * pixel probe on the SAME rectangle. Diagnostic only — the product computes it on demand.
   */
  const componentDebugAll = []
  const writeSessionDom = () => {
    if (sessionFactsAll.length === 0) return
    writeFileSync(join(dir, 'session-dom.json'), JSON.stringify({ generatedFrom: dir, shots: sessionFactsAll }, null, 2) + '\n', 'utf8')
    if (componentsDomAll.length > 0) {
      writeFileSync(join(dir, 'components-dom.json'), JSON.stringify({ generatedFrom: dir, shots: componentsDomAll }, null, 2) + '\n', 'utf8')
    }
    if (componentDebugAll.length > 0) {
      writeFileSync(
        join(dir, 'component-debug.json'),
        JSON.stringify({ generatedFrom: dir, contract: 'tianlight-component-calibration v1', shots: componentDebugAll }, null, 2) + '\n',
        'utf8',
      )
    }
  }
  /** v2.6.0 B2: clear a persisted composer draft so the placeholder state is measurable
   *  and the typed shot inserts exactly one copy. Focus the VISIBLE contenteditable and
   *  delete through real CDP key events: execCommand / value writes do not reach this
   *  product's editor (its draft lives in the contenteditable, not in the mirror field). */
  const clearComposerDraft = async () => {
    try {
      const focused = await cdp.eval(
        '(() => {' +
          'const composer = document.querySelector("[data-tl-composer]");' +
          'if (composer === null) return null;' +
          'const target = composer.querySelector("[contenteditable=true]") || composer.querySelector("textarea, input");' +
          'if (target === null) return null;' +
          'target.focus();' +
          'return { tag: String(target.tagName || ""), text: String(target.textContent ?? target.value ?? "").slice(0, 40), editable: target.getAttribute("contenteditable") };' +
          '})()',
        5_000,
      )
      if (focused === null) return
      if (String(focused.text ?? '') === '') return
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 2, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 })
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 })
      await sleep(60)
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
      await sleep(200)
      const cleared = await cdp.eval(
        '(() => {' +
          'const composer = document.querySelector("[data-tl-composer]");' +
          'if (composer === null) return "";' +
          'const target = composer.querySelector("[contenteditable=true]") || composer.querySelector("textarea, input");' +
          'return target === null ? "" : String(target.textContent ?? target.value ?? "").slice(0, 20);' +
          '})()',
        5_000,
      )
      if (String(cleared ?? '') !== '') console.log('  [NOTE] composer draft not cleared: ' + JSON.stringify(cleared))
    } catch (error) {
      console.log('  [NOTE] composer clear failed: ' + (error instanceof Error ? error.message : String(error)))
    }
  }
  const captureComponentDebug = async (label) => {
    try {
      const entries = await cdp.eval(
        '(() => {' +
          'const surfaces = globalThis.tianlightSurfaces;' +
          'if (surfaces === null || surfaces === undefined || typeof surfaces.componentDebug !== "function") return null;' +
          'return surfaces.componentDebug();' +
          '})()',
        20_000,
      )
      if (Array.isArray(entries)) {
        componentDebugAll.push({ shot: label, entries })
        // Write after every shot: a killed or flaky run still leaves the earlier evidence.
        writeSessionDom()
      }
    } catch (error) {
      console.log('  [NOTE] component debug failed: ' + (error instanceof Error ? error.message : String(error)))
    }
  }
  /**
   * v2.6.0 §A9.2: the pixel probe can say "this region is hard to read"; only the skin can
   * say WHY (which zone ratio / guard depth it computed). Every matrix shot records the
   * model snapshot and the normalized surface rectangles into a SEPARATE file, so the
   * dom.json / session-dom.json formats stay untouched. Written after each shot as well as
   * at the end: a late failure keeps the earlier referee data.
   */
  const surfacesFactsAll = []
  const writeSurfacesDom = () => {
    writeFileSync(
      join(dir, 'surfaces-dom.json'),
      JSON.stringify({ generatedFrom: dir, contract: 'tianlight-model-vs-probe v1', shots: surfacesFactsAll }, null, 2) + '\n',
      'utf8',
    )
  }
  const setStored = async (entries) => {
    const script =
      '(() => {' +
      Object.entries(entries)
        .map(([key, value]) => 'localStorage.setItem(' + JSON.stringify(key) + ',' + JSON.stringify(value) + ');')
        .join('') +
      'return true; })()'
    await cdp.eval(script, 10_000)
  }
  /**
   * v2.7.0: write explicit settings through the host's authoritative route. A plain
   * localStorage seed is overwritten by the host snapshot on the next reload (the host
   * file is authoritative), which is exactly what happened when the ON matrix still
   * reported guard=off. PUT + reload makes the seeded value survive every matrix reload.
   */
  const seedHostSettings = async (entries) => {
    const script =
      '(async () => {' +
      'try {' +
      'const current = await (await fetch("/skin-tianlight/_settings")).json();' +
      'const response = await fetch("/skin-tianlight/_settings", {' +
      'method: "PUT",' +
      'headers: { "content-type": "application/json" },' +
      'body: JSON.stringify({ expectedRevision: current.revision, settings: ' + JSON.stringify(entries) + ' })' +
      '});' +
      'return { status: response.status, body: await response.json().catch(() => null) };' +
      '} catch (error) { return { status: 0, body: String(error) }; }' +
      '})()'
    const result = await cdp.eval(script, 15_000)
    if (result === null || result.status !== 200) {
      throw new Error('host settings seed failed: ' + JSON.stringify(result))
    }
    await setStored(entries)
    console.log('  [HOST] seeded ' + Object.keys(entries).length + ' setting(s) at revision ' + (result.body?.revision ?? '?'))
  }
  /**
   * v2.6.0: one wallpaper + scheme + transition write, shared by the v2.3.0 matrix and the
   * high-frequency matrix. The storage entries are identical to the original inline block.
   */
  const applyWallpaperScene = async (scheme, mode, url) => {
    await setStored({
      'tianlight.splash.style': 'off',
      'tianlight.wallpaper': JSON.stringify({ kind: 'image', url }),
      'tianlight.appearance': JSON.stringify({
        v: 1,
        mode,
        sky: { source: 'auto', lightAt: '06:30', darkAt: '18:30' },
        transition: 'off',
        wallpapers: { light: null, dark: null },
      }),
    })
  }
  /**
   * v2.6.0 §A9.2: the skin's own model + normalized surfaces rectangles for one shot.
   * A pre-2.6.0 build exposes no `globalThis.tianlightSurfaces`: record model=null and the
   * DOM rects anyway. A failed page eval logs a [NOTE] and skips this shot, never the
   * matrix. The rects are clamped to the viewport, because a scrolled/transitioning element
   * can report a partial box.
   */
  const recordSurfacesSnapshot = async (name, surfaceDiag) => {
    let facts = null
    try {
      facts = await cdp.eval(
        '(() => {' +
          'const clamp = (value) => Math.max(0, Math.min(1, value));' +
          'const toRect = (node) => {' +
          'if (node === null) return null;' +
          'const r = node.getBoundingClientRect();' +
          'if (r.width < 8 || r.height < 8) return null;' +
          'const x0 = clamp(r.left / innerWidth); const y0 = clamp(r.top / innerHeight);' +
          'const x1 = clamp(r.right / innerWidth); const y1 = clamp(r.bottom / innerHeight);' +
          'if (x1 <= x0 || y1 <= y0) return null;' +
          'return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };' +
          '};' +
          'const panelRect = (() => {' +
          'const node = document.querySelector("[data-tl-wall]");' +
          'if (node === null) return null;' +
          'const r = node.getBoundingClientRect();' +
          // Only an OPEN panel is a surface; a closed host keeps a 0x0 box.
          'return r.width > 80 && r.height > 80 ? toRect(node) : null;' +
          '})();' +
          'let model = null;' +
          'try {' +
          'const api = globalThis.tianlightSurfaces;' +
          'if (api !== null && api !== undefined && typeof api.snapshot === "function") model = JSON.parse(JSON.stringify(api.snapshot()));' +
          '} catch (error) { model = null; }' +
          'return {' +
          'scheme: document.body !== null && document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light",' +
          'viewport: { w: innerWidth, h: innerHeight },' +
          'model,' +
          'rects: {' +
          'sidebar: toRect(document.querySelector("[data-tl-sidebar-col]")),' +
          'workspace: toRect(document.querySelector("[data-tl-conversation]")),' +
          'panel: panelRect,' +
          '},' +
          '};' +
          '})()',
        10_000,
      )
    } catch (error) {
      console.log('  [NOTE] surfaces-dom eval failed for ' + name + ': ' + (error instanceof Error ? error.message : String(error)))
      return
    }
    if (facts === null || typeof facts !== 'object') {
      console.log('  [NOTE] surfaces-dom eval returned no facts for ' + name)
      return
    }
    const viewport = facts.viewport ?? {}
    const rects = facts.rects ?? {}
    const entry = {
      shot: name,
      scheme: facts.scheme === 'dark' ? 'dark' : 'light',
      viewport: { w: Number(viewport.w) || 1280, h: Number(viewport.h) || 900 },
      model: facts.model ?? null,
      rects: { sidebar: rects.sidebar ?? null, workspace: rects.workspace ?? null, panel: rects.panel ?? null },
      surfaces: {
        guard: typeof surfaceDiag.guard === 'string' ? surfaceDiag.guard : null,
        boost: typeof surfaceDiag.boost === 'string' ? surfaceDiag.boost : null,
        fog: typeof surfaceDiag.fog === 'string' ? surfaceDiag.fog : null,
        sidebarVar: typeof surfaceDiag.sidebarVar === 'string' ? surfaceDiag.sidebarVar : '',
        workspaceVar: typeof surfaceDiag.workspaceVar === 'string' ? surfaceDiag.workspaceVar : '',
      },
    }
    surfacesFactsAll.push(entry)
    console.log(
      '  [SNAPSHOT] ' +
        name +
        ' model=' +
        (entry.model === null ? 'null' : 'ok') +
        ' scheme=' +
        entry.scheme +
        ' sidebar=' +
        JSON.stringify(entry.rects.sidebar) +
        ' workspace=' +
        JSON.stringify(entry.rects.workspace) +
        ' panel=' +
        JSON.stringify(entry.rects.panel),
    )
    writeSurfacesDom()
  }
  const shoot = async (name) => {
    // v2.6.0 A9 复测：阶段 B 的 `-composer-typed` 抓图会在产品草稿里留下那行字；若不在
    // 每张非 typed 抓图前清掉，后续 session/workspace 抓图的文字 2% 簇会被这行字污染
    // （实测 dark-mid 的探针文字簇 187→189，深色场景的对比度就漂 0.24）。清理是 lab 的
    // 责任，不是产品像素：typed 抓图本身保留这行字，其它抓图一律回到空 composer。
    // `-menu-open` also keeps its state: focusing/clearing the composer closes the portal
    // menu before the screenshot/debug pass (alpha.3b lost all menu debug rows this way).
    if (name.endsWith('-composer-typed') === false && name.endsWith('-menu-open') === false) {
      await clearComposerDraft()
      await sleep(120)
    }
    // The product's preview notice mounts on its own schedule; a shot taken between its
    // render and the dismiss pass shows the modal instead of the skin. Clear it again
    // right before every capture (v2.4.0: one run captured the notice on all 15 shots).
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const clicked = await dismissProductModalsInMatrix()
      if (clicked !== true) break
      await sleep(220)
    }
    await sleep(180)
    // What the guard decided on this shot: a screenshot cannot tell "deep enough" from
    // "the guard never fired". Kept in matrix.json as well as the console line.
    const surfaceDiag = await cdp.eval(
      '(() => {' +
        'const body = document.body;' +
        'const style = getComputedStyle(body);' +
        'const bgOf = (selector) => {' +
        'const node = document.querySelector(selector);' +
        'return node === null ? null : getComputedStyle(node).backgroundColor;' +
        '};' +
        'return {' +
        'guard: body.getAttribute("data-tl-surf-guard"),' +
        'boost: body.getAttribute("data-tl-surf-boost"),' +
        'sidebarVar: style.getPropertyValue("--tl-surf-sidebar").trim(),' +
        'workspaceVar: style.getPropertyValue("--tl-surf-workspace").trim(),' +
        'fog: style.getPropertyValue("--tl-surf-fog-scale").trim(),' +
        'sidebarBg: bgOf("[data-tl-sidebar-col]"),' +
        'conversationBg: bgOf("[data-tl-conversation]"),' +
        '};' +
        '})()',
      10_000,
    )
    console.log(
      '  [SURF] ' +
        name +
        ' guard=' +
        String(surfaceDiag.guard) +
        ' boost=' +
        String(surfaceDiag.boost) +
        ' sidebar=' +
        String(surfaceDiag.sidebarVar) +
        ' workspace=' +
        String(surfaceDiag.workspaceVar) +
        ' fog=' +
        String(surfaceDiag.fog),
    )
    const path = join(dir, name + '.png')
    await cdp.screenshot(path)
    // v2.6.0 §A9.2: after the pixels, record the skin's own numbers for the referee.
    await recordSurfacesSnapshot(name, surfaceDiag)
    shots.push({ name, path: relative(ROOT, path), surfaces: surfaceDiag })
    console.log('  [SHOT] ' + name)
  }
  /**
   * A real pointer click (v2.4.0). Two product surfaces in this lab ignore a synthetic
   * `.click()` — the preview notice did, and the wallpaper handle does too — while a
   * pointer press/release at the element's centre works, which is also what a user does.
   */
  const pointerClick = async (selector) => {
    const box = await cdp.eval(
      '(() => { const node = document.querySelector(' +
        JSON.stringify(selector) +
        '); if (node === null) return null; const r = node.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return null; return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()',
      5_000,
    )
    if (box === null) return false
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    return true
  }
  const reloadAndSettle = async (scheme) => {
    await cdp.reload()
    const applied = await cdp.waitFor('document.body !== null && document.body.hasAttribute(' + JSON.stringify(SKIN_ATTR) + ')', 20_000)
    if (!applied.ok) throw new Error('skin did not apply for the matrix')
    const flipped = await cdp.waitFor(
      'document.body.hasAttribute(' + JSON.stringify('data-ds-dark-theme') + ') === ' + (scheme === 'dark' ? 'true' : 'false'),
      8_000,
    )
    if (!flipped.ok) {
      if (schemeAttrMode === true) {
        // Pre-2.3.0 baseline build: no appearance controller, so the matrix forces the
        // product's own scheme marker after load (the skin's CSS is keyed on it).
        await cdp.eval(
          '(() => { if (' +
            JSON.stringify(scheme) +
            ' === "dark") document.body.setAttribute("data-ds-dark-theme", ""); else document.body.removeAttribute("data-ds-dark-theme"); return true; })()',
          5_000,
        )
        await sleep(400)
      } else {
        // A fixed stored mode whose scheme disagrees with DSH's own preference becomes
        // "follow" at boot (by design). A real user click would switch it, so the matrix
        // performs the same write through the public controller and settles again.
        await cdp.eval('(() => { try { globalThis.tianlightAppearance.apply({ mode: ' + JSON.stringify(scheme) + ', transition: "off" }); return true; } catch (error) { return String(error); } })()')
        const again = await cdp.waitFor(
          'document.body.hasAttribute(' + JSON.stringify('data-ds-dark-theme') + ') === ' + (scheme === 'dark' ? 'true' : 'false'),
          8_000,
        )
        if (!again.ok) {
          const diag = await cdp.eval('(() => { try { return __dshTianlightInstance.diag().appearance; } catch (error) { return String(error); } })()')
          throw new Error('scheme did not become ' + scheme + ' in this runtime; diag=' + JSON.stringify(diag))
        }
      }
    }
    // v2.6.0: wait for webfonts before any shot. The model-picker label ("推理 · 无档位")
    // renders with a fallback font until document.fonts is loaded, which used to show up as
    // a ~356 px glyph-antialiasing difference between otherwise identical runs.
    try {
      await cdp.waitFor('document.fonts === undefined || document.fonts.status === "loaded"', 5_000)
    } catch {
      // older hosts without FontFaceSet: the shots are still valid
    }
    // The wallpaper scene needs a decoded frame; the veil/fog transition is 900 ms.
    await sleep(1_400)
    await dismissProductModalsInMatrix()
    // A late-mounting notice can appear after the first pass; give it one more beat.
    await sleep(600)
    await dismissProductModalsInMatrix()
    await sleep(300)
    if (noComponentGuard === true) {
      await cdp.eval('(() => { globalThis.__tlComponentGuardOff = true; try { globalThis.tianlightSurfaces?.refresh?.(); } catch (error) { /* ignore */ } return true; })()')
    }
  }

  // Splash off so every shot is the real interface (the film would cover it).
  await cdp.seed('off')
  // Fixed 1280x900 viewport (window-size alone leaves the browser chrome out).
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  } catch (error) {
    console.log('  [NOTE] no viewport override: ' + (error instanceof Error ? error.message : String(error)))
  }
  /** Close the first-run / preview modals so the session surface is visible. */
  const dismissProductModalsInMatrix = () => dismissProductModals(cdp)
  // ---- v2.4.0: the surface controls themselves -------------------------------
  // Shot FIRST, on a freshly loaded page: the wallpaper panel opens reliably right after
  // a load, and after a dozen matrix reloads it stopped mounting in this lab (the handle
  // click landed but `[data-tl-wall]` stayed 0x0). Order is part of the evidence.
  // v2.6.0: `--matrix-scope hf` skips this prelude (it would delay the high-frequency loop).
  if (matrixScope === 'full') {
    try {
      await setStored({
        'tianlight.wallpaper': JSON.stringify({ kind: 'image', url: wallpapers.mid }),
        'tianlight.splash.style': 'off',
        'tianlight.appearance': JSON.stringify({
          v: 1,
          mode: 'dark',
          sky: { source: 'auto', lightAt: '06:30', darkAt: '18:30' },
          transition: 'off',
          wallpapers: { light: null, dark: null },
        }),
      })
      await reloadAndSettle('dark')
      const clicked = await cdp.eval('(() => { const handle = document.querySelector("[data-tl-wall-handle]"); if (handle === null) return false; handle.click(); return true; })()')
      await sleep(900)
      const panel = await cdp.eval(
        '(() => {' +
          'const host = document.querySelector("[data-tl-wall]");' +
          'if (host === null) return { open: false, reason: "no panel host" };' +
          'const r = host.getBoundingClientRect();' +
          'return { open: r.width > 80 && r.height > 80, size: [Math.round(r.width), Math.round(r.height)], detail: host.hasAttribute("data-tl-open") };' +
          '})()',
        5_000,
      )
      if (clicked === true && panel !== null && panel.open === true) {
        await cdp.eval('(() => { const group = document.querySelector(\'[data-tl-group="legibility"]\'); if (group !== null) group.open = true; return true; })()')
        await sleep(600)
        await shoot('dark-surfaces-panel-follow')
        // manual state: an explicit depth per zone makes the restore-follow button appear
        await cdp.eval('(() => { try { globalThis.tianlightSurfaces.apply({ sidebar: { alpha: 0.5 }, workspace: { alpha: 0.34 } }); return true; } catch (error) { return String(error); } })()')
        await sleep(800)
        await shoot('dark-surfaces-panel-manual')
        await cdp.eval('(() => { try { globalThis.tianlightSurfaces.apply({ sidebar: { alpha: null }, workspace: { alpha: null } }); return true; } catch (error) { return String(error); } })()')
        await sleep(400)
        await shoot('dark-surfaces-panel-restored')
        await cdp.eval('(() => { const handle = document.querySelector("[data-tl-wall-handle]"); if (handle !== null) handle.click(); return true; })()')
        await sleep(500)
      } else {
        console.log('  [NOTE] wallpaper panel did not open for the surface shots: ' + JSON.stringify(panel))
      }
    } catch (error) {
      console.log('  [NOTE] surface panel capture skipped: ' + (error instanceof Error ? error.message : String(error)))
    }
  }
  /**
   * v2.4.0 §5.1: open the seeded / stub-model session, record its REAL region rectangles
   * for the contrast probe (`session-dom.json`), then take the 6-turn shot. v2.6.0 reuses
   * the same path for the high-frequency wallpapers; `shotName` is the only per-combination
   * input, so the v2.3.0 shots keep byte-identical names and logic.
   */
  // v2.8.0: the StubModel session must prove the reasoning rheostat resolved a real
  // model catalog. 0.2.x serves it from remote.session.modelCatalog; 0.3.0 from
  // remote.models.catalog — this one assertion covers whichever path the build uses.
  let rheostatChecked = false
  const openSessionRow = () =>
    cdp.eval(
      '(() => {' +
        // Prefer a row whose text mentions the seeded conversation, then any row that
        // looks like a session entry (the product reuses several class families).
        'const rows = [...document.querySelectorAll(\'[data-slot^="sidebar.session.row"], [class*="sessionRow"], [class*="session_row"], [class*="sessionRow"], a[href*="session"], button[data-session-id]\')];' +
        'const preferred = rows.find((node) => /侧栏|对话区|Surface depth/i.test(String(node.textContent ?? "")));' +
        'const target = preferred ?? rows.find((node) => String(node.textContent ?? "").trim().length > 0) ?? null;' +
        'if (target === null) return false;' +
        'target.click();' +
        'return true;' +
        '})()',
    )
  const captureSixTurns = async (shotName) => {
    if (seedTurns !== null || (stubModel && turnCount > 0)) {
      let openedSession = await openSessionRow()
      if (openedSession !== true) {
        // 偶发：侧栏会话行还没渲染出来。重载一次再试，别让整个组合缺一张抓图。
        console.log('  [NOTE] session row missing, reloading once for ' + shotName)
        await cdp.eval('(() => { location.reload(); return true; })()')
        await sleep(3500)
        openedSession = await openSessionRow()
      }
      if (openedSession === true) {
        const transcript = await cdp.waitFor('document.querySelectorAll("[data-tl-bubble]").length > 0', 12_000)
        if (transcript.ok !== true) console.log('  [NOTE] session opened but no [data-tl-bubble] was stamped')
        await sleep(900)
        if (rheostatChecked === false) {
          rheostatChecked = true
          const rheostat = await cdp.waitFor(
            '(() => { const node = document.querySelector("[data-tl-rheo]"); return node !== null && node.hasAttribute("data-tl-rheo-empty") === false; })()',
            10_000,
          )
          assert(
            'reasoning rheostat reads the model catalog (0.2.x session / 0.3.x models remote)',
            rheostat.ok === true,
            JSON.stringify({ ok: rheostat.ok, elapsedMs: rheostat.elapsedMs, last: rheostat.last }),
          )
        }
        // v2.6.0 严格验收：会话刚打开时产品还会自己往下滚（新回复追加/自动滚动）。
        // 如果矩形在滚动前记录、截图在滚动后拍，段落矩形会落在壁纸上，探针就会量出
        // 「壁纸自身对比度」（1.2:1 那种伪影）。先把滚动钉到底部并等它稳定，再记录矩形。
        try {
          await cdp.eval(
            '(() => {' +
              'const flow = document.querySelector("[data-tl-conversation]");' +
              'const node = flow ?? document.scrollingElement;' +
              'if (node !== null) node.scrollTop = node.scrollHeight;' +
              'return true;' +
              '})()',
          )
          let previousScroll = -1
          for (let attempt = 0; attempt < 20; attempt += 1) {
            const current = await cdp.eval(
              '(() => {' +
                'const flow = document.querySelector("[data-tl-conversation]");' +
                'const node = flow ?? document.scrollingElement;' +
                'return node === null ? 0 : node.scrollTop;' +
                '})()',
            )
            if (current === previousScroll) break
            previousScroll = current
            await sleep(120)
          }
        } catch (error) {
          console.log('  [NOTE] scroll settle failed: ' + (error instanceof Error ? error.message : String(error)))
        }
        // Record the REAL region rectangles while the transcript is on screen: the
        // contrast probe must measure bubbles where they are, not where a fixed
        // percentage guesses. Written next to the shots as session-dom.json.
        try {
          const sessionFacts = await cdp.eval(
            '(() => {' +
              'const toRect = (node) => {' +
              'if (node === null) return null;' +
              'const r = node.getBoundingClientRect();' +
              'if (r.width < 8 || r.height < 8) return null;' +
              'return { x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight };' +
              '};' +
              'const bubbles = [...document.querySelectorAll("[data-tl-bubble]")];' +
              'const inView = (node) => {' +
              'const r = node.getBoundingClientRect();' +
              'if (r.width < 8 || r.height < 8) return false;' +
              'if (getComputedStyle(node).visibility === "hidden") return false;' +
              // The transcript scrolls: an older turn sits above the viewport and its rect
              // would map to zero pixels. Only what is actually on screen counts.
              'return r.bottom > 0 && r.top < innerHeight;' +
              '};' +
              // The assistant reply is plain body text (no bubble fill), so its region is
              // the union of the visible paragraphs left of the column centre.
              // The assistant reply is plain body text (no bubble fill), so its region is
              // the union of the visible paragraphs left of the column centre.
              // v2.6.0 严格验收：inView 只看视口，挡不住「被父级 overflow 裁掉」的
              // 段落——那种矩形落在壁纸上，探针会量出壁纸自身的对比度（1.2:1 的伪影）。
              // 这里沿祖先链把矩形与每个滚动/裁切容器的 client rect 求交，被裁掉
              // 一半以上的段落不算「看得见」。
              'const clipped = (node) => {' +
              'let rect = node.getBoundingClientRect();' +
              'let cursor = node.parentElement;' +
              'while (cursor !== null && cursor !== document.body && cursor !== document.documentElement) {' +
              'const style = getComputedStyle(cursor);' +
              'const overflow = style.overflow + style.overflowX + style.overflowY;' +
              'if (/hidden|auto|scroll|clip/.test(overflow)) {' +
              'const box = cursor.getBoundingClientRect();' +
              'const top = Math.max(rect.top, box.top);' +
              'const bottom = Math.min(rect.bottom, box.bottom);' +
              'const left = Math.max(rect.left, box.left);' +
              'const right = Math.min(rect.right, box.right);' +
              'if (bottom - top < Math.min(8, rect.height * 0.5) || right - left < rect.width * 0.5) return true;' +
              'rect = { top, bottom, left, right, width: right - left, height: bottom - top };' +
              '}' +
              'cursor = cursor.parentElement;' +
              '}' +
              'return false;' +
              '};' +
              'const paragraphs = [...document.querySelectorAll("p")].filter((node) => {' +
              'if (inView(node) === false || String(node.textContent ?? "").trim() === "") return false;' +
              'const r = node.getBoundingClientRect();' +
              // Assistant body text STARTS left of the column centre; the user bubble sits
              // entirely right of it. Comparing the centre would exclude a full-width
              // paragraph, which is exactly how the first attempt lost the reply region.
              'if (r.left <= 240 || r.left >= innerWidth / 2) return false;' +
              'return clipped(node) === false;' +
              '});' +
              'const union = (nodes) => {' +
              'if (nodes.length === 0) return null;' +
              'let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;' +
              'for (const node of nodes) {' +
              'const r = node.getBoundingClientRect();' +
              'left = Math.min(left, Math.max(0, r.left)); top = Math.min(top, Math.max(0, r.top));' +
              'right = Math.max(right, Math.min(innerWidth, r.right)); bottom = Math.max(bottom, Math.min(innerHeight, r.bottom));' +
              '}' +
              'if (right <= left || bottom <= top) return null;' +
              'return { x: left / innerWidth, y: top / innerHeight, w: (right - left) / innerWidth, h: (bottom - top) / innerHeight };' +
              '};' +
              'const byRole = (role) => {' +
              'const visibleBubbles = bubbles.filter(inView);' +
              // The most recent bubble is the bottom-most one.
              'visibleBubbles.sort((left, right) => right.getBoundingClientRect().top - left.getBoundingClientRect().top);' +
              'const match = visibleBubbles.find((node) => {' +
              'if (String(node.textContent ?? "").trim() === "") return false;' +
              'const box = node.getBoundingClientRect();' +
              'if (box.width < 40 || box.height < 20) return false;' +
              'return role === "user" ? box.left + box.width / 2 > innerWidth / 2 : box.left + box.width / 2 <= innerWidth / 2;' +
              '});' +
              'return match === undefined ? null : toRect(match);' +
              '};' +
              'const assistantText = union(paragraphs.slice(-6));' +
              'return {' +
              'shot: ' + JSON.stringify(shotName) + ',' +
              'bubbles: bubbles.length,' +
              'paragraphs: paragraphs.length,' +
              'rects: {' +
              'sidebar: toRect(document.querySelector("[data-tl-sidebar-col]")),' +
              'conversation: toRect(document.querySelector("[data-tl-conversation]")),' +
              'transcript: union(paragraphs.slice(-8)) ?? toRect(document.querySelector(\'[data-slot="conversation.chat.flow"], [data-chat-flow]\')),' +
              'composer: toRect(document.querySelector("[data-tl-composer]")),' +
              'userBubble: byRole("user"),' +
              'assistantBubble: assistantText,' +
              // Per-paragraph rectangles: the union includes the gaps between messages and
              // dilutes the measurement, so the probe measures each line block and keeps
              // the worst one. `text` lets the acceptance report separate BODY paragraphs
              // from product status/meta lines ("已完成，用时 N 秒").
              'model: toRect(document.querySelector("[data-tl-model]")),' +
              'bubbles: bubbles.filter(inView).slice(0, 6).map(toRect).filter((rect) => rect !== null),' +
              'menu: toRect(document.querySelector("[data-tl-menu]")),' +
              // v2.6.0 阶段 B: text rects inside each component (the probe measures these,
              // not the whole glass card — a card is mostly empty padding).
              'composerText: (() => {' +
              'const composer = document.querySelector("[data-tl-composer]");' +
              'if (composer === null) return null;' +
              'const field = composer.querySelector("textarea, input");' +
              'return toRect(field) ?? toRect(composer);' +
              '})(),' +
              'modelText: toRect(document.querySelector("[data-tl-model-label]")) ?? toRect(document.querySelector("[data-tl-model]")),' +
              'bubbleTexts: bubbles.filter(inView).slice(0, 6).flatMap((bubble) => [...bubble.querySelectorAll("p, li, span, div")].filter((node) => String(node.textContent ?? "").trim() !== "" && node.children.length === 0 && inView(node)).slice(0, 3).map(toRect)).filter((rect) => rect !== null),' +
              'paragraphs: paragraphs.slice(-8).map((node) => {' +
              'const rect = toRect(node);' +
              'if (rect === null) return null;' +
              'return { ...rect, text: String(node.textContent ?? "").trim().slice(0, 48) };' +
              '}).filter((rect) => rect !== null),' +
              '},' +
              '};' +
              '})()',
            10_000,
          )
          sessionFactsAll.push(sessionFacts)
          console.log(
            '  [SESSDOM] ' +
              JSON.stringify({ shot: sessionFacts.shot, bubbles: sessionFacts.bubbles, paragraphs: sessionFacts.paragraphs, user: sessionFacts.rects.userBubble !== null, assistant: sessionFacts.rects.assistantBubble !== null }),
          )
        } catch (error) {
          console.log('  [NOTE] session rects failed: ' + (error instanceof Error ? error.message : String(error)))
        }
        // v2.6.0 B2: an empty composer is the placeholder state the probe measures.
        await clearComposerDraft()
        // 矩形记录完再等一小会儿，确保截图与矩形处于同一个滚动位置。打开会话行时
        // 产品可能异步恢复草稿，所以清理要放在截图前紧挨着再做一次（shoot 里还会做）。
        await sleep(180)
        await clearComposerDraft()
        await shoot(shotName)
        await captureComponentDebug(shotName)
        // v2.6.0 阶段 B：往输入框里真打一行字再拍——探针要量的是「用户正在打的
        // 不透明正文」，不是灰色的 placeholder 提示。
        try {
          const focused = await cdp.eval('(() => {' +
            'const composer = document.querySelector("[data-tl-composer]");' +
            'if (composer === null) return false;' +
            'const field = composer.querySelector("textarea, input, [contenteditable=true]");' +
            'if (field === null) return false;' +
            'field.focus();' +
            'return true;' +
            '})()')
          if (focused === true) {
            await cdp.send('Input.insertText', { text: '读得清这一行字吗？' })
            await sleep(500)
            const typedFacts = await cdp.eval(
              '(() => {' +
                'const toRect = (node) => {' +
                'if (node === null) return null;' +
                'const r = node.getBoundingClientRect();' +
                'if (r.width < 8 || r.height < 8) return null;' +
                'return { x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight };' +
                '};' +
                'const composer = document.querySelector("[data-tl-composer]");' +
                'const field = composer === null ? null : composer.querySelector("textarea, input, [contenteditable=true]");' +
                'const bubbles = [...document.querySelectorAll("[data-tl-bubble]")].filter((node) => node.getBoundingClientRect().width > 8);' +
                'return {' +
                'shot: ' + JSON.stringify(shotName + '-composer-typed') + ',' +
                'rects: {' +
                'composer: toRect(composer),' +
                'composerText: toRect(field) ?? toRect(composer),' +
                'model: toRect(document.querySelector("[data-tl-model]")),' +
                'modelText: toRect(document.querySelector("[data-tl-model-label]")) ?? toRect(document.querySelector("[data-tl-model]")),' +
                'bubbles: bubbles.slice(0, 6).map(toRect).filter((rect) => rect !== null),' +
                '},' +
                '};' +
                '})()',
              10_000,
            )
            if (typedFacts !== null && typedFacts.rects !== undefined && typedFacts.rects.composerText !== null) {
              componentsDomAll.push(typedFacts)
            }
            // v2.6.0 A9.4: typing changes the composer text but not the attributes the
            // legibility observer watches, so the zone snapshot could still describe the
            // pre-typing state. Ask the skin for a normal (throttled) evaluation while the
            // typed text is on screen, then record it — no checkNow, no full-resolution
            // diagnostic path, so the 8 ms perf sample stays a normal evaluation.
            try {
              await cdp.eval('(() => { try { globalThis.tianlightSurfaces?.refresh?.(); return true; } catch (error) { return String(error); } })()', 5_000)
            } catch (error) {
              console.log('  [NOTE] typed-state refresh failed: ' + (error instanceof Error ? error.message : String(error)))
            }
            await sleep(2_000)
            await shoot(shotName + '-composer-typed')
            await captureComponentDebug(shotName + '-composer-typed')
            // The product's composer is a Lexical contenteditable, so the old
            // textarea/input value reset did nothing: the typed line stayed in the draft and
            // contaminated the next screenshots' text cluster. Delete through the real
            // editor and verify.
            await clearComposerDraft()
            await sleep(300)
          }
        } catch (error) {
          console.log('  [NOTE] composer typed capture failed: ' + (error instanceof Error ? error.message : String(error)))
        }
        // v2.6.0 阶段 B：再打开模型胶囊的菜单，记录组件矩形并拍一张带 menu 的图。
        try {
          const menuOpened = await cdp.eval('(() => {' +
            'const node = document.querySelector("[data-tl-model]");' +
            'if (node === null) return false;' +
            'node.click();' +
            'return true;' +
            '})()')
          if (menuOpened === true) {
            // 节流评估最长 1.5 s：等它跑完再拍，截到的才是「菜单已被求解」的画面。
            // v2.6.0 A9.4: make the menu-open state part of a normal evaluation explicitly
            // (the attribute observer usually does this, but a just-mounted portal can race).
            try {
              await cdp.eval('(() => { try { globalThis.tianlightSurfaces?.refresh?.(); return true; } catch (error) { return String(error); } })()', 5_000)
            } catch (error) {
              console.log('  [NOTE] menu-state refresh failed: ' + (error instanceof Error ? error.message : String(error)))
            }
            await sleep(2_200)
            const componentFacts = await cdp.eval(
              '(() => {' +
                'const toRect = (node) => {' +
                'if (node === null) return null;' +
                'const r = node.getBoundingClientRect();' +
                'if (r.width < 8 || r.height < 8) return null;' +
                'return { x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight };' +
                '};' +
                'const inView = (node) => {' +
                'const r = node.getBoundingClientRect();' +
                'return r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < innerHeight;' +
                '};' +
                'const bubbles = [...document.querySelectorAll("[data-tl-bubble]")].filter(inView);' +
                'return {' +
                'shot: ' + JSON.stringify(shotName + '-menu-open') + ',' +
                'rects: {' +
                'composer: toRect(document.querySelector("[data-tl-composer]")),' +
                'model: toRect(document.querySelector("[data-tl-model]")),' +
                'bubbles: bubbles.slice(0, 6).map(toRect).filter((rect) => rect !== null),' +
                'menu: toRect(document.querySelector("[data-tl-menu]")),' +
                'composerText: (() => {' +
                'const composer = document.querySelector("[data-tl-composer]");' +
                'if (composer === null) return null;' +
                'const field = composer.querySelector("textarea, input");' +
                'return toRect(field) ?? toRect(composer);' +
                '})(),' +
                'modelText: toRect(document.querySelector("[data-tl-model-label]")) ?? toRect(document.querySelector("[data-tl-model]")),' +
                'bubbleTexts: bubbles.slice(0, 6).flatMap((bubble) => [...bubble.querySelectorAll("p, li, span, div")].filter((node) => String(node.textContent ?? "").trim() !== "" && node.children.length === 0 && inView(node)).slice(0, 3).map(toRect)).filter((rect) => rect !== null),' +
                'menuTexts: (() => {' +
                'const menu = document.querySelector("[data-tl-menu]");' +
                'if (menu === null) return [];' +
                'const items = [...menu.querySelectorAll("p, span, button, [role=menuitem], div")];' +
                'return items.filter((node) => {' +
                'if (String(node.textContent ?? "").trim() === "" || node.children.length > 0) return false;' +
                'return inView(node);' +
                '}).slice(0, 8).map(toRect).filter((rect) => rect !== null);' +
                '})(),' +
                '},' +
                '};' +
                '})()',
              10_000,
            )
            if (componentFacts !== null && componentFacts.rects !== undefined && componentFacts.rects.menu !== null) {
              componentsDomAll.push(componentFacts)
            }
            await shoot(shotName + '-menu-open')
            await captureComponentDebug(shotName + '-menu-open')
            await cdp.eval('(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); document.body.click(); return true; })()')
            await sleep(450)
          }
        } catch (error) {
          console.log('  [NOTE] component menu capture failed: ' + (error instanceof Error ? error.message : String(error)))
        }
      } else {
        console.log('  [NOTE] no session row found for the 6-turn shot')
      }
    }
  }
  // v2.6.0: `--matrix-scope hf` iterates none of the v2.3.0 combinations; the
  // high-frequency block below is then the only capture besides the 6-turn path.
  // v2.6.0 C1: an explicit glass-depth / live-blur run for the component calibration.
  // Written before the first scene's reload; the keys persist across the whole matrix.
  if (glassDepthArg !== null) {
    await setStored({
      'tianlight.glassDepth': glassDepthArg,
      'tianlight.glassLive': glassLiveArg === 'on' ? '1' : '0',
    })
    console.log('  [GLASS] depth=' + glassDepthArg + ' live=' + (glassLiveArg === 'on' ? 'on' : 'off'))
  }
  // v2.7.0: explicit guard for the ON acceptance matrix (the shipped default is off).
  if (surfacesGuardArg !== null) {
    const guardEntries = {
      'tianlight.surfaces': JSON.stringify({ v: 1, guard: surfacesGuardArg, sidebar: { alpha: null }, workspace: { alpha: null } }),
      'tianlight.legibility': JSON.stringify({ enabled: surfacesGuardArg !== 'off', threshold: 4.5, boost: 0.12 }),
    }
    await seedHostSettings(guardEntries)
    console.log('  [SURFACES] guard=' + surfacesGuardArg)
  }
  const appearanceSchemes = matrixScope === 'full' ? [['light', 'light'], ['dark', 'dark']] : []
  for (const [scheme, mode] of appearanceSchemes) {
    for (const entry of MATRIX_WALLPAPERS) {
      await applyWallpaperScene(scheme, mode, wallpapers[entry.luma])
      await reloadAndSettle(scheme)
      await shoot(scheme + '-' + entry.luma + '-session')
      // Wallpaper panel (Alt+W equivalent): click the edge handle.
      const opened = await cdp.eval('(() => { const handle = document.querySelector("[data-tl-wall-handle]"); if (handle === null) return false; handle.click(); return true; })()')
      if (opened === true) {
        await sleep(700)
        await shoot(scheme + '-' + entry.luma + '-wallpaper-panel')
        await cdp.eval('(() => { const handle = document.querySelector("[data-tl-wall-handle]"); if (handle !== null) handle.click(); return true; })()')
        await sleep(400)
      }
      // v2.4.0 §5.1: the real 6-turn conversation on this wallpaper (a seeded file or a
      // live stub-model conversation). Opened last so the new-session shots above stay
      // the shipped first-run screen.
      await captureSixTurns(scheme + '-' + entry.luma + '-session-6turns')
    }
    // Low-power variant on the mid wallpaper: glass flattened, no live blur.
    await setStored({
      'tianlight.wallpaper': JSON.stringify({ kind: 'image', url: wallpapers.mid }),
      'tianlight.lowpower': 'on',
    })
    await reloadAndSettle(scheme)
    await shoot(scheme + '-lowpower-session')
    await setStored({ 'tianlight.lowpower': 'off' })
  }
  // ---- v2.6.0 acceptance §A9.1: high-frequency wallpapers --------------------
  // Appended AFTER the v2.3.0 appearance matrix, so the old shot order and its pixel
  // baselines are untouched. Three families x two aspects x two schemes, each with the
  // new-session screen and (when a session exists) the real 6-turn transcript.
  const hfShotStart = shots.length
  for (const [scheme, mode] of [
    ['light', 'light'],
    ['dark', 'dark'],
  ]) {
    for (const entry of HF_WALLPAPERS) {
      const base = scheme + '-' + entry.id
      await applyWallpaperScene(scheme, mode, hfWallpapers[entry.id])
      await reloadAndSettle(scheme)
      await shoot(base + '-session')
      await captureSixTurns(base + '-session-6turns')
    }
  }
  console.log(
    '  [HF] ' + (shots.length - hfShotStart) + ' high-frequency shot(s) from ' + HF_WALLPAPERS.length + ' wallpaper(s) x 2 scheme(s), scope=' + matrixScope,
  )
  // One mid-transition frame of the circular reveal + acceptance #5 timing. A baseline
  // build without the appearance feature skips both. `--appearance-transition` replaces
  // the reveal for a lab whose headless browser cannot snapshot the page (see the option).
  // v2.6.0: `--matrix-scope hf` skips the transition extras as well (fast iteration scope).
  if (schemeAttrMode !== true && matrixScope === 'full') {
    const matrixTransition = appearanceTransition ?? 'reveal'
    await setStored({
      'tianlight.wallpaper': JSON.stringify({ kind: 'image', url: wallpapers.mid }),
      'tianlight.lowpower': 'off',
      'tianlight.appearance': JSON.stringify({
        v: 1,
        mode: 'light',
        sky: { source: 'auto', lightAt: '06:30', darkAt: '18:30' },
        transition: matrixTransition,
        wallpapers: { light: null, dark: null },
      }),
    })
    await reloadAndSettle('light')
    await cdp.eval('globalThis.tianlightAppearance.apply({ mode: "dark" })')
    await sleep(220)
    if (matrixTransition === 'reveal') await shoot('reveal-mid-animation')
    // ---- v2.4.0 acceptance extras: the surfaces UI, the role hub and the product
    // settings page, all on the dark × mid wallpaper (the shipped look must be
    // unchanged there, so these shots also prove the panel does not repaint the zones).
    try {
      await setStored({
        'tianlight.wallpaper': JSON.stringify({ kind: 'image', url: wallpapers.mid }),
        'tianlight.fps': 'auto',
        'tianlight.appearance': JSON.stringify({
          v: 1,
          mode: 'dark',
          sky: { source: 'auto', lightAt: '06:30', darkAt: '18:30' },
          transition: matrixTransition,
          wallpapers: { light: null, dark: null },
        }),
      })
      await reloadAndSettle('dark')
      // role hub (no credentials needed: it is the skin's own surface)
      const hub = await cdp.eval('(() => { try { const hub = globalThis.tianlightRoleHub; if (hub === undefined || hub === null) return "missing"; hub.open(); return "open"; } catch (error) { return "error: " + String(error); } })()')
      if (hub === 'open') {
        await sleep(900)
        await shoot('dark-hub-appearance')
        await cdp.eval('(() => { try { globalThis.tianlightRoleHub.close?.(); } catch (error) {} document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); return true; })()')
        await sleep(500)
      } else {
        console.log('  [NOTE] role hub not reachable: ' + String(hub))
      }
      // product settings page (the skin registers a settings.section there). The entry is
      // a chrome button, so it needs a real pointer click, and on some builds it lives in
      // the "more" menu first.
      let settingsOpened = false
      for (const selector of ['[aria-label="Settings" i]', '[aria-label="设置"]', '[data-slot="sidebar.footer.action"] button', 'button[title="Settings" i]']) {
        settingsOpened = await pointerClick(selector)
        if (settingsOpened) break
      }
      if (settingsOpened !== true) {
        // "更多"/"More" opens a menu that holds the settings row.
        await pointerClick('[aria-label="More" i]')
        await sleep(500)
        settingsOpened = await cdp.eval(
          '(() => {' +
            'const wanted = /^(settings|设置|preferences)$/i;' +
            'const rows = [...document.querySelectorAll("button, [role=menuitem], [role=button], a")];' +
            'const target = rows.find((node) => wanted.test(String(node.getAttribute("aria-label") ?? "").trim()) || wanted.test(String(node.textContent ?? "").trim()));' +
            'if (target === undefined) return false;' +
            'target.click();' +
            'return true;' +
            '})()',
        )
      }
      if (settingsOpened === true) {
        await sleep(1400)
        await shoot('dark-settings-appearance')
        await cdp.eval('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); true')
        await sleep(600)
      } else {
        console.log('  [NOTE] product settings entry not found; settings shot skipped')
      }
      // 15fps tier: the guard must only change alpha, never turn on a blur
      await setStored({ 'tianlight.fps': '15' })
      await reloadAndSettle('dark')
      await shoot('dark-15fps-session')
      await setStored({ 'tianlight.fps': 'auto' })
    } catch (error) {
      console.log('  [NOTE] v2.4.0 extras skipped: ' + (error instanceof Error ? error.message : String(error)))
    }
    // Acceptance #5: measure the click-to-settled switch (attribute flip + reveal end +
    // long tasks in the window). Three samples, because a single 50 ms-class long task on
    // a software-rendered lab is at the measurement noise floor: one number cannot tell
    // "our work is too heavy" from "the machine hiccuped".
    const switchTimings = []
    for (let sample = 0; sample < 3; sample += 1) {
      const mode = sample % 2 === 0 ? 'light' : 'dark'
      const measured = await cdp.eval(
        '(async () => {' +
          'const api = globalThis.tianlightAppearance;' +
          'const longTasks = [];' +
          'const longTaskStarts = [];' +
          'const t0 = performance.now();' +
          'let observer = null;' +
          'try { observer = new PerformanceObserver((list) => { for (const entry of list.getEntries()) { longTasks.push(Math.round(entry.duration)); longTaskStarts.push(Math.max(0, Math.round(entry.startTime - t0))); } }); observer.observe({ type: "longtask", buffered: false }); } catch (error) { observer = null; }' +
          'api.apply({ mode: ' + JSON.stringify(mode) + ', transition: ' + JSON.stringify(matrixTransition) + ' });' +
          'const flipMs = performance.now() - t0;' +
          'const settled = await new Promise((done) => {' +
          'const start = performance.now();' +
          'const poll = () => {' +
          'if (!document.body.hasAttribute("data-tl-theme-switching") || performance.now() - start > 1500) return done(performance.now() - t0);' +
          'requestAnimationFrame(poll);' +
          '};' +
          'poll();' +
          '});' +
          'await new Promise((done) => setTimeout(done, 120));' +
          'try { if (observer !== null) observer.disconnect(); } catch (error) {}' +
          'let skinTiming = null;' +
          'try { skinTiming = typeof api.timing === "function" ? api.timing() : null; } catch (error) { skinTiming = null; }' +
          'const settledMs = Math.round(settled);' +
          'const before = [];' +
          'const after = [];' +
          'longTaskStarts.forEach((start, index) => { (start < settledMs ? before : after).push(longTasks[index]); });' +
          'return { transition: ' + JSON.stringify(matrixTransition) + ', target: ' + JSON.stringify(mode) + ', flipMs: Math.round(flipMs), settledMs, longTasks, longTaskStarts, longTasksBeforeSettle: before, longTasksAfterSettle: after, maxLongTaskMs: longTasks.length === 0 ? 0 : Math.max(...longTasks), maxLongTaskBeforeSettleMs: before.length === 0 ? 0 : Math.max(...before), maxLongTaskAfterSettleMs: after.length === 0 ? 0 : Math.max(...after), skinTiming, scheme: document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light" };' +
          '})()',
        5_000,
      )
      switchTimings.push(measured)
      console.log('  [SHOT] reveal timing[' + sample + '] ' + JSON.stringify(measured))
      await sleep(400)
    }
    const switchTiming = switchTimings[0]
    writeFileSync(
      join(dir, 'matrix.json'),
      JSON.stringify({ dshVersion, viewport: '1280x900', matrixScope, appearanceTransition: matrixTransition, shots, switchTiming, switchTimings }, null, 2) + '\n',
      'utf8',
    )
    writeSessionDom()
    writeSurfacesDom()
    return
  }
  writeFileSync(join(dir, 'matrix.json'), JSON.stringify({ dshVersion, viewport: '1280x900', matrixScope, shots }, null, 2) + '\n', 'utf8')
  writeSessionDom()
  writeSurfacesDom()
  console.log('smoke: matrix ' + shots.length + ' shot(s) -> ' + dir)
}

// ---- v2.5.0 companion switch evidence (optional: --pet-switch <dir>) --------
// The release asks for the switch's user-visible states: the panel section in both states
// (light + dark), the pet menu, the two-stage confirm and the "hidden" hint.
//
// Rules that make this measurable in a headless lab (see docs/ACCEPTANCE-v2.4.0.md):
//   - every interaction is a REAL pointer press/release (`Input.dispatchMouseEvent`) at a
//     point verified with `document.elementFromPoint`; headless `element.click()`,
//     synthetic clicks and `Input.insertText` do not reach this product;
//   - the panel opens in the simple picker view, which deliberately hides every adjustment
//     group (the new section included). It lives under the panel's own "more settings"
//     button, so the capture presses that real button first. This also explains the 2.4.0
//     note "scrollIntoView does not move the panel": those groups were display:none.
//   - the DOM facts beside each shot go to pet-switch.json, so a reviewer can check the
//     claim (cat count, module state, aria-pressed, storage, hit targets) without a browser.
async function capturePetSwitch(cdp, dir) {
  mkdirSync(dir, { recursive: true })
  // Same fixed viewport as the appearance matrix, so these shots are directly comparable
  // with the committed v2.4.0 baselines (window-size alone leaves browser chrome out).
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  } catch (error) {
    console.log('  [NOTE] no viewport override: ' + (error instanceof Error ? error.message : String(error)))
  }
  const shots = []
  const records = []
  const record = (name, data) => {
    records.push({ name, ...data })
    console.log('  [PET] ' + name + ' ' + JSON.stringify(data))
  }
  const sleepStep = (ms) => sleep(ms)
  const setStored = async (entries) => {
    const script =
      '(() => {' +
      Object.entries(entries)
        .map(([key, value]) => 'localStorage.setItem(' + JSON.stringify(key) + ',' + JSON.stringify(value) + ');')
        .join('') +
      'return true; })()'
    await cdp.eval(script, 10_000)
  }
  /** The historical dismiss pass. It also matches any button labelled 关闭/Close, which
   *  includes the wallpaper panel's own close button - never call it while the panel is
   *  open (that is how the 2.4.0 "wallpaper-panel" shots lost their panel). */
  const dismissAny = async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const clicked = await dismissProductModals(cdp)
      if (clicked !== true) break
      await sleepStep(220)
    }
  }
  /** Dismiss a visible product DIALOG only (first-run notice, "get started" card). Scoped
   *  to buttons inside a visible [role=dialog] that is NOT one of this skin's own surfaces:
   *  the a11y module marks the wallpaper/font panels as role=dialog too, and their close
   *  button is labelled 关闭 - clicking that would close the panel we are trying to shoot. */
  const dismissProductOverlays = async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const box = await cdp.eval(
        '(() => {' +
          'const visible = (node) => {' +
          'const r = node.getBoundingClientRect();' +
          'const style = getComputedStyle(node);' +
          'return r.width > 4 && r.height > 4 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;' +
          '};' +
          'const own = "[data-tl-wall],[data-tl-font-panel],[data-tl-hub-panel],[data-tl-catchat],[data-tl-cathist],[data-tl-settings]";' +
          'const isOurs = (node) => node.matches(own) || node.closest(own) !== null;' +
          'const texts = ["\u7ee7\u7eed", "Continue", "\u5173\u95ed", "Close", "\u2715", "\u00d7"];' +
          'const label = /^(close|\u5173\u95ed)/i;' +
          'const dialogs = [...document.querySelectorAll("[role=dialog]")].filter(visible).filter((node) => isOurs(node) === false);' +
          'for (const dialog of dialogs) {' +
          'const buttons = [...dialog.querySelectorAll("button, [role=button]")].filter(visible);' +
          'const target = buttons.find((node) => texts.includes(String(node.textContent ?? "").trim()) || label.test(String(node.getAttribute("aria-label") ?? "").trim()));' +
          'if (target === undefined) continue;' +
          'const r = target.getBoundingClientRect();' +
          'return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };' +
          '}' +
          'return null;' +
          '})()',
        5_000,
      )
      if (box === null) return false
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y })
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
      await sleepStep(320)
    }
    return true
  }
  const shoot = async (name) => {
    await dismissProductOverlays()
    await sleepStep(240)
    const path = join(dir, name + '.png')
    await cdp.screenshot(path)
    shots.push({ name, path: relative(ROOT, path) })
    console.log('  [SHOT] ' + name)
  }
  /**
   * Real pointer press/release at a point that PROVABLY belongs to the element: the point
   * is verified with `document.elementFromPoint` first (and a grid inside the element's box
   * is scanned when the centre is covered). The hit report makes a "nothing happened"
   * result diagnosable instead of a mystery.
   */
  const pointerClick = async (selector) => {
    const target = await cdp.eval(
      '(() => {' +
        'const node = document.querySelector(' +
        JSON.stringify(selector) +
        ');' +
        'if (node === null) return { found: false, reason: "no element" };' +
        'const r = node.getBoundingClientRect();' +
        'if (r.width < 4 || r.height < 4) return { found: false, reason: "zero size", rect: [Math.round(r.width), Math.round(r.height)] };' +
        'const describe = (el) => el === null ? "null" : (el.tagName || "") + "[" + [...(el.attributes || [])].map((a) => a.name).filter((name) => name.indexOf("data-") === 0).join(",") + "]";' +
        'const owns = (el) => el === node || (el !== null && node.contains(el));' +
        'const cx = Math.round(r.left + r.width / 2);' +
        'const cy = Math.round(r.top + r.height / 2);' +
        'const centre = document.elementFromPoint(cx, cy);' +
        'if (owns(centre)) return { found: true, x: cx, y: cy, hit: describe(centre), scanned: false };' +
        'const margin = 3;' +
        'for (let dy = margin; dy < r.height - margin; dy += 6) {' +
        'for (let dx = margin; dx < r.width - margin; dx += 6) {' +
        'const x = Math.round(r.left + dx);' +
        'const y = Math.round(r.top + dy);' +
        'const el = document.elementFromPoint(x, y);' +
        'if (owns(el)) return { found: true, x, y, hit: describe(el), scanned: true, centreHit: describe(centre) };' +
        '}' +
        '}' +
        'return { found: false, reason: "covered", rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], centreHit: describe(centre) };' +
        '})()',
      8_000,
    )
    if (target === null || target.found !== true) return target === null ? { found: false, reason: 'eval failed' } : target
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 })
    await sleepStep(280)
    return target
  }
  /** The switch state, read from the product's own surfaces (never from a test flag). */
  const readState = () =>
    cdp.eval(
      '(() => {' +
        'const cat = document.querySelectorAll("[data-tl-cat]").length;' +
        'const petNodes = document.querySelectorAll("[data-tl-say],[data-tl-catchat],[data-tl-cathist],[data-tl-catmenu],[data-tl-duty]").length;' +
        'const toggle = document.querySelector("[data-tl-pet-toggle]");' +
        'const group = document.querySelector(\'[data-tl-group="pet"]\');' +
        'const storage = (() => { try { return JSON.parse(localStorage.getItem("tianlight.modules") ?? "null"); } catch (error) { return null; } })();' +
        'const active = (() => { try { return __dshTianlightInstance.modules().active; } catch (error) { return null; } })();' +
        'const value = group === null ? null : group.querySelector(".tl-wall-summary-value");' +
        'return {' +
        'cat, petNodes, active,' +
        'companion: storage === null || storage.companion === undefined ? null : storage.companion === true,' +
        'activeHasCompanion: Array.isArray(active) ? active.indexOf("companion") >= 0 : null,' +
        'bodyHasCompanion: String(document.body.getAttribute("data-tl-modules") ?? "").split(" ").filter(Boolean).indexOf("companion") >= 0,' +
        'toggleText: toggle === null ? null : String(toggle.textContent ?? "").trim(),' +
        'togglePressed: toggle === null ? null : toggle.getAttribute("aria-pressed"),' +
        'groupValue: value === null ? null : String(value.textContent ?? "").trim(),' +
        'groupHints: group === null ? [] : [...group.querySelectorAll(".tl-wall-hint")].map((node) => String(node.textContent ?? "").trim()),' +
        'globals: { actions: typeof globalThis.tianlightPetActions, chats: typeof globalThis.tianlightPetChats },' +
        '};' +
        '})()',
      10_000,
    )
  /** Product dialogs can re-mount late; wait until none is up (dismissing each time). */
  const waitNoDialog = async (budgetMs) => {
    const started = Date.now()
    for (;;) {
      const dialogs = await cdp.eval('(() => document.querySelectorAll("[role=dialog]").length)()')
      if (dialogs === 0) return true
      if (Date.now() - started > budgetMs) return false
      await dismissProductOverlays()
      await sleepStep(300)
    }
  }
  const settle = async (scheme) => {
    await cdp.reload()
    const applied = await cdp.waitFor('document.body !== null && document.body.hasAttribute(' + JSON.stringify(SKIN_ATTR) + ')', 20_000)
    if (applied.ok !== true) throw new Error('skin did not apply for the pet-switch run')
    const flipped = await cdp.waitFor(
      'document.body.hasAttribute(' + JSON.stringify('data-ds-dark-theme') + ') === ' + (scheme === 'dark' ? 'true' : 'false'),
      8_000,
    )
    if (flipped.ok !== true) {
      await cdp.eval('(() => { try { globalThis.tianlightAppearance.apply({ mode: ' + JSON.stringify(scheme) + ', transition: "off" }); return true; } catch (error) { return String(error); } })()')
      await cdp.waitFor('document.body.hasAttribute(' + JSON.stringify('data-ds-dark-theme') + ') === ' + (scheme === 'dark' ? 'true' : 'false'), 8_000)
    }
    await sleepStep(1_200)
    await dismissAny()
    await sleepStep(300)
    const clear = await waitNoDialog(6_000)
    return { scheme, clear }
  }
  const openPanel = async () => {
    await pointerClick('[data-tl-wall-handle]')
    await sleepStep(800)
    let open = await cdp.eval('(() => { const host = document.querySelector("[data-tl-wall]"); if (host === null) return false; const r = host.getBoundingClientRect(); return r.width > 80 && r.height > 80; })()')
    if (open !== true) {
      await cdp.eval('(() => { const handle = document.querySelector("[data-tl-wall-handle]"); if (handle !== null) handle.click(); return true; })()')
      await sleepStep(800)
      open = await cdp.eval('(() => { const host = document.querySelector("[data-tl-wall]"); if (host === null) return false; const r = host.getBoundingClientRect(); return r.width > 80 && r.height > 80; })()')
    }
    return open === true
  }
  /**
   * The panel opens in the simple "pick a wallpaper" view, which deliberately hides every
   * adjustment group (all v0.5.0 extension sections included - the engineering group and
   * this new pet group). They live under the panel's own "more settings" button, so this
   * presses that REAL button first.
   */
  const switchToAdvanced = async () => {
    const switched = await pointerClick('[data-tl-more-settings]')
    await sleepStep(700)
    const view = await cdp.eval('(() => { const host = document.querySelector("[data-tl-wall]"); const node = host === null ? null : host.querySelector("[data-tl-view]"); return node === null ? null : node.getAttribute("data-tl-view"); })()')
    return { switched, view }
  }
  const openPanelAdvanced = async () => {
    const opened = await openPanel()
    if (opened !== true) return { opened: false }
    const advanced = await switchToAdvanced()
    return { opened: true, advanced }
  }
  /** Expand the pet section and collapse the sibling groups so it is really on screen. */
  const revealPetGroup = async () => {
    const result = await cdp.eval(
      '(() => {' +
        'const group = document.querySelector(\'[data-tl-group="pet"]\');' +
        'if (group === null) return { ok: false, reason: "no pet group in the panel" };' +
        // An ancestor <details> must stay open (a closed ancestor hides the whole subtree);
        // sibling groups above this one are collapsed so the section itself is on screen.
        'for (const details of document.querySelectorAll("[data-tl-wall] details")) {' +
        'if (details.contains(group) && details !== group) details.open = true;' +
        '}' +
        'for (const other of document.querySelectorAll("[data-tl-wall] details")) {' +
        'if (other === group || other.contains(group)) continue;' +
        'other.open = false;' +
        '}' +
        'group.open = true;' +
        'group.scrollIntoView({ block: "center" });' +
        'const describe = (node) => {' +
        'if (node === null || node === undefined) return null;' +
        'const style = getComputedStyle(node);' +
        'const r = node.getBoundingClientRect();' +
        'return { tag: node.tagName, cls: String(node.className || "").slice(0, 60), display: style.display, w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) };' +
        '};' +
        'const visible = () => { const r = group.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height), onScreen: r.width > 60 && r.height > 40 && r.top >= 0 && r.bottom <= innerHeight }; };' +
        'let box = visible();' +
        'if (box.onScreen !== true) {' +
        'let node = group.parentElement;' +
        'while (node !== null) {' +
        'const style = getComputedStyle(node);' +
        'if (/(auto|scroll)/.test(String(style.overflowY))) { node.scrollTop += box.top - 120; break; }' +
        'node = node.parentElement;' +
        '}' +
        'box = visible();' +
        '}' +
        'const chain = [];' +
        'let walk = group;' +
        'for (let depth = 0; depth < 6 && walk !== null; depth += 1) { chain.push(describe(walk)); walk = walk.parentElement; }' +
        'return { ok: true, box, chain, groupOpen: group.open };' +
        '})()',
      8_000,
    )
    await sleepStep(400)
    return result
  }
  const schemeSettings = (scheme, wallpaper) => ({
    'tianlight.splash.style': 'off',
    'tianlight.wallpaper': JSON.stringify({ kind: 'image', url: wallpaper }),
    'tianlight.lowpower': 'off',
    'tianlight.appearance': JSON.stringify({
      v: 1,
      mode: scheme,
      sky: { source: 'auto', lightAt: '06:30', darkAt: '18:30' },
      transition: 'off',
      wallpapers: { light: null, dark: null },
    }),
  })
  const revealed = []
  try {
    // Same synthetic wallpapers the appearance matrix uses: a bright one for the light
    // shots and a dark one for the dark shots. A bright wallpaper behind the dark,
    // low-alpha panel would wash the section out instead of showing the switch.
    const profiles = join(home, 'profiles')
    const profileName = readdirSync(profiles).find((name) => existsSync(join(profiles, name, 'node_modules', SKIN_PACKAGE, 'assets')))
    if (profileName === undefined) throw new Error('installed skin assets not found under ' + profiles)
    const wallpapers = ensureMatrixWallpapers(join(profiles, profileName, 'node_modules', SKIN_PACKAGE, 'assets'))
    const wallpaperFor = (scheme) => (scheme === 'dark' ? wallpapers.dark : wallpapers.bright)
    record('setup', { profile: profileName, wallpapers })
    // The smoke phase leaves the splash seeded as "long", and the host settings mirror can
    // hand that value back to a later page (adoption) - which put an 18.5 s black film over
    // one of these captures. Turn the splash off and clear the host snapshot once, so every
    // reload below is film-free and the shots are the real interface.
    await cdp.seed('off')
    const hostCleared = await cdp.eval(
      '(async () => { try { const response = await fetch("/skin-tianlight/_settings", { method: "DELETE" }); return response.status; } catch (error) { return String(error); } })()',
      10_000,
    )
    record('splash-off', { hostCleared })

    // ---- panel section: both states, light first ---------------------------------
    for (const scheme of ['light', 'dark']) {
      await setStored(schemeSettings(scheme, wallpaperFor(scheme)))
      const settled = await settle(scheme)
      const opened = await openPanelAdvanced()
      if (opened.opened !== true) {
        record(scheme + '-panel', { settled, opened: false, reason: 'wallpaper panel did not open' })
        continue
      }
      // Let the panel's open animation + wallpaper tint settle before the shot (the
      // veil/fog transition alone is 900 ms; a mid-fade shot looks like a transparent pane).
      await sleepStep(1400)
      const settledPanel = await cdp.eval(
        '(() => { const host = document.querySelector("[data-tl-wall]"); if (host === null) return null; const pane = getComputedStyle(host, "::before"); return { open: host.hasAttribute("data-tl-open"), hostOpacity: Number(getComputedStyle(host).opacity), paneOpacity: Number(pane.opacity) }; })()',
      )
      const revealedGroup = await revealPetGroup()
      revealed.push({ scheme, advanced: opened.advanced, ...revealedGroup })
      const on = await readState()
      record(scheme + '-panel-on', { settled, advanced: opened.advanced, panel: settledPanel, box: revealedGroup === null ? null : revealedGroup.box, ...on })
      await shoot(scheme + '-pet-panel-on')
      // The switch itself: a REAL pointer press on the section's ON/OFF button.
      const pressed = await pointerClick('[data-tl-pet-toggle]')
      await sleepStep(900)
      const off = await readState()
      record(scheme + '-panel-off', { pressed, ...off })
      await shoot(scheme + '-pet-panel-off')
      // Back on: exactly one cat, not two (the reinstall must be idempotent).
      const pressedBack = await pointerClick('[data-tl-pet-toggle]')
      await sleepStep(1_200)
      record(scheme + '-panel-back-on', { pressedBack, ...(await readState()) })
    }

    // ---- the pet menu: open state, confirm state, the real hide -------------------
    await setStored(schemeSettings('dark', wallpaperFor('dark')))
    const settledDark = await settle('dark')
    record('settle-dark', settledDark)
    const catClick = await pointerClick('[data-tl-cat]')
    await sleepStep(500)
    const menuOpen = await cdp.eval('(() => { const menu = document.querySelector("[data-tl-catmenu]"); if (menu === null) return null; const r = menu.getBoundingClientRect(); return { shown: menu.hasAttribute("data-tl-show"), visible: r.width > 20 && r.height > 10 }; })()')
    record('pet-menu', { catClick, menuOpen })
    if (menuOpen !== null && menuOpen.shown === true) {
      await shoot('dark-pet-menu-open')
      // First press arms the item (label becomes the confirm wording); nothing is hidden.
      const armedPress = await pointerClick('[data-tl-action="hide"]')
      const armed = await cdp.eval(
        '(() => { const button = document.querySelector(\'[data-tl-action="hide"]\'); if (button === null) return null; return { text: String(button.textContent ?? "").trim(), armed: button.hasAttribute("data-tl-armed"), cat: document.querySelectorAll("[data-tl-cat]").length }; })()',
      )
      record('pet-menu-confirm', { armedPress, armed })
      await shoot('dark-pet-menu-confirm')
      // Four seconds later the item must be back to its normal label (no accidental hide).
      await sleepStep(3_600)
      const reset = await cdp.eval(
        '(() => { const button = document.querySelector(\'[data-tl-action="hide"]\'); if (button === null) return null; return { text: String(button.textContent ?? "").trim(), armed: button.hasAttribute("data-tl-armed"), cat: document.querySelectorAll("[data-tl-cat]").length }; })()',
      )
      record('pet-menu-reset', reset)
      // Two presses inside the window: the pet really goes away.
      const hideArm = await pointerClick('[data-tl-action="hide"]')
      const hideConfirm = await pointerClick('[data-tl-action="hide"]')
      await sleepStep(800)
      record('pet-hidden', { hideArm, hideConfirm, ...(await readState()) })
      // Manual-matrix row "while hidden, refresh DSH": the switch must survive a reload.
      await cdp.reload()
      const afterReloadReady = await cdp.waitFor('document.body !== null && document.body.hasAttribute(' + JSON.stringify(SKIN_ATTR) + ')', 20_000)
      await sleepStep(1_200)
      await dismissProductOverlays()
      record('pet-hidden-after-reload', { ready: afterReloadReady.ok, ...(await readState()) })
      // The "hidden" hint: the panel section is the visible recovery entry.
      const reopened = await openPanelAdvanced()
      await sleepStep(1400)
      const revealedHidden = await revealPetGroup()
      const hiddenState = await readState()
      record('pet-hidden-hint', { reopened, group: revealedHidden, ...hiddenState })
      await shoot('dark-pet-hidden-hint')
      // Recovery from the panel: the same switch brings it back, exactly once.
      const restorePress = await pointerClick('[data-tl-pet-toggle]')
      await sleepStep(1_200)
      record('pet-restored', { restorePress, ...(await readState()) })
      // Manual-matrix row "中文 / English": reload in English and read the same section
      // through the product's own i18n path, both states.
      await setStored({ 'tianlight.language': 'en' })
      await cdp.reload()
      await cdp.waitFor('document.body !== null && document.body.hasAttribute(' + JSON.stringify(SKIN_ATTR) + ')', 20_000)
      await sleepStep(1_400)
      await dismissProductOverlays()
      const enOpened = await openPanelAdvanced()
      await sleepStep(1400)
      await revealPetGroup()
      const enOn = await readState()
      await pointerClick('[data-tl-pet-toggle]')
      await sleepStep(900)
      const enOff = await readState()
      record('pet-lang-en', { opened: enOpened, on: enOn, off: enOff })
      // Leave the lab in the shipped default (follow DSH) and with the pet back on.
      await setStored({ 'tianlight.language': 'auto' })
      await pointerClick('[data-tl-pet-toggle]')
      await sleepStep(600)
      // Nothing from this plugin may have thrown during all of the above.
      const petErrors = pluginErrors(cdp)
      record('console', { pluginErrors: petErrors.length, first: petErrors.length === 0 ? null : petErrors[0] })
    } else {
      record('pet-menu', { catClick, menuOpen, reason: 'the interaction menu did not open from a real pointer click' })
    }
  } catch (error) {
    record('error', { message: error instanceof Error ? error.message : String(error) })
    console.log('  [NOTE] pet-switch capture stopped: ' + (error instanceof Error ? error.message : String(error)))
  }
  writeFileSync(
    join(dir, 'pet-switch.json'),
    JSON.stringify({ dshVersion, viewport: '1280x900', shots, records, revealed }, null, 2) + '\n',
    'utf8',
  )
  console.log('smoke: pet switch ' + shots.length + ' shot(s) -> ' + dir)
}

// ---- v2.3.2 runtime DOM facts (optional: --dom <file>) ----------------------
// The §2.3 compatibility table asks for facts a static scan cannot answer: does the
// Slot contract still render, are the bridge hooks stamped, is the model pill there,
// does a real message produce `data-tl-bubble`, is the pet/hub reachable, do the
// `--dsw-*` tokens still resolve. One eval collects all of it; the caller decides
// what counts as a regression.
const DOM_TOKENS = [
  '--dsw-alias-bg-base',
  '--dsw-alias-bg-layer-1',
  '--dsw-alias-bg-layer-2',
  '--dsw-alias-bg-overlay',
  '--dsw-specific-sidebar-fill',
  '--dsw-alias-border-l1',
  '--dsw-alias-border-l2',
  '--dsw-alias-brand-primary',
  '--dsw-alias-label-primary',
  '--dsw-alias-label-secondary',
]

/** Type `text` into the composer and press Enter. Returns what actually happened. */
async function sendOneMessage(cdp, text) {
  // Focus it like a user does first: a real pointer click on the editor. `editor.focus()`
  // alone left the composer unfocused in this lab, so typing produced nothing.
  const box = await cdp.eval(
    '(() => {' +
      'const host = document.querySelector("[data-tl-composer], [data-composer-card]");' +
      'if (host === null) return null;' +
      'const editor = host.querySelector("textarea, [contenteditable=\\"true\\"], [role=\\"textbox\\"]");' +
      'if (editor === null) return null;' +
      'const r = editor.getBoundingClientRect();' +
      'if (r.width < 8 || r.height < 8) return null;' +
      'return { x: Math.round(r.left + Math.min(80, r.width / 2)), y: Math.round(r.top + r.height / 2) };' +
      '})()',
    5_000,
  )
  if (box !== null) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    await sleep(250)
  }
  // execCommand("insertText") goes through the browser's editing pipeline, so a React
  // contenteditable really receives beforeinput/input; assigning .value or using
  // Input.insertText on a focused node does not (the composer stayed empty in the lab).
  // v2.4.0: the product's composer is a Lexical editor behind a contenteditable. Lexical
  // acts on the browser's `beforeinput`, which Chromium synthesizes for REAL key input —
  // `type: "char"` alone produced nothing here, so each character goes through a keyDown
  // carrying `text` plus a keyUp, and the focus state is recorded for diagnosis.
  const focus = await cdp.eval(
    '(() => {' +
      'const host = document.querySelector("[data-tl-composer], [data-composer-card]");' +
      'if (host === null) return null;' +
      'const editor = host.querySelector("textarea, [contenteditable=\\"true\\"], [role=\\"textbox\\"]");' +
      'const active = document.activeElement;' +
      'return { focused: active === editor, activeTag: active === null ? null : active.tagName, activeClass: active === null ? null : String(active.className ?? "").slice(0, 40) };' +
      '})()',
    5_000,
  )
  for (const char of text) {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text: char, unmodifiedText: char, key: char })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: char })
  }
  await sleep(250)
  const typed = await cdp.eval(
    '(() => {' +
      'const host = document.querySelector("[data-tl-composer], [data-composer-card]");' +
      'if (host === null) return { ok: false, reason: "no-composer" };' +
      'const editor = host.querySelector("textarea, [contenteditable=\\"true\\"], [role=\\"textbox\\"]");' +
      'if (editor === null) return { ok: false, reason: "no-editor" };' +
      'const read = () => String(editor.value ?? editor.textContent ?? "");' +
      'if (read().length === 0) {' +
      'editor.focus();' +
      'let inserted = false;' +
      'try { inserted = document.execCommand("insertText", false, ' +
      JSON.stringify(text) +
      '); } catch (error) { inserted = false; }' +
      'if (!inserted) {' +
      'if ("value" in editor) { const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(editor), "value"); if (setter && setter.set) setter.set.call(editor, ' +
      JSON.stringify(text) +
      '); else editor.value = ' +
      JSON.stringify(text) +
      '; }' +
      'else { editor.textContent = ' +
      JSON.stringify(text) +
      '; }' +
      'editor.dispatchEvent(new InputEvent("input", { bubbles: true, data: ' +
      JSON.stringify(text) +
      ', inputType: "insertText" }));' +
      '}' +
      '}' +
      'return { ok: read().length > 0, length: read().length, disabled: editor.disabled === true || editor.readOnly === true };' +
      '})()',
    10_000,
  )
  if (focus !== null) typed.focus = focus
  if (typed === null || typed.ok !== true) return { ok: false, reason: 'could not type', typed }
  await sleep(300)
  // v2.4.0: press Enter first — the composer is a Lexical editor whose send keymap owns
  // Enter (Shift+Enter is a newline). The button click is the fallback, because a
  // synthetic click on a disabled/aria-busy button silently does nothing.
  const pressEnter = async () => {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
  }
  await pressEnter()
  await sleep(900)
  const stillTyped = await cdp.eval(
    '(() => {' +
      'const host = document.querySelector("[data-tl-composer], [data-composer-card]");' +
      'if (host === null) return -1;' +
      'const editor = host.querySelector("textarea, [contenteditable=\\"true\\"], [role=\\"textbox\\"]");' +
      'return editor === null ? -1 : String(editor.value ?? editor.textContent ?? "").trim().length;' +
      '})()',
    5_000,
  )
  let clicked = false
  if (stillTyped > 0) {
    // Enter did not submit; try the send control.
    clicked = await cdp.eval(
      '(() => {' +
        'const candidates = [...document.querySelectorAll("button, [role=\\"button\\"]")];' +
        'const send = candidates.find((node) => {' +
        'const slot = node.getAttribute("data-slot") ?? "";' +
        'const label = String(node.getAttribute("aria-label") ?? "");' +
        'const text = String(node.textContent ?? "").trim();' +
        'return /(^|\\.)send$/.test(slot) || /^(send|发送)$/i.test(label) || /^(send|发送)$/i.test(text);' +
        '});' +
        'if (send === undefined) return false;' +
        'send.click();' +
        'return true;' +
        '})()',
      5_000,
    )
    if (clicked !== true) await pressEnter()
  }
  await sleep(3500)
  const remaining = await cdp.eval(
    '(() => {' +
      'const host = document.querySelector("[data-tl-composer], [data-composer-card]");' +
      'if (host === null) return -1;' +
      'const editor = host.querySelector("textarea, [contenteditable=\\"true\\"], [role=\\"textbox\\"]");' +
      'return editor === null ? -1 : String(editor.value ?? editor.textContent ?? "").trim().length;' +
      '})()',
    5_000,
  )
  return { ok: true, typed, viaButton: clicked === true, submitted: stillTyped === 0 || remaining === 0, remaining }
}

async function captureDomFacts(cdp, file) {
  // The model slot mounts once the model catalog resolves; a single instant sample
  // flapped between 0 and 1, which would make the compatibility table meaningless.
  await cdp.waitFor('document.querySelector(\'[data-slot="conversation.input.model"]\') !== null', 8_000)
  // One attempt to open the wallpaper panel through the documented handle, so the facts
  // say whether this lab can reach the surface controls at all.
  try {
    await cdp.eval('(() => { const handle = document.querySelector("[data-tl-wall-handle]"); if (handle !== null) handle.click(); return true; })()', 5_000)
    await sleep(900)
    const probeShot = option('--probe-shot', null)
    if (probeShot !== null) {
      const box = await cdp.eval(
        '(() => { const host = document.querySelector("[data-tl-wall]"); if (host === null) return null; const r = host.getBoundingClientRect(); const s = getComputedStyle(host); return { box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], opacity: s.opacity, visibility: s.visibility, display: s.display, z: s.zIndex }; })()',
        5_000,
      )
      console.log('  [NOTE] panel box ' + JSON.stringify(box))
      // The preview notice can be back on top; dismiss it, expand the readability section
      // and scroll it into view (the panel is a scroller and that group sits below the fold).
      await cdp.eval(
        '(() => {' +
          'const wanted = ["\u7ee7\u7eed", "Continue", "\u5173\u95ed", "Close"];' +
          'for (const node of [...document.querySelectorAll("button, [role=button]")]) {' +
          'if (wanted.includes(String(node.textContent ?? "").trim())) { node.click(); break; }' +
          '}' +
          'const group = document.querySelector(\'[data-tl-group="legibility"]\');' +
          'if (group !== null) {' +
          'group.open = true;' +
          // scrollIntoView does nothing here: the panel is its own scroller, so walk up to
          // the first ancestor that actually scrolls and set its scrollTop directly.
          'let node = group.parentElement;' +
          'while (node !== null && node !== document.body) {' +
          'if (node.scrollHeight > node.clientHeight + 8) {' +
          'const top = group.getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop;' +
          'node.scrollTop = Math.max(0, top - 24);' +
          'break;' +
          '}' +
          'node = node.parentElement;' +
          '}' +
          '}' +
          'return true;' +
          '})()',
        8_000,
      )
      await sleep(700)
      await cdp.screenshot(resolve(probeShot))
      console.log('  [SHOT] probe ' + probeShot)
      const probeShot2 = option('--probe-shot2', null)
      if (probeShot2 !== null) {
        await cdp.eval('(() => { try { globalThis.tianlightSurfaces.apply({ sidebar: { alpha: 0.5 }, workspace: { alpha: 0.34 } }); return true; } catch (error) { return String(error); } })()')
        await sleep(700)
        await cdp.screenshot(resolve(probeShot2))
        console.log('  [SHOT] probe ' + probeShot2)
        await cdp.eval('(() => { try { globalThis.tianlightSurfaces.apply({ sidebar: { alpha: null }, workspace: { alpha: null } }); return true; } catch (error) { return String(error); } })()')
        await sleep(300)
      }
    }
  } catch (error) {
    // a missing handle is already reported by the panel facts
    console.log('  [NOTE] panel probe failed: ' + (error instanceof Error ? error.message : String(error)))
  }
  const facts = await cdp.eval(
    '(() => {' +
      'const count = (selector) => document.querySelectorAll(selector).length;' +
      'const has = (selector) => document.querySelector(selector) !== null;' +
      'const tokens = {};' +
      'const style = getComputedStyle(document.body);' +
      JSON.stringify(DOM_TOKENS) +
      '.forEach((name) => { const value = style.getPropertyValue(name).trim(); if (value !== "") tokens[name] = value; });' +
      'let instance = null;' +
      'try { instance = globalThis.__dshTianlightInstance ?? null; } catch (error) { instance = null; }' +
      'let diag = null;' +
      'try { diag = instance === null ? null : instance.diag(); } catch (error) { diag = String(error); }' +
      'return {' +
      'slots: {' +
      'sidebar: count(\'[data-slot="sidebar"]\'),' +
      'model: count(\'[data-slot="conversation.input.model"]\'),' +
      'inputRight: count(\'[data-slot="conversation.input.right"]\'),' +
      'conversationView: count(\'[data-slot="conversation.view"]\'),' +
      'mainConversation: count(\'[data-slot="main.conversation"]\'),' +
      'settingsSection: count(\'[data-slot^="settings."]\'),' +
      'sidebarFooterAction: count(\'[data-slot="sidebar.footer.action"]\'),' +
      '},' +
      'stamped: {' +
      'sidebarCol: count("[data-tl-sidebar-col]"),' +
      'conversation: count("[data-tl-conversation]"),' +
      'composer: count("[data-tl-composer]"),' +
      'model: count("[data-tl-model]"),' +
      'bubble: count("[data-tl-bubble]"),' +
      'menu: count("[data-tl-menu]"),' +
      'newChat: count("[data-tl-new-chat]"),' +
      'settings: count("[data-tl-settings]"),' +
      '},' +
      'tokens,' +
      'tokenCount: Object.keys(tokens).length,' +
      'composer: (() => {' +
      'const host = document.querySelector("[data-tl-composer], [data-composer-card]");' +
      'if (host === null) return { found: false };' +
      'const editor = host.querySelector("textarea, [contenteditable=\\"true\\"], [role=\\"textbox\\"]");' +
      'return {' +
      'found: true,' +
      'editor: editor !== null,' +
      'disabled: editor !== null && (editor.disabled === true || editor.getAttribute("aria-disabled") === "true" || editor.readOnly === true),' +
      'text: editor === null ? "" : String(editor.value ?? editor.textContent ?? "").slice(0, 120),' +
      '};' +
      '})(),' +
      'messages: { rawBubbles: count(\'[data-message-bubble], [class*="_bubble"]\'), flow: count("[data-chat-flow]"), userTurns: count(\'[data-chat-flow-kind="user"]\') },' +
      // v2.4.0: the contrast probe measures what is actually on screen. The browser knows
      // where the transcript and the bubbles are, so it records their rects (normalized
      // to the viewport) instead of the probe guessing fixed percentages.
      'rects: (() => {' +
      'const toRect = (node) => {' +
      'if (node === null) return null;' +
      'const r = node.getBoundingClientRect();' +
      'if (r.width < 8 || r.height < 8) return null;' +
      'return { x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight };' +
      '};' +
      'const bubbles = [...document.querySelectorAll("[data-tl-bubble]")];' +
      'const byRole = (role) => {' +
      'const match = bubbles.find((node) => {' +
      'const text = String(node.textContent ?? "").trim();' +
      'if (text === "") return false;' +
      'const box = node.getBoundingClientRect();' +
      'if (box.width < 40 || box.height < 20) return false;' +
      'return role === "user" ? box.left + box.width / 2 > innerWidth / 2 : box.left + box.width / 2 <= innerWidth / 2;' +
      '});' +
      'return match === undefined ? null : toRect(match);' +
      '};' +
      'return {' +
      'sidebar: toRect(document.querySelector("[data-tl-sidebar-col]")),' +
      'conversation: toRect(document.querySelector("[data-tl-conversation]")),' +
      'transcript: toRect(document.querySelector(\'[data-slot="conversation.chat.flow"], [data-chat-flow]\')),' +
      'composer: toRect(document.querySelector("[data-tl-composer]")),' +
      'userBubble: byRole("user"),' +
      'assistantBubble: byRole("assistant"),' +
      '};' +
      '})(),' +
      'features: instance === null ? null : (instance.features ?? null),' +
      'labels: (() => { try { return instance === null ? null : instance.labels(); } catch (error) { return String(error); } })(),' +
      'pet: { api: instance !== null && instance.pet() !== null, hubApi: typeof globalThis.tianlightRoleHub === "object" },' +
      'themeService: (() => { try { return instance !== null && instance.appearance !== undefined; } catch (error) { return false; } })(),' +
      'appearance: diag !== null && typeof diag === "object" ? diag.appearance ?? null : null,' +
      'legibility: diag !== null && typeof diag === "object" ? diag.legibility ?? null : null,' +
      'theme: document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light",' +
      // v2.4.0: the composer's model area, so a lab can see which element opens the picker.
      'modelArea: (() => {' +
      'const slot = document.querySelector(\'[data-slot="conversation.input.model"]\');' +
      'if (slot === null) return null;' +
      'const text = String(slot.textContent ?? "").replace(/\\s+/g, " ").trim().slice(0, 80);' +
      'const first = slot.firstElementChild;' +
      'return { text, html: (slot.innerHTML ?? "").replace(/\\s+/g, " ").slice(0, 320), firstTag: first === null ? null : first.tagName, firstRole: first === null ? null : first.getAttribute("role") };' +
      '})(),' +
      // v2.4.0: the composer's editable nodes, so a lab can see WHICH node takes text.
      'composerEditors: (() => {' +
      'const host = document.querySelector("[data-tl-composer], [data-composer-card]");' +
      'if (host === null) return null;' +
      'return [...host.querySelectorAll(\'textarea, [contenteditable], [role="textbox"]\')].slice(0, 6).map((node) => {' +
      'const r = node.getBoundingClientRect();' +
      'return { tag: node.tagName, ce: node.getAttribute("contenteditable"), role: node.getAttribute("role"), cls: String(node.className ?? "").slice(0, 40), box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], placeholder: node.getAttribute("data-placeholder") ?? node.getAttribute("aria-placeholder") ?? null };' +
      '});' +
      '})(),' +
      // can be opened in this lab at all (a headless build may refuse) and why.
      'panel: (() => {' +
      'const host = document.querySelector("[data-tl-wall]");' +
      'const handle = document.querySelector("[data-tl-wall-handle]");' +
      'const group = document.querySelector(\'[data-tl-group="legibility"]\');' +
      'const rect = host === null ? null : host.getBoundingClientRect();' +
      'return {' +
      'host: host !== null,' +
      'open: host !== null && host.hasAttribute("data-tl-open"),' +
      'handle: handle !== null,' +
      'group: group !== null,' +
      'controls: document.querySelectorAll("[data-tl-surf-guard-modes] [data-tl-surf-guard]").length,' +
      'size: rect === null ? null : [Math.round(rect.width), Math.round(rect.height)],' +
      '};' +
      '})(),' +
      'viewport: [innerWidth, innerHeight],' +
      '};' +
      '})()',
    20_000,
  )
  const payload = { dshVersion, chrome, stamp, facts }
  // Leave the page as found: the panel opened for this probe is closed again so a
  // following screenshot is the interface, not the panel.
  try {
    await cdp.eval('(() => { const host = document.querySelector("[data-tl-wall]"); if (host !== null && host.hasAttribute("data-tl-open")) { const handle = document.querySelector("[data-tl-wall-handle]"); if (handle !== null) handle.click(); } return true; })()', 5_000)
    await sleep(400)
  } catch {
    // closing is best-effort; the matrix reloads anyway
  }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  console.log(
    '  [DOM] slots=' +
      JSON.stringify(facts.slots) +
      ' stamped=' +
      JSON.stringify(facts.stamped) +
      ' tokens=' +
      facts.tokenCount +
      '/' +
      DOM_TOKENS.length,
  )
  writeFileSync(file.replace(/\.json$/, '') + '.log.txt', JSON.stringify(payload, null, 2) + '\n', 'utf8')
  return facts
}

// ---- v2.4.0: a local model stub makes six REAL turns (optional: --stub-model --turns) --
const TURN_TEXTS = [
  '你好，帮我把侧栏和对话区的底色分开调一下。',
  '默认效果会把我现在的样子改掉吗？',
  'Can I set an exact percentage instead?',
  '「加强」和「关闭」有什么区别？',
  '检查当前画面能给我什么？',
  'Good. Keep the wallpaper untouched.',
]

/** Point the app's `llm-deepseek` provider at the stub and give it a key. */
function configureStubModel(port) {
  // The credential store falls back to `$DSH_HOME/.env` below the managed store.
  const envPath = join(home, '.env')
  if (existsSync(envPath) === false) writeFileSync(envPath, 'DEEPSEEK_API_KEY=stub-local-key\n', 'utf8')
  // Every profile gets the entry override: the provider package is already in the base
  // bundle, so this is config only — no package install, no registry, no account.
  const profilesDir = join(home, 'profiles')
  for (const name of readdirSync(profilesDir)) {
    const patchPath = join(profilesDir, name, 'cordis.patch.yml')
    if (existsSync(patchPath) === false) continue
    const block =
      "# lab (tools/smoke-dsh.mjs --stub-model): point the DeepSeek provider at a local stub\n" +
      "- id: llm-deepseek\n  name: '@deepseek-ai/dsh-llm-deepseek-api-key'\n  config:\n    baseURL: 'http://127.0.0.1:" +
      port +
      "'\n"
    const text = readFileSync(patchPath, 'utf8')
    // The shipped user layer is a comment block followed by an empty list (`[]`). A YAML
    // file holds ONE root value, so the entries replace that `[]` instead of being
    // appended after it (appending produced "end of the stream or a document separator").
    const next = /^\[\]\s*$/m.test(text) ? text.replace(/^\[\]\s*$/m, block.trimEnd()) : text.replace(/\s*$/, '\n') + block
    writeFileSync(patchPath, next, 'utf8')
  }
}

/** Wait for the model picker, and select the stub's model when none is active. */
async function selectStubModel(cdp) {
  // The model slot mounts only after the provider catalog resolves; sending before that
  // would type into a composer that cannot submit.
  await cdp.waitFor(
    'document.querySelector(\'[data-tl-model]\') !== null || document.querySelector(\'[data-slot="conversation.input.model"]\') !== null',
    15_000,
  )
  const current = await cdp.eval(
    '(() => {' +
      'const trigger = document.querySelector("[data-tl-model]");' +
      'if (trigger === null) return null;' +
      'return { label: String(trigger.getAttribute("title") ?? trigger.getAttribute("aria-label") ?? trigger.textContent ?? "").trim().slice(0, 80), busy: trigger.getAttribute("aria-busy") };' +
      '})()',
    8_000,
  )
  // A configured provider usually auto-selects its first model, which is exactly the stub.
  if (current !== null && /deepseek/i.test(current.label) && /选择模型|Select a model/i.test(current.label) === false) {
    return { ok: true, picked: current.label, already: true }
  }
  const opened = await cdp.eval(
    '(() => {' +
      'const trigger = document.querySelector("[data-tl-model]") ?? [...document.querySelectorAll("button, [role=button]")].find((node) => /请选择模型|Select a model|Choose a model/i.test(String(node.textContent ?? "")));' +
      'if (trigger === undefined || trigger === null) return false;' +
      'trigger.click();' +
      'return true;' +
      '})()',
    8_000,
  )
  if (opened !== true) return { ok: false, reason: 'model trigger not found', current }
  await sleep(1000)
  const picked = await cdp.eval(
    '(() => {' +
      'const items = [...document.querySelectorAll(\'[role="menuitem"], [role="option"], [role="menu"] button, [role="listbox"] button, [data-tl-menu] button\')]' +
        '.filter((node) => /deepseek/i.test(String(node.textContent ?? "")) && node.disabled !== true);' +
      'if (items.length === 0) return "no-model";' +
      'items[0].click();' +
      'return String(items[0].textContent ?? "").trim().slice(0, 60);' +
      '})()',
    8_000,
  )
  await sleep(1200)
  return { ok: picked !== 'no-model' && picked !== null, picked, current }
}

/** Send `count` scripted messages and wait for each reply to settle.
 *
 * v2.6.0 alpha.3: on a fresh 0.2.3-alpha.3 profile the FIRST turn can be intercepted by a
 * product dialog that mounts between the pre-send dismiss pass and the keystrokes. The
 * dialog owns focus, so the text never reaches the composer (`sent:false`, 5 bubbles
 * instead of 6). The earlier code trusted one attempt; this one retries the SAME turn
 * exactly once after dismissing the dialog again. It only retries when the message was
 * not submitted (or could not be typed), so a real send is never duplicated.
 */
async function sendTurns(cdp, count) {
  const results = []
  for (let index = 0; index < count; index += 1) {
    // The product's preview notice can own focus; a keystroke would go to the dialog.
    await dismissProductModals(cdp)
    await sleep(400)
    const text = TURN_TEXTS[index % TURN_TEXTS.length]
    const before = await cdp.eval('document.querySelectorAll("[data-tl-bubble]").length', 5_000)
    const bubbleSelector = 'document.querySelectorAll("[data-tl-bubble]").length'
    let sent = await sendOneMessage(cdp, text)
    let grew = await cdp.waitFor(bubbleSelector + ' > ' + String(Number(before) || 0), 20_000)
    let retried = false
    let reloaded = false
    // A failed first send is a lab artifact, not a product/skin result: dismiss any
    // late-mounting dialog, blur it, then try the same turn once more.
    if (grew.ok !== true && (sent.ok !== true || sent.submitted !== true)) {
      retried = true
      console.log('  [RETRY] turn ' + (index + 1) + ' did not submit (' + JSON.stringify({ ok: sent.ok, submitted: sent.submitted, remaining: sent.remaining }) + '); dismissing dialogs and resending')
      await dismissProductModals(cdp)
      // A late dialog can also be closed by Escape; sending it is harmless when no dialog
      // is open (the composer keeps its text, and sendOneMessage only re-types when empty).
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 })
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 })
      await cdp.eval('(() => { const active = document.activeElement; if (active !== null && typeof active.blur === "function") active.blur(); return true; })()', 5_000)
      await sleep(700)
      sent = await sendOneMessage(cdp, text)
      grew = await cdp.waitFor(bubbleSelector + ' > ' + String(Number(before) || 0), 20_000)
      // The bubble stamp can lag the submitted state; give a submitted turn more time
      // instead of sending it twice.
      if (grew.ok !== true && sent.ok === true && sent.submitted === true) {
        grew = await cdp.waitFor(bubbleSelector + ' > ' + String(Number(before) || 0), 10_000)
      }
      // Last resort for alpha.3's first-run dialog: a reload closes every product overlay
      // and draft. The seeded conversation is persisted, so the same turn can be sent once
      // more without duplicating a delivered message (the failure means it never submitted).
      if (grew.ok !== true && (sent.ok !== true || sent.submitted !== true)) {
        reloaded = true
        console.log('  [RELOAD-RETRY] turn ' + (index + 1) + ' still blocked; reloading once and resending')
        try {
          await cdp.reload()
          await cdp.waitFor('document.body !== null && document.body.hasAttribute(' + JSON.stringify(SKIN_ATTR) + ')', 20_000)
          await cdp.waitFor('document.querySelector("[data-tl-composer]") !== null', 15_000)
          await sleep(1_500)
          await dismissProductModals(cdp)
          await sleep(500)
          const afterReload = await cdp.eval('document.querySelectorAll("[data-tl-bubble]").length', 5_000)
          sent = await sendOneMessage(cdp, text)
          grew = await cdp.waitFor(bubbleSelector + ' > ' + String(Number(afterReload) || 0), 20_000)
          if (grew.ok !== true && sent.ok === true && sent.submitted === true) {
            grew = await cdp.waitFor(bubbleSelector + ' > ' + String(Number(afterReload) || 0), 10_000)
          }
        } catch (error) {
          console.log('  [NOTE] reload retry failed: ' + (error instanceof Error ? error.message : String(error)))
        }
      }
    }
    // Let the reply finish streaming before the next turn.
    await sleep(1200)
    results.push({
      turn: index + 1,
      text: text.slice(0, 18),
      sent: sent.ok === true,
      submitted: sent.submitted === true,
      remaining: sent.remaining ?? null,
      viaButton: sent.viaButton ?? null,
      bubbles: grew.ok === true,
      retried,
      reloaded,
      focus: sent.typed?.focus ?? null,
    })
  }
  return results
}

// ---- v2.4.0: import a DeepSeek chat export (optional: --import-export <zip>) --
// The product ships `@deepseek-ai/dsh-deepseek-chat-import`: a sidebar action opens a
// dialog, the hidden file input takes the ZIP, the host imports every conversation as a
// stored Session in the chosen Workspace. Driving that path is what makes a real 6-turn
// transcript exist in an isolated lab without any model call.
async function importChatExport(cdp, zipPath) {
  const describe = () =>
    cdp.eval(
      '(() => {' +
        'const dialog = [...document.querySelectorAll(\'[role="dialog"]\')].find((node) => getComputedStyle(node).display !== "none");' +
        'if (dialog === undefined) return { dialog: false };' +
        'const buttons = [...dialog.querySelectorAll("button")].map((b) => String(b.textContent ?? "").trim()).filter((t) => t !== "");' +
        'const inputs = [...dialog.querySelectorAll("input")].map((i) => ({ type: i.type, accept: i.getAttribute("accept") ?? "", files: i.files === null ? 0 : i.files.length }));' +
        'const selects = dialog.querySelectorAll("select").length;' +
        'return { dialog: true, buttons, inputs, selects, text: String(dialog.textContent ?? "").replace(/\\s+/g, " ").slice(0, 220) };' +
        '})()',
      8_000,
    )
  const clickByText = (labels) =>
    cdp.eval(
      '(() => {' +
        'const wanted = ' + JSON.stringify(labels) + ';' +
        'const nodes = [...document.querySelectorAll(\'[role="dialog"] button, [role="dialog"] [role=button], button, [role=button], a\')];' +
        'const target = nodes.find((node) => wanted.includes(String(node.textContent ?? "").trim()));' +
        'if (target === undefined) return false;' +
        'target.click();' +
        'return true;' +
        '})()',
      5_000,
    )

  // 1. the sidebar action
  const opened = await cdp.eval(
    '(() => {' +
      'const wanted = [/导入 DeepSeek 会话/, /Import DeepSeek chat/i];' +
      'const nodes = [...document.querySelectorAll("button, [role=button], a, [role=menuitem]")];' +
      'const match = (node) => wanted.some((re) => re.test(String(node.getAttribute("aria-label") ?? "").trim()) || re.test(String(node.textContent ?? "").trim()));' +
      'const target = nodes.find(match);' +
      'if (target === undefined) return "no-entry";' +
      'target.click();' +
      'return "ok";' +
      '})()',
    8_000,
  )
  if (opened !== 'ok') return { ok: false, reason: 'import entry not found (' + String(opened) + ')' }
  await sleep(900)
  const before = await describe()
  if (before === null || before.dialog !== true) return { ok: false, reason: 'dialog did not open', before }

  // 2. the hidden file input takes the archive
  try {
    await cdp.send('DOM.enable')
    const doc = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    const found = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' })
    if (found === null || found.nodeId === 0) return { ok: false, reason: 'no file input in the dialog', before }
    await cdp.send('DOM.setFileInputFiles', { files: [zipPath], nodeId: found.nodeId })
  } catch (error) {
    return { ok: false, reason: 'setFileInputFiles failed: ' + (error instanceof Error ? error.message : String(error)), before }
  }
  await sleep(1200)
  const staged = await describe()

  // 3. workspace picker: pick the first workspace when the dialog asks for one
  if (staged !== null && staged.selects > 0) {
    await cdp.eval('(() => { const s = document.querySelector(\'[role="dialog"] select\'); if (s !== null && s.value === "") { s.selectedIndex = 0; s.dispatchEvent(new Event("change", { bubbles: true })); } return true; })()', 5_000)
    await sleep(300)
  }

  // 4. import
  const started = await clickByText(['导入', 'Import', '开始导入', 'Import now'])
  if (started !== true) return { ok: false, reason: 'import button not found', staged }
  await sleep(600)
  // 5. wait for a terminal state: the dialog closes, or it reports a result
  const stateExpression =
    '(() => {' +
    'const dialog = [...document.querySelectorAll(\'[role="dialog"]\')].find((node) => getComputedStyle(node).display !== "none");' +
    'if (dialog === undefined) return "closed";' +
    'const text = String(dialog.textContent ?? "");' +
    'if (/失败|错误|Failed|Error/i.test(text)) return "error:" + text.replace(/\\s+/g, " ").slice(0, 200);' +
    'return false;' +
    '})()'
  let state = false
  const deadline = Date.now() + 45_000
  while (Date.now() < deadline) {
    state = await cdp.eval(stateExpression, 10_000).catch(() => false)
    if (state !== false && state !== null && state !== undefined) break
    await sleep(600)
  }
  const after = await describe()
  return { ok: typeof state === 'string' && state.startsWith('closed'), state, before, staged, after }
}

// ---- run --------------------------------------------------------------------
let dsh = null
let bootstrap = null
let stub = null
let stubPort = null
let browser = null
let cdp = null
let runPort = null
let exitCode = 0

try {
  console.log('smoke: DSH ' + dshVersion + ' from ' + dirname(dshBin))
  console.log('smoke: browser ' + chrome)
  console.log('smoke: work dir ' + work)

  // 1. bootstrap the throwaway home (creates profiles/<name> with the base bundles).
  //    A second, freshly allocated port is used for the measured run, so a port the
  //    bootstrap process has not released yet can never turn into a false failure.
  //    The model stub starts first so the very first boot already has a provider.
  if (stubModel) {
    stubPort = await freePort()
    stub = spawnLogged(
      process.execPath,
      [join(HERE, 'fixtures', 'stub-llm.mjs'), '--port', String(stubPort), '--log', join(logs, 'stub-requests.jsonl')],
      { cwd: ROOT, logPath: join(logs, 'stub.log') },
    )
    await sleep(800)
    console.log('smoke: local model stub on 127.0.0.1:' + stubPort)
  }
  bootstrap = await startDsh(bootstrapPort, 'bootstrap')
  await stopDsh(bootstrap, bootstrapPort, 'bootstrap')
  if (!existsSync(join(home, 'profiles'))) throw new Error('dsh web did not create ' + join(home, 'profiles'))

  // 2. pack the skin and install it into that home (or install a given packed build)
  const packLog = join(logs, 'pack.log')
  let packed
  if (skinArg !== null) {
    packed = resolve(skinArg)
    if (!existsSync(packed)) throw new Error('--skin directory is missing: ' + packed)
    console.log('smoke: installing the provided skin build ' + packed)
  } else {
    const pack = spawnSync(process.execPath, [join(HERE, 'pack.mjs'), '--out', distRoot], { cwd: ROOT, stdio: 'ignore', windowsHide: true })
    if (pack.status !== 0) {
      writeFileSync(packLog, 'pack exited with ' + String(pack.status) + '\n')
      throw new Error('node tools/pack.mjs failed (status ' + String(pack.status) + ')')
    }
    packed = join(distRoot, SKIN_PACKAGE + '-' + JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version)
  }
  if (!existsSync(packed)) throw new Error('pack output missing: ' + packed)
  const installLog = join(logs, 'install.log')
  // --force: the guard only protects a live user profile; this home is throwaway.
  const install = spawnSync(process.execPath, [join(packed, 'bin', 'cli.mjs'), 'install', '--dsh-home', home, '--lang', 'en', '--force'], {
    cwd: work,
    stdio: 'ignore',
    windowsHide: true,
  })
  if (install.status !== 0) throw new Error('installer failed (status ' + String(install.status) + '); see ' + installLog)

  // 2b. v2.4.0 §5.1: seed the 6-turn session into this throwaway home. The session file
  // is the product's own format, so the transcript renders exactly like a real one.
  if (seedTurns !== null) {
    const seed = spawnSync(process.execPath, [join(HERE, 'fixtures', 'seed-session.mjs'), '--home', home, '--turns', String(Number(seedTurns) || 6)], {
      cwd: ROOT,
      encoding: 'utf8',
      windowsHide: true,
    })
    if (seed.status !== 0) throw new Error('seed-session failed (status ' + String(seed.status) + '): ' + String(seed.stderr ?? '').slice(0, 400))
    console.log('  [SEED] ' + String(seed.stdout ?? '').trim())
  }

  // 2c. v2.4.0 §5.1 route B: configure the local model stub for this throwaway home.
  if (stubModel) {
    configureStubModel(stubPort)
    console.log('  [STUB] llm-deepseek baseURL -> http://127.0.0.1:' + stubPort)
  }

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

  // 4. skin applied at all
  const applied = await cdp.waitFor(`document.body !== null && document.body.hasAttribute(${JSON.stringify(SKIN_ATTR)})`, APPLY_BUDGET_MS)
  if (!assert('skin attribute on <body>', applied.ok, applied.ok ? applied.elapsedMs + ' ms' : 'last=' + JSON.stringify(applied.last))) throw new Error('the skin did not apply')
  const rootVisible = await cdp.eval('(() => { const el = document.querySelector("#root"); if (el === null) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()')
  if (!assert('#root rendered', rootVisible === true)) throw new Error('#root is not rendered')

  // v2.8.0: DSH 0.3.0 added webserver authorization that rejects opaque-origin frames
  // (Sec-Fetch-Site: cross-site / Origin: null) before plugin handlers run. A sandboxed
  // wallpaper frame must still fetch its engine script + project assets (read-only).
  // This probe reproduces exactly that request channel; write routes stay authenticated.
  const sandboxProbe = await cdp.eval(
    `(async () => {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:8px;height:8px;opacity:0;pointer-events:none';
      // Pick a real WE web project from the authenticated catalogue when this machine
      // has one, so the probe also proves a real entry AND one of its relative assets
      // load through the opaque-origin channel (not only the engine script).
      let webTestUrl = null;
      try {
        const response = await fetch('/api/we-wallpaper/list', { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json();
          const items = Array.isArray(data) ? data : (data.items ?? data.wallpapers ?? []);
          // The WE list rows carry id + type; the web entry URL is built the same way
          // the library does (we:<id> stripped, id escaped).
          const web = items.find((item) => item && item.type === 'web' && typeof item.id === 'string' && item.id !== '');
          if (web) webTestUrl = '/api/we-wallpaper/web/' + encodeURIComponent(String(web.id).replace(/^we:/, '')) + '/index.html';
        }
      } catch (e) {}
      const html = '<!doctype html><html><body><scr' + 'ipt>(async () => {' +
        'const out = {};' +
        'const webUrl = ' + JSON.stringify(webTestUrl) + ';' +
        'out.webSkipped = webUrl === null;' +
        'try { out.engine = (await fetch("/skin-tianlight/_engine/webwallgl.js", { cache: "no-store" })).status } catch (e) { out.engine = "err:" + e.message }' +
        'try { out.scene = (await fetch("/skin-tianlight/_scene-project/0/__sandbox_probe__", { cache: "no-store" })).status } catch (e) { out.scene = "err:" + e.message }' +
        'try { out.we = (await fetch("/api/we-wallpaper/web/__sandbox_probe__/index.html", { cache: "no-store" })).status } catch (e) { out.we = "err:" + e.message }' +
        'if (webUrl !== null) {' +
          'try {' +
            'const response = await fetch(webUrl, { cache: "no-store" });' +
            'out.webStatus = response.status;' +
            'const text = await response.text();' +
            'out.webBytes = text.length;' +
            'const dot = text.indexOf(".js");' +
            'if (dot > 0) {' +
              'const start = Math.max(text.lastIndexOf(String.fromCharCode(34), dot), text.lastIndexOf(String.fromCharCode(39), dot));' +
              'let raw = text.slice(start + 1, dot + 3);' +
              'if (raw.startsWith("./")) raw = raw.slice(2);' +
              'if (raw.length > 3 && raw.indexOf("<") < 0 && raw.indexOf(">") < 0) {' +
                'const base = webUrl.slice(0, webUrl.lastIndexOf("/") + 1);' +
                'const asset = raw.startsWith("/") ? raw : base + raw;' +
                'const r2 = await fetch(asset, { cache: "no-store" });' +
                'out.webAssetStatus = r2.status;' +
                'out.webAssetBytes = (await r2.text()).length;' +
              '}' +
            '}' +
          '} catch (e) { out.webError = "err:" + e.message }' +
        '}' +
        'out.script = await new Promise((resolve) => { const s = document.createElement("script"); s.src = "/skin-tianlight/_engine/webwallgl.js"; s.onload = () => resolve(true); s.onerror = () => resolve(false); document.head.appendChild(s); setTimeout(() => resolve(false), 5000); });' +
        'parent.postMessage({ __tlSandboxProbe: true, out }, "*");' +
        '})();</scr' + 'ipt></body></html>';
      iframe.srcdoc = html;
      return await new Promise((resolve) => {
        const done = (value) => { window.removeEventListener('message', onMessage); clearTimeout(timer); try { iframe.remove(); } catch (e) {} resolve(value); };
        const onMessage = (event) => { if (event.source === iframe.contentWindow && event.data && event.data.__tlSandboxProbe === true) done(event.data.out); };
        const timer = setTimeout(() => done({ timeout: true }), 15000);
        window.addEventListener('message', onMessage);
        document.body.appendChild(iframe);
      });
    })()`,
    25_000,
  )
  const sandboxBaseOk =
    sandboxProbe !== null &&
    typeof sandboxProbe === 'object' &&
    sandboxProbe.engine === 200 &&
    sandboxProbe.script === true &&
    typeof sandboxProbe.scene === 'number' &&
    sandboxProbe.scene !== 401 &&
    sandboxProbe.scene !== 403 &&
    typeof sandboxProbe.we === 'number' &&
    sandboxProbe.we !== 401 &&
    sandboxProbe.we !== 403
  const sandboxWebOk =
    sandboxBaseOk &&
    (sandboxProbe.webSkipped === true ||
      (sandboxProbe.webStatus === 200 &&
        sandboxProbe.webBytes > 0 &&
        sandboxProbe.webAssetStatus === 200 &&
        sandboxProbe.webAssetBytes > 0 &&
        sandboxProbe.webError === undefined))
  assert(
    'sandboxed wallpaper frame reads engine + project assets (DSH 0.3.0 auth bridge)',
    sandboxWebOk,
    JSON.stringify(sandboxProbe),
  )

  // 5. splash off -> composer within budget
  await cdp.seed('off')
  const reloadStarted = Date.now()
  await cdp.reload()
  const composer = await cdp.waitFor(
    `(() => { const el = document.querySelector(${JSON.stringify(COMPOSER_SELECTOR)}); if (el === null) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`,
    COMPOSER_BUDGET_MS + 2_000,
  )
  const composerElapsed = Date.now() - reloadStarted
  if (!assert(`composer visible with splash off (<= ${COMPOSER_BUDGET_MS / 1000} s)`, composer.ok && composerElapsed <= COMPOSER_BUDGET_MS, composerElapsed + ' ms')) {
    throw new Error('composer did not appear with splash off')
  }

  // 5b. v2.2.4: a fresh profile (no `tianlight.glassDepth` key) must render the SHIPPED
  // default, `off`. The defect this pins: the fragment fallback said `soft` while the
  // default appearance JSON said `off`, so a first install and a cleared key disagreed.
  // `off` must also mean no live sampling (effective off), which is the energy promise.
  const glassDefault = await cdp.waitFor('document.body.getAttribute("data-tl-glass-depth") === "off"', 5_000)
  const glassState = await cdp.eval(
    '(() => ({ depth: document.body.getAttribute("data-tl-glass-depth"), effective: document.body.getAttribute("data-tl-glass-effective"), live: document.body.getAttribute("data-tl-glass-live") }))()',
  )
  if (!assert('glass defaults to off on a fresh profile', glassDefault.ok && glassState?.effective === 'off', JSON.stringify(glassState))) {
    throw new Error('glass did not default to the shipped off level')
  }

  // 5c. v2.3.0 appearance: the modes drive DSH's own preference, and follow stops writing.
  // Skipped for a baseline build (--skin / --scheme-attr) that has no appearance feature.
  if (schemeAttrMode !== true) {
  if (appearanceTransition !== null) {
    // The lab option only changes the transition used by THIS assertion. It goes through
    // the same public controller a user click would use, so the stored model, the host
    // mirror and the live state all agree; no reload (a fresh profile re-applies the
    // author default appearance on load, which would overwrite a seeded storage value).
    const forced = await cdp.eval(
      '(() => { try { globalThis.tianlightAppearance.apply({ transition: ' + JSON.stringify(appearanceTransition) + ' }); return globalThis.tianlightAppearance.state().transition; } catch (error) { return "ERROR: " + String(error); } })()',
    )
    if (!assert('appearance transition forced to ' + appearanceTransition, forced === appearanceTransition, String(forced))) {
      throw new Error('could not force the appearance transition for this run')
    }
    console.log('  [NOTE] appearance transition forced to ' + appearanceTransition + ' for this run (lab option)')
  }
  const appearanceApi = await cdp.eval(
    '(() => { const api = globalThis.tianlightAppearance; return api === undefined || api === null ? null : { service: api.service() === true, state: api.state() }; })()',
  )
  if (!assert('appearance controller exposed', appearanceApi !== null, JSON.stringify(appearanceApi))) {
    throw new Error('the appearance controller is not exposed')
  }
  if (appearanceApi.service === true) {
    await cdp.eval('globalThis.tianlightAppearance.apply({ mode: "light" })')
    const lightFlip = await cdp.waitFor('document.body.hasAttribute("data-ds-dark-theme") === false', 1500)
    assert('appearance light mode clears body[data-ds-dark-theme]', lightFlip.ok)
    await cdp.eval('globalThis.tianlightAppearance.apply({ mode: "dark" })')
    const darkFlip = await cdp.waitFor('document.body.hasAttribute("data-ds-dark-theme") === true', 1500)
    assert('appearance dark mode sets body[data-ds-dark-theme]', darkFlip.ok)
    // ---- v2.7.2 per-mode wallpaper guard ------------------------------------------
    // The reported bug: switching light<->dark repainted the stale 「深色/浅色壁纸」 slot
    // over the user's current wallpaper. Two evidences are required and both run here:
    //   A. with the opt-in OFF, a theme switch never touches tianlight.wallpaper;
    //   B. after the user explicitly enables it, the same switch applies the slot.
    // Then the OLD-PROFILE upgrade path is exercised for real: a pre-2.7.1 model (no
    // `enabled` field) is written to the host mirror, the local copy is dropped, the page
    // reloads, and the adopted model must read enabled=false with the slot preserved.
    const wallCatalog = await cdp.eval(
      `(async () => {
        try {
          const response = await fetch("/skin-tianlight/_wallpapers", { cache: "no-store" });
          const payload = await response.json();
          const items = Array.isArray(payload.items) ? payload.items : [];
          const usable = items.filter((item) => item !== null && item !== undefined && (item.kind === "video" || item.kind === "image") && typeof item.id === "string" && typeof item.url === "string");
          if (usable.length < 2) return { ok: false, reason: "catalog too small: " + usable.length };
          const slotEntry = usable[usable.length - 1];
          const otherEntry = usable.find((item) => item.url !== slotEntry.url) ?? usable[0];
          return { ok: true, slot: slotEntry.id, slotUrl: slotEntry.url, slotKind: slotEntry.kind, other: JSON.stringify({ kind: otherEntry.kind, url: otherEntry.url }), otherId: otherEntry.id, otherUrl: otherEntry.url, otherKind: otherEntry.kind };
        } catch (error) {
          return { ok: false, reason: String(error) };
        }
      })()`,
      20_000,
    )
    if (!assert('v2.7.2 wallpaper guard: catalog usable', wallCatalog?.ok === true, JSON.stringify(wallCatalog))) {
      throw new Error('wallpaper guard could not resolve two catalog wallpapers')
    }
    const wallGuardOff = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        api.apply({ mode: "dark", wallpapers: { light: null, dark: ${JSON.stringify(wallCatalog.slot)} } });
        await sleep(200);
        if (document.body.hasAttribute("data-ds-dark-theme") === false) { api.apply({ mode: "dark" }); await sleep(400); }
        localStorage.setItem("tianlight.wallpaper", ${JSON.stringify(wallCatalog.other)});
        await sleep(50);
        api.apply({ mode: "light" });
        await sleep(500);
        api.apply({ mode: "dark" });
        await sleep(800);
        const model = api.state();
        return { enabled: model.wallpapers.enabled, slot: model.wallpapers.dark, wallpaper: localStorage.getItem("tianlight.wallpaper") };
      })()`,
      25_000,
    )
    assert(
      'v2.7.2 wallpaper guard: opt-in reads OFF for an old model',
      wallGuardOff?.enabled === false && wallGuardOff?.slot === wallCatalog.slot,
      JSON.stringify(wallGuardOff),
    )
    assert(
      'v2.7.2 wallpaper guard: OFF light<->dark keeps the current wallpaper',
      wallGuardOff?.wallpaper === wallCatalog.other,
      JSON.stringify(wallGuardOff),
    )
    // Seed a pre-2.7.1 host mirror (NO `enabled` field) and drop the local copy, so the
    // reload has to adopt and normalize real old data.
    const wallSeed = await cdp.eval(
      `(async () => {
        const oldModel = { v: 1, mode: "dark", sky: { source: "auto", lightAt: "06:30", darkAt: "18:30" }, transition: "off", wallpapers: { light: null, dark: ${JSON.stringify(wallCatalog.slot)} } };
        try {
          const response = await fetch("/skin-tianlight/_settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ settings: { "tianlight.appearance": JSON.stringify(oldModel) } }) });
          localStorage.removeItem("tianlight.appearance");
          localStorage.setItem("tianlight.wallpaper", ${JSON.stringify(wallCatalog.other)});
          return { ok: response.ok, status: response.status };
        } catch (error) {
          return { ok: false, reason: String(error) };
        }
      })()`,
      20_000,
    )
    if (!assert('v2.7.2 wallpaper guard: old-profile model seeded on the host', wallSeed?.ok === true, JSON.stringify(wallSeed))) {
      throw new Error('could not seed the old-profile appearance model')
    }
    await cdp.eval('location.reload(); true')
    const wallReloaded = await cdp.waitFor(
      '(() => { const api = globalThis.tianlightAppearance; if (api === undefined || api === null || typeof api.state !== "function") return false; const model = api.state(); return model !== null && model.wallpapers !== null && model.wallpapers.dark !== null; })()',
      30_000,
    )
    assert('v2.7.2 wallpaper guard: old-profile slot survives the upgrade', wallReloaded.ok)
    const wallUpgradeDiag = await cdp.eval(
      '(() => { const api = globalThis.tianlightAppearance; let ls = null; try { ls = localStorage.getItem("tianlight.appearance"); } catch (error) { ls = "unreadable"; } if (api === undefined || api === null || typeof api.state !== "function") return { apiMissing: true, skin: document.body.hasAttribute("data-dsh-tianlight"), ls }; return { apiMissing: false, state: api.state(), ls }; })()',
    )
    const wallGuardUpgraded = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        if (api === undefined || api === null || typeof api.state !== "function") return { apiMissing: true, diag: ${JSON.stringify(wallUpgradeDiag)} };
        const model = api.state();
        localStorage.setItem("tianlight.wallpaper", ${JSON.stringify(wallCatalog.other)});
        api.apply({ mode: "light" });
        await sleep(500);
        api.apply({ mode: "dark" });
        await sleep(800);
        return { apiMissing: false, enabled: model.wallpapers.enabled, slot: model.wallpapers.dark, wallpaper: localStorage.getItem("tianlight.wallpaper") };
      })()`,
      25_000,
    )
    assert(
      'v2.7.2 wallpaper guard: upgraded old data is OFF and keeps the slot',
      wallGuardUpgraded?.apiMissing !== true && wallGuardUpgraded?.enabled === false && wallGuardUpgraded?.slot === wallCatalog.slot,
      JSON.stringify(wallGuardUpgraded),
    )
    assert(
      'v2.7.2 wallpaper guard: OFF theme switch after upgrade keeps the wallpaper',
      wallGuardUpgraded?.wallpaper === wallCatalog.other,
      JSON.stringify(wallGuardUpgraded),
    )
    // B: explicit opt-in -> the SAME switch applies the slot.
    const wallGuardOn = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        api.apply({ wallpapers: { enabled: true } });
        await sleep(700);
        localStorage.setItem("tianlight.wallpaper", ${JSON.stringify(wallCatalog.other)});
        await sleep(50);
        api.apply({ mode: "light" });
        await sleep(500);
        api.apply({ mode: "dark" });
        const expected = JSON.stringify({ kind: ${JSON.stringify(wallCatalog.slotKind)}, url: ${JSON.stringify(wallCatalog.slotUrl)} });
        let wallpaper = localStorage.getItem("tianlight.wallpaper");
        for (let attempt = 0; attempt < 30 && wallpaper !== expected; attempt += 1) { await sleep(100); wallpaper = localStorage.getItem("tianlight.wallpaper"); }
        const enabled = api.state().wallpapers.enabled;
        api.apply({ wallpapers: { enabled: false } });
        return { wallpaper, expected };
      })()`,
      25_000,
    )
    assert(
      'v2.7.2 wallpaper guard: ON light<->dark applies the slot',
      wallGuardOn?.wallpaper === wallGuardOn?.expected,
      JSON.stringify(wallGuardOn),
    )
    // ---- v2.7.2 manual-pick data retention (real controller calls) ----------------
    const wallManual = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        const slot = ${JSON.stringify(wallCatalog.slot)};
        const manualUrl = "/skin-tianlight/manual-url.mp4";
        api.apply({ mode: "dark", wallpapers: { enabled: false, light: null, dark: slot } });
        await sleep(200);
        api.manualWallpaper({ kind: "url", url: manualUrl }, null);
        await sleep(150);
        const disabledSlot = api.state().wallpapers.dark;
        api.apply({ wallpapers: { enabled: true } });
        await sleep(300);
        const enabledBefore = api.state().wallpapers.dark;
        api.manualWallpaper({ kind: "url", url: manualUrl }, null);
        await sleep(150);
        const enabledAfter = api.state().wallpapers.dark;
        api.apply({ wallpapers: { enabled: false, light: null, dark: null } });
        return { slot, disabledSlot, enabledBefore, enabledAfter };
      })()`,
      20_000,
    )
    assert(
      'v2.7.2 wallpaper guard: OFF manual URL pick keeps the stored slot',
      wallManual?.disabledSlot === wallCatalog.slot,
      JSON.stringify(wallManual),
    )
    assert(
      'v2.7.2 wallpaper guard: ON manual URL pick clears the current slot (documented)',
      wallManual?.enabledBefore === wallCatalog.slot && wallManual?.enabledAfter === null,
      JSON.stringify(wallManual),
    )
    // ---- v2.7.2 missing entry keeps the slot (no automatic deletion) --------------
    const wallMissing = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        const missing = "we:__missing_for_lab__";
        api.apply({ mode: "dark", wallpapers: { enabled: true, light: null, dark: missing } });
        await sleep(300);
        localStorage.setItem("tianlight.wallpaper", ${JSON.stringify(wallCatalog.other)});
        api.apply({ mode: "light" });
        await sleep(500);
        api.apply({ mode: "dark" });
        await sleep(1200);
        const model = api.state();
        const out = { slot: model.wallpapers.dark, enabled: model.wallpapers.enabled, wallpaper: localStorage.getItem("tianlight.wallpaper") };
        api.apply({ wallpapers: { enabled: false, light: null, dark: null } });
        return out;
      })()`,
      25_000,
    )
    assert(
      'v2.7.2 wallpaper guard: a missing entry keeps the slot',
      wallMissing?.slot === 'we:__missing_for_lab__' && wallMissing?.enabled === true,
      JSON.stringify(wallMissing),
    )
    assert(
      'v2.7.2 wallpaper guard: a missing entry does not repaint the wallpaper',
      wallMissing?.wallpaper === wallCatalog.other,
      JSON.stringify(wallMissing),
    )
    // ---- v2.7.2 stale async slot answer cannot overwrite a newer manual pick ------
    const wallRace = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        const originalFetch = globalThis.fetch;
        const slotA = ${JSON.stringify(wallCatalog.slot)};
        const manualId = ${JSON.stringify(wallCatalog.otherId)};
        const manualChoice = { kind: ${JSON.stringify(wallCatalog.otherKind)}, url: ${JSON.stringify(wallCatalog.otherUrl)} };
        const manualJson = JSON.stringify(manualChoice);
        globalThis.fetch = (input, init) => {
          const url = typeof input === "string" ? input : input !== null && input !== undefined && typeof input.url === "string" ? input.url : "";
          if (url.indexOf("/_wallpapers") >= 0) return new Promise((resolve) => setTimeout(() => resolve(originalFetch(input, init)), 700));
          return originalFetch(input, init);
        };
        let out = null;
        try {
          api.apply({ mode: "dark", wallpapers: { enabled: true, light: null, dark: slotA } });
          await sleep(300);
          api.apply({ mode: "light" });
          await sleep(60);
          api.apply({ mode: "dark" });
          await sleep(60);
          localStorage.setItem("tianlight.wallpaper", manualJson);
          api.manualWallpaper(manualChoice, manualId);
          await sleep(1800);
          const model = api.state();
          out = { wallpaper: localStorage.getItem("tianlight.wallpaper"), manualJson, slotAfter: model.wallpapers.dark, manualId };
        } finally {
          globalThis.fetch = originalFetch;
          api.apply({ wallpapers: { enabled: false, light: null, dark: null }, mode: "follow" });
        }
        return out;
      })()`,
      25_000,
    )
    assert(
      'v2.7.2 wallpaper guard: a stale slot answer cannot overwrite a newer manual pick',
      wallRace?.wallpaper === wallRace?.manualJson,
      JSON.stringify(wallRace),
    )
    assert(
      'v2.7.2 wallpaper guard: the manual pick also wins inside the slot',
      wallRace?.slotAfter === wallRace?.manualId,
      JSON.stringify(wallRace),
    )
    // ---- v2.7.2 rapid dark→light must not paint the dark slot in light mode ---------
    // The light slot is null here, so the light apply returns early. The token is taken
    // BEFORE that early return, which is what cancels the still-in-flight dark request.
    const wallFlipRace = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        const originalFetch = globalThis.fetch;
        globalThis.fetch = (input, init) => {
          const url = typeof input === "string" ? input : input !== null && input !== undefined && typeof input.url === "string" ? input.url : "";
          if (url.indexOf("/_wallpapers") >= 0) return new Promise((resolve) => setTimeout(() => resolve(originalFetch(input, init)), 700));
          return originalFetch(input, init);
        };
        let out = null;
        try {
          if (document.body.hasAttribute("data-ds-dark-theme") === false) {
            api.apply({ mode: "dark" });
            await sleep(400);
          }
          // Enabling the opt-in with a dark slot starts the (delayed) catalog request.
          api.apply({ mode: "dark", wallpapers: { enabled: true, light: null, dark: ${JSON.stringify(wallCatalog.slot)} } });
          localStorage.setItem("tianlight.wallpaper", ${JSON.stringify(wallCatalog.other)});
          await sleep(60);
          // Flip away while the dark answer is still in flight; light has no slot.
          api.apply({ mode: "light" });
          await sleep(1800);
          out = {
            scheme: document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light",
            wallpaper: localStorage.getItem("tianlight.wallpaper"),
          };
        } finally {
          globalThis.fetch = originalFetch;
          api.apply({ wallpapers: { enabled: false, light: null, dark: null }, mode: "follow" });
        }
        return out;
      })()`,
      30_000,
    )
    assert(
      'v2.7.2 wallpaper guard: rapid dark→light does not paint the dark slot in light mode',
      wallFlipRace?.scheme === 'light' && wallFlipRace?.wallpaper === wallCatalog.other,
      JSON.stringify(wallFlipRace),
    )
    // ---- v2.7.2 a second window's appearance change is adopted, not written back --
    const wallAdopt = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        const slot = ${JSON.stringify(wallCatalog.slot)};
        const base = api.state();
        const externalJson = JSON.stringify({ v: 1, mode: "dark", sky: base.sky, transition: "off", wallpapers: { enabled: true, light: null, dark: slot } });
        api.apply({ wallpapers: { enabled: false, light: null, dark: null } });
        await sleep(100);
        localStorage.setItem("tianlight.appearance", externalJson);
        window.dispatchEvent(new StorageEvent("storage", { key: "tianlight.appearance", newValue: externalJson }));
        await sleep(250);
        const afterStorage = api.state();
        api.apply({ wallpapers: { enabled: false, light: null, dark: null } });
        await sleep(100);
        localStorage.setItem("tianlight.appearance", externalJson);
        document.body.dispatchEvent(new CustomEvent("tianlight:settings", { bubbles: true, detail: { source: "lab", keys: ["tianlight.appearance"] } }));
        await sleep(250);
        const afterEvent = api.state();
        api.apply({ wallpapers: { enabled: false, light: null, dark: null }, mode: "follow" });
        return {
          storageEnabled: afterStorage.wallpapers.enabled,
          storageSlot: afterStorage.wallpapers.dark,
          eventEnabled: afterEvent.wallpapers.enabled,
          eventSlot: afterEvent.wallpapers.dark,
        };
      })()`,
      20_000,
    )
    assert(
      'v2.7.2 wallpaper guard: a cross-tab storage change is adopted',
      wallAdopt?.storageEnabled === true && wallAdopt?.storageSlot === wallCatalog.slot,
      JSON.stringify(wallAdopt),
    )
    assert(
      'v2.7.2 wallpaper guard: a host-sync settings change is adopted',
      wallAdopt?.eventEnabled === true && wallAdopt?.eventSlot === wallCatalog.slot,
      JSON.stringify(wallAdopt),
    )
    // ---- v2.7.2 transient failure / offline: never delete the slot ----------------
    const wallOffline = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        const slot = ${JSON.stringify(wallCatalog.slot)};
        const originalFetch = globalThis.fetch;
        api.apply({ mode: "dark", wallpapers: { enabled: true, light: null, dark: slot } });
        await sleep(300);
        localStorage.setItem("tianlight.wallpaper", ${JSON.stringify(wallCatalog.other)});
        globalThis.fetch = (input, init) => {
          const url = typeof input === "string" ? input : input !== null && input !== undefined && typeof input.url === "string" ? input.url : "";
          if (url.indexOf("/_wallpapers") >= 0) return Promise.reject(new TypeError("lab-offline"));
          return originalFetch(input, init);
        };
        let out = null;
        try {
          api.apply({ mode: "light" });
          await sleep(450);
          api.apply({ mode: "dark" });
          await sleep(1000);
          const model = api.state();
          out = { slot: model.wallpapers.dark, enabled: model.wallpapers.enabled, wallpaper: localStorage.getItem("tianlight.wallpaper") };
        } finally {
          globalThis.fetch = originalFetch;
          api.apply({ wallpapers: { enabled: false, light: null, dark: null }, mode: "follow" });
        }
        return out;
      })()`,
      25_000,
    )
    assert(
      'v2.7.2 wallpaper guard: offline light<->dark keeps the slot (no false deletion)',
      wallOffline?.slot === wallCatalog.slot && wallOffline?.enabled === true,
      JSON.stringify(wallOffline),
    )
    assert(
      'v2.7.2 wallpaper guard: offline light<->dark keeps the wallpaper',
      wallOffline?.wallpaper === wallCatalog.other,
      JSON.stringify(wallOffline),
    )
    // ---- v2.7.2 sleep/wake + low-power 15fps tier still applies the slot ----------
    const wallPower = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        const slot = ${JSON.stringify(wallCatalog.slot)};
        const slotUrl = ${JSON.stringify(wallCatalog.slotUrl)};
        const slotKind = ${JSON.stringify(wallCatalog.slotKind)};
        const body = document.body;
        api.apply({ mode: "dark", wallpapers: { enabled: true, light: null, dark: slot } });
        await sleep(250);
        // sleep/wake proxy: three hidden -> visible cycles. The module must re-arm its
        // timers without duplicate work or errors.
        let hidden = true;
        Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
        for (let i = 0; i < 3; i += 1) {
          hidden = true;
          document.dispatchEvent(new Event("visibilitychange"));
          await sleep(120);
          hidden = false;
          document.dispatchEvent(new Event("visibilitychange"));
          await sleep(160);
        }
        try { delete document.hidden; } catch (error) { /* native getter restored below */ }
        document.dispatchEvent(new Event("visibilitychange"));
        await sleep(150);
        // low-power + 15fps tier: the appearance path must still apply the slot.
        const prevLow = body.getAttribute("data-tl-lowpower");
        const prevTier = body.getAttribute("data-tl-render-tier");
        body.setAttribute("data-tl-lowpower", "");
        body.setAttribute("data-tl-render-tier", "15");
        localStorage.setItem("tianlight.wallpaper", ${JSON.stringify(wallCatalog.other)});
        api.apply({ mode: "light" });
        await sleep(450);
        api.apply({ mode: "dark" });
        const expected = JSON.stringify({ kind: slotKind, url: slotUrl });
        let wallpaper = localStorage.getItem("tianlight.wallpaper");
        for (let attempt = 0; attempt < 30 && wallpaper !== expected; attempt += 1) { await sleep(100); wallpaper = localStorage.getItem("tianlight.wallpaper"); }
        const model = api.state();
        if (prevLow === null) body.removeAttribute("data-tl-lowpower"); else body.setAttribute("data-tl-lowpower", prevLow);
        if (prevTier === null) body.removeAttribute("data-tl-render-tier"); else body.setAttribute("data-tl-render-tier", prevTier);
        api.apply({ wallpapers: { enabled: false, light: null, dark: null }, mode: "follow" });
        return { wallpaper, expected, slot: model.wallpapers.dark };
      })()`,
      40_000,
    )
    assert(
      'v2.7.2 wallpaper guard: sleep/wake + low-power 15fps still applies the slot',
      wallPower?.wallpaper === wallPower?.expected && wallPower?.slot === wallCatalog.slot,
      JSON.stringify(wallPower),
    )
    // ---- v2.7.2 8K decode sanity (the media path the panel relies on) -------------
    const decode8k = await cdp.eval(
      `(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 7680;
        canvas.height = 4320;
        const ctx = canvas.getContext("2d");
        const grad = ctx.createLinearGradient(0, 0, 7680, 4320);
        grad.addColorStop(0, "#101828");
        grad.addColorStop(1, "#eaf2ff");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 7680, 4320);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        if (blob === null) return { ok: false, reason: "toBlob failed" };
        const url = URL.createObjectURL(blob);
        const image = new Image();
        const started = performance.now();
        const loaded = await new Promise((resolve) => {
          image.onload = () => resolve(true);
          image.onerror = () => resolve(false);
          image.src = url;
        });
        const decodeMs = Math.round(performance.now() - started);
        const out = { ok: loaded && image.naturalWidth === 7680 && image.naturalHeight === 4320, width: image.naturalWidth, height: image.naturalHeight, bytes: blob.size, decodeMs };
        image.src = "";
        URL.revokeObjectURL(url);
        canvas.width = 1;
        canvas.height = 1;
        return out;
      })()`,
      90_000,
    )
    assert('v2.7.2 wallpaper guard: 8K image decode works', decode8k?.ok === true, JSON.stringify(decode8k))
    // ---- v2.7.2 REAL second window adopts the first window's appearance write -----
    const wallSecondWindow = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const slot = ${JSON.stringify(wallCatalog.slot)};
        const base = globalThis.tianlightAppearance.state();
        const externalJson = JSON.stringify({ v: 1, mode: "dark", sky: base.sky, transition: "off", wallpapers: { enabled: true, light: null, dark: slot } });
        let child = null;
        try {
          child = window.open("/", "tl_lab_second_window", "width=1000,height=720");
        } catch (error) {
          child = null;
        }
        if (child === null) return { ok: false, reason: "popup blocked" };
        let childApi = null;
        for (let attempt = 0; attempt < 140; attempt += 1) {
          await sleep(150);
          try {
            if (child.tianlightAppearance !== undefined && child.tianlightAppearance !== null && typeof child.tianlightAppearance.state === "function") {
              childApi = child.tianlightAppearance;
              break;
            }
          } catch (error) {
            break;
          }
        }
        if (childApi === null) {
          try { child.close(); } catch (error) { /* already closed */ }
          return { ok: false, reason: "second window app did not initialize" };
        }
        // Wait until the child's boot-time sync is quiet, then write from THIS window.
        await sleep(700);
        const before = childApi.state();
        localStorage.setItem("tianlight.appearance", externalJson);
        let after = null;
        for (let attempt = 0; attempt < 40; attempt += 1) {
          await sleep(100);
          const state = childApi.state();
          if (state !== null && state.wallpapers !== null && state.wallpapers.enabled === true) {
            after = state;
            break;
          }
        }
        const out = {
          ok: after !== null,
          beforeEnabled: before !== null && before.wallpapers !== null ? before.wallpapers.enabled : null,
          enabled: after === null ? null : after.wallpapers.enabled,
          slot: after === null ? null : after.wallpapers.dark,
        };
        try { child.close(); } catch (error) { /* already closed */ }
        globalThis.tianlightAppearance.apply({ wallpapers: { enabled: false, light: null, dark: null }, mode: "follow" });
        return out;
      })()`,
      120_000,
    )
    if (wallSecondWindow?.ok === true) {
      assert(
        'v2.7.2 wallpaper guard: a real second window adopts the appearance write',
        wallSecondWindow?.enabled === true && wallSecondWindow?.slot === wallCatalog.slot,
        JSON.stringify(wallSecondWindow),
      )
    } else {
      console.log('  [NOTE] second-window test unavailable: ' + JSON.stringify(wallSecondWindow) + ' (in-page event injection already covered adoption)')
    }
    // ---- v2.7.2 soak proxy: 20 theme switches + forced-GC heap delta -----------------
    // Hours of wall-clock idling are not practical in a lab; this is the standing proxy
    // for "switching themes does not accumulate": it runs 20 real light<->dark cycles
    // with the opt-in enabled and compares the used JS heap after a forced GC.
    const heapBefore = await cdp
      .eval('(() => { try { return performance.memory === undefined ? null : performance.memory.usedJSHeapSize; } catch (error) { return null; } })()')
      .catch(() => null)
    await cdp.send('HeapProfiler.enable', {}).catch(() => {})
    await cdp.send('HeapProfiler.collectGarbage', {}).catch(() => {})
    const soak = await cdp.eval(
      `(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const api = globalThis.tianlightAppearance;
        api.apply({ wallpapers: { enabled: true, light: null, dark: ${JSON.stringify(wallCatalog.slot)} } });
        await sleep(300);
        for (let cycle = 0; cycle < 20; cycle += 1) {
          api.apply({ mode: "light" });
          await sleep(120);
          api.apply({ mode: "dark" });
          await sleep(180);
        }
        api.apply({ wallpapers: { enabled: false, light: null, dark: null }, mode: "follow" });
        await sleep(300);
        return { cycles: 20, ok: true };
      })()`,
      90_000,
    )
    await cdp.send('HeapProfiler.collectGarbage', {}).catch(() => {})
    const heapAfter = await cdp
      .eval('(() => { try { return performance.memory === undefined ? null : performance.memory.usedJSHeapSize; } catch (error) { return null; } })()')
      .catch(() => null)
    const heapDeltaMb =
      typeof heapBefore === 'number' && typeof heapAfter === 'number' ? Math.round((heapAfter - heapBefore) / (1024 * 1024) * 10) / 10 : null
    console.log('  [SOAK] ' + JSON.stringify({ ...soak, heapDeltaMb }))
    assert(
      'v2.7.2 wallpaper guard: 20 theme-switch soak keeps heap bounded',
      soak?.ok === true && (heapDeltaMb === null || heapDeltaMb < 16),
      JSON.stringify({ soak, heapDeltaMb }),
    )
    // A swallowed TypeError inside the surfaces evaluator used to leave the whole
    // readability pipeline dead while the page still looked fine. Prove the pipeline
    // reported a sampled zone AFTER all the switching above, and that the plugin logged
    // no warnings (note() goes to console.warn).
    const surfacesAlive = await cdp
      .waitFor(
        '(() => { const s = globalThis.tianlightSurfaces; if (s === undefined || s === null || typeof s.snapshot !== "function") return false; const snap = s.snapshot(); const zones = snap === null || snap.status === null || snap.status === undefined ? null : snap.status.zones; if (zones === null || zones === undefined) return false; const sidebar = zones.sidebar ?? null; const workspace = zones.workspace ?? null; return (sidebar !== null && sidebar.available === true) || (workspace !== null && workspace.available === true); })()',
        15_000,
      )
      .catch(() => ({ ok: false }))
    assert('v2.7.2 wallpaper guard: readability surfaces still sample after switching', surfacesAlive.ok === true, JSON.stringify(surfacesAlive))
    const wallGuardWarnings = pluginWarnings(cdp)
    assert(
      'v2.7.2 wallpaper guard: the plugin logged no warnings while switching',
      wallGuardWarnings.length === 0,
      wallGuardWarnings.length === 0 ? '' : wallGuardWarnings[0].text,
    )
    const wallGuardErrors = pluginErrors(cdp)
    assert('v2.7.2 wallpaper guard: no plugin error during theme switches', wallGuardErrors.length === 0, wallGuardErrors.length === 0 ? '' : wallGuardErrors[0])
    // v2.8.0: a FAIL in this block used to print and still exit 0 with `smoke: PASS`.
    // Assertions are gates: stop the run here so a failed guard can never be reported green.
    const guardFailures = results.filter((entry) => entry.ok === false)
    if (guardFailures.length > 0) {
      throw new Error(guardFailures.length + ' wallpaper-guard assertion(s) failed: ' + guardFailures.map((entry) => entry.name).join('; '))
    }
    // the guard leaves the lab profile back in follow mode for the later assertions
    await cdp.eval('globalThis.tianlightAppearance.apply({ mode: "follow", wallpapers: { enabled: false } })')
    await sleep(300)
    const callsBefore = await cdp.eval('__dshTianlightInstance.diag().appearance.setThemeCalls')
    await cdp.eval('globalThis.tianlightAppearance.apply({ mode: "follow" })')
    await sleep(500)
    const callsAfter = await cdp.eval('__dshTianlightInstance.diag().appearance.setThemeCalls')
    assert(
      'appearance follow mode stops writing the DSH preference',
      Number(callsAfter) === Number(callsBefore),
      String(callsBefore) + ' -> ' + String(callsAfter),
    )
    const flipErrors = pluginErrors(cdp)
    assert('appearance switches log no plugin error', flipErrors.length === 0, flipErrors.length === 0 ? '' : flipErrors[0])
  } else {
    console.log('  [NOTE] this runtime exposes no theme service; appearance flips skipped')
    const diag = await cdp.eval('(() => { try { return __dshTianlightInstance.diag().appearance; } catch (error) { return String(error); } })()')
    console.log('  [NOTE] appearance diag: ' + JSON.stringify(diag))
  }
  }

  // 5d. v2.3.2 evidence: one real message (optional) then the DOM facts snapshot.
  // v2.4.0: run AFTER the splash assertions. Opening the product panel here measurably
  // delayed the next boot's film start on 0.2.3-alpha.3 (103 bundles), so a lab step
  // would have decided a product budget. The facts are the same on a settled page.
  const captureEvidence = async () => {
    if (sendText !== null) {
      const sent = await sendOneMessage(cdp, sendText)
      console.log('  [SEND] ' + JSON.stringify(sent))
    }
    if (domFile !== null) await captureDomFacts(cdp, resolve(domFile))
  }

  // 5e. v2.4.0 §5.1 route B: pick the stub model and have a REAL six-turn conversation.
  if (stubModel && turnCount > 0) {
    const picked = await selectStubModel(cdp)
    console.log('  [MODEL] ' + JSON.stringify(picked))
    if (picked.ok === true) {
      const turns = await sendTurns(cdp, turnCount)
      console.log('  [TURNS] ' + JSON.stringify(turns))
    } else {
      console.log('  [NOTE] no model could be selected; the 6-turn shots will be skipped')
    }
  }

  // 6. splash long -> film starts, ends within budget, page usable
  if (skipSplashFilm === true) {
    console.log('  [NOTE] long-film start/end assertions skipped (--skip-splash-film; this lab host boots slower than the 25 s budget)')
    // Leave the page settled with the splash off: every later phase expects the interface.
    await cdp.seed('off')
    await cdp.reload()
    const ready = await cdp.waitFor('document.body !== null && document.body.hasAttribute(' + JSON.stringify(SKIN_ATTR) + ')', APPLY_BUDGET_MS)
    if (!assert('skin re-applied after the skipped film phase', ready.ok, ready.ok ? ready.elapsedMs + ' ms' : 'last=' + JSON.stringify(ready.last))) {
      throw new Error('the skin did not re-apply after the skipped film phase')
    }
  } else {
  await cdp.seed('long')
  const filmStarted = Date.now()
  await cdp.reload()
  const splashAppeared = await cdp.waitFor('document.querySelector("[data-tl-splash]") !== null', FILM_START_BUDGET_MS)
  if (!assert('long film starts', splashAppeared.ok, splashAppeared.ok ? splashAppeared.elapsedMs + ' ms' : 'last=' + JSON.stringify(splashAppeared.last))) {
    // v2.5.0: a silent skip used to be a bare "last=false". The splash planner reads its
    // inputs from storage, and the host settings mirror can hand a seeded style back to a
    // later page (adoption), so record the decision inputs next to the failure.
    const splashDiag = await cdp.eval(
      '(() => ({' +
        'status: (() => { try { return globalThis.__dshTianlightInstance.splash(); } catch (error) { return String(error); } })(),' +
        'storage: (() => {' +
        'try {' +
        'const out = {};' +
        'for (const key of ["tianlight.splash.style","tianlight.splash.forceMotion","tianlight.splash.seen.v1","tianlight.splash.lastFull","tianlight.splash.enabled","tianlight.lowpower","tianlight.sync.revision","tianlight.appearance"]) out[key] = localStorage.getItem(key);' +
        'return out;' +
        '} catch (error) { return String(error); }' +
        '})(),' +
        'lowpower: document.body.hasAttribute("data-tl-lowpower"),' +
        'reducedMotion: (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (error) { return String(error); } })(),' +
        'splashNodes: document.querySelectorAll("[data-tl-splash]").length,' +
        '}))()',
      10_000,
    )
    console.log('  [NOTE] splash diag: ' + JSON.stringify(splashDiag))
    throw new Error('the long film never started with splash long')
  }
  const splashGone = await cdp.waitFor('document.querySelector("[data-tl-splash]") === null', FILM_BUDGET_MS)
  const filmElapsed = Date.now() - filmStarted
  if (!assert(`long film ends (<= ${FILM_BUDGET_MS / 1000} s)`, splashGone.ok && filmElapsed <= FILM_BUDGET_MS, filmElapsed + ' ms')) {
    throw new Error('the long film did not finish in time')
  }
  const rootAfterFilm = await cdp.waitFor('(() => { const el = document.querySelector("#root"); if (el === null) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()', 5_000)
  if (!assert('#root visible after the film', rootAfterFilm.ok)) throw new Error('#root is not visible after the film')
  }

  // 7. no console error from this plugin (checked last so the whole session counts)
  const errors = pluginErrors(cdp)
  const conflicts = expectedConflicts(cdp)
  if (conflicts.length > 0) console.log('  [NOTE] ' + conflicts.length + ' expected settings 409 (optimistic concurrency)')
  assert('no console error from this plugin', errors.length === 0, errors.length === 0 ? String(cdp.consoleCount) + ' console call(s) total' : errors.length + ' error(s)')
  if (errors.length > 0) throw new Error('this plugin logged errors')

  // 8. optional v2.3.0 appearance screenshot matrix (same lab instance).
  await captureEvidence()
  if (exportFile !== null) {
    const imported = await importChatExport(cdp, resolve(exportFile))
    console.log('  [IMPORT] ' + JSON.stringify(imported).slice(0, 900))
  }
  if (matrixDir !== null) await captureMatrix(cdp, resolve(matrixDir))
  // v2.5.0: the companion switch evidence runs LAST, in its own directory, so the
  // appearance pixel baselines above are captured on an untouched page.
  if (petSwitchDir !== null) await capturePetSwitch(cdp, resolve(petSwitchDir))

  // Optional pixel evidence: `--shot <file>` writes the final page for a visual review
  // (a CSS change can pass every assertion and still look wrong).
  const shotPath = option('--shot', null)
  if (shotPath !== null) {
    await cdp.screenshot(shotPath)
    console.log('smoke: screenshot ' + shotPath)
  }
  // v2.8.0: every assertion in the run (including ones added by the matrix phase) gates
  // the verdict; before this, only explicit throws did.
  const failedAssertions = results.filter((entry) => entry.ok === false)
  if (failedAssertions.length > 0) {
    throw new Error(failedAssertions.length + ' assertion(s) failed: ' + failedAssertions.map((entry) => entry.name).join('; '))
  }
} catch (error) {
  exitCode = 1
  console.error('smoke: FAILED: ' + (error instanceof Error ? error.message : String(error)))
  if (cdp !== null) {
    const dir = saveEvidence(cdp, 'failure')
    try {
      await cdp.screenshot(join(dir, 'page.png'))
    } catch {
      // a broken page cannot always be captured; console.json is the primary evidence
    }
    console.error('smoke: evidence in ' + dir)
  }
} finally {
  cdp?.close()
  killTree(browser)
  killTree(dsh?.child ?? null)
  killTree(bootstrap?.child ?? null)
  killTree(stub ?? null)
  if (keep) {
    console.log('smoke: kept ' + work)
  } else {
    try {
      rmSync(work, { recursive: true, force: true })
    } catch (error) {
      console.error('smoke: could not remove ' + work + ' (' + (error instanceof Error ? error.message : String(error)) + ')')
    }
  }
}

if (exitCode === 0) {
  console.log('smoke: PASS')
} else {
  console.log('smoke: FAIL')
}
process.exit(exitCode)
