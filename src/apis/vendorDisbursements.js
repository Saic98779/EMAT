import { apiFetch } from '../api'
import { withSortedInvoices } from '../utils/invoices'

// Fixed for every note, never user-entered.
export const SIDBI_GSTIN = '09AABCS3480N5ZS'

// Backend `bse-salary-controller`. Owns the per-BSE monthly salary
// disbursement notes (created by MPA login, reviewed by SIDBI HO).
//
// Renamed from `/vendor-disbursements` — semantically each note is now
// scoped to ONE BSE (not one vendor's whole roster). The `details[]` array
// holds per-month rows for that BSE (supports arrears / catch-up runs).
const PATH = '/bse-salary'

// GET /vendor-disbursements → list of all disbursement requests.
export function listVendorDisbursements({ signal } = {}) {
  return apiFetch(PATH, { signal })
}

// GET /vendor-disbursements/{id} → single record.
export function getVendorDisbursement(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, { signal })
}

// POST /vendor-disbursements — feeds `MpaRaiseDisbursement.jsx`.
export function createVendorDisbursement(values, { signal } = {}) {
  return apiFetch(PATH, { method: 'POST', body: toPayload(values), signal })
}

// PUT /vendor-disbursements/{id} — reviewer updates (status, recommendation,
// verifiedBy, approvedBy, etc.).
export function updateVendorDisbursement(id, values, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: toPayload(values),
    signal,
  })
}

// PUT /bse-salary/{id} for reviewers (GT / HO). Sends ONLY the fields the
// reviewer changed — no re-echoing of financials, no `toPayload` round-trip.
// Assumes backend applies non-null fields to the existing entity (Spring-
// style merge-on-PUT). If backend turns out to hard-replace, financial
// fields would null out on the next GET — swap this for the full-record
// merge in `toReviewerPayload` below.
export function reviewerUpdateVendorDisbursement(id, patch, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: patch,
    signal,
  })
}

// DELETE /vendor-disbursements/{id}
export function deleteVendorDisbursement(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, { method: 'DELETE', signal })
}

// GET /vendor-disbursements/approved-industry-associations
// → [{ id, name }] — IAs eligible to raise a claim against.
export function listApprovedIndustryAssociations({ signal } = {}) {
  return apiFetch(`${PATH}/approved-industry-associations`, { signal })
}

// GET /bse-salary/vendor/{vendorId}/disbursed-till-date
//   → bare number (e.g. `0` or `48500`) wrapped in the standard
//     `{ status, message, data }` envelope. Backend 2026-12-06 moved the
//     running total out of the DTO; this endpoint is the authoritative
//     source going forward. MPA raise-disbursement form calls it so the
//     agency sees their cumulative payout for this vendor.
export function getVendorDisbursedTillDate(vendorId, { signal } = {}) {
  return apiFetch(
    `${PATH}/vendor/${encodeURIComponent(vendorId)}/disbursed-till-date`,
    { signal },
  )
}

