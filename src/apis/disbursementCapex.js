import { apiFetch } from '../api'
import { CAPEX_STAGE, STEPS, stepFromStage } from './stageTransitions'

// Backend `disbursement-capex-controller`. Owns per-IA CAPEX reimbursement
// notes: BSE raises the request → GT Field Manager records verification
// comments (via PUT) → SIDBI SDE records amount recommended + Yes/No
// recommendation (also via PUT).
const PATH = '/disbursement-capex'

// GET /disbursement-capex → all CAPEX notes.
export function listDisbursementCapex({ signal } = {}) {
  return apiFetch(PATH, { signal })
}

// GET /disbursement-capex/{id}
export function getDisbursementCapex(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, { signal })
}

// GET /disbursement-capex/registration/{registrationId} → all CAPEX
// notes raised against a specific IA. Handy for the IA-detail drawer.
export function listDisbursementCapexByRegistration(registrationId, { signal } = {}) {
  return apiFetch(
    `${PATH}/registration/${encodeURIComponent(registrationId)}`,
    { signal },
  )
}

// GET /disbursement-capex/registration/{registrationId}/disbursed-till-date
//   → bare number (e.g. `0` or `48500`) wrapped in the standard
//     `{ status, message, data }` envelope. Backend 2026-12-06 moved the
//     running total out of the DTO; this endpoint is the authoritative
//     source going forward. BSE CAPEX form calls it to autofill Row-5's
//     "Disbursed till Date" field.
export function getDisbursementCapexDisbursedTillDate(registrationId, { signal } = {}) {
  return apiFetch(
    `${PATH}/registration/${encodeURIComponent(registrationId)}/disbursed-till-date`,
    { signal },
  )
}

// POST /disbursement-capex — feeds `BseCapexReimbursement.jsx`.
export function createDisbursementCapex(values, { signal } = {}) {
  return apiFetch(PATH, { method: 'POST', body: toPayload(values), signal })
}

// PUT /disbursement-capex/{id} — used by GT (comments) and SDE (amount +
// recommendation) reviews. Full-record replacement per backend contract.
export function updateDisbursementCapex(id, values, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: toPayload(values),
    signal,
  })
}

// DELETE /disbursement-capex/{id}
export function deleteDisbursementCapex(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  })
}

// ── Payload adapter ────────────────────────────────────────────────────────
// Frontend values → backend `DisbursementCapexRequest`.
//
// 2026-12-06 — backend slimmed the DTO. Removed fields (now rejected by the
// backend validator): gstinIa, gstinNotApplicable(+Reason), gstinSidbi,
// sanctionedAmount, disbursedTillDate, detailsOfItems, tdsApplicable(+Reason),
// plus the top-level flat invoice fields (invoiceDate / invoiceNumber /
// valueOfServiceItems / igstAmount / totalAmount) that are now folded into
// an `invoices: InvoiceDto[]` array. The running totals + GSTIN metadata
// live on the IA profile now; running-disbursed totals surface via
// GET /disbursement-capex/registration/{id}/disbursed-till-date.
//
// Fields owned by each role under the new contract:
//   BSE  →  registrationId, disbursementSought, natureOfPayment,
//           invoices[], preDisbursementCompliance
//   GT   →  gtCapexVerificationComments
//   SDE  →  amountRecommendedForDisbursement, accountCode, recommendation
//
// `invoices` accepts either the new `invoices[]` shape or legacy flat fields
// (invoiceDate / invoiceNumber / valueOfServiceItems) — the flat form is
// projected into a single-row array. This keeps the existing BSE form
// working without a big-bang UI rewrite.
export function toPayload(v = {}) {
  const rows = buildInvoiceRows(v)
  const grandTotal = rows.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0)
  const disbursementSought = grandTotal > 0 ? +grandTotal.toFixed(2) : num(v.disbursementSought)

  return {
    registrationId: str(v.registrationId),

    disbursementSought,
    natureOfPayment: str(v.natureOfPayment),

    invoices: rows,

    // Stored file names of the item photos and the IA request letter.
    capexItemAttachments: (Array.isArray(v.capexItemAttachments) ? v.capexItemAttachments : [])
      .map(str).filter(Boolean),

    // ── BSE-owned compliance ──────────────────────────────────────────────
    preDisbursementCompliance: str(v.preDisbursementCompliance),

    // ── GT-owned (null on create) ─────────────────────────────────────────
    gtCapexVerificationComments: str(v.gtCapexVerificationComments),

    // ── SDE-owned (null on create) ────────────────────────────────────────
    amountRecommendedForDisbursement: num(v.amountRecommendedForDisbursement),
    accountCode: str(v.accountCode) || 'EX1909010',
    recommendation: bool(v.recommendation),
  }
}

