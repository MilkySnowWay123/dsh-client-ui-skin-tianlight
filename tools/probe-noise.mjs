#!/usr/bin/env node
/**
 * probe-noise.mjs — independent re-test of the pixel probe's own sensitivity.
 *
 * The A9 gate compares the skin's reported ratio with `regionStats()` on one PNG. Before
 * treating a 0.2 disagreement as a model defect, this tool asks how stable that statistic
 * is when the SAME screenshot is measured through an equivalent capture/sampling change:
 *
 *   - native          the reference reading (the probe's documented resolution)
 *   - box50           2x2 box downsample (a 50% capture)
 *   - phaseXY         2x2 nearest-neighbour subsamples with four pixel phases
 *   - seed50a/seed50b 50% of the region's pixels, two deterministic seeds
 *   - seed75          75% of the region's pixels
 *
 * `regionStats` itself is imported unchanged. The subset/phase variants build a compact
 * image and call the same function, so no threshold or cluster rule is re-implemented.
 * The JSON records every reading and deviation. Exit 0 is "analysis completed", not
 * "the gate passed"; this tool is evidence about the estimator, not a product gate.
 *
 *   node tools/probe-noise.mjs [<screenshot-dir>] [--json <out.json>] [--all]
 *
 * Default cases: the 12 A9 rows that exceeded 0.2 under the v2.6.0-session model plus the
 * seven representative rows of the earlier resample proof. `--all` uses every zone in
 * surfaces-dom.json (100 rows for the 50-shot A9 matrix).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng, pixelAt, regionStats } from './png-probe.mjs'

const DEFAULT_CASES = [
  ['dark-hf-horizon-169-session', 'workspace'],
  ['dark-hf-horizon-43-session', 'workspace'],
  ['light-hf-trees-43-session', 'workspace'],
  ['light-hf-trees-169-session', 'workspace'],
  ['light-hf-trees-43-session-6turns', 'workspace'],
  ['dark-hf-horizon-169-session-6turns', 'workspace'],
  ['dark-hf-horizon-43-session-6turns', 'workspace'],
  ['light-hf-trees-169-session-6turns', 'workspace'],
  ['light-bright-session', 'workspace'],
  ['light-bright-wallpaper-panel', 'workspace'],
  ['light-bright-session-6turns', 'workspace'],
  ['dark-hf-trees-43-session', 'workspace'],
  ['dark-mid-session-6turns', 'sidebar'],
  ['light-mid-session-6turns', 'workspace'],
  ['light-hf-trees-169-session-6turns', 'sidebar'],
  ['dark-hf-horizon-169-session-6turns', 'sidebar'],
  ['light-bright-session-6turns', 'sidebar'],
  ['dark-hf-trees-43-session-6turns', 'sidebar'],
  ['light-hf-clouds-169-session-6turns', 'workspace'],
]

const args = process.argv.slice(2)
let root = null
let jsonPath = null
let all = false
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index]
  if (arg === '--json') {
    jsonPath = args[index + 1]
    index += 1
  } else if (arg.startsWith('--json=')) {
    jsonPath = arg.slice('--json='.length)
  } else if (arg === '--all') {
    all = true
  } else if (arg === '--help') {
    console.log('usage: node tools/probe-noise.mjs [<screenshot-dir>] [--json <out.json>] [--all]')
    process.exit(0)
  } else if (root === null) {
    root = arg
  } else {
    console.error('unexpected argument: ' + arg)
    process.exit(2)
  }
}
if (root === null) root = 'screenshots/v2.6.0-session'
const domPath = join(root, 'surfaces-dom.json')
if (existsSync(domPath) === false) {
  console.error('probe-noise: missing ' + domPath)
  process.exit(2)
}
const dom = JSON.parse(readFileSync(domPath, 'utf8').replace(/^\uFEFF/, ''))
if (Array.isArray(dom.shots) === false) {
  console.error('probe-noise: ' + domPath + ' has no shots array')
  process.exit(2)
}

/** Pick the comparison cases from the snapshot rects. */
const cases = []
if (all === true) {
  for (const shot of dom.shots) {
    for (const region of ['sidebar', 'workspace']) {
      if (shot.rects?.[region] !== undefined && shot.rects[region] !== null) cases.push([shot.shot, region])
    }
  }
} else {
  const known = new Set(dom.shots.map((shot) => shot.shot))
  for (const [shot, region] of DEFAULT_CASES) {
    if (known.has(shot)) {
      const entry = dom.shots.find((item) => item.shot === shot)
      if (entry.rects?.[region] !== undefined && entry.rects[region] !== null) cases.push([shot, region])
    }
  }
}
if (cases.length === 0) {
  console.error('probe-noise: no comparable cases in ' + root)
  process.exit(2)
}

