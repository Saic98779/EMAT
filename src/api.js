import { decryptString, encryptString, looksLikeCiphertext } from './apis/pii'

// Base URL for the backend.
//
// Default: `/emat/v1` — matches the Vite dev proxy in dev, and the nginx
// reverse-proxy expected in prod. Baking the default in so builds don't
// depend on env-var wiring in the CI/Jenkins pipeline; a bare `npm run
// build` still produces working paths.
//
// Override with `.env` → `VITE_API_BASE_URL=…` if you need a different
// prefix (e.g. an absolute API host during a cross-origin test).
export const API_BASE = import.meta.env.VITE_API_BASE_URL || '/emat/v1'

// Kept in sync with STORAGE_KEY in auth.jsx. Duplicated here rather than
// imported to avoid a circular dependency (auth.jsx already imports api.js).
const SESSION_STORAGE_KEY = 'emat.session'

function getStoredToken() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw)?.token || null
  } catch { return null }
}

// Thin fetch wrapper: sends JSON, attaches Bearer token from the stored session
// (unless explicitly overridden), throws with the server message on non-2xx.
//
// ── Response envelope (Aug '26) ──
// Backend now wraps every response as:
//   { status: 200, message: "…", data: <actual payload> }
// `apiFetch` unwraps this transparently so every caller keeps receiving the
// raw payload it always did. Older shape (bare payload) is preserved as a
// fallback — the two are disambiguated by looking for the three envelope
// keys together. Error responses still surface `message` through the
// thrown Error the same way, whether wrapped or not.
export async function apiFetch(path, { method = 'GET', body, token, headers = {}, signal, skipPathCrypto = false } = {}) {
  const bearer = token === undefined ? getStoredToken() : token
  const skipCrypto = shouldSkipCrypto(path)

  // ── PII encryption middleware ────────────────────────────────────
  // Backend requires PII-marked fields on request bodies to be
  // AES-encrypted (`ENC:<url-safe-b64>` per apis/pii.js) and Long IDs
  // in URL path segments to be encrypted too. Anything in
  // `CRYPTO_SKIP_PATHS` bypasses this middleware — that covers the
  // login handshake (RSA on password), the public-key fetch, captcha,
  // and the AES key fetch itself. Everything else goes through.
  // `/files/*` is a special case introduced by commit 20c952b:
  //   • Path encryption is still skipped — file-controller has no
  //     `EncryptedIdConverter`, so `ENC:...` path segments 404.
  //   • Body encryption stays skipped — uploads go via bare `fetch` +
  //     multipart, and metadata endpoints carry no PII body fields.
  //   • Response decryption MUST run — `UploadedFileResponse.id` is
  //     now returned as `ENC:...` and needs to be decrypted for the
  //     UI to display the numeric id.
  const isFiles = !skipCrypto && isFilesPath(path)
  // `skipPathCrypto` (per-call opt-out) lets a specific call keep body +
  // response crypto on while sending the path + query untouched. Needed
  // for endpoints whose Long query params are plain on the backend side
  // (e.g. `PATCH /bse-attendance-manual-request/{id}/approve?approvedBy=16`).
  const skipPath = skipCrypto || isFiles || skipPathCrypto
  const skipRequestBody = skipCrypto || isFiles
  const skipResponseDecrypt = skipCrypto // /files responses still decrypt
  const finalPath = skipPath ? path : await encryptPath(path)
  const finalBody = skipRequestBody ? body : await encryptRequestBody(body, bodyFieldsForPath(path, method))

  const res = await fetch(`${API_BASE}${finalPath}`, {
    method,
    signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...headers,
    },
    body: finalBody != null ? JSON.stringify(finalBody) : undefined,
  })

  const text = await res.text()
  const parsed = text ? safeJson(text) : null

  if (!res.ok) {
    // Envelope errors: { status, message, data }. Legacy: { message } or
    // Spring problem+json: { detail, title, message }.
    const msg = messageFrom(parsed) || `Request failed (${res.status})`
    const err = new Error(msg)
    err.status = res.status
    err.data = isEnvelope(parsed) ? parsed.data : parsed
    throw err
  }
  const payload = isEnvelope(parsed) ? parsed.data : parsed
  // Response decryption — walks the payload and decrypts every
  // `ENC:...` string it finds, regardless of key name (safe because
  // plaintext never starts with that prefix). Idempotent for non-ENC
  // strings so keys that weren't in the encrypted set on the DTO get
  // passed through untouched.
  return skipResponseDecrypt ? payload : await decryptResponseBody(payload)
}

