import { CapacityBuildingQueue } from '../../components/CapacityBuildingReview'
import { HoDecisionPanel, syncStatus } from '../../components/DeskApproval'
import { useUpdateDisbursementCapacityBuildingStatus } from '../../queries'
import { useAuth } from '../../auth'

// SIDBI HO — Capacity Building of IA members queue for both HO desks. HO Maker
// approves and forwards to HO Checker, whose approval is the final one.
export default function HoCapacityBuildingMembersReview() {
  const { rawRole } = useAuth()
  const desk = rawRole === 'SIDBI_HO_CHECKER' ? 'HO_CHECKER' : 'HO_MAKER'
  const setStatus = useUpdateDisbursementCapacityBuildingStatus()

  return (
    <CapacityBuildingQueue
      desk={desk}
      title="Capacity Building (IA Members) Approvals"
      renderAction={({ dto, onDone }) => (
        <HoDecisionPanel
          module="capacityBuildingIa" desk={desk} dto={dto}
          beforeMove={syncStatus({ setStatus, desk, dto })} onDone={onDone}
        />
      )}
    />
  )
}