/** Deterministic PRNG (mulberry32): the seed is part of the reproducible evidence. */
function prng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const crop = (image, rect) => {
  const x0 = Math.max(0, Math.floor(rect.x))
  const y0 = Math.max(0, Math.floor(rect.y))
  const x1 = Math.min(image.width, Math.ceil(rect.x + rect.w))
  const y1 = Math.min(image.height, Math.ceil(rect.y + rect.h))
  const width = Math.max(1, x1 - x0)
  const height = Math.max(1, y1 - y0)
  return { x0, y0, width, height }
}

/** 2x2 box downsample of the whole PNG (the capture at half resolution). */
function boxHalf(image) {
  const width = Math.floor(image.width / 2)
  const height = Math.floor(image.height / 2)
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let channel = 0; channel < 4; channel += 1) {
        let sum = 0
        for (let dy = 0; dy < 2; dy += 1) {
          for (let dx = 0; dx < 2; dx += 1) sum += image.pixels[((y * 2 + dy) * image.width + (x * 2 + dx)) * 4 + channel]
        }
        pixels[(y * width + x) * 4 + channel] = Math.round(sum / 4)
      }
    }
  }
  return { width, height, pixels }
}

/** Nearest-neighbour 2x2 phase: one of the four pixels in every 2x2 block. */
function phaseHalf(image, dx, dy) {
  const width = Math.floor(image.width / 2)
  const height = Math.floor(image.height / 2)
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = ((y * 2 + dy) * image.width + (x * 2 + dx)) * 4
      const target = (y * width + x) * 4
      pixels[target] = image.pixels[source]
      pixels[target + 1] = image.pixels[source + 1]
      pixels[target + 2] = image.pixels[source + 2]
      pixels[target + 3] = image.pixels[source + 3]
    }
  }
  return { width, height, pixels }
}

/**
 * A compact one-row image containing `fraction` of the region's pixels in seeded random
 * order. `regionStats` is order-independent, so this is exactly "the same region measured
 * from a different pixel sample", not a different cluster rule.
 */
function samplePixels(image, cropRect, fraction, seed) {
  const random = prng(seed)
  const picked = []
  for (let y = cropRect.y0; y < cropRect.y0 + cropRect.height; y += 1) {
    for (let x = cropRect.x0; x < cropRect.x0 + cropRect.width; x += 1) {
      if (random() < fraction) picked.push(pixelAt(image, x, y))
    }
  }
  if (picked.length === 0) picked.push(pixelAt(image, cropRect.x0, cropRect.y0))
  const pixels = new Uint8ClampedArray(picked.length * 4)
  for (let index = 0; index < picked.length; index += 1) {
    pixels[index * 4] = picked[index].r
    pixels[index * 4 + 1] = picked[index].g
    pixels[index * 4 + 2] = picked[index].b
    pixels[index * 4 + 3] = 255
  }
  return { width: picked.length, height: 1, pixels }
}

const measure = (image, rect, scheme) => Math.round(regionStats(image, rect, scheme).contrast * 1000) / 1000
const round3 = (value) => Math.round(value * 1000) / 1000

