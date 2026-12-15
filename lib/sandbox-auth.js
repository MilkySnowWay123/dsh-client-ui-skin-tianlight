// DSH 0.3.0+ webserver authorization bridge for sandboxed wallpaper frames.
//
// 0.2.x had no DSH-side webserver auth: the skin's own same-origin fence in
// `lib/index.js` (and the WE bridge's fence) admitted opaque-origin GET/HEAD for the
// read-only scene/web resource prefixes while rejecting writes and every other path.
//
// 0.3.0 added a webserver authorization layer (`auth` policy + the
// `webserver/authorize` bail event). Its default `required` policy rejects an opaque
// iframe before our handler runs: the frame sends `Sec-Fetch-Site: cross-site` with no
// `Origin` (script/img/media) or `Origin: null` (CORS fetch), and the default
// authenticate path also refuses an untrusted/cross-site request even for `anonymous`
// routes. Without an exemption the sandboxed WE web / scene / local web projects can no
// longer load their own files on 0.3.0.
//
// This module restores parity, WITHOUT widening the old read-only surface:
//   - only GET/HEAD;
//   - only opaque (`Origin: null`) or no-Origin cross-site sandbox requests;
//   - only the same read-only prefixes the 0.2.x fences already allowed:
//       /skin-tianlight/_engine/webwallgl.js
//       /skin-tianlight/_scene-frame
//       /skin-tianlight/_scene-project/…
//       /skin-tianlight/_web-project/…
//       /api/we-wallpaper/web/…          (WE web-project iframe assets)
//   - never a write route; everything else stays `required` and goes through DSH auth.
//
// `lib/index.js` registers the prepended `webserver/authorize` listener and passes
// `sandboxAuthPolicy` as each route's `auth`. On 0.2.x the `auth` field is ignored and
// the event never fires, so the old path is unchanged.
import { ROUTE } from './media-types.js'
import { WE_API_PREFIX } from './we-wallpaper/host.mjs'

/** Read-only prefixes a sandboxed wallpaper frame may fetch (see the header comment). */
const SANDBOX_READ_PREFIXES = [
  ROUTE + '/_engine/webwallgl.js',
  ROUTE + '/_scene-frame',
  ROUTE + '/_scene-project/',
  ROUTE + '/_web-project/',
  WE_API_PREFIX + '/web/',
]

/** Pathname of a request object (`url` is a WHATWG URL in 0.3.0) or a raw Node request. */
function requestPathname(request) {
  const raw = request?.url
  if (typeof raw === 'string') {
    try {
      return new URL(raw, 'http://localhost').pathname
    } catch {
      return ''
    }
  }
  if (raw !== null && typeof raw === 'object' && typeof raw.pathname === 'string') return raw.pathname
  return ''
}

/**
 * True when the request is a read-only request from an opaque sandboxed frame for one
 * of the whitelisted scene/web resource prefixes.
 *
 * A third-party page's cross-origin fetch carries its real `Origin` and is NOT admitted
 * here (the 0.2.x fence already relied on PNA for that case; keeping the stricter shape
 * costs nothing for our own frames, which send `Origin: null` or no `Origin` at all).
 */
export function isSandboxReadRequest(request) {
  const method = String(request?.method ?? 'GET').toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') return false
  const headers = request?.headers ?? {}
  const origin = headers.origin
  const crossSite = String(headers['sec-fetch-site'] ?? '') === 'cross-site'
  const opaque = origin === 'null'
  const noOrigin = origin === undefined || origin === ''
  if (!(opaque || (noOrigin && crossSite))) return false
  const pathname = requestPathname(request)
  if (pathname === '') return false
  for (const prefix of SANDBOX_READ_PREFIXES) {
    if (prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix) return true
  }
  return false
}

/** Route `auth` policy for DSH 0.3.0+: anonymous for the sandbox read channel only. */
export function sandboxAuthPolicy(request) {
  return isSandboxReadRequest(request) ? 'anonymous' : 'required'
}

/** Exposed for tests (the list is also the contract the old fence must mirror). */
export const __test = { SANDBOX_READ_PREFIXES }
