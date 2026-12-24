import { useMemo, useState } from 'react'
import {
  Box, Card, Table, TableHead, TableBody, TableRow, TableCell, Typography,
  Button, Alert, CircularProgress, TextField, InputAdornment, Chip, Collapse,
  Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, Stack, Grid, Paper, Snackbar,
} from '@mui/material'
import RefreshIcon from '@mui/icons-material/Refresh'
import SearchIcon from '@mui/icons-material/Search'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined'
import SendIcon from '@mui/icons-material/Send'
import UndoIcon from '@mui/icons-material/Undo'
import { PageHeader } from './shared'
import ViewFileButton from './ViewFileButton'
import {
  useDisbursementCapex, useAppraisalGrantProposal,
  useDisbursementCapexDisbursedTillDate, useMoveCapex,
} from '../queries'
import {
  CAPEX_FILE_STAGE, capexDeskOf, capexStepOf, isLetter,
} from '../apis/disbursementCapex'
import { DESK_LABEL, DESK_MOVES, STEPS } from '../apis/stageTransitions'
import { filenameFromUrl, viewFile, viewFileUrl } from '../apis/files'

// Shared pieces of the CAPEX approval flow:
//   BSE → Field Manager → SDE → HO Maker → HO Checker
// Every reviewing desk sees the same queue and the same note; only the action
// panel (`renderAction`) differs.

export function CapexQueue({ desk, title, renderAction }) {
  const { data: rows = [], isLoading, isFetching, error, refetch } = useDisbursementCapex()
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('mine')
  const [expanded, setExpanded] = useState(() => new Set())
  const [toast, setToast] = useState(null)

  const mine = useMemo(() => rows.filter((r) => capexDeskOf(r) === desk), [rows, desk])

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (tab === 'mine' ? mine : rows)
      .filter((r) => !term || [r.invoiceNumber, r.industryAssociationName, r.detailsOfItems]
        .some((f) => (f || '').toLowerCase().includes(term)))
      .sort((a, b) => (b.invoiceDate || '').localeCompare(a.invoiceDate || ''))
  }, [rows, mine, tab, q])

  const toggle = (id) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const initialLoading = isLoading && rows.length === 0
  const refetching = isFetching && rows.length > 0

  return (
    <Box>
      <PageHeader
        title={title}
        subtitle={initialLoading ? 'Loading…'
          : `${mine.length} CAPEX note${mine.length === 1 ? '' : 's'} waiting for you`}
        action={
          <Button variant="outlined"
            startIcon={refetching ? <CircularProgress size={16} /> : <RefreshIcon />}
            onClick={() => refetch()} disabled={isLoading}>
            {refetching ? 'Refreshing…' : 'Refresh'}
          </Button>}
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
          size="small" placeholder="Search IA, invoice, items…" value={q}
          onChange={(e) => setQ(e.target.value)}
          sx={{ minWidth: 300 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
        />
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>}>
          {error.message || 'Failed to load CAPEX notes'}
        </Alert>
      )}

      {initialLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : (
        <Card variant="outlined" sx={{ overflow: 'hidden' }}>
          <Table sx={{
            '& thead th': {
              bgcolor: 'grey.50', color: 'text.secondary',
              fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em',
              textTransform: 'uppercase', py: 1.25,
              borderBottom: '1px solid', borderColor: 'divider',
            },
            '& tbody td': { py: 1.5 },
          }}>
            <TableHead>
              <TableRow>
                <TableCell width={48} />
                <TableCell>Industry Association</TableCell>
                <TableCell>Invoice</TableCell>
                <TableCell align="right" width={140}>Total (₹)</TableCell>
                <TableCell align="right" width={160}>Recommended (₹)</TableCell>
                <TableCell width={210}>Stage</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 6 }}>
                    <Typography color="text.secondary">
                      {q ? `No CAPEX notes match “${q}”.`
                        : tab === 'mine' ? 'Nothing is waiting for you.' : 'No CAPEX notes yet.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {shown.map((r) => (
                <NoteRow
                  key={r.id}
                  dto={r}
                  isOpen={expanded.has(r.id)}
                  onToggle={() => toggle(r.id)}
                >
                  <CapexNoteDetails dto={r}>
                    {capexDeskOf(r) === desk && renderAction({ dto: r, onDone: setToast })}
                  </CapexNoteDetails>
                </NoteRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Snackbar open={!!toast} autoHideDuration={7000} onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast && <Alert severity={toast.kind} variant="filled" onClose={() => setToast(null)}>{toast.msg}</Alert>}
      </Snackbar>
    </Box>
  )
}

