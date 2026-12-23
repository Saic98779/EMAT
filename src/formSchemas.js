// Data-driven schemas for the onboarding & disbursement forms.
// field: { name, label, type, options?/optionsFrom?, span?, required?, pattern?, otp?, help? }
// types: text | number | email | tel | textarea | yesno | select | radio | checkboxes | file | computed | subheading
import { STATES, districtsOf } from './geo'
import { clustersOf } from './clusters'

const PINCODE = { re: /^[1-9]\d{5}$/, msg: '6-digit pincode' }
// Human names / designations — letters, spaces, dots, hyphens, apostrophes.
// Must start with a letter. Rejects digits and stray punctuation.
//
// UAT 2026-09-30 item 28 — earlier the regex was
// `/^[A-Za-z][A-Za-z\s.'-]{1,79}$/`, which capped total length at 80 chars
// regardless of the field's declared `max` (150 for Apex / Nodal Name +
// Designation). Users typing beyond 80 chars saw the misleading
// "Letters, spaces, dots, hyphens or apostrophes only (no numbers)"
// message even when their input WAS valid alphabetics — the pattern was
// silently the shorter-of-the-two limit. Length is now driven entirely
// by each field's `max` (via FormRenderer's length check that emits
// "Keep it under N characters."), so the pattern only enforces the
// character-class contract.
// UAT 2026-10-03 — original pattern was defensively narrow (no commas,
// no parens, no slashes) which was my own call, never a client ask.
// Common Indian name forms carry commas ("Smith, John"), suffixes
// ("John A. Smith, Jr."), parenthetical honorifics ("Dr. (Smt.) …"),
// and slashes ("S/o …"). The only character class we really need to
// reject is digits — a human's name never contains them. Angle
// brackets are also blocked, but that's handled upstream by the
// generic "HTML tags are not allowed" check in FormRenderer.
const NAME_PATTERN = {
  re: /^[A-Za-z][^0-9<>]*$/,
  msg: 'Numbers are not allowed in a name.',
}
// Accepts optional http/https, an optional `www.` (or any subdomain) prefix,
// a domain with at least one dot, optional port, and an optional path /
// query / fragment. Intentionally forgiving — allows hyphens, underscores
// and uppercase in host labels so intranet-style URLs aren't rejected.
const URL_PATTERN = {
  re: /^\s*(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(:\d+)?([/?#][^\s]*)?\s*$/i,
  msg: 'Enter a valid URL (e.g. www.example.com or https://example.com)',
}

// Cross-field guard for the three L2 grant buckets — Salary + CAPEX +
// Capacity Building must not exceed the ₹14,00,000 cap. Blank fields
// are treated as zero so the user can enter values in any order
// without seeing a spurious error before all three are filled.
const GRANT_TOTAL_CAP = 1400000
export function grantSumProblem(values) {
  const s = Number(values?.grant_proposed_salary) || 0
  const c = Number(values?.grant_proposed_capex) || 0
  const b = Number(values?.grant_proposed_capacity_building) || 0
  const total = s + c + b
  if (total > GRANT_TOTAL_CAP) {
    return `Salary + CAPEX + Capacity Building cannot exceed ₹14,00,000 (current: ₹${total.toLocaleString('en-IN')}).`
  }
  return ''
}

// Validator for CIBIL/SMART report dates on the appraisal — spec says they
// must be dated after the parent In-Principle registration was created
// AND not in the future (UAT 2026-09-30 — a due-diligence report can't
// have a date that hasn't happened yet). The parent IA's createdAt is
// threaded into form values under `_ia_created_at` by AppraisalForm on
// seed.
// Parse a "YYYY-MM-DD" string as LOCAL midnight. `new Date("YYYY-MM-DD")`
// parses as UTC midnight, which in IST (+5:30) becomes the next day's
// 05:30 AM local — comparing that to local-midnight "today" misreads
// today's own date as 5½ hours in the future. See the same fix on
// `incorporation_date` further down. Falls back to the generic Date
// constructor for non-ISO inputs.
const parseLocalDate = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''))
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const d = new Date(v)
  return isNaN(d.getTime()) ? null : d
}
const afterIaCreation = (v, values) => {
  if (!v) return ''
  const d = parseLocalDate(v)
  if (!d) return ''
  const today = new Date(); today.setHours(0, 0, 0, 0)
  if (d.getTime() > today.getTime()) return 'Date cannot be in the future.'
  const iaIso = values?._ia_created_at
  if (!iaIso) return ''
  const iaD = new Date(iaIso)
  if (isNaN(iaD.getTime())) return ''
  // Normalize IA timestamp to start-of-day so a same-day report is not
  // rejected on hour-of-day differences.
  const iaDay = new Date(iaD.getFullYear(), iaD.getMonth(), iaD.getDate())
  if (d < iaDay) return 'Must be on or after In-Principle creation date'
  return ''
}

const apexNodal = (prefix) => [
  // Name / designation capped tighter than the FormRenderer default 500
  // — matches the L1 registration caps.
  { name: `${prefix}_name`, label: 'Name', type: 'text', span: 3, max: 150 },
  { name: `${prefix}_designation`, label: 'Designation', type: 'text', span: 3, max: 150 },
  { name: `${prefix}_contact`, label: 'Contact Number', type: 'tel', span: 3 },
  { name: `${prefix}_email`, label: 'Email ID', type: 'email', span: 3 },
]

// Appraisal-only identity — sections 1–3 pulled autofetched from the parent
// IA registration. Section 1 (IA snapshot) is strictly read-only — it groups
// the single-field blocks (State, IA name, Constitution, Address) that used
// to be their own sections. Sections 2–3 are seeded but modifiable
// ("Subject to Approval by Reporting Officer").
const identity = [
  { n: 1, title: 'IA Snapshot', desc: 'Autofetched from In-Principle registration — read-only.', fields: [
    { name: '_snap_location', label: 'Location', type: 'subheading', span: 12 },
    { name: 'state', label: 'State', type: 'text', span: 4, readOnly: true },
    { name: 'district', label: 'District', type: 'text', span: 4, readOnly: true },
    { name: 'pincode', label: 'Pincode', type: 'text', span: 4, readOnly: true },
    { name: 'full_address', label: 'Full postal address', type: 'textarea', span: 12, readOnly: true },
    { name: '_snap_ia', label: 'Industry Association', type: 'subheading', span: 12 },
    { name: 'ia_name', label: 'Name of Industry Association', type: 'text', span: 12, readOnly: true },
    { name: '_snap_constitution', label: 'Constitution of IA', type: 'subheading', span: 12 },
    { name: 'year_incorp', label: 'Year of Incorporation', type: 'number', span: 3, readOnly: true },
    { name: 'ia_profit_type', label: 'Type of IA', type: 'text', span: 4, readOnly: true },
    { name: 'proof_constitution', label: 'Proof of Constitution', type: 'text', span: 5, readOnly: true },
  ] },
  { n: 2, title: 'Apex Office Holder Details of IA', desc: 'Autofetched and modifiable (subject to Approval by Reporting Officer)', fields: apexNodal('apex') },
  { n: 3, title: 'Nodal Person Details of IA', desc: 'Autofetched and modifiable (subject to Approval by Reporting Officer)', fields: apexNodal('nodal') },
]

