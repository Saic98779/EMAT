import { apiFetch } from '../api'

// Backend `disbursement-note-capacity-building-ia-officials-controller`.
// "Capacity Building of IA officials" disbursement notes, raised by the event
// management agency that ran the event:
//   Event Management Agency raises → GT PMU records comments on the event and
//   its impact → SIDBI HO Maker records the amount recommended → SIDBI HO
//   Checker gives the final approval. Each move goes through PATCH /{id}/stage
//   (see ./stageTransitions.js).
//
// Same 14-row format as ./disbursementCapacityBuilding.js (IA members), but a
// different party at every step: the note is keyed on the agency rather than
// the IA, and the reviewers are PMU + HO Maker rather than GT Field Manager
// + SDE.
const PATH = '/disbursement-note-capacity-building-ia-officials'

// Frontend-enforced constants — fixed for every note, never user-entered.
export const SIDBI_GSTIN = '09AABCS3480N5ZS'
export const DEFAULT_ACCOUNT_CODE = 'EX1909010'

// `recommendation` is a free-text column on the backend; set when HO Maker
// recommends the note, cleared when it is sent back.
export const RECOMMENDED = 'Recommended'

// GET /disbursement-note-capacity-building-ia-officials → all notes.
export function listCapacityBuildingOfficials({ signal } = {}) {
  return apiFetch(PATH, { signal })
}

// GET /disbursement-note-capacity-building-ia-officials/{id}
export function getCapacityBuildingOfficials(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, { signal })
}

// POST — feeds `MpaCapacityBuildingOfficials.jsx`.
export function createCapacityBuildingOfficials(values, { signal } = {}) {
  return apiFetch(PATH, { method: 'POST', body: toPayload(values), signal })
}

// PUT /{id} — used by GT PMU (event comments) and HO Maker (amendments +
// amount + recommendation). Full-record replacement, so callers spread the
// existing record before their own edits.
export function updateCapacityBuildingOfficials(id, values, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: toPayload(values),
    signal,
  })
}

// DELETE /{id}
export function deleteCapacityBuildingOfficials(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  })
}

// ── Payload adapter ────────────────────────────────────────────────────────
// Frontend values → `CreateDisbursementNoteCapacityBuildingIaOfficialsRequest`
// (the update request carries the same fields).
//
// Fields owned by each role, by row on the note format:
//   Agency    →  1-6, 7 (nature of payment), 8 (invoice), 9 (TDS),
//                13 (compliance)
//   GT PMU    →  12 (gtCommentsOnEventOutcomeImpact)
//   HO Maker  →  10 (amountRecommendedForDisbursement),
//                11 (accountCodeForPayment), 14 (recommendation) — plus the
//                right to amend the agency rows the format marks "modifiable
//                at SIDBI HO Maker level": 7, 8 and 13.
export function toPayload(v = {}) {
  const value = num(v.valueOfServiceItemsSupplied)
  const igst = value != null ? +(value * 0.18).toFixed(2) : num(v.igstAt18Percent)
  const total = value != null ? +(value * 1.18).toFixed(2) : num(v.totalAmount)

  return {
    registrationId: int(v.registrationId),

    // ── Agency identity + GSTIN ───────────────────────────────────────────
    // No "not applicable" boolean on the backend — a non-empty reason IS the
    // flag.
    eventManagementAgencyName: str(v.eventManagementAgencyName),
    gstinOfAgency: str(v.gstinOfAgency),
    gstinNotApplicableReason: str(v.gstinNotApplicableReason),
    gstinOfSidbi: str(v.gstinOfSidbi) || SIDBI_GSTIN,

    // ── Grant / disbursement running totals ───────────────────────────────
    sanctionedAmount: num(v.sanctionedAmount),
    disbursedTillDate: num(v.disbursedTillDate),
    disbursementSought: total != null ? total : num(v.disbursementSought),

    // ── Nature of payment (narrative) ─────────────────────────────────────
    natureOfPayment: str(v.natureOfPayment),

    // ── Invoice ───────────────────────────────────────────────────────────
    invoiceDate: toIsoDate(v.invoiceDate),
    invoiceNumber: str(v.invoiceNumber),
    valueOfServiceItemsSupplied: value,
    igstAt18Percent: igst,
    totalAmount: total,

    // ── TDS ───────────────────────────────────────────────────────────────
    tdsApplicable: bool(v.tdsApplicable),
    tdsNotApplicableReason:
      v.tdsApplicable === false ? str(v.tdsNotApplicableReason) : null,

    // ── Agency-owned compliance ───────────────────────────────────────────
    compliancePreDisbursementTerms: str(v.compliancePreDisbursementTerms),

    // ── GT PMU-owned (null on create) ─────────────────────────────────────
    gtCommentsOnEventOutcomeImpact: str(v.gtCommentsOnEventOutcomeImpact),

    // ── HO Maker-owned (null on create) ───────────────────────────────────
    amountRecommendedForDisbursement: num(v.amountRecommendedForDisbursement),
    accountCodeForPayment: str(v.accountCodeForPayment) || DEFAULT_ACCOUNT_CODE,
    recommendation: str(v.recommendation),
  }
}

// Backend DTO → form values. Used by the PMU + HO review screens to prefill
// their drafts with what the agency (and any prior reviewer) submitted.
export function toFormValues(dto = {}) {
  return {
    id: dto.id,
    registrationId: dto.registrationId ?? '',
    registrationName: dto.registrationName ?? '',
    eventManagementAgencyName: dto.eventManagementAgencyName ?? '',
    gstinOfAgency: dto.gstinOfAgency ?? '',
    gstinNotApplicableReason: dto.gstinNotApplicableReason ?? '',
    gstinOfSidbi: dto.gstinOfSidbi ?? SIDBI_GSTIN,
    sanctionedAmount: dto.sanctionedAmount ?? '',
    disbursedTillDate: dto.disbursedTillDate ?? '',
    disbursementSought: dto.disbursementSought ?? '',
    natureOfPayment: dto.natureOfPayment ?? '',
    invoiceDate: dto.invoiceDate ?? '',
    invoiceNumber: dto.invoiceNumber ?? '',
    valueOfServiceItemsSupplied: dto.valueOfServiceItemsSupplied ?? '',
    igstAt18Percent: dto.igstAt18Percent ?? '',
    totalAmount: dto.totalAmount ?? '',
    tdsApplicable: dto.tdsApplicable,
    tdsNotApplicableReason: dto.tdsNotApplicableReason ?? '',
    compliancePreDisbursementTerms: dto.compliancePreDisbursementTerms ?? '',
    gtCommentsOnEventOutcomeImpact: dto.gtCommentsOnEventOutcomeImpact ?? '',
    amountRecommendedForDisbursement: dto.amountRecommendedForDisbursement ?? '',
    accountCodeForPayment: dto.accountCodeForPayment ?? DEFAULT_ACCOUNT_CODE,
    recommendation: dto.recommendation ?? '',
  }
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
