import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box, Card, Stack, Typography, TextField, Button, Alert, CircularProgress,
  Stepper, Step, StepLabel, InputAdornment, IconButton,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import { forgotPassword, verifyOtp, resetPassword } from '../../apis/auth'
import { passwordRule, confirmPasswordRule } from './passwordRules'

// Three-step reset: send OTP → verify OTP → set new password. Each step
// renders only its own controls so the stepper is a progress indicator,
// not a tab bar. On step-3 success the user is bounced to /login with a
// toast-equivalent query param (handled by the Login page) — avoids
// keeping the resetToken alive after it's been used.
export default function ForgotPassword() {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [expiresAt, setExpiresAt] = useState(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)

  // Live countdown on the OTP step.
  useEffect(() => {
    if (step !== 1 || !expiresAt) return
    const id = window.setInterval(() => setTick((t) => t + 1), 1000)
    return () => window.clearInterval(id)
  }, [step, expiresAt])

  const sendOtp = async () => {
    setError('')
    if (!email.trim()) { setError('Email is required.'); return }
    setBusy(true)
    try {
      await forgotPassword(email.trim())
      setStep(1)
      setInfo('OTP sent. Check your email inbox.')
    } catch (e) {
      setError(e?.message || 'Could not send OTP.')
    } finally { setBusy(false) }
  }

  const verify = async () => {
    setError('')
    if (!otp.trim()) { setError('OTP is required.'); return }
    setBusy(true)
    try {
      const res = await verifyOtp(email.trim(), otp.trim())
      // apiFetch unwraps the envelope → res.resetToken is the token itself.
      const token = res?.resetToken
      if (!token) throw new Error('OTP verified but no reset token returned.')
      setResetToken(token)
      const secs = res?.expiresInSeconds || 0
      setExpiresAt(Date.now() + secs * 1000)
      setStep(2)
      setInfo(secs > 0 ? `Reset token valid for ${Math.round(secs / 60)} minute(s).` : '')
    } catch (e) {
      setError(e?.message || 'Could not verify OTP.')
    } finally { setBusy(false) }
  }

  const resend = async () => {
    setError('')
    setBusy(true)
    try {
      await forgotPassword(email.trim())
      setInfo('OTP re-sent.')
      setOtp('')
    } catch (e) {
      setError(e?.message || 'Could not resend OTP.')
    } finally { setBusy(false) }
  }

  const submitNew = async () => {
    setError('')
    const pwErr = passwordRule(newPassword) || confirmPasswordRule(newPassword, confirmPassword)
    if (pwErr) { setError(pwErr); return }
    setBusy(true)
    try {
      await resetPassword(email.trim(), resetToken, newPassword, confirmPassword)
      navigate('/?reset=1', { replace: true })
    } catch (e) {
      setError(e?.message || 'Could not reset password.')
    } finally { setBusy(false) }
  }

  const secondsLeft = expiresAt ? Math.max(0, Math.round((expiresAt - Date.now()) / 1000)) : 0
  const tokenExpired = step === 2 && expiresAt && secondsLeft === 0

  return (
    <Box sx={{
      minHeight: '100vh',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      bgcolor: 'background.default', px: 2,
    }}>
      <Card sx={{ width: 480, maxWidth: '100%', p: { xs: 3, sm: 4 }, borderRadius: 3 }}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
          <IconButton size="small" onClick={() => navigate('/')}><ArrowBackIcon /></IconButton>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: '0.14em' }}>
            Reset password
          </Typography>
        </Stack>
        <Typography variant="h5" fontWeight={700}>Forgot your password?</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 3 }}>
          Enter the email on your eMAT account. We’ll send a one-time code and
          then let you pick a new password.
        </Typography>

        <Stepper activeStep={step} alternativeLabel sx={{ mb: 3 }}>
          <Step><StepLabel>Email</StepLabel></Step>
          <Step><StepLabel>OTP</StepLabel></Step>
          <Step><StepLabel>New password</StepLabel></Step>
        </Stepper>

        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
        {info && !error && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setInfo('')}>{info}</Alert>}

        {step === 0 && (
          <Stack spacing={2}>
            <TextField
              label="Email *"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              fullWidth
              size="small"
              autoFocus
            />
            <Button variant="contained" onClick={sendOtp} disabled={busy} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : null}>
              {busy ? 'Sending…' : 'Send OTP'}
            </Button>
          </Stack>
        )}

        {step === 1 && (
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              OTP sent to <b>{email}</b>
            </Typography>
            <TextField
              label="OTP *"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 10))}
              fullWidth
              size="small"
              autoFocus
              inputProps={{ inputMode: 'numeric', 'data-charset': 'none' }}
            />
            <Stack direction="row" spacing={1}>
              <Button variant="contained" onClick={verify} disabled={busy} sx={{ flex: 1 }}>
                {busy ? 'Verifying…' : 'Verify OTP'}
              </Button>
              <Button onClick={resend} disabled={busy}>Resend</Button>
            </Stack>
          </Stack>
        )}

        {step === 2 && (
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              {tokenExpired
                ? 'The reset token has expired. Start over from Step 1.'
                : `Reset token valid for ${secondsLeft}s (viewing #${tick})`.replace(/\s\(.+\)$/, '')}
            </Typography>
            <PasswordField
              label="New password *"
              value={newPassword}
              onChange={setNewPassword}
              show={showPw}
              onToggle={() => setShowPw((s) => !s)}
            />
            <PasswordField
              label="Confirm new password *"
              value={confirmPassword}
              onChange={setConfirmPassword}
              show={showPw}
              onToggle={() => setShowPw((s) => !s)}
            />
            <Typography variant="caption" color="text.secondary">
              At least 8 characters, with upper, lower, digit and symbol.
            </Typography>
            <Stack direction="row" spacing={1}>
              <Button
                variant="contained"
                onClick={submitNew}
                disabled={busy || tokenExpired}
                sx={{ flex: 1 }}
              >
                {busy ? 'Resetting…' : 'Reset password'}
              </Button>
              {tokenExpired && <Button onClick={() => { setStep(0); setOtp(''); setResetToken('') }}>Start over</Button>}
            </Stack>
          </Stack>
        )}
      </Card>
    </Box>
  )
}

function PasswordField({ label, value, onChange, show, onToggle }) {
  return (
    <TextField
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      fullWidth
      size="small"
      type={show ? 'text' : 'password'}
      autoComplete="new-password"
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
