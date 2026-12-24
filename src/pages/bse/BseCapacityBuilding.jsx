import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box, Grid, Stack, Typography, Button, Snackbar, Alert,
  Paper, CircularProgress, TextField, MenuItem, InputAdornment,
} from '@mui/material'
import { alpha, useTheme } from '@mui/material/styles'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SendIcon from '@mui/icons-material/Send'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import { PageHeader } from '../../components/shared'
import {
  useCreateDisbursementCapacityBuilding, useDisbursementCapacityBuilding,
  useMoveNote, useUpdateDisbursementCapacityBuilding,
  useDisbursementCapacityBuildingByRegistration,
  useDisbursementCapacityBuildingDisbursedTillDate,
  useBseMyIndustryAssociations,
  useCapacityBuildingEventNames, useDiaExposureVisitsByRegistration,
  useAppraisalGrantProposal,
} from '../../queries'
import AddIcon from '@mui/icons-material/Add'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import Autocomplete from '@mui/material/Autocomplete'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import { RaisedNotes, StageRemark } from '../../components/DeskApproval'
import { SIDBI_GSTIN, DEFAULT_ACCOUNT_CODE, toFormValues } from '../../apis/disbursementCapacityBuilding'

// BSE workspace — Disbursement Note for Capacity Building of IA members.
//
// The note format marks rows 1-5 and 9 as "autofilled based on login
// information": the IA comes from the logged-in BSE's own recommendation
// record, and the GSTIN / sanction / disbursed / TDS figures come from that
// IA's current capacity building record. Where the BSE can't be resolved
// from login (e.g. an SDE previewing the form), we fall back to an IA
// picker so the page still works.
//
// Rows 10-12 and 14 (amount recommended, account code, GT event comments,
// recommendation) are NOT captured here — GT and SDE populate them via PUT
// on their own review screens.

