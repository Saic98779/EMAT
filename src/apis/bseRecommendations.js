  import { apiFetch } from '../api'

// Backend collection covering BSE candidate recommendations proposed by GT.
const PATH = '/bse-recommendations'

export function listBseRecommendations({ signal } = {}) {
  return apiFetch(PATH, { signal })
}

// GET /bse-recommendations/my-industry-associations — 2026-12-02 backend
// addition. Returns every IA mapped to the authenticated BSE through an
// active recommendation, bundled with its appraisal. Replaces the
// awkward two-step (useMyBseRecommendation → extract registrationId →
// useIAs fallback) the BSE workspace used to do.
//
// Row shape:
//   [
//     { registration: IndustryAssociationRegistrationResponse,
//       appraisal:    IndustryAssociationAppraisalResponse }
//   ]
export function listMyIndustryAssociations({ signal } = {}) {
  return apiFetch(`${PATH}/my-industry-associations`, { signal })
}

export function getBseRecommendation(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, { signal })
}

// POST create — feeds `BseCandidate.jsx`. Caller passes the raw form values
// plus the `registrationId` of the target Industry Association (looked up
// from the selected `ia_name` on the page) and the picked vendor's id
// (resolved from the selected MPA user row on the page).
//
// 2026-12-06 — backend split "who delivers the offer letter" into two FKs:
//   • `userId`   — the Manpower Agency user who signs in, stays the same.
//   • `vendorId` — the vendor company record. Required on create now.
// `iaSelected` + `momFile` are also new but only populated post-committee,
// so they ride the UPDATE payload rather than CREATE.
export function createBseRecommendation(values, registrationId, vendorId, { signal } = {}) {
  return apiFetch(PATH, {
    method: 'POST',
    body: toPayload(values, registrationId, vendorId),
    signal,
  })
}

// PUT update — used by the BSE candidate detail page for review actions
// (GT / HO / PMU / Committee recommendations, onboarding, etc.). Caller
// passes a partial patch shaped by `toUpdatePayload`.
//
// Guard: reject a missing / falsy id BEFORE the fetch fires. Prior to
// this, a caller passing `undefined` produced PUT `/bse-recommendations/undefined`
// which the backend returned as a 400 with no useful message. Fail fast
// so the bug surfaces here instead of confusing the reviewer.
export function updateBseRecommendation(id, patch, { signal } = {}) {
  if (id == null || id === '' || id === 'undefined' || id === 'null') {
    return Promise.reject(new Error(
      'BSE recommendation id is missing — refresh the page and open this candidate from the queue again.',
    ))
  }
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: patch,
    signal,
  })
}

// PATCH /bse-recommendations/{id}/ia — move the BSE to a different IA.
// Backend resets `iaMapped` and `iaSelected` to false, so HO Maker has to map
// the BSE again for the new IA. One IA per BSE for now (no multi-IA yet).
export function reassignBseIa(id, registrationId, { signal } = {}) {
  if (id == null || id === '' || id === 'undefined' || id === 'null') {
    return Promise.reject(new Error(
      'BSE recommendation id is missing — refresh the page and open this candidate from the queue again.',
    ))
  }
  return apiFetch(`${PATH}/${encodeURIComponent(id)}/ia`, {
    method: 'PATCH',
    body: { registrationId: Number(registrationId) },
    signal,
  })
}

// GET /bse-recommendations/search?bseName=…
// Backend enforces `bseName` (not `name` / `query`) — a 400 comes back if
// the param is missing or renamed. Case-insensitive contains-match on the
// candidate's `bseName` column.
export function searchBseRecommendations(bseName, { signal } = {}) {
  const q = new URLSearchParams({ bseName: bseName ?? '' }).toString()
  return apiFetch(`${PATH}/search?${q}`, { signal })
}

// GET /bse-recommendations/registration/{registrationId}
// All BSE candidates proposed against a single IA registration.
export function listBseRecommendationsByRegistration(registrationId, { signal } = {}) {
  return apiFetch(
    `${PATH}/registration/${encodeURIComponent(registrationId)}`,
    { signal },
  )
}

