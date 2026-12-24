import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box, Card, CardContent, Grid, Stack, Typography, Button, Snackbar, Alert,
  Paper, CircularProgress, TextField, MenuItem, InputAdornment, Divider,
  IconButton, Tooltip, Table, TableBody, TableCell, TableHead, TableRow,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SendIcon from '@mui/icons-material/Send'
import AddIcon from '@mui/icons-material/Add'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined'
import { PageHeader } from '../../components/shared'
import { CapexStageChip, StoredFile, formatDate, formatMoney } from '../../components/CapexReview'
import ViewFileButton from '../../components/ViewFileButton'
import {
  CAPEX_FILE_STAGE, LETTER_PREFIX, capexDeskOf, isLetter, toFormValues,
} from '../../apis/disbursementCapex'
import { uploadFile, viewLocalFile } from '../../apis/files'
import {
  useCreateDisbursementCapex, useDisbursementCapex, useMoveCapex, useUpdateDisbursementCapex,
  useDisbursementCapexByRegistration, useBseMyIndustryAssociations,
  useDisbursementCapexDisbursedTillDate,
  useAppraisalGrantProposal,
} from '../../queries'

// BSE workspace — Reimbursement of CAPEX to IA.
//
// Backend:
//   GET  /disbursement-capex                         → enumerate IAs for dropdown
//   GET  /disbursement-capex/registration/{regUuid}  → autofill for picked IA
//   POST /disbursement-capex                         → create new note
//   PUT  /disbursement-capex/{id}                    → file names, corrections
//   PATCH /disbursement-capex/{id}/stage             → (re)submit to Field Manager
//
// Files need the note's id, so submitting is: save the note, upload, save the
// file names, then move the note to the Field Manager.
//
// The `registration/{regUuid}` endpoint is the "right" source for autofills
// — it returns the CAPEX state for one IA. Two known backend quirks we
// handle defensively:
//   1. Swagger types it as a single `DisbursementCapexResponse`, but the
//      handler will actually return multiple rows once an IA has 2+ notes
//      (currently 500s in that case — noted for backend). We coerce
//      whichever shape comes back.
//   2. On error / 500, we fall back to filtering the shared list so a
//      broken by-registration call doesn't kill the form.
//
// Downstream review fields (`gtCapexVerificationComments`,
// `amountRecommendedForDisbursement`, `accountCode`, `recommendation`) are
// NOT captured here — GT + SDE populate them via PUT on their own screens.
//
// GSTIN of SIDBI + Account Code are frontend-enforced constants.

const SIDBI_GSTIN = '09AABCS3480N5ZS'
const DEFAULT_ACCOUNT_CODE = 'EX1909010'
const FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp'

// Nature-of-payment template — displayed for user convenience only; there's
// no `natureOfPayment` column on the CAPEX request, so we don't send it.
//
// 2026-12-07 — `iaName` is substituted so the BSE doesn't have to retype
// the IA name that's already shown at the top of the form (autofilled from
// their login mapping).
function natureOfPaymentTemplate({ sanctioned, disbursed, currentAmount, items, iaName }) {
  const s = fmt(sanctioned)
  const d = fmt(disbursed)
  const c = fmt(currentAmount)
  const it = items?.trim() || '___'
  const ia = iaName?.trim() || 'the IA'
  return `Payment towards CAPEX purchase.

${ia} has been sanctioned Rs.${s}/- towards the purchase of ${it}. Out of this Rs.${d}/- has already been disbursed. The present disbursement is of Rs.${c}/- towards the purchase of ${it}.`
}

