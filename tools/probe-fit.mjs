// Fit the two glyph-shape constants of the skin's "probe pixel-cluster emulation".
//
// v2.6.0 strict acceptance: the contrast the skin reports for each tinted zone must be
// the contrast the pixel probe measures on the same screenshot rectangle. The skin no
// longer reports an ideal-ink ratio; it emulates the probe's own statistic by putting
// the zone's background pixels and its painted glyph pixels into ONE luminance
// distribution and taking the same clusters the probe takes:
//
//   text        dark theme: brightest 2%        light theme: darkest 2%
//   background  dark theme: darkest 55%         light theme: brightest 55%
//   ratio       WCAG contrast of the two cluster means
//
// The background side is measured from the wallpaper + veil samples the skin already
// has; the glyph side needs two SHAPE constants that cannot be measured directly:
//
//   coverage      fraction of a text glyph's em-square that actually paints
//   coreFraction  share of those pixels that reach the full ink colour (the rest are
//                 antialiased edges blended towards the background)
//
// This tool recovers the pair that makes the emulation agree with the real probe. It
// re-runs the emulation offline from the diagnostics the skin writes per shot
// (<sessionDir>/surfaces-dom.json, contract `tianlight-model-vs-probe v1`):
//
//   model.zones[region].diagnostics = {
//     rectArea,                       // clipped zone area, CSS px^2
//     alpha, fill: { r, g, b },       // zone underlay actually applied
//     probeTextLuma, probeBgLuma,     // the skin's own emulated cluster means
//     textFraction,
//     bins: { counts[256], r[256], g[256], b[256] },  // veiled wallpaper samples (per-bin
//                                     // COUNT and channel SUMS, BEFORE the zone underlay)
//     textEntries: [{ luma, areaEm }] // per painted glyph colour: WCAG luminance and
//                                     // Sigma(font-size^2 * chars)
//   }
//
// and compares the re-run number against `regionStats()` on the same PNG rectangle
// (tools/png-probe.mjs) — the statistic tools/model-vs-probe.mjs gates on.
//
// This is an ANALYSIS tool, not a gate: a successful analysis exits 0 even when no
// grid pair reaches the 0.2 tolerance. Usage errors exit 2. A surfaces-dom.json that
// has no diagnostics (an older build) is not an analysis and exits 1 with the reason.
//
//   node tools/probe-fit.mjs <sessionDir> [--json <out.json>]
//     [--coverage-min 0.12] [--coverage-max 0.50] [--coverage-step 0.01]
//     [--core-min 0.10] [--core-max 0.90] [--core-step 0.05]
//
// `simulate(diagnostics, scheme, coverage, coreFraction)` is exported pure (no I/O, no
// clock) for tools/test.mjs; the CLI only runs when this file is the entry point.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodePng, pixelAt, regionStats, wcagLuminance } from './png-probe.mjs'

/** Snapshot contract this tool understands (tools/smoke-dsh.mjs writes it). */
const CONTRACT = 'tianlight-model-vs-probe v1'
/** The model-vs-probe gate tolerance; "fails" means a row outside it. */
const TOLERANCE = 0.2
/** Same flat-region limits as tools/model-vs-probe.mjs and tools/contrast-probe.mjs. */
const FLAT_STDDEV = 0.01
const MIN_PIXELS = 400
/** The probe's clusters: extreme 2% text, opposite 55% background. */
const PROBE_TEXT_SHARE = 0.02
const PROBE_BACKGROUND_SHARE = 0.55
/** Histogram width of the diagnostics contract (and of the probe emulation). */
const BINS = 256
/** Slack for normalized float edges / float-noise tie-breaks. */
const EDGE_EPSILON = 1e-9
/** How many of the worst rows the console report shows. */
const WORST_ROWS = 12
/** Safety cap: rows x pairs x 256 bins must stay a coffee-break, not a day. */
const MAX_PAIRS = 20000
const DEFAULT_GRID = Object.freeze({
  coverageMin: 0.12,
  coverageMax: 0.5,
  coverageStep: 0.01,
  coreMin: 0.1,
  coreMax: 0.9,
  coreStep: 0.05,
})
const USAGE =
  'usage: node tools/probe-fit.mjs <sessionDir> [--json <out.json>] [--coverage-min 0.12] [--coverage-max 0.50] ' +
  '[--coverage-step 0.01] [--core-min 0.10] [--core-max 0.90] [--core-step 0.05]'

/** Normalize a ratio/deviation to 6 decimals (float noise must not decide a tie). */
const round6 = (value) => Math.round(value * 1e6) / 1e6
const clamp01 = (value) => Math.min(1, Math.max(0, value))
const finite = (value) => typeof value === 'number' && Number.isFinite(value)

/** A snapshot number: real numbers win, numeric strings are tolerated for robustness. */
function numberOrNull(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** Median of a number list (average of the two middles for an even count). */
function median(values) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** Deviation ledger for one constant pair or one baseline: max/mean/p50/fails. */
function summariseDeviations(deviations) {
  if (deviations.length === 0) return { rows: 0, maxDev: 0, meanDev: 0, p50Dev: 0, fails: 0 }
  let maxDev = 0
  let sum = 0
  let fails = 0
  for (const deviation of deviations) {
    if (deviation > maxDev) maxDev = deviation
    sum += deviation
    if (deviation > TOLERANCE + EDGE_EPSILON) fails += 1
  }
  return { rows: deviations.length, maxDev, meanDev: sum / deviations.length, p50Dev: median(deviations), fails }
}

/**
 * Normalized viewport rect (each edge 0..1) -> absolute pixel rect. A local copy of
 * the same helper in tools/model-vs-probe.mjs (kept here so this tool stays a leaf):
 * returns null for missing fields, non-finite values, a zero/negative size, or a
 * rectangle not fully inside the viewport.
 */
function rectToAbsolute(rect, viewport) {
  if (rect === null || typeof rect !== 'object' || Array.isArray(rect)) return null
  if (viewport === null || typeof viewport !== 'object' || Array.isArray(viewport)) return null
  for (const value of [rect.x, rect.y, rect.w, rect.h, viewport.w, viewport.h]) {
    if (typeof value !== 'number' || Number.isFinite(value) === false) return null
  }
  if (viewport.w <= 0 || viewport.h <= 0 || rect.w <= 0 || rect.h <= 0) return null
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > 1 + EDGE_EPSILON || rect.y + rect.h > 1 + EDGE_EPSILON) return null
  return { x: rect.x * viewport.w, y: rect.y * viewport.h, w: rect.w * viewport.w, h: rect.h * viewport.h }
}

