// Strict acceptance summary (v2.6.0): re-read the evidence the lab already produced and
// print ONE markdown report. The tool never measures a number twice, never invents one and
// never fills a gap with 0: every row either carries a value read from the named JSON/PNG or
// says 未取证 (not measured) together with the reason.
//
// Why this gate exists: the v2.6.0 acceptance table mixes six independent evidence sources.
//   <session>/contrast.json        6-turn contrast + high-frequency-wallpaper contrast
//   <matrix>/*.png vs -baseline    per-pixel unchanged / dark-parity evidence (8/255)
//   <referee>/model-vs-probe.json  model-predicted vs pixel-measured contrast
//   <perf>/surfaces-dom.json       model.status.perf per shot
//   <matrix>/matrix.json           theme-switch timing (switchTiming / switchTimings)
//   npm run check                  cannot run here -> reported as 未运行（由 lead 单独执行）
// Copying numbers out of these by hand is exactly where "a number that looks right" comes
// from the wrong shot. This summary re-derives every acceptance line from the exact
// file+shot it belongs to, labels every unmeasured row instead of printing a 0, and writes a
// machine-readable report so two lab runs can be diffed.
//
//   node tools/acceptance-summary.mjs --session <dir> --matrix <dir> --baseline <dir>
//        [--perf <dir>] [--referee <dir>] [--json <file>]
//
//   --session   session matrix dir: contrast.json, session-dom.json, *.png
//   --matrix    no-stub appearance matrix dir: contrast.json, matrix.json, *.png
//   --baseline  v2.5.1 baseline dir with the same *.png names as --matrix
//   --perf      dir whose surfaces-dom.json has model.status.perf per shot
//               (default: --matrix if that dir has surfaces-dom.json, else --session)
//   --referee   dir with model-vs-probe.json (default --session; absent -> 未取证)
//   --json      write { sections, rows } JSON next to the markdown
//
// Report sections: 验收线 / 逐像素 / 模型 vs 探针 / 性能 / 主题切换 / npm run check.
// Thresholds live in the small constant table below (docs/ACCEPTANCE-v2.6.0.md §1); this tool
// does not read or modify the docs, so the gate and the report cannot drift apart silently.
// The lab (tools/smoke-dsh.mjs) writes `switchTiming`/`switchTimings`, NOT `revealTiming`/
// `reveal` — both names are accepted, but only switch timings carry a documented threshold;
// reveal fields are shown as raw evidence and never turned into a verdict.
//
// Exit code: 0 whenever the report was printed (missing evidence is a 未取证 section, not a
// crash); 2 only for invalid CLI arguments. No network, no child processes.
//
// Pure helpers are exported so a future tools/test.mjs case can pin the maths:
//   percentile(sortedValues, q)        -> value at 0-based rank floor(q * n) | null
//   pixelDiff(a, b, threshold = 8)     -> { comparable, differing, total, permille, maxDelta }
//   readContrastRegion(shot, region)   -> { value, reason, note }   (contrast.json region)
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodePng } from './png-probe.mjs'

const CONTRACT = 'tianlight-acceptance-summary v1'
const USAGE =
  'usage: node tools/acceptance-summary.mjs --session <dir> --matrix <dir> --baseline <dir> [--perf <dir>] [--referee <dir>] [--json <file>]'

/**
 * The six gated acceptance lines (docs/ACCEPTANCE-v2.6.0.md §1). Kept as a constant table:
 * the docs state the thresholds, the tool owns them, and a row is PASS only when the named
 * shot/region produced a valid number from `contrast.json`.
 */
const ACCEPTANCE_SPECS = [
  { id: 'dark-mid-sidebar', label: '深色 × 中亮 侧栏', shot: 'dark-mid-session-6turns.png', region: 'sidebar', threshold: 5.0 },
  { id: 'dark-mid-transcript', label: '深色 × 中亮 正文', shot: 'dark-mid-session-6turns.png', region: 'transcript', threshold: 5.0 },
  { id: 'light-dark-transcript', label: '浅色 × 暗 正文', shot: 'light-dark-session-6turns.png', region: 'transcript', threshold: 5.0 },
  { id: 'light-mid-transcript', label: '浅色 × 中 正文', shot: 'light-mid-session-6turns.png', region: 'transcript', threshold: 6.0 },
  { id: 'dark-bright-sidebar', label: '深色 × 亮 侧栏', shot: 'dark-bright-session-6turns.png', region: 'sidebar', threshold: 6.0 },
  { id: 'dark-dark-transcript', label: '深色 × 暗 正文', shot: 'dark-dark-session-6turns.png', region: 'transcript', threshold: 12.0 },
]
/** High-frequency wallpapers: 6 combinations per scheme, measured on the 6-turn transcript. */
const HF_SCHEMES = ['dark', 'light']
const HF_SCHEME_LABELS = { dark: '深色', light: '浅色' }
const HF_SHOT_PATTERN = /-hf-.*-session-6turns\.png$/i
const HF_EXPECTED = 6
const HF_THRESHOLD = 4.8
/** Per-pixel channel threshold, same as tools/png-diff.mjs (JPEG-free PNG antialiasing). */
const PIXEL_CHANNEL_THRESHOLD = 8
/** Theme-switch acceptance (docs §1): settled <= 700 ms and no long task > 50 ms. */
const SWITCH_SETTLED_LIMIT_MS = 700
const SWITCH_LONG_TASK_LIMIT_MS = 50
/** Single guard evaluation budget (docs §1/§4): <= 8 ms. */
const PERF_BUDGET_MS = 8
/** Fallback only when model-vs-probe.json carries no tolerance field. */
const REFEREE_TOLERANCE_FALLBACK = 0.2
/** Long raw JSON values (unknown reveal shapes) are truncated in the markdown only. */
const RAW_EVIDENCE_LIMIT = 400