export default function BseCapexReimbursement() {
  const navigate = useNavigate()
  const capexQ = useDisbursementCapex()
  const create = useCreateDisbursementCapex()
  const update = useUpdateDisbursementCapex()
  const move = useMoveCapex()

  // 2026-12-07 — IA is resolved from the logged-in BSE's own mapping
  // (via /bse-recommendations/my-industry-associations), matching the
  // Capacity Building form. A BSE only ever raises a CAPEX note against
  // the IA they're mapped to, so there's no reason to show a picker.
  //   • exactly 1 mapping → auto-select + show as read-only autofilled
  //   • >1 mappings      → fall back to a picker across the mapped set
  //   • 0 mappings       → empty-state copy
  const myIasQ = useBseMyIndustryAssociations()
  const myIas = useMemo(() => {
    const rows = myIasQ.data || []
    return rows
      .map((row) => {
        const reg = row?.registration || {}
        const app = row?.appraisal || {}
        if (reg.id == null) return null
        return {
          id: reg.id,
          name: reg.industryAssociationName || `IA #${reg.id}`,
          // Sanctioned-amount source for this form — the CAPEX *split* of
          // the IA's grant from the appraisal. Mirrors the pattern the
          // Capacity Building form uses (which reads
          // `grantProposedCapacityBuilding`). Null until an SDE/HO fills
          // in the appraisal split; when null the prefill effect falls
          // back to the latest prior CAPEX note's figure.
          grantProposedCapex: app.grantProposedCapex ?? null,
          raw: row,
        }
      })
      .filter(Boolean)
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
  }, [myIasQ.data])
  const iaOptions = useMemo(
    () => myIas.map((r) => ({ value: r.id, label: r.name })),
    [myIas],
  )
  const loginIa = myIas.length === 1 ? myIas[0] : null

  const [v, setV] = useState({
    registrationId: '',
    gstinIa: '',
    gstinNotApplicable: false,
    gstinNotApplicableReason: '',
    sanctionedAmount: '',
    disbursedTillDate: '',
    // 2026-12-07 — single flat invoice fields replaced with an invoices[]
    // array (matching the Capacity Building form). A CAPEX note can carry
    // several invoices for one disbursement claim; each row keeps its own
    // date / number / items / value. Seed with one blank row so the UI
    // always shows something.
    invoices: [EMPTY_CAPEX_INVOICE()],
    tdsApplicable: '',
    tdsNotApplicableReason: '',
    preDisbursementCompliance: '',
    // Files: `stored` are names already on the server, the rest are picked
    // but not uploaded yet. Invoice copies live on each invoice row.
    storedPhotos: [],
    photos: [],
    storedLetter: '',
    letter: null,
  })
  const [toast, setToast] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  // The note being corrected. Also set once a new note is saved, so a retry
  // after a failed upload updates that note instead of raising a second one.
  const [note, setNote] = useState(null)

  // Invoice row helpers — mirror the Capacity Building form.
  const addInvoice = useCallback(() => {
    setV((prev) => ({ ...prev, invoices: [...(prev.invoices || []), EMPTY_CAPEX_INVOICE()] }))
  }, [])
  const removeInvoice = useCallback((idx) => {
    setV((prev) => {
      const next = (prev.invoices || []).filter((_, i) => i !== idx)
      return { ...prev, invoices: next.length ? next : [EMPTY_CAPEX_INVOICE()] }
    })
  }, [])
  const setInvoice = useCallback((idx, field, value) => {
    setV((prev) => {
      const list = [...(prev.invoices || [])]
      if (!list[idx]) return prev
      list[idx] = { ...list[idx], [field]: value }
      return { ...prev, invoices: list }
    })
  }, [])

  // Adopt the single resolved IA once `/my-industry-associations` returns.
  // Preserves any in-flight picker choice (>1-mapping case).
  useEffect(() => {
    if (!loginIa) return
    setV((prev) => (prev.registrationId ? prev : { ...prev, registrationId: loginIa.id }))
  }, [loginIa])

  // Ask the backend directly for this IA's CAPEX state. `enabled` gates
  // the fetch on having a picked IA. If this endpoint errors (e.g. the
  // current backend 500 when the IA has 2+ notes), we fall back to
  // filtering the full list so the form still works.
  const iaCapexQ = useDisbursementCapexByRegistration(v.registrationId)
  // 2026-12-08 — dedicated running-total endpoint
  //   GET /disbursement-capex/registration/{registrationId}/disbursed-till-date
  // is the authoritative source for Row 5 "Disbursed till Date" now that
  // the backend dropped the column from the CAPEX DTO. Returns a bare
  // number (0 when no disbursement has happened yet). The hook's response
  // overrides whatever the `priorSummary` fallback produces.
  const disbursedTillDateQ = useDisbursementCapexDisbursedTillDate(v.registrationId)
  // 2026-12-08 — dedicated grant-split endpoint (same one the CB form
  // uses). We read `grantProposedCapex` out of it and overlay the
  // sanctioned-amount field. Returns null on IAs with no appraisal yet;
  // form falls back to the main prefill's appraisal snapshot + prior-note
  // chain in that case.
  const grantProposalQ = useAppraisalGrantProposal(v.registrationId)
  const priorNotes = useMemo(() => {
    if (!v.registrationId) return []
    // Prefer the dedicated endpoint's response — coerce single-object to
    // list. Fall back to the shared list on error.
    if (iaCapexQ.error) {
      return (capexQ.data || []).filter((r) => r?.registrationId === v.registrationId)
    }
    const d = iaCapexQ.data
    if (!d) return []
    return Array.isArray(d) ? d : [d]
  }, [iaCapexQ.data, iaCapexQ.error, capexQ.data, v.registrationId])
  // The by-registration endpoint can return only one note, so the BSE's own
  // table reads the full list.
  const myNotes = useMemo(() => {
    const rows = (capexQ.data || []).filter((r) => String(r?.registrationId) === String(v.registrationId))
    return rows.length ? rows : priorNotes
  }, [capexQ.data, priorNotes, v.registrationId])
  const priorSummary = useMemo(() => summarisePriorNotes(priorNotes), [priorNotes])
  const iaLoading = iaCapexQ.isLoading && !iaCapexQ.error

  // Single stable setter — every input reads/writes through this without
  // creating a fresh onChange function per render.
  const set = useCallback((name, value) => {
    setV((prev) => (prev[name] === value ? prev : { ...prev, [name]: value }))
  }, [])

  // Track which registration we've already prefilled from so we don't
  // clobber the user's edits on every render of the shared query.
  const prefilledForRef = useRef(null)

  // On IA change: reset the derived-from-IA fields to blank so the prefill
  // effect below can repopulate them cleanly. Editable typing (invoice
  // date/number, items) is preserved.
  const onIaChange = useCallback((id) => {
    prefilledForRef.current = null
    setV((prev) => ({
      ...prev,
      registrationId: id,
      gstinIa: '',
      gstinNotApplicable: false,
      gstinNotApplicableReason: '',
      sanctionedAmount: '',
      disbursedTillDate: '',
      tdsApplicable: '',
      tdsNotApplicableReason: '',
    }))
  }, [])

  // Prefill once per IA switch, as soon as the by-registration query
  // settles (either resolved with data, or errored so the fallback list
  // filter has taken over).
  //
  // Sanctioned-amount fallthrough (mirrors the Capacity Building form):
  //   1. Latest prior CAPEX note's `sanctionedAmount` — authoritative once
  //      any note exists for this IA.
  //   2. `appraisal.grantProposedCapex` — the CAPEX split of the IA's grant
  //      from the appraisal. Not the top-level `grantProposed` (which
  //      bundles capacity-building + salary too). Null until an SDE/HO
  //      enters the appraisal split; when null the field stays blank for
  //      the BSE to type.
  useEffect(() => {
    if (!v.registrationId) return
    if (iaCapexQ.isLoading) return
    if (prefilledForRef.current === v.registrationId) return

    // sanctionedAmount + disbursedTillDate intentionally not set here —
    // 2026-12-08 they come from dedicated endpoints (grantProposal +
    // /disbursed-till-date), overlaid by the two effects below. Setting
    // them here raced with the overlays and clobbered the authoritative
    // values back to '' when `iaCapexQ` resolved second.

    setV((prev) => ({
      ...prev,
      gstinIa: priorSummary.gstinIa ?? '',
      gstinNotApplicable: priorSummary.gstinNotApplicable ?? false,
      gstinNotApplicableReason: priorSummary.gstinNotApplicableReason ?? '',
      tdsApplicable: priorSummary.tdsApplicable ?? '',
      tdsNotApplicableReason: priorSummary.tdsNotApplicableReason ?? '',
    }))
    prefilledForRef.current = v.registrationId
  }, [v.registrationId, iaCapexQ.isLoading, priorSummary, myIas])

  // Authoritative disbursed-till-date — overlay the dedicated endpoint's
  // number onto state whenever it resolves. Runs independently of the main
  // prefill effect (which fires once per IA switch) so re-fetches /
  // invalidations after a disbursement still refresh the figure.
  useEffect(() => {
    if (!v.registrationId) return
    if (disbursedTillDateQ.isLoading) return
    const next = disbursedTillDateQ.data
    if (next == null) return
    setV((prev) => (prev.disbursedTillDate === next ? prev : { ...prev, disbursedTillDate: next }))
  }, [v.registrationId, disbursedTillDateQ.isLoading, disbursedTillDateQ.data])

  // Authoritative sanctioned amount — overlay `grantProposedCapex` from the
  // grant-proposal endpoint whenever it resolves non-null.
  useEffect(() => {
    if (!v.registrationId) return
    if (grantProposalQ.isLoading) return
    const next = grantProposalQ.data?.grantProposedCapex
    if (next == null) return
    setV((prev) => (prev.sanctionedAmount === next ? prev : { ...prev, sanctionedAmount: next }))
  }, [v.registrationId, grantProposalQ.isLoading, grantProposalQ.data])

  // Per-row IGST + totals plus the grand total that drives Row 2's
  // Disbursement Sought and the Nature-of-Payment preview.
  const invoiceMetrics = useMemo(() => (v.invoices || []).map((r) => {
    const value = num(r?.valueOfServiceItems)
    const igst = value != null ? +(value * 0.18).toFixed(2) : null
    const total = value != null ? +(value * 1.18).toFixed(2) : null
    return { value, igst, total }
  }), [v.invoices])
  const grandTotal = useMemo(
    () => invoiceMetrics.reduce((sum, m) => sum + (m.total || 0), 0),
    [invoiceMetrics],
  )
  const total = grandTotal > 0 ? +grandTotal.toFixed(2) : null
  // Comma-join each invoice's Details-of-Items so the Nature-of-Payment
  // preview shows one combined string instead of only the first row's items.
  const joinedItems = useMemo(
    () => (v.invoices || [])
      .map((r) => String(r?.detailsOfItems || '').trim())
      .filter(Boolean)
      .join(', '),
    [v.invoices],
  )

  const problem = validate(v)

  // Loads a note the Field Manager sent back into the form.
  const startEdit = (dto) => {
    const f = toFormValues(dto)
    setNote(dto)
    setV((prev) => ({
      ...prev,
      invoices: f.invoices.map((i) => ({
        invoiceDate: i.invoiceDate,
        invoiceNumber: i.invoiceNumber,
        detailsOfItems: i.detailsOfItems,
        valueOfServiceItems: i.valueOfServiceItemsSupplied,
        invoiceFile: i.invoiceFile,
        file: null,
      })),
      preDisbursementCompliance: f.preDisbursementCompliance,
      storedPhotos: f.capexItemAttachments.filter((x) => !isLetter(x)),
      photos: [],
      storedLetter: f.capexItemAttachments.find(isLetter) || '',
      letter: null,
    }))
  }

  const submit = async () => {
    if (problem) { setToast({ kind: 'warning', msg: problem }); return }
    setSubmitting(true)
    let saved = note
    try {
      if (!saved) {
        saved = await create.mutateAsync({ ...v, accountCode: DEFAULT_ACCOUNT_CODE, disbursementSought: total })
        if (!saved?.id) throw new Error('The server did not return the new note.')
        setNote(saved)
      }

      const upload = async (file, prefix) => {
        const res = await uploadFile(v.registrationId, CAPEX_FILE_STAGE, saved.id, renamed(file, prefix))
        const name = (Array.isArray(res) ? res[0] : res)?.filename
        if (!name) throw new Error(`Could not upload ${file.name}.`)
        return name
      }

      // Each upload is recorded in the form as it finishes, so a retry only
      // sends the files that are still missing.
      const invoices = []
      for (const [idx, row] of v.invoices.entries()) {
        const invoiceFile = row.file ? await upload(row.file, `Invoice-${idx + 1}_`) : row.invoiceFile
        invoices.push({ ...row, invoiceFile, file: null })
        setInvoice(idx, 'invoiceFile', invoiceFile)
        setInvoice(idx, 'file', null)
      }
      const storedPhotos = [...v.storedPhotos]
      for (const [idx, file] of v.photos.entries()) {
        storedPhotos.push(await upload(file, `CAPEX-Photo-${storedPhotos.length + 1}_`))
        set('storedPhotos', [...storedPhotos])
        set('photos', v.photos.slice(idx + 1))
      }
      const storedLetter = v.letter ? await upload(v.letter, LETTER_PREFIX) : v.storedLetter
      set('storedLetter', storedLetter)
      set('letter', null)

      await update.mutateAsync({
        id: saved.id,
        values: {
          ...toFormValues(saved),
          registrationId: v.registrationId,
          disbursementSought: total,
          preDisbursementCompliance: v.preDisbursementCompliance,
          invoices,
          capexItemAttachments: [...storedPhotos, storedLetter],
        },
      })
      await move.mutateAsync({ id: saved.id, step: 'RAISED' })
      setToast({ kind: 'success', msg: 'CAPEX note submitted. The entry has moved to Field Manager.' })
      // Disbursals page hidden 2026-12-08 (static mock) — return to dashboard.
      setTimeout(() => navigate('/bse'), 1200)
    } catch (e) {
      const why = e?.message || 'Failed to submit CAPEX note.'
      setToast({ kind: 'error', msg: saved ? `${why} The note is saved but not submitted. Press Submit to try again.` : why })
      setSubmitting(false)
    }
  }

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto', pb: 10 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/bse')} sx={{ mb: 2 }}>Back</Button>

      <PageHeader
        title="Disbursement Note Format for Reimbursement of CAPEX to IA"
        subtitle="Raise the CAPEX reimbursement note. Routes to Field Manager → SIDBI SDE → HO Maker → HO Checker."
      />

      <MyNotes rows={myNotes} editingId={note?.id} onEdit={startEdit} disabled={submitting} />

      {note?.stageRemark && (
        <Alert severity="warning" sx={{ mb: 2.5 }}>
          <strong>Sent back by Field Manager:</strong> {note.stageRemark}
        </Alert>
      )}

      <Stack spacing={2.5}>

        <SectionCard n={1} title="Industry Association">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 8 }}>
              {/* Three UI states driven by the /my-industry-associations
                  response:
                    • exactly 1 mapping → read-only autofill (default case)
                    • >1 mappings      → picker across the mapped set
                    • 0 mappings       → empty-state copy + disabled select */}
              {loginIa ? (
                <ReadField
                  label="Industry Association Name"
                  value={loginIa.name}
                  helperText="Autofilled from your BSE mapping"
                />
              ) : (
                <TextField
                  select fullWidth size="small" required
                  label="Industry Association"
                  value={v.registrationId}
                  onChange={(e) => onIaChange(e.target.value)}
                  helperText={
                    myIasQ.isLoading
                      ? 'Resolving your mapped IAs…'
                      : myIasQ.isError
                        ? `Could not load your IA mappings: ${myIasQ.error?.message || 'try again shortly.'}`
                        : iaOptions.length === 0
                          ? 'You are not currently mapped to any IA — ask your SIDBI contact to add you.'
                          : `Pick one of the ${iaOptions.length} IAs you're mapped to.`
                  }
                  disabled={myIasQ.isLoading || iaOptions.length === 0}
                >
                  {iaOptions.length === 0 && !myIasQ.isLoading && (
                    <MenuItem value="" disabled>No IAs mapped to you</MenuItem>
                  )}
                  {iaOptions.map((o) => (
                    <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
                  ))}
                </TextField>
              )}
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField
                fullWidth size="small"
                label="GSTIN of SIDBI"
                value={SIDBI_GSTIN}
                InputProps={{ readOnly: true }}
                helperText="Autofilled"
              />
            </Grid>

            <Grid size={{ xs: 12, md: 6 }}>
              <ReadField
                label="GSTIN of IA"
                value={v.gstinIa}
                helperText="Autofilled from IA record"
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <ReadField
                label="GSTIN Applicability"
                value={
                  v.gstinNotApplicable === true ? 'Not Applicable'
                  : v.gstinNotApplicable === false ? 'Applicable'
                  : null
                }
                helperText="Autofilled from IA record"
              />
            </Grid>
            {v.gstinNotApplicable === true && (
              <Grid size={12}>
                <ReadField
                  label="Reason GSTIN not applicable"
                  value={v.gstinNotApplicableReason}
                  helperText="Autofilled from IA record"
                />
              </Grid>
            )}
          </Grid>
        </SectionCard>

        <SectionCard n={2} title="Grant & Disbursement Totals">
          {v.registrationId && (
            <PriorNotesBanner
              loading={iaLoading}
              summary={priorSummary}
            />
          )}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <ReadMoneyField
                label="Sanctioned Amount"
                value={v.sanctionedAmount}
                helperText="Autofilled from IA record"
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <ReadMoneyField
                label="Disbursed till Date"
                value={v.disbursedTillDate}
                zeroWhenEmpty
                helperText="Autofilled from IA record — 0 means no prior disbursement"
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <ReadMoneyField
                label="Disbursement Sought"
                value={total ?? ''}
                helperText="= Total (Value + IGST)"
              />
            </Grid>
          </Grid>
        </SectionCard>

        <SectionCard n={3} title="Invoice Details">
          <Stack spacing={2}>
            {(v.invoices || []).map((row, idx) => {
              const m = invoiceMetrics[idx] || {}
              return (
                <Box
                  key={idx}
                  sx={{
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 2,
                    p: 2,
                    position: 'relative',
                  }}
                >
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ mb: 1.5 }}
                  >
                    <Typography variant="overline" sx={{ fontWeight: 700, letterSpacing: '0.08em' }}>
                      Invoice #{idx + 1}
                    </Typography>
                    {(v.invoices || []).length > 1 && (
                      <Tooltip title="Remove this invoice">
                        <IconButton size="small" color="error" onClick={() => removeInvoice(idx)}>
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Stack>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, md: 3 }}>
                      <TextField
                        fullWidth size="small" type="date" required
                        label="Invoice Date"
                        InputLabelProps={{ shrink: true }}
                        value={row.invoiceDate || ''}
                        onChange={(e) => setInvoice(idx, 'invoiceDate', e.target.value)}
                        inputProps={{ max: new Date().toISOString().slice(0, 10) }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, md: 3 }}>
                      <TextField
                        fullWidth size="small" required
                        label="Invoice Number"
                        value={row.invoiceNumber || ''}
                        onChange={(e) => setInvoice(idx, 'invoiceNumber', e.target.value)}
                      />
                    </Grid>
                    <Grid size={12}>
                      <TextField
                        fullWidth size="small" required
                        label="Details of Items"
                        value={row.detailsOfItems || ''}
                        onChange={(e) => setInvoice(idx, 'detailsOfItems', e.target.value)}
                        placeholder="e.g. Printer, laptops, projector"
                      />
                    </Grid>
                    <Grid size={{ xs: 12, md: 4 }}>
                      <MoneyField
                        label="Value of service / Items"
                        value={row.valueOfServiceItems || ''}
                        onChange={(x) => setInvoice(idx, 'valueOfServiceItems', x)}
                        required
                      />
                    </Grid>
                    <Grid size={{ xs: 12, md: 4 }}>
                      <MoneyField label="IGST @18%" value={m.igst ?? ''} readOnly helperText="Auto-calculated" />
                    </Grid>
                    <Grid size={{ xs: 12, md: 4 }}>
                      <MoneyField label="Total Amount" value={m.total ?? ''} readOnly helperText="Auto-calculated" />
                    </Grid>
                    <Grid size={12}>
                      <FileField
                        label="Invoice copy"
                        dto={{ id: note?.id, registrationId: v.registrationId }}
                        stored={row.invoiceFile ? [row.invoiceFile] : []}
                        picked={row.file ? [row.file] : []}
                        onPick={([file]) => setInvoice(idx, 'file', file)}
                        onRemovePicked={() => setInvoice(idx, 'file', null)}
                      />
                    </Grid>
                  </Grid>
                </Box>
              )
            })}
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ pt: 0.5 }}>
              <Button size="small" startIcon={<AddIcon />} onClick={addInvoice} variant="outlined">
                Add another invoice
              </Button>
              {(v.invoices || []).length > 1 && (
                <Box sx={{ textAlign: 'right' }}>
                  <Typography variant="caption" color="text.secondary">Grand total</Typography>
                  <Typography fontWeight={700}>
                    ₹{(total ?? 0).toLocaleString('en-IN')}
                  </Typography>
                </Box>
              )}
            </Stack>
          </Stack>
        </SectionCard>

        <SectionCard n={4} title="Photographs & IA Request Letter">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <FileField
                label="Photographs of CAPEX items" multiple
                dto={{ id: note?.id, registrationId: v.registrationId }}
                stored={v.storedPhotos}
                picked={v.photos}
                onPick={(files) => set('photos', [...v.photos, ...files])}
                onRemovePicked={(i) => set('photos', v.photos.filter((_, x) => x !== i))}
                onRemoveStored={(name) => set('storedPhotos', v.storedPhotos.filter((x) => x !== name))}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <FileField
                label="IA reimbursement request letter"
                dto={{ id: note?.id, registrationId: v.registrationId }}
                stored={v.storedLetter ? [v.storedLetter] : []}
                picked={v.letter ? [v.letter] : []}
                onPick={([file]) => set('letter', file)}
                onRemovePicked={() => set('letter', null)}
              />
            </Grid>
          </Grid>
        </SectionCard>

        <SectionCard n={5} title="Nature of Payment (reference)">
          <TextField
            fullWidth multiline minRows={5} size="small"
            value={natureOfPaymentTemplate({
              sanctioned: v.sanctionedAmount,
              disbursed: v.disbursedTillDate,
              currentAmount: total,
              items: joinedItems,
              iaName: loginIa?.name
                || myIas.find((m) => m.id === v.registrationId)?.name,
            })}
            InputProps={{ readOnly: true, sx: { fontFamily: 'monospace', fontSize: '0.85rem' } }}
            helperText="Preview of the standard CAPEX narrative. Not stored on the backend — for reviewer reference only."
          />
        </SectionCard>

        <SectionCard n={6} title="TDS & Compliance">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <ReadField
                label="Applicability of TDS"
                value={v.tdsApplicable === true ? 'Yes' : v.tdsApplicable === false ? 'No' : null}
                helperText="Autofilled from IA record"
              />
            </Grid>
            {v.tdsApplicable === false && (
              <Grid size={{ xs: 12, md: 8 }}>
                <ReadField
                  label="Reason TDS not applicable"
                  value={v.tdsNotApplicableReason}
                  helperText="Autofilled from IA record"
                />
              </Grid>
            )}
            <Grid size={12}>
              <Divider sx={{ my: 0.5 }} />
            </Grid>
            <Grid size={12}>
              <TextField
                fullWidth size="small" multiline minRows={3} required
                label="Compliance of Pre-disbursement Terms & Conditions"
                value={v.preDisbursementCompliance}
                onChange={(e) => set('preDisbursementCompliance', e.target.value)}
                helperText="Describe compliance status. SDE may edit during review."
              />
            </Grid>
          </Grid>
        </SectionCard>
      </Stack>

      <Paper
        elevation={3}
        sx={{
          position: 'sticky', bottom: 16, mt: 3, p: 1.5, borderRadius: 3,
          display: 'flex', alignItems: 'center', gap: 1.5,
        }}
      >
        <Typography variant="body2" color={problem ? 'warning.main' : 'text.secondary'} sx={{ flexGrow: 1 }}>
          {problem || 'All required fields are filled. Ready to submit.'}
        </Typography>
        <Button color="inherit" onClick={() => navigate('/bse')}>Cancel</Button>
        <Button
          variant="contained"
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
          disabled={!!problem || submitting}
          onClick={submit}
        >
          {submitting ? 'Submitting…' : note ? 'Resubmit for Approval' : 'Submit for Approval'}
        </Button>
      </Paper>

      <Snackbar
        open={!!toast}
        autoHideDuration={7000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {toast && (
          <Alert severity={toast.kind} variant="filled" onClose={() => setToast(null)}>
            {toast.msg}
          </Alert>
        )}
      </Snackbar>
    </Box>
  )
}

