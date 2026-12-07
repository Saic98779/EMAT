import { apiFetch } from '../api'

// Backend `disbursement-note-capacity-building-ia-controller`. Owns per-IA
// "Capacity Building of IA members" disbursement notes: BSE raises the
// request → GT Field Manager records comments on the event and its impact
// (via PUT) → SIDBI SDE records amount recommended + recommendation (also
// via PUT).
//
// Sibling endpoint `/disbursement-note-capacity-building-ia-officials` carries
// the same format for agency-run events (keyed on an event management agency
// rather than the IA itself) and is NOT handled here.
//
// Field names below mirror the backend DTO exactly — no renaming — so the
// pages can read raw list rows and form values with one vocabulary.
const PATH = '/disbursement-note-capacity-building-ia'

// Frontend-enforced constants — fixed for every note, never user-entered.
// `SIDBI_GSTIN` is retained as a UI-only display constant; the backend no
// longer takes it as a request field.
export const SIDBI_GSTIN = '09AABCS3480N5ZS'
export const DEFAULT_ACCOUNT_CODE = 'EX1909010'

// 2026-12-06 — `recommendation` migrated from a free-text column to a
// boolean. These labels are kept for UI display + legacy data that still
// carries the old string values.
export const RECOMMENDED = 'Recommended'
export const NOT_RECOMMENDED = 'Not Recommended'

// GET /disbursement-note-capacity-building-ia → all notes.
export function listDisbursementCapacityBuilding({ signal } = {}) {
  return apiFetch(PATH, { signal })
}

// GET /disbursement-note-capacity-building-ia/{id}
export function getDisbursementCapacityBuilding(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, { signal })
}

// GET /disbursement-note-capacity-building-ia/registration/{registrationId}
// → all notes raised against a specific IA. Drives the BSE form's autofills.
export function listDisbursementCapacityBuildingByRegistration(registrationId, { signal } = {}) {
  return apiFetch(
    `${PATH}/registration/${encodeURIComponent(registrationId)}`,
    { signal },
  )
}

// POST /disbursement-note-capacity-building-ia — feeds `BseCapacityBuilding.jsx`.
export function createDisbursementCapacityBuilding(values, { signal } = {}) {
  return apiFetch(PATH, { method: 'POST', body: toPayload(values), signal })
}

// PUT /disbursement-note-capacity-building-ia/{id} — used by GT (event
// comments) and SDE (amendments + amount + recommendation). Full-record
// replacement, so callers spread the existing record before their own edits.
export function updateDisbursementCapacityBuilding(id, values, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: toPayload(values),
    signal,
  })
}

// DELETE /disbursement-note-capacity-building-ia/{id}
export function deleteDisbursementCapacityBuilding(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  })
}

// ── Payload adapter ────────────────────────────────────────────────────────
// Frontend values → `CreateDisbursementNoteCapacityBuildingIaRequest`
// (the update request carries the same fields).
//
// 2026-12-06 — backend slimmed the DTO. Removed fields (now rejected):
// industryAssociationName, gstinOfIa, gstinNotApplicableReason, gstinOfSidbi,
// sanctionedAmount, disbursedTillDate. Those still render on the printed
// note but come from the IA profile / `/disbursed-till-date` endpoint now.
// Added three nullable event-type FKs (`eventId`, `webinarId`, `exposureVisitId`)
// — exactly one is populated per note depending on what kind of program the
// BSE is claiming for. `recommendation` migrated from free-text (string) to
// boolean.
//
// Fields owned by each role, by row on the note format:
//   BSE  →  registrationId, one of eventId/webinarId/exposureVisitId,
//           disbursementSought, natureOfPayment, invoices[], TDS,
//           compliancePreDisbursementTerms
//   GT   →  gtCommentsOnEventOutcomeImpact
//   SDE  →  amountRecommendedForDisbursement, accountCodeForPayment,
//           recommendation (boolean)
//
// GT/SDE fields are sent as null on create and populated later via PUT.
// `toPayload` accepts a merged object (existing DTO + edits) so all three
// roles share the same adapter.
export function toPayload(v = {}) {
  const rawRows = Array.isArray(v.invoices) ? v.invoices : []
  const rows = rawRows
    .map((r) => shapeInvoice(r))
    .filter((r) => r !== null)
  // Prefer the computed total of all rows over any stale top-level value.
  const grandTotal = rows.reduce(
    (sum, r) => sum + (Number(r.totalAmount) || 0),
    0,
  )
  const disbursementSought = grandTotal > 0 ? +grandTotal.toFixed(2) : num(v.disbursementSought)

  return {
    registrationId: int(v.registrationId),

    // ── Program linkage (exactly one is set per note) ─────────────────────
    eventId: int(v.eventId),
    webinarId: int(v.webinarId),
    exposureVisitId: int(v.exposureVisitId),

    disbursementSought,

    // ── Nature of payment (narrative) ─────────────────────────────────────
    natureOfPayment: str(v.natureOfPayment),

    // ── Invoices (one per event / exposure visit) ────────────────────────
    invoices: rows,

    // ── TDS ───────────────────────────────────────────────────────────────
    tdsApplicable: bool(v.tdsApplicable),
    tdsNotApplicableReason:
      v.tdsApplicable === false ? str(v.tdsNotApplicableReason) : null,

    // ── BSE-owned compliance ──────────────────────────────────────────────
    compliancePreDisbursementTerms: str(v.compliancePreDisbursementTerms),

    // ── GT-owned (null on create) ─────────────────────────────────────────
    gtCommentsOnEventOutcomeImpact: str(v.gtCommentsOnEventOutcomeImpact),

    // ── SDE-owned (null on create) ────────────────────────────────────────
    amountRecommendedForDisbursement: num(v.amountRecommendedForDisbursement),
    accountCodeForPayment: str(v.accountCodeForPayment) || DEFAULT_ACCOUNT_CODE,
    // Boolean now. Accept the existing string form ("Recommended" /
    // "Not Recommended") from older form values so UI toggles don't have to
    // migrate the same day as the API contract.
    recommendation: recommendationBool(v.recommendation),
  }
}