// GET /bse-recommendations/vendor/{vendorId}/selected
// Active BSE recommendations mapped to a vendor (`vendorId` FK) and marked
// `iaSelected = true`. Feeds every Manpower Agency screen: resources,
// attendance and the salary note's BSE picker.
export function listBseByVendorSelected(vendorId, { signal } = {}) {
  return apiFetch(
    `${PATH}/vendor/${encodeURIComponent(vendorId)}/selected`,
    { signal },
  )
}

// GET /bse-recommendations/gt-recommendation/{status}
export function listBseRecommendationsByGtStatus(status, { signal } = {}) {
  return apiFetch(
    `${PATH}/gt-recommendation/${encodeURIComponent(status)}`,
    { signal },
  )
}

// GET /bse-recommendations/ho-recommendation/{status}
export function listBseRecommendationsByHoStatus(status, { signal } = {}) {
  return apiFetch(
    `${PATH}/ho-recommendation/${encodeURIComponent(status)}`,
    { signal },
  )
}

// GET /bse-recommendations/pmu-recommendation/{status}
export function listBseRecommendationsByPmuStatus(status, { signal } = {}) {
  return apiFetch(
    `${PATH}/pmu-recommendation/${encodeURIComponent(status)}`,
    { signal },
  )
}

// GET /bse-recommendations/mapped/{status}
// `status` is the deployment-mapped state (boolean-like: true/false).
export function listBseRecommendationsByMappedStatus(status, { signal } = {}) {
  return apiFetch(
    `${PATH}/mapped/${encodeURIComponent(status)}`,
    { signal },
  )
}

// ── Payload adapter ─────────────────────────────────────────────────────────
// Frontend form values → backend `CreateBseRecommendationRequest`.
// - Coerces Yes/No strings to booleans for `experienced`
// - Emits ISO-8601 dates (accepts DD/MM/YYYY too)
// - File-typed fields are sent as `null` for now (no upload endpoint yet;
//   swap to filenames or URLs once uploads are wired)
// - Downstream stage fields (PMU / HO / Committee / approval / joining /
//   mapping / offer letter) are sent as `null` on create — they're populated
//   by the PUT flow after each stage's review.
//
// `industryRegistrationId` mirrors `registrationId` today: the frontend only
// carries the IA's id, and no separate short/human id is surfaced by the
// backend on the IA DTO. Pass the same id under both names until the
// backend clarifies whether the mirror is still needed.
export function toPayload(v = {}, registrationId = null, vendorId = null) {
  const experienced = bool(v.experience_status)
  const rid = int(registrationId)
  return {
    registrationId: rid,
    industryRegistrationId: rid,
    // Backend switched from the vendor table to the user table. Field name is
    // `userId` (integer), NOT `vendorUuid`. The form's `vendor_uuid` slot now
    // stores the linked MPA user's id (string), so we parse it back to int.
    userId: int(v.vendor_uuid),
    // 2026-12-06 — `vendorId` joined the DTO. Caller resolves it from the
    // picked MPA row (userId → vendor record lookup) and passes it in.
    vendorId: int(vendorId),
    // Default to null on create — the "selected for this IA" flag flips
    // true only once the committee approves and HR onboards.
    iaSelected: null,
    momFile: null,
    state: str(v.state),
    district: str(v.district),
    // Optional field-visit geotag captured on the BSE candidate form.
    latitude: num(v.latitude),
    longitude: num(v.longitude),
    bseName: str(v.bse_name),
    mobileNumber: str(v.mobile),
    emailId: str(v.email),
    highestQualification: str(v.qualification),
    experienced,
    experienceYears: experienced ? int(v.experience_years) : null,
    experienceMonths: experienced ? int(v.experience_months) : null,
    employmentStatus: str(v.employment_status),
    currentSalary: v.employment_status === 'Working' ? num(v.current_salary) : null,
    noticePeriodDays: v.employment_status === 'Working' ? int(v.notice_period) : null,
    lastDrawnSalary: v.employment_status === 'Resigned' ? num(v.last_drawn_salary) : null,
    relievingLetter: null,
    expectedSalary: num(v.expected_salary),
    resumeStatus: str(v.resume_status),
    resumeFile: null,
    salarySlip: null,
    candidateCv: null,
    gtRecommendation: str(v.recommendation),
    gtRecommendationDate: toIsoDate(v.recommendation_date),
    gtRemarks: str(v.gt_remarks),
    pmuRecommendation: null,
    pmuRecommendationDate: null,
    pmuRemarks: null,
    hoRecommendation: null,
    hoRecommendationDate: null,
    hoRemarks: null,
    committeeRecommendation: null,
    committeeDate: null,
    committeeMom: null,
    committeeRemarks: null,
    approvedSalary: null,
    approvedTravelAllowance: null,
    dateOfJoining: null,
    iaMapped: null,
    offerLetter: null,
    // Backend 2026-12-21 (STAGE_AND_ENTITY_CHANGES.md) added
    // `contractStartDate` / `contractEndDate` to Create + Update DTOs and
    // fixed the column typo on the backing table. Null on create — HR
    // / HO populates them once the candidate is onboarded.
    contractStartDate: toIsoDate(v.contract_start_date),
    contractEndDate:   toIsoDate(v.contract_end_date),
  }
}