const STATUS_LABELS = { pass: 'PASS', fail: 'FAIL', 'not-measured': '未取证', info: '—' }

// ---- small helpers ---------------------------------------------------------
/** Paths are shown with forward slashes so the markdown reads the same on Windows. */
function displayPath(path) {
  return String(path).split('\\').join('/')
}

/** A real number wins, numeric strings are tolerated (hand-edited lab JSON), else null. */
function numberOrNull(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && Array.isArray(value) === false
}

function hasOwn(object, key) {
  return isPlainObject(object) && Object.prototype.hasOwnProperty.call(object, key)
}

function statusLabel(status) {
  return STATUS_LABELS[status] ?? String(status)
}

/** Fixed-decimal display for a measured number; null renders as the not-measured dash. */
function formatNumber(value, digits = 2) {
  const number = numberOrNull(value)
  return number === null ? '—' : number.toFixed(digits)
}

/** Milliseconds are printed with one decimal, like the acceptance report. */
function formatMs(value) {
  return formatNumber(value, 1)
}

/** Markdown table builder (keeps every section's formatting identical). */
function markdownTable(headers, aligns, rows) {
  const separator = headers.map((_, index) => {
    if (aligns[index] === 'right') return '---:'
    if (aligns[index] === 'center') return ':---:'
    return '---'
  })
  return ['| ' + headers.join(' | ') + ' |', '| ' + separator.join(' | ') + ' |', ...rows.map((cells) => '| ' + cells.join(' | ') + ' |')]
}

/**
 * Read one JSON file. Returns `{ ok: true, value }` or `{ ok: false, code, message }`
 * instead of throwing: every caller turns a failure into a 未取证 line, never into a 0.
 */
function readJsonSafe(path) {
  try {
    // Strip a UTF-8 BOM: a snapshot edited by hand in PowerShell is still the same JSON.
    return { ok: true, value: JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) }
  } catch (error) {
    const code = error !== null && typeof error === 'object' ? error.code : undefined
    return { ok: false, code, message: error instanceof Error ? error.message : String(error) }
  }
}

function describeReadError(path, failure) {
  const shown = displayPath(path)
  if (failure.code === 'ENOENT') return shown + ' 不存在'
  if (failure.code === 'EISDIR') return shown + ' 是目录，不是 JSON 文件'
  return shown + ' 无法读取或解析：' + failure.message
}

/** PNG names of a directory, sorted; a missing/unreadable directory yields [] (caller reports it). */
function listPngs(dir) {
  try {
    return readdirSync(dir)
      .filter((name) => /\.png$/i.test(name))
      .sort()
  } catch {
    return []
  }
}

function truncateRaw(value) {
  let text
  try {
    text = JSON.stringify(value)
  } catch {
    text = String(value)
  }
  return text.length <= RAW_EVIDENCE_LIMIT ? text : text.slice(0, RAW_EVIDENCE_LIMIT) + '…'
}

// ---- pure maths (exported for tests) --------------------------------------

/**
 * Percentile of an ASCENDING sorted numeric array.
 *
 * Method: 0-based rank `floor(q * n)`, clamped to the last sample. This is the method the
 * v2.6.0 report used for `p50 74.1 / p90 98.1 / max 152.6` on the 24-shot perf matrix and
 * `p50 25.7 / p90 105.0` on the 50-shot session matrix; plain linear interpolation would
 * print different numbers for the same evidence (73.3 / 98.1 / 83.0). The summary must
 * reproduce the documented numbers or say why, so the report prints this method explicitly.
 */
export function percentile(sortedValues, q) {
  if (Array.isArray(sortedValues) === false || sortedValues.length === 0) return null
  const rank = Math.min(sortedValues.length - 1, Math.max(0, Math.floor(q * sortedValues.length)))
  return sortedValues[rank]
}

/**
 * Pixel comparison of two decoded PNGs (`tools/png-probe.mjs` decodePng output), identical
 * in spirit to tools/png-diff.mjs: a pixel differs when the largest per-channel difference is
 * greater than `threshold` (8/255 keeps PNG antialiasing out of the count). `permille` is
 * changed pixels per 1000, rounded to one decimal (the acceptance report's unit). Images of
 * different size are not comparable and report `{ comparable: false }` rather than a number.
 */
export function pixelDiff(a, b, threshold = PIXEL_CHANNEL_THRESHOLD) {
  if (isPlainObject(a) === false || isPlainObject(b) === false || a.width !== b.width || a.height !== b.height) {
    return { comparable: false, differing: null, total: null, permille: null, maxDelta: null }
  }
  const total = a.width * a.height
  let differing = 0
  let maxDelta = 0
  for (let index = 0; index < a.pixels.length; index += 4) {
    const dr = Math.abs(a.pixels[index] - b.pixels[index])
    const dg = Math.abs(a.pixels[index + 1] - b.pixels[index + 1])
    const db = Math.abs(a.pixels[index + 2] - b.pixels[index + 2])
    const delta = Math.max(dr, dg, db)
    if (delta > maxDelta) maxDelta = delta
    if (delta > threshold) differing += 1
  }
  return { comparable: true, differing, total, permille: Math.round((differing / total) * 1000 * 10) / 10, maxDelta }
}

/**
 * Read one contrast region out of a `contrast-probe` shot. The contract is strict on purpose:
 * a missing region, a region the probe flagged `valid: false` (flat block / too few pixels)
 * and a non-numeric ratio are all 未取证 — they are never turned into a 0 or a PASS.
 */
