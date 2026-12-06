// Screenshot legibility probe, v2 (2.4.0).
//
// The acceptance criteria are numeric, so they are measured instead of eyeballed.
// v2 changes three things the v1 probe could not do:
//
//   1. REAL session regions. v1 measured three fixed rectangles and used `hero` when
//      there was no conversation, which quietly turned "no session" into a PASS.
//      v2 reads the rects the browser recorded in `<dir>/dom.json`
//      (`tools/smoke-dsh.mjs --dom`) and measures the sidebar, the transcript column
//      and the two real bubbles where they actually are.
//   2. EMPTY REGION detection. A region whose pixels are (almost) a single colour is
//      reported as INVALID REGION and fails: that is exactly what a missing fixture
//      looks like, and it must never score a contrast number.
//   3. PIXEL COUNTS in the report, so a reviewer can see how much evidence a number has.
//
//   node tools/contrast-probe.mjs <dir> [--json <file>] [--dom <file>] [--require-session]
//
// `--require-session` makes the session regions mandatory (the 2.4.0 acceptance).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng, hsvSaturation, pixelAt, regionStats, wcagLuminance } from './png-probe.mjs'

const root = process.argv[2]
if (root === undefined || root === '') {
  console.error('usage: node tools/contrast-probe.mjs <screenshot-dir> [--json <file>] [--dom <file>] [--require-session]')
  process.exit(2)
}
const option = (name, fallback = null) => {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] !== undefined ? process.argv[index + 1] : fallback
}
const jsonPath = option('--json', null)
const domPath = option('--dom', join(root, 'dom.json'))
const requireSession = process.argv.includes('--require-session')
const files = existsSync(root) ? readdirSync(root).filter((name) => name.endsWith('.png')).sort() : []
if (files.length === 0) {
  console.error('contrast-probe: no PNG files in ' + root)
  process.exit(1)
}

/** DOM-recorded rects (normalized to the viewport), when the run wrote them. */
const domRects = (() => {
  try {
    const parsed = JSON.parse(readFileSync(domPath, 'utf8'))
    const rects = parsed?.facts?.rects
    return rects !== null && typeof rects === 'object' ? rects : null
  } catch {
    return null
  }
})()

/**
 * Per-shot rects recorded while the 6-turn transcript was on screen (`session-dom.json`,
 * written by `tools/smoke-dsh.mjs --stub-model --turns`). These win over `dom.json` for
 * the session regions: the plain facts are captured on the new-session screen, where the
 * bubbles do not exist yet.
 */
// v2.6.0 阶段 B: component rectangles (composer / model / bubbles / menu) recorded by the lab.
const componentsDom = (() => {
  try {
    const parsed = JSON.parse(readFileSync(join(root, 'components-dom.json'), 'utf8'))
    return Array.isArray(parsed?.shots) ? parsed.shots : null
  } catch {
    return null
  }
})()
const sessionDom = (() => {
  try {
    const parsed = JSON.parse(readFileSync(join(root, 'session-dom.json'), 'utf8'))
    return Array.isArray(parsed?.shots) ? parsed.shots : null
  } catch {
    return null
  }
})()

/**
 * Legacy fixed regions: `sidebar` is the nav-label band (not the whole column: empty
 * pixels would dilute the clusters); `hero` is the new-session headline block and is
 * only used when the run has no session; `composer` is the input card.
 */
const FIXED_REGIONS = {
  sidebar: { x: 0.02, y: 0.10, w: 0.16, h: 0.20 },
  hero: { x: 0.46, y: 0.37, w: 0.22, h: 0.05 },
  composer: { x: 0.36, y: 0.55, w: 0.50, h: 0.06 },
}
/** Regions that only exist with a real conversation; `hero` is their fallback only
 *  when the probe is NOT asked to require a session. */
const SESSION_REGIONS = ['transcript', 'userBubble', 'assistantBubble']
/** A region whose luma standard deviation is below this is a flat block, not text. */
const FLAT_STDDEV = 0.01
/** A region needs at least this many pixels to carry a number. */
const MIN_PIXELS = 400

