// Component guard on/off pixel diff (v2.6.0 phase B, B3).
//
//   node tools/component-diff.mjs <off-dir> <on-dir> [--json <file>] [--threshold 8]
//
// The guard may only change pixels of a component element that the PIXEL PROBE already
// measured below the 4.8 acceptance line and whose solver actually applied a deeper
// alpha. This tool proves that from two lab runs of the same matrix:
//
//   - every changed pixel must sit inside a component rectangle that the ON run's
//     surfaces-dom.json recorded as `applied > 0`;
//   - a changed component whose OFF-run probe textContrast was already >= 4.8 is a
//     failure (over-darkening);
//   - the ON-run probe of a changed component must not be lower than the OFF-run probe
//     (a change that made the text harder to read is a failure).
//
// A blinking caret in the `-composer-typed` shots can move a handful of pixels inside the
// composer without the guard doing anything; those are reported separately as "noise"
// (fewer than NOISE_PIXELS changed pixels inside a component that did not apply).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng, pixelAt } from './png-probe.mjs'

const offDir = process.argv[2]
const onDir = process.argv[3]
if (offDir === undefined || onDir === undefined) {
  console.error('usage: node tools/component-diff.mjs <off-dir> <on-dir> [--json <file>] [--threshold 8]')
  process.exit(2)
}
const option = (name, fallback = null) => {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] !== undefined ? process.argv[index + 1] : fallback
}
const jsonPath = option('--json', null)
const threshold = Number(option('--threshold', '8'))
const NOISE_PIXELS = 64
const DILATE = 2
const MIN_PROBE_PIXELS = 120

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}
const surfacesOn = readJson(join(onDir, 'surfaces-dom.json'))
const surfacesOff = readJson(join(offDir, 'surfaces-dom.json'))
const contrastOn = readJson(join(onDir, 'contrast.json'))
const contrastOff = readJson(join(offDir, 'contrast.json'))
if (surfacesOn === null || Array.isArray(surfacesOn.shots) === false) {
  console.error('component-diff: the ON run has no surfaces-dom.json; run the matrix with the guard enabled')
  process.exit(2)
}

const probeByShot = (report) => {
  const map = new Map()
  for (const shot of report?.shots ?? []) map.set(shot.name.replace(/\.png$/, ''), shot.components ?? {})
  return map
}
const probeOn = probeByShot(contrastOn)
const probeOff = probeByShot(contrastOff)
const statusByShot = new Map()
for (const shot of surfacesOn.shots) statusByShot.set(shot.shot, shot.model?.components ?? null)

/** Component rectangles the ON run solved (applied > 0), normalized to the viewport. */
const solvedByShot = new Map()
for (const shot of surfacesOn.shots) {
  const components = shot.model?.components ?? null
  if (components === null) continue
  const rects = {}
  for (const key of ['composer', 'model', 'bubble', 'menu']) {
    const entry = components[key]
    if (entry === undefined || entry === null || entry.available !== true) continue
    if (entry.applied > 0 && entry.rect !== undefined && entry.rect !== null) rects[key] = entry.rect
  }
  if (Object.keys(rects).length > 0) solvedByShot.set(shot.shot, rects)
}

const inside = (x, y, rect, image) => {
  const left = rect.x * image.width - DILATE
  const top = rect.y * image.height - DILATE
  const right = (rect.x + rect.w) * image.width + DILATE
  const bottom = (rect.y + rect.h) * image.height + DILATE
  return x >= left && x <= right && y >= top && y <= bottom
}

