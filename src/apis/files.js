import { API_BASE, apiFetch } from '../api'
import { encryptString, looksLikeCiphertext } from './pii'

// Backend `file-controller`.
//
// Endpoint shape (verified against live prod OpenAPI, 2026-09-19):
//   GET    /files?registrationId=&stage=&stageId=
//   POST   /files?registrationId=&stage=&stageId=          multipart, field `file`
//   POST   /files/batch?registrationId=&stage=&stageId=    multipart, field `files`
//   GET    /files/{filename}?registrationId=&stage=&stageId=
//   DELETE /files/{filename}?registrationId=&stage=&stageId=
//
// The scoping keys — `stage` (lowercase entity-type tag), `stageId`, and
// `registrationId` — travel as query params, NOT as path segments. An
// earlier iteration of this client mistakenly built path-shaped URLs
// (`/files/{registrationId}/{stage}/{stageId}/...`) and every call
// returned Spring's "No static resource" 500 because no controller
// matched that route.
//
// Convention across the app:
//   - Top-level entities (IA, BSE) pass their own id as both
//     `registrationId` and `stageId`.
//   - `stage` is a lowercase tag chosen by the caller:
//       "ia"                for anything under an IA workspace
//       "bse"               for a BSE candidate record
//       "dia-3c-info-series", "bulk-broadcast", … for DIA content
//     forms (the endpoint slug doubles as the file namespace tag).

const PATH = '/files'

// Live prod probe (2026-09-19) shows the backend accepts only these
// stage strings — anything else 400s with `Invalid stage: ...`.
// If a new DIA content endpoint needs its own bucket, ask backend to
// add it to the whitelist and extend this map.
export const FILE_STAGE = {
  IA: 'registration',   // was 'ia' before Sep '26 — backend uses 'registration'
  BSE: 'bse',
  APPRAISAL: 'appraisal',
}

const SESSION_STORAGE_KEY = 'emat.session'
function getStoredToken() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw)?.token || null
  } catch { return null }
}

// Backend requires PII-protected ids on the file API to be AES-GCM
// ciphertext (url-safe-base64). Plain integers return 400 with
// `Plain-text value rejected: expected an encrypted value for a
// PII-protected field`. `stage` is a non-PII tag and stays plain-text.
//
// Callers hand us whatever id they have in memory — a decrypted plain
// integer, a raw ciphertext string already read from an earlier
// response, or (legacy) a `ENC:...` string from an older URL. The
// helper normalises all three to the current wire format: strip legacy
// prefix, pass through anything already shaped like ciphertext, encrypt
// anything that still looks like plaintext.
async function encryptIdForFiles(v) {
  const s = v == null ? '' : String(v)
  if (!s) return s
  const stripped = s.startsWith('ENC:') ? s.slice(4) : s
  if (looksLikeCiphertext(stripped)) return stripped
  return await encryptString(stripped)
}

async function scopeQuery(registrationId, stage, stageId) {
  const [encReg, encStage] = await Promise.all([
    encryptIdForFiles(registrationId),
    encryptIdForFiles(stageId),
  ])
  const p = new URLSearchParams()
  p.set('registrationId', encReg)
  p.set('stage', String(stage))
  p.set('stageId', encStage)
  return p.toString()
}

// GET /files?registrationId=&stage=&stageId= → UploadedFileResponse[]
export async function listFiles(registrationId, stage, stageId, { signal } = {}) {
  const qs = await scopeQuery(registrationId, stage, stageId)
  return apiFetch(`${PATH}?${qs}`, { signal })
}

// POST /files?…  multipart/form-data, field name `file`
export async function uploadFile(registrationId, stage, stageId, file, { signal } = {}) {
  const bearer = getStoredToken()
  const form = new FormData()
  form.append('file', file)

  const qs = await scopeQuery(registrationId, stage, stageId)
  const res = await fetch(
    `${API_BASE}${PATH}?${qs}`,
    {
      method: 'POST',
      signal,
      headers: {
        Accept: 'application/json',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: form,
    },
  )

  const text = await res.text()
  const data = text ? safeJson(text) : null
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || `Upload failed (${res.status})`
    const err = new Error(msg)
    err.status = res.status
    err.data = data
    throw err
  }
  return unwrap(data)
}

// POST /files/batch?…  multipart/form-data, repeating field `files`
export async function uploadFilesBatch(registrationId, stage, stageId, files, { signal } = {}) {
  if (!files || files.length === 0) return []
  const bearer = getStoredToken()
  const form = new FormData()
  for (const f of files) form.append('files', f)

  const qs = await scopeQuery(registrationId, stage, stageId)
  const res = await fetch(
    `${API_BASE}${PATH}/batch?${qs}`,
    {
      method: 'POST',
      signal,
      headers: {
        Accept: 'application/json',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: form,
    },
  )

  const text = await res.text()
  const data = text ? safeJson(text) : null
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || `Batch upload failed (${res.status})`
    const err = new Error(msg)
    err.status = res.status
    err.data = data
    throw err
  }
  const payload = unwrap(data)
  return Array.isArray(payload)
    ? payload
    : (Array.isArray(payload?.content) ? payload.content
      : (Array.isArray(payload?.items) ? payload.items : []))
}