// ── Building blocks ─────────────────────────────────────────────────────────

const SectionCard = memo(function SectionCard({ n, title, children }) {
  return (
    <Card variant="outlined">
      <CardContent sx={{ p: 2.5 }}>
        <Stack direction="row" alignItems="center" spacing={1.25} sx={{ mb: 2 }}>
          <Box sx={{
            width: 28, height: 28, borderRadius: '50%',
            bgcolor: 'primary.light', color: 'primary.dark',
            display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '0.85rem',
          }}>{n}</Box>
          <Typography variant="subtitle1" fontWeight={700}>{title}</Typography>
        </Stack>
        {children}
      </CardContent>
    </Card>
  )
})

// The BSE's notes for this IA with where each one is now. Notes the Field
// Manager sent back can be corrected and submitted again.
const MyNotes = memo(function MyNotes({ rows, editingId, onEdit, disabled }) {
  if (rows.length === 0) return null
  return (
    <Card variant="outlined" sx={{ mb: 2.5 }}>
      <Typography variant="subtitle1" fontWeight={700} sx={{ px: 2.5, pt: 2, pb: 1 }}>Notes already raised</Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ pl: 2.5 }}>Invoice</TableCell>
            <TableCell>Date</TableCell>
            <TableCell align="right">Total (₹)</TableCell>
            <TableCell>Stage</TableCell>
            <TableCell align="right" sx={{ pr: 2.5 }} />
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id} selected={r.id === editingId}>
              <TableCell sx={{ pl: 2.5 }}>{r.invoiceNumber || '—'}</TableCell>
              <TableCell>{formatDate(r.invoiceDate)}</TableCell>
              <TableCell align="right">{formatMoney(r.totalAmount)}</TableCell>
              <TableCell><CapexStageChip dto={r} /></TableCell>
              <TableCell align="right" sx={{ pr: 2.5 }}>
                {capexDeskOf(r) === 'BSE' && r.id !== editingId && (
                  <Button size="small" variant="contained" disabled={disabled} onClick={() => onEdit(r)}>
                    Correct & resubmit
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  )
})

