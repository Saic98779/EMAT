import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert, Box, Grid, Stack, Typography, Button, CircularProgress, Divider, Avatar,
} from '@mui/material'
import EastIcon from '@mui/icons-material/East'
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined'
import { StatCard, SectionCard, GreetingBanner } from '../../components/shared'
import { statValue } from '../../components/DashboardCards'
import { StageChip, formatDate, formatMoney } from '../../components/DeskApproval'
import {
  useBseAttendanceByRecommendation, useBseAttendanceManualRequestsByRecommendation,
  useBseMyIndustryAssociations, useDisbursementCapacityBuilding, useDisbursementCapex,
  useMyBseRecommendation,
} from '../../queries'
import { deskOf } from '../../apis/stageTransitions'
import { attendanceIndexByDay, todayIso, workingDaysInMonth } from '../../apis/bseAttendance'
import { useAuth } from '../../auth'
import { CalendarGrid } from './BseAttendance'

const KIND = {
  capex: { label: 'CAPEX', to: '/bse/capex/new' },
  capacityBuildingIa: { label: 'Capacity Building', to: '/bse/capacity-building/new' },
}

export default function BseDashboard() {
  const navigate = useNavigate()
  const { user, roleInfo } = useAuth()

  const meQ = useMyBseRecommendation(user)
  const attendanceQ = useBseAttendanceByRecommendation(meQ.data?.id)
  const requestsQ = useBseAttendanceManualRequestsByRecommendation(meQ.data?.id)
  const iasQ = useBseMyIndustryAssociations()
  const capexQ = useDisbursementCapex()
  const cbQ = useDisbursementCapacityBuilding()
  // The by-IA endpoints return a single note, so the full lists are narrowed
  // down to this BSE's Industry Associations.
  const myNotes = useMemo(() => {
    const ids = new Set((iasQ.data || []).map((r) => String(r.registration?.id)))
    return [
      ...(capexQ.data || []).map((n) => ({ ...n, module: 'capex' })),
      ...(cbQ.data || []).map((n) => ({ ...n, module: 'capacityBuildingIa' })),
    ]
      .filter((n) => ids.has(String(n.registrationId)))
      .sort((a, b) => (b.invoiceDate || '').localeCompare(a.invoiceDate || ''))
  }, [iasQ.data, capexQ.data, cbQ.data])

  // The attendance lists only start once the BSE record is found.
  const attendance = { isLoading: meQ.isLoading || attendanceQ.isLoading, error: meQ.error || attendanceQ.error }
  const requests = { isLoading: meQ.isLoading || requestsQ.isLoading, error: meQ.error || requestsQ.error }
  const notes = {
    isLoading: iasQ.isLoading || capexQ.isLoading || cbQ.isLoading,
    error: iasQ.error || capexQ.error || cbQ.error,
  }

  const now = new Date()
  const month = now.getMonth() + 1
  const year = now.getFullYear()
  const byDay = useMemo(() => attendanceIndexByDay(attendanceQ.data, month, year), [attendanceQ.data, month, year])
  const approved = myNotes.filter((n) => deskOf(n.module, n) === 'DONE').length

  return (
    <Box>
      <GreetingBanner
        greeting={`Hi, ${roleInfo.user.name.split(' ')[0]}`}
        subtitle="Mark your attendance and track the disbursement notes of your Industry Associations."
      />

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard icon="calendar" accent="success" label="Days Attended This Month"
            value={statValue(attendance, workingDaysInMonth(attendanceQ.data, month, year))} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard icon="clock" accent="warning" label="Attendance Requests Pending"
            value={statValue(requests, (requestsQ.data || []).filter((r) => r.isApproved == null).length)} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard icon="money" accent="info" label="Notes in Progress"
            value={statValue(notes, myNotes.length - approved)} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard icon="shield" accent="secondary" label="Notes Approved" value={statValue(notes, approved)} />
        </Grid>
      </Grid>

      <Grid container spacing={2.5} mt={1}>
        <Grid size={{ xs: 12, md: 6 }}>
          <SectionCard title="Disbursement Notes" subtitle="Latest notes raised for your Industry Associations">
            {notes.error ? (
              <Alert severity="warning">{notes.error.message || "Couldn't load the notes."}</Alert>
            ) : notes.isLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={22} /></Box>
            ) : myNotes.length === 0 ? (
              <Typography color="text.secondary">No notes raised yet.</Typography>
            ) : (
              <Stack divider={<Divider />}>
                {myNotes.slice(0, 6).map((n) => (
                  <Stack key={`${n.module}-${n.id}`} direction="row" alignItems="center" spacing={2}
                    onClick={() => navigate(KIND[n.module].to)}
                    sx={{ py: 1.5, px: 1, mx: -1, borderRadius: 2, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}>
                    <Avatar variant="rounded" sx={{ bgcolor: 'primary.light', color: 'primary.dark', width: 40, height: 40 }}><PaymentsOutlinedIcon fontSize="small" /></Avatar>
                    <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                      <Typography fontWeight={600} fontSize="0.92rem" noWrap>{KIND[n.module].label} · {n.invoiceNumber || '—'}</Typography>
                      <Typography variant="body2" color="text.secondary">₹{formatMoney(n.totalAmount)} · {formatDate(n.invoiceDate)}</Typography>
                    </Box>
                    <StageChip module={n.module} dto={n} />
                  </Stack>
                ))}
              </Stack>
            )}
          </SectionCard>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <SectionCard
            title={`Attendance — ${now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`}
            action={<Button size="small" endIcon={<EastIcon />} onClick={() => navigate('/bse/attendance')}>Attendance</Button>}
          >
            {attendance.error
              ? <Alert severity="warning">{attendance.error.message || "Couldn't load your attendance."}</Alert>
              : !attendance.isLoading && !meQ.data
                ? <Alert severity="warning">No BSE record matches your login email.</Alert>
                : <CalendarGrid month={month} year={year} byDay={byDay} today={todayIso()} />}
          </SectionCard>
        </Grid>
      </Grid>
    </Box>
  )
}
