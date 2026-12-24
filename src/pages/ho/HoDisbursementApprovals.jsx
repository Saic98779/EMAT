import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Card, Table, TableHead, TableBody, TableRow, TableCell, Box, Typography,
  Button, Alert, CircularProgress, Stack, TextField, InputAdornment, Chip,
} from '@mui/material'
import RefreshIcon from '@mui/icons-material/Refresh'
import SearchIcon from '@mui/icons-material/Search'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { PageHeader, Mono } from '../../components/shared'
import { StageChip } from '../../components/DeskApproval'
import { useAuth } from '../../auth'
import { useVendorDisbursements } from '../../queries'
import { deskOf } from '../../apis/stageTransitions'

const ACTION_SX = { whiteSpace: 'nowrap', minWidth: 0, textTransform: 'none' }

// SIDBI HO's queue for salary disbursement notes, for both HO desks:
// Manpower Agency → Field Manager → HO Maker → HO Checker.
export default function HoDisbursementApprovals() {
  const navigate = useNavigate()
  const { data: rows = [], isLoading, isFetching, error, refetch } = useVendorDisbursements()
  const { rawRole } = useAuth()
  const desk = rawRole === 'SIDBI_HO_CHECKER' ? 'HO_CHECKER' : 'HO_MAKER'
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('mine')

  const mine = useMemo(() => rows.filter((r) => deskOf('bseSalary', r) === desk), [rows, desk])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    const base = tab === 'mine' ? mine : rows
    if (!term) return base
    return base.filter((r) => [r.manpowerAgencyName, r.invoiceNumber, r.natureOfPayment]
      .some((f) => (f || '').toLowerCase().includes(term)))
  }, [rows, mine, tab, q])

  const initialLoading = isLoading && rows.length === 0
  const refetching = isFetching && rows.length > 0

  return (
    <Box>
      <PageHeader
        title="Vendor Disbursements"
        subtitle={initialLoading
          ? 'Loading…'
          : `${mine.length} disbursement note${mine.length === 1 ? '' : 's'} waiting for you`}
        action={
          <Button variant="outlined" startIcon={refetching ? <CircularProgress size={16} /> : <RefreshIcon />}
            onClick={() => refetch()} disabled={isLoading}>
            {refetching ? 'Refreshing…' : 'Refresh'}
          </Button>
        }
      />

      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
        {[['mine', `Pending with you (${mine.length})`], ['all', `All (${rows.length})`]].map(([key, label]) => (
          <Chip key={key} label={label} onClick={() => setTab(key)}
            color={tab === key ? 'primary' : 'default'}
            variant={tab === key ? 'filled' : 'outlined'}
            sx={{ fontWeight: 700 }} />
        ))}
        <Box sx={{ flexGrow: 1 }} />
        <TextField
          size="small" placeholder="Search agency, invoice…" value={q}
          onChange={(e) => setQ(e.target.value)}
          sx={{ minWidth: 300 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
        />
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>}>
          {error.message || 'Failed to load vendor disbursements'}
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
                <TableCell align="right">Total (₹)</TableCell>
                <TableCell align="right">Recommended (₹)</TableCell>
                <TableCell>Stage</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.length === 0 && !error && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 6 }}>
                    <Typography color="text.secondary">
                      {q ? `No disbursements match “${q}”.` : tab === 'mine' ? 'Nothing is waiting for you.' : 'No vendor disbursement requests yet.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((r) => (
                <TableRow key={r.id} hover onClick={() => navigate(`/sde/vendor-disbursements/${r.id}`)} sx={{ cursor: 'pointer' }}>
                  <TableCell>
                    <Typography fontWeight={700} fontSize="0.95rem">{r.manpowerAgencyName || '—'}</Typography>
                    <Mono>{r.gstinOfAgency || '—'}</Mono>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{r.invoiceNumber || '—'}</Typography>
                    <Mono>{formatDate(r.invoiceDate)}</Mono>
                  </TableCell>
                  <TableCell align="right"><Mono>{formatMoney(r.disbursementSoughtIn)}</Mono></TableCell>
                  <TableCell align="right"><Mono>{formatMoney(r.totalAmount)}</Mono></TableCell>
                  <TableCell align="right"><Mono>{formatMoney(r.recommendedDisbursementAmount)}</Mono></TableCell>
                  <TableCell><StageChip module="bseSalary" dto={r} /></TableCell>
                  <TableCell align="right">
                    <Button size="small" variant="outlined" startIcon={<VisibilityOutlinedIcon />}
                      onClick={(e) => { e.stopPropagation(); navigate(`/sde/vendor-disbursements/${r.id}`) }} sx={ACTION_SX}>
                      Review
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </Box>
  )
}

function formatMoney(v) {
  if (v == null || v === '') return '—'
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v)
  return `₹${n.toLocaleString('en-IN')}`
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
