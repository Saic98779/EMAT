import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Box, Card, CardContent, Grid, Stack, Typography, Button,
  CircularProgress, Snackbar, Alert, TextField, InputAdornment,
  Table, TableHead, TableBody, TableRow, TableCell, FormControlLabel, Switch,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { SectionCard, Mono } from '../../components/shared'
import { DeskDecision, HoDecisionPanel, StageChip, StageRemark } from '../../components/DeskApproval'
import {
  useReviewerUpdateVendorDisbursement, useVendor, useVendorDisbursedTillDate, useVendorDisbursement,
} from '../../queries'
import { SIDBI_GSTIN, detailsOf, toInvoice } from '../../apis/vendorDisbursements'
import { deskOf, isApproved } from '../../apis/stageTransitions'
import { useAuth } from '../../auth'

// SIDBI HO's review page for a single salary disbursement note.
//
//   • HO Maker may correct the invoice and compliance, records the amount
//     recommended, then approves (→ HO Checker) or sends back to the Field
//     Manager.
//   • HO Checker reads the same note and gives the final approval, or sends it
//     back to HO Maker.
// Everything is read-only while the note is with another desk.

const QUEUE = '/sde/vendor-disbursements'

// YYYY-MM-DD in the browser's local timezone — used as `max` on the invoice
// date input so HO can't record a future-dated invoice.
function todayIso() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default function HoDisbursementReview() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, rawRole } = useAuth()
  const desk = rawRole === 'SIDBI_HO_CHECKER' ? 'HO_CHECKER' : 'HO_MAKER'

  const q = useVendorDisbursement(id)
  const updateM = useReviewerUpdateVendorDisbursement()
  const dto = q.data

  const [toast, setToast] = useState({ severity: '', msg: '' })
  const onDone = ({ kind, msg }) => setToast({ severity: kind, msg })

  const MAX_DATE = useMemo(() => todayIso(), [])

  // Only the fields HO Maker can touch. The form edits the first invoice; the
  // agency raises one per note.
  const [edit, setEdit] = useState({
    invoiceDate: '', invoiceNumber: '', invoiceValue: '',
    complianceTerms: 'No',
    recommendedDisbursementAmount: '',
  })
  useEffect(() => {
    if (!dto) return
    const first = dto.invoices?.[0] || {}
    setEdit({
      invoiceDate: (first.invoiceDate || '').slice(0, 10),
      invoiceNumber: first.invoiceNumber || '',
      invoiceValue: first.valueOfServiceItemsSupplied ?? '',
      complianceTerms: dto.complianceTerms || 'No',
      recommendedDisbursementAmount: dto.recommendedDisbursementAmount ?? '',
    })
  }, [dto])

  const setField = useCallback((name, value) => {
    setEdit((prev) => ({ ...prev, [name]: value }))
  }, [])

  const invoiceValueNum = numOrNull(edit.invoiceValue)
  const gstAmount = invoiceValueNum == null ? '' : +(invoiceValueNum * 0.18).toFixed(2)
  const invoiceTotal = invoiceValueNum == null ? '' : +(invoiceValueNum * 1.18).toFixed(2)

  // `dto` is stable across re-renders (react-query only swaps it on refetch),
  // which keeps the Annexure table's `memo` cold while HO types above it.
  const rows = useMemo(() => detailsOf(dto), [dto])
  const totalNet = useMemo(
    () => rows.reduce((sum, r) => sum + (Number(r.paymentToBse) || 0), 0),
    [rows],
  )

  const otherInvoices = (dto?.invoices || []).slice(1)
  const cap = invoiceTotal === '' ? null
    : +otherInvoices.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), invoiceTotal).toFixed(2)
  const amtNum = numOrNull(edit.recommendedDisbursementAmount)
  const amountOverCap = amtNum != null && cap != null && amtNum > cap
  const dateInFuture = !!edit.invoiceDate && edit.invoiceDate > MAX_DATE
  const problem = !edit.invoiceDate ? 'Enter the invoice date.'
    : dateInFuture ? 'Invoice Date can\'t be in the future.'
    : !String(edit.invoiceNumber).trim() ? 'Enter the invoice number.'
    : !(invoiceValueNum > 0) ? 'Enter a valid value of service.'
    : !(amtNum > 0) ? 'Enter the amount recommended for disbursement.'
    : amountOverCap ? `Amount Recommended exceeds the invoice total (₹${cap.toLocaleString('en-IN')}).`
    : null

  // PUT merges: only the fields sent here change. The note's own `status`
  // becomes APPROVED only with the final approval, and stops being so if an
  // already approved note is sent back.
  const patchNote = (patch) => updateM.mutateAsync({ id, patch })
  const recordDecision = async (approved) => {
    if (!approved) {
      if (isApproved(dto)) await patchNote({ status: 'On Hold' })
    } else if (desk === 'HO_CHECKER') {
      await patchNote({ status: 'APPROVED', approvedBy: user?.email || user?.username || 'HO Checker' })
    } else {
      await patchNote({
        invoices: [
          toInvoice({
            ...dto.invoices?.[0],
            invoiceDate: edit.invoiceDate,
            invoiceNumber: edit.invoiceNumber,
            valueOfServiceItemsSupplied: invoiceValueNum,
          }),
          ...otherInvoices,
        ],
        complianceTerms: edit.complianceTerms,
        recommendedDisbursementAmount: amtNum,
        recommendation: true,
      })
    }
  }

  if (q.isLoading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
  }
  if (q.error) {
    return (
      <Box>
        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(QUEUE)} sx={{ mb: 2 }}>Vendor Disbursements</Button>
        <Alert severity="error">{q.error.message || 'Failed to load disbursement'}</Alert>
      </Box>
    )
  }
  if (!dto) return null

  const withMe = deskOf('bseSalary', dto) === desk
  const canEdit = withMe && desk === 'HO_MAKER'

  return (
    <Box sx={{ pb: 9 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(QUEUE)} sx={{ mb: 2 }}>
        Vendor Disbursements
      </Button>

      <Card sx={{ mb: 2.5 }}>
        <CardContent>
          <Stack direction="row" alignItems="center" spacing={2} flexWrap="wrap">
            <Typography variant="h5">{dto.manpowerAgencyName || 'Vendor'}</Typography>
            <StageChip module="bseSalary" dto={dto} />
            <Box sx={{ flexGrow: 1 }} />
            <Typography variant="body2" color="text.secondary">
              Invoice {dto.invoiceNumber || '—'} · {formatDate(dto.invoiceDate)}
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      <Stack spacing={2.5}>
        <StageRemark module="bseSalary" dto={dto} />

        {/* Read-only sections — what the MPA submitted */}
        <VendorDetails dto={dto} />
        <AnnexureTable rows={rows} total={totalNet} />
        <DisbursementSummary dto={dto} total={totalNet} />

        {/* Editable sections — HO can modify these */}
        <InvoiceEditable
          date={edit.invoiceDate}
          number={edit.invoiceNumber}
          value={edit.invoiceValue}
          gstAmount={gstAmount}
          total={invoiceTotal}
          maxDate={MAX_DATE}
          dateError={dateInFuture ? 'Invoice date can\'t be in the future.' : null}
          onSet={setField}
          disabled={!canEdit}
        />
        <TdsAndComplianceEditable
          dto={dto}
          complianceTerms={edit.complianceTerms}
          onSet={setField}
          disabled={!canEdit}
        />
        <RecommendationBlock
          amount={edit.recommendedDisbursementAmount}
          cap={cap}
          amountError={amountOverCap
            ? `Cannot exceed the invoice total (₹${cap.toLocaleString('en-IN')}).`
            : null}
          onSet={setField}
          disabled={!canEdit}
        >
          {canEdit && (
            <DeskDecision
              module="bseSalary" dto={dto} desk="HO_MAKER" approveLabel="Approve & send to HO Checker"
              problem={problem} beforeMove={recordDecision} onDone={onDone}
            />
          )}
        </RecommendationBlock>
        {withMe && desk === 'HO_CHECKER' && (
          <HoDecisionPanel
            module="bseSalary" dto={dto} desk="HO_CHECKER"
            beforeMove={recordDecision} onDone={onDone}
          />
        )}
      </Stack>

      <Snackbar open={!!toast.msg} autoHideDuration={7000}
        onClose={() => setToast({ severity: '', msg: '' })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity={toast.severity || 'info'} variant="filled"
          onClose={() => setToast({ severity: '', msg: '' })}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </Box>
  )
}

// ── Read-only sections (what the MPA submitted) ─────────────────────────────

const VendorDetails = memo(function VendorDetails({ dto }) {
  const disbursedTillDateQ = useVendorDisbursedTillDate(dto.vendorId)
  const vendorQ = useVendor(dto.vendorId)
  return (
    <SectionCard title="Vendor Details" subtitle="As submitted by the Manpower Agency (read-only for HO).">
      <Grid container spacing={2}>
        <ReadField label="Manpower Agency Name" value={dto.manpowerAgencyName} span={6} />
        <ReadField label="GSTIN of the Agency" value={vendorQ.data?.gstNo || (dto.gstinNotApplicableReason ? 'Not applicable' : null)} span={3} mono />
        <ReadField label="GSTIN of SIDBI" value={SIDBI_GSTIN} span={3} mono />
        {dto.gstinNotApplicableReason && (
          <ReadField label="Reason GSTIN Not Applicable" value={dto.gstinNotApplicableReason} span={12} />
        )}
        <ReadField label="Sanctioned Amount" value={formatMoneyStr(dto.sanctionedAmount)} span={3} />
        <ReadField label="Disbursed Till Date" value={formatMoneyStr(disbursedTillDateQ.data)} span={3} />
        <ReadField label="Applicability of TDS" value={yesNo(dto.tdsApplicable)} span={3} />
        <ReadField label="Verified by (Field Manager)" value={dto.verifiedBy} span={3} />
        {dto.tdsNotApplicableReason && (
          <ReadField label="Reason TDS Not Applicable" value={dto.tdsNotApplicableReason} span={12} />
        )}
      </Grid>
    </SectionCard>
  )
})

const AnnexureTable = memo(function AnnexureTable({ rows, total }) {
  return (
    <SectionCard title="Annexure I — BSE-wise Details" subtitle="Submitted by the Manpower Agency.">
      {rows.length === 0 ? (
        <Alert severity="info">No BSE rows in this disbursement.</Alert>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Table
            size="small"
            sx={{
              minWidth: 1100,
              '& thead th': {
                bgcolor: 'grey.50', color: 'text.secondary',
                fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.06em',
                textTransform: 'uppercase',
              },
              '& tbody td': { fontVariantNumeric: 'tabular-nums' },
              '& tbody tr:last-of-type td': { borderBottom: 0 },
            }}
          >
            <TableHead>
              <TableRow>
                <TableCell width={40}>#</TableCell>
                <TableCell>BSE</TableCell>
                <TableCell>Salary Month</TableCell>
                <TableCell align="right">Working Days</TableCell>
                <TableCell align="right">Gross (₹)</TableCell>
                <TableCell align="right">TA (₹)</TableCell>
                <TableCell align="right">PF (₹)</TableCell>
                <TableCell align="right">Deductions (₹)</TableCell>
                <TableCell align="right">Additional (₹)</TableCell>
                <TableCell>Reason</TableCell>
                <TableCell align="right">Payment to BSE (₹)</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={r.id ?? i} hover>
                  <TableCell><Mono>{i + 1}</Mono></TableCell>
                  <TableCell>
                    <Typography fontWeight={600} fontSize="0.88rem">{r.bseName || '—'}</Typography>
                  </TableCell>
                  <TableCell>{[r.salaryMonth, r.salaryYear].filter(Boolean).join(' ') || '—'}</TableCell>
                  <TableCell align="right">{r.workingDays ?? '—'}</TableCell>
                  <TableCell align="right">{formatNumber(r.monthlySalary)}</TableCell>
                  <TableCell align="right">{formatNumber(r.travelAllowance)}</TableCell>
                  <TableCell align="right">{formatNumber(r.pf)}</TableCell>
                  <TableCell align="right">{formatNumber(r.deductionAmount)}</TableCell>
                  <TableCell align="right">{formatNumber(r.additionalAmount)}</TableCell>
                  <TableCell sx={{ color: r.additionalAmountReason ? 'text.primary' : 'text.disabled' }}>
                    {r.additionalAmountReason || '—'}
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {formatNumber(r.paymentToBse)}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow sx={{ bgcolor: 'grey.50' }}>
                <TableCell colSpan={10} align="right" sx={{ fontWeight: 700, letterSpacing: '0.04em' }}>TOTAL</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, color: 'primary.dark', fontSize: '0.95rem' }}>
                  ₹{total.toLocaleString('en-IN')}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Box>
      )}
    </SectionCard>
  )
})

