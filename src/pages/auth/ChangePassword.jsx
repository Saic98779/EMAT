import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box, Card, Stack, Typography, TextField, Button, Alert, CircularProgress,
  Snackbar, InputAdornment, IconButton, Chip,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import SaveIcon from '@mui/icons-material/Save'
import { useAuth } from '../../auth'
import { changePassword } from '../../apis/auth'
import { passwordRule, confirmPasswordRule } from './passwordRules'

// Authenticated change-password screen. Uses the email on the current
// session so the user doesn't retype it, with `currentPassword` acting as
// the second factor. Successful change logs the user out and bounces
// them back to login — forces a fresh JWT on the new credentials.
export default function ChangePassword() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState({ current: false, next: false, confirm: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')

  const submit = async () => {
    setError('')
    if (!current) { setError('Enter your current password.'); return }
    const pwErr = passwordRule(next) || confirmPasswordRule(next, confirm)
    if (pwErr) { setError(pwErr); return }
    if (current === next) { setError('New password must differ from the current one.'); return }
    if (!user?.email) { setError('No session email found — please log in again.'); return }
    setBusy(true)
    try {
      await changePassword(user.email, current, next, confirm)
      setToast('Password changed. Signing you out…')
      // Small delay so the user sees the confirmation before the layout changes.
      window.setTimeout(() => { logout(); navigate('/?passwordChanged=1', { replace: true }) }, 1200)
    } catch (e) {
      setError(e?.message || 'Could not change password.')
    } finally { setBusy(false) }
  }

  return (
    <Box sx={{ maxWidth: 560, mx: 'auto', pb: 6 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(-1)} sx={{ mb: 2 }}>
        Back
      </Button>

      <Box textAlign="center" mb={3}>
        <Chip label="Account · Security" sx={{ bgcolor: 'primary.light', color: 'primary.dark', mb: 1.5, fontWeight: 700 }} />
        <Typography variant="h4">Change password</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5, maxWidth: 480, mx: 'auto' }}>
          Enter your current password and the new one you’d like to use.
          You’ll be signed out and asked to log back in with the new password.
        </Typography>
      </Box>

      <Card sx={{ p: 3, borderRadius: 2.5 }}>
        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

        <Stack spacing={2}>
          <TextField
            label="Account email"
            value={user?.email || ''}
            fullWidth
            size="small"
            disabled
          />
          <PasswordField
            label="Current password *"
            value={current}
            onChange={setCurrent}
            show={show.current}
            onToggle={() => setShow((s) => ({ ...s, current: !s.current }))}
            autoFocus
          />
          <PasswordField
            label="New password *"
            value={next}
            onChange={setNext}
            show={show.next}
            onToggle={() => setShow((s) => ({ ...s, next: !s.next }))}
          />
          <PasswordField
            label="Confirm new password *"
            value={confirm}
            onChange={setConfirm}
            show={show.confirm}
            onToggle={() => setShow((s) => ({ ...s, confirm: !s.confirm }))}
          />
          <Typography variant="caption" color="text.secondary">
            At least 8 characters, with upper, lower, digit and symbol.
          </Typography>
          <Stack direction="row" spacing={1} justifyContent="flex-end">
            <Button onClick={() => navigate(-1)} disabled={busy}>Cancel</Button>
            <Button
              variant="contained"
              onClick={submit}
              disabled={busy}
              startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
            >
              {busy ? 'Saving…' : 'Change password'}
            </Button>
          </Stack>
        </Stack>
      </Card>

      <Snackbar
        open={!!toast}
        autoHideDuration={6000}
        onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="success" variant="filled" onClose={() => setToast('')}>
          {toast}
        </Alert>
      </Snackbar>
    </Box>
  )
}

function PasswordField({ label, value, onChange, show, onToggle, autoFocus }) {
  return (
    <TextField
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      fullWidth
      size="small"
      type={show ? 'text' : 'password'}
      autoComplete="new-password"
      autoFocus={autoFocus}
      InputProps={{
        endAdornment: (
          <InputAdornment position="end">
            <IconButton size="small" onClick={onToggle} edge="end" tabIndex={-1}>
              {show ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
            </IconButton>
          </InputAdornment>
        ),
      }}
      inputProps={{ 'data-charset': 'none' }}
    />
  )
}
