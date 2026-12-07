// Final pre-flight before a profile restart: prove the ACTIVE profile can resolve the
// skin package and its client/skin exports, and (opt-in) align the skin-manager's
// managed block with the row that is actually enabled (tianlight).
//
// Usage:
//   node tools/preflight.mjs [--profile <name>] [--dsh-home <dir>] [--align]
// Defaults: --profile desktop, --dsh-home from DSH_HOME or <home>/.dsh.
//
// SAFETY:
//   - READ-ONLY by default. The old version wrote to the profile patch layer with no
//     backup just to answer "preflight"; a check must not mutate a user profile.
//   - `--align` is the explicit opt-in for the legacy managed-block edit, and it still
//     writes a `.bak` next to the file first.
//   - Portability: no author-machine absolute path. A machine without the requested
//     profile prints SKIP and exits 0 (this tool is a local sanity check, not part of
//     `npm run check` or the release gate).
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback
}
const flag = (name) => args.includes(name)

const PKG = 'dsh-client-ui-skin-tianlight'
const WIRING = 'ui-skin-tianlight'
const align = flag('--align')
const dshHome = option('--dsh-home', process.env.DSH_HOME ?? join(homedir(), '.dsh'))
const profileName = option('--profile', 'desktop')
const profileDir = join(dshHome, 'profiles', profileName)
const patchPaths = [join(profileDir, 'cordis.patch.yml'), join(dshHome, 'cordis.patch.yml')]

if (existsSync(join(profileDir, 'package.json')) === false) {
  console.log('SKIP: profile not found: ' + profileDir + ' (--profile/--dsh-home select another; nothing changed)')
  process.exit(0)
}

let bad = 0
const requireFromProfile = createRequire(join(profileDir, 'package.json'))
for (const specifier of [PKG, PKG + '/client', PKG + '/skin.json', PKG + '/package.json']) {
  try {
    console.log('RESOLVES  ' + specifier + '  ->  ' + requireFromProfile.resolve(specifier))
  } catch (error) {
    bad += 1
    console.log('UNRESOLVED  ' + specifier + '  ::  ' + error.code)
  }
}

// Align the managed block with the active row (opt-in only; backed up when written).
for (const patchPath of patchPaths) {
  if (existsSync(patchPath) === false) continue
  let text = readFileSync(patchPath, 'utf8')
  if (text.includes(WIRING)) {
    console.log('managed block already lists ' + WIRING + ' (' + patchPath + ')')
    continue
  }
  const endMarker = '# --- end dsh-skin managed ---'
  if (text.includes(endMarker) === false) {
    console.log('no managed block in ' + patchPath)
    continue
  }
  if (align === false) {
    console.log('NEEDS ALIGN: ' + patchPath + ' (rerun with --align to write; nothing changed)')
    continue
  }
  const backupPath = patchPath + '.preflight-' + new Date().toISOString().replace(/[:.]/g, '-') + '.bak'
  copyFileSync(patchPath, backupPath)
  text = text.replace(endMarker, `- id: ${WIRING}\n  disabled: false\n${endMarker}`)
  writeFileSync(patchPath, text, 'utf8')
  console.log('managed block updated: ' + patchPath + ' (backup: ' + backupPath + ')')
}

const profilePatch = patchPaths[0]
console.log('\n--- profile cordis.patch.yml ---')
console.log(existsSync(profilePatch) ? readFileSync(profilePatch, 'utf8') : '(missing: ' + profilePatch + ')')
process.exitCode = bad === 0 ? 0 : 1