/** A usable `{w,h}` viewport, else null (the PNG size is the fallback). */
function viewportOrNull(viewport) {
  if (viewport === null || typeof viewport !== 'object' || Array.isArray(viewport)) return null
  const w = numberOrNull(viewport.w)
  const h = numberOrNull(viewport.h)
  return w !== null && h !== null && w > 0 && h > 0 ? { w, h } : null
}

/** Luma mean / stddev / pixel count over a region: the flat-block evidence. */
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

/**
 * Validate one `diagnostics` object from surfaces-dom.json and return the plain data
 * the simulation needs (`{ diag }`) or a human-readable reason (`{ error }`). Entries
 * the skin's own emulation would skip (non-finite luminance, non-positive areaEm) are
 * skipped here too, never invented.
 */
function sanitizeDiagnostics(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'diagnostics is not an object' }
  const rectArea = numberOrNull(raw.rectArea)
  if (rectArea === null || rectArea <= 0) return { error: 'diagnostics.rectArea is not a positive number' }
  const alpha = numberOrNull(raw.alpha)
  if (alpha === null) return { error: 'diagnostics.alpha is not a number' }
  const fill = raw.fill
  if (fill === null || typeof fill !== 'object' || Array.isArray(fill)) return { error: 'diagnostics.fill is not an object' }
  const fillR = numberOrNull(fill.r)
  const fillG = numberOrNull(fill.g)
  const fillB = numberOrNull(fill.b)
  if (fillR === null || fillG === null || fillB === null) return { error: 'diagnostics.fill is not a finite {r,g,b}' }
  const bins = raw.bins
  if (bins === null || typeof bins !== 'object' || Array.isArray(bins)) return { error: 'diagnostics.bins is not an object' }
  const channels = { counts: null, r: null, g: null, b: null }
  for (const name of ['counts', 'r', 'g', 'b']) {
    const list = bins[name]
    if (Array.isArray(list) === false || list.length !== BINS) {
      return { error: 'diagnostics.bins.' + name + ' is not a ' + BINS + '-long array' }
    }
    for (let bin = 0; bin < BINS; bin += 1) {
      if (typeof list[bin] !== 'number' || Number.isFinite(list[bin]) === false) {
        return { error: 'diagnostics.bins.' + name + '[' + bin + '] is not finite' }
      }
    }
    channels[name] = list
  }
  let sampleTotal = 0
  for (let bin = 0; bin < BINS; bin += 1) {
    if (channels.counts[bin] < 0) return { error: 'diagnostics.bins.counts[' + bin + '] is negative' }
    sampleTotal += channels.counts[bin]
  }
  if (sampleTotal <= 0) return { error: 'diagnostics.bins.counts sums to zero (no background samples)' }
  if (Array.isArray(raw.textEntries) === false) return { error: 'diagnostics.textEntries is not an array' }
  const textEntries = []
  for (const entry of raw.textEntries) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue
    const luma = numberOrNull(entry.luma)
    const areaEm = numberOrNull(entry.areaEm)
    // Same skips as surfacesProbeEmulation(): bad luminance / non-positive area is not ink.
    if (luma === null || luma < 0 || luma > 1 || areaEm === null || areaEm <= 0) continue
    textEntries.push({ luma, areaEm })
  }
  return { diag: { rectArea, alpha, fill: { r: fillR, g: fillG, b: fillB }, bins: channels, textEntries } }
}

/** Per-diagnostics precomputation. Keyed by identity; the result is never mutated. */
const SIMULATION_CACHE = new WeakMap()

/**
 * The parts of the simulation that do not depend on the two shape constants: for every
 * histogram bin, the (count, luminance-after-zone-underlay) pair, plus the glyph area
 * total. The probe emulation recomputes exactly these values from the same inputs.
 */
function prepareSimulation(diag) {
  const cached = SIMULATION_CACHE.get(diag)
  if (cached !== undefined) return cached
  const alpha = clamp01(Number.isFinite(Number(diag.alpha)) ? Number(diag.alpha) : 0)
  const fill = diag.fill
  const countsRaw = diag.bins.counts
  const redRaw = diag.bins.r
  const greenRaw = diag.bins.g
  const blueRaw = diag.bins.b
  const binCounts = new Float64Array(BINS)
  const binLumas = new Float64Array(BINS)
  let sampleTotal = 0
  for (let bin = 0; bin < BINS; bin += 1) {
    const count = Number(countsRaw[bin])
    if (!(count > 0)) continue
    const meanR = Number(redRaw[bin]) / count
    const meanG = Number(greenRaw[bin]) / count
    const meanB = Number(blueRaw[bin]) / count
    // Zone underlay (fill at the applied alpha) over the veiled wallpaper sample.
    const composite = {
      r: fill.r * alpha + meanR * (1 - alpha),
      g: fill.g * alpha + meanG * (1 - alpha),
      b: fill.b * alpha + meanB * (1 - alpha),
    }
    binCounts[bin] = count
    binLumas[bin] = wcagLuminance(composite)
    sampleTotal += count
  }
  let areaEmTotal = 0
  for (const entry of diag.textEntries) areaEmTotal += entry.areaEm
  const prepared = {
    rectArea: Math.max(1, Number(diag.rectArea) || 1),
    sampleTotal,
    binCounts,
    binLumas,
    textEntries: diag.textEntries,
    areaEmTotal,
  }
  SIMULATION_CACHE.set(diag, prepared)
  return prepared
}