export function readContrastRegion(shot, regionName) {
  if (isPlainObject(shot) === false) return { value: null, reason: '抓图条目不存在', note: '无此抓图' }
  const regions = isPlainObject(shot.regions) ? shot.regions : null
  const region = regions === null ? undefined : regions[regionName]
  if (region === undefined || region === null) return { value: null, reason: regionName + ' 区域未测量', note: '区域未测量' }
  if (isPlainObject(region) === false) return { value: null, reason: regionName + ' 区域格式不正确', note: '区域格式错误' }
  if (region.valid !== true) {
    return { value: null, reason: regionName + ' 标记为无效（valid=' + String(region.valid) + '，平坦或像素不足）', note: '区域无效' }
  }
  const value = numberOrNull(region.contrast)
  if (value === null) return { value: null, reason: regionName + ' 的 contrast 不是数字', note: '值非数字' }
  return { value, reason: null, note: null }
}

/** Scheme of a contrast-probe shot (recorded field first, name prefix as fallback). */
function shotScheme(shot) {
  if (isPlainObject(shot) === false) return null
  if (shot.scheme === 'light' || shot.scheme === 'dark') return shot.scheme
  const name = String(shot.name ?? '')
  if (name.startsWith('light-')) return 'light'
  if (name.startsWith('dark-')) return 'dark'
  return null
}

// ---- section: 验收线 --------------------------------------------------------
function buildAcceptanceSection({ session }) {
  const lines = ['## 验收线', '']
  const rows = []
  const summary = { pass: 0, fail: 0, notMeasured: 0 }
  const pushRow = (row) => {
    rows.push(row)
    if (row.status === 'pass') summary.pass += 1
    else if (row.status === 'fail') summary.fail += 1
    else summary.notMeasured += 1
  }

  const contrastFile = join(session, 'contrast.json')
  const parsed = readJsonSafe(contrastFile)
  let shots = null
  if (parsed.ok === false) {
    lines.push('未取证: ' + describeReadError(contrastFile, parsed) + '（先运行 tools/contrast-probe.mjs --json 生成它）')
  } else if (isPlainObject(parsed.value) === false || Array.isArray(parsed.value.shots) === false) {
    lines.push('未取证: ' + displayPath(contrastFile) + ' 不是 contrast-probe 格式（缺少 shots 数组）')
  } else {
    shots = parsed.value.shots
    lines.push('- 来源：`' + displayPath(contrastFile) + '`（' + shots.length + ' 张抓图；门槛 = docs/ACCEPTANCE-v2.6.0.md §1 的常量表）')
  }
  const fileLabel = 'contrast.json'
  const findShot = (name) => (shots === null ? null : shots.find((shot) => isPlainObject(shot) && String(shot.name ?? '') === name) ?? null)
  const sourceFor = (shotName, regionName) => fileLabel + ' · ' + shotName + ' · ' + regionName
  const fileProblem = shots === null ? 'contrast.json 不可用' : null
  const fileNote = shots === null ? '文件不可用' : null

  // 1a. The six gated lines.
  for (const spec of ACCEPTANCE_SPECS) {
    const row = {
      section: 'acceptance',
      id: spec.id,
      label: spec.label,
      shot: spec.shot,
      region: spec.region,
      value: null,
      values: null,
      threshold: spec.threshold,
      status: 'not-measured',
      source: sourceFor(spec.shot, spec.region),
      reason: fileProblem,
      note: fileNote,
    }
    if (shots !== null) {
      const shot = findShot(spec.shot)
      if (shot === null) {
        row.reason = spec.shot + ' 不在 contrast.json 的 shots 中'
        row.note = '无此抓图'
      } else {
        const measured = readContrastRegion(shot, spec.region)
        if (measured.value === null) {
          row.reason = spec.shot + ' ' + measured.reason
          row.note = measured.note
        } else {
          row.value = measured.value
          row.status = measured.value >= spec.threshold ? 'pass' : 'fail'
        }
      }
    }
    pushRow(row)
  }

  // 1b. High-frequency wallpapers: 6 combinations per scheme, grouped by scheme.
  const hfShots = shots === null ? [] : shots.filter((shot) => isPlainObject(shot) && HF_SHOT_PATTERN.test(String(shot.name ?? '')))
  for (const scheme of HF_SCHEMES) {
    const group = hfShots
      .filter((shot) => shotScheme(shot) === scheme)
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    const row = {
      section: 'acceptance',
      id: 'hf-' + scheme,
      label: '高频壁纸 · ' + HF_SCHEME_LABELS[scheme] + ' × ' + HF_EXPECTED + ' 组合 正文',
      shot: null,
      region: 'transcript',
      value: null,
      values: null,
      threshold: HF_THRESHOLD,
      status: 'not-measured',
      source: fileLabel + ' · ' + scheme + '-hf-*-session-6turns.png ×' + HF_EXPECTED,
      reason: fileProblem,
      note: fileNote,
      shots: group.map((shot) => String(shot.name)),
    }
    if (shots !== null) {
      const samples = group.map((shot) => {
        const measured = readContrastRegion(shot, 'transcript')
        return { shot: String(shot.name), value: measured.value, reason: measured.reason }
      })
      if (samples.length > 0) row.samples = samples
      if (group.length !== HF_EXPECTED) {
        row.reason = '找到 ' + group.length + ' 张 ' + scheme + '-hf-*-session-6turns.png（期望 ' + HF_EXPECTED + ' 张）'
        row.note = group.length + '/' + HF_EXPECTED
      } else {
        const problems = samples.filter((sample) => sample.value === null)
        if (problems.length > 0) {
          row.reason = problems.map((sample) => sample.shot + ' ' + sample.reason).join('；')
          row.note = '有区域无效'
        } else {
          row.values = samples.map((sample) => sample.value)
          row.status = row.values.every((value) => value >= HF_THRESHOLD) ? 'pass' : 'fail'
        }
      }
    }
    pushRow(row)
  }

  // Render: every row is present, unmeasured rows say 未取证 instead of 0.
  lines.push(
    '',
    ...markdownTable(
      ['场景', '实测', '门槛', '结论', '来源'],
      ['left', 'right', 'right', 'center', 'left'],
      rows.map((row) => [row.label, acceptanceValueText(row), '≥ ' + formatNumber(row.threshold, 1), statusLabel(row.status), acceptanceSourceText(row)]),
    ),
    '',
  )
  const overall = summary.fail > 0 ? 'FAIL' : summary.notMeasured > 0 ? '未取证（有缺项）' : 'PASS'
  lines.push('- 汇总：' + summary.pass + ' PASS / ' + summary.fail + ' FAIL / ' + summary.notMeasured + ' 未取证 → **' + overall + '**')
  lines.push('')

  return {
    lines,
    rows,
    section: {
      available: shots !== null,
      source: displayPath(contrastFile),
      rows,
      summary: { pass: summary.pass, fail: summary.fail, notMeasured: summary.notMeasured },
      status: summary.fail > 0 ? 'fail' : summary.notMeasured > 0 ? 'not-measured' : 'pass',
    },
  }
}