const rows = []
const images = new Map()
for (const [shotName, region] of cases) {
  const shot = dom.shots.find((item) => item.shot === shotName)
  if (shot === undefined) continue
  const file = join(root, shotName + '.png')
  if (existsSync(file) === false) {
    rows.push({ shot: shotName, region, missing: true })
    continue
  }
  let image = images.get(shotName)
  if (image === undefined) {
    image = decodePng(readFileSync(file))
    images.set(shotName, image)
  }
  const dirty = shot.rects?.[region]
  if (dirty === undefined || dirty === null) continue
  const fullRect = { x: dirty.x * image.width, y: dirty.y * image.height, w: dirty.w * image.width, h: dirty.h * image.height }
  const scheme = shot.scheme === 'dark' ? 'dark' : 'light'
  const native = measure(image, fullRect, scheme)
  const half = boxHalf(image)
  const halfRect = { x: dirty.x * half.width, y: dirty.y * half.height, w: dirty.w * half.width, h: dirty.h * half.height }
  const cropRect = crop(image, fullRect)
  const subsetMeasure = (fraction, seed) => {
    const subset = samplePixels(image, cropRect, fraction, seed)
    return measure(subset, { x: 0, y: 0, w: subset.width, h: 1 }, scheme)
  }
  const variants = {
    box50: measure(half, halfRect, scheme),
    phase00: measure(phaseHalf(image, 0, 0), halfRect, scheme),
    phase01: measure(phaseHalf(image, 0, 1), halfRect, scheme),
    phase10: measure(phaseHalf(image, 1, 0), halfRect, scheme),
    phase11: measure(phaseHalf(image, 1, 1), halfRect, scheme),
    seed50a: subsetMeasure(0.5, 0x5eed01),
    seed50b: subsetMeasure(0.5, 0x5eed02),
    seed75: subsetMeasure(0.75, 0x5eed75),
  }
  const deviations = {}
  for (const [name, value] of Object.entries(variants)) deviations[name] = round3(Math.abs(value - native))
  rows.push({ shot: shotName, region, scheme, native, variants, deviations })
}

const complete = rows.filter((row) => row.missing !== true)
if (complete.length === 0) {
  console.error('probe-noise: no readable cases in ' + root)
  process.exit(2)
}
const variantNames = Object.keys(complete[0].variants)
const summary = {}
for (const name of variantNames) {
  const values = complete.map((row) => row.deviations[name]).sort((left, right) => left - right)
  summary[name] = {
    comparisons: values.length,
    max: round3(values[values.length - 1]),
    median: round3(values[Math.floor(values.length / 2)]),
    p90: round3(values[Math.min(values.length - 1, Math.floor(values.length * 0.9))]),
    overTolerance: values.filter((value) => value > 0.2).length,
  }
}

console.log('probe noise: ' + complete.length + ' region(s) from ' + root)
console.log('  native is the reference; each variant re-measures the SAME PNG/rect')
for (const name of variantNames) {
  const entry = summary[name]
  console.log(
    '  ' + name.padEnd(8) +
      ' max ' + entry.max.toFixed(3) +
      '  median ' + entry.median.toFixed(3) +
      '  p90 ' + entry.p90.toFixed(3) +
      '  >0.2 ' + entry.overTolerance + '/' + entry.comparisons,
  )
}
const worst = complete
  .flatMap((row) => variantNames.map((name) => ({ shot: row.shot, region: row.region, variant: name, deviation: row.deviations[name] })))
  .sort((left, right) => right.deviation - left.deviation)
  .slice(0, 8)
for (const row of worst) {
  console.log('  worst ' + row.variant.padEnd(8) + ' ' + row.deviation.toFixed(3) + '  ' + row.shot + ' ' + row.region)
}
if (jsonPath !== null) {
  const report = {
    contract: 'tianlight-probe-noise v1',
    root,
    mode: all === true ? 'all' : 'default',
    tolerance: 0.2,
    cases: complete.length,
    summary,
    rows: complete,
  }
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
  console.log('json written: ' + jsonPath)
}
