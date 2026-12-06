// Component text calibration (v2.6.0 phase B, B2).
//
// The glass guard decides "this input/menu/bubble is hard to read" from its own model.
// This tool is the referee: it measures the SAME rectangle in the screenshot with the
// same 2%/55% statistic the acceptance probe uses (`regionStats` in tools/png-probe.mjs)
// and compares it with the model's estimate that `tools/smoke-dsh.mjs` recorded in
// `<dir>/component-debug.json` (written by `tianlightSurfaces.componentDebug()`).
//
//   node tools/component-calibrate.mjs <screenshot-dir> [--json <file>]
//        [--enabled composer,menu]
//
// GATE (v2.6.0 B2, user-authorised decision-band scope): a component may take part in
// the solve only when, on the samples the guard could actually act on (probe contrast
// < 6:1), the estimate deviates by at most 0.5 (max) / 0.2 (median) AND the trigger
// decision matches the probe everywhere:
//   - no false trigger   (probe >= 4.8 but model < 4.5)
//   - no missed trigger  (probe <  4.5 but model >= 4.5)
// The full-range max (dominated by 10-17:1 samples that can never trigger) is recorded
// as information only.
//
// ENABLED SURFACES (product state): `--enabled composer,menu` names exactly the surfaces
// the product ships solving for (`SURFACES_COMPONENT_READY`). Only an enabled surface can
// fail the run or its false/missed-trigger checks. A disabled surface is still measured
// and reported, but it is recorded as `not-enabled` (it has a decision band) or
// `not-applicable` (no decision-band sample), never as PASS; its full-range max stays
// information only. An enabled surface with no usable comparison or no decision-band
// sample still FAILS. `component-debug.json` may also carry `"enabled": [...]`; the CLI
// wins when both are given. Without either, the legacy default applies: all four
// surfaces are judged, so a missing bubble band still makes the overall run FAIL and
// nothing is hidden. MAX_DEVIATION, MAX_MEDIAN and the decision-band semantics are
// unchanged.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng, regionStats } from './png-probe.mjs'

const USAGE = 'usage: node tools/component-calibrate.mjs <screenshot-dir> [--json <file>] [--enabled composer,menu]'
const SURFACES = ['composer', 'model', 'bubble', 'menu']
const usageError = (message) => {
  console.error('component-calibrate: ' + message)
  console.error(USAGE)
  process.exit(2)
}
const parseEnabledList = (list, source) => {
  if (list.length === 0) usageError(source + ' needs at least one surface name')
  const unknown = list.filter((name) => typeof name !== 'string' || SURFACES.includes(name) === false)
  if (unknown.length > 0) {
    usageError('unknown surface in ' + source + ': ' + unknown.map((name) => String(name)).join(', ') + ' (known: ' + SURFACES.join(', ') + ')')
  }
  return SURFACES.filter((name) => list.includes(name))
}
const parseEnabledArgument = (value) => {
  const names = value.split(',').map((name) => name.trim()).filter((name) => name !== '')
  if (names.length === 0) usageError('--enabled needs at least one surface name (comma-separated)')
  return parseEnabledList(names, '--enabled')
}
const parseOptions = (tokens) => {
  const values = new Map()
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token !== '--json' && token !== '--enabled') usageError('unknown argument ' + token)
    const value = tokens[index + 1]
    if (value === undefined || value === '' || value.startsWith('--')) usageError(token + ' needs a value')
    values.set(token, value)
    index += 1
  }
  return values
}
const root = process.argv[2]
if (root === undefined || root === '' || root.startsWith('--')) usageError('missing screenshot directory')
const options = parseOptions(process.argv.slice(3))
const jsonPath = options.has('--json') ? options.get('--json') : null
const commandLineEnabled = options.has('--enabled') ? parseEnabledArgument(options.get('--enabled')) : null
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
// Product-enabled surfaces: the CLI wins, then the optional contract field in
// component-debug.json, then the legacy "judge everything" default.
let enabledSurfaces
let enabledSource
if (commandLineEnabled !== null) {
  enabledSurfaces = commandLineEnabled
  enabledSource = '--enabled'
} else if (Array.isArray(calibration.enabled)) {
  enabledSurfaces = parseEnabledList(calibration.enabled, 'component-debug.json enabled')
  enabledSource = 'component-debug.json'
} else {
  enabledSurfaces = [...SURFACES]
  enabledSource = 'legacy all surfaces'
}
const enabled = new Set(enabledSurfaces)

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
        probeBg: [round2(stats.background.r), round2(stats.background.g), round2(stats.background.b)],
        probeText: [round2(stats.text.r), round2(stats.text.g), round2(stats.text.b)],
      })
    }
  }
}