// ── In-Principle Approval (GT capture, first level) — full validated format ──
// Factory: three cascading dropdowns are backend-driven now.
//   `branchOptions`  — { value: branchUuid, label: branchName }[] for a state
//                      (GET /branch/dropdown?state=)
//   `sdeOptions`     — { value: sdeUuid,   label: name       }[] for a branch
//                      (GET /sidbi-sde/dropdown?branchUuid=)
//   `branchHelp` / `sdeHelp` — optional helper text shown under the field
//                      (e.g. "Pick a state first", "No branches for this state").
// The `sidbi_branch` field stores the branch UUID (previously the branch name).
// The `select_sde` field stores the SDE UUID (previously "First Last — …").
// Backend `sidbiBranch` and `sde` string fields receive those UUIDs.
export const makeInPrincipleSchema = ({
  branchOptions = [], sdeOptions = [],
  branchHelp, sdeHelp,
} = {}) => ({
  key: 'in-principle',
  // Section 1 (State + IA Name) used to live here — those fields are now
  // captured up-front in the GT eligibility matrix and travel with the IA
  // record from there. Numbering starts at 1 for what remains.
  sections: [
    { n: 1, title: 'Constitution of IA', fields: [
      { name: 'email', label: 'IA Email', type: 'email', span: 6, required: true },
      // UAT 2026-10-01 — live PAN uniqueness check against
      // `GET /validations/pan?panNo=…`. The `panLookup: true` flag asks
      // FormRenderer to wrap this input in `<PanField>`, which fires the
      // query as soon as the 10-char PAN pattern matches and writes
      // `_pan_duplicate: true/false` back into form values. The schema
      // validate below reads that bookkeeping flag so submit is blocked
      // on a duplicate without having to replicate the API call at
      // every submit call site. `dependsOn: ['_pan_duplicate']` forces
      // SectionCard to re-render when the lookup resolves.
      { name: 'pan_no', label: 'IA PAN', type: 'text', span: 6, required: true,
        panLookup: true,
        // Suppress the generic "N / 500" counter so the live PAN status
        // ("Checking PAN…", "PAN is available.", "PAN already registered")
        // can own the helper-text slot — FormRenderer's `helperText`
        // priority is error > counter > help, so without this the
        // success message would be hidden by the counter.
        counter: false,
        max: 10,
        min: 10,
        dependsOn: ['_pan_duplicate'],
        validate: (v, values) => {
          if (!v) return ''
          const normalised = String(v).trim().toUpperCase()
          if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalised)) return '10-char PAN, e.g. AABCS3480N'
          if (values?._pan_duplicate === true) return 'This PAN is already registered to another IA.'
          return ''
        } },
      { name: 'constitution_type', label: 'Constitution', type: 'select', span: 6, required: true,
        options: ['Societies Registration Act 1860', 'Section 8 Company', 'Trust', 'Other'] },
      { name: 'constitution_other', label: 'If Other — specify', type: 'text', span: 6, required: true,
        showIf: (v) => v.constitution_type === 'Other', max: 200 },
      { name: 'ia_profit_type', label: 'Type of IA', type: 'select', span: 6, required: true, options: ['For Profit', 'Not for Profit'] },
      { name: 'incorporation_date', label: 'Date of Incorporation', type: 'date', span: 6, required: true,
        maxDate: 'today',
        validate: (v) => {
          if (!v) return ''
          // Parse "YYYY-MM-DD" as a LOCAL date. `new Date("YYYY-MM-DD")`
          // parses as UTC midnight, which in IST (UTC+5:30) becomes the
          // next-day local morning — comparing that against a local-midnight
          // "today" incorrectly flags today as a future date.
          const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v))
          if (!m) return 'Enter a valid date'
          const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
          if (isNaN(d.getTime())) return 'Enter a valid date'
          const today = new Date(); today.setHours(0, 0, 0, 0)
          if (d.getTime() > today.getTime()) return 'Cannot be a future date'
          return ''
        } },
      { name: '_constitution_files', label: 'Constitution documents', type: 'subheading', span: 12 },
      { name: 'incorp_certificate', label: 'Incorporation Certificate', type: 'file', span: 6, required: true },
      { name: 'constitution_proof', label: 'Proof of Constitution', type: 'file', span: 6, required: true },
    ] },
    { n: 2, title: 'Address of IA', fields: [
      // District + pincode first so the user can pick + validate the
      // locality before writing out the address. Full address sits at
      // the bottom because it's the free-text field they can massage
      // last once the structured location is confirmed.
      //
      // District dropdown is populated from the backend pincode master's
      // per-state district list — writes into `_pincode_districts` land
      // from PincodeField's effect (see FormRenderer). One API call per
      // state, cached forever. Falls back to the static state→districts
      // map when the master is unreachable.
      { name: 'district', label: 'District', type: 'select', span: 6, required: true,
        placeholder: 'Select district',
        // optionsFrom reads two bookkeeping keys PincodeField writes
        // (`_pincode_districts`, `_pincode_lookup_failed`) — MUST list
        // them in `dependsOn` so SectionCard re-renders when they land.
        // Without this the section stays memoised on the initial (empty)
        // values snapshot and the dropdown appears empty even though the
        // API returned data.
        dependsOn: ['_pincode_districts', '_pincode_lookup_failed'],
        optionsFrom: (v) => {
          if (Array.isArray(v._pincode_districts) && v._pincode_districts.length) return v._pincode_districts
          return v._pincode_lookup_failed ? districtsOf(v.state) : []
        },
        help: 'Pick the district your IA is in' },
      // Pincode — validated against the selected district via the pincode
      // master. One API call per unique {state, district} pair (cached).
      // Mismatch is surfaced as an inline error and blocks submit via
      // `_pincode_error`. See PincodeField in FormRenderer.
      // Pincode dropdown — populated from the backend pincode master
      // once the district is picked. PincodeField (opt-in via
      // pincodeLookup) fetches /pincodes?state=X&district=Y and writes
      // the list into `_district_pincodes` for this dropdown to read.
      // User picks from the list; no manual typing = no invalid state
      // possible, no after-the-fact validation needed.
      { name: 'pincode', label: 'Pincode', type: 'select', span: 6, required: true,
        pincodeLookup: { stateField: 'state', districtField: 'district' },
        placeholder: 'Select pincode',
        dependsOn: ['_district_pincodes', 'district'],
        optionsFrom: (v) => {
          // District picked but list hasn't landed yet → show a
          // non-selectable "Loading…" placeholder so the empty dropdown
          // doesn't feel broken during the ~500ms HTTP fetch.
          if (v.district && !Array.isArray(v._district_pincodes)) return ['Loading pincodes…']
          return Array.isArray(v._district_pincodes) ? v._district_pincodes : []
        },
        help: 'Pick the pincode — list loads from the selected district' },
      { name: 'full_address', label: 'Full postal address', type: 'textarea', span: 12, required: true,
        placeholder: 'Line 1, Line 2, Landmark, City, State — PIN',
        rows: 2, max: 500,
        help: 'Enter the complete postal address as it should appear on official correspondence.' },
    ] },
    { n: 3, title: 'Apex Office Holder Details of IA', fields: [
      { name: '_apex_contact', label: 'Contact', type: 'subheading', span: 12 },
      // Name / designation are short single-line inputs — cap tighter
      // than the FormRenderer default 500.
      { name: 'apex_name', label: 'Name', type: 'text', span: 6, required: true, pattern: NAME_PATTERN, max: 150 },
      { name: 'apex_designation', label: 'Designation', type: 'text', span: 6, required: true, pattern: NAME_PATTERN, max: 150 },
      { name: 'apex_contact', label: 'Contact Number', type: 'tel', span: 6, required: true },
      { name: 'apex_email', label: 'Email ID', type: 'email', span: 6, required: true, otp: true },
      // KYC block: doc type + number + upload file all on one row (span 4
      // each = 12) so the reviewer sees a single "KYC triple" instead of
      // three orphaned inputs scattered across rows.
      { name: '_apex_kyc', label: 'KYC Document (Address Proof)', type: 'subheading', span: 12 },
      { name: 'apex_kyc_doc', label: 'KYC Document', type: 'select', span: 4, required: true,
        options: ['Aadhaar', 'Voter ID card', 'Driving licence', 'Passport', 'Telephone bill', 'Electricity bill', 'Water consumption bill', 'Gas receipt / connection card'] },
      { name: 'apex_kyc_number', label: 'KYC Document Number', type: 'text', span: 4, required: true,
        placeholder: 'Enter document / bill number',
        showIf: (v) => !!v.apex_kyc_doc,
        // Doc-type validators below enforce exact formats; a 50-char cap
        // just stops the 500-char default from allowing junk paste.
        max: 50,
        // Format check keyed on the selected KYC document type. Bills are
        // free-form (no standard numbering) so we skip the check there.
        validate: (v, values) => {
          if (v === '' || v == null) return ''
          const raw = String(v).trim()
          const t = values?.apex_kyc_doc
          if (t === 'Aadhaar' && !/^\d{12}$/.test(raw)) return '12-digit Aadhaar'
          if (t === 'Voter ID card' && !/^[A-Z]{3}\d{7}$/.test(raw.toUpperCase())) return 'Voter ID (EPIC): 3 letters + 7 digits (e.g. ABC1234567)'
          if (t === 'Passport' && !/^[A-PR-WYa-pr-wy][0-9]{7}$/.test(raw)) return 'Passport: 1 letter + 7 digits (e.g. A1234567)'
          if (t === 'Driving licence' && !/^[A-Z0-9-]{8,20}$/i.test(raw)) return 'Driving licence: 8–20 chars, letters/digits/hyphen'
          return ''
        } },
      { name: 'apex_kyc_file', label: 'Upload KYC document', type: 'file', span: 4, required: true },

      // ID Proof block: same "one-row triple" layout for the ID document
      // (type + number + upload). Number field validates PAN / Aadhaar
      // formats against whichever type is picked in the select above.
      { name: '_apex_id', label: 'ID Proof', type: 'subheading', span: 12 },
      { name: 'apex_id_proof', label: 'ID Proof', type: 'select', span: 4, required: true, options: ['PAN', 'Aadhaar', 'Passport', 'Driving Licence'] },
      { name: 'apex_id_number', label: 'ID Proof Number', type: 'text', span: 4, required: true,
        placeholder: 'Enter unique ID number',
        showIf: (v) => !!v.apex_id_proof,
        max: 50,
        validate: (v, values) => {
          if (v === '' || v == null) return ''
          const t = values?.apex_id_proof
          if (t === 'PAN' && !/^[A-Z]{5}\d{4}[A-Z]$/.test(String(v).toUpperCase())) return 'PAN format: AAAAA9999A'
          if (t === 'Aadhaar' && !/^\d{12}$/.test(String(v))) return '12-digit Aadhaar'
          return ''
        } },
      { name: 'apex_id_file', label: 'Upload ID proof', type: 'file', span: 4, required: true },
    ] },
    { n: 4, title: 'Details of Nodal Contact of IA', fields: [
      // Name / designation caps — see apex fields.
      { name: 'nodal_name', label: 'Name', type: 'text', span: 6, required: true, pattern: NAME_PATTERN, max: 150 },
      { name: 'nodal_designation', label: 'Designation', type: 'text', span: 6, required: true, pattern: NAME_PATTERN, max: 150 },
      { name: 'nodal_contact', label: 'Contact Number', type: 'tel', span: 6, required: true },
      { name: 'nodal_email', label: 'Email ID', type: 'email', span: 6, required: true, otp: true },
    ] },
    { n: 5, title: 'Cluster / District Details', fields: [
      { name: 'sidbi_branch', label: 'Nearest SIDBI Branch Office', type: 'select', options: branchOptions, span: 12, required: true,
        help: branchHelp },
      { name: 'cluster_mapped', label: 'Mapped with any identified cluster?', type: 'yesno', span: 6, required: true },
      { name: 'district_mapped', label: 'Mapped with an important district?', type: 'yesno', span: 6, required: true,
        help: 'Auto-fill pending backend important-districts list' },
      { name: 'cluster_which', label: 'If yes, which cluster', type: 'select', span: 12, required: true,
        showIf: (v) => v.cluster_mapped === 'yes',
        optionsFrom: (v) => { const c = clustersOf(v.state).map((x) => x.name); return c.length ? c : ['No identified cluster listed for this State'] } },
      // UAT 2026-09-30 item 31 — cap at 1,00,00,000 (1 crore) per client
      // update so a runaway paste / typo doesn't sail through, while
      // leaving headroom for the largest metro districts.
      { name: 'msme_count', label: 'Number of MSMEs (without traders) in district', type: 'number', span: 12, required: true,
        placeholder: 'e.g. 5000',
        help: 'Whole number, up to 1,00,00,000.',
        validate: (v) => {
          if (v === '') return ''
          if (!/^\d+$/.test(String(v))) return 'Whole number only'
          if (Number(v) > 10000000) return 'Cannot exceed 1,00,00,000'
          return ''
        } },
    ] },
    { n: 6, title: 'Existing Infra Details', fields: [
      { name: '_members', label: 'Membership', type: 'subheading', span: 12 },
      { name: 'members_gt200', label: 'Active members more than 200?', type: 'radio', options: ['Yes', 'No'], span: 6, required: true },
      { name: 'active_members', label: 'No. of active members in IA', type: 'number', span: 6, required: true,
        validate: (v, values) => {
          if (v === '') return ''
          if (!/^\d+$/.test(String(v))) return 'Whole number only'
          if (values?.members_gt200 === 'Yes' && Number(v) < 200) return 'Must be ≥ 200'
          if (values?.members_gt200 === 'No' && Number(v) >= 200) return 'Must be < 200'
          return ''
        } },
      { name: 'msme_count_mirror', label: 'Number of MSMEs (without traders) in district', type: 'computed', span: 6, plain: true,
        dependsOn: ['msme_count'],
        formula: (v) => (v.msme_count === '' || v.msme_count == null ? '' : v.msme_count) },
      { name: 'member_directory', label: 'Member directory available', type: 'yesno', span: 6, required: true },
      { name: 'members_justification', label: 'Justification for choosing IA if active member base < 200', type: 'textarea', span: 12, required: true,
        showIf: (v) => v.members_gt200 === 'No' || (v.active_members !== '' && v.active_members != null && Number(v.active_members) < 200) },
      { name: 'members_justification_file', label: 'Approval letter from SIDBI (if any)', type: 'file', span: 12,
        showIf: (v) => v.members_gt200 === 'No' || (v.active_members !== '' && v.active_members != null && Number(v.active_members) < 200) },

      { name: '_building', label: 'Building of IA', type: 'subheading', span: 12 },
      { name: 'building', label: 'Building of IA', type: 'select', span: 6, required: true,
        options: ['Owned office', 'Rented office', 'Leased office', 'Office of office bearer'] },
      { name: 'declaration_signed', label: 'Declaration signed by office bearer', type: 'yesno', span: 6, required: true },
      // UAT 2026-10-03 — single file only (one bill scan per field).
      // `single: true` makes the Uploader replace instead of append and
      // disables the Upload button once a file is attached.
      { name: 'electricity_bill', label: 'Electricity bill (proof)', type: 'file', span: 6, single: true },
      { name: 'telephone_bill', label: 'Telephone bill (proof)', type: 'file', span: 6, single: true },

      { name: '_amenities', label: 'IT & staff', type: 'subheading', span: 12 },
      // Free-text descriptions instead of the earlier Yes/No + checkbox
      // grid and the secretariat-repeater — per client UAT (2026-09-25
      // #6 + #7). 500-char cap comes from the FormRenderer default.
      { name: 'it_infra', label: 'IT infrastructure available', type: 'textarea', span: 12, required: true,
        rows: 2, max: 300,
        placeholder: 'e.g. 2 desktops, 1 printer with scanner, broadband internet, video conferencing setup…',
        help: 'Describe the computers, printers, scanners, connectivity, etc. available at the IA office.' },
      { name: 'secretariat_staff', label: 'Secretariat staff', type: 'textarea', span: 12, required: true,
        rows: 2, max: 300,
        placeholder: 'e.g. 1 admin officer + 2 support staff, working full-time from the IA office…',
        help: 'Describe the secretariat staff — headcount, roles, contact points where relevant.' },

      { name: '_online', label: 'Online presence & services', type: 'subheading', span: 12 },
      { name: 'website', label: 'Website availability', type: 'yesno', span: 6, required: true },
      { name: 'paid_services', label: 'Paid services offered to members', type: 'yesno', span: 6, required: true },
      { name: 'website_url', label: 'Website URL', type: 'text', span: 12, required: true,
        showIf: (v) => v.website === 'yes',
        placeholder: 'https://example.com',
        pattern: URL_PATTERN },
      { name: 'paid_services_details', label: 'Details of paid services', type: 'text', span: 12, required: true, showIf: (v) => v.paid_services === 'yes' },

      { name: '_adverse', label: 'Adverse remarks', type: 'subheading', span: 12 },
      { name: 'adverse_remarks', label: 'Any adverse remarks about IA on web search?', type: 'yesno', span: 12, required: true },
      { name: 'adverse_details', label: 'If yes, details', type: 'textarea', span: 12, max: 500, required: true, showIf: (v) => v.adverse_remarks === 'yes' },
      { name: 'adverse_report', label: 'Upload web report', type: 'file', span: 12, required: true, showIf: (v) => v.adverse_remarks === 'yes' },
    ] },
    { n: 7, title: 'DIA Specific Details', fields: [
      { name: 'basis_of_selection', label: 'Basis of selection', type: 'textarea', span: 12, required: true,
        rows: 2, max: 2000,
        placeholder: 'e.g. active member base > 200; runs regular training programs; maintains an updated member directory…',
        help: 'Describe the reasons this IA was selected — combine one or more criteria in your own words. Up to 2000 characters.' },
      { name: 'willingness_comments', label: "Comments on IA's willingness to take up Micro income-generating activities", type: 'textarea', span: 12, max: 500, required: true },

      { name: '_grant', label: 'Grant proposal', type: 'subheading', span: 12 },
      { name: 'worked_before', label: 'GT / SIDBI worked with IA before?', type: 'yesno', span: 6, required: true },
      { name: 'grant_proposed', label: 'Grant Proposed (₹)', type: 'number', span: 6, prefix: '₹', required: true,
        placeholder: 'e.g. 1400000',
        help: 'Enter full amount in rupees. Maximum ₹14,00,000 (₹14 Lakhs)',
        validate: (v) => {
          if (v === '') return ''
          const n = Number(v)
          if (!Number.isFinite(n) || n < 0) return 'Enter a valid amount'
          if (n > 1400000) return 'Cannot exceed ₹14,00,000 (₹14 Lakhs)'
          return ''
        } },
      { name: 'grant_details', label: 'Grant Details proposed (BSE Salary ₹60,000/month from date of joining; Budget for IA Sustainability & Training Program ₹6,80,000)',
        type: 'textarea', span: 12, required: true, rows: 4, max: 4000 },

      { name: '_envisaged', label: 'Envisaged impact', type: 'subheading', span: 12 },
      { name: 'envisaged_output', label: 'Envisaged Output', type: 'textarea', span: 12, max: 500, required: true },
      { name: 'envisaged_outcome', label: 'Envisaged Outcome', type: 'textarea', span: 12, max: 500, required: true },
      { name: 'envisaged_impact', label: 'Envisaged Impact', type: 'textarea', span: 12, max: 500, required: true },

      { name: '_sde', label: 'Route to SDE', type: 'subheading', span: 12 },
      { name: 'select_sde', label: 'Select SDE', type: 'select', options: sdeOptions, span: 12, required: true,
        help: sdeHelp },
    ] },
  ],
})