// ── Payload adapter ────────────────────────────────────────────────────────
// Frontend values → backend `BseSalaryRequest`.
//
// 2026-12-06 — backend removed most of the vendor-identity + ledger fields
// (gstinOfAgency, reasonForNoGstin, gstinOfSdbi, sanctionedAmount,
// disbursedTillDate, detailsOfItems, invoiceValue/gstAmount/totalAmount at
// top level). The flat invoice fields
// were folded into an `invoices: InvoiceDto[]` array and the vendor relation
// now sits on `vendorId`. Running totals surface via the new
// GET /bse-salary/vendor/{vendorId}/disbursed-till-date endpoint.
//
// Expected shape from the disbursement page:
//   {
//     vendorId,                                   // MPA's vendor record id
//     natureOfPayment,                            // auto-composed
//     invoiceDate, invoiceNumber, invoiceValue,   // MPA fills — single flat
//                                                 // invoice, projected into
//                                                 // `invoices[]` here
//     accountCode, complianceTerms,
//     salaryMonth,                                // header-level month tag
//     year,                                       // NEW 2026-12-21 — salary year
//     rows: [{ bseId, bseName, iaName,
//              workingDays, grossSalary, travelAllowance, pf, tds, deductions,
//              additionalAmount, additionalReason }],
//   }
//
// Reviewer-owned fields (`recommendedDisbursementAmount`, `recommendation`,
// `status`, `verifiedBy`, `approvedBy`) are sent as null on create — the
// review PUT populates them.
//
// Backend 2026-12-21 (STAGE_AND_ENTITY_CHANGES.md):
//   • Top-level added:   `salaryMonth`, `salaryYear`, `selectedBseIds`
//   • Monthly detail: paidDays → workingDays; added `salaryYear`, `pf`,
//     `deductionAmount`, `monthlySalary`, `stageRemark`; dropped
//     `salaryDays`, `gtAttendanceComments`, `gtAdditionalComments`.
export function toPayload(v = {}) {
  const rows = Array.isArray(v.rows) ? v.rows : []

  // Disbursement sought = sum of Net Sal across the Annexure I table.
  const disbursementSought = rows.reduce((sum, r) => sum + netSalOf(r), 0)
  const salaryYear = int(v.year ?? v.salaryYear)
  const selectedBseIds = rows.map((r) => int(r.bseId)).filter((x) => x != null)

  return {
    vendorId: int(v.vendorId),
    disbursementSoughtIn: disbursementSought > 0 ? +disbursementSought.toFixed(2) : null,
    natureOfPayment: str(v.natureOfPayment),

    // NEW 2026-12-21 — explicit month/year at the top level (backend used
    // to derive these from each detail row; now carried once on the note).
    salaryMonth: str(v.salaryMonth),
    salaryYear,
    selectedBseIds,

    invoices: buildInvoiceRows(v),

    // Back on the backend DTOs since 2026-12-25.
    tdsApplicable: bool(v.tdsApplicable),
    tdsNotApplicableReason: v.tdsApplicable === false ? str(v.tdsNotApplicableReason) : null,
    gstinNotApplicableReason: str(v.gstinNotApplicableReason),

    complianceTerms: yesNoLabel(v.complianceTerms),

    // Reviewer-owned fields. Passed through so PUT can set them; POST leaves
    // them at null (caller doesn't set them on create).
    recommendedDisbursementAmount: num(v.recommendedDisbursementAmount),
    accountCode: str(v.accountCode),

    recommendation: bool(v.recommendation),
    status: str(v.status),
    createdBy: str(v.createdBy),
    verifiedBy: str(v.verifiedBy),      // GT stamps this on verification
    approvedBy: str(v.approvedBy),      // HO stamps this on approval

    // One detail row per BSE. `bseId` identifies the BSE for POST (new
    // rows); `id` is the salary-detail row's own PK, sent on PUT so the
    // backend can match existing rows without needing bseId. `id` is
    // omitted when null so POST payloads stay clean.
    //
    // 2026-12-21 schema (per STAGE_AND_ENTITY_CHANGES.md):
    //   • paidDays → workingDays
    //   • pf, deductionAmount split out (was folded into Net Sal before)
    //   • stageRemark for future per-row routing
    //   • dropped salaryDays, gtAttendanceComments, gtAdditionalComments
    details: rows.map((r) => {
      const detailId = int(r.id)
      const row = {
        bseId: str(r.bseId),
        salaryMonth: str(r.salaryMonth || v.salaryMonth),
        salaryYear: int(r.salaryYear ?? salaryYear),
        workingDays: int(r.workingDays),
        pf: num(r.pf),
        deductionAmount: num(r.deductions),
        additionalAmount: num(r.additionalAmount),
        additionalAmountReason: str(r.additionalReason),
        paymentToBse: netSalOf(r),
        monthlySalary: num(r.grossSalary),
        // HO-approved monthly TA, paid on top of salary. Needs a matching
        // column on the backend monthly-salary detail to be stored.
        travelAllowance: num(r.travelAllowance),
        stageRemark: str(r.stageRemark),
      }
      if (detailId != null) row.id = detailId
      return row
    }),
  }
}