function NoteRow({ dto, isOpen, onToggle, children }) {
  return (
    <>
      <TableRow hover onClick={onToggle}
        sx={{
          cursor: 'pointer',
          '& td': { borderBottom: isOpen ? 'none' : undefined },
          bgcolor: isOpen ? 'action.hover' : 'transparent',
        }}>
        <TableCell>
          <IconButton size="small" onClick={(e) => { e.stopPropagation(); onToggle() }}
            aria-label={isOpen ? 'Close note' : 'Open note'}>
            {isOpen ? <KeyboardArrowUpIcon fontSize="small" /> : <KeyboardArrowDownIcon fontSize="small" />}
          </IconButton>
        </TableCell>
        <TableCell>
          <Typography fontWeight={700} fontSize="0.95rem">{dto.industryAssociationName || '—'}</Typography>
        </TableCell>
        <TableCell>
          <Typography variant="body2">{dto.invoiceNumber || '—'}</Typography>
          <Typography variant="caption" color="text.secondary">{formatDate(dto.invoiceDate)}</Typography>
        </TableCell>
        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
          {formatMoney(dto.totalAmount)}
        </TableCell>
        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
          {formatMoney(dto.amountRecommendedForDisbursement)}
        </TableCell>
        <TableCell><CapexStageChip dto={dto} /></TableCell>
      </TableRow>

      <TableRow>
        <TableCell colSpan={6} sx={{ p: 0, border: 0, bgcolor: 'grey.50' }}>
          <Collapse in={isOpen} timeout="auto" unmountOnExit>{children}</Collapse>
        </TableCell>
      </TableRow>
    </>
  )
}

