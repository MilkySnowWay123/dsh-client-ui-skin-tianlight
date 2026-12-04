#!/usr/bin/env node
// Seed a reviewable 6-turn session into a throwaway DSH home (v2.5.0 acceptance §5.1).
//
//   node tools/fixtures/seed-session.mjs --home <DSH_HOME> [--workspace <cwd>] [--turns 6] [--json]
//
// STATUS: the file it writes is a valid v4 session (the shapes below were read off real
// sessions of the same build), but this DSH build does NOT list a session that was only
// placed on disk: after the workspace folder key was fixed and the session was added to
// the workspace registry (`storages/workspace.json` -> tables.workspaces[id].sessionIds,
// "sessions accounted to this Workspace"), the sidebar still showed only the new-session
// row and `[data-tl-bubble]` stayed at 0. The missing piece is whatever index this build
// consults before a session becomes listable — most likely a rebuild-on-boot step or the
// projection cache under `storages/session_projcache/sessions/<id>.json` (5619-byte
// derived record, version 7, ~20 projection rows). Recorded in
// docs/ACCEPTANCE-v2.5.0.md §4.3; do not claim a working fixture until the product lists
// the seeded session.
//
// Why a file and not a model: the acceptance wants REAL bubbles, and an isolated lab has
// no model credentials. Writing the product's own on-disk format is the only path that
// needs neither a network round-trip nor a credential.
//
// The event shapes below were read off real sessions of the same DSH build (0.2.2-rc.5):
//   header   { type: "session", version: 4, id, createdAt, cwd, isSeeded, delegationDepth, agentPreset }
//   turn     turn/start -> user/message -> assistant/message -> turn/end
//   enums    message.role user|assistant, message.source.kind user|model,
//            content.type text, surfaceOp "append", turn/end.reason.kind completed,
//            replayState.response.kind deepseek-messages
// Everything else (ids, timestamps, token counts) is synthetic but well formed.
//
// This tool only ever writes inside the DSH home it is given; it never touches the
// user's own ~/.dsh, and it refuses to overwrite an existing session id.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib'

const argv = process.argv.slice(2)
const option = (name, fallback = null) => {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] !== undefined && argv[index + 1].startsWith('--') === false ? argv[index + 1] : fallback
}
const home = option('--home', null)
if (home === null) {
  console.error('usage: node tools/fixtures/seed-session.mjs --home <DSH_HOME> [--workspace <cwd>] [--turns 6]')
  process.exit(2)
}
const homePath = resolve(home)
if (!existsSync(homePath)) {
  console.error('seed-session: ' + homePath + ' does not exist')
  process.exit(2)
}
const TURNS = Math.max(1, Math.min(12, Number(option('--turns', '6')) || 6))
/**
 * The product's default workspace for a fresh home: `~/Documents/deepseek-harness/
 * default-workspace` (read off a real session header of the same build). The session
 * FILE still lives inside the throwaway home; only this path string is referenced.
 */
const DEFAULT_WORKSPACE = join(homedir(), 'Documents', 'deepseek-harness', 'default-workspace')

/**
 * Directory name DSH uses for a workspace: every character outside [A-Za-z0-9-] becomes
 * `~XXXX` (4 hex digits of the code unit) or `-` for a path separator, wrapped in `--`.
 * Verified against real homes: `D:\DeepSeek Harness(2)` -> `--D-DeepSeek~0020Harness~00282~00299--`
 * (see docs: the exact spelling of `)` is ~0029).
 */
function workspaceKey(path) {
  let out = ''
  let separatorRun = false
  for (const char of String(path)) {
    if (char === '\\' || char === '/' || char === ':') {
      // A run of separators collapses into ONE '-': `C:\Users` -> `C-Users`
      // (verified against a real home: `--C-Users-57579-Documents-...--`).
      if (separatorRun === false) out += '-'
      separatorRun = true
      continue
    }
    separatorRun = false
    if (/[A-Za-z0-9-]/.test(char)) out += char
    else out += '~' + char.codePointAt(0).toString(16).padStart(4, '0')
  }
  return '--' + out + '--'
}