// Picker for a required file. A newly picked file replaces the stored one,
// except with `multiple`, where files add up.
function FileField({ label, multiple, dto, stored, picked, onPick, onRemovePicked, onRemoveStored }) {
  const kept = multiple || picked.length === 0 ? stored : []
  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1.5}>
        <Typography variant="body2" fontWeight={600}>{label} *</Typography>
        <Button component="label" size="small" variant="outlined" startIcon={<CloudUploadOutlinedIcon />}>
          {multiple ? 'Add files' : kept.length || picked.length ? 'Replace file' : 'Choose file'}
          <input
            hidden type="file" accept={FILE_ACCEPT} multiple={multiple} aria-label={label}
            onChange={(e) => {
              const files = [...e.target.files]
              e.target.value = ''
              if (files.length) onPick(files)
            }}
          />
        </Button>
      </Stack>
      {kept.map((name) => (
        <StoredFile key={name} dto={dto} name={name}
          action={onRemoveStored && <RemoveFile onClick={() => onRemoveStored(name)} />} />
      ))}
      {picked.map((file, i) => (
        <Stack key={`${file.name}-${i}`} direction="row" alignItems="center" spacing={0.75}>
          <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>{file.name}</Typography>
          <ViewFileButton text onView={async () => viewLocalFile(file)} />
          <RemoveFile onClick={() => onRemovePicked(i)} />
        </Stack>
      ))}
      {!kept.length && !picked.length && (
        <Typography variant="caption" color="text.secondary">PDF or image</Typography>
      )}
    </Box>
  )
}