// Everything recorded on a note so far, read-only, then the desk's own panel.
function CapexNoteDetails({ dto, children }) {
  // Sanctioned amount and running total live on their own endpoints, the same
  // ones the BSE form uses.
  const grantProposalQ = useAppraisalGrantProposal(dto.registrationId)
  const disbursedTillDateQ = useDisbursementCapexDisbursedTillDate(dto.registrationId)
  const invoices = Array.isArray(dto.invoices) ? dto.invoices : []
  const attachments = Array.isArray(dto.capexItemAttachments) ? dto.capexItemAttachments : []
  const letters = attachments.filter(isLetter)
  const photos = attachments.filter((f) => !isLetter(f))

  return (
    <Box sx={{ p: 2.5 }}>
      <Stack spacing={2}>
        {dto.stageRemark && (
          <Alert severity={capexStepOf(dto).endsWith('REVERT') ? 'warning' : 'info'}>
            <strong>{STEPS[capexStepOf(dto)].label}:</strong> {dto.stageRemark}
          </Alert>
        )}

        {invoices.map((inv, idx) => (
          <SubCard key={idx} title={`Invoice #${idx + 1}${invoices.length > 1 ? ` of ${invoices.length}` : ''}`}>
            <Grid container spacing={2.5}>
              <Snippet label="Invoice Date" value={formatDate(inv.invoiceDate)} />
              <Snippet label="Invoice Number" value={inv.invoiceNumber} />
              <Snippet label="Value of Service" value={formatMoney(inv.valueOfServiceItemsSupplied)} prefix="₹" />
              <Snippet label="IGST @18%" value={formatMoney(inv.igstAt18Percent)} prefix="₹" />
              <Snippet label="Total" value={formatMoney(inv.totalAmount)} prefix="₹" strong />
              <Snippet label="Details of Items" value={inv.detailsOfItems || inv.eventOrExposureVisitName} span={{ xs: 12 }} />
              <Grid size={12}>
                <FileGroup label="Invoice copy" dto={dto} files={inv.invoiceFile ? [inv.invoiceFile] : []} />
              </Grid>
            </Grid>
          </SubCard>
        ))}

        <SubCard title="Photographs & IA request letter">
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, md: 6 }}><FileGroup label="Photographs of CAPEX items" dto={dto} files={photos} /></Grid>
            <Grid size={{ xs: 12, md: 6 }}><FileGroup label="IA reimbursement request letter" dto={dto} files={letters} /></Grid>
          </Grid>
        </SubCard>

        <SubCard title="CAPEX Summary">
          <Grid container spacing={2.5}>
            <Snippet label="Grand Total (Σ Invoice Totals)" value={formatMoney(dto.totalAmount)} prefix="₹" strong />
            <Snippet label="Sanctioned (CAPEX split)" value={formatMoney(grantProposalQ.data?.grantProposedCapex ?? dto.sanctionedAmount)} prefix="₹" />
            <Snippet label="Disbursed till Date" value={formatMoney(disbursedTillDateQ.data ?? dto.disbursedTillDate ?? 0)} prefix="₹" />
            <Snippet label="Compliance" value={dto.preDisbursementCompliance} span={{ xs: 12 }} />
          </Grid>
        </SubCard>

        {dto.gtCapexVerificationComments && (
          <SubCard title="Field Manager — CAPEX Verification">
            <Typography sx={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{dto.gtCapexVerificationComments}</Typography>
          </SubCard>
        )}

        {dto.recommendation === true && (
          <SubCard title="SDE — Recommendation">
            <Grid container spacing={2.5}>
              <Snippet label="Amount Recommended" value={formatMoney(dto.amountRecommendedForDisbursement)} prefix="₹" strong />
              <Snippet label="Account Code" value={dto.accountCode} />
            </Grid>
          </SubCard>
        )}

        {children}
      </Stack>
    </Box>
  )
}

export function FileGroup({ label, dto, files }) {
  return (
    <Box>
      <FieldLabel>{label}</FieldLabel>
      {files.length === 0
        ? <Typography variant="body2" color="text.disabled">Not uploaded</Typography>
        : files.map((f) => <StoredFile key={f} dto={dto} name={f} />)}
    </Box>
  )
}

// A stored value is a file name; full URLs are opened as they are.
export function StoredFile({ dto, name, action }) {
  const isUrl = /^https?:\/\//.test(name)
  return (
    <Stack direction="row" alignItems="center" spacing={0.75}>
      <InsertDriveFileOutlinedIcon fontSize="small" color="primary" />
      <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>{isUrl ? filenameFromUrl(name) : name}</Typography>
      <ViewFileButton text onView={() => (isUrl
        ? viewFileUrl(name)
        : viewFile(dto.registrationId, CAPEX_FILE_STAGE, dto.id, name))} />
      {action}
    </Stack>
  )
}