const DisbursementSummary = memo(function DisbursementSummary({ dto, total }) {
  return (
    <SectionCard title="Disbursement Summary" subtitle="Auto-derived from Annexure I.">
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <ReadTextField label="Disbursement Sought (₹)"
            value={dto.disbursementSoughtIn ? Number(dto.disbursementSoughtIn).toLocaleString('en-IN') : total.toLocaleString('en-IN')}
            startAdornment="₹" strong />
        </Grid>
        <Grid size={{ xs: 12, sm: 8 }}>
          <ReadTextField label="Nature of Payment" value={dto.natureOfPayment || '—'} multiline />
        </Grid>
      </Grid>
    </SectionCard>
  )
})

// ── Editable sections (HO can modify these) ────────────────────────────────

const InvoiceEditable = memo(function InvoiceEditable({ date, number, value, gstAmount, total, maxDate, dateError, onSet, disabled }) {
  const commitDate = useCallback((v) => onSet('invoiceDate', v), [onSet])
  const commitNumber = useCallback((v) => onSet('invoiceNumber', v), [onSet])
  const commitValue = useCallback((v) => onSet('invoiceValue', v), [onSet])
  const dateInputProps = useMemo(() => (maxDate ? { max: maxDate } : undefined), [maxDate])
  return (
    <SectionCard title="Invoice Details" subtitle="Modifiable at HO Maker level. IGST and Total are auto-computed.">
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 3 }}>
          <LocalCommitField label="Invoice Date" type="date" value={date}
            onCommit={commitDate} disabled={disabled}
            error={!!dateError}
            helperText={dateError || undefined}
            inputProps={dateInputProps}
            InputLabelProps={INPUT_LABEL_SHRINK} />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <LocalCommitField label="Invoice Number" value={number}
            onCommit={commitNumber} disabled={disabled} />
        </Grid>
        <Grid size={{ xs: 12, sm: 2 }}>
          <LocalCommitField label="Value of Service" type="number" value={value}
            onCommit={commitValue} disabled={disabled}
            InputProps={INPUT_ADORN_RUPEE} />
        </Grid>
        <Grid size={{ xs: 12, sm: 2 }}>
          <ReadTextField label="IGST @18%"
            value={gstAmount === '' ? '' : formatNumber(gstAmount)}
            startAdornment="₹" />
        </Grid>
        <Grid size={{ xs: 12, sm: 2 }}>
          <ReadTextField label="Total Amount"
            value={total === '' ? '' : formatNumber(total)}
            startAdornment="₹" strong />
        </Grid>
      </Grid>
    </SectionCard>
  )
})