function RemoveFile({ onClick }) {
  return (
    <IconButton size="small" color="error" onClick={onClick} aria-label="Remove file">
      <DeleteOutlineIcon fontSize="small" />
    </IconButton>
  )
}

// Small info strip above Grant & Disbursement Totals that explains where
// the autofilled numbers came from. The error branch was dropped 2026-12-07
// because the backend endpoint reliably returns either the record or an
// empty list, and the "falling back to shared list" wording leaked a
// backend detail (uuid/endpoint path) that didn't help a BSE.
const PriorNotesBanner = memo(function PriorNotesBanner({ loading, summary }) {
  if (loading) {
    return (
      <Alert severity="info" variant="outlined" sx={{ mb: 2 }}
        icon={<CircularProgress size={16} />}>
        Loading IA CAPEX record…
      </Alert>
    )
  }
  if (summary.count > 0) {
    return (
      <Alert severity="success" variant="outlined" sx={{ mb: 2 }}>
        GSTIN, sanctioned amount, disbursed-till-date and TDS applicability
        autofilled from this IA's current CAPEX record.
      </Alert>
    )
  }
  return null
})

const MoneyField = memo(function MoneyField({ label, value, onChange, readOnly, required, helperText }) {
  return (
    <TextField
      fullWidth size="small" type="number"
      label={label}
      value={value ?? ''}
      required={required}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      InputProps={{
        readOnly,
        startAdornment: <InputAdornment position="start">₹</InputAdornment>,
      }}
      helperText={helperText}
    />
  )
})