// ── BSE Candidate Proposal (GT Field Manager — new BSE onboarding) ──────────
// Factory:
//   `approvedIAs`   — plain strings; IAs already cleared at In-Principle stage
//                     (source list for the association dropdown).
//   `vendorOptions` — `{ value: vendorUuid, label: vendorName }[]` from
//                     GET /vendors/dropdown. The picked UUID is sent as
//                     `vendorUuid` on the create payload — that's the vendor
//                     who will mail the offer letter after final approval.
// `geo` — backend-driven state/district dropdowns from /pincodes master
// (UAT 2026-09-28). Falls back to the static STATES/districtsOf map when
// the master hasn't loaded (caller supplies empty arrays before the query
// resolves).
export const makeBseCandidateSchema = (approvedIAs = [], vendorOptions = [], geo = {}) => ({
  key: 'bse-candidate',
  sections: [
    { n: 1, title: 'Location & Industry Association', fields: [
      { name: 'state', label: 'State', type: 'select',
        options: (Array.isArray(geo.states) && geo.states.length) ? geo.states : STATES,
        span: 6, required: true },
      { name: 'district', label: 'District', type: 'select', span: 6, required: true,
        // Backend list once state is picked; static fallback if the API
        // hasn't landed. `dependsOn: ['state']` forces SectionCard to
        // re-render when the state changes so the list refreshes.
        dependsOn: ['state'],
        optionsFrom: (v) => {
          if (Array.isArray(geo.districts) && geo.districts.length) return geo.districts
          return districtsOf(v.state)
        } },
      // Options are `{ value: registrationId, label: name }` — NOT bare
      // strings. IA names are NOT unique on the backend (client UAT
      // 2026-09-30 hit the case where "Test 28-09 IA" appeared multiple
      // times), and MUI Select uses the option's `value` as both the
      // MenuItem key AND the picked-value; when two options shared the
      // same value, clicking the second one either fired onChange with
      // an ambiguous match or React refused to reconcile the duplicate
      // keys — user's click silently did nothing. Keying on the numeric
      // id guarantees uniqueness. Downstream code reads the picked id
      // from `values.ia_name` and resolves the full IA record via
      // `approvedIAs.find(i => String(i.id) === values.ia_name)`.
      { name: 'ia_name', label: 'Name of Association (BSE Proposed For)', type: 'select',
        options: approvedIAs.length
          ? approvedIAs.map((ia) => ({ value: String(ia.id), label: ia.name }))
          : [{ value: '', label: 'No In-Principle approved IA available' }],
        span: 12, required: true },
      // Anchor coordinates used later for BSE attendance geofencing. GT
      // enters lat/lng of the BSE's working office (may not be the IA
      // itself — some BSEs work from satellite offices or posted MSMEs).
      // The "Get current coordinates" helper below fills both fields via
      // the browser's Geolocation API when GT is physically at the site.
      { name: 'latitude', label: 'Office Latitude', type: 'number', span: 6, required: true,
        help: 'Decimal degrees, e.g. 17.4239',
        validate: (v) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n)) return 'Enter a valid number'
          if (n < -90 || n > 90) return 'Latitude must be between −90 and 90'
          return ''
        } },
      { name: 'longitude', label: 'Office Longitude', type: 'number', span: 6, required: true,
        help: 'Decimal degrees, e.g. 78.4738',
        validate: (v) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n)) return 'Enter a valid number'
          if (n < -180 || n > 180) return 'Longitude must be between −180 and 180'
          return ''
        } },
      { name: 'coords_capture', label: 'Get current coordinates', type: 'coordinates_capture',
        span: 12, targets: { lat: 'latitude', lng: 'longitude' },
        help: 'Optional — auto-fill the two fields above using this device\'s location.' },
    ] },
    { n: 2, title: 'Candidate Details', fields: [
      { name: 'bse_name', label: 'Name of Proposed BSE', type: 'text', span: 12, required: true },
      { name: 'mobile', label: 'Mobile No', type: 'tel', span: 6, required: true },
      { name: 'email', label: 'Email ID', type: 'email', span: 6, required: true, otp: true },
      { name: 'qualification', label: 'Highest Educational Qualification', type: 'select', span: 12, required: true,
        options: ['Under Graduate', 'Graduate', 'Post Graduate'] },
    ] },
    { n: 3, title: 'Experience', fields: [
      // UAT 2026-12-17 — cross-field constraint with Employment Status:
      //   experience=Yes  → employment_status must be Working | Resigned
      //   experience=No   → employment_status must be Fresher
      // Error surfaces on the Prior Experience field so the Field Manager
      // sees the fix next to the field they just changed.
      { name: 'experience_status', label: 'Prior Experience', type: 'select', options: ['Yes', 'No'], span: 12, required: true,
        validate: (v, values) => {
          const emp = values?.employment_status
          if (v === 'Yes' && emp === 'Fresher')
            return 'Someone with prior experience cannot be marked Fresher — change Employment Status to Working or Resigned.'
          if (v === 'No' && (emp === 'Working' || emp === 'Resigned'))
            return 'Someone with no prior experience cannot be Working / Resigned — change Employment Status to Fresher.'
          return ''
        } },
      // UAT 2026-09-30 item 37 — when Prior Experience = Yes, at least
      // one of Years or Months must be > 0 (0y/0m is meaningless).
      // Cross-field guard lives on both fields so whichever the user
      // touches last surfaces the error.
      { name: 'experience_years', label: 'Experience — Years', type: 'number', span: 6,
        showIf: (v) => v.experience_status === 'Yes', required: true,
        validate: (v, values) => {
          if (v === '') return ''
          if (!/^\d+$/.test(String(v))) return 'Whole number only'
          const years  = Number(v) || 0
          const months = Number(values?.experience_months) || 0
          if (years === 0 && months === 0) return 'Enter total experience — years and months cannot both be zero.'
          return ''
        } },
      { name: 'experience_months', label: 'Experience — Months', type: 'number', span: 6,
        showIf: (v) => v.experience_status === 'Yes', required: true,
        validate: (v, values) => {
          if (v === '') return ''
          if (!/^\d+$/.test(String(v))) return 'Whole number only'
          if (Number(v) > 11) return '0–11 months'
          const years  = Number(values?.experience_years) || 0
          const months = Number(v) || 0
          if (years === 0 && months === 0) return 'Enter total experience — years and months cannot both be zero.'
          return ''
        } },
    ] },
    { n: 4, title: 'Employment & Salary', fields: [
      // 2026-12-07 — "Fresher" joins the enum for first-time candidates with
      // no prior employment history. Current / notice period / last drawn
      // / relieving letter are all irrelevant for freshers, so their
      // visibility is already gated via `showIf: employment_status === …`
      // below. Expected-salary's base-comparison guard also skips for
      // freshers (no baseline to compare against).
      { name: 'employment_status', label: 'Employment Status', type: 'select', options: ['Working', 'Resigned', 'Fresher'], span: 12, required: true,
        // Same cross-check as Prior Experience but anchored on this field,
        // so whichever the user touches last gets the hint.
        validate: (v, values) => {
          const exp = values?.experience_status
          if (v === 'Fresher' && exp === 'Yes')
            return 'A candidate with prior experience cannot be Fresher — pick Working or Resigned.'
          if ((v === 'Working' || v === 'Resigned') && exp === 'No')
            return 'A candidate with no prior experience cannot be Working / Resigned — pick Fresher.'
          return ''
        } },
      // UAT 2026-09-30 item 38 — Working candidates must have a real
      // current salary + a real notice period. Zero was slipping past
      // the plain `required: true` guard because "0" is technically a
      // filled numeric value.
      // UAT 2026-12-17 — Current Salary / Last Drawn Salary are mutually
      // exclusive and depend on Employment Status. Shared label groups
      // them visually; each field stays distinct underneath so the data
      // keeps its semantic home.
      { name: 'current_salary', label: 'Current / Last Drawn Salary (₹ / month)', type: 'number', span: 12, prefix: '₹',
        showIf: (v) => v.employment_status === 'Working', required: true,
        validate: (v) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n)) return 'Enter a valid amount'
          if (n <= 0) return 'Current salary must be greater than 0.'
          return ''
        } },
      { name: 'notice_period', label: 'Minimum Notice Period (Days)', type: 'number', span: 12,
        showIf: (v) => v.employment_status === 'Working', required: true,
        validate: (v) => {
          if (v === '' || v == null) return ''
          if (!/^\d+$/.test(String(v))) return 'Whole number only'
          if (Number(v) <= 0) return 'Notice period must be greater than 0.'
          return ''
        } },
      { name: 'last_drawn_salary', label: 'Current / Last Drawn Salary (₹ / month)', type: 'number', span: 12, prefix: '₹',
        showIf: (v) => v.employment_status === 'Resigned', required: true,
        validate: (v) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n)) return 'Enter a valid amount'
          if (n <= 0) return 'Last drawn salary must be greater than 0.'
          return ''
        } },
      { name: 'resignation_doc', label: 'Resignation Acceptance / Relieving Letter', type: 'file', span: 12,
        showIf: (v) => v.employment_status === 'Resigned', required: true },
      { name: 'expected_salary', label: 'Expected Salary (₹ / month)', type: 'number', span: 6, prefix: '₹', required: true,
        help: 'Must be ≥ current/last drawn salary (if any) and ≤ ₹50,000',
        validate: (v, values) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (isNaN(n)) return 'Enter a valid amount'
          if (n > 50000) return 'Cannot exceed ₹50,000 / month'
          // Freshers have no baseline to compare against — the ≤50k cap is
          // the only numeric guard they need. Working / Resigned must beat
          // their existing / last-drawn salary.
          if (values?.employment_status === 'Fresher') return ''
          const base = values?.employment_status === 'Working'
            ? Number(values.current_salary)
            : Number(values?.last_drawn_salary)
          if (!isNaN(base) && n < base) return 'Must be ≥ current / last drawn salary'
          return ''
        } },
    ] },
    { n: 5, title: 'Documents', fields: [
      { name: 'resume_status', label: 'Resume Status', type: 'select', options: ['Received', 'Not Received'], span: 12, required: true },
      { name: 'resume_file', label: 'Upload Resume (PDF)', type: 'file', span: 12,
        showIf: (v) => v.resume_status === 'Received', required: true },
      // UAT 2026-12-17 — Salary Slip / Bank Statement is OPTIONAL even
      // for Working / Resigned candidates (previously it was required).
      // Freshers still don't see the field at all.
      { name: 'salary_proof', label: 'Salary Slip / Bank Statement (proof of last drawn salary — optional)', type: 'file', span: 12,
        showIf: (v) => v.employment_status !== 'Fresher',
        help: 'Optional. You may attach multiple files — e.g. salary slip, bank statement, loan statement.' },
    ] },
    { n: 6, title: 'Offer Letter Vendor', desc: 'The third-party vendor who will email the offer letter once the candidate is fully approved.', fields: [
      { name: 'vendor_uuid', label: 'Vendor', type: 'select', span: 12, required: true,
        options: vendorOptions.length ? vendorOptions : [{ value: '', label: 'No vendors configured yet' }],
        help: vendorOptions.length ? undefined : 'Ask SIDBI HO to onboard a vendor before proposing candidates.' },
    ] },
    // UAT 2026-12-17 — section title drops the "GT" prefix (use role
    // designation instead per reviewer feedback). The whole BSE onboarding
    // flow is authored by the Field Manager so that's what the header reads.
    { n: 7, title: 'Field Manager Recommendation', fields: [
      { name: 'recommendation', label: 'Recommendation Status', type: 'radio',
        options: ['Recommended', 'Not Recommended'], span: 6, required: true },
      // UAT 2026-12-17 — Recommendation Date is always "today" so reviewers
      // have an accurate TAT anchor. Field renders read-only so the user
      // sees exactly what will be submitted but can't backdate.
      // `default: 'today'` is a sentinel expanded by `defaultsFor` in
      // FormRenderer.jsx into the current ISO date on mount.
      { name: 'recommendation_date', label: 'Recommendation Date', type: 'date', span: 6, required: true,
        maxDate: 'today', readOnly: true, default: 'today',
        help: 'Auto-filled with today\'s date — kept consistent so TAT reporting stays reliable.' },
    ] },
  ],
})