export default function BseCapacityBuilding() {
  const navigate = useNavigate()
  const listQ = useDisbursementCapacityBuilding()
  const create = useCreateDisbursementCapacityBuilding()
  const update = useUpdateDisbursementCapacityBuilding()
  const move = useMoveNote('capacityBuildingIa')
  const busy = create.isPending || update.isPending || move.isPending
  // The sent-back note being corrected; null while raising a new one.
  const [note, setNote] = useState(null)

  // Row 1 — IAs mapped to the authenticated BSE. Backend-side resolution
  // via /bse-recommendations/my-industry-associations (2026-12-02): one
  // call returns every mapped IA bundled with its appraisal, so there's
  // no need for the prior `useMyBseRecommendation` + `useIAs` fallback.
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
          // The CB disbursement note's "Sanctioned Amount" is the
          // Capacity Building *split* of the IA's grant — NOT the full
          // grantProposed (that includes CAPEX + salary splits owned by
          // other disbursement notes). Null until an SDE/HO fills in the
          // appraisal breakdown; when null the form leaves the field
          // blank for the BSE to type.
          grantProposedCapacityBuilding: app.grantProposedCapacityBuilding ?? null,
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
  // When there's exactly one mapping, treat it as the auto-resolved IA
  // (no picker needed). >1 → always show the picker. 0 → empty-state copy
  // guides the user to ask SIDBI to map them.
  const loginIa = myIas.length === 1 ? myIas[0] : null

  const [v, setV] = useState({
    registrationId: '',
    gstinOfIa: '',
    gstinNotApplicableReason: '',
    sanctionedAmount: '',
    disbursedTillDate: '',
    natureOfPayment: '',
    // 2026-12-07 — event / exposure visit is one choice per note (not per
    // invoice). Captured once at the top and propagated into every invoice
    // row at submit time (backend's InvoiceDto still carries the string).
    eventType: 'EVENT',
    eventOrExposureVisitName: '',
    // Backend swap 2026-12-01 — `invoices: InvoiceDto[]` replaced the flat
    // invoice fields. Each row is one invoice (date / number / value);
    // the event name is now at the top-level, not per-row.
    invoices: [EMPTY_INVOICE()],
    tdsApplicable: '',
    tdsNotApplicableReason: '',
    compliancePreDisbursementTerms: '',
  })

  // Dropdown sources for Row 7a. Per the note-format spec ("RB:
  // Event(Progr) - Exposure Visit") each invoice carries an explicit
  // type toggle; the Autocomplete then feeds from the matching source.
  //   • EVENT  → GET /capacity-building/event-names (events + webinars)
  //   • EV     → GET /dia-exposure-visit (visits — composed as
  //                `theme — IA — date` strings since there's no single
  //                "name" column on an exposure visit)
  // `eventType` is local-only form state; the backend only takes a
  // single string per row in `InvoiceDto.eventOrExposureVisitName`.
  const eventNamesQ = useCapacityBuildingEventNames()
  // 2026-12-07 — exposure-visit picker now uses the IA-scoped endpoint
  // `GET /dia-exposure-visit/registration/{registrationId}` so a BSE only
  // sees exposure visits linked to their own IA. Response rows are already
  // `{ id, name }` where `name` is the composed label from the backend —
  // no more client-side theme/IA/date assembly needed.
  const exposureVisitQ = useDiaExposureVisitsByRegistration(v.registrationId)
  const eventOptions = useMemo(() => (eventNamesQ.data || [])
    .map((n) => ({ value: n, label: n })), [eventNamesQ.data])
  const exposureVisitOptions = useMemo(() => (exposureVisitQ.data || [])
    .map((r) => ({ value: r.name || `Exposure Visit #${r.id}`, label: r.name || `Exposure Visit #${r.id}` }))
    .filter((o) => o.label),
  [exposureVisitQ.data])

  const addInvoice = useCallback(() => {
    setV((prev) => ({ ...prev, invoices: [...(prev.invoices || []), EMPTY_INVOICE()] }))
  }, [])
  const removeInvoice = useCallback((idx) => {
    setV((prev) => {
      const next = (prev.invoices || []).filter((_, i) => i !== idx)
      return { ...prev, invoices: next.length ? next : [EMPTY_INVOICE()] }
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
  const [toast, setToast] = useState(null)

  const set = useCallback((name, value) => {
    setV((prev) => (prev[name] === value ? prev : { ...prev, [name]: value }))
  }, [])

  // Adopt the login-resolved IA once it arrives, unless the user already
  // picked one through the fallback dropdown.
  useEffect(() => {
    if (!loginIa) return
    setV((prev) => (prev.registrationId ? prev : { ...prev, registrationId: loginIa.id }))
  }, [loginIa])

  const iaQ = useDisbursementCapacityBuildingByRegistration(v.registrationId)
  // 2026-12-08 — dedicated running-total endpoint
  //   GET /disbursement-note-capacity-building-ia/registration/{registrationId}/disbursed-till-date
  // is the authoritative source for Row 5 "Disbursed till Date" now that
  // the backend dropped the column from the CB IA DTO. Returns a bare
  // number (0 when nothing's been disbursed yet). The hook's response
  // overrides whatever the `priorSummary` fallback produces.
  const disbursedTillDateQ = useDisbursementCapacityBuildingDisbursedTillDate(v.registrationId)
  // 2026-12-08 — dedicated grant-split endpoint
  //   GET /industry-association-appraisals/registration/{registrationId}/grant-proposal
  // is the authoritative sanctioned-amount source. Takes precedence over
  // the appraisal snapshot from `useBseMyIndustryAssociations` + the prior
  // note's `sanctionedAmount`. Returns null when the IA has no appraisal
  // yet (controller 404s → hook catches) — form falls through to the older
  // sources in that case.
  const grantProposalQ = useAppraisalGrantProposal(v.registrationId)
  const priorNotes = useMemo(() => {
    if (!v.registrationId) return []
    if (iaQ.error) {
      return (listQ.data || []).filter((r) => r?.registrationId === v.registrationId)
    }
    const d = iaQ.data
    if (!d) return []
    return Array.isArray(d) ? d : [d]
  }, [iaQ.data, iaQ.error, listQ.data, v.registrationId])
  const priorSummary = useMemo(() => summarisePriorNotes(priorNotes), [priorNotes])
  const iaLoading = iaQ.isLoading && !iaQ.error

  const prefilledForRef = useRef(null)

  const onIaChange = useCallback((id) => {
    prefilledForRef.current = null
    setV((prev) => ({
      ...prev,
      registrationId: id,
      gstinOfIa: '',
      gstinNotApplicableReason: '',
      sanctionedAmount: '',
      disbursedTillDate: '',
      tdsApplicable: '',
      tdsNotApplicableReason: '',
    }))
  }, [])

  // Prefill once per IA switch, as soon as the by-registration query settles.
  //
  // Sanctioned-amount fallthrough:
  //   1. Latest prior note's `sanctionedAmount` — authoritative once any
  //      note exists for this IA, since BSE/SDE can refine it over time.
  //   2. `appraisal.grantProposedCapacityBuilding` — the Capacity Building
  //      split of the grant. This (not the top-level `grantProposed`,
  //      which bundles CAPEX + salary) is the right source for THIS
  //      form's sanction row. Null until the appraisal breakdown is
  //      entered — the field stays blank for the BSE to type in.
  useEffect(() => {
    if (!v.registrationId) return
    if (iaQ.isLoading) return
    if (prefilledForRef.current === v.registrationId) return

    // sanctionedAmount intentionally sourced only from the authoritative
    // grant-proposal overlay below (2026-12-08). Setting it here from
    // `priorSummary.sanctionedAmount` raced with the overlay effect and
    // clobbered the real value back to '' when `regQ` resolved after the
    // grant-proposal endpoint. Same for `disbursedTillDate` — the
    // disbursed-till-date endpoint is the source of truth now.

    setV((prev) => ({
      ...prev,
      gstinOfIa: priorSummary.gstinOfIa ?? '',
      gstinNotApplicableReason: priorSummary.gstinNotApplicableReason ?? '',
      tdsApplicable: priorSummary.tdsApplicable ?? '',
      tdsNotApplicableReason: priorSummary.tdsNotApplicableReason ?? '',
    }))
    prefilledForRef.current = v.registrationId
  }, [v.registrationId, iaQ.isLoading, priorSummary, myIas])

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

  // Authoritative sanctioned amount — same pattern. Overlays whenever the
  // grant-proposal endpoint resolves with a non-null CB split. If the IA
  // has no appraisal yet the hook returns null and the main prefill
  // effect's fallback (appraisal snapshot → prior-note summary) stays in
  // place.
  useEffect(() => {
    if (!v.registrationId) return
    if (grantProposalQ.isLoading) return
    const next = grantProposalQ.data?.grantProposedCapacityBuilding
    if (next == null) return
    setV((prev) => (prev.sanctionedAmount === next ? prev : { ...prev, sanctionedAmount: next }))
  }, [v.registrationId, grantProposalQ.isLoading, grantProposalQ.data])

  // Per-row IGST + totals plus a grand total driving Row 6 ("Disbursement
  // Sought") and the Row-7 nature-of-payment template.
  const invoiceMetrics = useMemo(() => (v.invoices || []).map((r) => {
    const value = num(r?.valueOfServiceItemsSupplied)
    const igst = value != null ? +(value * 0.18).toFixed(2) : null
    const total = value != null ? +(value * 1.18).toFixed(2) : null
    return { value, igst, total }
  }), [v.invoices])
  const grandTotal = useMemo(
    () => invoiceMetrics.reduce((sum, m) => sum + (m.total || 0), 0),
    [invoiceMetrics],
  )
  const total = grandTotal > 0 ? +grandTotal.toFixed(2) : null
  // No "not applicable" boolean on the backend — a non-empty reason is the flag.
  const gstinNotApplicable = !!String(v.gstinNotApplicableReason || '').trim()

  // Row 7 tracks the running amounts until the BSE edits the wording — after
  // that it's theirs, and only the explicit reset button re-seeds it.
  const natureTouchedRef = useRef(false)
  const suggestedNature = natureOfPaymentTemplate({
    sanctioned: v.sanctionedAmount,
    disbursed: v.disbursedTillDate,
    currentAmount: total,
    iaName: loginIa?.name
      || myIas.find((m) => m.id === v.registrationId)?.name,
    event: v.eventOrExposureVisitName,
  })
  useEffect(() => {
    if (natureTouchedRef.current) return
    setV((prev) => (prev.natureOfPayment === suggestedNature
      ? prev
      : { ...prev, natureOfPayment: suggestedNature }))
  }, [suggestedNature])

  const onNatureChange = (text) => {
    natureTouchedRef.current = true
    set('natureOfPayment', text)
  }
  const resetNature = () => {
    natureTouchedRef.current = false
    set('natureOfPayment', suggestedNature)
  }

  const myNotes = useMemo(
    () => (listQ.data || []).filter((r) => String(r.registrationId) === String(v.registrationId)),
    [listQ.data, v.registrationId],
  )

  const startEdit = (dto) => {
    const f = toFormValues(dto)
    const first = f.invoices[0] || EMPTY_INVOICE()
    natureTouchedRef.current = true
    setNote(dto)
    setV((prev) => ({
      ...prev,
      natureOfPayment: f.natureOfPayment,
      eventType: first.eventType,
      eventOrExposureVisitName: first.eventOrExposureVisitName,
      invoices: f.invoices.length ? f.invoices : [EMPTY_INVOICE()],
      compliancePreDisbursementTerms: f.compliancePreDisbursementTerms,
    }))
  }

  const problem = validate(v)

  const submit = async () => {
    if (problem) { setToast({ kind: 'warning', msg: problem }); return }
    try {
      // Fan the top-level event / exposure visit name into each invoice
      // row — backend's `InvoiceDto.eventOrExposureVisitName` still lives
      // on the row; the UI just captures it once.
      const invoicesWithEvent = (v.invoices || []).map((row) => ({
        ...row,
        eventOrExposureVisitName: v.eventOrExposureVisitName,
      }))
      if (note) {
        await update.mutateAsync({
          id: note.id,
          values: {
            ...toFormValues(note),
            natureOfPayment: v.natureOfPayment,
            invoices: invoicesWithEvent,
            compliancePreDisbursementTerms: v.compliancePreDisbursementTerms,
          },
        })
        await move.mutateAsync({ id: note.id, step: 'RAISED' })
      } else {
        await create.mutateAsync({
          ...v,
          invoices: invoicesWithEvent,
          industryAssociationName: loginIa?.name || iaOptions.find((o) => o.value === v.registrationId)?.label || null,
          gstinOfSidbi: SIDBI_GSTIN,
          accountCodeForPayment: DEFAULT_ACCOUNT_CODE,
          disbursementSought: total,
        })
      }
      setToast({ kind: 'success', msg: 'Capacity building note submitted. The entry has moved to Field Manager.' })
      // Disbursals page hidden 2026-12-08 (static mock) — return to dashboard.
      setTimeout(() => navigate('/bse'), 1200)
    } catch (e) {
      setToast({ kind: 'error', msg: e?.message || 'Failed to submit the note.' })
    }
  }

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto', pb: 10 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/bse')} sx={{ mb: 2 }}>Back</Button>

      <PageHeader
        overline="Disbursement · IA members"
        title="Disbursement Note Format for Capacity Building of IA members"
        subtitle="Raise the disbursement note. Routes to Field Manager → SIDBI SDE → HO Maker → HO Checker."
      />

      <RaisedNotes
        module="capacityBuildingIa" rows={myNotes} editingId={note?.id}
        onEdit={startEdit} disabled={busy}
      />
      {note && <Box sx={{ mb: 2.5 }}><StageRemark module="capacityBuildingIa" dto={note} /></Box>}

      <Stack spacing={2.5}>

        <SectionCard title="Industry Association" overline="Rows 1 – 3">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 8 }}>
              {/* Three UI states driven by the /my-industry-associations
                  response:
                    • exactly 1 mapping → read-only autofill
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
                  disabled={!!note || myIasQ.isLoading || iaOptions.length === 0}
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
              <ReadField label="GSTIN of SIDBI" value={SIDBI_GSTIN} helperText="Autofilled" />
            </Grid>

            <Grid size={{ xs: 12, md: 6 }}>
              <ReadField
                label="GSTIN of IA"
                value={v.gstinOfIa}
                helperText="Autofilled from IA record"
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <ReadField
                label="GSTIN Applicability"
                value={gstinNotApplicable ? 'Not Applicable' : v.gstinOfIa ? 'Applicable' : null}
                helperText="Autofilled from IA record"
              />
            </Grid>
            {gstinNotApplicable && (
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

        <SectionCard title="Grant & Disbursement Totals" overline="Rows 4 – 6">
          {v.registrationId && (
            <PriorNotesBanner loading={iaLoading} error={iaQ.error} summary={priorSummary} />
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

        <SectionCard title="Nature of Payment" overline="Row 7">
          <TextField
            fullWidth multiline minRows={6} size="small" required
            label="Nature of Payment"
            value={v.natureOfPayment}
            onChange={(e) => onNatureChange(e.target.value)}
            helperText="Standard wording, with the amounts filled in. Replace the remaining blanks with what the earlier disbursement covered and the event being organised. SDE may revise this during review."
          />
          <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1 }}>
            <Button size="small" startIcon={<RestartAltIcon />} onClick={resetNature}>
              Reset to standard wording
            </Button>
          </Stack>
        </SectionCard>

        <SectionCard title="Event / Program / Exposure Visit" overline="Row 7a">
          <Stack spacing={1.5}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={v.eventType || 'EVENT'}
              onChange={(_e, next) => {
                if (!next || next === (v.eventType || 'EVENT')) return
                // Clear the picked name when the source changes so a stale
                // label can't carry over to a note now marked Exposure Visit.
                setV((prev) => ({ ...prev, eventType: next, eventOrExposureVisitName: '' }))
              }}
              sx={{ alignSelf: 'flex-start' }}
            >
              <ToggleButton value="EVENT" sx={{ textTransform: 'none', px: 2 }}>
                Event / Program
              </ToggleButton>
              <ToggleButton value="EXPOSURE_VISIT" sx={{ textTransform: 'none', px: 2 }}>
                Exposure Visit
              </ToggleButton>
            </ToggleButtonGroup>
            {(() => {
              const isEv = (v.eventType || 'EVENT') === 'EXPOSURE_VISIT'
              const options = isEv ? exposureVisitOptions : eventOptions
              const loading = isEv ? exposureVisitQ.isLoading : eventNamesQ.isLoading
              return (
                <Autocomplete
                  size="small" fullWidth freeSolo
                  options={options}
                  loading={loading}
                  getOptionLabel={(o) => (typeof o === 'string' ? o : (o?.label ?? ''))}
                  value={v.eventOrExposureVisitName || ''}
                  onChange={(_e, next) => {
                    if (next == null) return set('eventOrExposureVisitName', '')
                    if (typeof next === 'string') return set('eventOrExposureVisitName', next)
                    set('eventOrExposureVisitName', next.label || next.value || '')
                  }}
                  onInputChange={(_e, next, reason) => {
                    if (reason === 'reset') return
                    set('eventOrExposureVisitName', next)
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      required
                      label={isEv ? 'Select Exposure Visit' : 'Select Event / Program'}
                      placeholder={loading
                        ? (isEv ? 'Loading exposure visits…' : 'Loading events…')
                        : (isEv ? 'Pick an exposure visit or type its name' : 'Pick a DIA Portal event or type its name')}
                      helperText={isEv
                        ? 'Exposure visits come from DIA Monitoring — add yours there first if it is missing.'
                        : 'Add the event in the DIA Portal first — it then appears in this list.'}
                    />
                  )}
                />
              )
            })()}
          </Stack>
        </SectionCard>

        <SectionCard title="Invoices" overline="Row 8">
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
                        fullWidth
                        size="small"
                        type="date"
                        required
                        label="Invoice Date"
                        InputLabelProps={{ shrink: true }}
                        value={row.invoiceDate || ''}
                        onChange={(e) => setInvoice(idx, 'invoiceDate', e.target.value)}
                        inputProps={{ max: new Date().toISOString().slice(0, 10) }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, md: 3 }}>
                      <TextField
                        fullWidth
                        size="small"
                        required
                        label="Invoice Number"
                        value={row.invoiceNumber || ''}
                        onChange={(e) => setInvoice(idx, 'invoiceNumber', e.target.value)}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, md: 6 }}>
                      <MoneyField
                        label="Value of service / Items supplied"
                        value={row.valueOfServiceItemsSupplied || ''}
                        onChange={(x) => setInvoice(idx, 'valueOfServiceItemsSupplied', x)}
                        required
                      />
                    </Grid>
                    <Grid size={{ xs: 12, md: 6 }}>
                      <MoneyField
                        label="IGST @18%"
                        value={m.igst ?? ''}
                        readOnly
                        helperText="Auto-calculated"
                      />
                    </Grid>
                    <Grid size={{ xs: 12, md: 6 }}>
                      <MoneyField
                        label="Total Amount"
                        value={m.total ?? ''}
                        readOnly
                        helperText="Auto-calculated"
                      />
                    </Grid>
                  </Grid>
                </Box>
              )
            })}
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ pt: 0.5 }}>
              <Button
                size="small"
                startIcon={<AddIcon />}
                onClick={addInvoice}
                variant="outlined"
              >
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

        <SectionCard title="TDS" overline="Row 9">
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
          </Grid>
        </SectionCard>

        <SectionCard title="Account Code" overline="Row 11">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <ReadField
                label="Account Code for Payment"
                value={DEFAULT_ACCOUNT_CODE}
                helperText="Autofilled"
              />
            </Grid>
          </Grid>
        </SectionCard>

        <SectionCard title="Pre-disbursement Compliance" overline="Row 13">
          <TextField
            fullWidth size="small" multiline minRows={3} required
            label="Compliance of Pre-disbursement Terms & Conditions"
            value={v.compliancePreDisbursementTerms}
            onChange={(e) => set('compliancePreDisbursementTerms', e.target.value)}
            helperText="Describe compliance status. SDE may edit during review."
          />
        </SectionCard>
      </Stack>

      <StickyFooter
        problem={problem}
        busy={busy}
        submitLabel={note ? 'Resubmit for Approval' : 'Submit for Approval'}
        onCancel={() => navigate('/bse')}
        onSubmit={submit}
      />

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

// ── Sticky footer ───────────────────────────────────────────────────────────
const StickyFooter = memo(function StickyFooter({ problem, busy, submitLabel, onCancel, onSubmit }) {
  const theme = useTheme()
  return (
    <Paper
      elevation={0}
      sx={{
        position: 'fixed',
        bottom: 16,
        left: { xs: 16, md: `${288 + 16}px` },
        right: 16,
        maxWidth: 1040,
        mx: { md: 'auto' },
        p: 2, borderRadius: 2,
        border: 1, borderColor: alpha(theme.palette.text.primary, 0.1),
        backdropFilter: 'blur(10px)',
        background: alpha(theme.palette.background.paper, 0.96),
        boxShadow: `0 8px 24px ${alpha(theme.palette.text.primary, 0.06)}`,
        zIndex: 10,
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1.5}>
        <Typography
          sx={{
            flex: 1, fontSize: 12.5,
            color: problem ? theme.palette.warning.main : theme.palette.text.secondary,
          }}
        >
          {problem || 'All required fields are filled. Ready to submit.'}
        </Typography>
        <Button onClick={onCancel} sx={{ textTransform: 'none', color: 'text.secondary' }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disableElevation
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
          disabled={!!problem || busy}
          onClick={onSubmit}
          sx={{ textTransform: 'none', fontWeight: 600 }}
        >
          {busy ? 'Submitting…' : submitLabel}
        </Button>
      </Stack>
    </Paper>
  )
})

// ── Building blocks ─────────────────────────────────────────────────────────

const SectionCard = memo(function SectionCard({ title, overline, children }) {
  const theme = useTheme()
  return (
    <Box
      sx={{
        border: 1,
        borderColor: alpha(theme.palette.text.primary, 0.09),
        borderRadius: 2,
        bgcolor: '#fff',
      }}
    >
      <Box
        sx={{
          px: 3, py: 1.75,
          borderBottom: 1,
          borderColor: alpha(theme.palette.text.primary, 0.06),
        }}
      >
        {overline && (
          <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: theme.palette.text.disabled }}>
            {overline}
          </Typography>
        )}
        <Typography sx={{ mt: overline ? 0.25 : 0, fontSize: 15, fontWeight: 700, color: theme.palette.text.primary, letterSpacing: '-0.005em' }}>
          {title}
        </Typography>
      </Box>
      <Box sx={{ px: 3, py: 2.5 }}>{children}</Box>
    </Box>
  )
})

const PriorNotesBanner = memo(function PriorNotesBanner({ loading, error, summary }) {
  if (loading) {
    return (
      <Alert severity="info" variant="outlined" sx={{ mb: 2 }} icon={<CircularProgress size={16} />}>
        Loading this IA's capacity building record…
      </Alert>
    )
  }
  // Error branch deliberately silent — when the dedicated by-registration
  // endpoint fails, the form transparently falls back to filtering the
  // shared list. The user sees the same autofilled fields either way, so
  // surfacing the internal API path as a warning is noise rather than
  // signal. If the fallback also comes up empty, the "no notes yet"
  // branch below picks that up and shows a useful message.
  if (error) return null
  if (summary.count > 0) {
    return (
      <Alert severity="success" variant="outlined" sx={{ mb: 2 }}>
        GSTIN, sanctioned amount, disbursed-till-date and TDS applicability
        autofilled from this IA's current capacity building record.
      </Alert>
    )
  }
  return (
    <Alert severity="warning" variant="outlined" sx={{ mb: 2 }}>
      No capacity building note yet for this IA — autofilled fields will show
      as blank until the IA record carries them.
    </Alert>
  )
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
    />
  )
})

// ── Helpers ────────────────────────────────────────────────────────────────

// Row 7 of the note format. Three money figures + the IA name + the event
// label come from the record; blanks for the "disbursed-towards" and
// "organisation-of" slots that still need BSE wording stay as underscores.
//
// 2026-12-07 — `iaName` and `event` get substituted now so the BSE doesn't
// have to retype information already captured elsewhere on the form.
function natureOfPaymentTemplate({ sanctioned, disbursed, currentAmount, iaName, event }) {
  const ia = iaName?.trim() || 'the IA'
  const ev = event?.trim() || '____________'
  // Disbursed-till-date defaults to 0 when the IA record doesn't carry
  // one yet — "no prior disbursement" is the correct interpretation, and
  // a bare "____" placeholder reads as a pending blank the BSE has to
  // hand-fill, which isn't the intent. When the figure is 0 there's
  // nothing for the "towards ____" trailing phrase to describe, so the
  // whole clause collapses to "…has already been disbursed."
  const disbursedN = num(disbursed)
  const disbursedText = disbursedN != null
    ? disbursedN.toLocaleString('en-IN')
    : '0'
  const disbursedClause = (disbursedN == null || disbursedN === 0)
    ? `Out of this Rs.0/- has already been disbursed.`
    : `Out of this Rs.${disbursedText}/- has already been disbursed towards ____________.`
  return `Payment towards Capacity building of IA members.

${ia} has been sanctioned Rs.${fmt(sanctioned)}/- towards the capacity building of its members. ${disbursedClause} The present disbursement is of Rs.${fmt(currentAmount)}/- towards the organisation of ${ev}. The event impact assessment report has been submitted and is placed below.`
}

function validate(v) {
  if (!v.registrationId) return 'Pick the Industry Association.'
  if (!v.eventOrExposureVisitName?.toString().trim()) {
    return 'Pick the Event / Program / Exposure Visit.'
  }
  if (!v.natureOfPayment?.trim()) return 'Enter the nature of payment.'
  const invoices = Array.isArray(v.invoices) ? v.invoices : []
  if (invoices.length === 0) return 'Add at least one invoice.'
  let grandTotal = 0
  for (let i = 0; i < invoices.length; i++) {
    const r = invoices[i] || {}
    const label = invoices.length > 1 ? ` on Invoice #${i + 1}` : ''
    if (!r.invoiceDate) return `Enter the invoice date${label}.`
    if (!r.invoiceNumber?.toString().trim()) return `Enter the invoice number${label}.`
    const value = num(r.valueOfServiceItemsSupplied)
    if (value == null) return `Enter the value of service / items supplied${label}.`
    grandTotal += +(value * 1.18).toFixed(2)
  }
  if (!v.compliancePreDisbursementTerms?.trim()) return 'Describe pre-disbursement compliance.'
  const sanctioned = num(v.sanctionedAmount)
  const already = num(v.disbursedTillDate)
  if (sanctioned != null && already != null) {
    const balance = sanctioned - already
    if (balance > 0 && grandTotal > balance) {
      return `Grand total (₹${grandTotal.toLocaleString('en-IN')}) exceeds remaining sanction balance (₹${balance.toLocaleString('en-IN')}).`
    }
  }
  return null
}

// Fresh blank slot — used by the invoice repeater and the initial state.
function EMPTY_INVOICE() {
  // `eventType` is UI-only state (defaults to EVENT because events are the
  // common case). Changing the toggle swaps the Autocomplete's source.
  return {
    eventType: 'EVENT',
    eventOrExposureVisitName: '',
    invoiceDate: '',
    invoiceNumber: '',
    valueOfServiceItemsSupplied: '',
  }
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

// Surface whatever the backend reports on the newest note for this IA. No
// aggregation — once backend maintains these as authoritative IA-level
// fields, this goes away and we read straight off the IA record.
function summarisePriorNotes(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      count: 0,
      gstinOfIa: null, gstinNotApplicableReason: null,
      sanctionedAmount: null, disbursedTillDate: null,
      tdsApplicable: null, tdsNotApplicableReason: null,
    }
  }
  const sorted = [...rows].sort((a, b) => {
    const da = a?.invoiceDate || ''
    const db = b?.invoiceDate || ''
    return db.localeCompare(da)
  })
  const latest = sorted[0] || {}
  return {
    count: rows.length,
    gstinOfIa: latest.gstinOfIa || null,
    gstinNotApplicableReason: latest.gstinNotApplicableReason || null,
    sanctionedAmount: num(latest.sanctionedAmount),
    disbursedTillDate: num(latest.disbursedTillDate),
    tdsApplicable: typeof latest.tdsApplicable === 'boolean' ? latest.tdsApplicable : null,
    tdsNotApplicableReason: latest.tdsNotApplicableReason || null,
  }
}