// ── PII middleware helpers ─────────────────────────────────────────

// Endpoints that must NOT go through the AES middleware.
//   • `/users/login` — password uses RSA-OAEP (see auth.jsx). Response
//     includes the AES key we'd need to *do* the decrypt, so we hand
//     it back raw and let auth.jsx run `setKeyFromBase64` + explicit
//     decrypt calls on `userId` / `email`.
//   • `/auth/public-key`, `/pii-encryption-key`, `/captcha` — carry no
//     PII and either return the keys we need or run pre-auth.
const CRYPTO_SKIP_PATHS = new Set([
  '/users/login',
  '/auth/public-key',
  '/pii-encryption-key',
  '/captcha',
  // Password-reset trio (2026-11-30). User is not logged in yet, so the
  // AES PII key isn't cached — nothing to encrypt body fields with.
  // Values ride plaintext over HTTPS, same model as /users/login.
  '/auth/forgot-password',
  '/auth/verify-otp',
  '/auth/reset-password',
])

function shouldSkipCrypto(path) {
  const base = String(path).split('?')[0]
  return CRYPTO_SKIP_PATHS.has(base)
}

// `/files/*` is a partial-skip family — path encryption + body encryption
// are skipped (backend file-controller has no EncryptedIdConverter and
// uploads use multipart via bare fetch), but response decryption is NOT
// skipped, because commit 20c952b started encrypting
// `UploadedFileResponse.id`. See the branching in `apiFetch` for the
// exact flag combination this triggers.
function isFilesPath(path) {
  const base = String(path).split('?')[0]
  return base === '/files' || base.startsWith('/files/')
}