// Projects either an `invoices[]` array or the legacy single flat invoice
// (invoiceDate / invoiceNumber / invoiceValue) into the new InvoiceDto[]
// shape. Blank rows are dropped.
function buildInvoiceRows(v = {}) {
  if (Array.isArray(v.invoices) && v.invoices.length) {
    return v.invoices.map(shapeInvoice).filter(Boolean)
  }
  const value = num(v.invoiceValue)
  const date = toIsoDate(v.invoiceDate)
  const number = str(v.invoiceNumber)
  if (value == null && date == null && number == null) return []
  const row = shapeInvoice({
    invoiceDate: date,
    invoiceNumber: number,
    valueOfServiceItemsSupplied: value,
  })
  return row ? [row] : []
}

function shapeInvoice(r = {}) {
  const value = num(r.valueOfServiceItemsSupplied ?? r.invoiceValue)
  const date = toIsoDate(r.invoiceDate)
  const number = str(r.invoiceNumber)
  if (value == null && date == null && number == null) return null
  const igst = value != null ? +(value * 0.18).toFixed(2) : num(r.igstAt18Percent)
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

// ── Reviewer-only payload ─────────────────────────────────────────────────
// The regular `toPayload` above is fine for the creator (MPA) — it starts
// from the full form values and (re)computes every derived field. That's
// exactly what we DON'T want on a reviewer PUT: reviewers only ever change
// a handful of fields, and the GET response the frontend uses as its
// starting point is lossy (backend doesn't return `monthlySalary` /
// `bseId` on the detail rows, so recomputing `paymentToBse` from the GET'd
// row yields `additionalAmount` only → the ₹49,797 → ₹2,000 corruption bug
// we saw on the GT dialog).
//
// This adapter sends the existing DTO verbatim and overlays ONLY the fields
// each reviewer role owns:
//   patch = {
//     // Any top-level fields the reviewer wants to change:
//     verifiedBy, approvedBy, status, recommendation,
//     recommendedDisbursementAmount, complianceTerms,
//     // HO can also edit invoice — gstAmount/totalAmount will be recomputed
//     // ONLY when invoiceValue is in the patch:
//     invoiceDate, invoiceNumber, invoiceValue,
//     // Per-detail-row edits, keyed by row id (never by index — indexes
//     // aren't stable across GETs):
//     detailPatches: {
//       [id]: { gtAttendanceComments, gtAdditionalComments },
//     },
//   }
//
// Everything else on the DTO passes through untouched. `paymentToBse`,
// `disbursementSoughtIn`, per-row `monthlySalary`, `bseId`, etc. are
// preserved as the backend gave them to us.
export function toReviewerPayload(existingDto = {}, patch = {}) {
  const {
    invoiceDate, invoiceNumber, invoiceValue,
    detailPatches,
    ...topPatch
  } = patch

  // Invoice value edits (HO only) → recompute the two derived amounts. If
  // the value isn't in the patch, leave the existing DTO's values alone.
  const derived = {}
  if (invoiceValue !== undefined) {
    const v = num(invoiceValue)
    derived.invoiceValue = v
    derived.gstAmount = v != null ? +(v * 0.18).toFixed(2) : null
    derived.totalAmount = v != null ? +(v * 1.18).toFixed(2) : null
  }
  if (invoiceDate !== undefined) derived.invoiceDate = toIsoDate(invoiceDate)
  if (invoiceNumber !== undefined) derived.invoiceNumber = str(invoiceNumber)

  // Preserve the detail rows verbatim; overlay only per-row comment patches
  // matched on `id`. Backend gives us `monthlySalaryDetails`; older builds
  // used `details`. Look at both.
  const existingRows = Array.isArray(existingDto.monthlySalaryDetails)
    ? existingDto.monthlySalaryDetails
    : Array.isArray(existingDto.details)
      ? existingDto.details
      : []
  const detailPatchMap = detailPatches || {}
  const hasDetailPatches = Object.keys(detailPatchMap).length > 0

  // Backend bug 2026-12-07 — `MonthlySalaryDetailsUpdateRequest.iaId` and
  // `.bseId` have a type mismatch on the PUT handler: the DTO fields are
  // typed `String` but the PII deserializer always returns a Long, so
  // Jackson throws `Cannot cast java.lang.Long to java.lang.String` on
  // every encrypted value AND `BufferUnderflowException` on every plain
  // one — there's no valid encoding client-side can produce until the BE
  // fixes the field types. Workaround: when the reviewer isn't actually
  // changing any detail rows (the common case — status change / verifiedBy
  // stamp / recommendation flip), omit `details` entirely and the top-level
  // PUT succeeds. When they ARE editing a detail row, we still try — the
  // backend returns a clear 400 instead of the old 500, and the caller
  // surfaces it to the UI.
  const out = {
    ...existingDto,
    ...topPatch,
    ...derived,
  }
  if (hasDetailPatches) {
    out.details = existingRows.map((row) => {
      const p = row.id != null ? detailPatchMap[row.id] : null
      if (!p) return row
      return { ...row, ...p }
    })
  }
  return out
}

// Net Sal = Gross + TA - PF - TDS - Deductions + Additional. Gross and TA are
// the HO-approved monthly amounts. Coerces missing values to 0 so UI-editable
// rows always produce a numeric total.
export function netSalOf(row = {}) {
  const gross = numOr(row.grossSalary, 0)
  const ta = numOr(row.travelAllowance, 0)
  const pf = numOr(row.pf, 0)
  const tds = numOr(row.tds, 0)
  const ded = numOr(row.deductions, 0)
  const add = numOr(row.additionalAmount, 0)
  return Math.max(0, +(gross + ta - pf - tds - ded + add).toFixed(2))
}

// One invoice row as the backend stores it, with IGST and total recomputed
// from the value.
export const toInvoice = (r) => ({ ...r, ...shapeInvoice(r) })

// Per-BSE rows of a note. GET nests them under `monthlySalaryDetails`; older
// cached rows used `details`.
export function detailsOf(dto) {
  const rows = dto?.monthlySalaryDetails ?? dto?.details
  return Array.isArray(rows) ? rows : []
}

// The note that already covers a BSE's salary for a month, if any. A BSE is
// paid once a month, so a note that was sent back also counts: it is corrected,
// not raised again. `month` is the full English name.
export function noteForMonth(notes, bseId, month, year) {
  return notes.find((n) => detailsOf(n).some((r) => (
    r.bseId != null && String(r.bseId) === String(bseId)
      && isSalaryMonth(r.salaryMonth ?? n.salaryMonth, r.salaryYear ?? n.salaryYear, month, year)
  )))
}

// Older rows keep the year inside `salaryMonth`: 'December-2026' or '2026-12'.
function isSalaryMonth(stored, storedYear, month, year) {
  const m = String(stored ?? '')
  const iso = m.match(/^(\d{4})-(\d{2})$/)
  if (iso) {
    const name = new Date(2000, Number(iso[2]) - 1, 1).toLocaleString('en-US', { month: 'long' })
    return name === month && iso[1] === String(year)
  }
  return m.startsWith(month) && String(storedYear ?? m.match(/\d{4}/)?.[0]) === String(year)
}

// A stored row → the shape `netSalOf` works on. TDS has no column of its own,
// so it is whatever the stored payment leaves unexplained. Rows from before
// `monthlySalary` existed get their gross worked back from the payment.
export function toEditableRow(r = {}) {
  const pf = numOr(r.pf, 0)
  const deductions = numOr(r.deductionAmount, 0)
  const additionalAmount = numOr(r.additionalAmount, 0)
  const payment = numOr(r.paymentToBse, 0)
  // Rows saved before TA was carried on the note have none.
  const travelAllowance = numOr(r.travelAllowance, 0)
  const grossSalary = num(r.monthlySalary) ?? payment + pf + deductions - additionalAmount - travelAllowance
  return {
    id: r.id,
    bseId: r.bseId,
    bseName: r.bseName,
    salaryMonth: r.salaryMonth,
    salaryYear: r.salaryYear,
    workingDays: r.workingDays ?? '',
    grossSalary,
    travelAllowance,
    pf,
    deductions,
    tds: Math.max(0, +(grossSalary + travelAllowance - pf - deductions + additionalAmount - payment).toFixed(2)),
    additionalAmount,
    additionalReason: r.additionalAmountReason ?? '',
  }
}

// PUT body for a note the agency corrects after it was sent back. `rows` is
// null when no salary row changed, and is then left out of the request.
// `reasons` holds the TDS / GSTIN "not applicable" reasons the form shows.
export function toCorrectionPatch(dto, { invoiceDate, invoiceNumber, reasons, rows }) {
  const [first = {}, ...rest] = Array.isArray(dto.invoices) ? dto.invoices : []
  const invoice = { ...first, invoiceDate, invoiceNumber }
  if (!rows) return { ...reasons, invoices: [toInvoice(invoice), ...rest] }
  const payload = toPayload({
    natureOfPayment: dto.natureOfPayment, salaryMonth: dto.salaryMonth, salaryYear: dto.salaryYear, rows,
  })
  return {
    ...reasons,
    disbursementSoughtIn: payload.disbursementSoughtIn,
    details: payload.details,
    // The invoice value is always the total of the salary rows.
    invoices: [toInvoice({ ...invoice, valueOfServiceItemsSupplied: payload.disbursementSoughtIn }), ...rest],
  }
}

// ── Response mirror ────────────────────────────────────────────────────────
// 2026-12-08 — backend 2026-12-06 refactor moved the flat invoice columns
// (invoiceDate, invoiceNumber, invoiceValue, gstAmount, totalAmount) into
// an `invoices[]` array on the response, so every reviewer / MPA list +
// detail screen that still reads the flat fields was rendering "—".
// `flattenInvoiceForList` mirrors the first row's date + number up as
// stable identifiers, sums the money across every invoice, and leaves a
// `invoiceCount` on the row so UIs can show "+N more". Mirrors the same
// helpers in disbursementCapacityBuilding.js + disbursementCapex.js.
//
// Field mapping (backend InvoiceDto → FE flat names used by MyDisbursements
// / reviewer snippets):
//   invoices[].invoiceDate                 → invoiceDate
//   invoices[].invoiceNumber               → invoiceNumber
//   invoices[].valueOfServiceItemsSupplied → invoiceValue     (sum)
//   invoices[].igstAt18Percent             → gstAmount        (sum)
//   invoices[].totalAmount                 → totalAmount      (sum)
export function flattenInvoiceForList(raw = {}) {
  if (!raw || typeof raw !== 'object') return raw
  const dto = withSortedInvoices(raw)
  const first = Array.isArray(dto.invoices) && dto.invoices[0] || null
  const invoiceCount = Array.isArray(dto.invoices) ? dto.invoices.length : 0
  const sumAcross = (key) => (dto.invoices || []).reduce(
    (s, r) => s + (Number(r?.[key]) || 0),
    0,
  )
  // Invoice totals include GST; `disbursementSoughtIn` is the net salary total
  // and doesn't, so it is not a stand-in for them.
  const summedTotal = sumAcross('totalAmount')
  const summedValue = sumAcross('valueOfServiceItemsSupplied')
  const summedIgst  = sumAcross('igstAt18Percent')
  const base = { ...dto, invoiceCount }
  if (!first) return base
  return {
    ...base,
    invoiceDate:  dto.invoiceDate  ?? first.invoiceDate  ?? null,
    invoiceNumber: dto.invoiceNumber ?? first.invoiceNumber ?? null,
    invoiceValue:
      dto.invoiceValue ?? (summedValue > 0 ? summedValue : first.valueOfServiceItemsSupplied) ?? null,
    gstAmount:
      dto.gstAmount ?? (summedIgst > 0 ? summedIgst : first.igstAt18Percent) ?? null,
    totalAmount:
      dto.totalAmount ?? (summedTotal > 0 ? summedTotal : first.totalAmount) ?? null,
  }
}

// ── Coercion helpers ──────────────────────────────────────────────────────
const str = (v) => (v == null || v === '' ? null : String(v).trim() || null)
const num = (v) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const numOr = (v, fallback) => {
  const n = num(v)
  return n == null ? fallback : n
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
const yesNoLabel = (v) => {
  const b = bool(v)
  if (b === true) return 'Yes'
  if (b === false) return 'No'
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
