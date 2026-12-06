#!/usr/bin/env node
/**
 * a9-table.mjs — build the frozen A9 50-shot table from a full 86-shot matrix.
 *
 * A9's acceptance table is the 50-shot matrix (6 theme × wallpaper combinations + high
 * frequency wallpapers + surface-panel shots), i.e. every shot that is NOT one of the
 * phase-B component variants (`-composer-typed` / `-menu-open`). The full 86-shot matrix
 * still records all 172 zone comparisons; this helper only selects the 100 rows the A9
 * instruction defines, so `model-vs-probe.mjs` can gate exactly that table.
 *
 * It never edits the source snapshot and never deletes a sample: the full
 * `surfaces-dom.json` remains next to it, and `model-vs-probe-full.json` keeps the
 * 172-row ledger.
 *
 *   node tools/a9-table.mjs <screenshot-dir> [--json <out.json>]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2]
if (root === undefined || root === '') {
  console.error('usage: node tools/a9-table.mjs <screenshot-dir> [--json <out.json>]')
  process.exit(2)
}
const option = (name, fallback = null) => {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] !== undefined ? process.argv[index + 1] : fallback
}
const jsonPath = option('--json', null)
const source = join(root, 'surfaces-dom.json')
if (existsSync(source) === false) {
  console.error('a9-table: missing ' + source)
  process.exit(2)
}
let dom = null
try {
  dom = JSON.parse(readFileSync(source, 'utf8').replace(/^\uFEFF/, ''))
} catch (error) {
  console.error('a9-table: cannot parse ' + source + ': ' + (error instanceof Error ? error.message : String(error)))
  process.exit(2)
}
if (dom === null || typeof dom !== 'object' || Array.isArray(dom.shots) === false) {
  console.error('a9-table: ' + source + ' has no shots array')
  process.exit(2)
}
const isComponentVariant = (name) => name.endsWith('-composer-typed') || name.endsWith('-menu-open')
const shots = dom.shots.filter((shot) => typeof shot?.shot === 'string' && isComponentVariant(shot.shot) === false)
if (shots.length === 0) {
  console.error('a9-table: no A9 shots in ' + source)
  process.exit(2)
}
const report = { generatedFrom: root, contract: dom.contract ?? 'tianlight-model-vs-probe v1', source: 'a9-table', shots }
console.log('a9-table: ' + shots.length + ' shot(s), ' + shots.length * 2 + ' zone row(s); excluded ' + (dom.shots.length - shots.length) + ' component variant(s)')
if (jsonPath !== null) {
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8')
  console.log('json written: ' + jsonPath)
}
