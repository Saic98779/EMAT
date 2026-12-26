import { Box, Card, CardContent, Typography, Stack, Avatar, Divider } from '@mui/material'
import { monoFont } from '../theme'

// Read-only profile building blocks shared by the Manpower Agency and BSE
// profile pages.

// ── Section card ─────────────────────────────────────────────────────────────

export function ProfileCard({ icon, title, subtitle, children }) {
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent sx={{ p: 2.5 }}>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
          <Avatar variant="rounded" sx={{ width: 34, height: 34, bgcolor: 'primary.light', color: 'primary.dark' }}>
            {icon}
          </Avatar>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" fontWeight={700}>{title}</Typography>
            {subtitle && (
              <Typography variant="caption" color="text.secondary">{subtitle}</Typography>
            )}
          </Box>
        </Stack>
        <Divider sx={{ mb: 2 }} />
        <Stack spacing={1.75}>
          {children}
        </Stack>
      </CardContent>
    </Card>
  )
}

// ── Label / value row ────────────────────────────────────────────────────────

export function FieldRow({ label, value, mono }) {
  const empty = value == null || value === ''
  return (
    <Box>
      <Typography
        variant="caption"
        sx={{ display: 'block', color: 'text.secondary', letterSpacing: '0.06em', mb: 0.25 }}
      >
        {label}
      </Typography>
      <Typography
        sx={{
          fontWeight: 500,
          color: empty ? 'text.disabled' : 'text.primary',
          fontFamily: mono ? monoFont : undefined,
          fontSize: mono ? '0.92rem' : undefined,
          wordBreak: 'break-word',
        }}
      >
        {empty ? '—' : value}
      </Typography>
    </Box>
  )
}