// Per-endpoint request-body PII field lists. Matches
// `documentation/ENCRYPT_DECRYPT_FIELDS_FOR_FRONTEND.md` DTO-by-DTO —
// i.e. Create vs Update entries for the same resource use slightly
// different sets and are matched by HTTP method. This precision matters
// because a global "encrypt every field named `stageId`" rule breaks
// endpoints whose backend Jackson has no PII deserializer on that
// column (see eligibility-matrix, sustainability-matrix, where stageId
// is a plain Long).
//
// Each entry declares:
//   • `method`     — HTTP verb (uppercase). Null / undefined = any method.
//   • `matchPath`  — (path: string) => boolean. Match on the base path
//                    (no query string, ID segments still numeric).
//   • `fields`     — array of body field names that must be encrypted.
//
// First entry whose method + matchPath both return true wins.
const ENDPOINT_PII_MAP = [
  // 0. StageUpdateRequest — backend 2026-12-21 added PATCH
  //      /{endpoint}/{id}/stage on five modules. Body `{ stageId, stageRemark }`
  //      where `stageId` is the usual PII-encrypted Long (swagger lies and
  //      types it `int64`, same pattern as every other FK on these modules).
  //    Must stay first: the prefix entries below also match these paths
  //    and would leave `stageId` in plain text.
  { method: 'PATCH',
    matchPath: (p) => /\/(bse-salary|disbursement-capex|disbursement-note-capacity-building-ia(?:-officials)?|dia-enhancement|dia-exposure-visit)\/[^/]+\/stage$/.test(p),
    fields: ['stageId'] },

  // 1. CreateUserRequest
  { method: 'POST', matchPath: (p) => p === '/users',
    fields: ['password', 'email', 'contactNo'] },

  // 1a. ChangePasswordRequest — authenticated. `email` is AES-encrypted
  //     the usual way; the three password fields are RSA-encrypted by
  //     `apis/auth.js` before apiFetch runs, so they're intentionally
  //     NOT in this list (double-encrypt would break the backend decode).
  //     Live-probed 2026-11-30: the reset-password endpoint rejected plain
  //     passwords with "value must be RSA-OAEP/SHA-256 encrypted" — the
  //     change-password endpoint shares the contract.
  { method: 'POST', matchPath: (p) => p === '/users/change-password',
    fields: ['email'] },

  // 3. CreateBseRecommendationRequest
  //    Backend swap 2026-12-06: `vendorId` joins the existing PII fields —
  //    live-probed, plain int gives BufferUnderflowException, encrypted
  //    accepted. Swagger still types it as Long but the controller runs
  //    PII decrypt on it, same pattern as `registrationId`/`userId`.
  { method: 'POST', matchPath: (p) => p === '/bse-recommendations',
    fields: ['registrationId', 'vendorId', 'userId', 'mobileNumber', 'emailId'] },
  // 4. UpdateBseRecommendationRequest (no registrationId)
  { method: 'PUT', matchPath: (p) => /^\/bse-recommendations\/.+$/.test(p),
    fields: ['vendorId', 'userId', 'mobileNumber', 'emailId'] },
  // 4a. ReassignBseIaRequest — PATCH /bse-recommendations/{id}/ia.
  //     `registrationId` is the same PII-encrypted FK as on create (swagger
  //     types it int64 for both). Live-tested 2026-12-26: encrypted → 200.
  { method: 'PATCH', matchPath: (p) => /^\/bse-recommendations\/[^/]+\/ia$/.test(p),
    fields: ['registrationId'] },

  // 5. CreateIndustryAssociationRegistrationRequest
  //    Doc lists top-level fields. Backend also enforces PII on the
  //    nested SecretariatStaffDto (`contact` + `email`) inside the
  //    `secretariatStaff` array — hence `contact` is included so the
  //    recursive walker encrypts it when it enters that array.
  //    2026-09-26: `stageId` encryption re-confirmed against latest
  //    handoff doc — walker converts a plain int → ENC:... before send.
  //    2026-09-25: `secretariatStaff` is now a plain string, not an
  //    object array. `contact` in this entry is a no-op for that field
  //    but stays here as belt-and-braces for legacy records.
  { method: 'POST', matchPath: (p) => p === '/industry-association-registrations',
    fields: ['apexHolderMobile', 'apexHolderEmail', 'nodalMobile', 'nodalEmail',
             'email', 'sidbeApprovedByUserId', 'stageId',
             'contact'] },
  // 6. UpdateIndustryAssociationRegistrationRequest (no sidbeApprovedByUserId)
  { method: 'PUT', matchPath: (p) => /^\/industry-association-registrations\/.+$/.test(p),
    fields: ['apexHolderMobile', 'apexHolderEmail', 'nodalMobile', 'nodalEmail',
             'email', 'stageId',
             'contact'] },

  // 7. CreateIndustryAssociationAppraisalRequest
  //    Same nested SecretariatStaffDto rule applies if the appraisal
  //    ever carries a staff array — cheap to include, no false positive
  //    (no other appraisal field is named `contact`).
  { method: 'POST', matchPath: (p) => p === '/industry-association-appraisals',
    fields: ['registrationId', 'stageId',
             'apexHolderMobile', 'apexHolderEmail', 'nodalMobile', 'nodalEmail',
             'contact'] },
  // 8. UpdateIndustryAssociationAppraisalRequest (no registrationId)
  { method: 'PUT', matchPath: (p) => /^\/industry-association-appraisals\/.+$/.test(p),
    fields: ['stageId',
             'apexHolderMobile', 'apexHolderEmail', 'nodalMobile', 'nodalEmail',
             'contact'] },

  // 9. VendorRequestDTO — doc doesn't split Create/Update, one DTO for both
  { matchPath: (p) => p.startsWith('/vendor'),
    fields: ['spocMobileNo', 'email', 'mobileNo'] },

  // 9a. BDSP onboarding (DIA content) — verified via curl 2026-09-19:
  //     backend enforces PII only on `email` ("expected an encrypted
  //     ENC:... value"). `contact` accepted as plaintext, so we do NOT
  //     encrypt it — otherwise the DB stores an opaque ENC:... string
  //     that server-side lookups can never match on.
  { matchPath: (p) => p === '/bdsp' || /^\/bdsp\/.+$/.test(p),
    fields: ['email'] },

  // 10. ActivityRequest — POST (submit). Commit 20c952b added
  //     `followUpId` + `createdUserId` alongside `bseId`, `gtId`.
  { method: 'POST', matchPath: (p) => p === '/activity' || p === '/activities',
    fields: ['bseId', 'gtId', 'followUpId', 'createdUserId'] },
  // 11. ActivityStatusUpdateRequest — PATCH (status change)
  { method: 'PATCH', matchPath: (p) => p.startsWith('/activity'),
    fields: ['followupActivityId'] },

  // 12. BseAttendanceManualRequestDTO. Commit 20c952b added `approvedBy`.
  { matchPath: (p) => p.startsWith('/bse-attendance-manual-request'),
    fields: ['id', 'bseRecommendationId', 'approvedBy'] },

  // 12a. BseAttendanceDTO — commit 20c952b enabled decrypt-on-input so
  //      `id` and `bseRecommendationId` must be encrypted going up too
  //      (was encrypted on output only). Sits AFTER the manual-request
  //      entry so the more specific `/bse-attendance-manual-request`
  //      prefix wins the first-match rule.
  { matchPath: (p) => p.startsWith('/bse-attendance'),
    fields: ['id', 'bseRecommendationId'] },

  // 13. BseSalary{,Update}Request — covers POST + PUT.
  //      Backend swap 2026-12-06:
  //        • POST (BseSalaryRequest) — `vendorId` (top-level) and each
  //          `details[].bseId` are PII-encrypted. Live-probed: plain fails
  //          with BufferUnderflow / "vendor not found", encrypted accepted.
  //        • PUT (BseSalaryUpdateRequest) — adds top-level `bseId` plus
  //          `details[].iaId` and `details[].bseId`. Walker recurses into
  //          the `details` array, so listing the field names once catches
  //          both locations.
  //        • `selectedBseIds` is a list of the same encrypted ids.
  //        • 2026-12-24: `details[].id` added on PUT to match existing rows.
  { matchPath: (p) => p.startsWith('/bse-salary'),
    fields: ['id', 'vendorId', 'bseId', 'iaId', 'selectedBseIds'] },

  // 14. DisbursementCapexRequest — Create + Update use same DTO
  { matchPath: (p) => p.startsWith('/disbursement-capex'),
    fields: ['id', 'registrationId'] },

  // 14b. DisbursementNoteCapacityBuildingIa{,Officials}Request — Create +
  //      Update share one DTO each. The prefix deliberately covers both the
  //      `-ia` and `-ia-officials` collections; they take the same PII fields.
  //      Backend swap 2026-12-06: the single `capacityBuildingId` was split
  //      into three nullable event-type FKs (`eventId`/`webinarId`/
  //      `exposureVisitId`). All three are PII-encrypted by convention —
  //      every Long FK on these controllers runs the PII decrypt (see
  //      registrationId behaviour).
  { matchPath: (p) => p.startsWith('/disbursement-note-capacity-building-ia'),
    fields: ['id', 'registrationId', 'eventId', 'webinarId', 'exposureVisitId'] },

  // 14c. Create/UpdateActionPlanRequest — registrationId is PII-protected,
  //      same as every other registration-keyed collection.
  { matchPath: (p) => p.startsWith('/action-plans'),
    fields: ['id', 'registrationId'] },

  // 15. EligibilityMatrixDto — doc lists only `registrationId`, but per
  //     the "stageId encrypted everywhere" rule we also encrypt `stageId`.
  { matchPath: (p) => p.startsWith('/eligibility-matrix'),
    fields: ['registrationId', 'stageId'] },

  // 16. MonthlySalaryDetailsRequest — POST
  { method: 'POST', matchPath: (p) => p.startsWith('/monthly-salary-details'),
    fields: ['bseId'] },
  // 17. MonthlySalaryDetailsUpdateRequest — PUT
  { method: 'PUT', matchPath: (p) => p.startsWith('/monthly-salary-details'),
    fields: ['iaId', 'bseId'] },

  // 18. RegionalOfficeRequest — POST
  { method: 'POST', matchPath: (p) => p.startsWith('/regional-office'),
    fields: ['roId', 'contactNo'] },
  // 19. UpdateRegionalOfficeRequest — PUT
  { method: 'PUT', matchPath: (p) => p.startsWith('/regional-office'),
    fields: ['contactNo'] },

  // 20. UpdateBranchRequest — PUT only (Create not listed in doc)
  { method: 'PUT', matchPath: (p) => p.startsWith('/branch'),
    fields: ['contactNo', 'regionalOfficeId'] },

  // 21. UpdateSidbiSdeRequest — PUT only (Create not listed in doc)
  { method: 'PUT', matchPath: (p) => p.startsWith('/sidbi-sde'),
    fields: ['email', 'mobileNo', 'regionalOfficeId'] },

  // 22. SustainabilityMatrixRequest — doc lists only `appraisalId`, but per
  //     the "stageId encrypted everywhere" rule we also encrypt `stageId`.
  { matchPath: (p) => p.startsWith('/sustainability-matrix'),
    fields: ['appraisalId', 'stageId'] },

  // 23. DIA Monitoring — Credit Application (2026-11-05 backend)
  //     `mobileNo` is confirmed PII (raw plaintext POST surfaced a
  //     BufferUnderflowException on the decrypt step). `email` + `applicantPan`
  //     are inferred PII by convention with vendor / BSE endpoints that treat
  //     the same column names as encrypted.
  { matchPath: (p) => p === '/dia-credit-application' || /^\/dia-credit-application\/.+$/.test(p),
    fields: ['mobileNo', 'email', 'applicantPan'] },

  // 24. DIA Monitoring — Exposure Visit Participant
  //     Participant-profile PII + the FK (`exposureVisitId`) back to the
  //     parent visit. Backend treats the FK as a PII-encrypted Long (same
  //     pattern as `registrationId` / `appraisalId` elsewhere) — confirmed
  //     by a `BufferUnderflowException` on the raw-int path.
  { matchPath: (p) => p === '/dia-exposure-visit-participant'
                      || /^\/dia-exposure-visit-participant\/.+$/.test(p),
    fields: ['exposureVisitId', 'email', 'contactNo', 'panNo', 'udyamAadharNo'] },

  // 25. DIA Monitoring — MSME Participant (CB participants)
  //     Backend swap 2026-11-30 — Create/Update DTOs now take an
  //     `eventName: string` instead of an `eventId: int` FK. The name
  //     column isn't PII, so only participant-profile PII stays here.
  { matchPath: (p) => p === '/dia-msme-participant'
                      || /^\/dia-msme-participant\/.+$/.test(p),
    fields: ['email', 'contactNo', 'panNo', 'udyamAadharNo'] },

  // 26. DIA Monitoring — Capacity Building Program + Exposure Visit
  //     Backend update 2026-11-09 added FK ids (`roId`, `industryAssociationId`)
  //     alongside the display-name string columns. By convention every Long
  //     FK on these controllers is PII-encrypted — matches eventId /
  //     exposureVisitId behaviour. The display-name columns stay plaintext.
  { matchPath: (p) => p === '/dia-capacity-building-program'
                      || /^\/dia-capacity-building-program\/.+$/.test(p)
                      || p === '/dia-exposure-visit'
                      || /^\/dia-exposure-visit\/.+$/.test(p),
    fields: ['roId', 'industryAssociationId'] },

  // 27. DIA Monitoring — Enhancement (2026-11-09)
  //     New POC FK columns `sidbiPocId` / `gtPocId` reference the users
  //     master, same encrypt treatment as the FK fields above.
  { matchPath: (p) => p === '/dia-enhancement' || /^\/dia-enhancement\/.+$/.test(p),
    fields: ['sidbiPocId', 'gtPocId'] },
]