// ── Update payload adapter ─────────────────────────────────────────────────
// Frontend patch → backend `UpdateBseRecommendationRequest`. Only the keys
// present in `patch` are forwarded — this keeps PUT idempotent for partial
// review edits (e.g., HO records their recommendation without touching the
// GT fields). Server-controlled `id` / `uuid` / timestamps are never sent.
//
// Recognised patch keys (all optional):
//   state, district,
//   pmuRecommendation, pmuRecommendationDate, pmuRemarks,
//   hoRecommendation,  hoRecommendationDate,  hoRemarks,
//   committeeRecommendation, committeeDate, committeeMom, committeeRemarks,
//   gtRecommendation, gtRecommendationDate, gtRemarks,
//   iaMapped,
//   dateOfJoining, approvedSalary, approvedTravelAllowance,
//   expectedSalary, resumeStatus,
//   resumeFile, salarySlip, candidateCv, relievingLetter, offerLetter,
export function toUpdatePayload(patch = {}) {
  const out = {}
  const passthrough = [
    'state', 'district',
    'pmuRecommendation', 'pmuRemarks',
    'hoRecommendation', 'hoRemarks',
    'committeeRecommendation', 'committeeMom', 'committeeRemarks',
    'gtRecommendation', 'gtRemarks',
    'resumeStatus',
    'resumeFile', 'salarySlip', 'candidateCv', 'relievingLetter', 'offerLetter',
    // Backend 2026-12-21 — momFile is round-trippable on the record now.
    'momFile',
  ]
  for (const k of passthrough) if (patch[k] !== undefined) out[k] = str(patch[k])

  const dateKeys = [
    'pmuRecommendationDate', 'hoRecommendationDate',
    'committeeDate', 'gtRecommendationDate',
    'dateOfJoining',
    // Backend 2026-12-21 — contract window captured once HR issues the
    // appointment letter; HO Maker can revise these later if needed.
    'contractStartDate', 'contractEndDate',
  ]
  for (const k of dateKeys) if (patch[k] !== undefined) out[k] = toIsoDate(patch[k])

  if (patch.iaMapped !== undefined) out.iaMapped = bool(patch.iaMapped)
  if (patch.iaSelected !== undefined) out.iaSelected = bool(patch.iaSelected)
  // Retro-link a BSE record to a MANPOWER_AGENCY user via PUT — used to fix
  // records created before the create payload was corrected.
  if (patch.userId !== undefined) out.userId = int(patch.userId)
  if (patch.expectedSalary !== undefined) out.expectedSalary = num(patch.expectedSalary)
  if (patch.currentSalary !== undefined) out.currentSalary = num(patch.currentSalary)
  if (patch.lastDrawnSalary !== undefined) out.lastDrawnSalary = num(patch.lastDrawnSalary)
  if (patch.noticePeriodDays !== undefined) out.noticePeriodDays = int(patch.noticePeriodDays)
  if (patch.approvedSalary !== undefined) out.approvedSalary = num(patch.approvedSalary)
  if (patch.approvedTravelAllowance !== undefined) out.approvedTravelAllowance = num(patch.approvedTravelAllowance)
  if (patch.latitude !== undefined) out.latitude = num(patch.latitude)
  if (patch.longitude !== undefined) out.longitude = num(patch.longitude)
  return out
}