/** Measured cell: 6.93 for one region, `a / b / ...` for the HF group, 未取证 otherwise. */
function acceptanceValueText(row) {
  if (Array.isArray(row.values) && row.values.length > 0) return row.values.map((value) => formatNumber(value, 2)).join(' / ')
  if (row.value !== null) return formatNumber(row.value, 2)
  return '未取证'
}

/** Source cell: names the JSON + shot + region, with the short reason on unmeasured rows. */
function acceptanceSourceText(row) {
  if (row.status === 'not-measured' && row.note !== null) return row.source + '（' + row.note + '）'
  return row.source
}

// ---- section: 逐像素 --------------------------------------------------------
function buildPixelsSection({ matrix, baseline }) {
  const lines = ['## 逐像素', '']
  const baselineExists = existsSync(baseline)
  const matrixExists = existsSync(matrix)
  const baselinePngs = baselineExists ? listPngs(baseline) : []
  const matrixPngs = matrixExists ? listPngs(matrix) : []
  lines.push(
    '- 基线：`' +
      displayPath(baseline) +
      '`（' +
      (baselineExists ? baselinePngs.length + ' 张 PNG' : '目录不存在') +
      '） · 矩阵：`' +
      displayPath(matrix) +
      '`（' +
      (matrixExists ? matrixPngs.length + ' 张 PNG' : '目录不存在') +
      '）',
    '- 阈值：单通道最大差 > ' + PIXEL_CHANNEL_THRESHOLD + '/255 记为变化像素（同 tools/png-diff.mjs）；只比较同名 PNG',
    '',
  )
  const section = {
    available: false,
    baseline: displayPath(baseline),
    matrix: displayPath(matrix),
    baselineCount: baselineExists ? baselinePngs.length : null,
    matrixCount: matrixExists ? matrixPngs.length : null,
    threshold: PIXEL_CHANNEL_THRESHOLD,
    compared: 0,
    identical: 0,
    changed: 0,
    notMeasured: 0,
    new: [],
    removed: [],
    rows: [],
    status: 'not-measured',
  }
  if (baselineExists === false || matrixExists === false) {
    const reason = baselineExists === false ? displayPath(baseline) + ' 不存在' : displayPath(matrix) + ' 不存在'
    lines.push('未取证: ' + reason + '（逐像素对比需要两个目录）', '')
    return { lines, section: { ...section, reason }, rows: [] }
  }

  const baselineSet = new Set(baselinePngs)
  const matrixSet = new Set(matrixPngs)
  const newNames = matrixPngs.filter((name) => baselineSet.has(name) === false)
  const removedNames = baselinePngs.filter((name) => matrixSet.has(name) === false)
  const comparedNames = baselinePngs.filter((name) => matrixSet.has(name))
  if (comparedNames.length === 0) {
    lines.push('未取证: 两个目录没有同名 PNG（无法做逐像素对比）', '')
    return { lines, section: { ...section, new: newNames, removed: removedNames, reason: '没有同名 PNG' }, rows: [] }
  }

  const rows = []
  for (const name of comparedNames) {
    const baselineFile = join(baseline, name)
    const matrixFile = join(matrix, name)
    let before
    let after
    try {
      before = decodePng(readFileSync(baselineFile))
      after = decodePng(readFileSync(matrixFile))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      rows.push({ section: 'pixels', name, status: 'not-measured', differing: null, total: null, permille: null, maxDelta: null, reason: 'PNG 解码失败：' + message, note: '解码失败' })
      continue
    }
    const diff = pixelDiff(before, after, PIXEL_CHANNEL_THRESHOLD)
    if (diff.comparable === false) {
      rows.push({
        section: 'pixels',
        name,
        status: 'not-measured',
        differing: null,
        total: null,
        permille: null,
        maxDelta: null,
        reason: '尺寸不同：' + before.width + 'x' + before.height + ' vs ' + after.width + 'x' + after.height,
        note: '尺寸不同',
      })
      continue
    }
    rows.push({ section: 'pixels', name, status: diff.differing === 0 ? 'identical' : 'changed', differing: diff.differing, total: diff.total, permille: diff.permille, maxDelta: diff.maxDelta, reason: null, note: null })
  }

  lines.push(
    ...markdownTable(
      ['抓图', '变化像素', '差异'],
      ['left', 'right', 'right'],
      rows.map((row) => {
        if (row.status === 'identical') return [row.name, '0', '0 差异']
        if (row.status === 'changed') return [row.name, String(row.differing), row.permille.toFixed(1) + '‰']
        return [row.name, '未取证', '未取证（' + row.note + '）']
      }),
    ),
    '',
  )

  const identical = rows.filter((row) => row.status === 'identical').length
  const changed = rows.filter((row) => row.status === 'changed').length
  const notMeasured = rows.filter((row) => row.status === 'not-measured').length
  lines.push('- 对比 ' + rows.length + ' 对同名 PNG：**' + identical + ' 张 0 差异**，**' + changed + ' 张有变化**' + (notMeasured > 0 ? '，' + notMeasured + ' 张无法比较' : ''))
  lines.push('- 仅 matrix 新增 **' + newNames.length + ' 张**' + (newNames.length > 0 ? '：' + newNames.map((name) => '`' + name + '`').join('、') : ''))
  lines.push('- 仅 baseline 移除 **' + removedNames.length + ' 张**' + (removedNames.length > 0 ? '：' + removedNames.map((name) => '`' + name + '`').join('、') : ''))
  lines.push('')

  return {
    lines,
    section: { ...section, available: true, compared: rows.length, identical, changed, notMeasured, new: newNames, removed: removedNames, rows, status: 'measured' },
    rows,
  }
}

