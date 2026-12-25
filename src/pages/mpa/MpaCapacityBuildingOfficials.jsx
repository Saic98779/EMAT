import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box, Card, CardContent, Grid, Stack, Typography, Button, Snackbar, Alert,
  Paper, CircularProgress, TextField, MenuItem, InputAdornment, Divider,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SendIcon from '@mui/icons-material/Send'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import { PageHeader } from '../../components/shared'
import { RaisedNotes, StageRemark } from '../../components/DeskApproval'
import { useAuth } from '../../auth'
import {
  useCreateCapacityBuildingOfficials, useUpdateCapacityBuildingOfficials,
  useCapacityBuildingOfficials, useMoveNote, useIAs,
  useMyVendor,
  useAppraisalGrantProposal,
  useDisbursementCapacityBuildingDisbursedTillDate,
} from '../../queries'
import { SIDBI_GSTIN, DEFAULT_ACCOUNT_CODE, toFormValues } from '../../apis/disbursementCapacityBuildingOfficials'

// Event Management Agency workspace — Disbursement Note for Capacity Building
// of IA officials.
//
// The agency name and GSTIN come from the logged-in vendor record, the
// sanctioned and disbursed amounts from the IA's own endpoints. The vendor
// record has no TDS flag, so the agency states it here. The IA itself isn't a
// row on the format, but the backend keys the note on `registrationId`, so the
// agency picks which event's IA this note is for.
//
// Rows 10-12 and 14 (amount recommended, account code, PMU event comments,
// recommendation) are NOT captured here — GT PMU and SIDBI HO Maker fill them
// on their own review screens. A note that comes back is corrected here and
// submitted again.

const EMPTY = {
  registrationId: '',
  gstinNotApplicableReason: '',
  sanctionedAmount: '',
  disbursedTillDate: '',
  natureOfPayment: '',
  invoiceDate: '',
  invoiceNumber: '',
  valueOfServiceItemsSupplied: '',
  tdsApplicable: '',
  tdsNotApplicableReason: '',
  compliancePreDisbursementTerms: '',
}

