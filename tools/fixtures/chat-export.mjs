#!/usr/bin/env node
// Build a DeepSeek chat-export ZIP that the product's own importer accepts
// (`@deepseek-ai/dsh-deepseek-chat-import`, export_format_version 3).
//
//   node tools/fixtures/chat-export.mjs --out <file.zip> [--turns 6]
//
// Why: the acceptance wants a REAL 6-turn transcript in the lab. Writing the session
// store directly does not make the session listable in this build (see
// docs/ACCEPTANCE-v2.4.0.md §4.3); importing through the product's supported path does,
// because the host creates and registers the Session itself.
//
// Archive layout (validated field by field against the importer's zod schemas):
//   manifest.json              { "export_format_version": 3 }
//   chat_session_index.json    [{ id, inserted_at, updated_at }]
//   chat_sessions/<id>.json    { id, title, current_message_id, inserted_at,
//                                messages: [{ id, parent_id, role: USER|ASSISTANT,
//                                             status, inserted_at,
//                                             fragments: [{ type: REQUEST|RESPONSE, content }] }] }
//
// The ZIP is written with stored (uncompressed) entries so the file is small, valid and
// dependency-free: one local header per entry, a central directory, and the EOCD record.
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { mkdirSync } from 'node:fs'

const argv = process.argv.slice(2)
const option = (name, fallback = null) => {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] !== undefined && argv[index + 1].startsWith('--') === false ? argv[index + 1] : fallback
}
const out = option('--out', null)
if (out === null) {
  console.error('usage: node tools/fixtures/chat-export.mjs --out <file.zip> [--turns 6]')
  process.exit(2)
}
const TURNS = Math.max(1, Math.min(12, Number(option('--turns', '6')) || 6))

const TURNS_CONTENT = [
  { user: '你好，帮我把侧栏和对话区的底色分开调一下。', assistant: '可以。壁纸面板 →「可读性 → 表面厚度」现在有两条滑杆：侧栏和对话区各一条，默认显示「跟随壁纸」。' },
  { user: '默认是哪个效果？会把我现在的样子改掉吗？', assistant: '不会。「跟随壁纸」就是 2.3.1 的公式值：浅色侧栏 0.80–1.00、对话区透明；只有深色主题遇到亮壁纸时护栏才会自动加深。' },
  { user: 'Can I set an exact percentage instead?', assistant: 'Yes — drag the slider and the label switches to a percentage such as 58%; a “restore follow” button appears next to it.' },
  { user: '那「加强」和「关闭」有什么区别？', assistant: '「加强」把目标对比度提高到阈值 +1.5 并允许再深一档；「关闭」完全不介入，只保留你手动设置的值，状态行会写出真实比值。' },
  { user: '检查当前画面能给我什么？', assistant: '点一下会对侧栏、对话区、面板立刻采样一次，给出各自的真实对比度；「按结果加深」再把没达标的两处一次写到刚好达标加 0.1 余量。' },
  { user: 'Good. Keep the wallpaper untouched.', assistant: 'It is. Only the fill behind the text changes — no blur layer, no wallpaper filter, and the full-page fog is halved while a zone underlay is active.' },
]

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

const now = Date.now()
const pad = (value) => String(value).padStart(2, '0')
/** DOS date/time for the ZIP local header (local time, second precision). */
function dosTime(date) {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}
/** RFC 3339 with milliseconds, e.g. 2026-12-04T06:00:00.000Z */
const rfc3339 = (ms) => new Date(ms).toISOString()

const sessionId = 'seed-' + now.toString(36)
const startedAt = now - TURNS * 90_000
const messages = []
let messageId = 1
for (let turn = 0; turn < Math.min(TURNS, TURNS_CONTENT.length); turn += 1) {
  const pair = TURNS_CONTENT[turn]
  const userAt = startedAt + turn * 90_000
  const assistantAt = userAt + 12_000
  messages.push({
    id: messageId,
    parent_id: messageId === 1 ? null : messageId - 1,
    role: 'USER',
    status: 'FINISHED',
    inserted_at: rfc3339(userAt),
    fragments: [{ type: 'REQUEST', content: pair.user }],
  })
  messageId += 1
  messages.push({
    id: messageId,
    parent_id: messageId - 1,
    role: 'ASSISTANT',
    status: 'FINISHED',
    inserted_at: rfc3339(assistantAt),
    fragments: [{ type: 'RESPONSE', content: pair.assistant }],
  })
  messageId += 1
}

