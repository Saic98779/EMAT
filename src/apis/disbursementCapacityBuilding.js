import { apiFetch } from '../api'
import { withSortedInvoices } from '../utils/invoices'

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

// GET /disbursement-note-capacity-building-ia/registration/{registrationId}
//      /disbursed-till-date
//   → bare number (e.g. `0` or `48500`) wrapped in the standard
//     `{ status, message, data }` envelope. Backend 2026-12-06 moved the
//     running total out of the DTO; this endpoint is the authoritative
//     source going forward. BSE CB form calls it to autofill Row-5's
//     "Disbursed till Date" field.
export function getDisbursementCapacityBuildingDisbursedTillDate(registrationId, { signal } = {}) {
  return apiFetch(
    `${PATH}/registration/${encodeURIComponent(registrationId)}/disbursed-till-date`,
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
    // Flat mirrors of the first invoice — 2026-12-08 fix. Reviewer screens
    // (SDE amendment form, HO/PMU detail panels) still edit the legacy flat
    // fields: `invoiceDate`, `invoiceNumber`, `valueOfServiceItemsSupplied`,
    // `igstAt18Percent`, `totalAmount`, `eventOrExposureVisitName`. The
    // backend 2026-12-06 refactor moved these into `invoices[]` on write,
    // so every record now has the data only inside the array. Mirror the
    // first row's values up so those screens keep working without a
    // per-screen refactor. Caller's submit path still uses the `invoices`
    // array as the source of truth.
    invoiceDate: invoices[0]?.invoiceDate ?? '',
    invoiceNumber: invoices[0]?.invoiceNumber ?? '',
    valueOfServiceItemsSupplied: invoices[0]?.valueOfServiceItemsSupplied ?? '',
    igstAt18Percent: invoices[0]?.igstAt18Percent ?? '',
    totalAmount: invoices[0]?.totalAmount ?? '',
    eventOrExposureVisitName: invoices[0]?.eventOrExposureVisitName ?? '',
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
export function flattenInvoiceForList(raw = {}) {
  if (!raw || typeof raw !== 'object') return raw
  const dto = withSortedInvoices(raw)
  const first = Array.isArray(dto.invoices) && dto.invoices[0] || null
  const invoiceCount = Array.isArray(dto.invoices) ? dto.invoices.length : 0
  // Backend 2026-12-06 renamed the response's IA-name column from
  // `industryAssociationName` to `registrationName` on CB IA notes. Every
  // reviewer surface (GT / SDE / HO list + detail) was reading the old key
  // and showed "—" after the rename. Mirror the new name back onto the
  // legacy key here so the review screens keep working without touching
  // each of them individually.
  const industryAssociationName =
    dto.industryAssociationName ?? dto.registrationName ?? null
  const eventOrExposureVisitName = first?.eventOrExposureVisitName || null
  // Authoritative current "present disbursement" figure = sum of every
  // invoice's totalAmount on the record. Prefer the explicit top-level
  // `disbursementSought` when backend provides it; otherwise compute from
  // the invoice rows so the figure stays in sync even if the BSE edits
  // a row and the backend hasn't recomputed the header total yet.
  const liveTotal =
    Number.isFinite(dto.disbursementSought) ? dto.disbursementSought
    : Array.isArray(dto.invoices)
        ? dto.invoices.reduce((sum, r) => sum + (Number(r?.totalAmount) || 0), 0)
        : 0
  // 2026-12-07 — reviewer screens were showing "—" when `disbursedTillDate`
  // was absent, which read as "data missing". The correct interpretation
  // (per backend's post-refactor contract — the column was dropped from
  // the DTO) is "no prior disbursement". Default it to 0 on the way out so
  // every review surface (GT / SDE / HO / PMU) renders "₹ 0" instead of a
  // dash without each page having to opt in.
  const disbursedTillDate = (dto.disbursedTillDate != null && dto.disbursedTillDate !== '')
    ? dto.disbursedTillDate
    : 0
  const base = {
    ...dto,
    industryAssociationName,
    disbursedTillDate,
    // Rewrite the pre-fix literal "IA has been sanctioned …" / "organisation
    // of ____" / stale "present disbursement" figure stored on older records
    // so reviewers see live totals instead of placeholders / stale numbers.
    // New records already come through with the substituted template from
    // BseCapacityBuilding.jsx, so this mostly touches historical data.
    natureOfPayment: patchNatureOfPayment(
      dto.natureOfPayment,
      industryAssociationName,
      eventOrExposureVisitName,
      liveTotal,
      disbursedTillDate,
    ),
    invoiceCount,
  }
  if (!first) return base
  // Flat mirrors for legacy reviewer screens that still read the top level.
  // `invoiceDate` / `invoiceNumber` take the first row's value as a stable
  // identifier. The three money columns, however, sum across every invoice
  // so a note with 2+ events shows its full disbursement figure in the
  // review table — otherwise the row header lies ("14,160") compared with
  // the Nature-of-Payment paragraph grand total ("15,930").
  const sumAcross = (key) => dto.invoices.reduce(
    (s, r) => s + (Number(r?.[key]) || 0),
    0,
  )
  const summedValue = sumAcross('valueOfServiceItemsSupplied')
  const summedIgst  = sumAcross('igstAt18Percent')
  const summedTotal = liveTotal > 0 ? liveTotal : sumAcross('totalAmount')
  return {
    ...base,
    invoiceDate: dto.invoiceDate ?? first.invoiceDate ?? null,
    invoiceNumber: dto.invoiceNumber ?? first.invoiceNumber ?? null,
    valueOfServiceItemsSupplied:
      dto.valueOfServiceItemsSupplied ?? (summedValue > 0 ? summedValue : first.valueOfServiceItemsSupplied) ?? null,
    igstAt18Percent:
      dto.igstAt18Percent ?? (summedIgst > 0 ? summedIgst : first.igstAt18Percent) ?? null,
    totalAmount:
      dto.totalAmount ?? (summedTotal > 0 ? summedTotal : first.totalAmount) ?? null,
  }
}

// On display, rewrite the three slots that drift against the live record
// once a BSE edits something after the first save:
//   • leading "IA has been sanctioned …"           → "<ia> has been …"
//   • "organisation of ____________"               → "organisation of <event>"
//   • "The present disbursement is of Rs.<X>/-"    → "<X> = live invoice sum"
// Sanctioned + disbursed-till-date numbers in the text stay as the BSE
// stored them — those columns were dropped from the CB IA DTO on
// 2026-12-06 so the FE has no authoritative current value to substitute.
// Only the three exact literals above are rewritten — any custom paragraph
// the BSE / SDE has since typed by hand passes through untouched because
// the regex no longer matches.
function patchNatureOfPayment(text, iaName, eventName, liveTotal, disbursedTillDate) {
  if (typeof text !== 'string' || !text) return text
  let out = text
  const ia = typeof iaName === 'string' && iaName.trim() ? iaName.trim() : null
  const ev = typeof eventName === 'string' && eventName.trim() ? eventName.trim() : null
  if (ia && /^IA has been sanctioned/m.test(out)) {
    out = out.replace(/^IA has been sanctioned/m, `${ia} has been sanctioned`)
  }
  if (ev) {
    out = out.replace(/organisation of _{4,}/g, `organisation of ${ev}`)
  }
  // Historic records left "Rs.____/- has already been disbursed" blank when
  // disbursedTillDate wasn't known. The correct interpretation is "no prior
  // disbursement = 0" — rewrite the placeholder so reviewers don't read it
  // as "something was disbursed but the BSE forgot to fill in the amount".
  out = out.replace(
    /Rs\._{2,}\/- has already been disbursed/,
    'Rs.0/- has already been disbursed',
  )
  // When the disbursed figure resolves to 0, there's nothing meaningful for
  // the trailing "towards ____________" to describe — strip the dangling
  // phrase + its blank underscores so reviewers don't read it as a pending
  // fill. The sentence collapses to "…has already been disbursed."
  const disbursedN = Number(disbursedTillDate)
  if (Number.isFinite(disbursedN) && disbursedN === 0) {
    out = out.replace(
      /Rs\.0\/- has already been disbursed(?: towards _{2,})?\.*/g,
      'Rs.0/- has already been disbursed.',
    )
  }
  if (Number.isFinite(liveTotal) && liveTotal > 0) {
    // Rupee-amount token: "Rs.<digits/commas/.>/-" OR the placeholder
    // "Rs.____/-" that older templates leave for an unfilled total. Only
    // replace when the full "present disbursement" clause is present and
    // intact — guards against clobbering a BSE's custom wording.
    const next = `Rs.${Number(liveTotal).toLocaleString('en-IN')}/-`
    out = out.replace(
      /(The present disbursement is of )Rs\.(?:[\d,.]+|_{2,})\/-/,
      (_m, lead) => `${lead}${next}`,
    )
  }
  return out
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
  if (dto.gtCommentsOnEventOutcomeImpact) return 'Field Manager Commented'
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
