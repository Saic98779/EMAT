import {
  Box, Card, CardContent, Grid, Typography, Alert, CircularProgress, Chip, Stack, Avatar, Tooltip,
} from '@mui/material'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import WorkOutlineOutlinedIcon from '@mui/icons-material/WorkOutlineOutlined'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import { PageHeader } from '../../components/shared'
import { ProfileCard, FieldRow } from '../../components/ProfileParts'
import { useAuth } from '../../auth'
import { useMyBseRecommendation, useBseMyIndustryAssociations } from '../../queries'
import { fromDto } from '../../apis/bseRecommendations'

// BSE profile. Account details come from the login session; candidate,
// onboarding and IA details from the BSE's own recommendation record
// (matched by email / mobile in useMyBseRecommendation). Read-only — HO
// Maker owns salary, TA and joining details.

const money = (v) => (v == null || v === '' ? null : `₹${Number(v).toLocaleString('en-IN')}`)
const date = (v) => (v ? new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : null)

export default function BseProfile() {
  const { user, roleInfo } = useAuth()
  const meQ = useMyBseRecommendation(user)
  const iasQ = useBseMyIndustryAssociations()
  const dto = meQ.data
  const view = dto ? fromDto(dto) : null
  const ias = (iasQ.data || []).map((r) => r?.registration).filter(Boolean)

  if (meQ.isLoading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
  }

  const displayName = dto?.bseName || user?.name || user?.username || '—'
  const initials = (user?.initials || displayName.slice(0, 2).toUpperCase()) || 'BS'
  const roleLabel = roleInfo?.label || 'BSE Field Officer'

  return (
    <Box>
      <PageHeader
        title="Profile"
        subtitle="Your account and BSE record. Salary, TA and joining details are managed by SIDBI HO Maker."
      />

      <Card sx={{
        mb: 2.5,
        background: (t) => `linear-gradient(135deg, ${t.palette.primary.main} 0%, ${t.palette.primary.dark} 100%)`,
        color: 'primary.contrastText',
      }}>
        <CardContent sx={{ py: 3 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems={{ sm: 'center' }}>
            <Avatar sx={{
              width: 72, height: 72,
              bgcolor: 'primary.contrastText', color: 'primary.dark',
              fontSize: '1.6rem', fontWeight: 700,
              border: '3px solid rgba(255,255,255,0.35)',
            }}>
              {initials}
            </Avatar>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography variant="overline" sx={{ opacity: 0.75, letterSpacing: '0.14em' }}>
                {roleLabel}
              </Typography>
              <Typography variant="h4" sx={{ mt: 0.25, fontWeight: 700 }}>{displayName}</Typography>
              {view && view.ia !== '—' && (
                <Typography variant="body2" sx={{ opacity: 0.85, mt: 0.25 }}>{view.ia}</Typography>
              )}
            </Box>
            <Stack direction="row" spacing={1} sx={{ alignSelf: { xs: 'flex-start', sm: 'center' } }}>
              {view && (
                <Chip
                  size="small" label={view.status}
                  sx={{ bgcolor: 'rgba(255,255,255,0.18)', color: 'inherit', fontWeight: 700 }}
                />
              )}
              <Tooltip title="Read-only. Contact your Field Manager or SIDBI HO to update.">
                <Chip
                  size="small" icon={<LockOutlinedIcon />} label="Read-only"
                  sx={{ bgcolor: 'rgba(255,255,255,0.18)', color: 'inherit', fontWeight: 600 }}
                />
              </Tooltip>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {!dto && (
        <Alert severity="warning" sx={{ mb: 2.5 }}>
          We couldn&apos;t find a BSE record matching your login (<strong>{user?.username}</strong>).
          Ask your Field Manager to check the email and mobile number on your BSE record.
          Until then, only your account details are shown.
        </Alert>
      )}

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 6 }}>
          <ProfileCard icon={<BadgeOutlinedIcon />} title="Account" subtitle="From your login session.">
            <FieldRow label="Username" value={user?.username} mono />
            <FieldRow label="Email" value={user?.email} mono />
            <FieldRow label="Role" value={roleLabel} />
          </ProfileCard>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <ProfileCard icon={<SchoolOutlinedIcon />} title="Personal Details" subtitle="Captured by your Field Manager.">
            <FieldRow label="Mobile" value={dto?.mobileNumber} mono />
            <FieldRow label="Email" value={dto?.emailId} mono />
            <FieldRow label="Highest Qualification" value={dto?.highestQualification} />
            <FieldRow label="Experience" value={view && view.experience !== '—' ? view.experience : null} />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <Box sx={{ flex: 1 }}><FieldRow label="District" value={dto?.district} /></Box>
              <Box sx={{ flex: 1 }}><FieldRow label="State" value={dto?.state} /></Box>
            </Stack>
          </ProfileCard>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <ProfileCard icon={<WorkOutlineOutlinedIcon />} title="Onboarding" subtitle="Set by SIDBI HO Maker after committee selection.">
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <Box sx={{ flex: 1 }}><FieldRow label="Approved Salary (₹/month)" value={money(dto?.approvedSalary)} mono /></Box>
              <Box sx={{ flex: 1 }}><FieldRow label="Approved TA (₹/month)" value={money(dto?.approvedTravelAllowance)} mono /></Box>
            </Stack>
            <FieldRow label="Date of Joining" value={date(dto?.dateOfJoining)} />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <Box sx={{ flex: 1 }}><FieldRow label="Contract Start" value={date(dto?.contractStartDate)} /></Box>
              <Box sx={{ flex: 1 }}><FieldRow label="Contract End" value={date(dto?.contractEndDate)} /></Box>
            </Stack>
            <FieldRow label="Manpower Agency" value={dto?.vendorName} />
          </ProfileCard>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <ProfileCard icon={<ApartmentOutlinedIcon />} title="Industry Associations" subtitle="IAs you are mapped to.">
            {iasQ.isLoading ? (
              <CircularProgress size={20} />
            ) : ias.length === 0 ? (
              <FieldRow label="Industry Association" value={view && view.ia !== '—' ? view.ia : null} />
            ) : (
              ias.map((ia) => (
                <FieldRow
                  key={ia.id}
                  label={[ia.district, ia.state].filter(Boolean).join(', ') || 'Industry Association'}
                  value={ia.industryAssociationName}
                />
              ))
            )}
          </ProfileCard>
        </Grid>
      </Grid>
    </Box>
  )
}