// Approve / send-back buttons for a desk. `beforeMove(approved)` saves the
// desk's own fields first: if it fails the note stays where it is.
export function CapexDecision({ dto, desk, approveLabel, problem, beforeMove, onDone }) {
  const move = useMoveCapex()
  const [askRemark, setAskRemark] = useState(false)
  const [saving, setSaving] = useState(false)
  const { approve, revert } = DESK_MOVES[desk]
  const busy = saving || move.isPending

  const run = async (step, remark) => {
    setSaving(true)
    try {
      await beforeMove?.(step === approve)
      await move.mutateAsync({ id: dto.id, step, remark })
      const next = STEPS[step].desk
      onDone({
        kind: 'success',
        msg: next === 'DONE' ? 'CAPEX note approved.'
          : step === approve ? `Recommended. The entry has moved to ${DESK_LABEL[next]}.`
          : `The entry has been sent back to ${DESK_LABEL[next]}.`,
      })
    } catch (e) {
      onDone({ kind: 'error', msg: e?.message || 'Could not update the CAPEX note.' })
    } finally {
      setSaving(false)
      setAskRemark(false)
    }
  }

  return (
    <>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 2 }}>
        {problem && <Typography variant="caption" color="warning.main">{problem}</Typography>}
        <Box sx={{ flexGrow: 1 }} />
        <Button color="warning" variant="outlined" startIcon={<UndoIcon />}
          disabled={busy} onClick={() => setAskRemark(true)}>
          Send back to {DESK_LABEL[STEPS[revert].desk]}
        </Button>
        <Button variant="contained" disabled={busy || !!problem}
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
          onClick={() => run(approve)}>
          {approveLabel}
        </Button>
      </Stack>
      {askRemark && (
        <SendBackDialog
          to={DESK_LABEL[STEPS[revert].desk]} busy={busy}
          onClose={() => setAskRemark(false)}
          onConfirm={(remark) => run(revert, remark)}
        />
      )}
    </>
  )
}

function SendBackDialog({ to, busy, onClose, onConfirm }) {
  const [remark, setRemark] = useState('')
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Send back to {to}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus fullWidth required multiline minRows={3} margin="dense"
          label="What needs to be corrected?"
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          // Backend column limit.
          inputProps={{ maxLength: 255 }}
          helperText={`${remark.length}/255`}
        />
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button color="warning" variant="contained" disabled={busy || !remark.trim()}
          onClick={() => onConfirm(remark)}>
          {busy ? 'Sending…' : 'Send back'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

// ── Building blocks ────────────────────────────────────────────────────────

export function CapexStageChip({ dto }) {
  const step = capexStepOf(dto)
  const color = step === 'HO_CHECKER_APPROVED' ? 'success'
    : step.endsWith('REVERT') ? 'warning'
    : 'info'
  return <Chip size="small" color={color} label={STEPS[step].label} sx={{ fontWeight: 700 }} />
}

export function SubCard({ title, accent, children }) {
  return (
    <Paper variant="outlined" sx={{
      p: 2,
      borderColor: accent === 'primary' ? 'primary.light' : 'divider',
      bgcolor: 'background.paper', borderRadius: 1.5,
    }}>
      <Typography variant="overline" sx={{
        display: 'block', mb: 1.5,
        color: accent === 'primary' ? 'primary.dark' : 'text.secondary',
        fontWeight: 700, letterSpacing: '0.1em',
      }}>{title}</Typography>
      {children}
    </Paper>
  )
}

function FieldLabel({ children }) {
  return (
    <Typography variant="caption" color="text.secondary"
      sx={{ display: 'block', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem', fontWeight: 600, mb: 0.5 }}>
      {children}
    </Typography>
  )
}

function Snippet({ label, value, prefix, strong, span }) {
  const isEmpty = value == null || value === '' || value === '—'
  return (
    <Grid size={span ?? { xs: 12, sm: 6, md: 4, lg: 2 }}>
      <FieldLabel>{label}</FieldLabel>
      <Typography sx={{
        fontWeight: strong ? 700 : 500,
        fontSize: strong ? '0.95rem' : '0.88rem',
        color: isEmpty ? 'text.disabled' : 'text.primary',
        fontVariantNumeric: 'tabular-nums', wordBreak: 'break-word',
      }}>
        {prefix && !isEmpty && <Box component="span" sx={{ color: 'text.secondary', mr: 0.5 }}>{prefix}</Box>}
        {isEmpty ? '—' : value}
      </Typography>
    </Grid>
  )
}

export function formatMoney(v) {
  if (v == null || v === '') return '—'
  const n = Number(v)
  return Number.isFinite(n) ? n.toLocaleString('en-IN') : String(v)
}

export function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
