import { apiFetch } from '../api'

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
    eventOrExposureVisitName: str(r.eventOrExposureVisitName),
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
        eventOrExposureVisitName: i.eventOrExposureVisitName ?? '',
      }))
    : (dto.invoiceDate || dto.invoiceNumber || dto.valueOfServiceItems
        ? [{
            invoiceDate: dto.invoiceDate ?? '',
            invoiceNumber: dto.invoiceNumber ?? '',
            valueOfServiceItemsSupplied: dto.valueOfServiceItems ?? '',
            igstAt18Percent: dto.igstAmount ?? '',
            totalAmount: dto.totalAmount ?? '',
            eventOrExposureVisitName: '',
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

// Deriving lifecycle stage from the mutable review columns since the backend
// doesn't expose a status enum.
//   • BSE Submitted    — no GT comments, no SDE recommendation
//   • GT Verified      — GT comments present, SDE recommendation missing
//   • Recommended      — SDE recommendation === true
//   • Not Recommended  — SDE recommendation === false
export function stageOf(dto = {}) {
  if (dto.recommendation === true) return 'Recommended'
  if (dto.recommendation === false) return 'Not Recommended'
  if (dto.gtCapexVerificationComments) return 'GT Verified'
  return 'BSE Submitted'
}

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