// Read-only text field used for the "autofilled from login/IA record"
// fields. Rendered as a disabled-looking display so the BSE knows they
// can't type here.
const ReadField = memo(function ReadField({ label, value, helperText }) {
  const empty = value == null || value === ''
  return (
    <TextField
      fullWidth size="small"
      label={label}
      value={empty ? '' : String(value)}
      placeholder="—"
      InputProps={{ readOnly: true }}
      InputLabelProps={{ shrink: true }}
      helperText={helperText}
      sx={{ '& .MuiInputBase-root': { bgcolor: 'action.hover' } }}
    />
  )
})

const ReadMoneyField = memo(function ReadMoneyField({ label, value, helperText, zeroWhenEmpty }) {
  const n = num(value)
  const shown = n != null ? n.toLocaleString('en-IN') : (zeroWhenEmpty ? '0' : '')
  return (
    <TextField
      fullWidth size="small"
      label={label}
      value={shown}
      placeholder="—"
      InputProps={{
        readOnly: true,
        startAdornment: <InputAdornment position="start">₹</InputAdornment>,
      }}
      InputLabelProps={{ shrink: true }}
      helperText={helperText}
      sx={{ '& .MuiInputBase-root': { bgcolor: 'action.hover' } }}
    />
  )
})

// ── Helpers ────────────────────────────────────────────────────────────────