function bodyFieldsForPath(rawPath, method) {
  const base = String(rawPath).split('?')[0]
  const m = String(method || 'GET').toUpperCase()
  const entry = ENDPOINT_PII_MAP.find((e) => {
    if (e.method && e.method !== m) return false
    return e.matchPath(base)
  })
  return entry ? new Set(entry.fields) : null
}

// Path segments that are entirely digits are assumed to be Long ids
// (per doc: "All @PathVariable Long values in API URLs must be
// encrypted") and get encrypted. Non-digit segments (words, UUIDs)
// pass through. Query values are encrypted only when they're purely
// numeric — matches the "@RequestParam Long" rule; strings stay plain.
async function encryptPath(rawPath) {
  const [base, query] = String(rawPath).split('?')
  const segments = base.split('/')
  const encSegments = await Promise.all(segments.map(async (seg) => {
    if (seg && /^\d+$/.test(seg)) {
      const enc = await encryptString(seg)
      return encodeURIComponent(enc)
    }
    return seg
  }))
  const encBase = encSegments.join('/')
  if (!query) return encBase
  const params = new URLSearchParams(query)
  const encParams = new URLSearchParams()
  for (const [k, v] of params) {
    if (v && /^\d+$/.test(v)) {
      encParams.set(k, await encryptString(v))
    } else {
      encParams.set(k, v)
    }
  }
  return encBase + '?' + encParams.toString()
}

