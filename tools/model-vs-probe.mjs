// Model-vs-probe gate (v2.6.0): the number the plugin shows must be the number the
// screen shows.
//
// `tianlightSurfaces.snapshot()` predicts, for every zone the skin tints, the contrast a
// reader gets on screen (sidebar / workspace / panel ratios) and the skin reports those
// numbers. A model that only reads its own inputs can agree with itself while the
// rendered screenshot says something else. This probe is the only thing that stops the
// model from talking to itself: `tools/smoke-dsh.mjs` writes the snapshot next to the
// screenshots (`<dir>/surfaces-dom.json`, contract `tianlight-model-vs-probe v1`) and
// this tool measures the SAME rectangles in the PNG, then compares the two numbers.
//
//   model ratio  the plugin's own predicted screen contrast
//   probe ratio  the measured 2%-glyph-core / 55%-background WCAG contrast statistic
//                (`regionStats` in tools/png-probe.mjs, the statistic the readability
//                gate has always used)
//
// SCOPE (A9): the gate is on the two ZONES only — `model.zones.sidebar` and
// `model.zones.workspace`. The panel's number is displayed with a "≈" (it is not
// probe-verified in this round), so a panel comparison is INFORMATIONAL: it is printed as
// `[INFO]` and kept in the JSON report, but it never counts toward --min-compare, never
// turns a PASS into a FAIL, and never appears as a PASS/FAIL row. Only zone comparisons
// gate the release.
//
// Both sides must be real evidence: the model has to say the zone is available, the DOM
// has to have recorded a positive rect inside the viewport, and the screenshot region
// must not be flat (a single-colour block is a missing fixture, not a number). A zone
// whose luma stddev is below 0.01 or which has fewer than 400 pixels is INVALID and fails
// the gate, exactly like tools/contrast-probe.mjs. Missing screenshots, invalid regions
// and malformed entries are missing evidence, not a silent PASS.
//
//   node tools/model-vs-probe.mjs <screenshot-dir> [--json <file>] [--dom <file>]
//                                 [--tolerance 0.2] [--min-compare 6]
//
// Exit 0 requires at least --min-compare valid ZONE comparisons from at least 2 distinct
// shots that contributed a valid zone comparison, with every zone comparison inside the
// tolerance; anything else exits 1 and prints exactly why. Informational panel deviations
// never change the verdict. A missing/unparseable surfaces-dom.json is a hard FAIL, never
// a silent PASS. Usage errors exit 2.
//
// JSON report (`--json`): `comparisons[]` holds every row — `status` is pass/fail/invalid
// for the gated zones and `info` for the informational panel. `summary.zones` is the gate
// ledger and `summary.panel` the informational one; the top-level passed/failed/invalid/
// maxDeviation fields are the zone (gate) values, while top-level `comparisons` is the
// length of the whole `comparisons[]` array.
//
// Pure helpers are exported for `tools/test.mjs`:
//   compareRegion({ modelRatio, probeRatio, tolerance }) -> { deviation, pass }
//   rectToAbsolute(rect, viewport)                      -> { x, y, w, h } | null
// The CLI only runs when this file is the entry point (the `invokedDirectly` pattern of
// tools/png-probe.mjs), so importing the module in a test has no side effects.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodePng, pixelAt, regionStats, wcagLuminance } from './png-probe.mjs'

/** Gated zones. The panel is measured for information only (see the header): its number
 *  is displayed with a "≈", so it is not probe-verified in this round and never gates. */
const ZONE_REGIONS = ['sidebar', 'workspace']
/** A region whose luma standard deviation is below this is a flat block, not text. */
const FLAT_STDDEV = 0.01
/** A region needs at least this many pixels to carry a number. */
const MIN_PIXELS = 400
/** Slack for normalized float edges (0.18 + 0.82 is not always <= 1 in binary). */
const EDGE_EPSILON = 1e-9
const CONTRACT = 'tianlight-model-vs-probe v1'
const USAGE = 'usage: node tools/model-vs-probe.mjs <screenshot-dir> [--json <file>] [--dom <file>] [--tolerance 0.2] [--min-compare 6]'

/** Normalize a ratio/deviation to 6 decimals: probe and model numbers are 2-decimal
 *  contrast ratios, so anything past this is float noise and must not turn a boundary
 *  PASS into a FAIL. */