const TdsAndComplianceEditable = memo(function TdsAndComplianceEditable({ dto, complianceTerms, onSet, disabled }) {
  const compliant = String(complianceTerms || '').toLowerCase() === 'yes'
  const onToggle = useCallback((_, v) => onSet('complianceTerms', v ? 'Yes' : 'No'), [onSet])
  return (
    <SectionCard title="TDS & Compliance" subtitle="Compliance is modifiable at HO Maker level. TDS applicability is as stated by the Manpower Agency.">
      <Grid container spacing={2} alignItems="center">
        <ReadField label="Applicability of TDS" value={yesNo(dto.tdsApplicable)} span={3} />
        <ReadField label="Account Code" value={dto.accountCode || 'EX1909010'} span={3} mono />
        <Grid size={{ xs: 12, sm: 6 }}>
          <FormControlLabel
            control={<Switch checked={compliant} onChange={onToggle} disabled={disabled} />}
            label={compliant
              ? 'Compliance of pre-disbursement terms confirmed'
              : 'Compliance of pre-disbursement terms & conditions — not confirmed'}
          />
        </Grid>
      </Grid>
    </SectionCard>
  )
})

function RecommendationBlock({ amount, cap, amountError, onSet, disabled, children }) {
  // Controlled (updates on every keystroke) so the "over cap" helper turns
  // red live as HO types, instead of only after blur.
  const onAmountChange = useCallback((e) => {
    onSet('recommendedDisbursementAmount', e.target.value)
  }, [onSet])

  const helperText = amountError
    ? amountError
    : cap != null
      ? `Max ₹${cap.toLocaleString('en-IN')} (invoice total).`
      : 'Enter the amount to recommend for disbursement.'

  return (
    <SectionCard title="HO Maker — Recommendation" subtitle="Amount recommended for disbursement (≤ invoice total).">
      <Grid container spacing={1.5}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            fullWidth size="small"
            label="Amount Recommended (₹)"
            type="number"
            value={amount ?? ''}
            onChange={onAmountChange}
            disabled={disabled}
            error={!!amountError}
            helperText={helperText}
            InputProps={INPUT_ADORN_RUPEE}
            inputProps={{ min: 0, step: 1 }}
          />
        </Grid>
      </Grid>
      {children}
    </SectionCard>
  )
}