// ---- section: 模型 vs 探针 -------------------------------------------------
function buildRefereeSection({ referee }) {
  const lines = ['## 模型 vs 探针', '']
  const file = join(referee, 'model-vs-probe.json')
  const parsed = readJsonSafe(file)
  const emptyRow = (reason) => ({
    section: 'referee',
    id: 'referee',
    label: '模型自报 vs 探针',
    value: null,
    threshold: REFEREE_TOLERANCE_FALLBACK,
    status: 'not-measured',
    source: displayPath(file),
    reason,
  })
  const unavailable = (reason) => {
    lines.push('未取证: ' + reason + '（本轮未运行 tools/model-vs-probe.mjs）', '')
    return { lines, section: { available: false, source: displayPath(file), reason, summary: null, failing: [], status: 'not-measured' }, rows: [emptyRow(reason)] }
  }
  if (parsed.ok === false) return unavailable(describeReadError(file, parsed))
  if (isPlainObject(parsed.value) === false || (Array.isArray(parsed.value.comparisons) === false && isPlainObject(parsed.value.summary) === false)) {
    return unavailable(displayPath(file) + ' 不是 model-vs-probe 格式（缺少 comparisons/summary）')
  }

  const value = parsed.value
  const comparisons = Array.isArray(value.comparisons) ? value.comparisons : []
  const summaryRaw = isPlainObject(value.summary) ? value.summary : null
  const failing = comparisons.filter((comparison) => isPlainObject(comparison) && comparison.status === 'fail')
  const passed = numberOrNull(summaryRaw?.passed) ?? comparisons.filter((comparison) => isPlainObject(comparison) && comparison.status === 'pass').length
  const failed = numberOrNull(summaryRaw?.failed) ?? failing.length
  const invalid = numberOrNull(summaryRaw?.invalid) ?? comparisons.filter((comparison) => isPlainObject(comparison) && comparison.status === 'invalid').length
  const comparisonsCount = numberOrNull(summaryRaw?.comparisons) ?? comparisons.length
  const maxDeviation = numberOrNull(summaryRaw?.maxDeviation)
  const tolerance = numberOrNull(value.tolerance) ?? REFEREE_TOLERANCE_FALLBACK
  const summaryFromFile = summaryRaw !== null
  const status = comparisonsCount === 0 ? 'not-measured' : failed === 0 && invalid === 0 ? 'pass' : 'fail'

  lines.push(
    '- 来源：`' + displayPath(file) + '`（tolerance ' + formatNumber(tolerance, 2) + (summaryFromFile ? '' : '；summary 字段缺失，数字由 comparisons 统计') + '）',
    '- 比较 ' +
      comparisonsCount +
      ' 次：**' +
      passed +
      ' pass / ' +
      failed +
      ' fail / ' +
      invalid +
      ' invalid**；max 偏差 **' +
      formatNumber(maxDeviation, 2) +
      '**（门槛 ≤ ' +
      formatNumber(tolerance, 2) +
      '）→ **' +
      statusLabel(status) +
      '**',
  )
  if (failing.length > 0) {
    lines.push(
      '',
      '失败比较（`shot region dev`）：',
      '',
      ...markdownTable(
        ['抓图', '区域', '偏差'],
        ['left', 'left', 'right'],
        failing.map((comparison) => [String(comparison.shot ?? '—'), String(comparison.region ?? '—'), formatNumber(numberOrNull(comparison.deviation), 2)]),
      ),
    )
  } else if (status !== 'not-measured') {
    lines.push('', '- 没有失败的比较。')
  }
  lines.push('')

  const rows = failing.map((comparison, index) => ({
    section: 'referee',
    id: 'referee-fail-' + (index + 1),
    label: String(comparison.shot ?? '—') + ' ' + String(comparison.region ?? '—'),
    value: numberOrNull(comparison.deviation),
    threshold: tolerance,
    status: 'fail',
    source: 'model-vs-probe.json · ' + String(comparison.shot ?? '—') + ' · ' + String(comparison.region ?? '—'),
    reason: '偏差超过 tolerance ' + formatNumber(tolerance, 2),
  }))
  if (status === 'not-measured') rows.push(emptyRow('comparisons 为空'))
  return {
    lines,
    rows,
    section: {
      available: true,
      source: displayPath(file),
      tolerance,
      summary: { comparisons: comparisonsCount, passed, failed, invalid, maxDeviation },
      summaryFromFile,
      failing,
      status,
    },
  }
}