export default function MpaCapacityBuildingOfficials() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const listQ = useCapacityBuildingOfficials()
  const iaQ = useIAs()
  const myVendorQ = useMyVendor(user?.userId)
  const create = useCreateCapacityBuildingOfficials()
  const update = useUpdateCapacityBuildingOfficials()
  const move = useMoveNote('capacityBuildingOfficials')
  const busy = create.isPending || update.isPending || move.isPending

  // Row 1 — the agency is whoever is logged in.
  const agencyName = myVendorQ.data?.vendorName || ''
  const gstinOfAgency = myVendorQ.data?.gstNo || ''
  const vendorGstReason = myVendorQ.data?.gstNotApplicableReason || ''

  const iaOptions = useMemo(() => {
    const rows = iaQ.data || []
    return rows
      .map((r) => ({ value: r.id, label: r.name || String(r.id) }))
      .filter((o) => o.value != null)
      .sort((a, b) => String(a.label).localeCompare(String(b.label)))
  }, [iaQ.data])

  const [v, setV] = useState(EMPTY)
  // The note being corrected, or null when raising a new one.
  const [note, setNote] = useState(null)
  const [toast, setToast] = useState(null)

  const set = useCallback((name, value) => {
    setV((prev) => (prev[name] === value ? prev : { ...prev, [name]: value }))
  }, [])

  const myNotes = useMemo(
    () => (listQ.data || []).filter((r) => r.createdBy && r.createdBy === user?.username),
    [listQ.data, user?.username],
  )

  // 2026-12-08 — authoritative "Sanctioned Amount" + "Disbursed till Date"
  // sources. Backend split the IA grant into three columns + exposes a
  // running-total endpoint for Capacity Building disbursements. The
  // officials variant draws on the same `grantProposedCapacityBuilding`
  // budget as the IA-members variant, and the same running-total endpoint
  // is scoped per registration so it covers both halves of the CB pool.
  const grantProposalQ = useAppraisalGrantProposal(v.registrationId)
  const disbursedTillDateQ = useDisbursementCapacityBuildingDisbursedTillDate(v.registrationId)

  const onIaChange = useCallback((id) => {
    setV((prev) => ({ ...prev, registrationId: id, sanctionedAmount: '', disbursedTillDate: '' }))
  }, [])

  // Authoritative sanctioned amount — overlays once the grant-proposal
  // endpoint resolves. Returns null on IAs with no appraisal yet.
  useEffect(() => {
    if (!v.registrationId) return
    if (grantProposalQ.isLoading) return
    const next = grantProposalQ.data?.grantProposedCapacityBuilding
    if (next == null) return
    setV((prev) => (prev.sanctionedAmount === next ? prev : { ...prev, sanctionedAmount: next }))
  }, [v.registrationId, grantProposalQ.isLoading, grantProposalQ.data])

  // Authoritative running-total disbursed-till-date.
  useEffect(() => {
    if (!v.registrationId) return
    if (disbursedTillDateQ.isLoading) return
    const next = disbursedTillDateQ.data
    if (next == null) return
    setV((prev) => (prev.disbursedTillDate === next ? prev : { ...prev, disbursedTillDate: next }))
  }, [v.registrationId, disbursedTillDateQ.isLoading, disbursedTillDateQ.data])

  const value = num(v.valueOfServiceItemsSupplied)
  const igst = value != null ? +(value * 0.18).toFixed(2) : null
  const total = value != null ? +(value * 1.18).toFixed(2) : null
  // The reason on the vendor record stands until the agency types its own.
  const gstinReason = gstinOfAgency ? '' : (v.gstinNotApplicableReason || vendorGstReason)

  // Row 7 tracks the running amount until the agency edits the wording — after
  // that it's theirs, and only the explicit reset button re-seeds it.
  const natureTouchedRef = useRef(false)
  const suggestedNature = natureOfPaymentTemplate({ currentAmount: total })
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

  const startNew = () => {
    natureTouchedRef.current = false
    setNote(null)
    setV({ ...EMPTY, natureOfPayment: natureOfPaymentTemplate({ currentAmount: null }) })
  }

  const startEdit = (dto) => {
    const f = toFormValues(dto)
    // Standard wording keeps following the amount; the agency's own doesn't.
    natureTouchedRef.current = f.natureOfPayment !== natureOfPaymentTemplate({ currentAmount: num(f.totalAmount) })
    setNote(dto)
    setV({
      ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, f[k] ?? ''])),
      invoiceDate: f.invoiceDate.slice(0, 10),
    })
  }

  const problem = validate(v, { agencyName, gstinOfAgency, gstinReason })

  const submit = async () => {
    if (problem) { setToast({ kind: 'warning', msg: problem }); return }
    const values = {
      ...(note ? toFormValues(note) : null),
      ...v,
      eventManagementAgencyName: agencyName,
      gstinOfAgency,
      gstinNotApplicableReason: gstinReason,
      gstinOfSidbi: SIDBI_GSTIN,
      accountCodeForPayment: DEFAULT_ACCOUNT_CODE,
      disbursementSought: total,
    }
    try {
      if (note) {
        await update.mutateAsync({ id: note.id, values })
        await move.mutateAsync({ id: note.id, step: 'RAISED' })
      } else {
        await create.mutateAsync(values)
      }
      setToast({ kind: 'success', msg: 'Capacity building note submitted. The entry has moved to GT PMU.' })
      startNew()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      setToast({ kind: 'error', msg: e?.message || 'Failed to submit the note.' })
    }
  }

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto', pb: 10 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/mpa/disbursements')} sx={{ mb: 2 }}>Back</Button>

      <PageHeader
        title="Capacity Building of IA Officials"
        subtitle="Raise the disbursement note. It goes to GT PMU, then SIDBI HO Maker, then SIDBI HO Checker."
      />

      <RaisedNotes
        module="capacityBuildingOfficials" rows={myNotes} showIa
        editingId={note?.id} onEdit={startEdit} disabled={busy}
      />

      {note && (
        <Box sx={{ mb: 2.5 }}>
          <Alert
            severity="info" sx={{ mb: 1.5 }}
            action={<Button color="inherit" size="small" onClick={startNew} disabled={busy}>Cancel</Button>}
          >
            Correcting note {note.invoiceNumber}. Submitting sends the same note to GT PMU again.
          </Alert>
          <StageRemark module="capacityBuildingOfficials" dto={note} />
        </Box>
      )}

      <Stack spacing={2.5}>

        <SectionCard n={1} title="Event Management Agency">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 8 }}>
              <ReadField
                label="Event Management Agency Name"
                value={agencyName}
                helperText={myVendorQ.isLoading ? 'Resolving from your login…' : 'Autofilled from your login'}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <ReadField label="GSTIN of SIDBI" value={SIDBI_GSTIN} helperText="Autofilled" />
            </Grid>

            <Grid size={{ xs: 12, md: 4 }}>
              <ReadField
                label="GSTIN of the Agency"
                value={gstinOfAgency || (myVendorQ.isLoading ? '' : 'Not applicable')}
                helperText="Autofilled from your vendor record"
              />
            </Grid>
            {!gstinOfAgency && !myVendorQ.isLoading && (
              <Grid size={{ xs: 12, md: 8 }}>
                <TextField
                  fullWidth size="small" required
                  label="Reason GSTIN not applicable"
                  value={gstinReason}
                  onChange={(e) => set('gstinNotApplicableReason', e.target.value)}
                  helperText="Your vendor record has no GSTIN."
                />
              </Grid>
            )}

            <Grid size={12}>
              <Divider sx={{ my: 0.5 }} />
            </Grid>
            <Grid size={{ xs: 12, md: 8 }}>
              <TextField
                select fullWidth size="small" required
                label="Industry Association (event beneficiary)"
                value={v.registrationId}
                onChange={(e) => onIaChange(e.target.value)}
                helperText={iaQ.isLoading
                  ? 'Loading Industry Associations…'
                  : "Which IA's officials the event was run for."}
                disabled={iaQ.isLoading || !!note}
              >
                {iaOptions.length === 0 && !iaQ.isLoading && (
                  <MenuItem value="" disabled>No Industry Associations available</MenuItem>
                )}
                {iaOptions.map((o) => (
                  <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
                ))}
              </TextField>
            </Grid>
          </Grid>
        </SectionCard>

        <SectionCard n={2} title="Grant & Disbursement Totals">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <ReadMoneyField
                label="Sanctioned Amount"
                value={v.sanctionedAmount}
                helperText="Autofilled from the IA record"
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

        <SectionCard n={3} title="Nature of Payment">
          <TextField
            fullWidth multiline minRows={7} size="small" required
            label="Nature of Payment"
            value={v.natureOfPayment}
            onChange={(e) => onNatureChange(e.target.value)}
            helperText="Standard wording with the amount filled in. Replace the event-detail block and the remaining blank with what the event was. SIDBI HO Maker may revise this during review."
          />
          <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1 }}>
            <Button size="small" startIcon={<RestartAltIcon />} onClick={resetNature}>
              Reset to standard wording
            </Button>
          </Stack>
        </SectionCard>

        <SectionCard n={4} title="Invoice Details">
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
            <Grid size={{ xs: 12, md: 6 }}>
              <MoneyField
                label="Value of service / Items supplied"
                value={v.valueOfServiceItemsSupplied}
                onChange={(x) => set('valueOfServiceItemsSupplied', x)}
                required
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <MoneyField label="IGST @18%" value={igst ?? ''} readOnly helperText="Auto-calculated" />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <MoneyField label="Total Amount" value={total ?? ''} readOnly helperText="Auto-calculated" />
            </Grid>
          </Grid>
        </SectionCard>

        <SectionCard n={5} title="TDS & Compliance">
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField
                select fullWidth size="small" required
                label="Applicability of TDS"
                value={v.tdsApplicable === '' ? '' : v.tdsApplicable ? 'yes' : 'no'}
                onChange={(e) => set('tdsApplicable', e.target.value === 'yes')}
              >
                <MenuItem value="yes">Yes — TDS applicable</MenuItem>
                <MenuItem value="no">No — not applicable</MenuItem>
              </TextField>
            </Grid>
            {v.tdsApplicable === false && (
              <Grid size={{ xs: 12, md: 8 }}>
                <TextField
                  fullWidth size="small" required
                  label="Reason TDS not applicable"
                  value={v.tdsNotApplicableReason}
                  onChange={(e) => set('tdsNotApplicableReason', e.target.value)}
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
                value={v.compliancePreDisbursementTerms}
                onChange={(e) => set('compliancePreDisbursementTerms', e.target.value)}
                helperText="Describe compliance status. SIDBI HO Maker may edit during review."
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
        <Button color="inherit" onClick={() => navigate('/mpa/disbursements')}>Cancel</Button>
        <Button
          variant="contained"
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
          disabled={!!problem || busy}
          onClick={submit}
        >
          {busy ? 'Submitting…' : note ? 'Resubmit to GT PMU' : 'Submit for Approval'}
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

// Row 7 of the note format. The event-detail block and the trailing blank are
// the agency's to fill; the amount is substituted from the invoice.
function natureOfPaymentTemplate({ currentAmount }) {
  return `Payment towards Capacity Building of IA officials/members.

Detail about the event ____________

The present disbursement is of Rs.${fmt(currentAmount)}/- towards the organisation of ____________. The event impact assessment report has been submitted and is placed below.`
}

function validate(v, { agencyName, gstinOfAgency, gstinReason }) {
  if (!agencyName) return "Couldn't resolve your agency from your login."
  if (!gstinOfAgency && !gstinReason.trim()) return 'Give the reason GSTIN is not applicable.'
  if (!v.registrationId) return 'Pick the Industry Association.'
  if (!v.natureOfPayment?.trim()) return 'Enter the nature of payment.'
  if (!v.invoiceDate) return 'Enter the invoice date.'
  if (!v.invoiceNumber?.trim()) return 'Enter the invoice number.'
  if (!(num(v.valueOfServiceItemsSupplied) > 0)) return 'Enter the value of service / items supplied.'
  if (v.tdsApplicable === '') return 'Choose whether TDS is applicable.'
  if (v.tdsApplicable === false && !v.tdsNotApplicableReason.trim()) return 'Give the reason TDS is not applicable.'
  if (!v.compliancePreDisbursementTerms?.trim()) return 'Describe pre-disbursement compliance.'
  const sanctioned = num(v.sanctionedAmount)
  const already = num(v.disbursedTillDate)
  if (sanctioned != null && already != null) {
    const value = num(v.valueOfServiceItemsSupplied) || 0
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