/**
 * Re-run the skin's probe pixel-cluster emulation with candidate glyph constants.
 * Pure: identical inputs always produce the identical result, no I/O, no clock, no
 * shared mutable state (the WeakMap is a cache of an input-only derivation).
 *
 *   text        extreme 2%: dark -> brightest, light -> darkest
 *   background  opposite 55%: dark -> darkest, light -> brightest
 *   ratio       (max + 0.05) / (min + 0.05) of the two weighted means
 *
 * @param {object} diag sanitized diagnostics (`bins`, `textEntries`, `fill`, `alpha`, `rectArea`)
 * @param {'light'|'dark'} scheme
 * @param {number} coverage fraction of the glyph em-square that paints
 * @param {number} coreFraction share of the painted pixels at the full ink colour
 * @returns {{ratio:number, textLuminance:number, backgroundLuminance:number, textFraction:number, glyphPixels:number}}
 */
export function simulate(diag, scheme, coverage, coreFraction) {
  if (scheme !== 'light' && scheme !== 'dark') throw new Error("scheme must be 'light' or 'dark'")
  if (diag === null || typeof diag !== 'object') throw new Error('diagnostics must be an object')
  if (diag.bins === null || typeof diag.bins !== 'object' || Array.isArray(diag.bins.counts) === false) {
    throw new Error('diagnostics.bins.counts is missing')
  }
  if (diag.bins.counts.length !== BINS) throw new Error('diagnostics.bins.counts must have ' + BINS + ' bins')
  const prepared = prepareSimulation(diag)
  const dark = scheme === 'dark'
  const rectArea = prepared.rectArea
  const coverageValue = Number(coverage)
  const coreValue = Number(coreFraction)

  const counts = new Float64Array(BINS)
  const lumas = new Float64Array(BINS)
  const addPixel = (luminance, count) => {
    if (!(count > 0)) return
    const value = Number.isFinite(luminance) ? luminance : 0
    const bin = Math.min(BINS - 1, Math.max(0, Math.floor(clamp01(value) * BINS)))
    counts[bin] += count
    lumas[bin] += count * value
  }

  // 1. Background pixels: the sampled histogram scaled up to the zone's background
  //    area, with the zone underlay composited (precomputed per bin in prepareSimulation).
  let textPixelsRaw = prepared.areaEmTotal * coverageValue
  const textFraction = Math.min(0.9, textPixelsRaw / rectArea)
  const textPixels = textFraction * rectArea
  const backgroundPixels = Math.max(1, rectArea - textPixels)
  const scale = prepared.sampleTotal > 0 ? backgroundPixels / prepared.sampleTotal : 0
  let backgroundLuminanceSum = 0
  let backgroundPixelCount = 0
  if (scale > 0) {
    for (let bin = 0; bin < BINS; bin += 1) {
      const binCount = prepared.binCounts[bin]
      if (!(binCount > 0)) continue
      const luminance = prepared.binLumas[bin]
      const pixelCount = binCount * scale
      addPixel(luminance, pixelCount)
      backgroundLuminanceSum += luminance * pixelCount
      backgroundPixelCount += pixelCount
    }
  }
  const backgroundLuminance = backgroundPixelCount > 0 ? backgroundLuminanceSum / backgroundPixelCount : 0

  // 2. Glyph pixels: full-coverage cores at the ink luminance, antialiased edges spread
  //    evenly between the ink and the background mean (the probe's 2% slice sees both).
  for (const entry of prepared.textEntries) {
    const pixels = entry.areaEm * coverageValue
    if (!(pixels > 0)) continue
    const core = pixels * coreValue
    const edges = pixels - core
    addPixel(entry.luma, core)
    for (let step = 1; step <= 8; step += 1) {
      addPixel(entry.luma + (backgroundLuminance - entry.luma) * (step / 9), edges / 8)
    }
  }

  // 3. The probe's clusters on the merged distribution: take from one end of the
  //    luminance histogram until the requested share of the ZONE's pixels is covered.
  const sliceLuminance = (fromTop, share) => {
    let wanted = Math.max(1, Math.round(rectArea * share))
    let sum = 0
    let taken = 0
    for (let step = 0; step < BINS && wanted > 0; step += 1) {
      const bin = fromTop === true ? BINS - 1 - step : step
      const available = counts[bin]
      if (!(available > 0)) continue
      const use = Math.min(available, wanted)
      sum += (lumas[bin] / available) * use
      wanted -= use
      taken += use
    }
    return taken > 0 ? sum / taken : 0
  }
  const textLuminance = sliceLuminance(dark, PROBE_TEXT_SHARE)
  const backgroundSliceLuminance = dark
    ? sliceLuminance(false, PROBE_BACKGROUND_SHARE)
    : sliceLuminance(true, PROBE_BACKGROUND_SHARE)
  const high = Math.max(textLuminance, backgroundSliceLuminance)
  const low = Math.min(textLuminance, backgroundSliceLuminance)
  return {
    ratio: (high + 0.05) / (low + 0.05),
    textLuminance,
    backgroundLuminance: backgroundSliceLuminance,
    textFraction,
    glyphPixels: textPixels,
  }
}

/** Inclusive numeric grid with float-noise-free constant values. */
function gridValues(min, max, step) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step) || step <= 0) return []
  const values = []
  const count = Math.floor((max - min) / step + 1e-9)
  for (let index = 0; index <= count; index += 1) values.push(Number((min + index * step).toFixed(10)))
  return values
}

/** Primary objective: maxDev; tie-break: meanDev. */
function isBetterCandidate(candidate, incumbent) {
  if (candidate.maxDev < incumbent.maxDev - EDGE_EPSILON) return true
  if (Math.abs(candidate.maxDev - incumbent.maxDev) <= EDGE_EPSILON && candidate.meanDev < incumbent.meanDev - EDGE_EPSILON) {
    return true
  }
  return false
}