// ── Disburse BSE Salary (GT — manpower agency salary voucher + Annexure I) ──
const num = (v) => (v == null || v === '' ? NaN : parseFloat(v))

export const salarySchema = {
  key: 'bse-salary',
  sections: [
    { n: 1, title: 'Manpower Agency & Payment', fields: [
      { name: 'manpower_name', label: 'Manpower Agency Name', type: 'text', span: 6 },
      { name: 'agency_gstin', label: 'GSTIN of the Agency', type: 'text', span: 6 },
      { name: 'sidbi_gstin', label: 'GSTIN of SIDBI', type: 'text', span: 6, default: '09AABCS3480N5ZS', readOnly: true },
      { name: 'nature_payment', label: 'Nature of Payment', type: 'textarea', span: 12,
        default: 'Payment towards Salary for the month MMM-YYYY of ____ BSEs. BSE-wise Details in Annexure I.' },
    ] },
    { n: 2, title: 'Invoice Details', fields: [
      { name: 'invoice_date', label: 'Invoice Date', type: 'text', span: 3, placeholder: 'DD/MM/YYYY' },
      { name: 'invoice_number', label: 'Invoice Number', type: 'text', span: 3 },
      { name: 'value_service', label: 'Value of service / Items supplied', type: 'number', span: 3, prefix: '₹' },
      { name: 'igst', label: 'IGST @18%', type: 'computed', prefix: '₹', span: 3,
        formula: (v) => (isNaN(num(v.value_service)) ? '' : +(num(v.value_service) * 0.18).toFixed(2)) },
      { name: 'total_amount', label: 'Total amount', type: 'computed', prefix: '₹', span: 3,
        formula: (v) => (isNaN(num(v.value_service)) ? '' : +(num(v.value_service) * 1.18).toFixed(2)) },
    ] },
    { n: 3, title: 'Disbursement Decision', fields: [
      { name: 'tds', label: 'Applicability of TDS', type: 'yesno', span: 4 },
      { name: 'amount_recommended', label: 'Amount Recommended for Disbursement', type: 'number', span: 4, prefix: '₹' },
      { name: 'account_code', label: 'Account Code payment to be made', type: 'text', span: 4, default: 'EX1909010', readOnly: true },
      { name: 'compliance', label: 'Compliance of Pre-disbursement Terms & conditions', type: 'yesno', span: 5 },
      { name: 'recommendation', label: 'Recommendation', type: 'textarea', span: 12 },
    ] },
    { n: 4, title: 'Annexure I — BSE-wise Details', fields: [
      { name: 'ia_name', label: 'IA Name', type: 'text', span: 4 },
      { name: 'bse_name', label: 'BSE Name', type: 'text', span: 4 },
      { name: 'salary_month', label: 'Month for which salary is disbursed', type: 'text', span: 4, placeholder: 'MMM-YYYY' },
      { name: 'monthly_salary', label: 'Monthly Salary of BSE', type: 'number', span: 3, prefix: '₹' },
      { name: 'salary_days', label: 'No. of days salary is paid', type: 'number', span: 3 },
      { name: 'additional_amount', label: 'Any additional amount to BSE', type: 'number', span: 3, prefix: '₹' },
      { name: 'additional_reason', label: 'Reason for such payment', type: 'text', span: 3 },
      { name: 'payment_bse', label: 'Payment to be disbursed to BSE', type: 'computed', prefix: '₹', span: 4,
        formula: (v) => {
          const s = num(v.monthly_salary), d = num(v.salary_days), add = num(v.additional_amount) || 0
          if (isNaN(s) || isNaN(d)) return isNaN(add) ? '' : add
          return Math.round((s * d) / 30) + add
        } },
      { name: 'gt_comments_attendance', label: 'Field Manager Comments on BSE attendance', type: 'textarea', span: 6 },
      { name: 'gt_comments_additional', label: 'Field Manager Comments on additional payment, if any', type: 'textarea', span: 6 },
    ] },
  ],
}