// ---- gate (v2.6.0 B2, user-authorised decision-band scope) -------------------
// The guard only ever acts on a component whose estimated contrast is BELOW the
// 4.5 threshold, and never may touch a component the pixel probe already measures at
// >= 4.8. The absolute full-range max is dominated by 10-17:1 samples where neither
// side can trigger, so the gate is the decision band (probe < 6:1) plus two
// decision-consistency invariants:
//   - no false trigger   (probe >= 4.8 but model < 4.5  -> would darken a passing card)
//   - no missed trigger  (probe <  4.5 but model >= 4.5 -> would leave a failing card)
// The full-range max/min is recorded as information only.
// Only a product-enabled surface is judged: a disabled surface records its numbers but
// its status is not-enabled/not-applicable, and it can never be PASS.
const DECISION_BAND = 6
const TRIGGER = 4.5
const PASS_LINE = 4.8
const summary = {}
let failed = 0
const falseTriggers = []
const missedTriggers = []
for (const surface of SURFACES) {
  const all = rows.filter((row) => row.surface === surface)
  const band = all.filter((row) => row.probe < DECISION_BAND).map((row) => row.deviation).sort((left, right) => left - right)
  const full = all.map((row) => row.deviation).sort((left, right) => left - right)
  const surfaceFalse = all.filter((row) => row.probe >= PASS_LINE && row.model < TRIGGER)
  const surfaceMissed = all.filter((row) => row.probe < TRIGGER && row.model >= TRIGGER)
  falseTriggers.push(...surfaceFalse.map((row) => ({ ...row, surface })))
  missedTriggers.push(...surfaceMissed.map((row) => ({ ...row, surface })))
  const surfaceEnabled = enabled.has(surface)
  const applicable = band.length > 0
  const entry = {
    comparisons: all.length,
    band: band.length,
    bandMax: band.length === 0 ? null : round2(band[band.length - 1]),
    bandMedian: band.length === 0 ? null : round2(band[Math.floor(band.length / 2)]),
    fullMax: full.length === 0 ? null : round2(full[full.length - 1]),
    falseTriggers: surfaceFalse.length,
    missedTriggers: surfaceMissed.length,
    enabled: surfaceEnabled,
    applicable,
  }
  if (band.length > 0) {
    entry.bandMean = round2(band.reduce((acc, value) => acc + value, 0) / band.length)
  }
  if (surfaceEnabled === false) {
    // Measured and reported, never judged and never PASS. The product decides which
    // surfaces are enabled; the tool only checks the ones it actually ships.
    summary[surface] = { ...entry, status: applicable ? 'not-enabled' : 'not-applicable', pass: false }
    continue
  }
  if (applicable === false) {
    // An enabled surface with no decision-band sample cannot be cleared: FAIL.
    summary[surface] = { ...entry, status: 'fail', pass: false }
    failed += 1
    continue
  }
  const bandMax = band[band.length - 1]
  const bandMedian = band[Math.floor(band.length / 2)]
  const pass = bandMax <= MAX_DEVIATION && bandMedian <= MAX_MEDIAN && surfaceFalse.length === 0 && surfaceMissed.length === 0
  if (pass === false) failed += 1
  summary[surface] = { ...entry, status: pass === true ? 'pass' : 'fail', pass }
}

