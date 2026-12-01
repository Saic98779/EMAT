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
import { useAuth } from '../../auth'
import {
  useCreateDisbursementCapacityBuilding, useDisbursementCapacityBuilding,
  useDisbursementCapacityBuildingByRegistration, useMyBseRecommendation,
  useIAs, useCapacityBuildingEventNames, useDiaMonitoringList,
} from '../../queries'
import AddIcon from '@mui/icons-material/Add'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import Autocomplete from '@mui/material/Autocomplete'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import { SIDBI_GSTIN, DEFAULT_ACCOUNT_CODE } from '../../apis/disbursementCapacityBuilding'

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
  const { user } = useAuth()
  const listQ = useDisbursementCapacityBuilding()
  const create = useCreateDisbursementCapacityBuilding()

  // Row 1 — the IA is derived from who's logged in.
  const myBseQ = useMyBseRecommendation(user)
  const loginIa = useMemo(() => {
    const r = myBseQ.data
    if (!r?.registrationId) return null
    return { id: r.registrationId, name: r.industryAssociationName || r.registrationId }
  }, [myBseQ.data])

  // Fallback picker. Sourced from the IA registration list rather than from
  // existing notes — deriving it from notes can't bootstrap, since the very
  // first note for an IA would have nothing to pick from.
  const approvedIaQ = useIAs({ enabled: !loginIa })
  const iaOptions = useMemo(() => (approvedIaQ.data || [])
    .map((r) => ({ value: r.id, label: r.name || String(r.id) }))
    .filter((o) => o.value != null)
    .sort((a, b) => String(a.label).localeCompare(String(b.label))),
  [approvedIaQ.data])

  const [v, setV] = useState({
    registrationId: '',
    gstinOfIa: '',
    gstinNotApplicableReason: '',
    sanctionedAmount: '',
    disbursedTillDate: '',
    natureOfPayment: '',
    // Backend swap 2026-12-01 — `invoices: InvoiceDto[]` replaced the flat
    // invoice fields. Each row is one event / exposure visit + its matching
    // invoice. Seed with one blank slot so the UI always shows something.
    invoices: [EMPTY_INVOICE()],
    tdsApplicable: '',
    tdsNotApplicableReason: '',
    compliancePreDisbursementTerms: '',
  })

  // Dropdown sources for Row 7a — "Select Event / Program / Exposure Visit".
  //   • EVENT  → GET /capacity-building/event-names (shared with the DIA
  //              Monitoring CB Participant form)
  //   • EV     → GET /dia-exposure-visit (list of exposure visits)
  // Each invoice row carries its own `eventType` so the BSE can mix
  // training events and exposure visits on the same disbursement note —
  // the backend `InvoiceDto.eventOrExposureVisitName` is one string per
  // row, which is all we ship.
  const eventNamesQ = useCapacityBuildingEventNames()
  const eventNameOptions = useMemo(() => {
    const names = eventNamesQ.data || []
    return names.map((n) => ({ value: n, label: n }))
  }, [eventNamesQ.data])
  const exposureVisitQ = useDiaMonitoringList('exposure-visit')
  const exposureVisitOptions = useMemo(() => {
    const rows = exposureVisitQ.data || []
    return rows
      .map((r) => {
        const raw = r._raw || r
        // No single "name" column on exposure visits — compose a stable
        // identifier from theme + IA + date so each row is pickable.
        const parts = [raw.theme, raw.industryAssociationName, raw.visitDate]
          .filter(Boolean)
        const label = parts.length ? parts.join(' — ') : `Exposure Visit #${raw.id}`
        return { value: label, label }
      })
      .filter((o) => o.label)
  }, [exposureVisitQ.data])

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
  useEffect(() => {
    if (!v.registrationId) return
    if (iaQ.isLoading) return
    if (prefilledForRef.current === v.registrationId) return

    setV((prev) => ({
      ...prev,
      gstinOfIa: priorSummary.gstinOfIa ?? '',
      gstinNotApplicableReason: priorSummary.gstinNotApplicableReason ?? '',
      sanctionedAmount: priorSummary.sanctionedAmount ?? '',
      disbursedTillDate: priorSummary.disbursedTillDate ?? '',
      tdsApplicable: priorSummary.tdsApplicable ?? '',
      tdsNotApplicableReason: priorSummary.tdsNotApplicableReason ?? '',
    }))
    prefilledForRef.current = v.registrationId
  }, [v.registrationId, iaQ.isLoading, priorSummary])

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

  const problem = validate(v)

  const submit = async () => {
    if (problem) { setToast({ kind: 'warning', msg: problem }); return }
    try {
      await create.mutateAsync({
        ...v,
        industryAssociationName: loginIa?.name || iaOptions.find((o) => o.value === v.registrationId)?.label || null,
        gstinOfSidbi: SIDBI_GSTIN,
        accountCodeForPayment: DEFAULT_ACCOUNT_CODE,
        disbursementSought: total,
      })
      setToast({ kind: 'success', msg: 'Capacity building disbursement note submitted.' })
      setTimeout(() => navigate('/bse/disbursals'), 1200)
    } catch (e) {
      setToast({ kind: 'error', msg: e?.message || 'Failed to submit the note.' })
    }
  }

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto', pb: 10 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/bse')} sx={{ mb: 2 }}>Back</Button>

      <PageHeader
        overline="Disbursement · IA members"
        title="Capacity Building of IA Members"
        subtitle="Raise the disbursement note. Routes to GT Field Manager (event comments) → SIDBI SDE (recommendation)."
      />

      <Stack spacing={2.5}>

        <SectionCard title="Industry Association" overline="Rows 1 – 3">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 8 }}>
              {loginIa ? (
                <ReadField
                  label="Industry Association Name"
                  value={loginIa.name}
                  helperText="Autofilled from your login"
                />
              ) : (
                <TextField
                  select fullWidth size="small" required
                  label="Industry Association"
                  value={v.registrationId}
                  onChange={(e) => onIaChange(e.target.value)}
                  helperText={myBseQ.isLoading || approvedIaQ.isLoading
                    ? 'Resolving your Industry Association…'
                    : "Couldn't resolve an IA from your login — pick one."}
                  disabled={myBseQ.isLoading || approvedIaQ.isLoading}
                >
                  {iaOptions.length === 0 && !approvedIaQ.isLoading && (
                    <MenuItem value="" disabled>No IAs available</MenuItem>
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
                helperText="Autofilled from IA record"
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

        <SectionCard title="Invoices" overline="Rows 7a – 8">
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
                    <Grid size={12}>
                      <Stack spacing={1.25}>
                        <ToggleButtonGroup
                          size="small"
                          exclusive
                          value={row.eventType || 'EVENT'}
                          onChange={(_e, next) => {
                            if (!next || next === (row.eventType || 'EVENT')) return
                            // Clear the picked name when the source changes so
                            // the user doesn't accidentally submit an event
                            // label while "Exposure Visit" is selected.
                            setInvoice(idx, 'eventType', next)
                            setInvoice(idx, 'eventOrExposureVisitName', '')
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
                          const type = row.eventType || 'EVENT'
                          const isEv = type === 'EXPOSURE_VISIT'
                          const options = isEv ? exposureVisitOptions : eventNameOptions
                          const loading = isEv ? exposureVisitQ.isLoading : eventNamesQ.isLoading
                          return (
                            <Autocomplete
                              size="small"
                              fullWidth
                              freeSolo
                              options={options}
                              loading={loading}
                              getOptionLabel={(o) => (typeof o === 'string' ? o : (o?.label ?? ''))}
                              value={row.eventOrExposureVisitName || ''}
                              onChange={(_e, next) => {
                                if (next == null) return setInvoice(idx, 'eventOrExposureVisitName', '')
                                if (typeof next === 'string') return setInvoice(idx, 'eventOrExposureVisitName', next)
                                setInvoice(idx, 'eventOrExposureVisitName', next.label || next.value || '')
                              }}
                              onInputChange={(_e, next, reason) => {
                                if (reason === 'reset') return
                                setInvoice(idx, 'eventOrExposureVisitName', next)
                              }}
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  required
                                  label={isEv ? 'Select Exposure Visit' : 'Select Event / Program'}
                                  placeholder={loading
                                    ? (isEv ? 'Loading exposure visits…' : 'Loading events…')
                                    : (isEv ? 'Pick an exposure visit or type its name' : 'Pick from DIA Portal events or type a name')}
                                  helperText={isEv
                                    ? 'Exposure visits are read from the DIA Monitoring list — add one there first if yours is missing.'
                                    : 'Add the event in the DIA Portal first — it then appears in this list.'}
                                />
                              )}
                            />
                          )
                        })()}
                      </Stack>
                    </Grid>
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
        busy={create.isPending}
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
const StickyFooter = memo(function StickyFooter({ problem, busy, onCancel, onSubmit }) {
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
          {busy ? 'Submitting…' : 'Submit for Approval'}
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
  if (error) {
    return (
      <Alert severity="warning" variant="outlined" sx={{ mb: 2 }}>
        Couldn't fetch this IA's record from the dedicated endpoint
        (<code>GET /disbursement-capacity-building/registration/&#123;id&#125;</code>).
        Falling back to the shared list — autofilled fields still work.
      </Alert>
    )
  }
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

const ReadMoneyField = memo(function ReadMoneyField({ label, value, helperText }) {
  const n = num(value)
  return (
    <TextField
      fullWidth size="small"
      label={label}
      value={n != null ? n.toLocaleString('en-IN') : ''}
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

// Row 7 of the note format. Blanks the BSE has to fill by hand stay as
// underscores; the three money figures are substituted from the record.
function natureOfPaymentTemplate({ sanctioned, disbursed, currentAmount }) {
  return `Payment towards Capacity building of IA members.

IA has been sanctioned Rs.${fmt(sanctioned)}/- towards the capacity building of its members. Out of this Rs.${fmt(disbursed)}/- has already been disbursed towards ____________. The present disbursement is of Rs.${fmt(currentAmount)}/- towards the organisation of ____________. The event impact assessment report has been submitted and is placed below.`
}

function validate(v) {
  if (!v.registrationId) return 'Pick the Industry Association.'
  if (!v.natureOfPayment?.trim()) return 'Enter the nature of payment.'
  const invoices = Array.isArray(v.invoices) ? v.invoices : []
  if (invoices.length === 0) return 'Add at least one invoice.'
  let grandTotal = 0
  for (let i = 0; i < invoices.length; i++) {
    const r = invoices[i] || {}
    const label = invoices.length > 1 ? ` on Invoice #${i + 1}` : ''
    if (!r.eventOrExposureVisitName?.toString().trim()) {
      return `Pick the Event / Program / Exposure Visit${label}.`
    }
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
// `eventType` is local-only (not shipped): it just picks which dropdown
// source the Autocomplete reads from. Default is EVENT because events are
// the far more common case; the BSE flips to EXPOSURE_VISIT when they
// want the exposure-visit list instead.
function EMPTY_INVOICE() {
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