const round6 = (value) => Math.round(value * 1e6) / 1e6

/**
 * Pure comparison behind the gate: `deviation = |probe - modelRatio|`, PASS when it sits
 * inside `tolerance` (inclusive). The deviation is normalized to 6 decimals before the
 * comparison for the float-noise reason above. Non-finite input compares as FAIL; the
 * CLI validates first, so this only protects unit tests and malformed callers.
 */
export function compareRegion({ modelRatio, probeRatio, tolerance }) {
  const deviation = Math.abs(Number(probeRatio) - Number(modelRatio))
  const limit = Number(tolerance)
  if (Number.isFinite(deviation) === false || Number.isFinite(limit) === false) return { deviation, pass: false }
  const normalized = round6(deviation)
  return { deviation: normalized, pass: normalized <= limit + EDGE_EPSILON }
}

/**
 * Normalized viewport rect (each edge 0..1) -> absolute pixel rect. Returns null instead
 * of a number for anything the gate must not measure: missing fields, non-finite values,
 * a zero/negative size, or a rectangle not fully inside the viewport (a DOM rect can be
 * partially off-screen after a scroll, and a clamped partial rect is not the region the
 * model predicted).
 */
export function rectToAbsolute(rect, viewport) {
  if (rect === null || typeof rect !== 'object' || Array.isArray(rect)) return null
  if (viewport === null || typeof viewport !== 'object' || Array.isArray(viewport)) return null
  for (const value of [rect.x, rect.y, rect.w, rect.h, viewport.w, viewport.h]) {
    if (typeof value !== 'number' || Number.isFinite(value) === false) return null
  }
  if (viewport.w <= 0 || viewport.h <= 0 || rect.w <= 0 || rect.h <= 0) return null
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > 1 + EDGE_EPSILON || rect.y + rect.h > 1 + EDGE_EPSILON) return null
  return { x: rect.x * viewport.w, y: rect.y * viewport.h, w: rect.w * viewport.w, h: rect.h * viewport.h }
}

/** A snapshot number: real numbers win, numeric strings are tolerated for robustness. */
function numberOrNull(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** A usable `{w,h}` viewport, else null (the PNG size is the fallback). */
function viewportOrNull(viewport) {
  if (viewport === null || typeof viewport !== 'object' || Array.isArray(viewport)) return null
  const w = numberOrNull(viewport.w)
  const h = numberOrNull(viewport.h)
  return w !== null && h !== null && w > 0 && h > 0 ? { w, h } : null
}

/** The normalized rect exactly as recorded, for the JSON report; null when unusable. */
function rectRecord(rect) {
  if (rect === null || typeof rect !== 'object' || Array.isArray(rect)) return null
  const fields = [rect.x, rect.y, rect.w, rect.h]
  if (fields.every((value) => typeof value === 'number' && Number.isFinite(value)) === false) return null
  return { x: rect.x, y: rect.y, w: rect.w, h: rect.h }
}

/** Luma mean / stddev / pixel count over a region: the flatness evidence. The bounds are
 *  the same as tools/contrast-probe.mjs (FLAT_STDDEV / MIN_PIXELS), so a region that is
 *  INVALID there is INVALID here too. */
function lumaStats(image, rect) {
  const x0 = Math.max(0, Math.floor(rect.x))
  const y0 = Math.max(0, Math.floor(rect.y))
  const x1 = Math.min(image.width, Math.floor(rect.x + rect.w))
  const y1 = Math.min(image.height, Math.floor(rect.y + rect.h))
  let sum = 0
  let sumSq = 0
  let count = 0
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const value = wcagLuminance(pixelAt(image, x, y))
      sum += value
      sumSq += value * value
      count += 1
    }
  }
  if (count === 0) return { pixels: 0, mean: 0, stddev: 0 }
  const mean = sum / count
  return { pixels: count, mean, stddev: Math.sqrt(Math.max(0, sumSq / count - mean * mean)) }
}

