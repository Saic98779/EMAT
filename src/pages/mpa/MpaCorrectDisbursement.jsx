import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Alert, Box, Button, CircularProgress, Grid, Snackbar, Stack, Table, TableBody,
  TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SendIcon from '@mui/icons-material/Send'
import { PageHeader } from '../../components/shared'
import { StageRemark, SubCard, formatMoney } from '../../components/DeskApproval'
import { useAuth } from '../../auth'
import {
  useMoveNote, useMyVendor, useReviewerUpdateVendorDisbursement, useVendorDisbursement,
} from '../../queries'
import {
  detailsOf, netSalOf, toCorrectionPatch, toEditableRow,
} from '../../apis/vendorDisbursements'
import { deskOf } from '../../apis/stageTransitions'

// Manpower Agency — correct a salary note the Field Manager sent back, then
// submit the same note again. The BSEs and the month stay as raised.
export default function MpaCorrectDisbursement() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const noteQ = useVendorDisbursement(id)
  const vendorQ = useMyVendor(user?.userId)
  const dto = noteQ.data
  const back = () => navigate('/mpa/disbursements')
  // Kept here so the form stays up while the submitted note, which is no
  // longer with the agency, is reloaded.
  const [submitting, setSubmitting] = useState(false)

  const editable = dto && deskOf('bseSalary', dto) === 'MPA'
    && vendorQ.data?.id != null && String(dto.vendorId) === String(vendorQ.data.id)

  return (
    <Box sx={{ maxWidth: 1180, mx: 'auto', pb: 6 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={back} sx={{ mb: 2 }}>Disbursement Notes</Button>
      <PageHeader
        title="Correct Salary Disbursement Note"
        subtitle="Make the corrections asked for, then submit the note to the Field Manager again."
      />
      {noteQ.isLoading || vendorQ.isLoading
        ? <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
        : noteQ.error
          ? <Alert severity="error">{noteQ.error.message || 'Failed to load the note'}</Alert>
          : editable || submitting
            ? (
              <CorrectionForm
                key={id} dto={dto} vendor={vendorQ.data} onDone={back}
                submitting={submitting} setSubmitting={setSubmitting}
              />
            )
            : <Alert severity="info">This note is not waiting for a correction from you.</Alert>}
    </Box>
  )
}

const EDITABLE = [
  ['workingDays', 'Working Days'],
  ['pf', 'PF (₹)'],
  ['deductions', 'Deductions (₹)'],
  ['additionalAmount', 'Additional (₹)'],
]

const REASONS = [
  ['tdsNotApplicableReason', 'Reason TDS not applicable'],
  ['gstinNotApplicableReason', 'Reason GSTIN not applicable'],
]

function CorrectionForm({ dto, vendor, onDone, submitting, setSubmitting }) {
  const [original] = useState(() => detailsOf(dto).map(toEditableRow))
  const [rows, setRows] = useState(original)
  const [invoiceDate, setInvoiceDate] = useState((dto.invoices?.[0]?.invoiceDate || '').slice(0, 10))
  const [invoiceNumber, setInvoiceNumber] = useState(dto.invoices?.[0]?.invoiceNumber || '')
  // Only the reasons that apply to this note, by backend column.
  const [reasons, setReasons] = useState(() => ({
    ...(dto.tdsApplicable === false && { tdsNotApplicableReason: dto.tdsNotApplicableReason || '' }),
    ...(!vendor.gstNo && { gstinNotApplicableReason: dto.gstinNotApplicableReason || '' }),
  }))
  const [toast, setToast] = useState(null)
  const update = useReviewerUpdateVendorDisbursement()
  const move = useMoveNote('bseSalary')

  const today = new Date().toISOString().slice(0, 10)
  const hasTds = rows.some((r) => r.tds > 0)
  const total = +rows.reduce((sum, r) => sum + netSalOf(r), 0).toFixed(2)

  const setRow = (idx, name) => (e) => setRows((prev) => (
    prev.map((r, i) => (i === idx ? { ...r, [name]: e.target.value } : r))))

  const problem = (() => {
    if (!invoiceDate) return 'Enter the invoice date.'
    if (invoiceDate > today) return 'Invoice date can\'t be in the future.'
    if (!invoiceNumber.trim()) return 'Enter the invoice number.'
    for (const [key, label] of REASONS) {
      if (key in reasons && !reasons[key].trim()) return `Enter: ${label}.`
    }
    for (const r of rows) {
      const name = r.bseName || 'a BSE'
      if (EDITABLE.some(([key]) => Number(r[key]) < 0)) return `Amounts and days can't be negative for ${name}.`
      if (Number(r.workingDays) > 31) return `Working days can't be more than 31 for ${name}.`
      if (Number(r.additionalAmount) > 0 && !r.additionalReason.trim()) return `Give the reason for the additional amount for ${name}.`
      if (!(netSalOf(r) > 0)) return `Net salary must be more than zero for ${name}.`
    }
    return null
  })()

  const submit = async () => {
    setSubmitting(true)
    try {
      await update.mutateAsync({
        id: dto.id,
        patch: toCorrectionPatch(dto, {
          invoiceDate, invoiceNumber, reasons, rows: rows === original ? null : rows,
        }),
      })
      await move.mutateAsync({ id: dto.id, step: 'RAISED' })
      setToast({ kind: 'success', msg: 'Note submitted. The entry has moved to Field Manager.' })
      setTimeout(onDone, 1200)
    } catch (e) {
      setToast({ kind: 'error', msg: e?.message || 'Could not submit the note.' })
      setSubmitting(false)
    }
  }

  return (
    <Stack spacing={2}>
      <StageRemark module="bseSalary" dto={dto} />

      <SubCard title="Invoice">
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              fullWidth size="small" type="date" required label="Invoice Date"
              InputLabelProps={{ shrink: true }} inputProps={{ max: today }}
              value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              fullWidth size="small" required label="Invoice Number"
              value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Typography variant="caption" color="text.secondary">Invoice total with IGST @18%</Typography>
            <Typography fontWeight={700}>₹{formatMoney(+(total * 1.18).toFixed(2))}</Typography>
          </Grid>
          {REASONS.filter(([key]) => key in reasons).map(([key, label]) => (
            <Grid key={key} size={12}>
              <TextField
                fullWidth size="small" required label={label}
                value={reasons[key]}
                onChange={(e) => setReasons((prev) => ({ ...prev, [key]: e.target.value }))}
              />
            </Grid>
          ))}
        </Grid>
      </SubCard>

      <SubCard title="Annexure I — BSE-wise Details">
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 980 }}>
            <TableHead>
              <TableRow>
                <TableCell>BSE</TableCell>
                <TableCell>Month</TableCell>
                <TableCell align="right">Gross (₹)</TableCell>
                <TableCell align="right">TA (₹)</TableCell>
                {EDITABLE.map(([key, label]) => <TableCell key={key}>{label}</TableCell>)}
                <TableCell>Reason</TableCell>
                {hasTds && <TableCell align="right">TDS (₹)</TableCell>}
                <TableCell align="right">Net (₹)</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r, idx) => (
                <TableRow key={r.id ?? idx}>
                  <TableCell sx={{ fontWeight: 600 }}>{r.bseName || `BSE ${idx + 1}`}</TableCell>
                  <TableCell>{[r.salaryMonth, r.salaryYear].filter(Boolean).join(' ') || '—'}</TableCell>
                  <TableCell align="right">{formatMoney(r.grossSalary)}</TableCell>
                  <TableCell align="right">{formatMoney(r.travelAllowance)}</TableCell>
                  {EDITABLE.map(([key, label]) => (
                    <TableCell key={key}>
                      <TextField
                        size="small" type="number" value={r[key]} onChange={setRow(idx, key)}
                        inputProps={{ min: 0, 'aria-label': `${label} for ${r.bseName || `BSE ${idx + 1}`}` }}
                        sx={{ width: 110 }}
                      />
                    </TableCell>
                  ))}
                  <TableCell>
                    <TextField
                      size="small" value={r.additionalReason} onChange={setRow(idx, 'additionalReason')}
                      inputProps={{ 'aria-label': `Reason for ${r.bseName || `BSE ${idx + 1}`}` }}
                      sx={{ width: 170 }}
                    />
                  </TableCell>
                  {hasTds && <TableCell align="right">{formatMoney(r.tds)}</TableCell>}
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{formatMoney(netSalOf(r))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <Typography align="right" fontWeight={800} sx={{ mt: 1.5 }}>
          Disbursement sought: ₹{formatMoney(total)}
        </Typography>
      </SubCard>

      <Stack direction="row" spacing={1.5} alignItems="center">
        {problem && <Typography variant="caption" color="warning.main">{problem}</Typography>}
        <Box sx={{ flexGrow: 1 }} />
        <Button color="inherit" onClick={onDone} disabled={submitting}>Cancel</Button>
        <Button
          variant="contained" disabled={submitting || !!problem} onClick={submit}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
        >
          Resubmit to Field Manager
        </Button>
      </Stack>

      <Snackbar open={!!toast} autoHideDuration={7000} onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast && <Alert severity={toast.kind} variant="filled" onClose={() => setToast(null)}>{toast.msg}</Alert>}
      </Snackbar>
    </Stack>
  )
}