// DELETE /files/{filename}?…
export async function deleteFile(registrationId, stage, stageId, filename, { signal } = {}) {
  const qs = await scopeQuery(registrationId, stage, stageId)
  return apiFetch(
    `${PATH}/${encodeURIComponent(filename)}?${qs}`,
    { method: 'DELETE', signal },
  )
}

// Absolute URL for a specific file — pair with `downloadFile()` since
// bearer auth is required (naked <a href> won't carry the header).
// Async now because backend requires ENC-encrypted IDs on the query
// string; encryptString is a WebCrypto AES call.
export async function fileUrl(registrationId, stage, stageId, filename) {
  const qs = await scopeQuery(registrationId, stage, stageId)
  return `${API_BASE}${PATH}/${encodeURIComponent(filename)}?${qs}`
}

// Fetches the file as a Blob and triggers a browser download.
export async function downloadFile(registrationId, stage, stageId, filename) {
  const url = await fileUrl(registrationId, stage, stageId, filename)
  saveBlob(await fetchFileBlob(url), filename)
}

// Opens a stored file in a new tab. PDFs and images render inline; formats
// the browser can't display (.doc/.docx) fall back to a download.
//
// The tab is opened *before* the first await, while the click's user
// gesture is still active — opening it after the fetch resolves gets
// swallowed by popup blockers.
export async function viewFile(registrationId, stage, stageId, filename) {
  const win = openPendingWindow()
  try {
    const url = await fileUrl(registrationId, stage, stageId, filename)
    showBlob(await fetchFileBlob(url), filename, win)
  } catch (err) {
    win?.close()
    throw err
  }
}

// Same as viewFile, for records that store an absolute file-API URL
// rather than a filename (DIA content `attachment` fields).
export async function viewFileUrl(url, filename) {
  const win = openPendingWindow()
  try {
    showBlob(await fetchFileBlob(url), filename || filenameFromUrl(url), win)
  } catch (err) {
    win?.close()
    throw err
  }
}

// Previews a picked-but-not-yet-uploaded File straight from memory.
export function viewLocalFile(file) {
  showBlob(file, file.name, openPendingWindow())
}

export function filenameFromUrl(url) {
  if (!url) return ''
  try {
    const last = String(url).split('?')[0].split('#')[0].split('/').filter(Boolean).pop() || ''
    return decodeURIComponent(last)
  } catch {
    return ''
  }
}

// Bearer auth is required, so a plain <a href> can't open these — fetch
// with the header and hand the browser a blob instead.
async function fetchFileBlob(url) {
  const bearer = getStoredToken()
  const res = await fetch(url, {
    headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
  })
  if (!res.ok) throw new Error(`Couldn't open the file (${res.status})`)
  return res.blob()
}

// Backend serves most files as application/octet-stream, which a browser
// will only ever download — so the inline type comes from the extension.
const INLINE_TYPES = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  html: 'text/html',
  htm: 'text/html',
}

function inlineTypeFor(filename, blobType) {
  const ext = String(filename || '').split('.').pop().toLowerCase()
  if (INLINE_TYPES[ext]) return INLINE_TYPES[ext]
  return Object.values(INLINE_TYPES).includes(blobType) ? blobType : null
}

// UAT 2026-12-17 #5 — surfaced from `showBlob` when the file isn't
// previewable in-browser. Callers catch this, close the pending tab,
// and show a toast like "Word documents can't be previewed — download
// instead". Previously showBlob would silently call saveBlob, which
// made View + Download look identical for every Office file.
export class UnsupportedPreviewError extends Error {
  constructor(filename) {
    super(`"${filename}" cannot be previewed in the browser — use Download.`)
    this.name = 'UnsupportedPreviewError'
    this.filename = filename
  }
}

function openPendingWindow() {
  const win = window.open('', '_blank')
  if (win) {
    win.document.title = 'Opening file…'
    win.document.body.style.fontFamily = 'system-ui, sans-serif'
    win.document.body.textContent = 'Opening file…'
  }
  return win
}

function showBlob(blob, filename, win) {
  const type = inlineTypeFor(filename, blob.type)
  // UAT 2026-12-17 #5 — View previously fell through to saveBlob (same as
  // Download) for every non-previewable type, making the two buttons look
  // identical. Instead throw so the caller can surface a specific "use
  // Download" message. Popup blocked (win null) still falls through to
  // save as the lesser-of-two-evils — the user clicked View intending to
  // see the file.
  if (!type) {
    win?.close()
    throw new UnsupportedPreviewError(filename)
  }
  if (!win) {
    saveBlob(blob, filename)
    return
  }
  const typed = blob.type === type ? blob : new Blob([blob], { type })
  const href = URL.createObjectURL(typed)
  win.location.href = href
  // The new tab needs the URL alive while it loads; revoke well after.
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
}

function saveBlob(blob, filename) {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(href)
}

// Response envelope unwrap — matches `apiFetch` in api.js. The multipart
// endpoints use bare fetch, so we handle the envelope ourselves.
function unwrap(v) {
  if (v != null && typeof v === 'object' && 'status' in v && 'data' in v) return v.data
  return v
}

function safeJson(t) {
  try { return JSON.parse(t) } catch { return null }
}