// Returns the invoices[] array — either from `v.invoices` directly, or by
// projecting the legacy flat invoice fields into a single row. Blank rows
// are dropped so an empty form slot doesn't make it to the backend.
function buildInvoiceRows(v = {}) {
  if (Array.isArray(v.invoices) && v.invoices.length) {
    return v.invoices.map(shapeInvoice).filter(Boolean)
  }
  const value = num(v.valueOfServiceItems)
  const date = toIsoDate(v.invoiceDate)
  const number = str(v.invoiceNumber)
  if (value == null && date == null && number == null) return []
  return [shapeInvoice({
    invoiceDate: date,
    invoiceNumber: number,
    valueOfServiceItemsSupplied: value,
    igstAt18Percent: v.igstAmount,
    totalAmount: v.totalAmount,
  })].filter(Boolean)
}

function shapeInvoice(r = {}) {
  const value = num(r.valueOfServiceItemsSupplied ?? r.valueOfServiceItems)
  const date = toIsoDate(r.invoiceDate)
  const number = str(r.invoiceNumber)
  if (date == null && number == null && value == null) return null
  const igst = value != null ? +(value * 0.18).toFixed(2) : num(r.igstAt18Percent ?? r.igstAmount)
  const total = value != null ? +(value * 1.18).toFixed(2) : num(r.totalAmount)
  return {
    invoiceDate: date,
    invoiceNumber: number,
    valueOfServiceItemsSupplied: value,
    igstAt18Percent: igst,
    totalAmount: total,
    // Notes saved before backend added `detailsOfItems` (2026-12-24) kept the
    // item list in `eventOrExposureVisitName`; saving one moves it over.
    detailsOfItems: str(r.detailsOfItems) || str(r.eventOrExposureVisitName),
    invoiceFile: str(r.invoiceFile),
  }
}

// 2026-12-07 — mirror the first invoice's date/number up to the top level
// AND sum the money fields across every invoice, so list / detail screens
// that still read `dto.invoiceDate` / `.invoiceNumber` / `.valueOfServiceItems`
// / `.igstAmount` / `.totalAmount` keep working after the backend's
// 2026-12-06 refactor dropped those flat fields from the DTO. The approach
// mirrors `flattenInvoiceForList` in `disbursementCapacityBuilding.js`.
// Reads the new `invoices: []` array from the response; falls back to the
// original flat shape for records written before the refactor.
export function flattenInvoiceForList(dto = {}) {
  if (!dto || typeof dto !== 'object') return dto
  const first = Array.isArray(dto.invoices) && dto.invoices[0] || null
  const invoiceCount = Array.isArray(dto.invoices) ? dto.invoices.length : 0
  // Prefer the backend's explicit `disbursementSought` header total, else
  // sum of every invoice's totalAmount.
  const liveTotal =
    Number.isFinite(dto.disbursementSought) ? dto.disbursementSought
    : Array.isArray(dto.invoices)
        ? dto.invoices.reduce((s, r) => s + (Number(r?.totalAmount) || 0), 0)
        : 0
  // Disbursed-till-date defaults to 0 when the IA record doesn't carry one
  // yet (backend dropped the column — "no prior disbursement" is the
  // correct interpretation). Review surfaces render ₹ 0 instead of —.
  const disbursedTillDate = (dto.disbursedTillDate != null && dto.disbursedTillDate !== '')
    ? dto.disbursedTillDate
    : 0
  const base = { ...dto, disbursedTillDate, invoiceCount }
  if (!first) return base
  // Comma-join each invoice's details-of-items so list cards get one
  // descriptive line even with multiple rows.
  const joinedItems = dto.invoices
    .map((r) => String(r?.detailsOfItems || r?.eventOrExposureVisitName || '').trim())
    .filter(Boolean)
    .join(', ') || null
  // Sum across every invoice for the three money mirrors.
  const sumAcross = (key) => dto.invoices.reduce(
    (s, r) => s + (Number(r?.[key]) || 0),
    0,
  )
  const summedValue = sumAcross('valueOfServiceItemsSupplied')
  const summedIgst  = sumAcross('igstAt18Percent')
  const summedTotal = liveTotal > 0 ? liveTotal : sumAcross('totalAmount')
  return {
    ...base,
    // Date / number — stable identifiers from the first row.
    invoiceDate: dto.invoiceDate ?? first.invoiceDate ?? null,
    invoiceNumber: dto.invoiceNumber ?? first.invoiceNumber ?? null,
    detailsOfItems: dto.detailsOfItems ?? joinedItems ?? null,
    // Money totals — sum across every invoice so multi-invoice notes show
    // the full disbursement figure in the review table, not just row 1.
    valueOfServiceItems:
      dto.valueOfServiceItems ?? (summedValue > 0 ? summedValue : first.valueOfServiceItemsSupplied) ?? null,
    igstAmount:
      dto.igstAmount ?? (summedIgst > 0 ? summedIgst : first.igstAt18Percent) ?? null,
    totalAmount:
      dto.totalAmount ?? (summedTotal > 0 ? summedTotal : first.totalAmount) ?? null,
  }
}