// ── BSE — Disbursement Note for Reimbursement of CAPEX to IA ─────────────────
// Only BSE-fillable / autofilled fields. SDE (Amount Recommended, Recommendation)
// and GT FO (CAPEX verification comments) fields are excluded — they belong on
// the reviewer screens.
export const capexReimbursementSchema = {
  key: 'capex-reimbursement',
  sections: [
    { n: 1, title: 'Industry Association & Sanction Details', fields: [
      { name: 'ia_name', label: 'Industry Association Name', type: 'text', span: 8, readOnly: true,
        help: 'Autofilled from your BSE profile' },
      { name: 'ia_gstin', label: 'GSTIN of IA', type: 'text', span: 4, readOnly: true },
      { name: 'ia_gstin_na_reason', label: 'If GSTIN not applicable — reason', type: 'text', span: 12, readOnly: true,
        showIf: (v) => !v.ia_gstin },
      { name: 'sidbi_gstin', label: 'GSTIN of SIDBI', type: 'text', span: 4, readOnly: true, default: '09AABCS3480N5ZS' },
      { name: 'sanctioned_amount', label: 'Sanctioned Amount', type: 'number', prefix: '₹', span: 4, readOnly: true },
      { name: 'disbursed_till_date', label: 'Disbursed till Date', type: 'number', prefix: '₹', span: 4, readOnly: true },
      { name: 'disbursement_sought', label: 'Disbursement Sought', type: 'number', prefix: '₹', span: 6, required: true,
        validate: (v, values) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (isNaN(n) || n <= 0) return 'Enter a valid amount'
          const sanctioned = Number(values?.sanctioned_amount) || 0
          const already = Number(values?.disbursed_till_date) || 0
          const balance = sanctioned - already
          if (balance > 0 && n > balance) return `Cannot exceed remaining balance ₹${balance.toLocaleString('en-IN')}`
          return ''
        } },
      { name: 'nature_payment', label: 'Nature of Payment', type: 'textarea', span: 12, required: true,
        rows: 5,
        help: 'Editable — SDE may revise during review' },
    ] },
    { n: 2, title: 'Invoice Details', fields: [
      { name: 'invoice_date', label: 'Invoice Date', type: 'text', span: 3, placeholder: 'DD/MM/YYYY', required: true },
      { name: 'invoice_number', label: 'Invoice Number', type: 'text', span: 3, required: true },
      { name: 'value_service', label: 'Value of service / Items supplied', type: 'number', span: 3, prefix: '₹', required: true },
      { name: 'igst', label: 'IGST @18%', type: 'computed', prefix: '₹', span: 3,
        formula: (v) => (isNaN(num(v.value_service)) ? '' : +(num(v.value_service) * 0.18).toFixed(2)) },
      { name: 'total_amount', label: 'Total amount', type: 'computed', prefix: '₹', span: 3,
        formula: (v) => (isNaN(num(v.value_service)) ? '' : +(num(v.value_service) * 1.18).toFixed(2)) },
    ] },
    { n: 3, title: 'TDS & Compliance', fields: [
      { name: 'tds', label: 'Applicability of TDS', type: 'yesno', span: 4, help: 'Autofilled from IA profile' },
      { name: 'tds_na_reason', label: 'If TDS not applicable — reason', type: 'text', span: 8, readOnly: true,
        showIf: (v) => v.tds === 'no' },
      { name: 'account_code', label: 'Account Code payment to be made', type: 'text', span: 6, default: 'EX1909010', readOnly: true },
      { name: 'compliance', label: 'Compliance of Pre-disbursement Terms & Conditions', type: 'yesno', span: 6, required: true },
    ] },
  ],
}

// ── BSE Salary Request (raised by the Industry Association) ──────────────────
export const salaryRequestSchema = {
  key: 'salary-request',
  sections: [
    { n: 1, title: 'Manpower Agency & Payment', fields: [
      { name: 'manpower_name', label: 'Manpower Agency Name', type: 'text', span: 6 },
      { name: 'agency_gstin', label: 'GSTIN of the Agency', type: 'text', span: 6 },
      { name: 'sidbi_gstin', label: 'GSTIN of SIDBI', type: 'text', span: 6, default: '09AABCS3480N5ZS', readOnly: true },
      { name: 'nature_payment', label: 'Nature of Payment', type: 'textarea', span: 12,
        default: 'Payment towards Salary for the month MMM-YYYY of ____ BSEs. BSE-wise Details enclosed.' },
    ] },
    { n: 2, title: 'Invoice Details', fields: [
      { name: 'invoice_date', label: 'Invoice Date', type: 'text', span: 3, placeholder: 'DD/MM/YYYY' },
      { name: 'invoice_number', label: 'Invoice Number', type: 'text', span: 3 },
      { name: 'value_service', label: 'Value of service / Items supplied', type: 'number', span: 3, prefix: '₹' },
      { name: 'igst', label: 'IGST @18%', type: 'computed', prefix: '₹', span: 3,
        formula: (v) => (isNaN(num(v.value_service)) ? '' : +(num(v.value_service) * 0.18).toFixed(2)) },
      { name: 'total_amount', label: 'Total amount', type: 'computed', prefix: '₹', span: 3,
        formula: (v) => (isNaN(num(v.value_service)) ? '' : +(num(v.value_service) * 1.18).toFixed(2)) },
    ] },
    { n: 3, title: 'BSE Salary Details', fields: [
      { name: 'ia_name', label: 'IA Name', type: 'text', span: 4 },
      { name: 'bse_name', label: 'BSE Name', type: 'text', span: 4 },
      { name: 'salary_month', label: 'Month for which salary is claimed', type: 'text', span: 4, placeholder: 'MMM-YYYY' },
      { name: 'monthly_salary', label: 'Monthly Salary of BSE', type: 'number', span: 3, prefix: '₹' },
      { name: 'salary_days', label: 'No. of days salary is paid', type: 'number', span: 3 },
      { name: 'additional_amount', label: 'Any additional amount to BSE', type: 'number', span: 3, prefix: '₹' },
      { name: 'additional_reason', label: 'Reason for such payment', type: 'text', span: 3 },
      { name: 'payment_bse', label: 'Payment claimed for BSE', type: 'computed', prefix: '₹', span: 4,
        formula: (v) => {
          const s = num(v.monthly_salary), d = num(v.salary_days), add = num(v.additional_amount) || 0
          if (isNaN(s) || isNaN(d)) return isNaN(add) ? '' : add
          return Math.round((s * d) / 30) + add
        } },
    ] },
  ],
}