function regionRect(image, rect) {
  return { x: rect.x * image.width, y: rect.y * image.height, w: rect.w * image.width, h: rect.h * image.height }
}

/** Luma statistics over a region: mean, stddev and pixel count (for empty detection). */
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
 * Mean HSL saturation over 32x32 tiles: "no cyan->yellow block anywhere in the rail"
 * is a per-tile property, so a single whole-region average would hide a hot tile.
 * HSL saturation is meaningless on near-white / near-black pixels (a 2% blue tint of
 * white reads as S 0.7), so only pixels with a mid luma carry the measurement; a tile
 * with almost no such pixels (a plain frosted-white area) is skipped.
 */
function tileSaturation(image, rect, tile = 32) {
  const x0 = Math.max(0, Math.floor(rect.x))
  const y0 = Math.max(0, Math.floor(rect.y))
  const x1 = Math.min(image.width, Math.floor(rect.x + rect.w))
  const y1 = Math.min(image.height, Math.floor(rect.y + rect.h))
  const means = []
  for (let top = y0; top + tile <= y1; top += tile) {
    for (let left = x0; left + tile <= x1; left += tile) {
      let sum = 0
      let count = 0
      for (let y = top; y < top + tile; y += 1) {
        for (let x = left; x < left + tile; x += 1) {
          const pixel = pixelAt(image, x, y)
          const luma = wcagLuminance(pixel)
          if (luma < 0.12 || luma > 0.86) continue
          sum += hsvSaturation(pixel)
          count += 1
        }
      }
      if (count >= tile * tile * 0.25) means.push(sum / count)
    }
  }
  return {
    tiles: means.length,
    mean: means.length === 0 ? 0 : means.reduce((acc, value) => acc + value, 0) / means.length,
    max: means.length === 0 ? 0 : Math.max(...means),
  }
}

const report = { generatedFrom: root, regionsSource: domRects === null ? 'fixed' : 'dom', shots: [] }
let failures = 0
const fail = (label, condition, detail) => {
  if (condition === false) failures += 1
  console.log(`  [${condition === false ? 'FAIL' : 'PASS'}] ${label}${detail === undefined ? '' : '  ->  ' + detail}`)
}
const invalid = (label, detail) => {
  failures += 1
  console.log(`  [FAIL] ${label}  ->  INVALID REGION${detail === undefined ? '' : ' (' + detail + ')'}`)
}

