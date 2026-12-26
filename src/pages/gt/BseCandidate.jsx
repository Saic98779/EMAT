import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Box, Typography, Button, Snackbar, Alert, Chip, Paper, CircularProgress } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import EastIcon from '@mui/icons-material/East'
import FormRenderer, { fieldError } from '../../components/FormRenderer'
import { employmentStatusesFor, makeBseCandidateSchema } from '../../formSchemas'
import { createBseRecommendation, todayIso } from '../../apis/bseRecommendations'
import { uploadFilesBatch } from '../../apis/files'
import { encodeFilename } from '../../fileFieldLabels'
import { useData } from '../../store'
import { useBseEligibleIAs } from '../../components/useBseEligibleIAs'
import {
  usePincodeDistricts, usePincodeStates,
  useVendors, useVendorsDropdown,
} from '../../queries'

// Every File instance picked across all file-typed fields, tagged with the
// field name so DocUpload can later show which slot each file came from.
function collectFiles(values) {
  const out = []
  for (const [name, v] of Object.entries(values)) {
    if (!Array.isArray(v)) continue
    for (const item of v) if (item instanceof File) out.push({ file: item, slug: name })
  }
  return out
}

// First unmet requirement (missing required field or a validation error), if any.
function firstProblem(schema, values) {
  for (const sec of schema.sections) {
    for (const f of sec.fields) {
      if (f.showIf && !f.showIf(values)) continue
      const v = values[f.name]
      const filled = Array.isArray(v) ? v.length > 0 : v != null && v !== ''
      if (f.required && !filled) return `${sec.title}: “${f.label}” is required`
      const err = fieldError(f, v, values)
      if (err) return `${sec.title}: ${f.label} — ${err}`
    }
  }
  return null
}

