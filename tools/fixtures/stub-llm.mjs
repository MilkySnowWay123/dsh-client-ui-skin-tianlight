#!/usr/bin/env node
// A local Anthropic-Messages stub, so an isolated DSH lab can produce a REAL transcript
// without any credential or network call (v2.4.0 acceptance §5.1, route B).
//
//   node tools/fixtures/stub-llm.mjs [--port 0] [--log <file>]
//
// It answers the two requests the `@deepseek-ai/dsh-llm-deepseek` adapter makes against a
// custom `baseURL` (both read off the adapter source of 0.2.2-rc.5):
//
//   GET  /models          -> { data: [{ id, name }] }        (model listing)
//   POST /v1/messages     -> Anthropic Messages SSE stream   (the chat turn)
//
// The reply echoes a short acknowledgement plus the user's last line, which makes the
// transcript visibly a real round-trip instead of a canned banner.
//
// The port is printed on stdout as `PORT=<n>` as soon as it is bound; the caller puts
// `baseURL: http://127.0.0.1:<n>` into a `llm-deepseek` config and `DEEPSEEK_API_KEY`
// into `$DSH_HOME/.env`. Every request is appended to `--log` as one JSON line.
import { createWriteStream, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, resolve } from 'node:path'

const argv = process.argv.slice(2)
const option = (name, fallback = null) => {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] !== undefined && argv[index + 1].startsWith('--') === false ? argv[index + 1] : fallback
}
const port = Number(option('--port', '0')) || 0
const logPath = option('--log', null)
const log = logPath === null ? null : (() => {
  const target = resolve(logPath)
  mkdirSync(dirname(target), { recursive: true })
  return createWriteStream(target, { flags: 'a' })
})()
const record = (entry) => {
  if (log !== null) log.write(JSON.stringify(entry) + '\n')
}

const MODELS = [
  { id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash' },
  { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro' },
]

const readBody = (request) =>
  new Promise((done) => {
    let text = ''
    request.on('data', (chunk) => {
      text += chunk
    })
    request.on('end', () => done(text))
  })

/** Last user text of an Anthropic Messages request. */
function lastUserText(payload) {
  const messages = Array.isArray(payload?.messages) ? payload.messages : []
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message?.role !== 'user') continue
    if (typeof message.content === 'string') return message.content
    if (Array.isArray(message.content)) {
      return message.content
        .filter((block) => block?.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text)
        .join(' ')
    }
  }
  return ''
}

function replyFor(text) {
  // A short, deterministic acknowledgement: enough to be visibly a real turn, short
  // enough that six of them fit on one screenshot.
  const trimmed = String(text).replace(/\s+/g, ' ').trim()
  if (trimmed === '') return '好的，我在。'
  if (/[?？]|^\s*(can|what|how|why|是否|能不能|有没有)/i.test(trimmed)) {
    return '可以：这条回复来自本地 stub 模型，用来验证真实气泡的渲染与对比度。'
  }
  if (/[\u4e00-\u9fff]/.test(trimmed)) return '收到：' + trimmed.slice(0, 24) + (trimmed.length > 24 ? '…' : '')
  return 'Got it: ' + trimmed.slice(0, 40) + (trimmed.length > 40 ? '…' : '')
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1')
  const entry = { at: Date.now(), method: request.method, path: url.pathname }
  // ---- model listing -------------------------------------------------------
  if (request.method === 'GET' && (url.pathname === '/models' || url.pathname === '/v1/models')) {
    record({ ...entry, status: 200, kind: 'listing' })
    const body = JSON.stringify({ data: MODELS })
    response.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
    response.end(body)
    return
  }
  // ---- messages ------------------------------------------------------------
  if (request.method === 'POST' && /(^|\/)messages$/.test(url.pathname)) {
    const raw = await readBody(request)
    let payload = null
    try {
      payload = JSON.parse(raw)
    } catch {
      payload = null
    }
    const text = lastUserText(payload)
    const reply = replyFor(text)
    const model = typeof payload?.model === 'string' ? payload.model : 'deepseek-flash'
    record({ ...entry, status: 200, kind: 'messages', model, promptChars: text.length, replyChars: reply.length })
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    })
    const send = (event, data) => {
      response.write('event: ' + event + '\n')
      response.write('data: ' + JSON.stringify(data) + '\n\n')
    }
    const outputTokens = Math.max(1, Math.ceil(reply.length / 2))
    send('message_start', {
      type: 'message_start',
      message: {
        id: 'msg_' + Math.random().toString(36).slice(2, 10),
        type: 'message',
        role: 'assistant',
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: Math.max(1, Math.ceil(text.length / 2)), output_tokens: 0 },
      },
    })
    send('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    // Stream in small slices so the UI shows a real streaming reply, not one blob.
    for (let index = 0; index < reply.length; index += 6) {
      send('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: reply.slice(index, index + 6) } })
    }
    send('content_block_stop', { type: 'content_block_stop', index: 0 })
    send('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: outputTokens } })
    send('message_stop', { type: 'message_stop' })
    response.end()
    return
  }
  // Anything else is reported in the log so an unexpected probe is visible, not silent.
  record({ ...entry, status: 404, kind: 'unknown', contentType: request.headers['content-type'] ?? '' })
  response.writeHead(404, { 'content-type': 'application/json' })
  response.end(JSON.stringify({ error: { type: 'not_found', message: url.pathname } }))
})

server.listen(port, '127.0.0.1', () => {
  const address = server.address()
  const bound = typeof address === 'object' && address !== null ? address.port : port
  console.log('PORT=' + bound)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