/** Reuse an existing workspace folder when the home already has one (its cwd is authoritative). */
function findExistingWorkspace() {
  const sessionsRoot = join(homePath, 'sessions')
  if (!existsSync(sessionsRoot)) return null
  for (const entry of readdirSync(sessionsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dir = join(sessionsRoot, entry.name)
    for (const child of readdirSync(dir, { withFileTypes: true })) {
      if (!child.isDirectory()) continue
      const file = join(dir, child.name, 'session.v4.jsonl.zstd')
      if (!existsSync(file)) continue
      try {
        const text = zstdDecompress(file)
        const header = JSON.parse(text.split('\n')[0])
        if (typeof header.cwd === 'string' && header.cwd !== '') return { name: entry.name, cwd: header.cwd }
      } catch {
        // an unreadable session is not a workspace reference
      }
    }
    return { name: entry.name, cwd: option('--workspace', DEFAULT_WORKSPACE) }
  }
  return null
}

function zstdDecompress(file) {
  // Node 24 exposes zstd in node:zlib; older runtimes simply skip workspace reuse.
  const decompress = zstdDecompressSync ?? null
  if (typeof decompress === 'function') return decompress(readFileSync(file)).toString('utf8')
  return ''
}

const MESSAGES = [
  { user: '你好，帮我把侧栏和对话区的底色分开调一下。', assistant: '可以。壁纸面板里的「可读性 → 表面厚度」现在有两条滑杆：侧栏和对话区各一条，默认是「跟随壁纸」。' },
  { user: '默认是哪个效果？会把我现在的样子改掉吗？', assistant: '不会。「跟随壁纸」就是 2.3.1 的公式值，侧栏 0.80–1.00、对话区透明；只有深色主题遇到亮壁纸时护栏才会自动加深。' },
  { user: 'Can I set an exact percentage instead?', assistant: 'Yes — drag the slider; the value switches to a percentage such as 58%, and a “restore follow” button appears next to it.' },
  { user: '那「加强」和「关闭」有什么区别？', assistant: '「加强」把目标对比度提高到阈值 +1.5，并允许再深一档；「关闭」完全不介入，只保留你手动设置的值，状态行会写出真实比值。' },
  { user: '检查当前画面能给我什么？', assistant: '点一下会对侧栏、对话区、面板立刻采样一次，给出各自的真实对比度；「按结果加深」再把没达标的两处一次写到刚好达标加 0.1 余量。' },
  { user: 'Good. Keep the wallpaper untouched.', assistant: 'It is. Only the fill behind the text changes — no blur layer, no wallpaper filter, and the fog over the page is halved while a zone underlay is active.' },
]

const createdAt = Date.now() - TURNS * 60_000
const id = 'session-' + randomUUID()
const existing = findExistingWorkspace()
const workspaceCwd = existing === null ? option('--workspace', DEFAULT_WORKSPACE) : existing.cwd
const workspaceName = existing === null ? workspaceKey(workspaceCwd) : existing.name
const sessionDir = join(homePath, 'sessions', workspaceName, id)
if (existsSync(sessionDir)) {
  console.error('seed-session: refusing to overwrite ' + sessionDir)
  process.exit(1)
}
mkdirSync(sessionDir, { recursive: true })

let time = createdAt
const tick = () => {
  time += 900 + Math.floor(Math.random() * 400)
  return time
}
const events = []
let seq = 0
const push = (type, data, extra = {}) => {
  events.push({ type, seq, time: tick(), data, ...extra })
  seq += 1
}

events.push({
  type: 'session',
  version: 4,
  id,
  createdAt,
  cwd: workspaceCwd,
  isSeeded: true,
  delegationDepth: 0,
  agentPreset: 'standard',
})
push('permission/preset', { preset: 'workspace-write' })
push('sandbox/mode', { mode: 'workspace-write' })
push('approval/policy', { policy: 'ask' })
push('model/selection', { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' })

const count = Math.min(TURNS, MESSAGES.length)
for (let turn = 1; turn <= count; turn += 1) {
  const pair = MESSAGES[turn - 1]
  push('turn/start', { turn })
  push(
    'user/message',
    { content: [{ type: 'text', text: pair.user }], source: { kind: 'user' }, role: 'user', id: randomUUID() },
    { surfaceOp: 'append' },
  )
  const blockStart = tick()
  push(
    'assistant/message',
    {
      turn,
      step: 1,
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: pair.assistant }],
        source: {
          kind: 'model',
          provider: 'deepseek-account',
          model: 'deepseek-flash',
          replayState: { response: { kind: 'deepseek-messages', version: 1, model: 'deepseek-flash' }, blocks: [{ type: 'text', signature: randomUUID() }] },
        },
        id: randomUUID(),
      },
      usage: { inputTokens: 640 + turn * 37, outputTokens: 48 + pair.assistant.length, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 700 + turn * 37 + pair.assistant.length },
      stream: [
        { type: 'block-start', time: blockStart, chunk: { type: 'block-start', index: 0, blockType: 'text' } },
        { type: 'block-end', time: blockStart + 40, chunk: { type: 'block-end', index: 0, block: { type: 'text', text: pair.assistant } } },
        { type: 'usage', time: blockStart + 60, usage: { inputTokens: 640 + turn * 37, outputTokens: 48 + pair.assistant.length, totalTokens: 700 + turn * 37 + pair.assistant.length } },
        { type: 'finish', time: blockStart + 70, reason: { kind: 'stop' } },
      ],
    },
    { surfaceOp: 'append' },
  )
  push('turn/end', { turn, reason: { kind: 'completed' } })
}