/** Simulate one constant pair over a row list and return per-row + aggregate deviations. */
function evaluatePair(rows, coverage, coreFraction) {
  const results = rows.map((row) => {
    const simulated = simulate(row.diag, row.scheme, coverage, coreFraction)
    return { row, predicted: simulated.ratio, dev: Math.abs(simulated.ratio - row.probe) }
  })
  return { coverage, coreFraction, ...summariseDeviations(results.map((item) => item.dev)), results }
}

/** Baseline: the ratio the skin actually recorded in this snapshot vs the probe. */
function baselineOf(rows) {
  const deviations = []
  for (const row of rows) {
    if (row.recorded === null) continue
    deviations.push(Math.abs(row.recorded - row.probe))
  }
  return summariseDeviations(deviations)
}

/**
 * One pass over the whole grid. Returns:
 *  - best:            global (coverage, coreFraction) minimising maxDev (tie-break meanDev)
 *  - groupBests[]:    the same fit restricted to each group (HF-only / non-HF-only)
 *  - reproduction:    the pair that best reproduces the snapshot's own probeTextLuma /
 *                     probeBgLuma diagnostics (a check that this offline emulation is the
 *                     same function the skin ran), or null when the snapshot does not
 *                     carry those values
 */
function scanGrid(rows, groups, coverageValues, coreValues) {
  let best = null
  const groupBests = groups.map(() => null)
  let reproduction = null
  const groupIndexByRow = new Map()
  groups.forEach((group, groupIndex) => {
    for (const row of group.rows) groupIndexByRow.set(row, groupIndex)
  })
  for (const coverage of coverageValues) {
    for (const coreFraction of coreValues) {
      let maxDev = 0
      let sumDev = 0
      let reproductionRows = 0
      let reproductionTextDelta = 0
      let reproductionBgDelta = 0
      const groupAcc = groups.map(() => ({ maxDev: 0, sumDev: 0, count: 0 }))
      for (const row of rows) {
        const simulated = simulate(row.diag, row.scheme, coverage, coreFraction)
        const dev = Math.abs(simulated.ratio - row.probe)
        if (dev > maxDev) maxDev = dev
        sumDev += dev
        const groupIndex = groupIndexByRow.get(row)
        if (groupIndex !== undefined) {
          const acc = groupAcc[groupIndex]
          acc.count += 1
          acc.sumDev += dev
          if (dev > acc.maxDev) acc.maxDev = dev
        }
        if (row.skinTextLuma !== null && row.skinBgLuma !== null) {
          reproductionRows += 1
          const textDelta = Math.abs(simulated.textLuminance - row.skinTextLuma)
          const bgDelta = Math.abs(simulated.backgroundLuminance - row.skinBgLuma)
          if (textDelta > reproductionTextDelta) reproductionTextDelta = textDelta
          if (bgDelta > reproductionBgDelta) reproductionBgDelta = bgDelta
        }
      }
      const candidate = { coverage, coreFraction, maxDev, meanDev: rows.length > 0 ? sumDev / rows.length : 0 }
      if (best === null || isBetterCandidate(candidate, best)) best = candidate
      groupAcc.forEach((acc, groupIndex) => {
        if (acc.count === 0) return
        const groupCandidate = {
          coverage,
          coreFraction,
          rows: acc.count,
          maxDev: acc.maxDev,
          meanDev: acc.sumDev / acc.count,
        }
        if (groupBests[groupIndex] === null || isBetterCandidate(groupCandidate, groupBests[groupIndex])) {
          groupBests[groupIndex] = groupCandidate
        }
      })
      if (reproductionRows > 0) {
        const score = Math.max(reproductionTextDelta, reproductionBgDelta)
        const candidateReproduction = {
          coverage,
          coreFraction,
          rows: reproductionRows,
          maxTextLumaDelta: reproductionTextDelta,
          maxBgLumaDelta: reproductionBgDelta,
          score,
          sum: reproductionTextDelta + reproductionBgDelta,
        }
        if (
          reproduction === null ||
          score < reproduction.score - EDGE_EPSILON ||
          (Math.abs(score - reproduction.score) <= EDGE_EPSILON && candidateReproduction.sum < reproduction.sum - EDGE_EPSILON)
        ) {
          reproduction = candidateReproduction
        }
      }
    }
  }
  return { best, groupBests, reproduction }
}

/**
 * Load the snapshot and build one analysis row per available zone that carries
 * diagnostics AND whose screenshot rectangle is measurable (not flat, not clipped
 * away). Anything unmeasurable is counted and explained, never silently dropped.
 */