const all = rows.map((row) => row.deviation).sort((left, right) => left - right)
const bandAll = rows.filter((row) => row.probe < DECISION_BAND).map((row) => row.deviation).sort((left, right) => left - right)
const enabledFalseTriggers = falseTriggers.filter((row) => enabled.has(row.surface))
const enabledMissedTriggers = missedTriggers.filter((row) => enabled.has(row.surface))
const notEnabledSurfaces = SURFACES.filter((surface) => enabled.has(surface) === false)
const report = {
  generatedFrom: root,
  enabledSurfaces: [...enabledSurfaces],
  enabledSource,
  notEnabledSurfaces,
  gate: { decisionBand: DECISION_BAND, max: MAX_DEVIATION, median: MAX_MEDIAN, trigger: TRIGGER, passLine: PASS_LINE },
  total: rows.length,
  decisionBand: bandAll.length,
  bandMax: bandAll.length === 0 ? null : round2(bandAll[bandAll.length - 1]),
  bandMedian: bandAll.length === 0 ? null : round2(bandAll[Math.floor(bandAll.length / 2)]),
  fullMax: all.length === 0 ? null : round2(all[all.length - 1]),
  fullMedian: all.length === 0 ? null : round2(all[Math.floor(all.length / 2)]),
  surfaces: summary,
  passed: failed === 0 && enabledFalseTriggers.length === 0 && enabledMissedTriggers.length === 0,
  falseTriggers,
  missedTriggers,
  // Band rows over the deviation ceiling on a JUDGED surface: detail for a failing run.
  failures: rows.filter((row) => enabled.has(row.surface) && row.probe < DECISION_BAND && row.deviation > MAX_DEVIATION).slice(0, 20),
  rows,
  skipped,
}

console.log('component calibration: ' + rows.length + ' comparison(s) from ' + shots.length + ' shot(s)')
console.log('  enabled surfaces: ' + enabledSurfaces.join(', ') + '  (source: ' + enabledSource + ')' + (notEnabledSurfaces.length === 0 ? '' : '; not enabled: ' + notEnabledSurfaces.join(', ')))
console.log('  decision band (probe < ' + DECISION_BAND + ':1): ' + bandAll.length + ' sample(s), max ' + (report.bandMax === null ? '-' : report.bandMax.toFixed(2)) + ', median ' + (report.bandMedian === null ? '-' : report.bandMedian.toFixed(2)) + '  [gate]')
console.log('  full range: max ' + (report.fullMax === null ? '-' : report.fullMax.toFixed(2)) + ', median ' + (report.fullMedian === null ? '-' : report.fullMedian.toFixed(2)) + '  [information only]')
for (const surface of SURFACES) {
  const entry = summary[surface]
  const label = surface.padEnd(9)
  const badge = '[' + entry.status.toUpperCase().padEnd(14) + ']'
  console.log(
    '  ' + badge + ' ' + label +
      ' enabled=' + String(entry.enabled).padEnd(5) +
      ' applicable=' + String(entry.applicable).padEnd(5) +
      ' n=' + String(entry.comparisons).padStart(3) +
      '  band n=' + String(entry.band).padStart(3) +
      '  band max ' + (entry.bandMax === null ? '-' : entry.bandMax.toFixed(2)) +
      '  median ' + (entry.bandMedian === null ? '-' : entry.bandMedian.toFixed(2)) +
      '  full max ' + (entry.fullMax === null ? '-' : entry.fullMax.toFixed(2)) +
      '  falseTriggers ' + entry.falseTriggers +
      '  missedTriggers ' + entry.missedTriggers +
      (entry.enabled === false ? '  [not judged]' : entry.comparisons === 0 ? '  [no valid comparison]' : ''),
  )
}
const worst = rows.filter((row) => row.probe < DECISION_BAND).sort((left, right) => right.deviation - left.deviation).slice(0, 8)
for (const row of worst) {
  console.log(
    '  worst ' + row.surface.padEnd(9) + ' ' + String(row.deviation.toFixed(2)).padStart(5) +
      '  model ' + row.model.toFixed(2) + '  probe ' + row.probe.toFixed(2) +
      '  ' + row.shot + '  "' + String(row.text ?? '').slice(0, 24) + '"',
  )
}
for (const row of falseTriggers.slice(0, 10)) {
  console.log('  [FALSE TRIGGER] ' + row.surface + ' ' + row.shot + ' probe ' + row.probe + ' model ' + row.model)
}
for (const row of missedTriggers.slice(0, 10)) {
  console.log('  [MISSED TRIGGER] ' + row.surface + ' ' + row.shot + ' probe ' + row.probe + ' model ' + row.model)
}
if (skipped.length > 0) console.log('  skipped ' + skipped.length + ' rect(s) (see json)')
if (jsonPath !== null) {
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
  console.log('  json -> ' + jsonPath)
}
console.log(report.passed === true ? 'COMPONENT CALIBRATION: PASS' : 'COMPONENT CALIBRATION: FAIL')
process.exit(report.passed === true ? 0 : 1)