async function encryptRequestBody(body, fields) {
  if (!fields || fields.size === 0) return body
  if (body == null) return body
  if (typeof body !== 'object') return body
  return encryptWalk(body, fields)
}

async function encryptWalk(node, fields) {
  if (node == null) return node
  if (Array.isArray(node)) {
    return Promise.all(node.map((item) => encryptWalk(item, fields)))
  }
  if (typeof node === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(node)) {
      if (v == null) { out[k] = v; continue }
      if (fields.has(k) && (typeof v === 'string' || typeof v === 'number')) {
        out[k] = await encryptString(String(v))
      } else if (fields.has(k) && Array.isArray(v)) {
        // A list of ids, e.g. `selectedBseIds: [12, 15]`.
        out[k] = await Promise.all(v.map((item) => (
          typeof item === 'string' || typeof item === 'number'
            ? encryptString(String(item))
            : encryptWalk(item, fields)
        )))
      } else if (typeof v === 'object') {
        out[k] = await encryptWalk(v, fields)
      } else {
        out[k] = v
      }
    }
    return out
  }
  return node
}

async function decryptResponseBody(payload) {
  if (payload == null || typeof payload !== 'object') return payload
  return decryptWalk(payload)
}

async function decryptWalk(node) {
  if (node == null) return node
  if (typeof node === 'string') {
    // 2026-10-29: backend dropped the `ENC:` prefix. Detection is now
    // shape-based via `looksLikeCiphertext` (url-safe-b64 charset, ≥39
    // chars); `decryptString` then confirms via AES-GCM auth tag and
    // falls back to the original string on mismatch. The legacy prefix
    // is still tolerated upstream for any endpoint not yet migrated.
    return looksLikeCiphertext(node) ? decryptString(node) : node
  }
  if (Array.isArray(node)) {
    return Promise.all(node.map(decryptWalk))
  }
  if (typeof node === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(node)) {
      out[k] = await decryptWalk(v)
    }
    return out
  }
  return node
}