const files = readdirSync(onDir).filter((name) => name.endsWith('.png')).sort()
const shots = []
const failures = []
let changedTotal = 0
let allowedTotal = 0
let escapeTotal = 0
for (const name of files) {
  const offPath = join(offDir, name)
  if (existsSync(offPath) === false) {
    shots.push({ shot: name, status: 'missing-off' })
    failures.push({ shot: name, reason: 'no OFF screenshot' })
    continue
  }
  const onPng = decodePng(readFileSync(join(onDir, name)))
  const offPng = decodePng(readFileSync(offPath))
  if (onPng.width !== offPng.width || onPng.height !== offPng.height) {
    shots.push({ shot: name, status: 'size-mismatch' })
    failures.push({ shot: name, reason: 'size mismatch' })
    continue
  }
  const shotName = name.replace(/\.png$/, '')
  const solved = solvedByShot.get(shotName) ?? {}
  const perComponent = {}
  for (const key of Object.keys(solved)) perComponent[key] = 0
  let changed = 0
  let escape = 0
  let escapeBox = null
  for (let y = 0; y < onPng.height; y += 1) {
    for (let x = 0; x < onPng.width; x += 1) {
      const onPixel = pixelAt(onPng, x, y)
      const offPixel = pixelAt(offPng, x, y)
      const delta = Math.max(Math.abs(onPixel.r - offPixel.r), Math.abs(onPixel.g - offPixel.g), Math.abs(onPixel.b - offPixel.b))
      if (delta <= threshold) continue
      changed += 1
      let matched = false
      for (const key of Object.keys(solved)) {
        if (inside(x, y, solved[key], onPng) === true) {
          perComponent[key] += 1
          matched = true
          break
        }
      }
      if (matched === false) {
        escape += 1
        if (escapeBox === null) escapeBox = { x0: x, y0: y, x1: x, y1: y }
        else {
          escapeBox.x0 = Math.min(escapeBox.x0, x)
          escapeBox.y0 = Math.min(escapeBox.y0, y)
          escapeBox.x1 = Math.max(escapeBox.x1, x)
          escapeBox.y1 = Math.max(escapeBox.y1, y)
        }
      }
    }
  }
  changedTotal += changed
  allowedTotal += changed - escape
  escapeTotal += escape
  const rows = []
  for (const key of Object.keys(solved)) {
    const pixels = perComponent[key]
    if (pixels === 0) continue
    const before = probeOff.get(shotName)?.[key]?.textContrast ?? null
    const after = probeOn.get(shotName)?.[key]?.textContrast ?? null
    const row = { key, pixels, probeBefore: before, probeAfter: after }
    rows.push(row)
    if (pixels < NOISE_PIXELS) {
      row.note = 'noise (caret / antialias)'
      continue
    }
    if (before !== null && before >= 4.8) {
      failures.push({ shot: shotName, component: key, reason: 'over-darkening: probe was already >= 4.8', probeBefore: before, probeAfter: after })
    }
    if (before !== null && after !== null && after + 0.05 < before) {
      failures.push({ shot: shotName, component: key, reason: 'regression: probe dropped after the change', probeBefore: before, probeAfter: after })
    }
    if (after !== null && after < 4.8) {
      const status = statusByShot.get(shotName)?.[key] ?? null
      if (status !== null && status.unreachable === true) {
        row.note = 'unreachable (listed, not faked)'
      } else {
        failures.push({ shot: shotName, component: key, reason: 'still below 4.8 after the change', probeBefore: before, probeAfter: after, pixels })
      }
    }
  }
  if (escape > NOISE_PIXELS) {
    failures.push({ shot: shotName, reason: 'changed pixels outside every solved component rect', pixels: escape, box: escapeBox })
  }
  if (changed > 0) {
    shots.push({ shot: shotName, status: 'changed', changed, allowed: changed - escape, escape, components: rows })
  }
}

const report = {
  offDir,
  onDir,
  threshold,
  changedPixels: changedTotal,
  insideSolvedComponents: allowedTotal,
  outsideSolvedComponents: escapeTotal,
  shots: shots.filter((shot) => shot.status !== 'changed' || shot.changed > 0),
  failures,
  passed: failures.length === 0,
}
for (const shot of report.shots) {
  if (shot.status !== 'changed') {
    console.log('  [' + shot.status + '] ' + shot.shot)
    continue
  }
  console.log('  [CHANGED] ' + shot.shot + '  ' + shot.changed + ' px (' + shot.allowed + ' inside, ' + shot.escape + ' outside)')
  for (const row of shot.components) {
    console.log(
      '      ' + row.key.padEnd(9) + ' ' + String(row.pixels).padStart(6) + ' px  probe ' +
        (row.probeBefore === null ? '?' : row.probeBefore.toFixed(2)) + ' -> ' + (row.probeAfter === null ? '?' : row.probeAfter.toFixed(2)) +
        (row.note === undefined ? '' : '  (' + row.note + ')'),
    )
  }
}
console.log(
  'component diff: ' + changedTotal + ' changed px, ' + allowedTotal + ' inside solved components, ' + escapeTotal + ' outside',
)
if (failures.length > 0) {
  for (const failure of failures.slice(0, 20)) console.log('  [FAIL] ' + JSON.stringify(failure))
}
if (jsonPath !== null) writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
console.log(report.passed === true ? 'COMPONENT DIFF: PASS' : 'COMPONENT DIFF: FAIL')
process.exit(report.passed === true ? 0 : 1)
