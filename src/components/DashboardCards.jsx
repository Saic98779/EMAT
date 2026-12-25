import { useNavigate } from 'react-router-dom'
import { Alert, Box, Chip, CircularProgress, Divider, Stack, Typography } from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { SectionCard, StatBars } from './shared'
import { IA_STATUS_FILTERS } from '../apis/iaStatusFilters'

// Cards shared by the role dashboards.

// A figure for StatCard: never shows 0 for a list that is loading or failed.
export const statValue = (query, value) => (query.error ? '—' : query.isLoading ? '…' : value)

// What is waiting for the signed-in user, one line per queue.
//   queues  [{ label, count, to, query }]
export function WaitingForYou({ queues }) {
  const navigate = useNavigate()
  const loading = queues.some((q) => q.query.isLoading)
  const failed = queues.filter((q) => q.query.error)
  const waiting = queues.filter((q) => !q.query.error && q.count > 0)

  return (
    <SectionCard title="Waiting for you">
      {failed.length > 0 && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          Couldn&apos;t load: {failed.map((q) => q.label).join(', ')}.
        </Alert>
      )}
      <Stack divider={<Divider />}>
        {waiting.map((q) => (
          <Stack key={q.label} direction="row" alignItems="center" spacing={1.5}
            onClick={() => navigate(q.to)}
            sx={{ py: 1.5, px: 1, mx: -1, borderRadius: 2, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}>
            <Typography fontWeight={600} fontSize="0.92rem" sx={{ flexGrow: 1 }}>{q.label}</Typography>
            <Chip size="small" color="warning" label={q.count} sx={{ fontWeight: 700 }} />
            <ChevronRightIcon fontSize="small" color="disabled" />
          </Stack>
        ))}
      </Stack>
      {loading
        ? <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={22} /></Box>
        : waiting.length === 0 && failed.length === 0 && (
          <Typography color="text.secondary">Nothing is waiting for you.</Typography>
        )}
    </SectionCard>
  )
}

// Industry Associations by where they are in onboarding.
export function IaPipeline({ query }) {
  const ias = query.data || []
  const rows = IA_STATUS_FILTERS.filter((f) => f.stages).map((f) => ({
    label: f.label,
    value: ias.filter((i) => f.stages.has(i.currentStage)).length,
    total: ias.length,
    color: f.tone,
  }))
  // Older records carry no stage. Shown so the rows add up to the total.
  const rest = ias.length - rows.reduce((sum, row) => sum + row.value, 0)
  if (rest > 0) rows.push({ label: 'No stage recorded', value: rest, total: ias.length })
  return (
    <SectionCard title="Industry Associations by stage" subtitle={query.isLoading || query.error ? undefined : `${ias.length} in total`}>
      {query.error ? (
        <Alert severity="warning">{query.error.message || "Couldn't load the Industry Associations."}</Alert>
      ) : query.isLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={22} /></Box>
      ) : (
        <StatBars rows={rows} />
      )}
    </SectionCard>
  )
}
