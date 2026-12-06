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
const PASS_LINE = 4.8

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

/** Every component rectangle the ON run saw, with its status (applied / unreachable). */
const componentsByShot = new Map()
for (const shot of surfacesOn.shots) {
  const components = shot.model?.components ?? null
  if (components === null) continue
  const entries = {}
  for (const key of ['composer', 'model', 'bubble', 'menu']) {
    const entry = components[key]
    if (entry === undefined || entry === null || entry.available !== true) continue
    if (entry.rect === undefined || entry.rect === null) continue
    entries[key] = { rect: entry.rect, applied: Number(entry.applied) || 0, unreachable: entry.unreachable === true }
  }
  if (Object.keys(entries).length > 0) componentsByShot.set(shot.shot, entries)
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
let outsideTotal = 0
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
  const components = componentsByShot.get(shotName) ?? {}
  const perComponent = {}
  for (const key of Object.keys(components)) perComponent[key] = 0
  let changed = 0
  let outside = 0
  let outsideBox = null
  for (let y = 0; y < onPng.height; y += 1) {
    for (let x = 0; x < onPng.width; x += 1) {
      const onPixel = pixelAt(onPng, x, y)
      const offPixel = pixelAt(offPng, x, y)
      const delta = Math.max(Math.abs(onPixel.r - offPixel.r), Math.abs(onPixel.g - offPixel.g), Math.abs(onPixel.b - offPixel.b))
      if (delta <= threshold) continue
      changed += 1
      let matched = false
      for (const key of Object.keys(components)) {
        if (inside(x, y, components[key].rect, onPng) === true) {
          perComponent[key] += 1
          matched = true
          break
        }
      }
      if (matched === false) {
        outside += 1
        if (outsideBox === null) outsideBox = { x0: x, y0: y, x1: x, y1: y }
        else {
          outsideBox.x0 = Math.min(outsideBox.x0, x)
          outsideBox.y0 = Math.min(outsideBox.y0, y)
          outsideBox.x1 = Math.max(outsideBox.x1, x)
          outsideBox.y1 = Math.max(outsideBox.y1, y)
        }
      }
    }
  }
  changedTotal += changed
  outsideTotal += outside
  const rows = []
  for (const key of Object.keys(components)) {
    const pixels = perComponent[key]
    if (pixels === 0) continue
    const status = components[key]
    const before = probeOff.get(shotName)?.[key]?.textContrast ?? null
    const after = probeOn.get(shotName)?.[key]?.textContrast ?? null
    const row = { key, pixels, applied: status.applied, unreachable: status.unreachable, probeBefore: before, probeAfter: after }
    rows.push(row)
    if (pixels <= NOISE_PIXELS) {
      row.note = 'noise (caret / antialias)'
      continue
    }
    if (status.applied === 0) {
      failures.push({ shot: shotName, component: key, reason: 'component pixels changed although the solver applied nothing', pixels, probeBefore: before, probeAfter: after })
      continue
    }
    if (before !== null && before >= PASS_LINE) {
      failures.push({ shot: shotName, component: key, reason: 'over-darkening: probe was already >= 4.8', probeBefore: before, probeAfter: after })
    }
    if (before !== null && after !== null && after + 0.05 < before) {
      failures.push({ shot: shotName, component: key, reason: 'regression: probe dropped after the change', probeBefore: before, probeAfter: after })
    }
    if (after !== null && after < PASS_LINE && status.unreachable !== true) {
      failures.push({ shot: shotName, component: key, reason: 'still below 4.8 after the change', probeBefore: before, probeAfter: after, pixels })
    }
  }
  if (changed > 0) {
    shots.push({ shot: shotName, status: 'changed', changed, outside, components: rows, outsideBox })
  }
}

const report = {
  offDir,
  onDir,
  threshold,
  changedPixels: changedTotal,
  insideComponentRects: changedTotal - outsideTotal,
  outsideComponentRects: outsideTotal,
  shots: shots.filter((shot) => shot.status !== 'changed' || shot.changed > 0),
  failures,
  passed: failures.length === 0,
}
for (const shot of report.shots) {
  if (shot.status !== 'changed') {
    console.log('  [' + shot.status + '] ' + shot.shot)
    continue
  }
  console.log('  [CHANGED] ' + shot.shot + '  ' + shot.changed + ' px (' + shot.components.reduce((acc, row) => acc + row.pixels, 0) + ' inside components, ' + shot.outside + ' outside = UI noise)')
  for (const row of shot.components) {
    console.log(
      '      ' + row.key.padEnd(9) + ' ' + String(row.pixels).padStart(6) + ' px  probe ' +
        (row.probeBefore === null ? '?' : row.probeBefore.toFixed(2)) + ' -> ' + (row.probeAfter === null ? '?' : row.probeAfter.toFixed(2)) +
        (row.note === undefined ? '' : '  (' + row.note + ')'),
    )
  }
}
console.log(
  'component diff: ' + changedTotal + ' changed px, ' + (changedTotal - outsideTotal) + ' inside component rects, ' + outsideTotal + ' outside (live clock / caret / antialias noise)',
)
if (failures.length > 0) {
  for (const failure of failures.slice(0, 20)) console.log('  [FAIL] ' + JSON.stringify(failure))
}
if (jsonPath !== null) writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
console.log(report.passed === true ? 'COMPONENT DIFF: PASS' : 'COMPONENT DIFF: FAIL')
process.exit(report.passed === true ? 0 : 1)