// Backend DTO → form values. Used by the GT + SDE review screens to prefill
// their drafts with what BSE (and any prior reviewer) submitted.
//
// 2026-12-06 — invoices[] is the new source of truth. Legacy records with
// flat invoice fields (invoiceDate etc. at the top level) are projected into
// a single-row array so the reviewer UI stays on one shape. The first row
// is also mirrored back up for list cards that still read the flat fields.
export function toFormValues(dto = {}) {
  const rawInvoices = Array.isArray(dto.invoices) ? dto.invoices : []
  const invoices = rawInvoices.length
    ? rawInvoices.map((i) => ({
        invoiceDate: i.invoiceDate ?? '',
        invoiceNumber: i.invoiceNumber ?? '',
        valueOfServiceItemsSupplied: i.valueOfServiceItemsSupplied ?? '',
        igstAt18Percent: i.igstAt18Percent ?? '',
        totalAmount: i.totalAmount ?? '',
        detailsOfItems: i.detailsOfItems || i.eventOrExposureVisitName || '',
        invoiceFile: i.invoiceFile ?? '',
      }))
    : (dto.invoiceDate || dto.invoiceNumber || dto.valueOfServiceItems
        ? [{
            invoiceDate: dto.invoiceDate ?? '',
            invoiceNumber: dto.invoiceNumber ?? '',
            valueOfServiceItemsSupplied: dto.valueOfServiceItems ?? '',
            igstAt18Percent: dto.igstAmount ?? '',
            totalAmount: dto.totalAmount ?? '',
            detailsOfItems: '',
            invoiceFile: '',
          }]
        : [])
  const first = invoices[0] || {}
  return {
    id: dto.id,
    registrationId: dto.registrationId ?? '',
    industryAssociationName: dto.industryAssociationName ?? '',
    disbursementSought: dto.disbursementSought ?? '',
    natureOfPayment: dto.natureOfPayment ?? '',
    invoices,
    capexItemAttachments: Array.isArray(dto.capexItemAttachments) ? dto.capexItemAttachments : [],
    // Legacy flat mirrors — kept so the existing single-row BSE form inputs
    // keep working until each page is migrated to render `invoices[]` directly.
    invoiceDate: first.invoiceDate ?? '',
    invoiceNumber: first.invoiceNumber ?? '',
    valueOfServiceItems: first.valueOfServiceItemsSupplied ?? '',
    igstAmount: first.igstAt18Percent ?? '',
    totalAmount: first.totalAmount ?? '',
    preDisbursementCompliance: dto.preDisbursementCompliance ?? '',
    gtCapexVerificationComments: dto.gtCapexVerificationComments ?? '',
    amountRecommendedForDisbursement: dto.amountRecommendedForDisbursement ?? '',
    accountCode: dto.accountCode ?? 'EX1909010',
    recommendation: dto.recommendation,
  }
}

// ── Workflow ──────────────────────────────────────────────────────────────
// Where a note is in the approval flow (a key of STEPS). Notes raised before
// the CAPEX stages existed have no stage of their own, so theirs is worked
// out from the review columns.
export function capexStepOf(dto = {}) {
  const step = stepFromStage(dto.currentStage, CAPEX_STAGE)
  if (step) return step
  if (dto.recommendation === true) return 'SIDBI_APPROVED'
  if (dto.recommendation === false) return 'SIDBI_REVERT'
  if (dto.gtCapexVerificationComments) return 'GT_APPROVED'
  return 'RAISED'
}

export const capexDeskOf = (dto) => STEPS[capexStepOf(dto)].desk

// ── Files ─────────────────────────────────────────────────────────────────
// CAPEX files sit in /files under this stage, scoped by the note's own id.
// The DTO has one list for everything except invoices, so the IA request
// letter is told apart from the item photos by its file name.
export const CAPEX_FILE_STAGE = 'disbursement-capex'
export const LETTER_PREFIX = 'IA-Request-Letter_'

export const isLetter = (name) => String(name || '').includes(LETTER_PREFIX)

// ── Coercion helpers ──────────────────────────────────────────────────────
const str = (v) => (v == null || v === '' ? null : String(v).trim() || null)
const num = (v) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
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