function validate(v) {
  if (!v.registrationId) return 'Pick the Industry Association.'
  const invoices = Array.isArray(v.invoices) ? v.invoices : []
  if (invoices.length === 0) return 'Add at least one invoice.'
  let grandTotal = 0
  for (let i = 0; i < invoices.length; i++) {
    const r = invoices[i] || {}
    const label = invoices.length > 1 ? ` on Invoice #${i + 1}` : ''
    if (!r.invoiceDate) return `Enter the invoice date${label}.`
    if (!r.invoiceNumber?.toString().trim()) return `Enter the invoice number${label}.`
    if (!r.detailsOfItems?.toString().trim()) return `Enter the details of items${label}.`
    const value = num(r.valueOfServiceItems)
    if (value == null) return `Enter the value of service / items${label}.`
    if (!r.file && !r.invoiceFile) return `Upload the invoice copy${label}.`
    grandTotal += +(value * 1.18).toFixed(2)
  }
  if (!v.photos.length && !v.storedPhotos.length) return 'Upload the photographs of the CAPEX items.'
  if (!v.letter && !v.storedLetter) return 'Upload the IA reimbursement request letter.'
  if (!v.preDisbursementCompliance?.trim()) return 'Describe pre-disbursement compliance.'
  // Sanction / disbursed values are autofilled from the IA record — we
  // only enforce the balance check when both are present.
  const sanctioned = num(v.sanctionedAmount)
  const already = num(v.disbursedTillDate)
  if (sanctioned != null && already != null) {
    const balance = sanctioned - already
    if (balance > 0 && grandTotal > balance) {
      return `Total (₹${grandTotal.toLocaleString('en-IN')}) exceeds remaining sanction balance (₹${balance.toLocaleString('en-IN')}).`
    }
  }
  return null
}

