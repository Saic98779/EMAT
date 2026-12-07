import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import {
  Box, Card, Table, TableHead, TableBody, TableRow, TableCell, Typography, Button,
  Alert, CircularProgress, Stack, IconButton, Tooltip, TextField, InputAdornment,
  Chip, Dialog, DialogTitle, DialogContent, DialogActions, Grid, MenuItem, Switch,
  FormControlLabel, Snackbar, Avatar, alpha,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import RefreshIcon from '@mui/icons-material/Refresh'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import SearchIcon from '@mui/icons-material/Search'
import SaveIcon from '@mui/icons-material/Save'
import CloseIcon from '@mui/icons-material/Close'
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined'
import PersonOutlineIcon from '@mui/icons-material/PersonOutline'
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined'
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined'
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined'
import ToggleOnOutlinedIcon from '@mui/icons-material/ToggleOnOutlined'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import { PageHeader, Mono } from '../../components/shared'
import { useVendors, useCreateVendor, useUpdateVendor, useDeleteVendor } from '../../queries'
import { STATES, districtsOf } from '../../geo'

// Initials for the vendor-card avatar in the dialog header. Falls back to
// company name if vendor name is blank, then to a dash.
function vendorInitials(v = {}) {
  const src = (v.vendorName || v.companyName || '').trim()
  if (!src) return '—'
  const words = src.split(/\s+/).filter(Boolean).slice(0, 2)
  return words.map((w) => w[0]).join('').toUpperCase() || '—'
}

const EMPTY_VENDOR = {
  vendorName: '', companyName: '',
  spocName: '', spocMobileNo: '',
  email: '', mobileNo: '',
  gstApplicable: true, gstNo: '', gstNotApplicableReason: '',
  panNo: '',
  address: '', district: '', state: '', pinCode: '',
  bankName: '', accountNumber: '', ifscCode: '', branchName: '',
  active: true,
}

// Format patterns used across the vendor form. Kept as constants so the
// same regex + human message power both the row validation and the per-
// field helperText hint.
const PATTERNS = {
  email:  { re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, msg: 'Enter a valid email' },
  mobile: { re: /^[6-9]\d{9}$/,               msg: '10 digits, starts with 6–9' },
  pin:    { re: /^[1-9]\d{5}$/,               msg: '6 digits, first digit 1–9' },
  gst:    { re: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, msg: '15-char GSTIN, e.g. 09AABCS3480N5ZS' },
  pan:    { re: /^[A-Z]{5}[0-9]{4}[A-Z]$/,    msg: '10-char PAN, e.g. AABCS3480N' },
  ifsc:   { re: /^[A-Z]{4}0[A-Z0-9]{6}$/,     msg: '11-char IFSC, e.g. SBIN0001234' },
  account:{ re: /^\d{9,18}$/,                 msg: 'Account number: 9–18 digits' },
}

// Client-side validation. Required fields are gated; optional fields are
// still pattern-checked once the user types something, so we don't ship
// malformed GSTINs / PANs to the backend.
function firstProblem(v) {
  if (!v.vendorName?.trim()) return 'Vendor name is required'
  if (!v.email?.trim()) return 'Email is required'
  if (!PATTERNS.email.re.test(v.email.trim())) return PATTERNS.email.msg
  if (v.gstApplicable === false && !v.gstNotApplicableReason?.trim()) {
    return 'GST reason is required when GST is not applicable'
  }
  const opt = (val, key, label) => {
    const s = String(val || '').trim()
    if (!s) return null
    if (!PATTERNS[key].re.test(s)) return `${label}: ${PATTERNS[key].msg}`
    return null
  }
  return (
    opt(v.mobileNo,      'mobile',  'Mobile') ||
    opt(v.spocMobileNo,  'mobile',  'SPOC Mobile') ||
    opt(v.pinCode,       'pin',     'Pincode') ||
    (v.gstApplicable !== false ? opt(v.gstNo, 'gst', 'GSTIN') : null) ||
    opt(v.panNo,         'pan',     'PAN') ||
    opt(v.ifscCode,      'ifsc',    'IFSC Code') ||
    opt(v.accountNumber, 'account', 'Account Number')
  )
}

// SDE-owned Vendor Management. Third-party vendors are the source-of-truth
// for who dispatches BSE offer letters and who logs in as a Manpower Agency.
export default function Vendors() {
  const { data: vendors = [], isLoading, isFetching, error, refetch } = useVendors()
  const createM = useCreateVendor()
  const updateM = useUpdateVendor()
  const deleteM = useDeleteVendor()

  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null) // vendor being edited, or `EMPTY_VENDOR` for new, or null when closed
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [toast, setToast] = useState({ severity: '', msg: '' })

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return vendors
    return vendors.filter((v) => [v.vendorName, v.companyName, v.spocName, v.email, v.gstNo]
      .some((f) => (f || '').toLowerCase().includes(term)))
  }, [vendors, q])

  const initialLoading = isLoading && vendors.length === 0
  const refetching = isFetching && vendors.length > 0

  const openCreate = useCallback(() => setEditing({ ...EMPTY_VENDOR }), [])
  const openEdit = useCallback((vendor) => setEditing({ ...EMPTY_VENDOR, ...vendor }), [])
  const closeDialog = useCallback(() => setEditing(null), [])

  const save = useCallback(async (values) => {
    const problem = firstProblem(values)
    if (problem) { setToast({ severity: 'warning', msg: problem }); return }
    try {
      // Backend returns `vendorId: null` on every row — `id` is the actual
      // primary key. Existing record ⇒ PUT; new record ⇒ POST.
      if (values.id) {
        await updateM.mutateAsync({ id: values.id, values })
        setToast({ severity: 'success', msg: `${values.vendorName} updated.` })
      } else {
        await createM.mutateAsync(values)
        setToast({ severity: 'success', msg: `${values.vendorName} added.` })
      }
      setEditing(null)
    } catch (err) {
      setToast({ severity: 'error', msg: err.message || 'Failed to save vendor.' })
    }
  }, [createM, updateM])

  const doDelete = useCallback(async () => {
    if (!deleteTarget?.id) return
    try {
      await deleteM.mutateAsync(deleteTarget.id)
      setToast({ severity: 'success', msg: `${deleteTarget.vendorName} removed.` })
      setDeleteTarget(null)
    } catch (err) {
      setToast({ severity: 'error', msg: err.message || 'Failed to delete vendor.' })
    }
  }, [deleteM, deleteTarget])

  const saving = createM.isPending || updateM.isPending
  const deleting = deleteM.isPending

  return (
    <Box>
      <PageHeader
        title="Vendors"
        subtitle={initialLoading ? 'Loading…' : `${filtered.length} vendor${filtered.length === 1 ? '' : 's'} configured`}
        action={
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" startIcon={refetching ? <CircularProgress size={16} /> : <RefreshIcon />}
              onClick={() => refetch()} disabled={isLoading}>
              {refetching ? 'Refreshing…' : 'Refresh'}
            </Button>
            <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>Add Vendor</Button>
          </Stack>
        }
      />

      <TextField
        size="small" placeholder="Search vendor name, company, GST, email…" value={q}
        onChange={(e) => setQ(e.target.value)}
        sx={{ mb: 2, maxWidth: 380 }}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>}>
          {error.message || 'Failed to load vendors'}
        </Alert>
      )}

      {initialLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : (
        <Card>
          <Table sx={{ '& tbody tr:last-of-type td': { border: 0 } }}>
            <TableHead>
              <TableRow>
                <TableCell>Vendor</TableCell>
                <TableCell>Contact</TableCell>
                <TableCell>GST</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.length === 0 && !error && (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 6 }}>
                    <Typography color="text.secondary">
                      {q ? `No vendors match “${q}”.` : 'No vendors yet. Click "Add Vendor" to create one.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((v) => (
                <TableRow key={v.id} hover onClick={() => openEdit(v)} sx={{ cursor: 'pointer' }}>
                  <TableCell>
                    <Typography fontWeight={700} fontSize="0.95rem">{v.vendorName || '—'}</Typography>
                    <Mono>{v.companyName || '—'}</Mono>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{v.spocName || '—'}</Typography>
                    <Mono>{v.email} · {v.spocMobileNo || v.mobileNo}</Mono>
                  </TableCell>
                  <TableCell><Mono>{v.gstNo || '—'}</Mono></TableCell>
                  <TableCell>
                    <Chip size="small" color={v.active ? 'success' : 'default'} variant={v.active ? 'filled' : 'outlined'}
                      label={v.active ? 'Active' : 'Inactive'} />
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={(e) => { e.stopPropagation(); openEdit(v) }}>
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" color="error"
                          onClick={(e) => { e.stopPropagation(); setDeleteTarget(v) }}>
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <VendorDialog
        open={!!editing}
        initial={editing}
        saving={saving}
        onClose={closeDialog}
        onSave={save}
      />

      <Dialog open={!!deleteTarget} onClose={() => !deleting && setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete vendor?</DialogTitle>
        <DialogContent>
          <Typography>
            <strong>{deleteTarget?.vendorName}</strong> will be permanently removed.
            This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</Button>
          <Button color="error" variant="contained" onClick={doDelete} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!toast.msg}
        autoHideDuration={7000}
        onClose={() => setToast({ severity: '', msg: '' })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={toast.severity || 'info'} variant="filled" onClose={() => setToast({ severity: '', msg: '' })}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </Box>
  )
}

// ── Editor dialog ───────────────────────────────────────────────────────────
// Perf shape (matches HoBseReview): each visible field is a memoized child
// component with stable `onSet` and `name` props. Typing in one field only
// re-renders that field's <Field> — the other 14 inputs skip because their
// props are shallow-equal from render to render.

function VendorDialog({ open, initial, saving, onClose, onSave }) {
  const [v, setV] = useState(initial || EMPTY_VENDOR)

  // Reset the draft whenever the dialog opens with a new record. `open` is in
  // the deps so re-opening on the same record also resets to the fresh copy.
  useEffect(() => {
    if (open) setV(initial || EMPTY_VENDOR)
  }, [open, initial])

  // A single stable setter. Cascading rules (state → clears district) live
  // here so the field callbacks stay dumb and identity-stable.
  const set = useCallback((name, value) => {
    setV((prev) => {
      if (name === 'state') return { ...prev, state: value, district: '' }
      return { ...prev, [name]: value }
    })
  }, [])

  const setActive = useCallback((_, checked) => set('active', checked), [set])
  const submit = useCallback(() => onSave(v), [onSave, v])

  // Districts recompute only when state changes, not on every keystroke.
  const districts = useMemo(() => (v.state ? districtsOf(v.state) : []), [v.state])

  // Use `id` (the real backend PK) — `vendorId` comes back null on every row.
  const isEdit = !!initial?.id
  const gstOn = v.gstApplicable !== false

  // Rough completeness readout so the user can see at a glance how much of
  // the record is filled. Doesn't gate submit — the row-level validator
  // (`firstProblem`) does — but surfaces progress on long forms.
  const completeness = useMemo(() => {
    const must = ['vendorName', 'email']
    const nice = ['companyName', 'spocName', 'spocMobileNo', 'mobileNo',
      'panNo', 'address', 'state', 'district', 'pinCode',
      'bankName', 'accountNumber', 'ifscCode', 'branchName']
    const gstField = gstOn ? 'gstNo' : 'gstNotApplicableReason'
    const all = [...must, gstField, ...nice]
    const filled = all.filter((k) => String(v[k] ?? '').trim()).length
    return Math.round((filled / all.length) * 100)
  }, [v, gstOn])

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth
      PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>

      {/* ── Hero header ───────────────────────────────────────────────── */}
      <Box sx={{
        px: 3, pt: 2.5, pb: 2,
        background: (t) => `linear-gradient(135deg, ${alpha(t.palette.primary.main, 0.08)} 0%, ${alpha(t.palette.primary.main, 0.02)} 100%)`,
        borderBottom: (t) => `1px solid ${alpha(t.palette.primary.main, 0.12)}`,
      }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <Avatar sx={{
            width: 52, height: 52,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            fontSize: '1.1rem', fontWeight: 700,
            boxShadow: (t) => `0 6px 16px ${alpha(t.palette.primary.main, 0.3)}`,
          }}>
            {vendorInitials(v) === '—' ? <BusinessOutlinedIcon /> : vendorInitials(v)}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h6" fontWeight={700} lineHeight={1.15} noWrap>
              {isEdit
                ? (v.vendorName || 'Edit vendor')
                : (v.vendorName?.trim() || 'Add new vendor')}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              {isEdit
                ? (v.companyName || 'Update company, SPOC, tax, address or bank details')
                : 'Capture company, SPOC, tax, address and bank details'}
            </Typography>
          </Box>
          <Chip
            size="small"
            icon={v.active
              ? <CheckCircleIcon sx={{ fontSize: 16 }} />
              : <RadioButtonUncheckedIcon sx={{ fontSize: 16 }} />}
            label={v.active ? 'Active' : 'Inactive'}
            sx={{
              bgcolor: v.active ? alpha('#10b981', 0.12) : 'grey.200',
              color: v.active ? '#047857' : 'text.secondary',
              fontWeight: 600,
              '& .MuiChip-icon': { color: 'inherit' },
            }}
          />
          <IconButton size="small" onClick={onClose} disabled={saving}
            sx={{ ml: 0.5 }}><CloseIcon fontSize="small" /></IconButton>
        </Stack>

        {/* Completeness bar + step markers */}
        <Box sx={{ mt: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
            <Typography variant="caption" color="text.secondary"
              sx={{ textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600, fontSize: '0.68rem' }}>
              Profile completeness
            </Typography>
            <Typography variant="caption" fontWeight={700} color="primary.main">
              {completeness}%
            </Typography>
          </Stack>
          <Box sx={{ height: 6, borderRadius: 3, bgcolor: (t) => alpha(t.palette.primary.main, 0.1), overflow: 'hidden' }}>
            <Box sx={{
              height: '100%', width: `${completeness}%`,
              bgcolor: 'primary.main',
              transition: 'width 220ms ease',
              borderRadius: 3,
            }} />
          </Box>
        </Box>
      </Box>

      {/* ── Form body ─────────────────────────────────────────────────── */}
      <DialogContent sx={{ px: 3, py: 2.5, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          <PanelSection icon={<BusinessOutlinedIcon />} title="Company" subtitle="Business name + registered entity">
            <Grid container spacing={2}>
              <GridCell><Field name="vendorName" value={v.vendorName} onSet={set} label="Vendor Name *" disabled={saving} /></GridCell>
              <GridCell><Field name="companyName" value={v.companyName} onSet={set} label="Company Name" disabled={saving} /></GridCell>
            </Grid>
          </PanelSection>

          <PanelSection icon={<PersonOutlineIcon />} title="Point of Contact" subtitle="SPOC + working contact numbers">
            <Grid container spacing={2}>
              <GridCell><Field name="spocName" value={v.spocName} onSet={set} label="SPOC Name" disabled={saving} /></GridCell>
              <GridCell><Field name="spocMobileNo" value={v.spocMobileNo} onSet={set} label="SPOC Mobile"
                disabled={saving} startAdornment="+91" /></GridCell>
              <GridCell><Field name="email" value={v.email} onSet={set} label="Email *" type="email" disabled={saving} /></GridCell>
              <GridCell><Field name="mobileNo" value={v.mobileNo} onSet={set} label="Mobile"
                disabled={saving} startAdornment="+91" /></GridCell>
            </Grid>
          </PanelSection>

          <PanelSection icon={<ReceiptLongOutlinedIcon />} title="Tax" subtitle="GSTIN + PAN">
            <Grid container spacing={2}>
              <Grid size={12}>
                <Box sx={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  bgcolor: gstOn ? alpha('#059669', 0.06) : alpha('#b45309', 0.06),
                  border: (t) => `1px solid ${alpha(gstOn ? '#059669' : '#b45309', 0.22)}`,
                  borderRadius: 2, px: 2, py: 1.25,
                }}>
                  <Box>
                    <Typography variant="body2" fontWeight={600}
                      color={gstOn ? '#047857' : '#92400e'}>
                      {gstOn ? 'GST registered' : 'GST not applicable'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {gstOn
                        ? 'Provide the 15-character GSTIN below.'
                        : 'A short reason is required instead of a GSTIN.'}
                    </Typography>
                  </Box>
                  <Switch
                    checked={gstOn}
                    onChange={(e) => set('gstApplicable', e.target.checked)}
                    disabled={saving}
                    color={gstOn ? 'success' : 'warning'}
                  />
                </Box>
              </Grid>
              {gstOn
                ? <GridCell><Field name="gstNo" value={v.gstNo} onSet={set}
                    label="GSTIN" disabled={saving} mono
                    placeholder="09AABCS3480N5ZS" /></GridCell>
                : <GridCell><Field name="gstNotApplicableReason" value={v.gstNotApplicableReason}
                    onSet={set} label="Reason GST is not applicable *"
                    disabled={saving} multiline minRows={2}
                    placeholder="e.g. Turnover below ₹40 lakh threshold" /></GridCell>}
              <GridCell><Field name="panNo" value={v.panNo} onSet={set} label="PAN"
                disabled={saving} mono placeholder="AABCS3480N" /></GridCell>
            </Grid>
          </PanelSection>

          <PanelSection icon={<PlaceOutlinedIcon />} title="Address" subtitle="Registered office + jurisdiction">
            <Grid container spacing={2}>
              <Grid size={12}>
                <Field name="address" value={v.address} onSet={set} label="Address"
                  multiline minRows={2} disabled={saving}
                  placeholder="Street, locality, landmark…" />
              </Grid>
              <GridCell sm={4}>
                <SelectField name="state" value={v.state} onSet={set} label="State" disabled={saving} options={STATES} />
              </GridCell>
              <GridCell sm={4}>
                <SelectField name="district" value={v.district} onSet={set} label="District"
                  disabled={saving || !v.state} options={districts}
                  helperText={!v.state ? 'Pick a state first' : undefined} />
              </GridCell>
              <GridCell sm={4}>
                <Field name="pinCode" value={v.pinCode} onSet={set} label="Pincode"
                  disabled={saving} mono placeholder="500001" />
              </GridCell>
            </Grid>
          </PanelSection>

          <PanelSection icon={<AccountBalanceOutlinedIcon />} title="Bank" subtitle="Payout destination for disbursements">
            <Grid container spacing={2}>
              <GridCell><Field name="bankName" value={v.bankName} onSet={set} label="Bank Name" disabled={saving} /></GridCell>
              <GridCell><Field name="branchName" value={v.branchName} onSet={set} label="Branch Name" disabled={saving} /></GridCell>
              <GridCell><Field name="accountNumber" value={v.accountNumber} onSet={set} label="Account Number"
                disabled={saving} mono placeholder="9–18 digits" /></GridCell>
              <GridCell><Field name="ifscCode" value={v.ifscCode} onSet={set} label="IFSC Code"
                disabled={saving} mono placeholder="SBIN0001234" /></GridCell>
            </Grid>
          </PanelSection>

          <PanelSection icon={<ToggleOnOutlinedIcon />} title="Visibility"
            subtitle={v.active
              ? 'Active vendors appear in BSE onboarding + disbursement dropdowns.'
              : 'Inactive vendors are hidden from dropdowns but kept on record.'}>
            <FormControlLabel
              control={<Switch checked={!!v.active} onChange={setActive} disabled={saving} />}
              label={<Typography variant="body2" fontWeight={500}>
                {v.active ? 'Active — available for use' : 'Inactive — hidden from dropdowns'}
              </Typography>}
            />
          </PanelSection>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, bgcolor: 'background.paper',
        borderTop: (t) => `1px solid ${t.palette.divider}` }}>
        <Typography variant="caption" color="text.secondary" sx={{ mr: 'auto' }}>
          {isEdit ? 'Changes save on submit — no draft is kept.' : 'A new vendor is created only after you click “Create vendor”.'}
        </Typography>
        <Button onClick={onClose} disabled={saving} color="inherit">Cancel</Button>
        <Button
          variant="contained"
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <SaveIcon />}
          onClick={submit}
          disabled={saving}
          sx={{ px: 2.5 }}
        >
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create vendor'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

// ── Grouped section panel used inside the vendor dialog ─────────────────────
// Each section is rendered as a card-like block with a soft icon tile, a
// title, a supporting line, and then the children (grid of fields). Pulls
// the dialog away from the "wall of inputs" feel.
const PanelSection = memo(function PanelSection({ icon, title, subtitle, children }) {
  return (
    <Box sx={{
      bgcolor: 'background.paper',
      border: (t) => `1px solid ${t.palette.divider}`,
      borderRadius: 2,
      p: 2,
    }}>
      <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mb: 1.75 }}>
        <Box sx={{
          width: 32, height: 32, borderRadius: 1.5,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          bgcolor: (t) => alpha(t.palette.primary.main, 0.08),
          color: 'primary.main', flexShrink: 0,
        }}>
          {icon}
        </Box>
        <Box>
          <Typography variant="subtitle2" fontWeight={700} lineHeight={1.2}>{title}</Typography>
          {subtitle && (
            <Typography variant="caption" color="text.secondary">{subtitle}</Typography>
          )}
        </Box>
      </Stack>
      {children}
    </Box>
  )
})

// ── Memoized field primitives ───────────────────────────────────────────────
// Each Field re-renders only when its own `value` (or a passed-through prop)
// changes. `onSet` and `name` are stable from the parent, so typing in one
// input doesn't trigger a re-render of the other 14.

const Field = memo(function Field({ name, value, onSet, label, mono, startAdornment, InputProps, sx, ...rest }) {
  const onChange = useCallback((e) => onSet(name, e.target.value), [name, onSet])
  const mergedInputProps = useMemo(() => {
    const out = { ...(InputProps || {}) }
    if (startAdornment && !out.startAdornment) {
      out.startAdornment = (
        <InputAdornment position="start">
          <Typography variant="caption" color="text.secondary" fontWeight={600}>
            {startAdornment}
          </Typography>
        </InputAdornment>
      )
    }
    if (mono) {
      out.sx = {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '0.88rem',
        ...(out.sx || {}),
      }
    }
    return out
  }, [startAdornment, mono, InputProps])
  return (
    <TextField
      size="small"
      fullWidth
      value={value ?? ''}
      onChange={onChange}
      label={label}
      InputProps={mergedInputProps}
      sx={{
        '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: 'background.paper' },
        ...sx,
      }}
      {...rest}
    />
  )
})

const SelectField = memo(function SelectField({ name, value, onSet, label, options, helperText, disabled }) {
  const onChange = useCallback((e) => onSet(name, e.target.value), [name, onSet])
  return (
    <TextField
      select
      size="small"
      fullWidth
      value={value ?? ''}
      onChange={onChange}
      label={label}
      helperText={helperText}
      disabled={disabled}
      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: 'background.paper' } }}
    >
      <MenuItem value=""><em>—</em></MenuItem>
      {options.map((o) => <MenuItem key={o} value={o}>{o}</MenuItem>)}
    </TextField>
  )
})

const GridCell = memo(function GridCell({ children, sm = 6 }) {
  return <Grid size={{ xs: 12, sm }}>{children}</Grid>
})

const Section = memo(function Section({ title, children }) {
  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="overline" color="text.secondary" sx={{ display: 'block', mb: 1.25, letterSpacing: '0.12em' }}>
        {title}
      </Typography>
      {children}
    </Box>
  )
})