// ── Disbursement Note — CAPEX (GT — CAPEX purchase voucher) ─────────────────
const igstField = { name: 'igst', label: 'IGST @18%', type: 'computed', prefix: '₹', span: 3,
  formula: (v) => (isNaN(num(v.value_service)) ? '' : +(num(v.value_service) * 0.18).toFixed(2)) }
const totalField = { name: 'total_amount', label: 'Total amount', type: 'computed', prefix: '₹', span: 3,
  formula: (v) => (isNaN(num(v.value_service)) ? '' : +(num(v.value_service) * 1.18).toFixed(2)) }

export const capexSchema = {
  key: 'capex-note',
  sections: [
    { n: 1, title: 'Industry Association', fields: [
      { name: 'ia_name', label: 'Industry Association Name', type: 'text', span: 8 },
      { name: 'ia_gstin', label: 'GSTIN of IA', type: 'text', span: 4 },
      { name: 'ia_gstin_na_reason', label: 'If GSTIN not applicable — reason', type: 'text', span: 8 },
      { name: 'sidbi_gstin', label: 'GSTIN of SIDBI', type: 'text', span: 4, default: '09AABCS3480N5ZS', readOnly: true },
    ] },
    { n: 2, title: 'Nature of Payment', fields: [
      { name: 'nature_payment', label: 'Nature of Payment', type: 'textarea', span: 12,
        default: 'Payment towards CAPEX purchase.\n\nIA has been sanctioned Rs.____/- towards the purchase of ____. Out of this Rs.____/- has already been disbursed towards the purchase of ____. The present disbursement is of Rs.____/- towards the purchase of ____.' },
    ] },
    { n: 3, title: 'Invoice Details', fields: [
      { name: 'invoice_date', label: 'Invoice Date', type: 'text', span: 3, placeholder: 'DD/MM/YYYY' },
      { name: 'invoice_number', label: 'Invoice Number', type: 'text', span: 3 },
      { name: 'value_service', label: 'Value of service / Items supplied', type: 'number', span: 3, prefix: '₹' },
      igstField,
      totalField,
    ] },
    { n: 4, title: 'Disbursement Decision', fields: [
      { name: 'tds', label: 'Applicability of TDS', type: 'yesno', span: 4 },
      { name: 'tds_na_reason', label: 'If TDS not applicable — reason', type: 'text', span: 8 },
      { name: 'amount_recommended', label: 'Amount Recommended for Disbursement', type: 'number', span: 4, prefix: '₹' },
      { name: 'account_code', label: 'Account Code payment to be made', type: 'text', span: 4, default: 'EX1909010', readOnly: true },
      { name: 'gt_comments_capex', label: 'Field Manager Comments on CAPEX Verification in IA premises', type: 'textarea', span: 12 },
      { name: 'compliance', label: 'Compliance of Pre-disbursement Terms & conditions', type: 'yesno', span: 5 },
      { name: 'recommendation', label: 'Recommendation', type: 'textarea', span: 12 },
    ] },
  ],
}

// ── Appraisal (SIDBI SDE, second level — full 15-point) ─────────────────────
// Turn every editable input field in a section list required.
// Skips subheadings, computed fields (derived), any field already flagged
// `readOnly` — those are autofetched and users can't fill them, so requiring
// them would only surface false positives when seed data is thin — and any
// field explicitly marked `optional`.
const nonNegative = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return 'Enter a valid amount'
  return n < 0 ? 'Cannot be negative' : ''
}

function requireAllInputs(sections) {
  return sections.map((sec) => ({
    ...sec,
    // `disclaimer` / `coordinates_capture` render no user input and therefore
    // must NOT be forced-required — otherwise the appraisal submit gets stuck
    // on an invisible "required" for the Annexure V/VI legal notes and the
    // GT user sees a "Please fix the highlighted fields" toast with nothing
    // to fix. Bug surfaced after UAT 2026-09-28 added the two disclaimers.
    fields: sec.fields.map((f) =>
      ['subheading', 'computed', 'disclaimer', 'coordinates_capture'].includes(f.type) || f.readOnly || f.optional
        ? f
        : { ...f, required: true },
    ),
  }))
}

