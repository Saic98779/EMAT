import { useState } from 'react'
import { TextField } from '@mui/material'
import { CapexQueue } from '../../components/CapexReview'
import { DeskDecision, SubCard } from '../../components/DeskApproval'
import { useUpdateDisbursementCapex } from '../../queries'
import { toFormValues } from '../../apis/disbursementCapex'

// Field Manager — CAPEX verification queue. Records what was seen on the IA's
// premises, then recommends the note to the SDE or sends it back to the BSE.
export default function GtCapexReview() {
  return (
    <CapexQueue
      desk="GT"
      title="Disbursement Note Format for Reimbursement of CAPEX to IA — Field Verification"
      renderAction={(props) => <VerificationPanel {...props} />}
    />
  )
}

function VerificationPanel({ dto, onDone }) {
  const saved = dto.gtCapexVerificationComments || ''
  const [comments, setComments] = useState(saved)
  const update = useUpdateDisbursementCapex()

  const save = async () => {
    if (comments === saved) return
    await update.mutateAsync({
      id: dto.id,
      values: { ...toFormValues(dto), gtCapexVerificationComments: comments },
    })
  }

  return (
    <SubCard title="Field Manager — Your decision" accent="primary">
      <TextField
        fullWidth multiline minRows={4} size="small" required
        label="Comments on CAPEX verification in IA premises"
        value={comments}
        onChange={(e) => setComments(e.target.value)}
        placeholder="Describe items observed on-site, condition, tagging, deployment status…"
      />
      <DeskDecision
        module="capex" dto={dto} desk="GT" approveLabel="Recommend to SDE"
        problem={comments.trim() ? null : 'Add your verification comments to recommend.'}
        beforeMove={(approved) => (approved ? save() : null)}
        onDone={onDone}
      />
    </SubCard>
  )
}