function collectRows(dom, root) {
  const rows = []
  const skipped = {
    malformedShot: 0,
    missingScreenshot: 0,
    unreadableScreenshot: 0,
    noModel: 0,
    noScheme: 0,
    zoneUnavailable: 0,
    noDiagnostics: 0,
    badRect: 0,
    emptyRegion: 0,
    flatRegion: 0,
    badDiagnostics: 0,
  }
  const notes = []
  const note = (text) => {
    if (notes.length < 12) notes.push(text)
  }
  const imageCache = new Map()
  dom.shots.forEach((rawShot, shotIndex) => {
    if (
      rawShot === null ||
      typeof rawShot !== 'object' ||
      Array.isArray(rawShot) ||
      typeof rawShot.shot !== 'string' ||
      rawShot.shot.trim() === ''
    ) {
      skipped.malformedShot += 1
      note('shot[' + shotIndex + '] has no usable "shot" name')
      return
    }
    const shotName = rawShot.shot.trim().replace(/\.png$/i, '')
    const scheme = rawShot.scheme === 'light' || rawShot.scheme === 'dark' ? rawShot.scheme : null
    if (scheme === null) {
      skipped.noScheme += 1
      note(shotName + ': no light/dark scheme (the 2%/55% clusters are undefined)')
      return
    }
    const model =
      rawShot.model !== null && typeof rawShot.model === 'object' && Array.isArray(rawShot.model) === false
        ? rawShot.model
        : null
    const zones =
      model !== null && model.zones !== null && typeof model.zones === 'object' && Array.isArray(model.zones) === false
        ? model.zones
        : null
    if (zones === null) {
      skipped.noModel += 1
      note(shotName + ': no model snapshot / model.zones')
      return
    }
    const rects =
      rawShot.rects !== null && typeof rawShot.rects === 'object' && Array.isArray(rawShot.rects) === false
        ? rawShot.rects
        : {}

    // The screenshot is the evidence: missing/unreadable means the whole shot is missing.
    const file = join(root, shotName + '.png')
    let image = imageCache.get(file)
    if (image === undefined) {
      if (existsSync(file) === false) {
        skipped.missingScreenshot += 1
        note(shotName + ': ' + file + ' does not exist')
        return
      }
      try {
        image = decodePng(readFileSync(file))
      } catch (error) {
        skipped.unreadableScreenshot += 1
        note(shotName + ': cannot decode PNG (' + (error instanceof Error ? error.message : String(error)) + ')')
        return
      }
      imageCache.set(file, image)
    }

    const imageViewport = { w: image.width, h: image.height }
    const viewport = viewportOrNull(rawShot.viewport) ?? imageViewport
    for (const region of Object.keys(zones)) {
      const zone = zones[region]
      if (zone === null || typeof zone !== 'object' || Array.isArray(zone) || zone.available !== true) {
        skipped.zoneUnavailable += 1
        continue
      }
      if (zone.diagnostics === null || zone.diagnostics === undefined) {
        skipped.noDiagnostics += 1
        note(shotName + ' ' + region + ': model says available but diagnostics are missing (older build)')
        continue
      }
      const rect = rects[region]
      if (rectToAbsolute(rect, viewport) === null) {
        skipped.badRect += 1
        note(shotName + ' ' + region + ': rect is not a positive rectangle inside the viewport')
        continue
      }
      // The screenshot is the screen: map the normalized rect onto the actual pixels.
      const measured = rectToAbsolute(rect, imageViewport)
      if (measured === null) {
        skipped.badRect += 1
        note(shotName + ' ' + region + ': rect does not map onto the screenshot')
        continue
      }
      let stats = null
      try {
        stats = regionStats(image, measured, scheme)
      } catch {
        stats = null
      }
      if (stats === null || Number.isFinite(stats.contrast) === false) {
        skipped.emptyRegion += 1
        note(shotName + ' ' + region + ': empty region (nothing was rendered there)')
        continue
      }
      const luma = lumaStats(image, measured)
      if (luma.pixels < MIN_PIXELS || luma.stddev < FLAT_STDDEV) {
        skipped.flatRegion += 1
        note(
          shotName + ' ' + region + ': flat region: ' + luma.pixels + ' px, luma stddev ' +
            luma.stddev.toFixed(4) + ' (a missing fixture is not a number)',
        )
        continue
      }
      const sanitized = sanitizeDiagnostics(zone.diagnostics)
      if (sanitized.error !== undefined) {
        skipped.badDiagnostics += 1
        note(shotName + ' ' + region + ': ' + sanitized.error)
        continue
      }
      const recorded = numberOrNull(zone.ratio)
      rows.push({
        shot: shotName,
        region,
        scheme,
        probe: stats.contrast,
        recorded: recorded !== null && recorded > 0 ? recorded : null,
        diag: sanitized.diag,
        skinTextLuma: numberOrNull(zone.diagnostics.probeTextLuma),
        skinBgLuma: numberOrNull(zone.diagnostics.probeBgLuma),
      })
    }
  })
  return { rows, skipped, notes }
}

/** True when at least one available zone carries the strict-acceptance diagnostics. */
function hasAnyDiagnostics(dom) {
  for (const shot of dom.shots) {
    if (shot === null || typeof shot !== 'object' || Array.isArray(shot)) continue
    const model = shot.model
    const zones = model !== null && typeof model === 'object' && Array.isArray(model) === false ? model.zones : null
    if (zones === null || typeof zones !== 'object' || Array.isArray(zones)) continue
    for (const region of Object.keys(zones)) {
      const zone = zones[region]
      if (zone !== null && typeof zone === 'object' && Array.isArray(zone) === false && zone.available === true && zone.diagnostics !== null && zone.diagnostics !== undefined) {
        return true
      }
    }
  }
  return false
}

// ---- CLI -------------------------------------------------------------------
const NUMERIC_OPTIONS = {
  '--coverage-min': 'coverageMin',
  '--coverage-max': 'coverageMax',
  '--coverage-step': 'coverageStep',
  '--core-min': 'coreMin',
  '--core-max': 'coreMax',
  '--core-step': 'coreStep',
}

const formatConstant = (value) => String(round6(value))
const format3 = (value) => (Number.isFinite(value) ? value.toFixed(3) : 'n/a')
const format2 = (value) => (Number.isFinite(value) ? value.toFixed(2) : 'n/a')

