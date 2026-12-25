import { useState } from 'react'
import { TextField } from '@mui/material'
import { OfficialsQueue } from '../../components/OfficialsReview'
import { DeskDecision, SubCard } from '../../components/DeskApproval'
import { useUpdateCapacityBuildingOfficials } from '../../queries'
import { toFormValues } from '../../apis/disbursementCapacityBuildingOfficials'

// GT PMU — capacity building (IA officials) event review queue. Records how
// the event was organised and what it achieved (row 12 of the note format),
// then recommends the note to HO Maker or sends it back to the agency.
export default function PmuCapacityBuildingReview() {
  return (
    <OfficialsQueue
      desk="PMU"
      title="Capacity Building (IA Officials) — Event Review"
      renderAction={(props) => <EventReviewPanel {...props} />}
    />
  )
}

function EventReviewPanel({ dto, onDone }) {
  const saved = dto.gtCommentsOnEventOutcomeImpact || ''
  const [comments, setComments] = useState(saved)
  const update = useUpdateCapacityBuildingOfficials()

  const save = async () => {
    if (comments === saved) return
    await update.mutateAsync({
      id: dto.id,
      values: { ...toFormValues(dto), gtCommentsOnEventOutcomeImpact: comments },
    })
  }

  return (
    <SubCard title="GT PMU — Your decision" accent="primary">
      <TextField
        fullWidth multiline minRows={4} size="small" required
        label="Comments on event organisation and its outcome and impact"
        value={comments}
        onChange={(e) => setComments(e.target.value)}
        placeholder="How the event was organised, attendance, quality of delivery, outcomes observed, impact on IA officials…"
      />
      <DeskDecision
        module="capacityBuildingOfficials" dto={dto} desk="PMU" approveLabel="Recommend to HO Maker"
        problem={comments.trim() ? null : 'Add your event comments to recommend.'}
        beforeMove={(approved) => (approved ? save() : null)}
        onDone={onDone}
      />
    </SubCard>
  )
}
