import { useState } from 'react'
import { TextField } from '@mui/material'
import { CapacityBuildingQueue } from '../../components/CapacityBuildingReview'
import { DeskDecision, SubCard } from '../../components/DeskApproval'
import { useUpdateDisbursementCapacityBuilding } from '../../queries'
import { toFormValues } from '../../apis/disbursementCapacityBuilding'

// Field Manager — capacity building event review queue. Records how the event
// was organised and what it achieved (row 12 of the note format), then
// recommends the note to the SDE or sends it back to the BSE.
export default function GtCapacityBuildingReview() {
  return (
    <CapacityBuildingQueue
      desk="GT"
      title="Disbursement Note Format for Capacity Building of IA members — Event Review"
      renderAction={(props) => <EventReviewPanel {...props} />}
    />
  )
}

function EventReviewPanel({ dto, onDone }) {
  const saved = dto.gtCommentsOnEventOutcomeImpact || ''
  const [comments, setComments] = useState(saved)
  const update = useUpdateDisbursementCapacityBuilding()

  const save = async () => {
    if (comments === saved) return
    await update.mutateAsync({
      id: dto.id,
      values: { ...toFormValues(dto), gtCommentsOnEventOutcomeImpact: comments },
    })
  }

  return (
    <SubCard title="Field Manager — Your Decision" accent="primary">
      <TextField
        fullWidth multiline minRows={4} size="small" required
        label="Comments on Event Organisation and Its Outcome and Impact"
        value={comments}
        onChange={(e) => setComments(e.target.value)}
        placeholder="How the event was organised, attendance, quality of delivery, outcomes observed, impact on IA members…"
      />
      <DeskDecision
        module="capacityBuildingIa" dto={dto} desk="GT" approveLabel="Recommend to SDE"
        problem={comments.trim() ? null : 'Add your event comments to recommend.'}
        beforeMove={(approved) => (approved ? save() : null)}
        onDone={onDone}
      />
    </SubCard>
  )
}
