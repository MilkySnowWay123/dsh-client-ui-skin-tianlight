// Component text calibration (v2.6.0 phase B, B2).
//
// The glass guard decides "this input/menu/bubble is hard to read" from its own model.
// This tool is the referee: it measures the SAME rectangle in the screenshot with the
// same 2%/55% statistic the acceptance probe uses (`regionStats` in tools/png-probe.mjs)
// and compares it with the model's estimate that `tools/smoke-dsh.mjs` recorded in
// `<dir>/component-debug.json` (written by `tianlightSurfaces.componentDebug()`).
//
//   node tools/component-calibrate.mjs <screenshot-dir> [--json <file>]
//
// Exit 0 only when every surface has max deviation <= 0.5 AND median <= 0.2, and at
// least one valid comparison exists per surface. Anything else exits 1 and prints which
// surface failed — the gate is the reason the guard may be enabled at all.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng, regionStats } from './png-probe.mjs'

const root = process.argv[2]
if (root === undefined || root === '') {
  console.error('usage: node tools/component-calibrate.mjs <screenshot-dir> [--json <file>]')
  process.exit(2)
}
const option = (name, fallback = null) => {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] !== undefined ? process.argv[index + 1] : fallback
}
const jsonPath = option('--json', null)
const debugPath = join(root, 'component-debug.json')
if (existsSync(debugPath) === false) {
  console.error('component-calibrate: no component-debug.json in ' + root)
  process.exit(2)
}
const calibration = JSON.parse(readFileSync(debugPath, 'utf8'))
const shots = Array.isArray(calibration.shots) ? calibration.shots : []
if (shots.length === 0) {
  console.error('component-calibrate: component-debug.json holds no shots')
  process.exit(2)
}

const SURFACES = ['composer', 'model', 'bubble', 'menu']
const MIN_PROBE_PIXELS = 120
const MAX_DEVIATION = 0.5
const MAX_MEDIAN = 0.2
const round2 = (value) => Math.round(value * 100) / 100

/** The probe rectangle is normalized to the viewport; regionStats takes image pixels. */
const absolute = (rect, image) => ({
  x: rect.x * image.width,
  y: rect.y * image.height,
  w: rect.w * image.width,
  h: rect.h * image.height,
})

/** A text rect covered by another component's element rect is not this element's text.
 *  Only the portal menu is known to paint ABOVE the other components (it floats over the
 *  composer); the composer/bubble/model never occlude the menu's own text, so their
 *  overlap with the menu is a parent/child or a below-layer, not an occlusion. */
const OVERLAP_SHARE = 0.1
const overlappedByOtherElement = (entries, entry, rect) => {
  if (entry.surface === 'menu') return false
  for (const other of entries ?? []) {
    if (other === entry || other.surface !== 'menu') continue
    const box = other.elementRect
    if (box === null || box === undefined) continue
    const overlapX = Math.max(0, Math.min(rect.x + rect.w, box.x + box.w) - Math.max(rect.x, box.x))
    const overlapY = Math.max(0, Math.min(rect.y + rect.h, box.y + box.h) - Math.max(rect.y, box.y))
    if (overlapX * overlapY > OVERLAP_SHARE * rect.w * rect.h) return true
  }
  return false
}