function EMPTY_CAPEX_INVOICE() {
  return {
    invoiceDate: '',
    invoiceNumber: '',
    detailsOfItems: '',
    valueOfServiceItems: '',
    invoiceFile: '',
    file: null,
  }
}

// The server only sees the name, so it says what the file is. Anything but
// plain characters is replaced, since backend rejects some of them.
function renamed(file, prefix) {
  const name = prefix + file.name.replace(/[^A-Za-z0-9.-]+/g, '-')
  return new File([file], name, { type: file.type })
}

function num(v) {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function fmt(v) {
  const n = num(v)
  return n == null ? '____' : n.toLocaleString('en-IN')
}

// Given the list of prior CAPEX notes for an IA, return whatever the
// backend is currently reporting on the newest note. No aggregation — we
// just surface exactly what the API sends. Once backend maintains these
// server-side as authoritative IA-level fields, this whole function goes
// away and we read straight off the IA record.
function summarisePriorNotes(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      count: 0,
      gstinIa: null, gstinNotApplicable: null, gstinNotApplicableReason: null,
      sanctionedAmount: null, disbursedTillDate: null,
      tdsApplicable: null, tdsNotApplicableReason: null,
    }
  }
  // Newest note wins.
  const sorted = [...rows].sort((a, b) => {
    const da = a?.invoiceDate || ''
    const db = b?.invoiceDate || ''
    return db.localeCompare(da)
  })
  const latest = sorted[0] || {}
  return {
    count: rows.length,
    gstinIa: latest.gstinIa || null,
    gstinNotApplicable: typeof latest.gstinNotApplicable === 'boolean' ? latest.gstinNotApplicable : null,
    gstinNotApplicableReason: latest.gstinNotApplicableReason || null,
    sanctionedAmount: num(latest.sanctionedAmount),
    disbursedTillDate: num(latest.disbursedTillDate),
    tdsApplicable: typeof latest.tdsApplicable === 'boolean' ? latest.tdsApplicable : null,
    tdsNotApplicableReason: latest.tdsNotApplicableReason || null,
  }
}