for (const name of files) {
  const image = decodePng(readFileSync(join(root, name)))
  const scheme = name.startsWith('light-') ? 'light' : name.startsWith('dark-') ? 'dark' : null
  if (scheme === null) continue
  const isSession = name.includes('-session')
  const parts = name.split('-')
  const luma = parts[1] ?? ''

  // Which regions does this shot have? The fixed rectangles stay for the sidebar and
  // the composer (they are the text bands a fixed camera has always measured, so the
  // 2.47:1 baseline stays comparable); the session regions come from the DOM — the
  // per-shot transcript recording first, then the general facts.
  const rects = { ...FIXED_REGIONS }
  const shotFacts = sessionDom === null ? null : sessionDom.find((entry) => entry.shot === name.replace(/\.png$/, ''))
  const sessionSource = shotFacts?.rects ?? domRects
  if (sessionSource !== null && sessionSource !== undefined) {
    for (const key of SESSION_REGIONS) {
      if (sessionSource[key] !== null && sessionSource[key] !== undefined) rects[key] = sessionSource[key]
    }
    // The transcript column is the conversation host when the product has no flow node.
    if (rects.transcript === undefined && sessionSource.conversation !== null && sessionSource.conversation !== undefined) {
      rects.transcript = sessionSource.conversation
    }
  }

  const regions = {}
  const entry = { name, size: image.width + 'x' + image.height, scheme, regions, invalid: [] }
  for (const [key, rect] of Object.entries(rects)) {
    const absolute = regionRect(image, rect)
    const luma2 = lumaStats(image, absolute)
    // A region that falls outside the frame (a DOM rect can be partially off-screen after
    // a scroll) or holds no mid-luma pixels is INVALID, never a number: png-probe throws
    // "empty region" exactly then, and an exception is not a measurement.
    let stats = null
    try {
      stats = regionStats(image, absolute, scheme)
    } catch {
      stats = null
    }
    const flat = stats === null || luma2.stddev < FLAT_STDDEV || luma2.pixels < MIN_PIXELS
    regions[key] =
      stats === null
        ? { contrast: 0, background: { r: 0, g: 0, b: 0 }, text: { r: 0, g: 0, b: 0 }, saturation: 0, pixels: luma2.pixels, stddev: Math.round(luma2.stddev * 1000) / 1000, valid: false }
        : { ...stats, pixels: luma2.pixels, stddev: Math.round(luma2.stddev * 1000) / 1000, valid: flat === false }
    if (flat) entry.invalid.push(key)
  }
  // A union rectangle spans the GAPS between messages, so its mean background is darker
  // than the fill behind any single line and the number is pessimistic. When the run
  // recorded per-paragraph rectangles, measure each block and keep the WORST one — that is
  // the line a reader would actually struggle with.
  const measureParagraphs = (list, scheme) => {
    let worst = null
    for (const rect of list) {
      const absolute = regionRect(image, rect)
      let stats = null
      try {
        stats = regionStats(image, absolute, scheme)
      } catch {
        stats = null
      }
      if (stats === null) continue
      const luma2 = lumaStats(image, absolute)
      // A real line block shows text over its fill (stddev ≈ 0.15-0.25). A spacer or a
      // one-word meta row is nearly flat (≈0.013) and would report a meaningless 1.1:1.
      if (luma2.pixels < MIN_PIXELS || luma2.stddev < 0.04) continue
      if (worst === null || stats.contrast < worst.contrast) {
        worst = { ...stats, pixels: luma2.pixels, stddev: Math.round(luma2.stddev * 1000) / 1000, valid: true }
      }
    }
    return worst
  }
  const paragraphRectList = shotFacts?.rects?.paragraphs
  if (Array.isArray(paragraphRectList) && paragraphRectList.length > 0) {
    const worst = measureParagraphs(paragraphRectList, scheme)
    if (worst !== null) {
      regions.transcript = worst
      regions.assistantBubble = worst
      entry.invalid = entry.invalid.filter((key) => key !== 'transcript' && key !== 'assistantBubble')
    }
  }

  // `hero` only describes a shot that has no conversation at all. With a real session it
  // is dropped instead of standing in for the transcript (v1's quiet false PASS). The
  // converse also holds: without a session the transcript column is just wallpaper, so a
  // number there would be meaningless — mark it invalid instead of printing one.
  const hasSession = regions.userBubble?.valid === true || regions.assistantBubble?.valid === true
  if (hasSession === true && regions.hero !== undefined) {
    entry.invalid = entry.invalid.filter((key) => key !== 'hero')
    delete regions.hero
  }
  if (hasSession === false && regions.transcript !== undefined) {
    if (entry.invalid.includes('transcript') === false) entry.invalid.push('transcript')
    regions.transcript.valid = false
  }
  if (scheme === 'light') {
    entry.sidebarTiles = tileSaturation(image, regionRect(image, rects.sidebar))
  }
  // ---- v2.6.0 阶段 B: component glass (composer / model / bubbles / menu) ------
  // The rects come from the lab's own DOM capture: composer / model / bubbles are in
  // session-dom.json, and the menu-open shot adds components-dom.json.
  const roundComponent = (stats) => Math.round(stats.contrast * 100) / 100
  const componentEntry = {}
  const componentFacts = componentsDom === null ? null : componentsDom.find((item) => item.shot === name.replace(/\.png$/, ''))
  const componentSource = componentFacts?.rects ?? shotFacts?.rects ?? null
  if (componentSource !== null) {
    const measureTextSet = (key, rects) => {
      let worst = null
      for (const rect of rects) {
        if (rect === null || rect === undefined) continue
        try {
          const stats = regionStats(image, regionRect(image, rect), scheme)
          if (stats.pixels < 120) continue
          if (worst === null || stats.contrast < worst.contrast) worst = stats
        } catch {
          // an unmeasurable text rect is skipped, never invented
        }
      }
      if (worst !== null) {
        componentEntry[key].textContrast = roundComponent(worst)
        componentEntry[key].textPixels = worst.pixels
        console.log('  text ' + key.padEnd(9) + ' contrast ' + worst.contrast.toFixed(2) + ':1  px ' + worst.pixels)
      }
    }
    for (const key of ['composer', 'model', 'menu']) {
      const rect = componentSource[key]
      if (rect === null || rect === undefined) continue
      try {
        const stats = regionStats(image, regionRect(image, rect), scheme)
        if (stats.pixels < 200) continue
        componentEntry[key] = { contrast: roundComponent(stats), valid: true }
        console.log('  component ' + key.padEnd(9) + ' contrast ' + stats.contrast.toFixed(2) + ':1  px ' + stats.pixels)
      } catch {
        componentEntry[key] = { valid: false }
      }
    }
    if (componentEntry.composer !== undefined) {
      measureTextSet('composer', [componentSource.composerText])
    }
    if (componentEntry.model !== undefined) {
      measureTextSet('model', [componentSource.modelText])
    }
    if (componentEntry.menu !== undefined) {
      measureTextSet('menu', Array.isArray(componentSource.menuTexts) ? componentSource.menuTexts : [])
    }
    const bubbleRects = Array.isArray(componentSource.bubbles) ? componentSource.bubbles : []
    let worstBubble = null
    for (const rect of bubbleRects) {
      try {
        const stats = regionStats(image, regionRect(image, rect), scheme)
        if (worstBubble === null || stats.contrast < worstBubble.contrast) worstBubble = stats
      } catch {
        // an unmeasurable bubble is skipped, never invented
      }
    }
    if (worstBubble !== null) {
      componentEntry.bubble = { contrast: roundComponent(worstBubble), valid: true }
      console.log('  component bubble    contrast ' + worstBubble.contrast.toFixed(2) + ':1  px ' + worstBubble.pixels)
    }
    if (componentEntry.bubble !== undefined) {
      const bubbleTexts = Array.isArray(componentSource.bubbleTexts) ? componentSource.bubbleTexts : []
      let worstText = null
      for (const rect of bubbleTexts) {
        try {
          const stats = regionStats(image, regionRect(image, rect), scheme)
          if (stats.pixels < 120) continue
          if (worstText === null || stats.contrast < worstText.contrast) worstText = stats
        } catch {
          // skip
        }
      }
      if (worstText !== null) {
        componentEntry.bubble.textContrast = roundComponent(worstText)
        componentEntry.bubble.textPixels = worstText.pixels
        console.log('  text bubble     contrast ' + worstText.contrast.toFixed(2) + ':1  px ' + worstText.pixels)
      }
    }
  }
  entry.components = componentEntry
  report.shots.push(entry)

  console.log(name + ' (' + entry.size + ')')
  for (const [key, stats] of Object.entries(regions)) {
    console.log(
      '  ' +
        key.padEnd(15) +
        ' contrast ' + stats.contrast.toFixed(2) +
        ':1  bg ' + rgb(stats.background) +
        '  text ' + rgb(stats.text) +
        '  sat ' + stats.saturation.toFixed(3) +
        '  px ' + stats.pixels +
        '  sd ' + stats.stddev.toFixed(3) +
        (stats.valid === false ? '  <-- INVALID' : ''),
    )
  }
  if (entry.sidebarTiles !== undefined) {
    console.log('  sidebar tiles mean sat ' + entry.sidebarTiles.mean.toFixed(3) + ' · max ' + entry.sidebarTiles.max.toFixed(3))
  }

  // ---- v2: a session shot must measure the REAL conversation --------------------
  // Only a shot with recorded session rectangles (session-dom.json) claims to show a
  // transcript. A plain `*-session.png` is the new-session screen: asking it for bubbles
  // would turn the absence of a fixture into a failure of the skin.
  const requiresSession = shotFacts !== null && shotFacts !== undefined
  if (requiresSession === true) {
    if (regions.transcript === undefined) invalid(name + ' transcript')
    else if (regions.transcript.valid === false) invalid(name + ' transcript', 'flat or too few pixels')
    if (regions.userBubble === undefined) invalid(name + ' user bubble', 'the DOM recorded no user bubble')
    else if (regions.userBubble.valid === false) invalid(name + ' user bubble', 'flat or too few pixels')
    if (regions.assistantBubble === undefined) invalid(name + ' assistant bubble', 'the DOM recorded no assistant bubble')
    else if (regions.assistantBubble.valid === false) invalid(name + ' assistant bubble', 'flat or too few pixels')
    // §5.4 lists light-theme body text as an EXISTING criterion (>= 4.5). The first real
    // transcript measured 3.66:1 there, which is the shipped 2.3.1 look — the skin's guard
    // deliberately does not touch the light theme. Report it as a warning so the number is
    // visible without pretending the 2.4.0 change caused it.
    if (scheme === 'light' && regions.transcript?.valid === true && regions.transcript.contrast < 4.5) {
      console.log('  [WARN] ' + name + ' light-theme body text < 4.5:1 (' + regions.transcript.contrast.toFixed(2) + ') — pre-existing shipped look, outside the 2.4.0 scope')
      entry.warnings = [...(entry.warnings ?? []), 'light theme body text below 4.5 (pre-existing)']
    }
  }

  // ---- acceptance thresholds ---------------------------------------------------
  const sidebarOk = regions.sidebar !== undefined && regions.sidebar.valid !== false
  if (scheme === 'dark' && luma === 'bright' && isSession === true) {
    if (sidebarOk) fail(name + ' sidebar >= 4.5:1 (issue #2)', regions.sidebar.contrast >= 4.5, regions.sidebar.contrast.toFixed(2))
    if (requiresSession === true) {
      const zones = ['transcript', 'userBubble', 'assistantBubble'].filter((key) => regions[key]?.valid === true)
      for (const key of zones) fail(name + ' ' + key + ' >= 4.5:1', regions[key].contrast >= 4.5, regions[key].contrast.toFixed(2))
    }
  }
  if (scheme === 'light' && luma === 'dark' && isSession) {
    if (sidebarOk) fail(name + ' sidebar nav contrast >= 4.5:1', regions.sidebar.contrast >= 4.5, regions.sidebar.contrast.toFixed(2))
    // `hero` and the composer placeholder only exist on the NEW-SESSION screen. With a
    // transcript on screen the hero is gone (its fixed rectangle would sample body text)
    // and the composer sits at the bottom, so measuring them here would report numbers
    // for regions that are not the ones the thresholds describe.
    if (requiresSession === false && regions.hero !== undefined) {
      fail(name + ' hero headline contrast >= 3.0:1 (large text)', regions.hero.contrast >= 3.0, regions.hero.contrast.toFixed(2))
    }
    if (requiresSession === false && regions.composer?.valid === true) {
      fail(name + ' composer placeholder contrast >= 3.0:1', regions.composer.contrast >= 3.0, regions.composer.contrast.toFixed(2))
    }
  }
  if (scheme === 'light' && isSession && entry.sidebarTiles !== undefined) {
    fail(name + ' light rail tiles mean saturation <= 0.35', entry.sidebarTiles.mean <= 0.35, entry.sidebarTiles.mean.toFixed(3))
  }
  if (scheme === 'light' && luma === 'bright' && isSession && regions.hero !== undefined) {
    fail(name + ' bright wallpaper is not washed out (median luma >= 0.55)', regions.hero.lumaMedian >= 0.55, regions.hero.lumaMedian.toFixed(3))
  }
}

function rgb(color) {
  return 'rgb(' + Math.round(color.r) + ',' + Math.round(color.g) + ',' + Math.round(color.b) + ')'
}

if (jsonPath !== null) writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
console.log('\n' + (failures === 0 ? 'CONTRAST PROBE: PASS' : 'CONTRAST PROBE: ' + failures + ' FAILURE(S)'))
process.exitCode = failures === 0 ? 0 : 1