// Envelope shape check — needs `status`+`data` at minimum (message alone
// isn't enough; a legacy DTO could happen to have a `message` field).
function isEnvelope(v) {
  return v != null && typeof v === 'object' && !Array.isArray(v)
    && 'status' in v && 'data' in v
}

// Best-effort human-readable error message across shapes: envelope,
// Spring problem+json, legacy `{message}`, and plain strings.
function messageFrom(v) {
  if (!v) return null
  const raw = typeof v === 'string' ? v : (v.message || v.detail || v.error || null)
  if (!raw) return null
  return sanitizeErrorMessage(raw)
}

// Backend occasionally leaks internals into error responses — raw JDBC
// prepared-statement text, Jackson deserialisation stack chatter,
// Oracle ORA-* codes, Java class-qualified exception names, etc. None
// of those should ever hit the UI. Detect each shape here and swap in
// a friendly generic message; the raw text is still available on
// `err.data` for developer log inspection.
//
// Each family gets its own tailored friendly message where useful (e.g.
// invalid-character rejections tell the user which character is not
// allowed instead of a bland "something went wrong"), so the UI stays
// actionable when we CAN infer intent from the noise.
function sanitizeErrorMessage(raw) {
  const s = String(raw)

  // ── SQL prepared-statement noise ─────────────────────────────────────
  // Hibernate / JDBC exceptions leak "column=?, column=?" fragments and
  // full DML text. 2+ `=?` hits or an INSERT/UPDATE/SELECT keyword is a
  // strong signal we're looking at raw SQL, not prose.
  const paramHits = (s.match(/=\?/g) || []).length
  const hasSqlKeywords = /\b(insert into|update\s+\w+\s+set|select\s+.*\s+from|values\s*\()/i.test(s)
  if (paramHits >= 2 || hasSqlKeywords) {
    // eslint-disable-next-line no-console
    console.warn('[api] suppressed SQL-shaped error from backend:', s)
    return 'Something went wrong on the server. Please try again — if it keeps happening, share this timestamp with support.'
  }

  // ── Oracle ORA-* errors ─────────────────────────────────────────────
  // Convert the well-known ones to actionable messages, everything else
  // to the generic fallback.
  const ora = s.match(/ORA-(\d{5})/i)
  if (ora) {
    // eslint-disable-next-line no-console
    console.warn('[api] suppressed Oracle error from backend:', s)
    if (ora[1] === '12899') {
      // UAT 2026-10-02 items 49 / 51 — extract the offending column
      // name + its actual-vs-max byte counts from the full Oracle text
      // so the user knows which field to shorten. Format of the raw
      // error (verified live):
      //   ORA-12899: value too large for column
      //     "EMAT"."TABLE_NAME"."COLUMN_NAME" (actual: 530, maximum: 500)
      const detail = s.match(/\"[^\"]+\"\.\"[^\"]+\"\.\"([A-Z0-9_]+)\"[^(]*\(actual:\s*(\d+)[^)]*maximum:\s*(\d+)/i)
      if (detail) {
        const field = humaniseColumnName(detail[1])
        return `${field} is longer than the server allows (${detail[2]} chars entered, maximum ${detail[3]}). Please shorten it and try again.`
      }
      return 'One of the fields is longer than the server allows. Please shorten it and try again.'
    }
    if (ora[1] === '00001') return 'A record with the same identifier already exists.'
    if (ora[1] === '02291') return 'A required linked record is missing. Please refresh and try again.'
    if (ora[1] === '01400') {
      // Same treatment for "cannot insert NULL" — surface the column.
      const col = s.match(/\"[^\"]+\"\.\"[^\"]+\"\.\"([A-Z0-9_]+)\"/)
      if (col) return `${humaniseColumnName(col[1])} is required. Please fill it in and try again.`
      return 'A required field is missing. Please fill it in and try again.'
    }
    return 'Something went wrong on the server. Please try again — if it keeps happening, share this timestamp with support.'
  }

  // ── Jackson / Spring "Malformed request body" ────────────────────────
  // Example: "Malformed request body: Field 'topic' contains invalid
  //   character '<'. Input must not contain the prohibited characters
  //   '<', '>', at [Source: REDACTED …] (through reference chain: …)"
  // Convert to the client-facing rule ("HTML tags are not allowed.")
  // where we can identify the specific violation, otherwise fall back.
  if (/malformed request body|jsonparseexception|jsonmappingexception|jsonprocessingexception|streamreadfeature|reference chain:/i.test(s)) {
    // eslint-disable-next-line no-console
    console.warn('[api] suppressed Jackson-shaped error from backend:', s)
    if (/prohibited characters?\s*['"]?<|invalid character\s*['"]?<|invalid character\s*['"]?>/i.test(s)) {
      return 'HTML tags are not allowed.'
    }
    return 'The form has an invalid value. Please review your entries and try again.'
  }

  // ── Java stack-trace or FQCN leakage ─────────────────────────────────
  // Package-qualified class names (org.…, com.…, java.…, jakarta.…) or
  // classic "…Exception:" prefixes with a stack marker (`at …(:LN)`).
  if (/(^|\s)(org|com|java|jakarta|io|net)\.[a-z]+(\.[A-Za-z][A-Za-z0-9_]+){1,}[:.]/.test(s)
      || /\b[A-Z][A-Za-z0-9_]*Exception\b/.test(s)
      || /\n\s*at\s+[\w$.]+\(/.test(s)) {
    // eslint-disable-next-line no-console
    console.warn('[api] suppressed stack-trace-shaped error from backend:', s)
    return 'Something went wrong on the server. Please try again — if it keeps happening, share this timestamp with support.'
  }

  // ── Trim obvious noise on otherwise-prose messages ──────────────────
  // If the message is a single readable sentence but ends with a
  // package-qualified suffix like "… (org.emat.dto.CreatePopUpsRequest["topic"])",
  // strip the trailing tail so the user sees only the sentence.
  return s.replace(/\s*\((?:org|com|java|jakarta|io|net)\.[^)]*\)\s*$/, '').trim()
}

function safeJson(t) {
  try { return JSON.parse(t) } catch { return null }
}

// Human-readable name for an Oracle column so an ORA-12899 / ORA-01400
// error can tell the user which field to fix.
//
// Explicit mappings cover the frequently-reported ones (UAT 2026-10-02
// items 49 / 51 flagged `CONSTITUTION_OTHER` and the three
// `SECTOR_N_PROBLEMS` columns). Anything not listed falls back to
// snake-case → "Title Case" conversion so even an unmapped column
// still reads as prose instead of a shouting backend identifier.
const COLUMN_LABELS = {
  CONSTITUTION_OTHER:       'Constitution — If Other, specify',
  SECTOR_1:                 'Sector #1',
  SECTOR_1_PROBLEMS:        'Sector #1 — Key problems',
  SECTOR_2:                 'Sector #2',
  SECTOR_2_PROBLEMS:        'Sector #2 — Key problems',
  SECTOR_3:                 'Sector #3',
  SECTOR_3_PROBLEMS:        'Sector #3 — Key problems',
  GRANT_DETAILS:            'Grant Details proposed',
  JUSTIFICATION:            'Justification for choosing this IA',
  SELECTION_CRITERIA:       'Basis of selection',
  WILLINGNESS_COMMENTS:     'Willingness comments',
  ENVISAGED_OUTPUT:         'Envisaged Output',
  ENVISAGED_OUTCOME:        'Envisaged Outcome',
  ENVISAGED_IMPACT:         'Envisaged Impact',
  ADVERSE_REMARKS:          'Adverse remarks details',
  PAID_SERVICES_DETAILS:    'Details of paid services',
  INFRASTRUCTURE_TYPE:      'IT infrastructure available',
  SECRETARIAT_STAFF:        'Secretariat staff',
  ADDRESS:                  'Full postal address',
  APPROVAL_LETTER:          'Approval letter filename',
  WEB_REPORT:               'Web search report filename',
  PAN_NO:                   'IA PAN',
  EMAIL:                    'IA Email',
  INDUSTRY_ASSOCIATION_NAME: 'Industry Association name',
  COMMITTEE_COMMENTS:       'Committee comments',
  CLUSTER_EXPERT_COMMENTS:  "Cluster Expert's remarks",
  DOP_REFERENCE:            'DoP Reference',
  RECOMMENDATION_REMARKS:   'Recommendation remarks',
  STAGE_COMMENTS:           'Reviewer remarks',
  REMARK:                   'Reviewer remark',
  HO_REMARKS:               'HO Maker remarks',
  PMU_REMARKS:              'PMU remarks',
  GT_REMARKS:               'Field Manager remarks',
  COMMITTEE_REMARKS:        'Committee remarks',
}

function humaniseColumnName(raw) {
  const key = String(raw || '').toUpperCase()
  if (COLUMN_LABELS[key]) return `"${COLUMN_LABELS[key]}"`
  // Snake-case fallback: GRANT_PROPOSED → "Grant Proposed"
  return `"${key
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')}"`
}
