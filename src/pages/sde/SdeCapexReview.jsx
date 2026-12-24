import { useState } from 'react'
import { Grid, InputAdornment, TextField } from '@mui/material'
import { CapexQueue } from '../../components/CapexReview'
import { DeskDecision, SubCard } from '../../components/DeskApproval'
import { useUpdateDisbursementCapex } from '../../queries'
import { toFormValues } from '../../apis/disbursementCapex'

// SIDBI SDE — CAPEX queue. Records the amount recommended and the account
// code (and may correct the BSE's compliance text), then recommends the note
// to HO Maker or sends it back to the Field Manager.
export default function SdeCapexReview() {
  return (
    <CapexQueue
      desk="SDE"
      title="CAPEX Approvals"
      renderAction={(props) => <RecommendationPanel {...props} />}
    />
  )
}

function RecommendationPanel({ dto, onDone }) {
  const initial = toFormValues(dto)
  const [amount, setAmount] = useState(initial.amountRecommendedForDisbursement)
  const [accountCode, setAccountCode] = useState(initial.accountCode || 'EX1909010')
  const [compliance, setCompliance] = useState(initial.preDisbursementCompliance)
  const update = useUpdateDisbursementCapex()
  const total = Number(dto.totalAmount || 0)

  const problem = (() => {
    const n = Number(amount)
    if (!Number.isFinite(n) || n <= 0) return 'Enter the amount recommended for disbursement.'
    if (n > total) return `Cannot exceed the total invoice amount (₹${total.toLocaleString('en-IN')}).`
    if (!accountCode.trim()) return 'Account Code is required.'
    return null
  })()

  const save = (recommended) => update.mutateAsync({
    id: dto.id,
    values: {
      ...initial,
      preDisbursementCompliance: compliance,
      amountRecommendedForDisbursement: recommended ? amount : null,
      accountCode,
      recommendation: recommended,
    },
  })

  return (
    <SubCard title="SDE — Your decision" accent="primary">
      <Grid container spacing={2}>
        <Grid size={12}>
          <TextField
            fullWidth size="small" multiline minRows={2}
            label="Compliance of Pre-disbursement Terms & Conditions"
            value={compliance}
            onChange={(e) => setCompliance(e.target.value)}
            helperText="Editable — SDE may revise BSE's text."
          />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField
            fullWidth size="small" type="number" required
            label="Amount Recommended for Disbursement"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
            helperText={`Max ₹${total.toLocaleString('en-IN')}`}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField
            fullWidth size="small" required
            label="Account Code"
            value={accountCode}
            onChange={(e) => setAccountCode(e.target.value)}
            helperText="Default: EX1909010"
          />
        </Grid>
      </Grid>
      <DeskDecision
        module="capex" dto={dto} desk="SDE" approveLabel="Recommend to HO Maker"
        problem={problem} beforeMove={save} onDone={onDone}
      />
    </SubCard>
  )
}
