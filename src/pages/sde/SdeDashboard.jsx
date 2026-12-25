import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Box, Grid, Button } from '@mui/material'
import EastIcon from '@mui/icons-material/East'
import { StatCard, GreetingBanner } from '../../components/shared'
import { IaPipeline, WaitingForYou, statValue } from '../../components/DashboardCards'
import { useDisbursementCapacityBuilding, useDisbursementCapex, useIAs } from '../../queries'
import { isL1Pending, isL2Pending } from '../../apis/iaStatusFilters'
import { deskOf } from '../../apis/stageTransitions'
import { useAuth } from '../../auth'

export default function SdeDashboard() {
  const navigate = useNavigate()
  const { roleInfo } = useAuth()

  const iasQ = useIAs()
  const capexQ = useDisbursementCapex()
  const cbQ = useDisbursementCapacityBuilding()

  // The first two are counted the way the Approval Queue page counts them.
  const queues = useMemo(() => [
    { icon: 'proposal', accent: 'warning', label: 'In-Principle approvals (L1)', count: (iasQ.data || []).filter(isL1Pending).length, to: '/sde/queue', query: iasQ },
    { icon: 'shield', accent: 'info', label: 'Final approvals (L2)', count: (iasQ.data || []).filter(isL2Pending).length, to: '/sde/queue', query: iasQ },
    { icon: 'money', accent: 'secondary', label: 'CAPEX notes', count: (capexQ.data || []).filter((r) => deskOf('capex', r) === 'SDE').length, to: '/sde/capex', query: capexQ },
    { icon: 'money', accent: 'primary', label: 'Capacity Building notes', count: (cbQ.data || []).filter((r) => deskOf('capacityBuildingIa', r) === 'SDE').length, to: '/sde/capacity-building', query: cbQ },
  ], [iasQ, capexQ, cbQ])

  return (
    <Box>
      <GreetingBanner
        greeting={`Hi, ${roleInfo.user.name.split(' ')[0]}`}
        subtitle="Appraise Industry Association proposals at both levels and review disbursement notes."
        action={
          <Button variant="contained" endIcon={<EastIcon />} onClick={() => navigate('/sde/queue')}
            sx={{ bgcolor: 'common.white', color: 'primary.dark', '&:hover': { bgcolor: 'grey.100' } }}>
            Open queue
          </Button>
        }
      />

      <Grid container spacing={2.5}>
        {queues.map((q) => (
          <Grid size={{ xs: 12, sm: 6, md: 3 }} key={q.label}>
            <StatCard icon={q.icon} accent={q.accent} label={q.label} value={statValue(q.query, q.count)} />
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2.5} mt={1}>
        <Grid size={{ xs: 12, md: 6 }}><WaitingForYou queues={queues} /></Grid>
        <Grid size={{ xs: 12, md: 6 }}><IaPipeline query={iasQ} /></Grid>
      </Grid>
    </Box>
  )
}