export const appraisalSchema = {
  key: 'appraisal',
  sections: requireAllInputs([
    ...identity,
    { n: 4, title: 'Comments on Due Diligence', fields: [
      { name: '_dd_ia', label: 'Due Diligence of IA', type: 'subheading', span: 12 },
      { name: '_dd_ia_cibil', label: 'CIBIL — IA', type: 'subheading', span: 12 },
      // UAT 2026-10-03 — CIBIL Reference No. and Ranking fields allow
      // up to 100 chars (defaults for free-text were 500; client wants
      // tighter here but longer than the earlier short-cap behaviour).
      { name: 'cibil_ref_no', label: 'CIBIL Report Reference No.', type: 'text', span: 6, min: 1, max: 100 },
      { name: 'cibil_date', label: 'CIBIL Report Date', type: 'date', span: 3, help: 'Must be after In-Principle creation', maxDate: 'today', validate: afterIaCreation },
      // Ranking is typically a short grade string ("A+", "B", "AAA") but
      // the client wants headroom for descriptive forms — allow up to 100.
      { name: 'cibil_ranking', label: 'Ranking (per CCR)', type: 'text', span: 3, min: 1, max: 100 },
      { name: 'cibil_remarks', label: 'CIBIL Remarks', type: 'textarea', span: 12 },

      { name: '_dd_ia_darpan', label: 'NGO Darpan', type: 'subheading', span: 12 },
      // NGO Darpan numbers are short alphanumeric IDs — override the
      // FormRenderer default 3-char minimum + 500-char maximum.
      { name: 'ngo_darpan_no', label: 'NGO Darpan Number', type: 'text', span: 6, min: 1 },
      { name: 'ngo_darpan_file', label: 'NGO Darpan copy (upload)', type: 'file', span: 6 },

      { name: '_dd_ia_nabard', label: 'NABARD Blacklist', type: 'subheading', span: 12 },
      { name: 'nabard_blacklisted', label: 'NABARD Blacklisted?', type: 'yesno', span: 6 },
      { name: 'nabard_blacklist_file', label: 'Blacklist document (upload)', type: 'file', span: 6,
        showIf: (v) => v.nabard_blacklisted === 'yes' },

      { name: '_dd_ia_smart', label: 'SMART Report — IA', type: 'subheading', span: 12 },
      { name: 'smart_verified', label: 'SMART Report Available?', type: 'yesno', span: 6 },
      { name: 'smart_ref_no', label: 'SMART Report Reference No.', type: 'text', span: 6, min: 1, max: 100, showIf: (v) => v.smart_verified === 'yes' },
      { name: 'smart_date', label: 'SMART Report Date', type: 'date', span: 6, help: 'Must be after In-Principle creation', showIf: (v) => v.smart_verified === 'yes', maxDate: 'today', validate: afterIaCreation },
      { name: 'smart_remarks', label: 'SMART Remarks', type: 'textarea', span: 12, showIf: (v) => v.smart_verified === 'yes' },

      { name: '_dd_ia_web', label: 'Web Search', type: 'subheading', span: 12 },
      { name: 'web_search_verified', label: 'Web Search Verified?', type: 'yesno', span: 6 },
      { name: 'web_search_document', label: 'Web Search Document (upload)', type: 'file', span: 6, showIf: (v) => v.web_search_verified === 'yes' },

      { name: '_dd_holder', label: 'Comments on Due Diligence of IA Office Holder', type: 'subheading', span: 12 },
      { name: '_dd_holder_cibil', label: 'IA Office Holder — CIBIL', type: 'subheading', span: 12 },
      { name: 'holder_cibil_ref_no', label: 'CIBIL Report Reference No.', type: 'text', span: 6, min: 1, max: 100 },
      { name: 'holder_cibil_date', label: 'CIBIL Report Date', type: 'date', span: 3, help: 'Must be after In-Principle creation', maxDate: 'today', validate: afterIaCreation },
      // CIBIL individual scores are numeric in the range 300–900. Anything
      // outside that band is either a typo or a corporate CMR (which has
      // its own field). Reject letters and out-of-range numbers.
      { name: 'holder_cibil_score', label: 'CIBIL Score', type: 'number', span: 3,
        placeholder: '300–900',
        validate: (v) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n)) return 'Enter a valid number'
          if (n < 300 || n > 900) return 'CIBIL Score must be between 300 and 900'
          return ''
        } },
      { name: 'holder_cibil_remarks', label: 'CIBIL Remarks', type: 'textarea', span: 12 },
      { name: 'holder_cibil_file', label: 'CIBIL Report (upload)', type: 'file', span: 12 },

      { name: '_dd_holder_smart', label: 'IA Office Holder — SMART', type: 'subheading', span: 12 },
      { name: 'holder_smart_verified', label: 'SMART Report Available?', type: 'yesno', span: 6 },
      { name: 'holder_smart_date', label: 'SMART Report Date', type: 'date', span: 6, help: 'Must be after In-Principle creation', showIf: (v) => v.holder_smart_verified === 'yes', maxDate: 'today', validate: afterIaCreation },
      { name: 'holder_smart_remarks', label: 'SMART Remarks', type: 'textarea', span: 12, showIf: (v) => v.holder_smart_verified === 'yes' },

      { name: '_dd_owner', label: 'Comments on Due Diligence of IA Beneficial Owner/s', type: 'subheading', span: 12 },
      { name: '_dd_owner_cibil', label: 'IA Beneficial Owner/s — CIBIL (extant KYC policy)', type: 'subheading', span: 12 },
      { name: 'owner_cibil_ref_no', label: 'CIBIL Report Reference No.', type: 'text', span: 6, min: 1, max: 100 },
      { name: 'owner_cibil_date', label: 'CIBIL Report Date', type: 'date', span: 3, help: 'Must be after In-Principle creation', maxDate: 'today', validate: afterIaCreation },
      // Ranking/score is a short grade string — see cibil_ranking above.
      { name: 'owner_cibil_ranking', label: 'Ranking / Score', type: 'text', span: 3, min: 1, max: 100 },
      { name: 'owner_cibil_remarks', label: 'CIBIL Remarks', type: 'textarea', span: 12 },
      { name: 'owner_cibil_file', label: 'CIBIL Report (upload)', type: 'file', span: 12 },

      { name: '_dd_owner_smart', label: 'IA Beneficial Owner/s — SMART', type: 'subheading', span: 12 },
      { name: 'owner_smart_verified', label: 'SMART Report Available?', type: 'yesno', span: 6 },
      { name: 'owner_smart_date', label: 'SMART Report Date', type: 'date', span: 6, help: 'Must be after In-Principle creation', showIf: (v) => v.owner_smart_verified === 'yes', maxDate: 'today', validate: afterIaCreation },
      { name: 'owner_smart_remarks', label: 'SMART Remarks', type: 'textarea', span: 12, showIf: (v) => v.owner_smart_verified === 'yes' },
    ] },
    { n: 5, title: 'Nearest SIDBI Branch Office', desc: 'Autofetched from In-Principle registration — modifiable', fields: [
      { name: 'sidbi_branch', label: 'Nearest SIDBI Branch Office', type: 'text', span: 6 },
    ] },
    { n: 6, title: 'Cluster / District Details', desc: 'Autofetched from In-Principle registration — modifiable', fields: [
      { name: 'cluster_mapped', label: 'Mapped with an identified cluster?', type: 'yesno', span: 3 },
      // Only surfaces (and only counts as required) when cluster_mapped === 'yes'.
      // Without the showIf, `requireAllInputs` above would keep the field
      // visible and blocking save even after the user answered "No".
      { name: 'cluster_which', label: 'If yes, which cluster', type: 'text', span: 5,
        showIf: (v) => v.cluster_mapped === 'yes' },
      { name: 'district_mapped', label: 'Mapped with an important district?', type: 'yesno', span: 4 },
      { name: 'msme_count', label: 'MSMEs (without traders) in district', type: 'number', span: 4 },
    ] },
    { n: 7, title: 'Existing Infra Details', desc: 'Autofetched and modifiable', fields: [
      { name: 'members_gt200', label: 'Active members more than 200?', type: 'radio', options: ['Yes', 'No'], span: 6 },
      { name: 'active_members', label: 'No. of active members in IA', type: 'number', span: 3 },
      { name: 'members_justification', label: 'Justification if active member base is less than 200', type: 'textarea', span: 12,
        showIf: (v) => v.members_gt200 === 'No' },
      { name: 'own_building', label: 'Building of IA available?', type: 'yesno', span: 4 },
      { name: 'own_building_details', label: 'If yes, details / facilities', type: 'text', span: 8, showIf: (v) => v.own_building === 'yes' },
      { name: 'it_infra', label: 'IT infrastructure (Computer / Printer / Scanner)?', type: 'yesno', span: 4 },
      { name: 'it_infra_details', label: 'If yes, details', type: 'text', span: 8, showIf: (v) => v.it_infra === 'yes' },
      { name: 'secretariat_staff', label: 'Availability of Secretariat Staff?', type: 'yesno', span: 4 },
      { name: 'secretariat_details', label: 'If yes, details', type: 'text', span: 8, showIf: (v) => v.secretariat_staff === 'yes' },
      { name: 'website', label: 'Website availability?', type: 'yesno', span: 4 },
      // Autofetched from In-Principle when the parent flag is Yes — see
      // fromDto below where `website_url` is hydrated off the IA record.
      // Client UAT (2026-09-25 #64): show + modifiable on the L2 too.
      { name: 'website_url', label: 'Website URL', type: 'text', span: 8,
        showIf: (v) => v.website === 'yes',
        placeholder: 'https://example.com',
        pattern: URL_PATTERN,
        help: 'Auto-fetched from In-Principle — editable here.' },
      { name: 'paid_services', label: 'Paid services offered to members?', type: 'yesno', span: 4 },
      { name: 'paid_services_details', label: 'Details of paid services', type: 'text', span: 12, showIf: (v) => v.paid_services === 'yes' },
      { name: 'major_sources_of_income', label: 'Major sources of income', type: 'textarea', span: 12 },
      { name: 'activities_last_year', label: 'List of activities done in the last year', type: 'textarea', span: 12 },
    ] },
    { n: 8, title: 'DIA Specific Details', fields: [
      { name: 'ready_formalization', label: "IA's readiness to undertake the formalization process", type: 'textarea', span: 12, max: 500 },
      { name: 'ready_referral_yn', label: "IA's readiness to enter referral arrangement with SIDBI", type: 'yesno', span: 4 },
      { name: 'ready_referral', label: 'Remarks — referral arrangement', type: 'textarea', span: 8, max: 500 },
      { name: 'ready_bse_yn', label: "IA's readiness to place SIDBI Business Support Executives", type: 'yesno', span: 4 },
      { name: 'ready_bse', label: 'Remarks — placing SIDBI BSE', type: 'textarea', span: 8, max: 500 },
      { name: '_sectors', label: 'Top 3 sectors of the IA members', type: 'subheading', span: 12 },
      // Sector #1 required — client UAT (2026-09-25 #67): sectoral IAs
      // may deal in only one sector, so #2 / #3 stay optional. All the
      // key-problems textareas are optional too (descriptive only).
      // `optional: true` is what tells `requireAllInputs` above to skip
      // these fields when it force-marks the appraisal form's inputs.
      // Sector name fields — override the FormRenderer default 3-char
      // minimum so short codes / numbers ("IT", "1", "R&D") are accepted.
      // UAT 2026-10-02 — sector NAME headings capped at 100 chars (was
      // defaulting to the FormRenderer 500 fallback). The "3 to 5 key
      // problems" descriptions keep the 500-char allowance since they
      // need room for prose.
      { name: 'sector_1', label: 'Sector #1', type: 'text', span: 4, required: true, min: 1, max: 100 },
      { name: 'sector_1_problems', label: 'Sector #1 — 3 to 5 key problems', type: 'textarea', span: 8, max: 500, optional: true },
      { name: 'sector_2', label: 'Sector #2', type: 'text', span: 4, min: 1, max: 100, optional: true },
      { name: 'sector_2_problems', label: 'Sector #2 — 3 to 5 key problems', type: 'textarea', span: 8, max: 500, optional: true },
      { name: 'sector_3', label: 'Sector #3', type: 'text', span: 4, min: 1, max: 100, optional: true },
      { name: 'sector_3_problems', label: 'Sector #3 — 3 to 5 key problems', type: 'textarea', span: 8, max: 500, optional: true },
      { name: 'financing_scope', label: 'Scope for financing — description (50–75 words)', type: 'textarea', span: 8, max: 500 },
      { name: 'financing_scope_crore', label: 'Scope of financing (₹ crore)', type: 'number', span: 4, placeholder: 'e.g. 5',
        validate: (v) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n)) return 'Enter a valid amount'
          if (n < 0) return 'Cannot be negative'
          return ''
        } },
      { name: 'project_location', label: 'Location where the project is being proposed', type: 'textarea', span: 12, max: 500,
        rows: 2, placeholder: 'District(s), block(s), specific villages / MSME clusters where the project will operate.' },
      // Client UAT (2026-09-25 #68): checkboxes → free-text description,
      // mirroring the Stage-2 change. 2000-char cap now matches the
      // backend column (LATEST_CHANGES_FOR_FRONTEND.md §3).
      // Autofetched from the IA record — see fromDto below.
      { name: 'basis_of_selection', label: 'Basis of selection (autofetched from IA)', type: 'textarea', span: 12,
        rows: 2, max: 2000,
        placeholder: 'e.g. active member base > 200; runs regular training programs; maintains an updated member directory…',
        help: 'Autofetched from the IA record — editable here. Up to 2000 characters.' },
      // Grant split — backend keeps `grantProposedSalary` and
      // `grantProposedCapex`, and (2026-09-25) added a third bucket for
      // capacity building. Client caps:
      //   • BSE Salary        — ₹7,20,000
      //   • CAPEX             — ₹2,00,000 (was suggested ₹4,80,000)
      //   • Capacity Building — no per-field cap
      //   • Sum of all three  — must not exceed ₹14,00,000
      // The sum guard is applied on every input so pasting a large amount
      // into any of the three flags the aggregate breach.
      { name: 'grant_proposed_salary', label: 'Grant Proposed — BSE Salary (₹)', type: 'number', prefix: '₹', span: 4,
        help: 'BSE salary allocation. Max ₹7,20,000.',
        validate: (v, values) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n) || n < 0) return 'Enter a valid amount'
          if (n > 720000) return 'Cannot exceed ₹7,20,000'
          return grantSumProblem(values)
        } },
      { name: 'grant_proposed_capex', label: 'Grant Proposed — CAPEX (₹)', type: 'number', prefix: '₹', span: 4,
        help: 'IA sustainability + training budget. Max ₹2,00,000.',
        validate: (v, values) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n) || n < 0) return 'Enter a valid amount'
          if (n > 200000) return 'Cannot exceed ₹2,00,000'
          return grantSumProblem(values)
        } },
      { name: 'grant_proposed_capacity_building', label: 'Grant Proposed — Capacity Building (₹)', type: 'number', prefix: '₹', span: 4,
        help: 'Additional capacity-building budget. No per-field cap.',
        validate: (v, values) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (!Number.isFinite(n) || n < 0) return 'Enter a valid amount'
          return grantSumProblem(values)
        } },
      // UAT 2026-09-28 §1.c.ii — Grant Details expanded to 4000 chars on L2
      // so HO Maker / Checker can lay out the full sanction narrative.
      { name: 'grant_details', label: 'Grant Details proposed', type: 'textarea', span: 12, rows: 4, max: 4000, help: 'Autofetched — modifiable' },
      { name: 'envisaged_output', label: 'Envisaged Output', type: 'textarea', span: 12, max: 500 },
      { name: 'envisaged_outcome', label: 'Envisaged Outcome', type: 'textarea', span: 12, max: 500 },
      { name: 'envisaged_impact', label: 'Envisaged Impact', type: 'textarea', span: 12, max: 500 },
    ] },
    // Annexures V & VI — nested lists on the appraisal DTO
    // (`annexureVList`, `annexureVIList`); mapping in
    // apis/industryAssociationAppraisals.js. The backend replaces the whole
    // list on every PUT, so rows carry no id client-side. Column names
    // are camelCase to match `toAnnexureVList` / `fromAnnexureVList` /
    // `toAnnexureVIList` / `fromAnnexureVIList` in that adapter.
    // UAT 2026-09-28 §1.c.iii — Annexure V renamed to
    // "Tentative Capacity building program details" with a mandatory
    // disclaimer rendered below the table (italic muted text via the
    // `disclaimer` field type in FormRenderer).
    { n: 9, title: 'Annexure V — Tentative Capacity building program details', desc: 'Item-wise cost of the proposal and the SIDBI support sought against each item.', fields: [
      { name: 'annexure_v', label: 'Cost items', type: 'repeater', serial: true, addLabel: 'Add item',
        totals: ['totalCost', 'sidbiSupport'],
        columns: [
          { name: 'particulars', label: 'Particulars', type: 'text', width: '50%', required: true },
          { name: 'totalCost', label: 'Total Cost (₹)', type: 'number', required: true, validate: nonNegative },
          { name: 'sidbiSupport', label: 'SIDBI Support (₹)', type: 'number', required: true,
            validate: (v, row) => {
              const e = nonNegative(v)
              if (e) return e
              const cost = Number(row.totalCost)
              if (row.totalCost !== '' && row.totalCost != null && Number.isFinite(cost) && Number(v) > cost) {
                return 'Cannot exceed Total Cost'
              }
              return ''
            } },
        ],
        validate: (rows) => {
          if (!Array.isArray(rows) || rows.length === 0) return ''
          const support = rows.reduce((s, r) => s + (Number(r?.sidbiSupport) || 0), 0)
          return support > 1400000 ? 'Total SIDBI support cannot exceed ₹14,00,000' : ''
        } },
      { name: 'annexure_v_note', type: 'disclaimer',
        label: '* The above items are only indicative in nature and cost arrived as per the reasonable market pricing. Based on the specific hardware requirements of the IA as identified by PMA/SDE, need based changes in items / costs may be considered within the overall budget envisaged for such hard interventions per IAs.' },
    ] },
    // UAT 2026-09-28 §1.c.iv — Annexure VI renamed to
    // "Capital Expenditure Details" with its own disclaimer below.
    { n: 10, title: 'Annexure VI — Capital Expenditure Details', desc: 'Items the IA proposes to procure, with the maximum admissible cost.', fields: [
      // Backend schema (verified via OpenAPI 2026-09-27) has ONLY these
      // four columns: indicativeItem, numbers, make, maximumCost.
      // Earlier drafts carried `section`, `sectionNote`, `maximumCostUnit`
      // — none of those exist on the backend DTO (would be silently
      // dropped by Jackson on save and never hydrate on read). Removed.
      { name: 'annexure_vi', label: 'Items', type: 'repeater', serial: true, addLabel: 'Add item',
        // Optional — not every proposal procures equipment.
        optional: true,
        columns: [
          { name: 'indicativeItem', label: 'Indicative item', type: 'text', required: true, placeholder: 'e.g. Desktop computer' },
          { name: 'numbers', label: 'Number', type: 'number', width: 100,
            validate: (v) => (Number.isInteger(Number(v)) && Number(v) >= 1 ? '' : 'Whole number, at least 1') },
          { name: 'make', label: 'Make', type: 'text' },
          { name: 'maximumCost', label: 'Max cost (₹)', type: 'number', validate: nonNegative },
        ] },
      { name: 'annexure_vi_note', type: 'disclaimer',
        label: '* The above items are only indicative in nature and cost arrived as per the reasonable market pricing. Based on the specific hardware requirements of the IA as identified by PMA/SDE/CE. Based on Need Assessment Report, need based changes in items / costs may be considered within the overall budget envisaged for such hard interventions per IAs. The Payment will be made on actual basis on submission of invoices.' },
    ] },
    { n: 11, title: 'Terms of Assistance', desc: 'List each term or condition of assistance separately.', fields: [
      // One text box per term — maps 1:1 to `termsAndConditions`
      // (List<String>) on the appraisal DTO.
      { name: 'terms', label: 'Terms of assistance including disbursement pattern and conditions', type: 'repeater',
        serial: true, addLabel: 'Add term',
        columns: [
          { name: 'term', label: 'Term', type: 'textarea', required: true,
            placeholder: 'e.g. First tranche released on signing of the agreement' },
        ] },
      // Cluster Expert comments specifically on the Terms of Assistance.
      // Editable only by CLUSTER_EXPERT; every other role sees it read-only.
      // Optional — the mandatory contribution is the remarks field in the
      // Cluster Expert Comments section.
      { name: 'cluster_expert_terms_comments', label: "Cluster Expert's comments on the Terms of Assistance", type: 'textarea', span: 12, rows: 3, ceOnly: true, optional: true },
    ] },
    { n: 12, title: 'Cluster Expert Comments', desc: 'Filled by the Cluster Expert before final SDE approval.', fields: [
      // Mandatory for the Cluster Expert — it is the one thing that role is
      // asked to contribute. `required` is safe to keep on the shared schema
      // because GT/SDE variants filter this whole section out (see
      // `schemaFor` in AppraisalForm).
      // 2000-char cap per client UAT (2026-09-25 #74) — overrides the
      // 500-char default the FormRenderer applies to free text.
      { name: 'cluster_expert_comments', label: "Cluster Expert's remarks on the proposal", type: 'textarea', span: 12, rows: 4, required: true, max: 2000 },
    ] },
    { n: 13, title: 'Budget', fields: [
      // Backend stores this as a LocalDate; we key each option on the
      // April-1 start-date so it round-trips cleanly.
      { name: 'financial_year', label: 'Financial Year', type: 'select', span: 3,
        options: [
          { value: '2023-04-01', label: 'FY 2023-24' },
          { value: '2024-04-01', label: 'FY 2024-25' },
          { value: '2025-04-01', label: 'FY 2025-26' },
          { value: '2026-04-01', label: 'FY 2026-27' },
          { value: '2027-04-01', label: 'FY 2027-28' },
          { value: '2028-04-01', label: 'FY 2028-29' },
        ] },
      { name: 'budget_allocated', label: 'Budget allocated (₹)', type: 'number', prefix: '₹', span: 3,
        validate: (v) => (v === '' || v == null ? '' : (Number(v) < 0 ? 'Cannot be negative.' : '')) },
      { name: 'budget_utilized', label: 'Utilization so far (₹)', type: 'number', prefix: '₹', span: 3,
        validate: (v, values) => {
          if (v === '' || v == null) return ''
          const n = Number(v)
          if (n < 0) return 'Cannot be negative.'
          const alloc = Number(values?.budget_allocated) || 0
          if (n > alloc) return 'Utilization cannot exceed the allocated budget.'
          return ''
        } },
      { name: 'budget_available', label: 'Available Budget (₹)', type: 'computed', prefix: '₹', span: 3,
        // Available budget = allocated − utilised, floored at zero. Even
        // if some future data-entry mistake sneaks utilisation > alloc
        // past validation, we don't want to paint a negative number.
        formula: (v) => {
          const a = Number(v.budget_allocated) || 0
          const u = Number(v.budget_utilized) || 0
          return Math.max(0, a - u)
        } },
    ] },
    { n: 14, title: 'Delegation of Power', fields: [
      { name: 'dop_date', label: 'DoP date (as per extant PDIV DoP)', type: 'date', span: 6, maxDate: 'today' },
      // UAT 2026-09-28 §1.c.vii — free-text reference note capped at 500 chars.
      { name: 'dop_reference', label: 'DoP Reference', type: 'textarea', span: 12, rows: 2, max: 500,
        placeholder: 'e.g. Extant PDIV DoP dated 12-Aug-2025, para 4.3 (a)',
        help: 'Reference to the extant PDIV DoP under which this proposal is being placed.' },
    ] },
    { n: 15, title: 'Recommendation', fields: [
      { name: 'recommendation', label: 'Recommendation', type: 'radio', options: ['Recommended', 'Not Recommended'], span: 6, required: true },
      { name: 'recommendation_remarks', label: 'Remarks', type: 'textarea', span: 12 },
    ] },
    // NOTE: Panel Approval Letter is NOT part of the appraisal form.
    // HO Checker uploads it on a dedicated post-approval screen — see
    // `HoCheckerPanelLetterUpload` rendered by AppraisalTab when the
    // IA is at DETAILED_APPRAISAL_APPROVAL_BY_HO_CHECKER.
  ]),
}
