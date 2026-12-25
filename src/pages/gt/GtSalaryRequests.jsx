import { memo, useMemo, useState } from 'react'
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog,
  DialogActions, DialogContent, DialogTitle, InputAdornment, Snackbar,
  Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material'
import RefreshIcon from '@mui/icons-material/Refresh'
import SearchIcon from '@mui/icons-material/Search'
import { PageHeader, Mono } from '../../components/shared'
import { useAuth } from '../../auth'
import { DeskDecision, StageChip, StageRemark } from '../../components/DeskApproval'
import { useVendorDisbursements, useReviewerUpdateVendorDisbursement } from '../../queries'
import { detailsOf } from '../../apis/vendorDisbursements'
import { deskOf } from '../../apis/stageTransitions'

// GT Field Team — Salary Requests queue.
//
// Flow: Manpower Agency raises → Field Manager verifies here → HO Maker →
// HO Checker. The Field Manager can also send a note back to the agency.

const withGt = (row) => deskOf('bseSalary', row) === 'GT'

export default function GtSalaryRequests() {
  const { user } = useAuth()
  const { data: rows = [], isLoading, isFetching, error, refetch } = useVendorDisbursements()

  const [q, setQ] = useState('')
  const [tab, setTab] = useState('pending')
  const [review, setReview] = useState(null)
  const [toast, setToast] = useState({ severity: '', msg: '' })

  const buckets = useMemo(() => {
    const pending = rows.filter(withGt)
    const others = rows.filter((r) => !withGt(r))
    return { pending, others }
  }, [rows])
  const currentRows = tab === 'pending' ? buckets.pending : buckets.others

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    const base = !term ? currentRows : currentRows.filter((r) =>
      [r.manpowerAgencyName, r.invoiceNumber, r.gstinOfAgency, r.natureOfPayment]
        .some((f) => (f || '').toLowerCase().includes(term)),
    )
    // Newest first — sort by invoiceDate (ISO string sorts lexicographically),
    // falling back to record `id` so freshly-created notes (same date) still
    // land on top.
    return [...base].sort((a, b) => {
      const da = a.invoiceDate || ''
      const db = b.invoiceDate || ''
      if (da !== db) return db.localeCompare(da)
      return (b.id ?? 0) - (a.id ?? 0)
    })
  }, [currentRows, q])

  const initialLoading = isLoading && rows.length === 0
  const refetching = isFetching && rows.length > 0

  return (
    <Box>
      <PageHeader
        title="BSE Salary Requests"
        subtitle={initialLoading
          ? 'Loading…'
          : `${buckets.pending.length} awaiting Field Manager verification · ${buckets.others.length} with other desks`}
        action={
          <Button variant="outlined"
            startIcon={refetching ? <CircularProgress size={16} /> : <RefreshIcon />}
            onClick={() => refetch()} disabled={isLoading}>
            {refetching ? 'Refreshing…' : 'Refresh'}
          </Button>
        }
      />

      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap' }}>
        <Chip
          label={`Pending (${buckets.pending.length})`}
          color={tab === 'pending' ? 'primary' : 'default'}
          variant={tab === 'pending' ? 'filled' : 'outlined'}
          onClick={() => setTab('pending')}
          sx={{ fontWeight: 700 }}
        />
        <Chip
          label={`Others (${buckets.others.length})`}
          color={tab === 'others' ? 'primary' : 'default'}
          variant={tab === 'others' ? 'filled' : 'outlined'}
          onClick={() => setTab('others')}
          sx={{ fontWeight: 700 }}
        />
        <Box sx={{ flexGrow: 1 }} />
        <TextField
          size="small" placeholder="Search agency, invoice, GSTIN…"
          value={q} onChange={(e) => setQ(e.target.value)}
          sx={{ minWidth: 300 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
        />
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={
          <Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>
        }>
          {error.message || 'Failed to load salary requests'}
        </Alert>
      )}

      {initialLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : (
        <Card sx={{ overflowX: 'auto' }}>
          <Table sx={{ '& tbody tr:last-of-type td': { border: 0 } }}>
            <TableHead>
              <TableRow>
                <TableCell>Manpower Agency</TableCell>
                <TableCell>Invoice</TableCell>
                <TableCell align="right">Amount Sought</TableCell>
                <TableCell>Stage</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 6 }}>
                    <Typography color="text.secondary">
                      {tab === 'pending'
                        ? 'No salary requests waiting for Field Manager verification.'
                        : 'No other salary requests yet.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((r) => (
                <QueueRow key={r.id} row={r} onOpen={() => setReview(r)} />
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <ReviewDialog
        open={!!review}
        row={review}
        gtUsername={user?.username}
        onClose={() => setReview(null)}
        onToast={setToast}
      />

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

// ── Row ────────────────────────────────────────────────────────────────────
const QueueRow = memo(function QueueRow({ row, onOpen }) {
  const details = detailsOf(row)
  const total = row.disbursementSoughtIn
    ? Number(row.disbursementSoughtIn)
    : details.reduce((sum, d) => sum + (Number(d.paymentToBse) || 0), 0)
  const pending = withGt(row)

  return (
    <TableRow hover onClick={onOpen} sx={{ cursor: 'pointer' }}>
      <TableCell>
        <Typography fontWeight={700} fontSize="0.95rem">{row.manpowerAgencyName || '—'}</Typography>
        <Mono>{row.gstinOfAgency || '—'}</Mono>
      </TableCell>
      <TableCell>
        <Typography variant="body2">{row.invoiceNumber || '—'}</Typography>
        <Mono>{row.invoiceDate ? String(row.invoiceDate).slice(0, 10) : '—'}</Mono>
      </TableCell>
      <TableCell align="right">
        <Mono>₹{total.toLocaleString('en-IN')}</Mono>
      </TableCell>
      <TableCell>
        <StageChip module="bseSalary" dto={row} />
      </TableCell>
      <TableCell align="right">
        <Button size="small" variant={pending ? 'contained' : 'text'}
          onClick={(e) => { e.stopPropagation(); onOpen() }}
          sx={{ textTransform: 'none' }}>
          {pending ? 'Review' : 'View'}
        </Button>
      </TableCell>
    </TableRow>
  )
})

// ── Review dialog ──────────────────────────────────────────────────────────
// Read-only list of the BSE rows, then verify (records `verifiedBy`) or send
// back to the agency.
function ReviewDialog({ open, row, gtUsername, onClose, onToast }) {
  const updateM = useReviewerUpdateVendorDisbursement()
  if (!row) return null
  const details = detailsOf(row)

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth
      PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: '0.14em' }}>
              Field Manager verification
            </Typography>
            <Typography variant="h6" fontWeight={700} noWrap>{row.manpowerAgencyName || '—'}</Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              Invoice {row.invoiceNumber || '—'} · {row.invoiceDate ? String(row.invoiceDate).slice(0, 10) : '—'}
            </Typography>
          </Box>
          <StageChip module="bseSalary" dto={row} />
        </Stack>
      </DialogTitle>

      <DialogContent dividers>
        {row.stageRemark && <Box sx={{ mb: 2 }}><StageRemark module="bseSalary" dto={row} /></Box>}
        {(row.tdsNotApplicableReason || row.gstinNotApplicableReason) && (
          <Box sx={{ mb: 2 }}>
            {row.tdsNotApplicableReason && (
              <Typography variant="body2">Reason TDS not applicable: {row.tdsNotApplicableReason}</Typography>
            )}
            {row.gstinNotApplicableReason && (
              <Typography variant="body2">Reason GSTIN not applicable: {row.gstinNotApplicableReason}</Typography>
            )}
          </Box>
        )}
        {details.length === 0 ? (
          <Alert severity="info">No BSE rows on this note.</Alert>
        ) : (
          <Stack spacing={2}>
            {details.map((d, i) => {
              const k = detailKey(d, i)
              return (
                <Card key={k} variant="outlined">
                  <CardContent sx={{ py: 1.5 }}>
                    <Stack direction="row" spacing={2} alignItems="center">
                      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                        <Typography fontWeight={700}>{d.bseName || `BSE ${i + 1}`}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {[d.salaryMonth, d.salaryYear].filter(Boolean).join(' ') || '—'} · {d.workingDays ?? '—'} working days · ₹{Number(d.paymentToBse || 0).toLocaleString('en-IN')}
                        </Typography>
                      </Box>
                    </Stack>
                  </CardContent>
                </Card>
              )
            })}
          </Stack>
        )}
        {withGt(row) && (
          <DeskDecision
            module="bseSalary" dto={row} desk="GT" approveLabel="Verify & send to HO Maker"
            beforeMove={(approved) => (approved
              ? updateM.mutateAsync({ id: row.id, patch: { verifiedBy: gtUsername || 'GT' } })
              : null)}
            onDone={({ kind, msg }) => {
              onToast({ severity: kind, msg })
              if (kind === 'success') onClose()
            }}
          />
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3 }}>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}

// ── Helpers ────────────────────────────────────────────────────────────────

// Stable identifier for a detail row within one note. GET rows carry `id`;
// fall back to index for POST-shaped rows (which don't).
function detailKey(d, index) {
  if (d?.id != null) return `id:${d.id}`
  if (d?.bseId) return `bse:${d.bseId}`
  return `idx:${index}`
}