export default function BseCandidate() {
  const navigate = useNavigate()
  const { addBseCandidate } = useData()
  const [values, setValues] = useState({})
  const [toast, setToast] = useState({ severity: '', msg: '' })
  const [busy, setBusy] = useState(false)
  const [showAllErrors, setShowAllErrors] = useState(false)
  const setValue = useCallback((name, v) => setValues((p) => {
    // Cascade: clear the dependent district whenever state changes so
    // a stale district (from the old state's list) doesn't ride the
    // submit if the user hasn't re-picked yet.
    if (name === 'state' && p.state !== v) return { ...p, state: v, district: '' }
    // Keep Employment Status in step with Prior Experience: drop a value the
    // dropdown no longer offers, and fill it in when only one is left.
    if (name === 'experience_status') {
      const allowed = employmentStatusesFor(v)
      const kept = allowed.includes(p.employment_status) ? p.employment_status : ''
      return { ...p, experience_status: v, employment_status: allowed.length === 1 ? allowed[0] : kept }
    }
    return { ...p, [name]: v }
  }), [])

  // IAs past In-Principle (L1) approval — see useBseEligibleIAs.
  const { data: approvedIAs } = useBseEligibleIAs()

  // "Offer Letter Vendor" dropdown — sourced from GET /vendor/dropdown
  // (2026-12-07 switch). Response rows are `{ id, vendorId, vendorName }`;
  // `id` is the backend vendor PK (auto-decrypted by the response walker),
  // `vendorName` is the display label. The picked value stores the vendor
  // PK directly — no user lookup involved on the picker side.
  //
  // We still need the MPA user's `userId` for the BSE recommendation
  // payload, so we fetch the full vendor directory in parallel and resolve
  // the linked `vendor.userId` at submit time. Backend 2026-12-06 wants
  // both `vendorId` AND `userId` on CreateBseRecommendationRequest.
  const vendorsQ = useVendorsDropdown()
  const vendorOptions = useMemo(
    () => (vendorsQ.data || []).map((v) => ({ value: String(v.id), label: v.vendorName || `Vendor #${v.id}` })),
    [vendorsQ.data],
  )
  const vendorsDirQ = useVendors()

  // State / district picker options — backed by the /pincodes master
  // (client UAT 2026-09-28). One call each, cached forever. District
  // list refetches when state changes; the cascade in setValue below
  // clears district when state flips so a stale value can't slip
  // through.
  const statesQ = usePincodeStates()
  const districtsQ = usePincodeDistricts(values.state)
  // Content-based memoisation — a React Query refetch that returns the
  // same list still hands us a fresh array reference, and that fresh
  // reference would cascade into `schema` regeneration → SectionCard
  // re-render → MUI Select occasionally losing an in-flight click on
  // the IA dropdown. Comparing the joined content keeps `stateOptions`
  // / `districtOptions` reference-stable across refetches with identical
  // data, so the schema regenerates only when the actual option set
  // changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stateOptions = useMemo(() => statesQ.data || [], [(statesQ.data || []).join('|')])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const districtOptions = useMemo(() => districtsQ.data || [], [(districtsQ.data || []).join('|')])

  const schema = useMemo(
    // Pass the full `{ id, name }` objects — the schema factory builds
    // its Select options as `{ value: id, label: name }` so duplicate IA
    // names stay individually selectable (see the comment on the
    // ia_name field in makeBseCandidateSchema).
    () => makeBseCandidateSchema(
      approvedIAs,
      vendorOptions,
      { states: stateOptions, districts: districtOptions },
    ),
    [approvedIAs, vendorOptions, stateOptions, districtOptions],
  )

  const submit = async () => {
    if (busy) return
    if (approvedIAs.length === 0) {
      setToast({ severity: 'warning', msg: 'No In-Principle approved IA is available yet. Approve an IA before proposing a BSE.' })
      return
    }
    const problem = firstProblem(schema, values)
    if (problem) {
      setShowAllErrors(true)
      setToast({ severity: 'warning', msg: 'Please fix the highlighted fields.' })
      return
    }

    // `values.ia_name` now carries the IA's registrationId (as string —
    // the select stores option `value`, which we built as `String(ia.id)`
    // in the schema factory). Resolve the wrapped IA record for the name
    // + downstream reference.
    const ia = approvedIAs.find((i) => String(i.id) === String(values.ia_name))
    if (!ia?.id) {
      setToast({ severity: 'error', msg: 'Selected IA is missing a registration reference. Refresh and try again.' })
      return
    }

    // Backend 2026-12-07 — `values.vendor_uuid` now carries the vendor PK
    // from GET /vendor/dropdown. Look up the full vendor record (fetched in
    // parallel via useVendors) to extract the MPA user's `userId`, which
    // the BSE recommendation payload also requires.
    const vendor = (vendorsDirQ.data || []).find(
      (vv) => String(vv?.id ?? vv?.raw?.id ?? '') === String(values.vendor_uuid),
    )
    if (!vendor?.id) {
      setToast({ severity: 'error', msg: 'Could not resolve the selected vendor. Refresh and try again.' })
      return
    }
    // Overlay the resolved userId on the form values so toPayload can read
    // it from `v.vendor_uuid` (which it currently treats as userId). This
    // keeps the adapter signature stable while the UI picks by vendor.
    const valuesForPayload = {
      ...values,
      vendor_uuid: vendor.userId,
      // Date of submission, not of opening the form.
      recommendation_date: todayIso(),
    }

    setBusy(true)
    try {
      const created = await createBseRecommendation(valuesForPayload, ia.id, vendor.id)
      const bseId = created?.id

      // Upload every picked file (resume, salary proof, resignation letter,
      // CV, etc.) in a single batch keyed by the new BSE record's id.
      // Filenames are slug-prefixed with the field name so DocUpload can
      // decode them into "Salary proof · payslip.pdf" style chips later.
      const files = collectFiles(values)
      if (bseId && files.length) {
        try {
          const tagged = files.map(({ file, slug }) => encodeFilename(file, slug))
          await uploadFilesBatch(bseId, 'bse', bseId, tagged)
        } catch (fileErr) {
          setToast({
            severity: 'warning',
            msg: `Candidate saved, but file upload failed (${fileErr.message || 'unknown error'}). Retry from the candidate page.`,
          })
          addBseCandidate(values)
          const nextPath = bseId ? `/gt/team/${bseId}` : '/gt/team'
          setTimeout(() => navigate(nextPath), 1500)
          return
        }
      }

      // Keep the local store in sync so the BSE Team page reflects the new candidate.
      addBseCandidate(values)
      setToast({
        severity: 'success',
        msg: files.length
          ? `${values.bse_name || 'Candidate'} proposed — ${files.length} file${files.length === 1 ? '' : 's'} uploaded.`
          : `${values.bse_name || 'Candidate'} proposed for ${ia.name || 'IA'}.`,
      })
      const nextPath = bseId ? `/gt/team/${bseId}` : '/gt/team'
      setTimeout(() => navigate(nextPath), 1100)
    } catch (err) {
      setToast({ severity: 'error', msg: err.message || 'Failed to submit. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Box sx={{ maxWidth: 940, mx: 'auto', pb: 9 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/gt/team')} sx={{ mb: 2 }}>BSE Team</Button>
      <Box textAlign="center" mb={3}>
        <Chip label="BSE Onboarding · Candidate Proposal" sx={{ bgcolor: 'primary.light', color: 'primary.dark', mb: 1.5, fontWeight: 700 }} />
        <Typography variant="h4">Propose a BSE Candidate</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5, maxWidth: 640, mx: 'auto' }}>
          To be filled by Field Manager. Captures candidate profile, salary expectations, documents and your recommendation for the selected Industry Association.
        </Typography>
      </Box>

      <FormRenderer schema={schema} accent="primary" values={values} setValue={setValue} showAllErrors={showAllErrors} />

      <Paper elevation={3} sx={{ position: 'sticky', bottom: 16, mt: 3, p: 1.5, borderRadius: 3, display: 'flex', justifyContent: 'flex-end', gap: 1.5 }}>
        <Button color="inherit" onClick={() => navigate('/gt/team')} disabled={busy}>Cancel</Button>
        <Button
          variant="contained"
          endIcon={busy ? <CircularProgress size={16} color="inherit" /> : <EastIcon />}
          onClick={submit}
          disabled={busy}
        >
          {busy ? 'Submitting…' : 'Submit Proposal'}
        </Button>
      </Paper>

      <Snackbar
        open={!!toast.msg}
        autoHideDuration={7000}
        onClose={() => setToast({ severity: '', msg: '' })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={toast.severity || 'info'} variant="filled" onClose={() => setToast({ severity: '', msg: '' })}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </Box>
  )
}