const text = events.map((event) => JSON.stringify(event)).join('\n') + '\n'
const target = join(sessionDir, 'session.v4.jsonl.zstd')
const compressed = zstdCompressSync(Buffer.from(text, 'utf8'))
writeFileSync(target, compressed)

/**
 * The sidebar does not scan `sessions/`: a session belongs to a workspace only when the
 * workspace registry accounts for it (`storages/workspace.json` ->
 * tables.workspaces[id].sessionIds, "sessions accounted to this Workspace"). Without this
 * step the file is on disk and invisible, which is exactly what the lab saw.
 */
function accountSessionInWorkspace() {
  const storagesDir = join(homePath, 'storages')
  const registryPath = join(storagesDir, 'workspace.json')
  const iso = new Date(createdAt).toISOString()
  let registry = null
  if (existsSync(registryPath)) {
    try {
      registry = JSON.parse(readFileSync(registryPath, 'utf8'))
    } catch {
      registry = null
    }
  }
  if (registry === null || typeof registry !== 'object') {
    registry = {
      unit: { name: 'workspace', version: 2 },
      global: { initialized: true, workspaceIds: [], archivedSessionIds: [], pinnedSessionIds: [], defaultWorkspaceId: undefined },
      tables: { workspaces: {} },
    }
  }
  registry.tables = registry.tables ?? { workspaces: {} }
  registry.tables.workspaces = registry.tables.workspaces ?? {}
  registry.global = registry.global ?? { initialized: true, workspaceIds: [], archivedSessionIds: [], pinnedSessionIds: [] }
  registry.global.workspaceIds = Array.isArray(registry.global.workspaceIds) ? registry.global.workspaceIds : []
  registry.global.archivedSessionIds = Array.isArray(registry.global.archivedSessionIds) ? registry.global.archivedSessionIds : []
  registry.global.pinnedSessionIds = Array.isArray(registry.global.pinnedSessionIds) ? registry.global.pinnedSessionIds : []
  const workspaces = registry.tables.workspaces
  const known = Object.keys(workspaces).find((key) => workspaces[key]?.path === workspaceCwd)
  const workspaceId = known ?? registry.global.defaultWorkspaceId ?? randomUUID()
  if (workspaces[workspaceId] === undefined) {
    workspaces[workspaceId] = { path: workspaceCwd, title: '默认工作区', sessionIds: [], createdAt: iso, updatedAt: iso }
  }
  if (registry.global.workspaceIds.includes(workspaceId) === false) registry.global.workspaceIds.push(workspaceId)
  if (registry.global.defaultWorkspaceId === undefined) registry.global.defaultWorkspaceId = workspaceId
  const entry = workspaces[workspaceId]
  entry.sessionIds = Array.isArray(entry.sessionIds) ? entry.sessionIds : []
  if (entry.sessionIds.includes(id) === false) entry.sessionIds.push(id)
  entry.updatedAt = iso
  mkdirSync(storagesDir, { recursive: true })
  writeFileSync(registryPath, JSON.stringify(registry, null, '\t'))
  return { registryPath, workspaceId }
}

const accounting = accountSessionInWorkspace()

const summary = {
  home: homePath,
  sessionId: id,
  workspace: workspaceCwd,
  workspaceId: accounting.workspaceId,
  registry: accounting.registryPath,
  dir: target,
  turns: count,
  bytes: compressed.length,
  sha256: createHash('sha256').update(compressed).digest('hex').slice(0, 16),
}
if (argv.includes('--json')) console.log(JSON.stringify(summary, null, 2))
else console.log('seeded ' + count + ' turns -> ' + target + ' (' + compressed.length + ' bytes)')
