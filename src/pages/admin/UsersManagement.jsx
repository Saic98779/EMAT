import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import {
  Box, Card, Table, TableHead, TableBody, TableRow, TableCell, Typography, Button,
  Alert, CircularProgress, Stack, TextField, InputAdornment, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions, Grid, MenuItem, Snackbar,
  IconButton, Avatar, Tooltip, alpha,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import RefreshIcon from '@mui/icons-material/Refresh'
import SearchIcon from '@mui/icons-material/Search'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import PhoneIphoneIcon from '@mui/icons-material/PhoneIphone'
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined'
import PeopleOutlineIcon from '@mui/icons-material/PeopleOutline'
import ClearIcon from '@mui/icons-material/Clear'
import { PageHeader } from '../../components/shared'
import { useAuth } from '../../auth'
import { useAllUsers, useCreateUser, useUpdateUserStatus } from '../../queries'
import { ROLES } from '../../apis/users'
import { STATES, districtsOf } from '../../geo'

// Administrator-owned user directory. Lists everyone + opens a dialog to
// create new accounts, and enables or disables them. No edit / delete yet —
// backend doesn't expose UPDATE / DELETE for users.
//
// Role dropdown mirrors the backend enum (`apis/users.ROLES`) so admins
// can provision every supported role including ADMINISTER itself. Labels
// are the human-readable name; values are the enum strings the backend
// persists.
const ROLE_OPTIONS = [
  { value: ROLES.ADMINISTRATOR,    label: 'Administrator' },
  { value: ROLES.GT_FIELD_TEAM,    label: 'Field Manager' },
  { value: ROLES.GT_PMU,           label: 'PMU' },
  { value: ROLES.BSE,              label: 'BSE (Field Officer)' },
  { value: ROLES.MANPOWER_AGENCY,  label: 'Manpower Agency' },
  { value: ROLES.CLUSTER_EXPERT,   label: 'Cluster Expert' },
  { value: ROLES.SIDBI_SDE,        label: 'SIDBI SDE' },
  { value: ROLES.SIDBI_RO,         label: 'SIDBI RO' },
  { value: ROLES.SIDBI_HO_MAKER,   label: 'SIDBI HO Maker' },
  { value: ROLES.SIDBI_HO_CHECKER, label: 'SIDBI HO Checker' },
]
const ROLE_LABEL = Object.fromEntries(ROLE_OPTIONS.map((r) => [r.value, r.label]))

// Semantic colour per role family. Short-code (small chip) + full word
// in the lookup keeps the grid scannable without going rainbow — each
// family stays on one hue so the eye can group by organisation.
//   • ADMINISTRATOR   — rose      (privileged)
//   • SIDBI_*         — indigo    (bank-side reviewers)
//   • GT_*            — violet    (Grant Thornton)
//   • BSE             — emerald   (field officer)
//   • MANPOWER_AGENCY — amber     (vendor-side)
//   • CLUSTER_EXPERT  — teal      (external advisor)
const ROLE_THEME = {
  [ROLES.ADMINISTRATOR]:    { color: '#e11d48', bg: '#fff1f3', short: 'ADMIN' },
  [ROLES.SIDBI_SDE]:        { color: '#4338ca', bg: '#eef2ff', short: 'SDE' },
  [ROLES.SIDBI_RO]:         { color: '#4338ca', bg: '#eef2ff', short: 'RO' },
  [ROLES.SIDBI_HO_MAKER]:   { color: '#4338ca', bg: '#eef2ff', short: 'HO·M' },
  [ROLES.SIDBI_HO_CHECKER]: { color: '#4338ca', bg: '#eef2ff', short: 'HO·C' },
  [ROLES.GT_FIELD_TEAM]:    { color: '#7c3aed', bg: '#f3e8ff', short: 'FM' },
  [ROLES.GT_PMU]:           { color: '#7c3aed', bg: '#f3e8ff', short: 'PMU' },
  [ROLES.BSE]:              { color: '#059669', bg: '#ecfdf5', short: 'BSE' },
  [ROLES.MANPOWER_AGENCY]:  { color: '#b45309', bg: '#fffbeb', short: 'MPA' },
  [ROLES.CLUSTER_EXPERT]:   { color: '#0d9488', bg: '#f0fdfa', short: 'CE' },
}
const DEFAULT_ROLE_THEME = { color: '#475569', bg: '#f1f5f9', short: '—' }
const themeFor = (role) => ROLE_THEME[role] || DEFAULT_ROLE_THEME

function initialsOf(u) {
  const a = (u.firstName || '').trim()
  const b = (u.lastName || '').trim()
  if (a || b) return ((a[0] || '') + (b[0] || '')).toUpperCase() || '?'
  const user = (u.username || '').trim()
  return (user[0] || '?').toUpperCase()
}

const EMPTY_USER = {
  username: '', password: '',
  firstName: '', lastName: '',
  email: '', contactNo: '',
  state: '', district: '',
  role: '',
}

const PATTERNS = {
  email:    { re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,     msg: 'Enter a valid email.' },
  mobile:   { re: /^[6-9]\d{9}$/,                   msg: '10 digits, starts with 6–9.' },
  username: { re: /^[A-Za-z0-9._-]{3,40}$/,         msg: 'Use letters, numbers, dots, dashes or underscores (3–40 chars).' },
}

// Minimum policy — kept defensive on the FE so admins don't accidentally
// create trivial passwords. Backend has its own policy; this is just
// fail-fast guidance before the round trip.
function passwordProblem(pw) {
  const s = String(pw || '')
  if (s.length < 8) return 'Password must be at least 8 characters.'
  if (!/[A-Z]/.test(s)) return 'Password must contain an uppercase letter.'
  if (!/[a-z]/.test(s)) return 'Password must contain a lowercase letter.'
  if (!/\d/.test(s))    return 'Password must contain a digit.'
  return ''
}

function firstProblem(v) {
  if (!v.username?.trim()) return 'Username is required.'
  if (!PATTERNS.username.re.test(v.username.trim())) return PATTERNS.username.msg
  const pw = passwordProblem(v.password)
  if (pw) return pw
  if (!v.firstName?.trim()) return 'First name is required.'
  if (!v.lastName?.trim())  return 'Last name is required.'
  if (!v.email?.trim())     return 'Email is required.'
  if (!PATTERNS.email.re.test(v.email.trim())) return PATTERNS.email.msg
  if (v.contactNo && !PATTERNS.mobile.re.test(v.contactNo.trim())) return PATTERNS.mobile.msg
  if (!v.role) return 'Role is required.'
  if (!v.state) return 'State is required.'
  if (!v.district) return 'District is required.'
  return ''
}

export default function UsersManagement() {
  const { data: users = [], isLoading, isFetching, error, refetch } = useAllUsers()
  const createM = useCreateUser()
  const statusM = useUpdateUserStatus()
  const { user: me } = useAuth()
  const [toggling, setToggling] = useState(null) // user awaiting confirmation

  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [draft, setDraft] = useState(null)
  const [toast, setToast] = useState({ severity: '', msg: '' })

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false
      if (!term) return true
      return [u.username, u.firstName, u.lastName, u.email, u.district, u.state]
        .some((f) => (f || '').toLowerCase().includes(term))
    })
  }, [users, q, roleFilter])

  const initialLoading = isLoading && users.length === 0
  const refetching = isFetching && users.length > 0

  const openCreate = useCallback(() => setDraft({ ...EMPTY_USER }), [])
  const closeDialog = useCallback(() => setDraft(null), [])

  const save = useCallback(async (values) => {
    const problem = firstProblem(values)
    if (problem) { setToast({ severity: 'warning', msg: problem }); return }
    try {
      const body = {
        username:  values.username.trim(),
        password:  values.password,
        firstName: values.firstName.trim(),
        lastName:  values.lastName.trim(),
        email:     values.email.trim(),
        contactNo: values.contactNo.trim(),
        state:     values.state,
        district:  values.district,
        role:      values.role,
      }
      await createM.mutateAsync(body)
      setToast({ severity: 'success', msg: `User “${body.username}” created.` })
      setDraft(null)
    } catch (err) {
      setToast({ severity: 'error', msg: err.message || 'Failed to create user.' })
    }
  }, [createM])

  const saveStatus = async () => {
    const active = toggling.active === false
    try {
      await statusM.mutateAsync({ id: toggling.id, active })
      setToast({ severity: 'success', msg: `“${toggling.username}” is now ${active ? 'enabled' : 'disabled'}.` })
    } catch (err) {
      setToast({ severity: 'error', msg: err.message || 'Failed to change the user status.' })
    }
    setToggling(null)
  }

  const saving = createM.isPending

  // Role count — used in the stats strip. The per-role breakdown chips were
  // removed on request; the role column + filter dropdown already cover that
  // information without eating header space.
  const roleCount = useMemo(() => {
    const seen = new Set()
    for (const u of users) if (u.role) seen.add(u.role)
    return seen.size
  }, [users])

  const activeCount = useMemo(() => users.filter((u) => u.active !== false).length, [users])

  return (
    <Box>
      <PageHeader
        title="User Management"
        subtitle={initialLoading ? 'Loading…' : `Manage every account that can sign in to the portal`}
        action={
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" startIcon={refetching ? <CircularProgress size={16} /> : <RefreshIcon />}
              onClick={() => refetch()} disabled={isLoading}>
              {refetching ? 'Refreshing…' : 'Refresh'}
            </Button>
            <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>Create user</Button>
          </Stack>
        }
      />

      {/* ── Stats strip ───────────────────────────────────────────────── */}
      <Card sx={{ p: 2, mb: 2, borderRadius: 2, display: 'flex', alignItems: 'center',
                   gap: 3, flexWrap: 'wrap',
                   background: (t) => `linear-gradient(135deg, ${alpha(t.palette.primary.main, 0.04)} 0%, ${alpha(t.palette.primary.main, 0.01)} 100%)`,
                   border: (t) => `1px solid ${alpha(t.palette.primary.main, 0.12)}` }}>
        <Stat icon={<PeopleOutlineIcon />} label="Total users" value={users.length} loading={initialLoading} />
        <Divider />
        <Stat label="Active" value={activeCount} valueColor="success.main" loading={initialLoading} />
        <Divider />
        <Stat label="Roles" value={roleCount} loading={initialLoading} />
      </Card>

      {/* ── Filter toolbar ────────────────────────────────────────────── */}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField
          size="small" placeholder="Search username, name, email, district…" value={q}
          onChange={(e) => setQ(e.target.value)}
          sx={{ maxWidth: 480, flex: 1,
                '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'background.paper' } }}
          InputProps={{
            startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
            endAdornment: q ? (
              <InputAdornment position="end">
                <IconButton size="small" onClick={() => setQ('')} edge="end"><ClearIcon fontSize="small" /></IconButton>
              </InputAdornment>
            ) : null,
          }}
        />
        <TextField
          select size="small" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
          sx={{ minWidth: 240, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'background.paper' } }}
          label="Filter by role"
        >
          <MenuItem value=""><em>All roles</em></MenuItem>
          {ROLE_OPTIONS.map((r) => <MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>)}
        </TextField>
        {(q || roleFilter) && (
          <Button onClick={() => { setQ(''); setRoleFilter('') }} startIcon={<ClearIcon />} color="inherit">
            Clear filters
          </Button>
        )}
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}
          action={<Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>}>
          {error.message || 'Failed to load users.'}
        </Alert>
      )}

      {initialLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : (
        <Card sx={{ borderRadius: 2, overflow: 'hidden' }}>
          <Table sx={{
            '& thead th': {
              bgcolor: 'grey.50',
              fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.08em',
              textTransform: 'uppercase', color: 'text.secondary',
              borderBottom: (t) => `1px solid ${t.palette.divider}`,
            },
            '& tbody tr': { transition: 'background-color 120ms ease' },
            '& tbody tr:hover': { bgcolor: (t) => alpha(t.palette.primary.main, 0.04) },
            '& tbody tr:last-of-type td': { border: 0 },
            '& td': { borderColor: (t) => alpha(t.palette.divider, 0.6), py: 1.5 },
          }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ pl: 3 }}>User</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Posting</TableCell>
                <TableCell>Contact</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right" sx={{ pr: 3 }}>Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.length === 0 && !error && (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 8 }}>
                    <PeopleOutlineIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                    <Typography color="text.secondary">
                      {q || roleFilter
                        ? 'No users match the current filters.'
                        : 'No users yet. Click “Create user” to add one.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((u) => (
                <UserRow key={u.id ?? u.username} u={u}
                  isMe={!!me?.username && u.username === me.username} onToggle={setToggling} />
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {toggling && (
        <Dialog open onClose={statusM.isPending ? undefined : () => setToggling(null)} maxWidth="xs" fullWidth>
          <DialogTitle>{toggling.active === false ? 'Enable' : 'Disable'} {toggling.username}?</DialogTitle>
          <DialogContent>
            <Typography variant="body2">
              {toggling.active === false
                ? 'They will be able to sign in to the portal again.'
                : 'They will not be able to sign in to the portal until you enable them again.'}
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button color="inherit" onClick={() => setToggling(null)} disabled={statusM.isPending}>Cancel</Button>
            <Button variant="contained" color={toggling.active === false ? 'success' : 'error'}
              onClick={saveStatus} disabled={statusM.isPending}>
              {statusM.isPending ? 'Saving…' : toggling.active === false ? 'Enable' : 'Disable'}
            </Button>
          </DialogActions>
        </Dialog>
      )}

      <CreateUserDialog
        open={!!draft}
        initial={draft}
        saving={saving}
        onClose={closeDialog}
        onSave={save}
      />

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

function CreateUserDialog({ open, initial, saving, onClose, onSave }) {
  const [v, setV] = useState(initial || EMPTY_USER)
  const [showPw, setShowPw] = useState(false)

  useEffect(() => {
    if (open) { setV(initial || EMPTY_USER); setShowPw(false) }
  }, [open, initial])

  const set = useCallback((name, value) => {
    setV((prev) => {
      if (name === 'state') return { ...prev, state: value, district: '' }
      return { ...prev, [name]: value }
    })
  }, [])

  const submit = useCallback(() => onSave(v), [onSave, v])
  const districts = useMemo(() => (v.state ? districtsOf(v.state) : []), [v.state])

  const preview = useMemo(() => ({
    firstName: v.firstName, lastName: v.lastName, username: v.username, role: v.role,
  }), [v.firstName, v.lastName, v.username, v.role])
  const previewTheme = themeFor(v.role)

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ pb: 1.5, pt: 2.5,
        background: (t) => `linear-gradient(135deg, ${alpha(t.palette.primary.main, 0.06)} 0%, transparent 100%)` }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <Avatar
            sx={{
              width: 48, height: 48,
              bgcolor: previewTheme.bg, color: previewTheme.color,
              fontWeight: 700,
              border: (t) => `1px solid ${alpha(previewTheme.color, 0.25)}`,
            }}
          >
            {initialsOf(preview) === '?' ? <AddIcon /> : initialsOf(preview)}
          </Avatar>
          <Box>
            <Typography variant="h6" fontWeight={700} lineHeight={1.2}>Create new user</Typography>
            <Typography variant="body2" color="text.secondary">
              {v.role ? `New ${ROLE_LABEL[v.role]} account` : 'Fill in the details — the password is AES-encrypted end-to-end.'}
            </Typography>
          </Box>
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        <Section title="Login credentials">
          <Grid container spacing={2}>
            <GridCell><Field name="username" value={v.username} onSet={set} label="Username *" disabled={saving}
              helperText="Letters, numbers, dot / dash / underscore" /></GridCell>
            <GridCell>
              <PasswordField
                name="password" value={v.password} onSet={set} label="Password *" disabled={saving}
                show={showPw} onToggle={() => setShowPw((s) => !s)}
              />
            </GridCell>
          </Grid>
        </Section>

        <Section title="Profile">
          <Grid container spacing={2}>
            <GridCell><Field name="firstName" value={v.firstName} onSet={set} label="First name *" disabled={saving} /></GridCell>
            <GridCell><Field name="lastName"  value={v.lastName}  onSet={set} label="Last name *"  disabled={saving} /></GridCell>
            <GridCell><Field name="email"     value={v.email}     onSet={set} label="Email *" type="email" disabled={saving} /></GridCell>
            <GridCell><Field name="contactNo" value={v.contactNo} onSet={set} label="Contact number" disabled={saving}
              helperText="10 digits, starts with 6–9" /></GridCell>
          </Grid>
        </Section>

        <Section title="Role & posting">
          <Grid container spacing={2}>
            <GridCell sm={12}>
              <SelectField name="role" value={v.role} onSet={set} label="Role *" disabled={saving}
                options={ROLE_OPTIONS} />
            </GridCell>
            <GridCell sm={6}>
              <SelectField name="state" value={v.state} onSet={set} label="State *" disabled={saving}
                options={STATES.map((s) => ({ value: s, label: s }))} />
            </GridCell>
            <GridCell sm={6}>
              <SelectField name="district" value={v.district} onSet={set} label="District *"
                disabled={saving || !v.state}
                options={districts.map((d) => ({ value: d, label: d }))}
                helperText={!v.state ? 'Pick a state first' : undefined} />
            </GridCell>
          </Grid>
        </Section>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={saving}>
          {saving ? 'Creating…' : 'Create user'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

const Field = memo(function Field({ name, value, onSet, label, helperText, disabled, type }) {
  const onChange = useCallback((e) => onSet(name, e.target.value), [name, onSet])
  return (
    <TextField
      size="small" fullWidth
      value={value ?? ''}
      onChange={onChange}
      label={label}
      helperText={helperText}
      disabled={disabled}
      type={type || 'text'}
    />
  )
})

const PasswordField = memo(function PasswordField({ name, value, onSet, label, disabled, show, onToggle }) {
  const onChange = useCallback((e) => onSet(name, e.target.value), [name, onSet])
  return (
    <TextField
      size="small" fullWidth
      value={value ?? ''}
      onChange={onChange}
      label={label}
      disabled={disabled}
      type={show ? 'text' : 'password'}
      autoComplete="new-password"
      InputProps={{
        endAdornment: (
          <InputAdornment position="end">
            <IconButton size="small" onClick={onToggle} edge="end" tabIndex={-1} disabled={disabled}>
              {show ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
            </IconButton>
          </InputAdornment>
        ),
      }}
      helperText="At least 8 chars with upper, lower & a digit"
    />
  )
})

const SelectField = memo(function SelectField({ name, value, onSet, label, options, helperText, disabled }) {
  const onChange = useCallback((e) => onSet(name, e.target.value), [name, onSet])
  return (
    <TextField
      select size="small" fullWidth
      value={value ?? ''}
      onChange={onChange}
      label={label}
      helperText={helperText}
      disabled={disabled}
    >
      <MenuItem value=""><em>—</em></MenuItem>
      {options.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
    </TextField>
  )
})

const GridCell = memo(function GridCell({ children, sm = 6 }) {
  return <Grid size={{ xs: 12, sm }}>{children}</Grid>
})

// ── Table row ───────────────────────────────────────────────────────────────
// Combines avatar + name + username in one primary cell. Role chip gets a
// semantic colour from ROLE_THEME; contact + posting get supporting icons so
// the row scans at a glance instead of reading like a spreadsheet.
const UserRow = memo(function UserRow({ u, isMe, onToggle }) {
  const th = themeFor(u.role)
  const fullName = [u.firstName, u.lastName].filter(Boolean).join(' ') || '—'
  const posting = [u.district, u.state].filter(Boolean).join(', ')
  const isActive = u.active !== false
  return (
    <TableRow>
      <TableCell sx={{ pl: 3 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Avatar
            sx={{
              width: 38, height: 38,
              bgcolor: th.bg, color: th.color,
              fontSize: '0.85rem', fontWeight: 700,
              border: (t) => `1px solid ${alpha(th.color, 0.25)}`,
            }}
          >
            {initialsOf(u)}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography fontWeight={600} fontSize="0.92rem" noWrap>{fullName}</Typography>
            <Typography variant="caption" color="text.secondary"
              sx={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.75rem' }}>
              @{u.username || '—'}
            </Typography>
          </Box>
        </Stack>
      </TableCell>

      <TableCell>
        <Chip
          size="small"
          label={
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
              <Box component="span" sx={{ fontWeight: 800, letterSpacing: '0.04em', fontSize: '0.68rem' }}>
                {th.short}
              </Box>
              <Box component="span" sx={{ opacity: 0.85, fontWeight: 500 }}>
                {ROLE_LABEL[u.role] || u.role || '—'}
              </Box>
            </Box>
          }
          sx={{
            bgcolor: th.bg, color: th.color,
            border: `1px solid ${alpha(th.color, 0.3)}`,
            fontWeight: 600,
            '& .MuiChip-label': { px: 1.25, py: 0.25 },
          }}
        />
      </TableCell>

      <TableCell>
        {posting ? (
          <Stack direction="row" spacing={0.75} alignItems="center">
            <PlaceOutlinedIcon fontSize="small" sx={{ color: 'text.disabled' }} />
            <Typography variant="body2" noWrap>{posting}</Typography>
          </Stack>
        ) : <Typography variant="body2" color="text.disabled">—</Typography>}
      </TableCell>

      <TableCell>
        <Stack spacing={0.5}>
          {u.email ? (
            <Tooltip title={u.email} placement="top-start">
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
                <MailOutlineIcon fontSize="small" sx={{ color: 'text.disabled' }} />
                <Typography variant="body2" noWrap sx={{ maxWidth: 240 }}>{u.email}</Typography>
              </Stack>
            </Tooltip>
          ) : null}
          {u.contactNo ? (
            <Stack direction="row" spacing={0.75} alignItems="center">
              <PhoneIphoneIcon fontSize="small" sx={{ color: 'text.disabled' }} />
              <Typography variant="body2"
                sx={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                {u.contactNo}
              </Typography>
            </Stack>
          ) : null}
          {!u.email && !u.contactNo && <Typography variant="body2" color="text.disabled">—</Typography>}
        </Stack>
      </TableCell>

      <TableCell>
        <Chip
          size="small"
          label={
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
              <Box component="span" sx={{
                width: 8, height: 8, borderRadius: '50%',
                bgcolor: isActive ? '#10b981' : '#94a3b8',
                boxShadow: isActive ? `0 0 0 3px ${alpha('#10b981', 0.18)}` : 'none',
              }} />
              {isActive ? 'Active' : 'Inactive'}
            </Box>
          }
          sx={{
            bgcolor: isActive ? alpha('#10b981', 0.1) : 'grey.100',
            color: isActive ? '#047857' : 'text.secondary',
            fontWeight: 600,
            border: 'none',
            '& .MuiChip-label': { px: 1.25 },
          }}
        />
      </TableCell>

      <TableCell align="right" sx={{ pr: 3 }}>
        <Tooltip title={isMe ? 'You cannot disable your own account.' : ''}>
          <span>
            <Button size="small" variant="outlined" color={isActive ? 'error' : 'success'}
              disabled={isMe} onClick={() => onToggle(u)}>
              {isActive ? 'Disable' : 'Enable'}
            </Button>
          </span>
        </Tooltip>
      </TableCell>
    </TableRow>
  )
})

// ── Stats strip helpers ────────────────────────────────────────────────────
const Stat = memo(function Stat({ icon, label, value, valueColor = 'text.primary', loading }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="center">
      {icon && <Box sx={{ color: 'primary.main', display: 'flex' }}>{icon}</Box>}
      <Box>
        <Typography variant="caption" color="text.secondary"
          sx={{ letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 600, fontSize: '0.68rem' }}>
          {label}
        </Typography>
        <Typography fontWeight={700} fontSize="1.15rem" lineHeight={1.1} color={valueColor}>
          {loading ? '—' : value}
        </Typography>
      </Box>
    </Stack>
  )
})

const Divider = memo(function Divider() {
  return <Box sx={{ width: '1px', alignSelf: 'stretch', bgcolor: 'divider' }} />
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
