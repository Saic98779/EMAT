import { CapexQueue } from '../../components/CapexReview'
import { HoDecisionPanel } from '../../components/DeskApproval'
import { useAuth } from '../../auth'

// SIDBI HO — CAPEX queue for both HO desks. HO Maker approves and forwards to
// HO Checker, whose approval is the final one.
export default function HoCapexReview() {
  const { rawRole } = useAuth()
  const desk = rawRole === 'SIDBI_HO_CHECKER' ? 'HO_CHECKER' : 'HO_MAKER'

  return (
    <CapexQueue
      desk={desk}
      title="CAPEX Approvals"
      renderAction={(props) => <HoDecisionPanel module="capex" desk={desk} {...props} />}
    />
  )
}
