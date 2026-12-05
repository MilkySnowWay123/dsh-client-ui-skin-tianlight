// v2.6.0 acceptance §A9.1: high-frequency synthetic wallpapers for the lab matrix.
//
// The v2.3.0 matrix wallpapers (MATRIX_WALLPAPERS in tools/smoke-dsh.mjs) are four-stop
// smooth gradients: they can only exercise the average-luma path of the legibility guard.
// The §A9 redesign has to hold up where sampling is fooled by LOCAL light -- a bright gap
// between clouds, a narrow horizon band, sun through backlit branches -- so the lab needs
// wallpapers carrying hundreds of small light/dark shapes instead of one smooth ramp.
//
// Three families, each generated at 16:9 (1600x900) and 4:3 (1200x900). The lab viewport
// is fixed 1280x900, so both non-16:10 aspects exercise the skin's cover crop; nothing
// here assumes the wallpaper is displayed 1:1.
//
// Everything is deterministic: a seeded PRNG plus one-decimal coordinates. Two runs write
// byte-identical files, so a pixel diff between runs means the SKIN changed, not the
// fixture. No encoder and no network: the files are plain SVG, written by
// `ensureHfWallpapers()` into the installed skin's assets/ directory exactly like the
// v2.3.0 wallpapers (each is well under 300 KB).

/** The six lab wallpapers: three families x {16:9, 4:3}. Capture order follows this list. */
export const HF_WALLPAPERS = [
  { id: 'hf-clouds-169', family: 'clouds', aspect: '169', width: 1600, height: 900 },
  { id: 'hf-clouds-43', family: 'clouds', aspect: '43', width: 1200, height: 900 },
  { id: 'hf-horizon-169', family: 'horizon', aspect: '169', width: 1600, height: 900 },
  { id: 'hf-horizon-43', family: 'horizon', aspect: '43', width: 1200, height: 900 },
  { id: 'hf-trees-169', family: 'trees', aspect: '169', width: 1600, height: 900 },
  { id: 'hf-trees-43', family: 'trees', aspect: '43', width: 1200, height: 900 },
]

