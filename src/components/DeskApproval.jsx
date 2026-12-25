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
import SendIcon from '@mui/icons-material/Send'
import UndoIcon from '@mui/icons-material/Undo'
import { PageHeader } from './shared'
import { useMoveNote } from '../queries'
import {
  DESK_LABEL, FLOWS, deskAfter, deskOf, isApproved, movesOf, stepLabel, stepOf,
} from '../apis/stageTransitions'
import { CONTENT_STATUS } from '../apis/contentStatus'

// Shared pieces of the disbursement approval flows. `module` is a key of
// FLOWS, which holds the order of the desks for each kind of note.

// Every reviewing desk sees the same queue and the same note; only the action
// panel (`renderAction`) differs, and it shows only while the note is with them.
//   query          list query of the module's notes
//   renderDetails  read-only view of one note
export function ApprovalQueue({ module, desk, title, query, renderDetails, renderAction }) {
  const { data: rows = [], isLoading, isFetching, error, refetch } = query
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('mine')
  const [expanded, setExpanded] = useState(() => new Set())
  const [toast, setToast] = useState(null)

  const mine = useMemo(() => rows.filter((r) => deskOf(module, r) === desk), [rows, module, desk])

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (tab === 'mine' ? mine : rows)
      .filter((r) => !term || [r.invoiceNumber, r.industryAssociationName, r.eventManagementAgencyName, r.detailsOfItems, r.natureOfPayment]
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
          : `${mine.length} note${mine.length === 1 ? '' : 's'} waiting for you`}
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
          size="small" placeholder="Search IA, invoice, details…" value={q}
          onChange={(e) => setQ(e.target.value)}
          sx={{ minWidth: 300 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
        />
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>}>
          {error.message || 'Failed to load the notes'}
        </Alert>
      )}

      {initialLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : (
        <Card variant="outlined" sx={{ overflowX: 'auto' }}>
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
                      {q ? `No notes match “${q}”.`
                        : tab === 'mine' ? 'Nothing is waiting for you.' : 'No notes yet.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {shown.map((r) => (
                <NoteRow
                  key={r.id}
                  module={module}
                  dto={r}
                  isOpen={expanded.has(r.id)}
                  onToggle={() => toggle(r.id)}
                >
                  <Box sx={{ p: 2.5 }}>
                    <Stack spacing={2}>
                      <StageRemark module={module} dto={r} />
                      {renderDetails(r)}
                      {deskOf(module, r) === desk && renderAction({ dto: r, onDone: setToast })}
                    </Stack>
                  </Box>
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

function NoteRow({ module, dto, isOpen, onToggle, children }) {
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
          {dto.eventManagementAgencyName && (
            <Typography variant="caption" color="text.secondary">{dto.eventManagementAgencyName}</Typography>
          )}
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
        <TableCell><StageChip module={module} dto={dto} /></TableCell>
      </TableRow>

      <TableRow>
        <TableCell colSpan={6} sx={{ p: 0, border: 0, bgcolor: 'grey.50' }}>
          <Collapse in={isOpen} timeout="auto" unmountOnExit>{children}</Collapse>
        </TableCell>
      </TableRow>
    </>
  )
}

// The raiser's own notes with where each one is now. Notes that came back can
// be corrected and submitted again. `showIa` is for raisers with more than one
// Industry Association.
export function RaisedNotes({ module, rows, editingId, onEdit, disabled, showIa }) {
  if (rows.length === 0) return null
  const raiser = FLOWS[module].desks[0]
  return (
    <Card variant="outlined" sx={{ mb: 2.5, overflowX: 'auto' }}>
      <Typography variant="subtitle1" fontWeight={700} sx={{ px: 2.5, pt: 2, pb: 1 }}>Notes already raised</Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ pl: 2.5 }}>Invoice</TableCell>
            {showIa && <TableCell>Industry Association</TableCell>}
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
              {showIa && <TableCell>{r.industryAssociationName || '—'}</TableCell>}
              <TableCell>{formatDate(r.invoiceDate)}</TableCell>
              <TableCell align="right">{formatMoney(r.totalAmount)}</TableCell>
              <TableCell><StageChip module={module} dto={r} /></TableCell>
              <TableCell align="right" sx={{ pr: 2.5 }}>
                {deskOf(module, r) === raiser && r.id !== editingId && (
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
}

// Approve / send-back buttons for a desk. `beforeMove(approved, remark)` saves
// the desk's own fields first: if it fails the note stays where it is.
// `approveRemark` is an optional comment that rides along with the approve
// move (shows up as `stageRemark` on the note for later desks to see).
export function DeskDecision({ module, dto, desk, approveLabel, problem, approveRemark, beforeMove, onDone }) {
  const move = useMoveNote(module)
  const [askRemark, setAskRemark] = useState(false)
  const [saving, setSaving] = useState(false)
  const { approve, revert } = movesOf(desk)
  const backTo = DESK_LABEL[deskAfter(module, revert)]
  const busy = saving || move.isPending

  const run = async (step, remark) => {
    setSaving(true)
    try {
      await beforeMove?.(step === approve, remark)
      await move.mutateAsync({ id: dto.id, step, remark })
      const next = deskAfter(module, step)
      onDone({
        kind: 'success',
        msg: next === 'DONE' ? 'Disbursement note approved.'
          : step === approve ? `Recommended. The entry has moved to ${DESK_LABEL[next]}.`
          : `The entry has been sent back to ${DESK_LABEL[next]}.`,
      })
    } catch (e) {
      onDone({ kind: 'error', msg: e?.message || 'Could not update the note.' })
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
          Send back to {backTo}
        </Button>
        <Button variant="contained" disabled={busy || !!problem}
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
          onClick={() => run(approve, approveRemark?.trim() || undefined)}>
          {approveLabel}
        </Button>
      </Stack>
      {askRemark && (
        <SendBackDialog
          to={backTo} busy={busy}
          onClose={() => setAskRemark(false)}
          onConfirm={(remark) => run(revert, remark)}
        />
      )}
    </>
  )
}

// `beforeMove` for notes that also have a status of their own. It becomes
// APPROVED only with the final approval, and stops being so if an approved
// note is sent back. `setStatus` is the module's status mutation.
export const syncStatus = ({ setStatus, desk, dto }) => async (approved, remarks) => {
  if (approved && desk === 'HO_CHECKER') {
    await setStatus.mutateAsync({ id: dto.id, status: CONTENT_STATUS.APPROVED })
  } else if (!approved && isApproved(dto)) {
    await setStatus.mutateAsync({ id: dto.id, status: CONTENT_STATUS.REVERT, remarks })
  }
}

// Decision panel for the two SIDBI HO desks, which only approve or send back.
// An optional remark rides with the approve move so the next desk (HO Checker
// or the raiser on final approval) can see what this desk said.
export function HoDecisionPanel({ module, dto, desk, beforeMove, onDone }) {
  const isChecker = desk === 'HO_CHECKER'
  const [remark, setRemark] = useState('')
  return (
    <SubCard title={`${isChecker ? 'HO Checker' : 'HO Maker'} — Your decision`} accent="primary">
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {isChecker
          ? 'Your approval is final and completes this disbursement note.'
          : 'Approving sends this note to HO Checker for the final decision.'}
      </Typography>
      <TextField
        fullWidth size="small" multiline minRows={2}
        label="Comments (optional)"
        placeholder={isChecker
          ? 'Any note to record with the final approval…'
          : 'Any note to forward to HO Checker…'}
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        inputProps={{ maxLength: 255 }}
        helperText={`${remark.length}/255`}
      />
      <DeskDecision
        module={module} dto={dto} desk={desk} beforeMove={beforeMove} onDone={onDone}
        approveRemark={remark}
        approveLabel={isChecker ? 'Approve' : 'Approve & send to HO Checker'}
      />
    </SubCard>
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

// The remark left with the last move, if any.
export function StageRemark({ module, dto }) {
  if (!dto.stageRemark) return null
  const step = stepOf(module, dto)
  return (
    <Alert severity={step.endsWith('REVERT') ? 'warning' : 'info'}>
      <strong>{stepLabel(module, step)}:</strong> {dto.stageRemark}
    </Alert>
  )
}

export function StageChip({ module, dto }) {
  const step = stepOf(module, dto)
  const color = deskAfter(module, step) === 'DONE' ? 'success'
    : step.endsWith('REVERT') ? 'warning'
    : 'info'
  return <Chip size="small" color={color} label={stepLabel(module, step)} sx={{ fontWeight: 700 }} />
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

export function FieldLabel({ children }) {
  return (
    <Typography variant="caption" color="text.secondary"
      sx={{ display: 'block', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem', fontWeight: 600, mb: 0.5 }}>
      {children}
    </Typography>
  )
}

export function Snippet({ label, value, prefix, strong, span }) {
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