// ── Decision dates ──────────────────────────────────────────────────────────

// Local date — toISOString() is UTC, i.e. yesterday before 05:30 IST.
export function todayIso() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// The date a reviewer's decision carries: the day it is made, never picked.
// Editing only the remarks keeps the recorded date, unless that date is
// earlier than the previous stage's (older records), which can't be right.
export function decisionDate({ savedDate, changed, previousStageDate }) {
  const saved = (savedDate || '').slice(0, 10)
  const earliest = (previousStageDate || '').slice(0, 10)
  return saved && !changed && saved >= earliest ? saved : todayIso()
}

// ── Coercion helpers ────────────────────────────────────────────────────────
const str = (v) => (v == null || v === '' ? null : String(v))
const int = (v) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : null
}
const num = (v) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const bool = (v) => {
  if (v === true) return true
  if (v === false) return false
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    if (s === 'yes' || s === 'true') return true
    if (s === 'no' || s === 'false') return false
  }
  return null
}
// Accepts ISO-8601, DD/MM/YYYY (form placeholder), or anything Date can parse.
function toIsoDate(v) {
  if (!v) return null
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const dmy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`
  const d = new Date(s)
  if (isNaN(d.getTime())) return null
  return d.toISOString().slice(0, 10)
}

// ── Adapter ─────────────────────────────────────────────────────────────────
// Maps a backend recommendation record to the internal shape used by the
// BSE candidates list / dashboards. The raw DTO is kept on `.raw` so we can
// round-trip edits later without re-fetching.
export function fromDto(dto = {}) {
  return {
    id: dto.id,
    name: dto.bseName || '—',
    ia: dto.industryAssociationName || dto.registrationId || '—',
    mobile: dto.mobileNumber || '—',
    email: dto.emailId || '—',
    latitude: dto.latitude ?? null,
    longitude: dto.longitude ?? null,
    qualification: dto.highestQualification || '—',
    experienceStatus: dto.experienced ? 'Yes' : 'No',
    experience: dto.experienced
      ? `${dto.experienceYears || 0}y ${dto.experienceMonths || 0}m`
      : '—',
    employmentStatus: dto.employmentStatus || '—',
    currentSalary: dto.currentSalary ?? null,
    noticePeriod: dto.noticePeriodDays ?? null,
    lastDrawnSalary: dto.lastDrawnSalary ?? null,
    currentOrLastSalary: salaryFrom(dto),
    expectedSalary: dto.expectedSalary ?? 0,
    resumeStatus: dto.resumeStatus || '—',
    recommendation: dto.gtRecommendation || '—',
    recommendationDate: formatDate(dto.gtRecommendationDate),
    status: statusFrom(dto),
    submitted: formatDate(dto.createdAt),
    raw: dto,
  }
}

// UAT 2026-12-17 — the committee's positive decision is now recorded as
// "Selected". Records saved before that carry "Recommended"; read both as
// the same decision so older candidates keep their onboarding details.
export function committeeDecisionOf(dto) {
  const v = dto?.committeeRecommendation || ''
  return v === 'Recommended' ? 'Selected' : v
}

export function isCommitteeSelected(dto) {
  return committeeDecisionOf(dto) === 'Selected'
}

// Current salary (Working) and last drawn salary (Resigned) are mutually
// exclusive, so review screens show them as one figure.
function salaryFrom(dto) {
  return dto.employmentStatus === 'Resigned'
    ? dto.lastDrawnSalary ?? dto.currentSalary ?? null
    : dto.currentSalary ?? dto.lastDrawnSalary ?? null
}

function statusFrom(dto) {
  if (dto.dateOfJoining) return 'Onboarded'
  if (dto.committeeRecommendation) return 'Committee reviewed'
  if (dto.hoRecommendation) return 'HO reviewed'
  if (dto.pmuRecommendation) return 'PMU reviewed'
  if (dto.gtRecommendation) return 'Proposed by Field Manager'
  return 'Draft'
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
