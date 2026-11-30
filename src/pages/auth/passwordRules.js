// Shared password-strength + confirm checks used by both the Forgot and
// Change Password flows. Backend validates independently; this is just
// UX / fail-fast guidance so the user doesn't round-trip for an obvious
// mistake.

export function passwordRule(pw) {
  const s = String(pw || '')
  if (s.length < 8)        return 'Password must be at least 8 characters.'
  if (!/[A-Z]/.test(s))    return 'Password must contain an uppercase letter.'
  if (!/[a-z]/.test(s))    return 'Password must contain a lowercase letter.'
  if (!/\d/.test(s))       return 'Password must contain a digit.'
  if (!/[^A-Za-z0-9]/.test(s)) return 'Password must contain a symbol.'
  return ''
}

export function confirmPasswordRule(pw, confirm) {
  if (String(pw || '') !== String(confirm || '')) return 'Passwords do not match.'
  return ''
}