// Normalise `recommendation` from either the new boolean form or the legacy
// "Recommended" / "Not Recommended" / "Yes" / "No" strings used by earlier
// screens. Unknown → null (the DTO treats that as "pending decision").
function recommendationBool(v) {
  if (v === true || v === false) return v
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    if (s === 'recommended' || s === 'yes' || s === 'true') return true
    if (s === 'not recommended' || s === 'no' || s === 'false') return false
  }
  return null
}

// Coerce one form-side invoice row into the `InvoiceDto` the backend
// wants. Returns null when the row is empty (no date, no number, no
// value, no event pick) so blank placeholder rows aren't sent.
function shapeInvoice(r = {}) {
  const value = num(r.valueOfServiceItemsSupplied)
  const date = toIsoDate(r.invoiceDate)
  const number = str(r.invoiceNumber)
  const event = str(r.eventOrExposureVisitName)
  if (date == null && number == null && value == null && event == null) return null
  const igst = value != null ? +(value * 0.18).toFixed(2) : num(r.igstAt18Percent)
  const total = value != null ? +(value * 1.18).toFixed(2) : num(r.totalAmount)
  return {
    invoiceDate: date,
    invoiceNumber: number,
    valueOfServiceItemsSupplied: value,
    igstAt18Percent: igst,
    totalAmount: total,
    eventOrExposureVisitName: event,
  }
}