// ---- section: 性能 ---------------------------------------------------------
function buildPerfSection({ perfDir, origin }) {
  const lines = ['## 性能', '']
  const file = join(perfDir, 'surfaces-dom.json')
  const parsed = readJsonSafe(file)
  const unavailable = (reason) => {
    lines.push('未取证: ' + reason, '')
    return {
      lines,
      section: { available: false, source: displayPath(file), origin, reason, n: 0, status: 'not-measured' },
      rows: [{ section: 'perf', id: 'perf-ms', label: '单次评估（model.status.perf.ms）', value: null, threshold: PERF_BUDGET_MS, status: 'not-measured', source: displayPath(file), reason }],
    }
  }
  if (parsed.ok === false) return unavailable(describeReadError(file, parsed))
  const value = parsed.value
  if (isPlainObject(value) === false || Array.isArray(value.shots) === false) {
    return unavailable(displayPath(file) + ' 不是 tianlight-model-vs-probe 格式（缺少 shots 数组）')
  }

  const samples = []
  const missing = []
  for (const rawShot of value.shots) {
    const shotName = isPlainObject(rawShot) ? String(rawShot.shot ?? '') : ''
    const model = isPlainObject(rawShot) && isPlainObject(rawShot.model) ? rawShot.model : null
    const status = model !== null && isPlainObject(model.status) ? model.status : null
    const perf = status !== null && isPlainObject(status.perf) ? status.perf : null
    const ms = perf === null ? null : numberOrNull(perf.ms)
    if (ms === null) {
      missing.push(shotName === '' ? '(未命名抓图)' : shotName)
      continue
    }
    samples.push({
      shot: shotName,
      ms,
      inkMs: numberOrNull(perf.inkMs),
      inkNodes: numberOrNull(perf.inkNodes),
      pixels: numberOrNull(perf.pixels),
    })
  }
  if (samples.length === 0) {
    return unavailable(displayPath(file) + ' 的 ' + value.shots.length + ' 张抓图都没有 model.status.perf.ms')
  }

  const summarize = (list, key) => {
    const values = list
      .map((sample) => sample[key])
      .filter((item) => item !== null)
      .sort((a, b) => a - b)
    if (values.length === 0) return { n: 0, p50: null, p90: null, max: null }
    return { n: values.length, p50: percentile(values, 0.5), p90: percentile(values, 0.9), max: values[values.length - 1] }
  }
  const msStats = summarize(samples, 'ms')
  const inkStats = summarize(samples, 'inkMs')
  const inkNodesStats = summarize(samples, 'inkNodes')
  const pixelsStats = summarize(samples, 'pixels')
  const under8 = samples.filter((sample) => sample.ms <= PERF_BUDGET_MS).length
  const status = samples.every((sample) => sample.ms <= PERF_BUDGET_MS) ? 'pass' : 'fail'

  lines.push(
    '- 来源：`' + displayPath(file) + '`（' + value.shots.length + ' 张抓图的 `model.status.perf`；' + origin + '）',
  )
  if (missing.length > 0) lines.push('- 没有 perf 的抓图 ' + missing.length + ' 张：' + missing.join('、'))
  lines.push(
    '',
    ...markdownTable(
      ['指标', 'n', 'p50', 'p90', 'max'],
      ['left', 'right', 'right', 'right', 'right'],
      [
        ['`ms`', String(msStats.n), formatMs(msStats.p50), formatMs(msStats.p90), formatMs(msStats.max)],
        ['`inkMs`', String(inkStats.n), formatMs(inkStats.p50), formatMs(inkStats.p90), formatMs(inkStats.max)],
      ],
    ),
    '',
    '- `ms` ≤ ' + PERF_BUDGET_MS + ' ms 的样本：**' + under8 + ' / ' + msStats.n + '** → **' + (status === 'pass' ? '达标' : '未达标') + '**',
    '- `inkNodes` p50 ' + formatNumber(inkNodesStats.p50, 0) + '（n ' + inkNodesStats.n + '）；`pixels` p50 ' + formatNumber(pixelsStats.p50, 0) + '（n ' + pixelsStats.n + '）',
    '- p50/p90 = 升序样本第 `floor(q × n)` 个（0 起始），与 docs §4 的取法一致',
    '',
  )

  return {
    lines,
    rows: [
      {
        section: 'perf',
        id: 'perf-ms',
        label: '单次评估（model.status.perf.ms）',
        value: { n: msStats.n, p50: msStats.p50, p90: msStats.p90, max: msStats.max, under8 },
        threshold: PERF_BUDGET_MS,
        status,
        source: displayPath(file),
        reason: status === 'fail' ? '样本中存在 > ' + PERF_BUDGET_MS + ' ms 的评估' : null,
      },
    ],
    section: {
      available: true,
      source: displayPath(file),
      origin,
      n: msStats.n,
      p50: msStats.p50,
      p90: msStats.p90,
      max: msStats.max,
      under8,
      threshold: PERF_BUDGET_MS,
      status,
      missing,
      samples,
      ink: inkStats,
      inkNodes: inkNodesStats,
      pixels: pixelsStats,
    },
  }
}