// ---- CLI -------------------------------------------------------------------
function main() {
  const argv = process.argv.slice(2)
  const options = { root: null, json: null, dom: null, tolerance: 0.2, minCompare: 6 }
  const usage = (message) => {
    if (message !== undefined) console.error('model-vs-probe: ' + message)
    console.error(USAGE)
    return 2
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      console.log(USAGE)
      return 0
    }
    if (arg.startsWith('--')) {
      const equals = arg.indexOf('=')
      const name = equals >= 0 ? arg.slice(0, equals) : arg
      const value = equals >= 0 ? arg.slice(equals + 1) : argv[index + 1]
      if (name !== '--json' && name !== '--dom' && name !== '--tolerance' && name !== '--min-compare') {
        return usage('unknown option ' + name)
      }
      if (value === undefined) return usage('missing value for ' + name)
      if (equals < 0) index += 1
      if (name === '--json') {
        options.json = value
        continue
      }
      if (name === '--dom') {
        options.dom = value
        continue
      }
      if (name === '--tolerance') {
        const tolerance = Number(value)
        if (Number.isFinite(tolerance) === false || tolerance < 0) return usage('--tolerance needs a finite number >= 0')
        options.tolerance = tolerance
        continue
      }
      const minCompare = Number(value)
      if (Number.isInteger(minCompare) === false || minCompare < 0) return usage('--min-compare needs an integer >= 0')
      options.minCompare = minCompare
      continue
    }
    if (options.root !== null) return usage('unexpected extra argument ' + arg)
    options.root = arg
  }
  if (options.root === null || options.root === '') return usage('a screenshot directory is required')

  const tolerance = options.tolerance
  const minCompare = options.minCompare
  const domPath = options.dom ?? join(options.root, 'surfaces-dom.json')

  // 1. The model snapshot is mandatory: no snapshot means the gate has nothing to check.
  //    A missing file must never read as "no mismatches".
  let dom
  try {
    // Strip a UTF-8 BOM: a snapshot edited by hand in PowerShell is still the same JSON.
    dom = JSON.parse(readFileSync(domPath, 'utf8').replace(/^\uFEFF/, ''))
  } catch (error) {
    console.log('MODEL VS PROBE: FAIL')
    const code = error !== null && typeof error === 'object' ? error.code : undefined
    if (code === 'ENOENT') {
      console.error('  ' + domPath + ' is missing (run the screenshot lab that writes surfaces-dom.json first)')
    } else {
      console.error('  cannot read/parse ' + domPath + ': ' + (error instanceof Error ? error.message : String(error)))
    }
    return 1
  }
  if (dom === null || typeof dom !== 'object' || Array.isArray(dom) || Array.isArray(dom.shots) === false) {
    console.log('MODEL VS PROBE: FAIL')
    console.error('  ' + domPath + ' is not a ' + CONTRACT + ' file (no "shots" array)')
    return 1
  }
  if (dom.contract !== undefined && dom.contract !== CONTRACT) {
    console.log('note: unexpected contract ' + JSON.stringify(dom.contract) + ' (expected "' + CONTRACT + '")')
  }

  const comparisons = []
  const comparedShots = new Set()
  const deviationFailures = []
  const invalidDetails = []
  const missingDetails = []
  const structuralFailures = []
  const imageCache = new Map()
  let shotsRead = 0
  let passed = 0
  let failed = 0
  let invalid = 0
  let missing = 0
  let maxDeviation = 0
  // Informational panel ledger: reported, never part of the gate.
  let panelComparisons = 0
  let panelMaxDeviation = 0

  const invalidRegion = (counts, shotName, scheme, region, reason, rect) => {
    invalid += 1
    counts.invalid += 1
    invalidDetails.push({ shot: shotName, region, reason })
    comparisons.push({ shot: shotName, scheme, region, model: null, probe: null, deviation: null, status: 'invalid', rect: rectRecord(rect) })
    console.log('[INVALID] ' + shotName + ' ' + region + '  ->  ' + reason)
  }

  const analyzeShot = (rawShot, shotIndex) => {
    if (rawShot === null || typeof rawShot !== 'object' || Array.isArray(rawShot) || typeof rawShot.shot !== 'string' || rawShot.shot.trim() === '') {
      structuralFailures.push('shot[' + shotIndex + '] has no usable "shot" name')
      console.log('[INVALID] shot[' + shotIndex + ']  ->  malformed entry (no usable "shot" name)')
      return
    }
    const shotName = rawShot.shot.trim().replace(/\.png$/i, '')
    const scheme = rawShot.scheme === 'light' || rawShot.scheme === 'dark' ? rawShot.scheme : null
    const model = rawShot.model !== null && typeof rawShot.model === 'object' && Array.isArray(rawShot.model) === false ? rawShot.model : null
    const rects = rawShot.rects !== null && typeof rawShot.rects === 'object' && Array.isArray(rawShot.rects) === false ? rawShot.rects : {}
    const file = join(options.root, shotName + '.png')

    // 2. One decode per screenshot (the cache also covers duplicate shot entries).
    let image = imageCache.get(file)
    if (image === undefined) {
      if (existsSync(file) === false) {
        missing += 1
        missingDetails.push(shotName)
        console.log('[MISSING] ' + shotName + '  ->  ' + file + ' does not exist')
        return
      }
      try {
        image = decodePng(readFileSync(file))
      } catch (error) {
        missing += 1
        missingDetails.push(shotName + ' (unreadable PNG)')
        console.log('[MISSING] ' + shotName + '  ->  ' + (error instanceof Error ? error.message : String(error)))
        return
      }
      imageCache.set(file, image)
    }

    const viewport = viewportOrNull(rawShot.viewport) ?? { w: image.width, h: image.height }
    const imageViewport = { w: image.width, h: image.height }
    const counts = { passed: 0, failed: 0, invalid: 0, info: 0, skipped: 0 }
    console.log(shotName + ' (' + image.width + 'x' + image.height + ', ' + (scheme ?? 'no scheme') + ')')
    if (model === null) console.log('  model snapshot is null; nothing to compare')

    // 3a. The gated zones: what the plugin claims vs what the pixels say.
    for (const region of ZONE_REGIONS) {
      const rect = rects[region]
      const hasRect = rect !== null && rect !== undefined
      let modelRatio = null
      let skipReason = null
      let claimProblem = null

      const zones = model !== null && model.zones !== null && typeof model.zones === 'object' && Array.isArray(model.zones) === false ? model.zones : null
      const zone = zones === null ? null : zones[region]
      // v2.6.0 A9：模型的文字块读数（zone.textBlock）保留在快照里，供离线分析；
      // 闸门仍用整区域矩形（与历史证据、指令的「同一矩形」口径一致）。
      const blockInfo = null
      if (zone === null || zone === undefined || typeof zone !== 'object' || Array.isArray(zone) || zone.available !== true) {
        skipReason = 'model zone is not available'
      } else {
        const ratio = blockInfo !== null ? blockInfo.ratio : numberOrNull(zone.ratio)
        if (ratio === null || ratio <= 0) claimProblem = 'model says available but ratio is not a positive number'
        else modelRatio = ratio
        if (claimProblem === null && blockInfo === null && hasRect === false) claimProblem = 'model says available but rects.' + region + ' is missing'
      }
      const targetRect = blockInfo !== null ? blockInfo.rect : rect
      const rectSource = blockInfo !== null ? 'textBlock' : 'zone'

      if (skipReason !== null) {
        counts.skipped += 1
        console.log('  [SKIP] ' + shotName + ' ' + region + '  ->  ' + skipReason)
        continue
      }
      if (claimProblem !== null) {
        invalidRegion(counts, shotName, scheme, region, claimProblem, rect)
        continue
      }
      if (scheme === null) {
        invalidRegion(counts, shotName, scheme, region, 'shot has no light/dark scheme, the 2%/55% clusters are undefined', rect)
        continue
      }
      // The rect has to be positive and fully inside the viewport the DOM recorded.
      if (rectToAbsolute(targetRect, viewport) === null) {
        invalidRegion(counts, shotName, scheme, region, 'rect is not a positive rectangle inside the viewport', targetRect)
        continue
      }
      // The screenshot is the screen: map the normalized rect onto the actual pixels
      // (a DPR-scaled capture would otherwise measure the wrong area).
      const measured = rectToAbsolute(targetRect, imageViewport)
      if (measured === null) {
        invalidRegion(counts, shotName, scheme, region, 'rect does not map onto the screenshot', targetRect)
        continue
      }
      let stats = null
      try {
        stats = regionStats(image, measured, scheme)
      } catch {
        stats = null
      }
      const luma = lumaStats(image, measured)
      if (stats === null) {
        invalidRegion(counts, shotName, scheme, region, 'empty region (nothing was rendered there)', targetRect)
        continue
      }
      if (luma.pixels < MIN_PIXELS || luma.stddev < FLAT_STDDEV) {
        invalidRegion(counts, shotName, scheme, region, 'flat region: ' + luma.pixels + ' px, luma stddev ' + luma.stddev.toFixed(4) + ' (a missing fixture is not a number)', targetRect)
        continue
      }

      const comparison = compareRegion({ modelRatio, probeRatio: stats.contrast, tolerance })
      comparisons.push({
        shot: shotName,
        scheme,
        region,
        model: round6(modelRatio),
        probe: round6(stats.contrast),
        deviation: comparison.deviation,
        status: comparison.pass ? 'pass' : 'fail',
        rect: rectRecord(targetRect),
        rectSource,
      })
      if (comparison.pass) {
        passed += 1
        counts.passed += 1
      } else {
        failed += 1
        counts.failed += 1
        deviationFailures.push({ shot: shotName, region, deviation: comparison.deviation })
      }
      if (Number.isFinite(comparison.deviation)) maxDeviation = Math.max(maxDeviation, comparison.deviation)
      console.log(
        '[' +
          (comparison.pass ? 'PASS' : 'FAIL') +
          '] ' +
          shotName +
          ' ' +
          region +
          ' model=' +
          modelRatio.toFixed(2) +
          ' probe=' +
          stats.contrast.toFixed(2) +
          ' dev=' +
          comparison.deviation.toFixed(2),
      )
    }

    // 3b. The informational panel: measured and reported, never gated. Its number is
    //     displayed with a "≈" (not probe-verified in this round), so a panel deviation
    //     must not fail the release and must not count as coverage. A panel whose
    //     region cannot be measured is skipped like any other missing evidence.
    const panelRect = rects.panel
    const hasPanelRect = panelRect !== null && panelRect !== undefined
    const panel = model !== null && model.panel !== null && typeof model.panel === 'object' && Array.isArray(model.panel) === false ? model.panel : null
    const panelRatio = panel === null ? null : numberOrNull(panel.ratio)
    const skipPanel = (reason) => {
      counts.skipped += 1
      console.log('  [SKIP] ' + shotName + ' panel  ->  ' + reason + '  (informational)')
    }
    if (hasPanelRect === false) {
      skipPanel('no rect recorded')
    } else if (panelRatio === null || panelRatio <= 0) {
      skipPanel('model.panel.ratio is not positive')
    } else if (scheme === null) {
      skipPanel('shot has no light/dark scheme')
    } else if (rectToAbsolute(panelRect, viewport) === null) {
      skipPanel('rect is not a positive rectangle inside the viewport')
    } else {
      const panelMeasured = rectToAbsolute(panelRect, imageViewport)
      let panelStats = null
      try {
        panelStats = regionStats(image, panelMeasured, scheme)
      } catch {
        panelStats = null
      }
      const panelLuma = lumaStats(image, panelMeasured)
      if (panelStats === null) {
        skipPanel('empty region (nothing was rendered there)')
      } else if (panelLuma.pixels < MIN_PIXELS || panelLuma.stddev < FLAT_STDDEV) {
        skipPanel('flat region: ' + panelLuma.pixels + ' px, luma stddev ' + panelLuma.stddev.toFixed(4))
      } else {
        const panelComparison = compareRegion({ modelRatio: panelRatio, probeRatio: panelStats.contrast, tolerance })
        comparisons.push({
          shot: shotName,
          scheme,
          region: 'panel',
          model: round6(panelRatio),
          probe: round6(panelStats.contrast),
          deviation: panelComparison.deviation,
          status: 'info',
          rect: rectRecord(panelRect),
        })
        panelComparisons += 1
        counts.info += 1
        if (Number.isFinite(panelComparison.deviation)) panelMaxDeviation = Math.max(panelMaxDeviation, panelComparison.deviation)
        console.log('[INFO] ' + shotName + ' panel model=' + panelRatio.toFixed(2) + ' probe=' + panelStats.contrast.toFixed(2) + ' dev=' + panelComparison.deviation.toFixed(2))
      }
    }

    // A shot only counts for coverage when at least one ZONE comparison produced a number;
    // unavailable zones, invalid zones and the informational panel cannot pad the
    // distinct-shot count.
    if (counts.passed + counts.failed > 0) comparedShots.add(shotName)
    console.log(
      '  shot summary: ' +
        (counts.passed + counts.failed) +
        ' zone compared (' +
        counts.passed +
        ' pass, ' +
        counts.failed +
        ' fail), ' +
        counts.invalid +
        ' invalid, ' +
        counts.info +
        ' panel info, ' +
        counts.skipped +
        ' skipped',
    )
  }

  dom.shots.forEach((rawShot, shotIndex) => {
    shotsRead += 1
    try {
      analyzeShot(rawShot, shotIndex)
    } catch (error) {
      // A malformed entry is reported, never thrown out of the probe.
      const message = error instanceof Error ? error.message : String(error)
      structuralFailures.push('shot[' + shotIndex + '] threw: ' + message)
      console.log('[INVALID] shot[' + shotIndex + ']  ->  ' + message)
    }
  })

  // 4. Coverage: a number is only evidence when enough independent ZONE comparisons
  //    measured something. Informational panel rows cannot satisfy it.
  const validZoneCount = passed + failed
  const zoneComparisons = passed + failed + invalid
  const distinctShots = comparedShots.size
  const reasons = []
  if (missing > 0) reasons.push('missing screenshots: ' + missingDetails.join(', '))
  if (invalid > 0) reasons.push('invalid regions: ' + invalidDetails.map((item) => item.shot + ' ' + item.region + ' (' + item.reason + ')').join(', '))
  if (failed > 0) reasons.push('deviations: ' + deviationFailures.map((item) => item.shot + ' ' + item.region + ' dev ' + item.deviation.toFixed(2)).join(', ') + '  (tolerance ' + tolerance.toFixed(2) + ')')
  if (validZoneCount < minCompare) reasons.push('coverage: ' + validZoneCount + ' valid zone comparison(s), need at least ' + minCompare + ' (--min-compare)')
  if (distinctShots < 2) reasons.push('coverage: ' + distinctShots + ' distinct shot(s) with a valid zone comparison, need at least 2')
  if (structuralFailures.length > 0) reasons.push('malformed entries: ' + structuralFailures.join(', '))

  // 5. Machine-readable report (only when asked; the tool writes nothing else).
  if (options.json !== null) {
    const report = {
      generatedFrom: options.root,
      tolerance,
      comparisons,
      summary: {
        shots: shotsRead,
        comparisons: comparisons.length,
        passed,
        failed,
        invalid,
        missing,
        maxDeviation: round6(maxDeviation),
        zones: { comparisons: zoneComparisons, passed, failed, invalid, maxDeviation: round6(maxDeviation) },
        panel: { comparisons: panelComparisons, maxDeviation: round6(panelMaxDeviation) },
      },
    }
    try {
      writeFileSync(options.json, JSON.stringify(report, null, 2) + '\n', 'utf8')
    } catch (error) {
      reasons.push('cannot write --json ' + options.json + ': ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  // 6. Verdict.
  console.log('')
  console.log('MODEL VS PROBE  (tolerance ' + tolerance.toFixed(2) + ', min-compare ' + minCompare + ', zone shots >= 2)')
  console.log('  dom             ' + domPath)
  console.log('  shots read      ' + shotsRead)
  console.log('  comparisons     ' + comparisons.length + '  (zone ' + zoneComparisons + ': pass ' + passed + ', fail ' + failed + ', invalid ' + invalid + '; panel info ' + panelComparisons + ')')
  console.log('  distinct shots  ' + distinctShots + '  (shots with a valid zone comparison)')
  console.log('  missing PNG     ' + missing)
  console.log('  zone max dev    ' + maxDeviation.toFixed(2) + '  (gate, tolerance ' + tolerance.toFixed(2) + ')')
  console.log('  panel info max  ' + panelMaxDeviation.toFixed(2) + '  (informational, not gated)')
  console.log('')
  if (reasons.length === 0) {
    console.log('MODEL VS PROBE: PASS')
    return 0
  }
  console.log('MODEL VS PROBE: FAIL')
  for (const reason of reasons) console.log('  ' + reason)
  return 1
}

const invokedDirectly = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolvePath(process.argv[1])
if (invokedDirectly) process.exitCode = main()