// Backend DTO → form values. Used by the GT + SDE review screens to prefill
// their drafts with what BSE (and any prior reviewer) submitted.
export function toFormValues(dto = {}) {
  // Backend persists only the display name; the Event vs Exposure Visit
  // toggle is UI state. Infer it on hydrate by looking at the string shape
  // — exposure-visit labels we compose use em-dashes (`theme — IA — date`),
  // so a saved name with those marks reloads with the toggle on EV.
  const inferEventType = (name) =>
    typeof name === 'string' && name.includes(' — ') ? 'EXPOSURE_VISIT' : 'EVENT'
  const invoices = Array.isArray(dto.invoices) && dto.invoices.length
    ? dto.invoices.map((i) => ({
        eventType: inferEventType(i.eventOrExposureVisitName),
        invoiceDate: i.invoiceDate ?? '',
        invoiceNumber: i.invoiceNumber ?? '',
        valueOfServiceItemsSupplied: i.valueOfServiceItemsSupplied ?? '',
        igstAt18Percent: i.igstAt18Percent ?? '',
        totalAmount: i.totalAmount ?? '',
        eventOrExposureVisitName: i.eventOrExposureVisitName ?? '',
      }))
    // Back-compat — early records still carry the flat invoice at the top
    // level. Project them into a single-row array so form components stay
    // on one shape.
    : (dto.invoiceDate || dto.invoiceNumber || dto.valueOfServiceItemsSupplied
      ? [{
          eventType: 'EVENT',
          invoiceDate: dto.invoiceDate ?? '',
          invoiceNumber: dto.invoiceNumber ?? '',
          valueOfServiceItemsSupplied: dto.valueOfServiceItemsSupplied ?? '',
          igstAt18Percent: dto.igstAt18Percent ?? '',
          totalAmount: dto.totalAmount ?? '',
          eventOrExposureVisitName: '',
        }]
      : [])
  return {
    id: dto.id,
    registrationId: dto.registrationId ?? '',
    industryAssociationName: dto.industryAssociationName ?? dto.registrationName ?? '',
    eventId: dto.eventId ?? '',
    webinarId: dto.webinarId ?? '',
    exposureVisitId: dto.exposureVisitId ?? '',
    // Display-only mirrors — kept so the printed note format keeps rendering
    // the IA GSTIN + sanctioned block. Backend no longer round-trips these,
    // so they'll be blank on fresh records until the UI switches to reading
    // them from the IA profile + /disbursed-till-date endpoint.
    gstinOfIa: dto.gstinOfIa ?? '',
    gstinNotApplicableReason: dto.gstinNotApplicableReason ?? '',
    gstinOfSidbi: dto.gstinOfSidbi ?? SIDBI_GSTIN,
    sanctionedAmount: dto.sanctionedAmount ?? '',
    disbursedTillDate: dto.disbursedTillDate ?? '',
    disbursementSought: dto.disbursementSought ?? '',
    natureOfPayment: dto.natureOfPayment ?? '',
    invoices,
    tdsApplicable: dto.tdsApplicable,
    tdsNotApplicableReason: dto.tdsNotApplicableReason ?? '',
    compliancePreDisbursementTerms: dto.compliancePreDisbursementTerms ?? '',
    gtCommentsOnEventOutcomeImpact: dto.gtCommentsOnEventOutcomeImpact ?? '',
    amountRecommendedForDisbursement: dto.amountRecommendedForDisbursement ?? '',
    accountCodeForPayment: dto.accountCodeForPayment ?? DEFAULT_ACCOUNT_CODE,
    // Boolean on the new backend. Pass through as-is so review toggles can
    // bind directly; legacy string records still round-trip via the string
    // path in `stageOf`.
    recommendation: dto.recommendation,
  }
}

// Reviewer list rows historically read `invoiceDate` / `invoiceNumber` /
// `valueOfServiceItemsSupplied` / `igstAt18Percent` / `totalAmount` off the
// top level. Backend swap 2026-12-01 moved those inside `invoices[]`.
// Mirror the first row back up so the existing GT / SDE / HO list screens
// keep working without a parallel refactor. Also surfaces the invoice
// count so the row can show "+2 more" when a note has several events.
export function flattenInvoiceForList(dto = {}) {
  if (!dto || typeof dto !== 'object') return dto
  const first = Array.isArray(dto.invoices) && dto.invoices[0] || null
  const invoiceCount = Array.isArray(dto.invoices) ? dto.invoices.length : 0
  if (!first) return { ...dto, invoiceCount }
  return {
    ...dto,
    invoiceDate: dto.invoiceDate ?? first.invoiceDate ?? null,
    invoiceNumber: dto.invoiceNumber ?? first.invoiceNumber ?? null,
    valueOfServiceItemsSupplied:
      dto.valueOfServiceItemsSupplied ?? first.valueOfServiceItemsSupplied ?? null,
    igstAt18Percent: dto.igstAt18Percent ?? first.igstAt18Percent ?? null,
    totalAmount: dto.totalAmount ?? first.totalAmount ?? null,
    invoiceCount,
  }
}

// Lifecycle stage derived from the mutable review columns, since the backend
// doesn't expose a status enum for these notes.
//   • BSE Submitted    — no GT comments, no SDE recommendation
//   • GT Commented     — GT comments present, SDE recommendation missing
//   • Recommended / Not Recommended — SDE has decided
export function stageOf(dto = {}) {
  // Boolean on the new backend; string on legacy records.
  if (dto.recommendation === true) return RECOMMENDED
  if (dto.recommendation === false) return NOT_RECOMMENDED
  const rec = String(dto.recommendation || '').trim().toLowerCase()
  if (rec === RECOMMENDED.toLowerCase()) return RECOMMENDED
  if (rec) return NOT_RECOMMENDED
  if (dto.gtCommentsOnEventOutcomeImpact) return 'GT Commented'
  return 'BSE Submitted'
}

// ── Coercion helpers ──────────────────────────────────────────────────────
const str = (v) => (v == null || v === '' ? null : String(v).trim() || null)
const num = (v) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const int = (v) => {
  const n = num(v)
  return n == null ? null : Math.trunc(n)
}
const bool = (v) => {
  if (v === true || v === false) return v
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    if (s === 'yes' || s === 'true') return true
    if (s === 'no' || s === 'false') return false
  }
  return null
}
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