// ---- section: 主题切换 -----------------------------------------------------
function buildSwitchSection({ matrix, session }) {
  const lines = ['## 主题切换', '']
  const candidates = [
    { flag: '--matrix', file: join(matrix, 'matrix.json') },
    { flag: '--session', file: join(session, 'matrix.json') },
  ]
  const chosen = candidates.find((candidate) => existsSync(candidate.file)) ?? null
  const unavailable = (reason) => {
    lines.push('未取证: ' + reason, '')
    return { lines, section: { available: false, source: null, reason, key: null, timings: [], reveal: null, status: 'not-measured' }, rows: [] }
  }
  if (chosen === null) {
    return unavailable(displayPath(candidates[0].file) + ' 与 ' + displayPath(candidates[1].file) + ' 都不存在')
  }
  const parsed = readJsonSafe(chosen.file)
  if (parsed.ok === false) return unavailable(describeReadError(chosen.file, parsed))
  const value = parsed.value
  if (isPlainObject(value) === false) return unavailable(displayPath(chosen.file) + ' 不是 matrix.json 对象')

  // The lab writes `switchTiming`/`switchTimings`. The brief expected `revealTiming`/`reveal`;
  // accept both, but only switch timings carry the documented threshold.
  const revealFields = {}
  if (hasOwn(value, 'revealTiming')) revealFields.revealTiming = value.revealTiming
  if (hasOwn(value, 'reveal')) revealFields.reveal = value.reveal
  const hasReveal = Object.keys(revealFields).length > 0
  let key = null
  let timings = []
  if (Array.isArray(value.switchTimings)) {
    key = 'switchTimings'
    timings = value.switchTimings.filter((entry) => isPlainObject(entry))
  } else if (isPlainObject(value.switchTiming)) {
    key = 'switchTiming'
    timings = [value.switchTiming]
  }

  lines.push(
    '- 来源：`' + displayPath(chosen.file) + '`' + (chosen.flag === '--session' ? '（--matrix 没有 matrix.json，回退 --session）' : '') + (key === null ? '' : ' → `' + key + '`（' + timings.length + ' 条）'),
  )
  if (hasReveal) {
    lines.push('- 另见 `' + Object.keys(revealFields).join('` / `') + '` 字段：`' + truncateRaw(revealFields) + '`（没有对应门槛，仅作证据展示，不判定）')
  } else if (key !== null) {
    lines.push('- matrix.json 没有 `revealTiming`/`reveal` 字段；主题切换证据取自 `' + key + '`（tools/smoke-dsh.mjs 的写法），门槛同 docs §1')
  }
  if (key === null || timings.length === 0) {
    lines.push(
      '',
      '未取证: ' +
        (hasReveal
          ? 'matrix.json 只有 revealTiming/reveal 原始字段，没有可套用门槛的 switchTiming(s)'
          : 'matrix.json 中既没有 switchTiming(s)，也没有可用的 revealTiming/reveal 数值'),
      '',
    )
    return {
      lines,
      section: { available: false, source: displayPath(chosen.file), reason: 'matrix.json 没有 switchTiming(s) 或 revealTiming/reveal', key, timings: [], reveal: hasReveal ? revealFields : null, status: 'not-measured' },
      rows: [],
    }
  }

  const rows = []
  for (let index = 0; index < timings.length; index += 1) {
    const timing = timings[index]
    const flipMs = numberOrNull(timing.flipMs)
    const settledMs = numberOrNull(timing.settledMs) ?? flipMs
    const longTasks = Array.isArray(timing.longTasks) ? timing.longTasks.map(numberOrNull).filter((item) => item !== null) : []
    const maxLongTaskMs = longTasks.length > 0 ? Math.max(...longTasks) : numberOrNull(timing.maxLongTaskMs)
    const longTaskKnown = Array.isArray(timing.longTasks) || numberOrNull(timing.maxLongTaskMs) !== null
    let status
    if (settledMs === null || longTaskKnown === false) status = 'not-measured'
    else if (settledMs > SWITCH_SETTLED_LIMIT_MS) status = 'fail'
    else if (maxLongTaskMs !== null && maxLongTaskMs > SWITCH_LONG_TASK_LIMIT_MS) status = 'fail'
    else status = 'pass'
    rows.push({
      section: 'switch',
      id: 'switch-' + (index + 1),
      label: '主题切换 #' + (index + 1),
      target: timing.target ?? null,
      transition: timing.transition ?? null,
      value: { flipMs, settledMs, longTasks: longTasks.length > 0 ? longTasks : null, maxLongTaskMs },
      threshold: { settledMs: SWITCH_SETTLED_LIMIT_MS, longTaskMs: SWITCH_LONG_TASK_LIMIT_MS },
      status,
      source: 'matrix.json · ' + key + '[' + index + ']',
      reason: status === 'not-measured' ? 'settledMs 或 longTasks 未记录' : null,
    })
  }
  const status = rows.some((row) => row.status === 'fail') ? 'fail' : rows.some((row) => row.status === 'not-measured') ? 'not-measured' : 'pass'

  lines.push(
    '',
    ...markdownTable(
      ['#', '目标', 'flipMs', 'settledMs', '长任务', '判定'],
      ['right', 'left', 'right', 'right', 'left', 'center'],
      rows.map((row, index) => {
        const longTaskText = row.value.longTasks === null ? (row.value.maxLongTaskMs === null ? '未记录' : formatNumber(row.value.maxLongTaskMs, 0) + ' ms') : row.value.longTasks.map((item) => formatNumber(item, 0)).join(', ') + ' ms'
        return [String(index + 1), String(row.target ?? '—'), formatNumber(row.value.flipMs, 0), formatNumber(row.value.settledMs, 0), longTaskText, statusLabel(row.status)]
      }),
    ),
    '',
    '- 门槛：`settledMs` ≤ ' + SWITCH_SETTLED_LIMIT_MS + ' ms 且无 > ' + SWITCH_LONG_TASK_LIMIT_MS + ' ms 长任务 → **' + statusLabel(status) + '**',
    '',
  )

  return {
    lines,
    rows,
    section: {
      available: true,
      source: displayPath(chosen.file),
      flag: chosen.flag,
      key,
      timings: rows.map((row) => ({ target: row.target, transition: row.transition, ...row.value, status: row.status })),
      reveal: hasReveal ? revealFields : null,
      threshold: { settledMs: SWITCH_SETTLED_LIMIT_MS, longTaskMs: SWITCH_LONG_TASK_LIMIT_MS },
      status,
    },
  }
}

// ---- section: npm run check ------------------------------------------------
function buildCheckSection() {
  const label = '未运行（由 lead 单独执行）'
  return {
    lines: ['## npm run check', '', '- ' + label, ''],
    rows: [{ section: 'check', id: 'npm-run-check', label: 'npm run check', value: null, threshold: null, status: 'not-measured', source: null, reason: label }],
    section: { available: false, ran: false, label, status: 'not-measured' },
  }
}

// ---- CLI -------------------------------------------------------------------
/**
 * Parse strict CLI arguments. Every option takes one value; unknown options, missing values
 * and extra positional arguments are usage errors (exit 2). The three directory options are
 * required by the documented invocation; the directories themselves may be absent (a 未取证
 * section, not an argument error) because the lab may still be writing a fresh run.
 */