function main() {
  const argv = process.argv.slice(2)
  const options = { root: null, json: null, ...DEFAULT_GRID }
  const usage = (message) => {
    if (message !== undefined) console.error('probe-fit: ' + message)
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
      if (name !== '--json' && NUMERIC_OPTIONS[name] === undefined) return usage('unknown option ' + name)
      if (value === undefined) return usage('missing value for ' + name)
      if (equals < 0) index += 1
      if (name === '--json') {
        options.json = value
        continue
      }
      const parsed = Number(value)
      if (Number.isFinite(parsed) === false) return usage(name + ' needs a finite number')
      options[NUMERIC_OPTIONS[name]] = parsed
      continue
    }
    if (options.root !== null) return usage('unexpected extra argument ' + arg)
    options.root = arg
  }
  if (options.root === null || options.root === '') return usage('a session directory is required')
  for (const key of ['coverageStep', 'coreStep']) {
    if (!(options[key] > 0)) return usage('--' + key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()) + ' must be > 0')
  }
  for (const key of ['coverageMin', 'coverageMax', 'coreMin', 'coreMax']) {
    if (!Number.isFinite(options[key])) return usage('--' + key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()) + ' must be finite')
  }
  if (options.coverageMin > options.coverageMax) return usage('--coverage-min must be <= --coverage-max')
  if (options.coreMin > options.coreMax) return usage('--core-min must be <= --core-max')
  const coverageValues = gridValues(options.coverageMin, options.coverageMax, options.coverageStep)
  const coreValues = gridValues(options.coreMin, options.coreMax, options.coreStep)
  if (coverageValues.length === 0) return usage('the coverage grid is empty (check --coverage-min/max/step)')
  if (coreValues.length === 0) return usage('the coreFraction grid is empty (check --core-min/max/step)')
  const pairCount = coverageValues.length * coreValues.length
  if (pairCount > MAX_PAIRS) {
    return usage('the grid has ' + pairCount + ' pairs (limit ' + MAX_PAIRS + '); raise --coverage-step/--core-step')
  }

  const sessionDir = resolvePath(options.root)
  const domPath = join(sessionDir, 'surfaces-dom.json')
  let dom
  try {
    // Strip a UTF-8 BOM: a snapshot edited by hand in PowerShell is still the same JSON.
    dom = JSON.parse(readFileSync(domPath, 'utf8').replace(/^\uFEFF/, ''))
  } catch (error) {
    console.log('PROBE FIT: FAIL')
    const code = error !== null && typeof error === 'object' ? error.code : undefined
    if (code === 'ENOENT') console.error('  ' + domPath + ' is missing (run the screenshot lab that writes surfaces-dom.json first)')
    else console.error('  cannot read/parse ' + domPath + ': ' + (error instanceof Error ? error.message : String(error)))
    return 1
  }
  if (dom === null || typeof dom !== 'object' || Array.isArray(dom) || Array.isArray(dom.shots) === false) {
    console.log('PROBE FIT: FAIL')
    console.error('  ' + domPath + ' is not a ' + CONTRACT + ' file (no "shots" array)')
    return 1
  }
  const contractNote = dom.contract !== undefined && dom.contract !== CONTRACT ? ' (note: snapshot contract ' + JSON.stringify(dom.contract) + ')' : ''
  if (hasAnyDiagnostics(dom) === false) {
    console.log('PROBE FIT: nothing to fit')
    console.error('  ' + domPath + ' has no available zone with model.zones[].diagnostics' + contractNote)
    console.error('  this snapshot predates the strict-acceptance diagnostics; run the lab that writes them first')
    return 1
  }

  const { rows, skipped, notes } = collectRows(dom, sessionDir)
  const skipTotal = Object.values(skipped).reduce((sum, count) => sum + count, 0)
  console.log('PROBE FIT  (analysis only: deviations never change the exit code)')
  console.log('  dom            ' + domPath + contractNote)
  console.log('  shots read     ' + dom.shots.length)
  console.log('  rows           ' + rows.length + ' valid zone row(s)' + (skipTotal > 0 ? ', ' + skipTotal + ' skipped' : ''))
  if (skipTotal > 0) {
    const reasons = Object.keys(skipped)
      .filter((key) => skipped[key] > 0)
      .map((key) => key + ' ' + skipped[key])
    console.log('  skipped        ' + reasons.join(', '))
    for (const note of notes) console.log('    - ' + note)
  }
  if (rows.length === 0) {
    console.log('PROBE FIT: FAIL')
    console.error('  no measurable zone row carried diagnostics; nothing to fit')
    return 1
  }
  console.log(
    '  grid           ' + coverageValues.length + ' coverage x ' + coreValues.length + ' coreFraction = ' + pairCount + ' pair(s)',
  )

  const groups = [
    { name: 'hf', rows: rows.filter((row) => row.shot.includes('hf-')) },
    { name: 'non-hf', rows: rows.filter((row) => row.shot.includes('hf-') === false) },
  ]
  const scan = scanGrid(rows, groups, coverageValues, coreValues)
  const best = scan.best
  const bestEvaluation = evaluatePair(rows, best.coverage, best.coreFraction)
  const bestStats = summariseDeviations(bestEvaluation.results.map((item) => item.dev))
  const baseline = baselineOf(rows)

  // ---- baseline (what the snapshot currently reports) -----------------------
  console.log('')
  console.log('baseline - model.zones[].ratio recorded in this snapshot, against the probe')
  console.log(
    '  rows ' + baseline.rows + '   maxDev ' + format3(baseline.maxDev) + '   meanDev ' + format3(baseline.meanDev) +
      '   p50 ' + format3(baseline.p50Dev) + '   fails(>' + format2(TOLERANCE) + ') ' + baseline.fails,
  )

  // ---- best fit -------------------------------------------------------------
  console.log('')
  console.log('best fit - grid search minimising maxDev (tie-break meanDev)')
  console.log('  coverage      ' + formatConstant(best.coverage))
  console.log('  coreFraction  ' + formatConstant(best.coreFraction))
  console.log(
    '  maxDev        ' + format3(bestStats.maxDev) + '   (baseline ' + format3(baseline.maxDev) + ', delta ' +
      format3(baseline.maxDev - bestStats.maxDev) + ')',
  )
  console.log('  meanDev       ' + format3(bestStats.meanDev) + '   (baseline ' + format3(baseline.meanDev) + ')')
  console.log('  p50           ' + format3(bestStats.p50Dev) + '   (baseline ' + format3(baseline.p50Dev) + ')')
  console.log('  fails         ' + bestStats.fails + '   (baseline ' + baseline.fails + ', tolerance ' + format2(TOLERANCE) + ')')

  const worst = [...bestEvaluation.results].sort((a, b) => b.dev - a.dev).slice(0, WORST_ROWS)
  console.log('')
  console.log('worst ' + worst.length + ' row(s) at the best constants')
  console.log('  ' + 'dev'.padStart(6) + '  ' + 'predicted'.padStart(9) + '  ' + 'probe'.padStart(7) + '  scheme  shot / region')
  for (const item of worst) {
    console.log(
      '  ' + format3(item.dev).padStart(6) + '  ' + format2(item.predicted).padStart(9) + '  ' + format2(item.row.probe).padStart(7) +
        '  ' + item.row.scheme.padEnd(6) + '  ' + item.row.shot + ' / ' + item.row.region,
    )
  }

  // ---- cross-validation -----------------------------------------------------
  console.log('')
  console.log('cross-validation - constants fitted on one group, evaluated on both')
  console.log('  ' + 'fit on'.padEnd(9) + '  ' + 'coverage'.padEnd(8) + '  ' + 'core'.padEnd(5) + '  ' + 'hf maxDev'.padStart(9) + '  ' + 'non-hf maxDev'.padStart(12))
  const evaluateRowsForGroups = (coverage, coreFraction) => {
    const evaluation = {}
    for (const group of groups) {
      if (group.rows.length === 0) {
        evaluation[group.name] = null
        continue
      }
      const result = evaluatePair(group.rows, coverage, coreFraction)
      evaluation[group.name] = summariseDeviations(result.results.map((item) => item.dev))
    }
    return evaluation
  }
  const globalPerGroup = evaluateRowsForGroups(best.coverage, best.coreFraction)
  const groupFits = groups.map((group, groupIndex) => {
    const fit = scan.groupBests[groupIndex]
    if (fit === null) return { group, fit: null, evaluation: null }
    return { group, fit, evaluation: evaluateRowsForGroups(fit.coverage, fit.coreFraction) }
  })
  for (const item of groupFits) {
    if (item.fit === null) {
      console.log('  ' + item.group.name.padEnd(9) + '  (no rows in this group)')
      continue
    }
    const hfDev = item.evaluation.hf === null ? 'n/a' : format3(item.evaluation.hf.maxDev)
    const nonHfDev = item.evaluation['non-hf'] === null ? 'n/a' : format3(item.evaluation['non-hf'].maxDev)
    console.log(
      '  ' + item.group.name.padEnd(9) + '  ' + formatConstant(item.fit.coverage).padEnd(8) + '  ' +
        formatConstant(item.fit.coreFraction).padEnd(5) + '  ' + hfDev.padStart(9) + '  ' + nonHfDev.padStart(12),
    )
  }
  const globalHfDev = globalPerGroup.hf === null ? 'n/a' : format3(globalPerGroup.hf.maxDev)
  const globalNonHfDev = globalPerGroup['non-hf'] === null ? 'n/a' : format3(globalPerGroup['non-hf'].maxDev)
  console.log(
    '  ' + 'all rows'.padEnd(9) + '  ' + formatConstant(best.coverage).padEnd(8) + '  ' +
      formatConstant(best.coreFraction).padEnd(5) + '  ' + globalHfDev.padStart(9) + '  ' + globalNonHfDev.padStart(12),
  )
  console.log('  (the diagonal is in-sample, the off-diagonal is the overfitting check)')

  // Baseline per group, so "before/after" is visible for each half of the matrix.
  console.log('')
  console.log('per-group baseline / fitted')
  for (const group of groups) {
    const groupBaseline = baselineOf(group.rows)
    const fitted = evaluateRowsForGroups(best.coverage, best.coreFraction)[group.name]
    console.log(
      '  ' + group.name.padEnd(7) + ' rows ' + String(groupBaseline.rows).padStart(3) +
        '   baseline maxDev ' + format3(groupBaseline.maxDev) + ' p50 ' + format3(groupBaseline.p50Dev) + ' fails ' + groupBaseline.fails +
        '   |   fitted maxDev ' + format3(fitted === null ? 0 : fitted.maxDev) + ' p50 ' +
        format3(fitted === null ? 0 : fitted.p50Dev) + ' fails ' + (fitted === null ? 0 : fitted.fails),
    )
  }

  // ---- where the residual lives -------------------------------------------
  // If the floor is a model limitation rather than an overfit, the error concentrates
  // on a readable stratum (theme x region). This is diagnostic evidence, not a gate.
  const strata = [
    { name: 'dark', rows: rows.filter((row) => row.scheme === 'dark') },
    { name: 'light', rows: rows.filter((row) => row.scheme === 'light') },
    { name: 'dark/sidebar', rows: rows.filter((row) => row.scheme === 'dark' && row.region === 'sidebar') },
    { name: 'dark/workspace', rows: rows.filter((row) => row.scheme === 'dark' && row.region === 'workspace') },
    { name: 'light/sidebar', rows: rows.filter((row) => row.scheme === 'light' && row.region === 'sidebar') },
    { name: 'light/workspace', rows: rows.filter((row) => row.scheme === 'light' && row.region === 'workspace') },
  ]
  console.log('')
  console.log('residual profile at the global best constants (where the floor lives)')
  const residualProfile = []
  for (const stratum of strata) {
    if (stratum.rows.length === 0) continue
    const result = evaluatePair(stratum.rows, best.coverage, best.coreFraction)
    const stats = summariseDeviations(result.results.map((item) => item.dev))
    residualProfile.push({ stratum: stratum.name, ...stats })
    console.log(
      '  ' + stratum.name.padEnd(16) + ' rows ' + String(stats.rows).padStart(3) + '   maxDev ' + format3(stats.maxDev) +
        '   meanDev ' + format3(stats.meanDev) + '   fails ' + stats.fails,
    )
  }
  // A per-stratum pair is not a fix this tool can hand over (the skin reports one
  // number per zone), but it separates "wrong constants" from "wrong model shape".
  const stratumBest = {}
  console.log('')
  console.log('best pair fitted per stratum (if even these miss 0.2, the residual is model shape, not a missed constant)')
  for (const stratum of strata) {
    if (stratum.rows.length === 0) continue
    const stratumFit = scanGrid(stratum.rows, [], coverageValues, coreValues).best
    const result = evaluatePair(stratum.rows, stratumFit.coverage, stratumFit.coreFraction)
    const stats = summariseDeviations(result.results.map((item) => item.dev))
    stratumBest[stratum.name] = { coverage: stratumFit.coverage, coreFraction: stratumFit.coreFraction, ...stats }
    console.log(
      '  ' + stratum.name.padEnd(16) + ' rows ' + String(stats.rows).padStart(3) + '   coverage ' +
        formatConstant(stratumFit.coverage) + '  coreFraction ' + formatConstant(stratumFit.coreFraction) + '   maxDev ' +
        format3(stats.maxDev) + '  p50 ' + format3(stats.p50Dev) + '  fails ' + stats.fails,
    )
  }

  // ---- self-check: does this offline emulation reproduce the skin's numbers? --
  let skinConstants = null
  if (scan.reproduction !== null) {
    const reconstructed = evaluatePair(rows, scan.reproduction.coverage, scan.reproduction.coreFraction)
    const reconstructedStats = summariseDeviations(reconstructed.results.map((item) => item.dev))
    skinConstants = {
      coverage: scan.reproduction.coverage,
      coreFraction: scan.reproduction.coreFraction,
      rows: scan.reproduction.rows,
      maxTextLumaDelta: scan.reproduction.maxTextLumaDelta,
      maxBgLumaDelta: scan.reproduction.maxBgLumaDelta,
      maxDev: reconstructedStats.maxDev,
      p50Dev: reconstructedStats.p50Dev,
      fails: reconstructedStats.fails,
    }
    console.log('')
    console.log("snapshot self-check - the constants that reproduce the snapshot's own probeTextLuma/probeBgLuma")
    console.log(
      '  coverage ' + formatConstant(skinConstants.coverage) + '  coreFraction ' + formatConstant(skinConstants.coreFraction) +
        '   max|dTextLuma| ' + format3(skinConstants.maxTextLumaDelta) + '  max|dBgLuma| ' + format3(skinConstants.maxBgLumaDelta),
    )
    console.log(
      '  that pair on the probe: maxDev ' + format3(skinConstants.maxDev) + '   (recorded-ratio baseline was ' +
        format3(baseline.maxDev) + " - they should match if this emulation is the skin's)",
    )
  }

  // ---- machine-readable report (only when asked; the tool writes nothing else) --
  if (options.json !== null) {
    const perGroup = {}
    groups.forEach((group, groupIndex) => {
      const groupBaseline = baselineOf(group.rows)
      const fit = groupFits[groupIndex].fit
      const fitted =
        fit === null
          ? null
          : (() => {
              const result = evaluatePair(group.rows, fit.coverage, fit.coreFraction)
              return {
                coverage: fit.coverage,
                coreFraction: fit.coreFraction,
                ...summariseDeviations(result.results.map((item) => item.dev)),
              }
            })()
      const crossTarget = groups[groupIndex === 0 ? 1 : 0]
      let crossEval = null
      if (fit !== null && crossTarget.rows.length > 0) {
        const result = evaluatePair(crossTarget.rows, fit.coverage, fit.coreFraction)
        crossEval = {
          coverage: fit.coverage,
          coreFraction: fit.coreFraction,
          ...summariseDeviations(result.results.map((item) => item.dev)),
        }
      }
      const globalEval = globalPerGroup[group.name] === null ? null : globalPerGroup[group.name]
      perGroup[group.name] = {
        rows: group.rows.length,
        baseline: groupBaseline,
        fitted,
        crossEval,
        globalFit: globalEval,
      }
    })
    const report = {
      sessionDir,
      dom: domPath,
      tolerance: TOLERANCE,
      grid: {
        coverage: { min: options.coverageMin, max: options.coverageMax, step: options.coverageStep, values: coverageValues.length },
        coreFraction: { min: options.coreMin, max: options.coreMax, step: options.coreStep, values: coreValues.length },
      },
      rows: bestEvaluation.results.map((item) => ({
        shot: item.row.shot,
        region: item.row.region,
        scheme: item.row.scheme,
        probe: round6(item.row.probe),
        predicted: round6(item.predicted),
        dev: round6(item.dev),
        recorded: item.row.recorded === null ? null : round6(item.row.recorded),
      })),
      best: {
        coverage: best.coverage,
        coreFraction: best.coreFraction,
        maxDev: round6(bestStats.maxDev),
        meanDev: round6(bestStats.meanDev),
        p50Dev: round6(bestStats.p50Dev),
        fails: bestStats.fails,
      },
      baseline: {
        rows: baseline.rows,
        maxDev: round6(baseline.maxDev),
        meanDev: round6(baseline.meanDev),
        p50Dev: round6(baseline.p50Dev),
        fails: baseline.fails,
      },
      skinConstants: skinConstants === null ? null : {
        coverage: skinConstants.coverage,
        coreFraction: skinConstants.coreFraction,
        rows: skinConstants.rows,
        maxTextLumaDelta: round6(skinConstants.maxTextLumaDelta),
        maxBgLumaDelta: round6(skinConstants.maxBgLumaDelta),
        maxDev: round6(skinConstants.maxDev),
        p50Dev: round6(skinConstants.p50Dev),
        fails: skinConstants.fails,
      },
      perGroup,
      residualProfile: residualProfile.map((item) => ({
        ...item,
        maxDev: round6(item.maxDev),
        meanDev: round6(item.meanDev),
        p50Dev: round6(item.p50Dev),
      })),
      stratumBest: Object.fromEntries(
        Object.entries(stratumBest).map(([name, value]) => [
          name,
          { ...value, maxDev: round6(value.maxDev), meanDev: round6(value.meanDev), p50Dev: round6(value.p50Dev) },
        ]),
      ),
      skipped,
    }
    try {
      writeFileSync(options.json, JSON.stringify(report, null, 2) + '\n', 'utf8')
      console.log('')
      console.log('  report written to ' + options.json)
    } catch (error) {
      console.log('PROBE FIT: FAIL')
      console.error('  cannot write --json ' + options.json + ': ' + (error instanceof Error ? error.message : String(error)))
      return 1
    }
  }

  console.log('')
  console.log(
    'PROBE FIT: analysis complete - ' + rows.length + ' row(s), best maxDev ' + format3(bestStats.maxDev) +
      (bestStats.fails === 0 ? ' (all rows inside ' + format2(TOLERANCE) + ')' : ' (' + bestStats.fails + ' row(s) outside ' + format2(TOLERANCE) + ')'),
  )
  return 0
}

const invokedDirectly = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolvePath(process.argv[1])
if (invokedDirectly) process.exitCode = main()
