import { useState } from 'react'
import { Grid, InputAdornment, TextField, Typography } from '@mui/material'
import { CapexQueue } from '../../components/CapexReview'
import { DeskDecision, SubCard } from '../../components/DeskApproval'
import { useAuth } from '../../auth'
import { useUpdateDisbursementCapex } from '../../queries'
import { toFormValues } from '../../apis/disbursementCapex'

// SIDBI HO — CAPEX queue for both HO desks. Both can revise the amount
// recommended, account code and compliance text before passing the note on
// (HO Maker → HO Checker, HO Checker → final approval).
export default function HoCapexReview() {
  const { rawRole } = useAuth()
  const desk = rawRole === 'SIDBI_HO_CHECKER' ? 'HO_CHECKER' : 'HO_MAKER'

  return (
    <CapexQueue
      desk={desk}
      title="CAPEX Approvals"
      renderAction={(props) => <HoRecommendationPanel desk={desk} {...props} />}
    />
  )
}

function HoRecommendationPanel({ dto, desk, onDone }) {
  const isChecker = desk === 'HO_CHECKER'
  const initial = toFormValues(dto)
  const [amount, setAmount] = useState(initial.amountRecommendedForDisbursement)
  const [accountCode, setAccountCode] = useState(initial.accountCode || 'EX1909010')
  const [compliance, setCompliance] = useState(initial.preDisbursementCompliance)
  const [remark, setRemark] = useState('')
  const update = useUpdateDisbursementCapex()
  const total = Number(dto.totalAmount || 0)

  const problem = (() => {
    const n = Number(amount)
    if (!Number.isFinite(n) || n <= 0) return 'Enter the amount recommended for disbursement.'
    if (n > total) return `Cannot exceed the total invoice amount (₹${total.toLocaleString('en-IN')}).`
    if (!accountCode.trim()) return 'Account Code is required.'
    return null
  })()

  // Persist the HO desk's edits before the stage move. If the amount /
  // account code / compliance changed we PUT first; the stage move only
  // fires once the save succeeds, so the record and the move stay in sync.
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
    <SubCard title={`${isChecker ? 'HO Checker' : 'HO Maker'} — Your decision`} accent="primary">
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {isChecker
          ? 'Your approval is final and completes this disbursement note.'
          : 'Approving sends this note to HO Checker for the final decision.'}
      </Typography>
      <Grid container spacing={2}>
        <Grid size={12}>
          <TextField
            fullWidth size="small" multiline minRows={2}
            label="Compliance of Pre-disbursement Terms & Conditions"
            value={compliance}
            onChange={(e) => setCompliance(e.target.value)}
            helperText={`Editable by ${isChecker ? 'HO Checker' : 'HO Maker'}.`}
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
        <Grid size={12}>
          <TextField
            fullWidth size="small" multiline minRows={2}
            label="Comments (optional)"
            placeholder={isChecker
              ? 'Any note to record with the final approval…'
              : 'Any note to forward to HO Checker…'}
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            inputProps={{ maxLength: 255 }}
            helperText={`${remark.length}/255`}
          />
        </Grid>
      </Grid>
      <DeskDecision
        module="capex" dto={dto} desk={desk}
        approveLabel={isChecker ? 'Approve' : 'Approve & send to HO Checker'}
        problem={problem} beforeMove={save}
        approveRemark={remark} onDone={onDone}
      />
    </SubCard>
  )
}