// Uncontrolled text/number field — holds its own value while typing and
// only calls `onCommit` on blur or Enter. Same pattern as CellMoney on the
// MPA raise page. External updates (e.g. dto refetch) still sync in via
// the `value` prop, guarded by `externalRef` so identical writes don't
// bounce the local state.
const LocalCommitField = memo(function LocalCommitField({
  value, onCommit, ...rest
}) {
  const [local, setLocal] = useState(value ?? '')
  const externalRef = useRef(value ?? '')

  useEffect(() => {
    const next = value ?? ''
    if (next !== externalRef.current) {
      externalRef.current = next
      setLocal(next)
    }
  }, [value])

  const commit = () => {
    if (local === externalRef.current) return
    externalRef.current = local
    onCommit(local)
  }

  return (
    <TextField
      fullWidth size="small"
      {...rest}
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (rest.type === 'number' && (e.key === '-' || e.key === '+' || e.key === 'e' || e.key === 'E')) {
          e.preventDefault(); return
        }
        if (e.key === 'Enter') { e.preventDefault(); commit() }
      }}
    />
  )
})

// Stable prop refs so the memoized fields don't invalidate on parent re-renders.
const INPUT_ADORN_RUPEE = {
  startAdornment: <InputAdornment position="start">₹</InputAdornment>,
}
const INPUT_LABEL_SHRINK = { shrink: true }