const rows = []
const skipped = []
const images = new Map()
for (const shot of shots) {
  const name = shot.shot
  const file = join(root, name + '.png')
  if (existsSync(file) === false) {
    skipped.push({ shot: name, reason: 'missing png' })
    continue
  }
  let image = images.get(name)
  if (image === undefined) {
    image = decodePng(readFileSync(file))
    images.set(name, image)
  }
  for (const entry of shot.entries ?? []) {
    for (const sample of entry.samples ?? []) {
      if (sample.rect === null || sample.rect === undefined) continue
      // A text rectangle covered by ANOTHER component (the open model menu over the
      // composer) is measured by the probe through the covering surface: the number is
      // real for that pixel set but it is not this component's text. Skip it, never
      // compare it as if it were.
      if (overlappedByOtherElement(shot.entries, entry, sample.rect) === true) {
        skipped.push({ shot: name, surface: entry.surface, reason: 'rect overlapped by another component' })
        continue
      }
      let stats = null
      try {
        stats = regionStats(image, absolute(sample.rect, image), entry.dark === true ? 'dark' : 'light')
      } catch {
        stats = null
      }
      if (stats === null || stats.pixels < MIN_PROBE_PIXELS) {
        skipped.push({ shot: name, surface: entry.surface, reason: 'probe rect too small', pixels: stats === null ? 0 : stats.pixels })
        continue
      }
      const model = Number(sample.ratio)
      if (Number.isFinite(model) === false) continue
      rows.push({
        shot: name,
        surface: entry.surface,
        text: sample.text,
        rect: sample.rect,
        model: round2(model),
        probe: round2(stats.contrast),
        deviation: round2(Math.abs(model - stats.contrast)),
        pixels: stats.pixels,
        ink: sample.ink,
        bg: sample.bg,
      })
    }
  }
}

const summary = {}
let failed = 0
for (const surface of SURFACES) {
  const list = rows.filter((row) => row.surface === surface).map((row) => row.deviation).sort((left, right) => left - right)
  if (list.length === 0) {
    summary[surface] = { comparisons: 0, max: null, median: null, pass: false }
    failed += 1
    continue
  }
  const max = list[list.length - 1]
  const median = list[Math.floor(list.length / 2)]
  const pass = max <= MAX_DEVIATION && median <= MAX_MEDIAN
  if (pass === false) failed += 1
  summary[surface] = { comparisons: list.length, max: round2(max), median: round2(median), mean: round2(list.reduce((acc, value) => acc + value, 0) / list.length), pass }
}

const all = rows.map((row) => row.deviation).sort((left, right) => left - right)
const report = {
  generatedFrom: root,
  tolerance: { max: MAX_DEVIATION, median: MAX_MEDIAN },
  total: rows.length,
  max: all.length === 0 ? null : round2(all[all.length - 1]),
  median: all.length === 0 ? null : round2(all[Math.floor(all.length / 2)]),
  surfaces: summary,
  passed: failed === 0,
  failures: rows.filter((row) => row.deviation > MAX_DEVIATION).slice(0, 20),
  rows,
  skipped,
}

console.log('component calibration: ' + rows.length + ' comparison(s) from ' + shots.length + ' shot(s)')
for (const surface of SURFACES) {
  const entry = summary[surface]
  const label = surface.padEnd(9)
  if (entry.comparisons === 0) {
    console.log('  [' + 'FAIL' + '] ' + label + ' no valid comparison')
    continue
  }
  console.log(
    '  [' + (entry.pass === true ? 'PASS' : 'FAIL') + '] ' + label +
      ' n=' + String(entry.comparisons).padStart(3) +
      '  max ' + entry.max.toFixed(2) +
      '  median ' + entry.median.toFixed(2) +
      '  mean ' + entry.mean.toFixed(2),
  )
}
const worst = rows.slice().sort((left, right) => right.deviation - left.deviation).slice(0, 10)
for (const row of worst) {
  console.log(
    '  worst ' + row.surface.padEnd(9) + ' ' + String(row.deviation.toFixed(2)).padStart(5) +
      '  model ' + row.model.toFixed(2) + '  probe ' + row.probe.toFixed(2) +
      '  ' + row.shot + '  "' + String(row.text ?? '').slice(0, 24) + '"',
  )
}
if (skipped.length > 0) console.log('  skipped ' + skipped.length + ' rect(s) (see json)')
if (jsonPath !== null) {
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
  console.log('  json -> ' + jsonPath)
}
console.log(report.passed === true ? 'COMPONENT CALIBRATION: PASS' : 'COMPONENT CALIBRATION: FAIL')
process.exit(report.passed === true ? 0 : 1)
