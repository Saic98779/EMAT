import { CapacityBuildingQueue } from '../../components/CapacityBuildingReview'
import { HoDecisionPanel } from '../../components/DeskApproval'
import { useUpdateDisbursementCapacityBuildingStatus } from '../../queries'
import { CONTENT_STATUS } from '../../apis/contentStatus'
import { isApproved } from '../../apis/stageTransitions'
import { useAuth } from '../../auth'

// SIDBI HO — Capacity Building of IA members queue for both HO desks. HO Maker
// approves and forwards to HO Checker, whose approval is the final one.
export default function HoCapacityBuildingMembersReview() {
  const { rawRole } = useAuth()
  const desk = rawRole === 'SIDBI_HO_CHECKER' ? 'HO_CHECKER' : 'HO_MAKER'
  const setStatus = useUpdateDisbursementCapacityBuildingStatus()

  // The note also has a status of its own. It becomes APPROVED only with the
  // final approval, and stops being so if an approved note is sent back.
  const syncStatus = (dto) => async (approved, remarks) => {
    if (approved && desk === 'HO_CHECKER') {
      await setStatus.mutateAsync({ id: dto.id, status: CONTENT_STATUS.APPROVED })
    } else if (!approved && isApproved(dto)) {
      await setStatus.mutateAsync({ id: dto.id, status: CONTENT_STATUS.REVERT, remarks })
    }
  }

  return (
    <CapacityBuildingQueue
      desk={desk}
      title="Capacity Building (IA Members) Approvals"
      renderAction={({ dto, onDone }) => (
        <HoDecisionPanel
          module="capacityBuildingIa" desk={desk} dto={dto}
          beforeMove={syncStatus(dto)} onDone={onDone}
        />
      )}
    />
  )
}
