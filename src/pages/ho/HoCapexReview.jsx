import { Typography } from '@mui/material'
import { CapexDecision, CapexQueue, SubCard } from '../../components/CapexReview'
import { useAuth } from '../../auth'

// SIDBI HO — CAPEX queue for both HO desks. HO Maker approves and forwards to
// HO Checker, whose approval is the final one.
export default function HoCapexReview() {
  const { rawRole } = useAuth()
  const isChecker = rawRole === 'SIDBI_HO_CHECKER'
  const desk = isChecker ? 'HO_CHECKER' : 'HO_MAKER'

  return (
    <CapexQueue
      desk={desk}
      title="CAPEX Approvals"
      renderAction={({ dto, onDone }) => (
        <SubCard title={`${isChecker ? 'HO Checker' : 'HO Maker'} — Your decision`} accent="primary">
          <Typography variant="body2" color="text.secondary">
            {isChecker
              ? 'Your approval is final and completes this disbursement note.'
              : 'Approving sends this note to HO Checker for the final decision.'}
          </Typography>
          <CapexDecision
            dto={dto} desk={desk} onDone={onDone}
            approveLabel={isChecker ? 'Approve' : 'Approve & send to HO Checker'}
          />
        </SubCard>
      )}
    />
  )
}