/** mulberry32: tiny deterministic PRNG so a fixture never depends on Math.random(). */
function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** FNV-1a over the wallpaper id: different aspect ratios get different placements. */
function seedOf(text) {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** One-decimal numbers keep the files small and the output byte-identical. */
function n(value) {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

function range(rng, min, max) {
  return min + rng() * (max - min)
}

/**
 * Family 1: 云缝里透光的天空 -- mid-tone cloud masses with bright light gaps behind them.
 * 168 bright gap glows/polygons + 90 hard-edged slivers are drawn FIRST, then 210 cloud
 * puffs and 130 dark cloud edges are drawn over them, which cuts the glows into the small
 * irregular slivers a real sky produces. Small-scale luminance alternates at every few
 * pixels, so an averaged local sample cannot represent the region honestly.
 */
function cloudsFamily(width, height, rng) {
  const parts = [
    '<defs>' +
      '<linearGradient id="sky" x1="0" y1="0" x2="0.18" y2="1">' +
      '<stop offset="0" stop-color="#213f5b"/><stop offset="0.46" stop-color="#5b85a7"/>' +
      '<stop offset="0.74" stop-color="#a8c6dc"/><stop offset="1" stop-color="#e2ecf1"/>' +
      '</linearGradient>' +
      '<radialGradient id="gap"><stop offset="0" stop-color="#fffdf0"/>' +
      '<stop offset="0.4" stop-color="#fff0b8"/><stop offset="1" stop-color="#ffe6a0" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="puff"><stop offset="0" stop-color="#7f98ae" stop-opacity="0.9"/>' +
      '<stop offset="0.66" stop-color="#70899f" stop-opacity="0.72"/>' +
      '<stop offset="1" stop-color="#63798f" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<rect width="' + width + '" height="' + height + '" fill="url(#sky)"/>',
  ]
  // 1. bright light gaps behind the cloud masses (the high-frequency light sources).
  for (let index = 0; index < 168; index += 1) {
    const cx = range(rng, -24, width + 24)
    const cy = range(rng, -24, height + 24)
    const radius = range(rng, 6, 34)
    if (index % 5 === 0) {
      // Irregular polygon: a cloud hole is never a perfect circle.
      const sides = 5 + Math.floor(rng() * 3)
      const points = []
      for (let side = 0; side < sides; side += 1) {
        const angle = (Math.PI * 2 * side) / sides
        const spread = radius * range(rng, 0.55, 1.25)
        points.push(n(cx + Math.cos(angle) * spread) + ',' + n(cy + Math.sin(angle) * spread))
      }
      parts.push('<polygon points="' + points.join(' ') + '" fill="#fff4cf" opacity="' + n(range(rng, 0.55, 0.95)) + '"/>')
    } else {
      parts.push('<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(radius) + '" fill="url(#gap)" opacity="' + n(range(rng, 0.7, 1)) + '"/>')
    }
  }
  // 2. hard-edged slivers: 3-14 px of direct light, the smallest detail in the frame.
  for (let index = 0; index < 90; index += 1) {
    parts.push(
      '<ellipse cx="' + n(range(rng, 0, width)) + '" cy="' + n(range(rng, 0, height)) +
        '" rx="' + n(range(rng, 1, 7)) + '" ry="' + n(range(rng, 0.6, 3)) +
        '" fill="#fff9e2" opacity="' + n(range(rng, 0.5, 1)) + '"/>',
    )
  }
  // 3. cloud masses over the gaps. Overlapping translucent puffs leave bright slits.
  for (let index = 0; index < 210; index += 1) {
    parts.push(
      '<circle cx="' + n(range(rng, -40, width + 40)) + '" cy="' + n(range(rng, -30, height + 30)) +
        '" r="' + n(range(rng, 14, 74)) + '" fill="url(#puff)" opacity="' + n(range(rng, 0.5, 0.95)) + '"/>',
    )
  }
  // 4. small darker cloud edges deepen the local contrast between mass and gap.
  for (let index = 0; index < 130; index += 1) {
    parts.push(
      '<ellipse cx="' + n(range(rng, 0, width)) + '" cy="' + n(range(rng, 0, height)) +
        '" rx="' + n(range(rng, 5, 24)) + '" ry="' + n(range(rng, 2, 9)) +
        '" fill="#4c637a" opacity="' + n(range(rng, 0.22, 0.6)) + '"/>',
    )
  }
  return parts.join('')
}

/**
 * Family 2: 地平线亮带 + 暗前景 -- a narrow high-luminance band across the frame, with a
 * near-black foreground. 150 fine bright slivers inside the band plus 90 dark notches
 * break the band itself, and 180 small dark rects/circles with varying luma give the
 * foreground its noise-like texture. Both the brightest and the darkest local patches sit
 * inside the text zones.
 */
function horizonFamily(width, height, rng) {
  const bandTop = Math.round(height * 0.515)
  const bandHeight = Math.max(34, Math.round(height * 0.055))
  const bandBottom = bandTop + bandHeight
  const parts = [
    '<defs>' +
      '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#070b12"/><stop offset="0.55" stop-color="#111b26"/>' +
      '<stop offset="0.95" stop-color="#243444"/><stop offset="1" stop-color="#33465a"/>' +
      '</linearGradient>' +
      '<linearGradient id="band" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffe9a8"/><stop offset="0.38" stop-color="#fff6c9"/>' +
      '<stop offset="0.62" stop-color="#ffd169"/><stop offset="1" stop-color="#e8a63f"/>' +
      '</linearGradient>' +
      '<linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#141b23"/><stop offset="0.45" stop-color="#080c11"/>' +
      '<stop offset="1" stop-color="#030507"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<rect width="' + width + '" height="' + height + '" fill="url(#sky)"/>',
  ]
  // 1. dust / faint stars in the dark upper sky: small luma variation, no smooth wash.
  for (let index = 0; index < 130; index += 1) {
    parts.push(
      '<circle cx="' + n(range(rng, 0, width)) + '" cy="' + n(range(rng, 0, bandTop)) +
        '" r="' + n(range(rng, 0.5, 2.2)) + '" fill="#2c3d4f" opacity="' + n(range(rng, 0.25, 0.85)) + '"/>',
    )
  }
  // 2. the bright band: a gradient base plus 150 fine warm slivers of varying luma. The
  //    slivers are 1-4 px tall, so local averaging sees a bright/dark alternation.
  parts.push('<rect x="0" y="' + bandTop + '" width="' + width + '" height="' + bandHeight + '" fill="url(#band)"/>')
  for (let index = 0; index < 30; index += 1) {
    const sliverTop = range(rng, bandTop - 6, bandBottom - 2)
    parts.push(
      '<rect x="' + n(range(rng, 0, width)) + '" y="' + n(sliverTop) +
        '" width="' + n(range(rng, 8, 90)) + '" height="' + n(range(rng, 1, 5)) +
        '" fill="#fffdf2" opacity="' + n(range(rng, 0.45, 0.95)) + '"/>',
    )
  }
  for (let index = 0; index < 150; index += 1) {
    const colors = ['#fffbe0', '#ffe08a', '#fff2b6', '#d99a3c', '#fff6d2']
    parts.push(
      '<rect x="' + n(range(rng, 0, width)) + '" y="' + n(range(rng, bandTop, bandBottom)) +
        '" width="' + n(range(rng, 2, 38)) + '" height="' + n(range(rng, 1, 4)) +
        '" fill="' + colors[Math.floor(rng() * colors.length)] + '" opacity="' + n(range(rng, 0.35, 0.95)) + '"/>',
    )
  }
  // 3. dark notches cutting into the band (distant land / posts): keeps the band ragged.
  for (let index = 0; index < 90; index += 1) {
    const colors = ['#4a3a18', '#6b5222', '#2a2414', '#8a6a2c']
    parts.push(
      '<rect x="' + n(range(rng, 0, width)) + '" y="' + n(range(rng, bandTop, bandBottom - 1)) +
        '" width="' + n(range(rng, 1, 12)) + '" height="' + n(range(rng, 1, 3)) +
        '" fill="' + colors[Math.floor(rng() * colors.length)] + '" opacity="' + n(range(rng, 0.4, 0.9)) + '"/>',
    )
  }
  // 4. dark foreground with noise-like texture: 240 small shapes of varying (low) luma,
  //    plus 60 faint glints close under the band so the foreground is never a flat black
  //    block (a slow sample must not be able to call it one colour).
  parts.push('<rect x="0" y="' + bandBottom + '" width="' + width + '" height="' + (height - bandBottom) + '" fill="url(#ground)"/>')
  for (let index = 0; index < 240; index += 1) {
    const colors = ['#05080c', '#0b1118', '#121a23', '#1b2530', '#2a3440', '#34404c', '#3d4a56']
    parts.push(
      '<rect x="' + n(range(rng, 0, width)) + '" y="' + n(range(rng, bandBottom, height)) +
        '" width="' + n(range(rng, 1, 20)) + '" height="' + n(range(rng, 1, 6)) +
        '" fill="' + colors[Math.floor(rng() * colors.length)] + '" opacity="' + n(range(rng, 0.45, 1)) + '"/>',
    )
  }
  for (let index = 0; index < 60; index += 1) {
    parts.push(
      '<circle cx="' + n(range(rng, 0, width)) + '" cy="' + n(range(rng, bandBottom, bandBottom + height * 0.16)) +
        '" r="' + n(range(rng, 0.8, 4.2)) + '" fill="' + (index % 3 === 0 ? '#4b4a42' : '#6b5a38') +
        '" opacity="' + n(range(rng, 0.25, 0.6)) + '"/>',
    )
  }
  return parts.join('')
}

/**
 * Family 3: 逆光树影 -- backlit tree silhouettes (dark fine branches) against a bright sky,
 * plus small bright sky gaps. Five trees give ~700 one-to-four-pixel branch segments, and
 * 170 bright gap glows plus 60 hard specks are layered behind/around them. The frame has
 * both the brightest (sun/sky) and darkest (trunk/branches/ground) local patches, and the
 * bright gaps are small enough that a coarse sample always includes dark branches too.
 */
function treesFamily(width, height, rng) {
  const ground = Math.round(height * 0.9)
  const parts = [
    '<defs>' +
      '<linearGradient id="sky" x1="0" y1="0" x2="0.12" y2="1">' +
      '<stop offset="0" stop-color="#a9c9e4"/><stop offset="0.52" stop-color="#ffe3a3"/>' +
      '<stop offset="0.82" stop-color="#ffd07d"/><stop offset="1" stop-color="#f6b45f"/>' +
      '</linearGradient>' +
      '<radialGradient id="sun"><stop offset="0" stop-color="#fffef4"/>' +
      '<stop offset="0.45" stop-color="#fff6cf" stop-opacity="0.85"/>' +
      '<stop offset="1" stop-color="#ffe6a8" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="gap"><stop offset="0" stop-color="#fffef8"/>' +
      '<stop offset="0.55" stop-color="#fff4c8" stop-opacity="0.8"/>' +
      '<stop offset="1" stop-color="#ffeab0" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<rect width="' + width + '" height="' + height + '" fill="url(#sky)"/>' +
      // The low sun: the brightest large region, deliberately behind the branches.
      '<circle cx="' + n(width * 0.64) + '" cy="' + n(height * 0.34) + '" r="' + n(height * 0.24) + '" fill="url(#sun)"/>',
  ]
  // 1. bright sky gaps behind the silhouettes.
  for (let index = 0; index < 170; index += 1) {
    parts.push(
      '<circle cx="' + n(range(rng, 0, width)) + '" cy="' + n(range(rng, 0, ground)) +
        '" r="' + n(range(rng, 1.5, 14)) + '" fill="url(#gap)" opacity="' + n(range(rng, 0.55, 1)) + '"/>',
    )
  }
  // 2. backlit tree silhouettes: recursive binary branching, ~760 segments whose stroke
  //    width tapers from a 6-9 px trunk to hair-thin twigs. The dark detail is fine enough
  //    that any coarse sample also covers bright sky.
  const segment = (x0, y0, x1, y1, strokeWidth) => {
    parts.push(
      '<path d="M' + n(x0) + ' ' + n(y0) + 'L' + n(x1) + ' ' + n(y1) +
        '" stroke="#05090a" stroke-width="' + n(strokeWidth) + '" stroke-linecap="round" fill="none"/>',
    )
  }
  const limbTips = []
  const branch = (x0, y0, angle, length, strokeWidth, depth) => {
    const x1 = x0 + Math.cos(angle) * length
    const y1 = y0 - Math.sin(angle) * length
    segment(x0, y0, x1, y1, strokeWidth)
    if (depth <= 0) {
      limbTips.push([x1, y1])
      // Two hair-thin twigs at every terminal: the smallest dark details in the frame.
      for (let twig = 0; twig < 2; twig += 1) {
        const twigAngle = angle + range(rng, -0.7, 0.7)
        const twigLength = range(rng, 2, 8)
        segment(x1, y1, x1 + Math.cos(twigAngle) * twigLength, y1 - Math.sin(twigAngle) * twigLength, 0.7)
      }
      return
    }
    for (let child = 0; child < 2; child += 1) {
      const spread = (child === 0 ? -1 : 1) * range(rng, 0.3, 0.72) + range(rng, -0.12, 0.12)
      branch(x1, y1, angle + spread, length * range(rng, 0.66, 0.8), Math.max(0.7, strokeWidth * 0.64), depth - 1)
    }
  }
  const trees = [
    { x: 0.05, reach: 0.23, width: 7.5, lean: -0.06 },
    { x: 0.2, reach: 0.27, width: 6.5, lean: 0.05 },
    { x: 0.37, reach: 0.2, width: 5.5, lean: -0.04 },
    { x: 0.55, reach: 0.29, width: 8.5, lean: 0.03 },
    { x: 0.74, reach: 0.22, width: 6, lean: -0.05 },
    { x: 0.9, reach: 0.26, width: 7, lean: 0.04 },
  ]
  for (const tree of trees) branch(width * tree.x, ground, Math.PI / 2 + tree.lean, height * tree.reach, tree.width, 6)
  // Leaf clumps at some branch terminals give the canopy a ragged silhouette edge.
  for (const [tipX, tipY] of limbTips) {
    if (rng() > 0.4) continue
    parts.push(
      '<ellipse cx="' + n(tipX) + '" cy="' + n(tipY) + '" rx="' + n(range(rng, 3, 12)) + '" ry="' + n(range(rng, 2, 5)) +
        '" fill="#070b09" opacity="' + n(range(rng, 0.5, 0.95)) + '"/>',
    )
  }
  // 3. ground silhouette plus small dark texture shapes.
  parts.push('<rect x="0" y="' + ground + '" width="' + width + '" height="' + (height - ground) + '" fill="#040806"/>')
  for (let index = 0; index < 90; index += 1) {
    parts.push(
      '<rect x="' + n(range(rng, 0, width)) + '" y="' + n(range(rng, ground - 6, height)) +
        '" width="' + n(range(rng, 1, 18)) + '" height="' + n(range(rng, 1, 4)) +
        '" fill="#0b1410" opacity="' + n(range(rng, 0.4, 0.9)) + '"/>',
    )
  }
  // 4. foreground specks: small hard bright gaps in front of the branches (sun flare).
  for (let index = 0; index < 70; index += 1) {
    parts.push(
      '<circle cx="' + n(range(rng, 0, width)) + '" cy="' + n(range(rng, 0, ground)) +
        '" r="' + n(range(rng, 0.6, 3.2)) + '" fill="#fffbe8" opacity="' + n(range(rng, 0.55, 1)) + '"/>',
    )
  }
  return parts.join('')
}

const FAMILIES = { clouds: cloudsFamily, horizon: horizonFamily, trees: treesFamily }

/** Deterministic SVG source for one HF wallpaper entry (see HF_WALLPAPERS). */
export function hfWallpaperSvg(entry) {
  const build = FAMILIES[entry.family]
  if (build === undefined) throw new Error('unknown high-frequency wallpaper family: ' + String(entry.family))
  const rng = mulberry32(seedOf(entry.id))
  const body = build(entry.width, entry.height, rng)
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + entry.width + '" height="' + entry.height +
    '" viewBox="0 0 ' + entry.width + ' ' + entry.height + '">' +
    '<!-- tianlight lab high-frequency wallpaper: ' + entry.family + ' ' + entry.aspect + ' -->' +
    body +
    '</svg>\n'
  )
}
