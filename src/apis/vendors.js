import { apiFetch } from '../api'

// Backend `vendor-controller`. Endpoints are singular `/vendor` (not
// `/vendors`) per the OpenAPI spec.
const PATH = '/vendor'

// GET /vendor → all vendors
export function listVendors({ signal } = {}) {
  return apiFetch(PATH, { signal })
}

// GET /vendor/{id} → single vendor
export function getVendor(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, { signal })
}

// GET /vendor/user/{userId} → the vendor record linked to a given user id.
// Used by the MPA workspace to resolve "my vendor" without downloading the
// full vendor list and filtering client-side.
export function getVendorByUser(userId, { signal } = {}) {
  return apiFetch(`${PATH}/user/${encodeURIComponent(userId)}`, { signal })
}

// POST /vendor — feeds the SDE Vendor Management page.
export function createVendor(values, { signal } = {}) {
  return apiFetch(PATH, { method: 'POST', body: toPayload(values), signal })
}

// PUT /vendor/{id} — edit an existing vendor. All fields sent (full
// replacement), so the caller should pass the merged record.
export function updateVendor(id, values, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: toPayload(values),
    signal,
  })
}

// DELETE /vendor/{id}
export function deleteVendor(id, { signal } = {}) {
  return apiFetch(`${PATH}/${encodeURIComponent(id)}`, { method: 'DELETE', signal })
}

// GET /vendor/dropdown → `[{ id, name }]` — used by the BSE candidate
// form to pick who will send the offer letter.
export function listVendorsDropdown({ signal } = {}) {
  return apiFetch(`${PATH}/dropdown`, { signal })
}

// Frontend form values → backend `VendorRequest`. Field names on the form
// are already close to the backend contract, so this adapter is a thin
// null-coercion pass. `active` defaults to true on create.
//
// 2026-12-06 — backend added `gstApplicable` (boolean) + `gstNotApplicableReason`
// (string). Replaces the old convention of inferring "not applicable" from an
// empty `gstNo`. The reason is only sent when `gstApplicable` is explicitly
// false so stale reasons never leak back onto GST-applicable vendors.
export function toPayload(v = {}) {
  const gstApplicable = v.gstApplicable == null ? null : !!v.gstApplicable
  return {
    vendorName: str(v.vendorName),
    companyName: str(v.companyName),
    spocName: str(v.spocName),
    spocMobileNo: str(v.spocMobileNo),
    email: str(v.email),
    mobileNo: str(v.mobileNo),
    gstNo: gstApplicable === false ? null : str(v.gstNo),
    panNo: str(v.panNo),
    address: str(v.address),
    district: str(v.district),
    state: str(v.state),
    pinCode: str(v.pinCode),
    bankName: str(v.bankName),
    accountNumber: str(v.accountNumber),
    ifscCode: str(v.ifscCode),
    branchName: str(v.branchName),
    active: v.active == null ? true : !!v.active,
    gstApplicable,
    gstNotApplicableReason: gstApplicable === false ? str(v.gstNotApplicableReason) : null,
  }
}

const str = (v) => (v == null || v === '' ? null : String(v).trim() || null)