// ── Tiny helpers ───────────────────────────────────────────────────────────

function ReadField({ label, value, span = 6, mono }) {
  return (
    <Grid size={{ xs: 12, sm: span }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{label}</Typography>
      <Typography fontWeight={500} sx={mono ? { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '0.9rem' } : undefined}>
        {value || '—'}
      </Typography>
    </Grid>
  )
}

function ReadTextField({ label, value, startAdornment, strong, multiline }) {
  return (
    <TextField fullWidth size="small" label={label}
      value={value ?? ''} multiline={!!multiline} minRows={multiline ? 2 : undefined}
      InputProps={{
        readOnly: true,
        startAdornment: startAdornment ? <InputAdornment position="start">{startAdornment}</InputAdornment> : undefined,
      }}
      sx={strong
        ? { '& .MuiInputBase-root': { bgcolor: 'action.hover', fontWeight: 700, color: 'primary.dark' } }
        : { '& .MuiInputBase-root': { bgcolor: 'action.hover' } }}
    />
  )
}

// Null when the backend didn't send the flag.
const yesNo = (v) => (v === true ? 'Yes' : v === false ? 'No' : null)

function numOrNull(v) {
  if (v === '' || v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function formatNumber(v) {
  if (v == null || v === '') return '—'
  const n = Number(v)
  return Number.isFinite(n) ? n.toLocaleString('en-IN') : String(v)
}

function formatMoneyStr(v) {
  if (v == null || v === '') return '—'
  const n = Number(v)
  return Number.isFinite(n) ? `₹${n.toLocaleString('en-IN')}` : String(v)
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
