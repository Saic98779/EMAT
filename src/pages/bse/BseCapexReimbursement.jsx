import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box, Card, CardContent, Grid, Stack, Typography, Button, Snackbar, Alert,
  Paper, CircularProgress, TextField, MenuItem, InputAdornment, Divider,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SendIcon from '@mui/icons-material/Send'
import { PageHeader } from '../../components/shared'
import {
  useCreateDisbursementCapex, useDisbursementCapex,
  useDisbursementCapexByRegistration, useBseMyIndustryAssociations,
} from '../../queries'

// BSE workspace — Reimbursement of CAPEX to IA.
//
// Backend:
//   GET  /disbursement-capex                         → enumerate IAs for dropdown
//   GET  /disbursement-capex/registration/{regUuid}  → autofill for picked IA
//   POST /disbursement-capex                         → create new note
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
        if (reg.id == null) return null
        return {
          id: reg.id,
          name: reg.industryAssociationName || `IA #${reg.id}`,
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
    invoiceDate: '',
    invoiceNumber: '',
    detailsOfItems: '',
    valueOfServiceItems: '',
    tdsApplicable: '',
    tdsNotApplicableReason: '',
    preDisbursementCompliance: '',
  })
  const [toast, setToast] = useState(null)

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
  useEffect(() => {
    if (!v.registrationId) return
    if (iaCapexQ.isLoading) return
    if (prefilledForRef.current === v.registrationId) return

    setV((prev) => ({
      ...prev,
      gstinIa: priorSummary.gstinIa ?? '',
      gstinNotApplicable: priorSummary.gstinNotApplicable ?? false,
      gstinNotApplicableReason: priorSummary.gstinNotApplicableReason ?? '',
      sanctionedAmount: priorSummary.sanctionedAmount ?? '',
      disbursedTillDate: priorSummary.disbursedTillDate ?? '',
      tdsApplicable: priorSummary.tdsApplicable ?? '',
      tdsNotApplicableReason: priorSummary.tdsNotApplicableReason ?? '',
    }))
    prefilledForRef.current = v.registrationId
  }, [v.registrationId, iaCapexQ.isLoading, priorSummary])

  const value = num(v.valueOfServiceItems)
  const igst = value != null ? +(value * 0.18).toFixed(2) : null
  const total = value != null ? +(value * 1.18).toFixed(2) : null

  const problem = validate(v)

  const submit = async () => {
    if (problem) { setToast({ kind: 'warning', msg: problem }); return }
    try {
      await create.mutateAsync({
        ...v,
        gstinSidbi: SIDBI_GSTIN,
        accountCode: DEFAULT_ACCOUNT_CODE,
        disbursementSought: total,
        igstAmount: igst,
        totalAmount: total,
      })
      setToast({ kind: 'success', msg: 'CAPEX reimbursement note submitted.' })
      setTimeout(() => navigate('/bse/disbursals'), 1200)
    } catch (e) {
      setToast({ kind: 'error', msg: e?.message || 'Failed to submit CAPEX note.' })
    }
  }

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto', pb: 10 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/bse')} sx={{ mb: 2 }}>Back</Button>

      <PageHeader
        title="Disbursement Note Format for Reimbursement of CAPEX to IA"
        subtitle="Raise the CAPEX reimbursement note. Routes to GT Field Manager (verification) → SIDBI SDE (recommendation)."
      />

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
              error={iaCapexQ.error}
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

        <SectionCard n={3} title="Invoice Details">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 3 }}>
              <TextField
                fullWidth size="small" type="date" required
                label="Invoice Date"
                InputLabelProps={{ shrink: true }}
                value={v.invoiceDate}
                onChange={(e) => set('invoiceDate', e.target.value)}
                inputProps={{ max: new Date().toISOString().slice(0, 10) }}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <TextField
                fullWidth size="small" required
                label="Invoice Number"
                value={v.invoiceNumber}
                onChange={(e) => set('invoiceNumber', e.target.value)}
              />
            </Grid>
            <Grid size={12}>
              <TextField
                fullWidth size="small" required
                label="Details of Items"
                value={v.detailsOfItems}
                onChange={(e) => set('detailsOfItems', e.target.value)}
                placeholder="e.g. Printer, laptops, projector"
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <MoneyField
                label="Value of service / Items"
                value={v.valueOfServiceItems}
                onChange={(x) => set('valueOfServiceItems', x)}
                required
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <MoneyField label="IGST @18%" value={igst ?? ''} readOnly helperText="Auto-calculated" />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <MoneyField label="Total Amount" value={total ?? ''} readOnly helperText="Auto-calculated" />
            </Grid>
          </Grid>
        </SectionCard>

        <SectionCard n={4} title="Nature of Payment (reference)">
          <TextField
            fullWidth multiline minRows={5} size="small"
            value={natureOfPaymentTemplate({
              sanctioned: v.sanctionedAmount,
              disbursed: v.disbursedTillDate,
              currentAmount: total,
              items: v.detailsOfItems,
              iaName: loginIa?.name
                || myIas.find((m) => m.id === v.registrationId)?.name,
            })}
            InputProps={{ readOnly: true, sx: { fontFamily: 'monospace', fontSize: '0.85rem' } }}
            helperText="Preview of the standard CAPEX narrative. Not stored on the backend — for reviewer reference only."
          />
        </SectionCard>

        <SectionCard n={5} title="TDS & Compliance">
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
          startIcon={create.isPending ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
          disabled={!!problem || create.isPending}
          onClick={submit}
        >
          {create.isPending ? 'Submitting…' : 'Submit for Approval'}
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

// Small info strip above Grant & Disbursement Totals that explains where
// the autofilled numbers came from — or why they're missing.
const PriorNotesBanner = memo(function PriorNotesBanner({ loading, error, summary }) {
  if (loading) {
    return (
      <Alert severity="info" variant="outlined" sx={{ mb: 2 }}
        icon={<CircularProgress size={16} />}>
        Loading IA CAPEX record…
      </Alert>
    )
  }
  if (error) {
    return (
      <Alert severity="warning" variant="outlined" sx={{ mb: 2 }}>
        Couldn't fetch this IA's CAPEX record from the dedicated endpoint
        (<code>GET /disbursement-capex/registration/&#123;uuid&#125;</code>).
        Falling back to the shared list — autofilled fields still work.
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
  return (
    <Alert severity="warning" variant="outlined" sx={{ mb: 2 }}>
      No CAPEX record yet for this IA — autofilled fields will show as blank
      until the IA record carries them.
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
      sx={{ '& .MuiInputBase-root': { bgcolor: 'action.hover' } }}
    />
  )
})

// ── Helpers ────────────────────────────────────────────────────────────────

function validate(v) {
  if (!v.registrationId) return 'Pick the Industry Association.'
  if (!v.invoiceDate) return 'Enter the invoice date.'
  if (!v.invoiceNumber?.trim()) return 'Enter the invoice number.'
  if (!v.detailsOfItems?.trim()) return 'Enter the details of items.'
  if (num(v.valueOfServiceItems) == null) return 'Enter the value of service / items.'
  if (!v.preDisbursementCompliance?.trim()) return 'Describe pre-disbursement compliance.'
  // Sanction / disbursed values are autofilled from the IA record — we
  // only enforce the balance check when both are present.
  const sanctioned = num(v.sanctionedAmount)
  const already = num(v.disbursedTillDate)
  if (sanctioned != null && already != null) {
    const value = num(v.valueOfServiceItems) || 0
    const total = +(value * 1.18).toFixed(2)
    const balance = sanctioned - already
    if (balance > 0 && total > balance) {
      return `Total (₹${total.toLocaleString('en-IN')}) exceeds remaining sanction balance (₹${balance.toLocaleString('en-IN')}).`
    }
  }
  return null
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
