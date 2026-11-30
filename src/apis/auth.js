import { apiFetch } from '../api'
import { rsaEncryptToBase64 } from './publicKey'

// Backend auth endpoints (2026-11-30). Live-tested against prod on the
// same date — the backend rejects any password field that isn't
// RSA-OAEP / SHA-256 encrypted with the public key from GET /auth/public-key
// (same contract as POST /users/login). We encrypt every password-shaped
// field here before it hits the wire.
//
//   POST /auth/forgot-password  { email }                                             → OTP mailed
//   POST /auth/verify-otp       { email, otp }                                        → { resetToken, expiresInSeconds }
//   POST /auth/reset-password   { email, resetToken, newPassword*, confirmPassword* } → done
//   POST /users/change-password { email, currentPassword*, newPassword*, confirmPassword* } (authenticated)
//
//   * = must be RSA-encrypted before send
//
// The three /auth/* endpoints are added to CRYPTO_SKIP_PATHS in api.js so
// apiFetch doesn't try to AES-encrypt body fields with a key that isn't
// cached yet (user hasn't logged in). `/users/change-password` runs
// inside an authenticated session — `email` is AES-encrypted via the
// standard ENDPOINT_PII_MAP entry; the three password fields are NOT in
// the PII map because they're already RSA-encrypted here (double-encrypt
// would break them).

export function forgotPassword(email, { signal } = {}) {
  return apiFetch('/auth/forgot-password', {
    method: 'POST', body: { email }, signal,
  })
}

export function verifyOtp(email, otp, { signal } = {}) {
  return apiFetch('/auth/verify-otp', {
    method: 'POST', body: { email, otp }, signal,
  })
}

export async function resetPassword(email, resetToken, newPassword, confirmPassword, { signal } = {}) {
  const [encNew, encConfirm] = await Promise.all([
    rsaEncryptToBase64(newPassword),
    rsaEncryptToBase64(confirmPassword),
  ])
  return apiFetch('/auth/reset-password', {
    method: 'POST',
    body: {
      email,
      resetToken,
      newPassword: encNew,
      confirmPassword: encConfirm,
    },
    signal,
  })
}

export async function changePassword(email, currentPassword, newPassword, confirmPassword, { signal } = {}) {
  const [encCurrent, encNew, encConfirm] = await Promise.all([
    rsaEncryptToBase64(currentPassword),
    rsaEncryptToBase64(newPassword),
    rsaEncryptToBase64(confirmPassword),
  ])
  return apiFetch('/users/change-password', {
    method: 'POST',
    body: {
      email,
      currentPassword: encCurrent,
      newPassword: encNew,
      confirmPassword: encConfirm,
    },
    signal,
  })
}
