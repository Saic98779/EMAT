import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Grid, Box, Stack, Typography, Button, Avatar, Chip, Divider, CircularProgress,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import EastIcon from '@mui/icons-material/East'
import PersonSearchOutlinedIcon from '@mui/icons-material/PersonSearchOutlined'
import { StatCard, SectionCard, GreetingBanner } from '../../components/shared'
import { IaPipeline, WaitingForYou, statValue } from '../../components/DashboardCards'
import { useAuth } from '../../auth'
import {
  useBseAttendanceManualRequestList, useBseList, useDisbursementCapacityBuilding,
  useDisbursementCapex, useIAs, useVendorDisbursements,
} from '../../queries'
import { IA_STATUS_FILTERS } from '../../apis/iaStatusFilters'
import { deskOf } from '../../apis/stageTransitions'

const SENT_BACK = IA_STATUS_FILTERS.find((f) => f.key === 'reverted').stages
const CLOSED = new Set(IA_STATUS_FILTERS
  .filter((f) => f.key === 'approved' || f.key === 'rejected').flatMap((f) => [...f.stages]))

export default function GtDashboard() {
  const navigate = useNavigate()
  const { roleInfo } = useAuth()

  const iasQ = useIAs()
  const capexQ = useDisbursementCapex()
  const cbQ = useDisbursementCapacityBuilding()
  const salaryQ = useVendorDisbursements()
  const requestsQ = useBseAttendanceManualRequestList()
  const withMe = (module, q) => (q.data || []).filter((r) => deskOf(module, r) === 'GT').length
  const ias = iasQ.data || []

  const queues = [
    { label: 'CAPEX notes to verify', count: withMe('capex', capexQ), to: '/gt/capex', query: capexQ },
    { label: 'Capacity Building notes to verify', count: withMe('capacityBuildingIa', cbQ), to: '/gt/capacity-building', query: cbQ },
    { label: 'Salary requests to verify', count: withMe('bseSalary', salaryQ), to: '/gt/salary-requests', query: salaryQ },
    { label: 'Attendance requests to approve', count: (requestsQ.data || []).filter((r) => r?.isApproved == null).length, to: '/gt/attendance', query: requestsQ },
    { label: 'Industry Associations sent back for changes', count: ias.filter((i) => SENT_BACK.has(i.currentStage)).length, to: '/gt/ias', query: iasQ },
  ]
  const notesQ = {
    isLoading: [capexQ, cbQ, salaryQ].some((q) => q.isLoading),
    error: [capexQ, cbQ, salaryQ].find((q) => q.error)?.error,
  }

  // Full BSE list + client-side filter: "GT hasn't decided yet". Matches the
  // pattern the PMU / HO queues use — the backend `/gt-recommendation`
  // endpoint's semantics changed and can't reliably return the pending set.
  const bseQ = useBseList()
  const pendingBse = useMemo(
    () => (bseQ.data || []).filter((c) => !String(c.raw?.gtRecommendation || '').trim()),
    [bseQ.data],
  )
  const pendingBseLoading = bseQ.isLoading

  return (
    <Box>
      <GreetingBanner
        greeting={`Hi, ${roleInfo.user.name.split(' ')[0]}`}
        subtitle="Capture Industry Association proposals, take them through SIDBI appraisal, and clear your field team’s requests."
        action={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/gt/ias/new')}
            sx={{ bgcolor: 'common.white', color: 'primary.dark', '&:hover': { bgcolor: 'grey.100' } }}>
            In-Principle Approval
          </Button>
        }
      />

      <Grid container spacing={2.5} mb={1}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard icon="proposal" accent="primary" label="IAs in Progress"
            value={statValue(iasQ, ias.filter((i) => !CLOSED.has(i.currentStage)).length)} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard icon="money" accent="warning" label="Notes to Verify"
            value={statValue(notesQ, queues[0].count + queues[1].count + queues[2].count)} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard icon="calendar" accent="info" label="Attendance Requests" value={statValue(requestsQ, queues[3].count)} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard icon="team" accent="secondary" label="BSE Candidates Awaiting You" value={statValue(bseQ, pendingBse.length)} />
        </Grid>
      </Grid>

      <Grid container spacing={2.5} mt={1}>
        <Grid size={12}>
          <SectionCard
            title="BSE Candidates Awaiting Your Recommendation"
            subtitle="Candidates where you haven't recorded a decision yet."
            action={<Button size="small" endIcon={<EastIcon />} onClick={() => navigate('/gt/team')}>BSE Team</Button>}
          >
            {pendingBseLoading && pendingBse.length === 0 ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
                <CircularProgress size={22} />
              </Box>
            ) : pendingBse.length === 0 ? (
              <Typography color="text.secondary">No BSE candidates pending your recommendation.</Typography>
            ) : (
              <Stack divider={<Divider />} spacing={0}>
                {pendingBse.slice(0, 6).map((c) => (
                  <Stack key={c.id} direction="row" alignItems="center" spacing={2}
                    onClick={() => navigate(`/gt/team/${c.id}`)}
                    sx={{ py: 1.5, px: 1, mx: -1, borderRadius: 2, cursor: 'pointer', transition: 'background .15s', '&:hover': { bgcolor: 'action.hover' } }}>
                    <Avatar variant="rounded" sx={{ bgcolor: 'primary.light', color: 'primary.dark', width: 40, height: 40 }}>
                      <PersonSearchOutlinedIcon fontSize="small" />
                    </Avatar>
                    <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                      <Typography fontWeight={600} fontSize="0.92rem">{c.name}</Typography>
                      <Typography variant="body2" color="text.secondary" noWrap>
                        {c.ia} · {c.qualification} · {c.experience}
                      </Typography>
                    </Box>
                    <Chip label={c.status} size="small" sx={{ bgcolor: 'primary.light', color: 'primary.dark', fontWeight: 700 }} />
                  </Stack>
                ))}
              </Stack>
            )}
          </SectionCard>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}><WaitingForYou queues={queues} /></Grid>
        <Grid size={{ xs: 12, md: 6 }}><IaPipeline query={iasQ} /></Grid>
      </Grid>
    </Box>
  )
}