function parseArgs(argv) {
  const options = { session: null, matrix: null, baseline: null, perf: null, referee: null, json: null }
  const allowed = new Set(['--session', '--matrix', '--baseline', '--perf', '--referee', '--json'])
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') return { help: true }
    if (arg.startsWith('--')) {
      const equals = arg.indexOf('=')
      const name = equals >= 0 ? arg.slice(0, equals) : arg
      if (allowed.has(name) === false) return { error: 'unknown option ' + name }
      const value = equals >= 0 ? arg.slice(equals + 1) : argv[index + 1]
      if (value === undefined || value === '') return { error: 'missing value for ' + name }
      if (equals < 0) index += 1
      options[name.slice(2)] = value
      continue
    }
    return { error: 'unexpected argument ' + arg }
  }
  if (options.session === null) return { error: '--session is required' }
  if (options.matrix === null) return { error: '--matrix is required' }
  if (options.baseline === null) return { error: '--baseline is required' }
  return { options }
}

/** Default perf dir: --matrix when it carries surfaces-dom.json, else --session. */
function resolvePerfDir(options) {
  if (options.perf !== null) return { dir: options.perf, origin: '显式 --perf' }
  if (existsSync(join(options.matrix, 'surfaces-dom.json'))) return { dir: options.matrix, origin: '默认取 --matrix' }
  if (existsSync(join(options.session, 'surfaces-dom.json'))) return { dir: options.session, origin: '默认取 --session' }
  return { dir: options.matrix, origin: '默认取 --matrix（该目录没有 surfaces-dom.json）' }
}

function main() {
  const parsedArgs = parseArgs(process.argv.slice(2))
  if (parsedArgs.help === true) {
    console.log(USAGE)
    return 0
  }
  if (parsedArgs.error !== undefined) {
    console.error('acceptance-summary: ' + parsedArgs.error)
    console.error(USAGE)
    return 2
  }
  const options = parsedArgs.options
  const perfResolution = resolvePerfDir(options)
  const refereeDir = options.referee ?? options.session
  const refereeOrigin = options.referee === null ? '默认取 --session' : '显式 --referee'

  const acceptance = buildAcceptanceSection({ session: options.session })
  const pixels = buildPixelsSection({ matrix: options.matrix, baseline: options.baseline })
  const referee = buildRefereeSection({ referee: refereeDir })
  const perf = buildPerfSection({ perfDir: perfResolution.dir, origin: perfResolution.origin })
  const switchSection = buildSwitchSection({ matrix: options.matrix, session: options.session })
  const check = buildCheckSection()

  const lines = [
    '# 天光严格验收汇总',
    '',
    '> 本工具只复读已有证据：每个数字都来自其 `source` 指向的 JSON 或截图像素；缺失/无效/未测量一律 `未取证`，绝不以 0 顶替。',
    '',
    '- session：`' + displayPath(options.session) + '`',
    '- matrix：`' + displayPath(options.matrix) + '`',
    '- baseline：`' + displayPath(options.baseline) + '`',
    '- perf：`' + displayPath(perfResolution.dir) + '`（' + perfResolution.origin + '）',
    '- referee：`' + displayPath(refereeDir) + '`（' + refereeOrigin + '）',
    '- 门槛：验收线 = docs §1 常量表（5.0 / 5.0 / 5.0 / 6.0 / 6.0 / 12.0，高频壁纸 ≥ 4.8）；逐像素 = 单通道最大差 > 8/255；主题切换 = settledMs ≤ 700 ms 且无 > 50 ms 长任务；单次评估 = ≤ 8 ms。',
    '',
    ...acceptance.lines,
    ...pixels.lines,
    ...referee.lines,
    ...perf.lines,
    ...switchSection.lines,
    ...check.lines,
  ]
  const rows = [...acceptance.rows, ...pixels.rows, ...referee.rows, ...perf.rows, ...switchSection.rows, ...check.rows]
  const sections = {
    acceptance: acceptance.section,
    pixels: pixels.section,
    referee: { ...referee.section, rows: referee.rows },
    perf: { ...perf.section, rows: perf.rows },
    switch: { ...switchSection.section, rows: switchSection.rows },
    check: { ...check.section, rows: check.rows },
  }

  // Machine-readable report (`--json`): only written when asked; the markdown is the primary
  // output. A write failure is reported on stderr and in the markdown, never as a silent pass.
  if (options.json !== null) {
    const report = {
      contract: CONTRACT,
      inputs: {
        session: displayPath(options.session),
        matrix: displayPath(options.matrix),
        baseline: displayPath(options.baseline),
        perf: displayPath(perfResolution.dir),
        perfOrigin: perfResolution.origin,
        referee: displayPath(refereeDir),
        refereeOrigin,
      },
      thresholds: {
        acceptance: ACCEPTANCE_SPECS.map((spec) => ({ id: spec.id, shot: spec.shot, region: spec.region, threshold: spec.threshold })),
        hf: HF_THRESHOLD,
        pixelChannel: PIXEL_CHANNEL_THRESHOLD,
        switchSettledMs: SWITCH_SETTLED_LIMIT_MS,
        switchLongTaskMs: SWITCH_LONG_TASK_LIMIT_MS,
        perfMs: PERF_BUDGET_MS,
      },
      sections,
      rows,
    }
    try {
      writeFileSync(options.json, JSON.stringify(report, null, 2) + '\n', 'utf8')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('acceptance-summary: cannot write --json ' + options.json + ': ' + message)
      lines.push('', '> 未写出 `--json ' + options.json + '`：' + message)
    }
  }

  console.log(lines.join('\n'))
  return 0
}

const invokedDirectly = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolvePath(process.argv[1])
if (invokedDirectly) process.exitCode = main()