const files = [
  { name: 'manifest.json', data: JSON.stringify({ export_format_version: 3 }) },
  {
    name: 'chat_session_index.json',
    data: JSON.stringify([
      {
        id: sessionId,
        title: '天光 · 表面厚度 6 轮验收',
        pinned: false,
        message_count: messages.length,
        inserted_at: rfc3339(startedAt),
        updated_at: rfc3339(startedAt + messages.length * 1000),
      },
    ]),
  },
  {
    name: 'chat_sessions/' + sessionId + '.json',
    data: JSON.stringify({
      id: sessionId,
      title: '天光 · 表面厚度 6 轮验收',
      current_message_id: messages[messages.length - 1].id,
      inserted_at: rfc3339(startedAt),
      messages,
    }),
  },
]

const chunks = []
const central = []
let offset = 0
for (const file of files) {
  const nameBuffer = Buffer.from(file.name, 'utf8')
  const dataBuffer = Buffer.from(file.data, 'utf8')
  const crc = crc32(dataBuffer)
  const stamp = dosTime(new Date(startedAt))
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4) // version needed
  local.writeUInt16LE(0x0800, 6) // UTF-8 names
  local.writeUInt16LE(0, 8) // stored
  local.writeUInt16LE(stamp.time, 10)
  local.writeUInt16LE(stamp.date, 12)
  local.writeUInt32LE(crc, 14)
  local.writeUInt32LE(dataBuffer.length, 18)
  local.writeUInt32LE(dataBuffer.length, 22)
  local.writeUInt16LE(nameBuffer.length, 26)
  local.writeUInt16LE(0, 28)
  chunks.push(local, nameBuffer, dataBuffer)

  const entry = Buffer.alloc(46)
  entry.writeUInt32LE(0x02014b50, 0)
  entry.writeUInt16LE(20, 4) // version made by
  entry.writeUInt16LE(20, 6) // version needed
  entry.writeUInt16LE(0x0800, 8)
  entry.writeUInt16LE(0, 10)
  entry.writeUInt16LE(stamp.time, 12)
  entry.writeUInt16LE(stamp.date, 14)
  entry.writeUInt32LE(crc, 16)
  entry.writeUInt32LE(dataBuffer.length, 20)
  entry.writeUInt32LE(dataBuffer.length, 24)
  entry.writeUInt16LE(nameBuffer.length, 28)
  entry.writeUInt16LE(0, 30) // extra
  entry.writeUInt16LE(0, 32) // comment
  entry.writeUInt16LE(0, 34) // disk
  entry.writeUInt16LE(0, 36) // internal attrs
  entry.writeUInt32LE(0, 38) // external attrs
  entry.writeUInt32LE(offset, 42)
  central.push(entry, nameBuffer)
  offset += local.length + nameBuffer.length + dataBuffer.length
}
const centralBuffer = Buffer.concat(central)
const eocd = Buffer.alloc(22)
eocd.writeUInt32LE(0x06054b50, 0)
eocd.writeUInt16LE(0, 4)
eocd.writeUInt16LE(0, 6)
eocd.writeUInt16LE(files.length, 8)
eocd.writeUInt16LE(files.length, 10)
eocd.writeUInt32LE(centralBuffer.length, 12)
eocd.writeUInt32LE(offset, 16)
eocd.writeUInt16LE(0, 20)
const archive = Buffer.concat([...chunks, centralBuffer, eocd])

const target = resolve(out)
mkdirSync(dirname(target), { recursive: true })
writeFileSync(target, archive)
console.log(
  JSON.stringify(
    {
      out: target,
      bytes: archive.length,
      sessionId,
      turns: Math.min(TURNS, TURNS_CONTENT.length),
      messageCount: messages.length,
      entries: files.map((file) => file.name),
    },
    null,
    2,
  ),
)
