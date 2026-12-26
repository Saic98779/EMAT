import { useState } from 'react'
import { Grid, InputAdornment, TextField } from '@mui/material'
import { OfficialsQueue } from '../../components/OfficialsReview'
import {
  DeskDecision, HoDecisionPanel, SubCard, formatMoney, syncStatus,
} from '../../components/DeskApproval'
import {
  useUpdateCapacityBuildingOfficials, useUpdateCapacityBuildingOfficialsStatus,
} from '../../queries'
import {
  DEFAULT_ACCOUNT_CODE, RECOMMENDED, toFormValues,
} from '../../apis/disbursementCapacityBuildingOfficials'
import { useAuth } from '../../auth'

// SIDBI HO — Capacity Building of IA officials queue for both HO desks. HO
// Maker may correct the agency's entries, records the amount recommended and
// forwards to HO Checker, whose approval is the final one.
export default function HoCapacityBuildingReview() {
  const { rawRole } = useAuth()
  const desk = rawRole === 'SIDBI_HO_CHECKER' ? 'HO_CHECKER' : 'HO_MAKER'
  const setStatus = useUpdateCapacityBuildingOfficialsStatus()

  return (
    <OfficialsQueue
      desk={desk}
      title="Capacity Building (IA Officials) Approvals"
      renderAction={({ dto, onDone }) => {
        const sync = syncStatus({ setStatus, desk, dto })
        return desk === 'HO_CHECKER'
          ? (
            <HoDecisionPanel
              module="capacityBuildingOfficials" desk={desk} dto={dto}
              beforeMove={sync} onDone={onDone}
            />
          )
          : <RecommendationPanel dto={dto} sync={sync} onDone={onDone} />
      }}
    />
  )
}

const RUPEE = { startAdornment: <InputAdornment position="start">₹</InputAdornment> }

function RecommendationPanel({ dto, sync, onDone }) {
  const initial = toFormValues(dto)
  const [v, setV] = useState({
    natureOfPayment: initial.natureOfPayment,
    invoiceDate: initial.invoiceDate.slice(0, 10),
    invoiceNumber: initial.invoiceNumber,
    valueOfServiceItemsSupplied: initial.valueOfServiceItemsSupplied,
    compliancePreDisbursementTerms: initial.compliancePreDisbursementTerms,
    amountRecommendedForDisbursement: initial.amountRecommendedForDisbursement,
    accountCodeForPayment: initial.accountCodeForPayment,
  })
  const update = useUpdateCapacityBuildingOfficials()
  const set = (name) => (e) => setV((prev) => ({ ...prev, [name]: e.target.value }))

  const total = +((Number(v.valueOfServiceItemsSupplied) || 0) * 1.18).toFixed(2)

  const problem = (() => {
    if (!v.natureOfPayment.trim()) return 'Nature of payment cannot be blank.'
    if (!v.invoiceDate) return 'Enter the invoice date.'
    if (!v.invoiceNumber.trim()) return 'Enter the invoice number.'
    if (!(Number(v.valueOfServiceItemsSupplied) > 0)) return 'Enter a valid value of service.'
    const n = Number(v.amountRecommendedForDisbursement)
    if (!(n > 0)) return 'Enter the amount recommended for disbursement.'
    if (n > total) return `Cannot exceed the total invoice amount (₹${total.toLocaleString('en-IN')}).`
    if (!v.accountCodeForPayment.trim()) return 'Account Code is required.'
    return null
  })()

  // Sending back only clears the recommendation: half-typed corrections must
  // not reach the note.
  const save = async (recommended, remark) => {
    await update.mutateAsync({
      id: dto.id,
      values: recommended
        ? { ...initial, ...v, recommendation: RECOMMENDED }
        : { ...initial, amountRecommendedForDisbursement: null, recommendation: null },
    })
    await sync(recommended, remark)
  }

  return (
    <SubCard title="HO Maker — Your Decision" accent="primary">
      <Grid container spacing={2}>
        <Grid size={12}>
          <TextField
            fullWidth size="small" multiline minRows={5}
            label="Nature of Payment"
            value={v.natureOfPayment}
            onChange={set('natureOfPayment')}
            helperText="Editable — HO Maker may revise the agency's entries."
          />
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <TextField
            fullWidth size="small" type="date" label="Invoice Date"
            InputLabelProps={{ shrink: true }}
            inputProps={{ max: new Date().toISOString().slice(0, 10) }}
            value={v.invoiceDate}
            onChange={set('invoiceDate')}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <TextField
            fullWidth size="small" label="Invoice Number"
            value={v.invoiceNumber}
            onChange={set('invoiceNumber')}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField
            fullWidth size="small" type="number" label="Value of Service / Items Supplied"
            value={v.valueOfServiceItemsSupplied}
            onChange={set('valueOfServiceItemsSupplied')}
            InputProps={RUPEE}
            helperText={`Total with IGST @18%: ₹${formatMoney(total)}`}
          />
        </Grid>
        <Grid size={12}>
          <TextField
            fullWidth size="small" multiline minRows={2}
            label="Compliance of Pre-disbursement Terms & Conditions"
            value={v.compliancePreDisbursementTerms}
            onChange={set('compliancePreDisbursementTerms')}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField
            fullWidth size="small" type="number" required
            label="Amount Recommended for Disbursement"
            value={v.amountRecommendedForDisbursement}
            onChange={set('amountRecommendedForDisbursement')}
            InputProps={RUPEE}
            helperText={`Max ₹${total.toLocaleString('en-IN')}`}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField
            fullWidth size="small" required
            label="Account Code"
            value={v.accountCodeForPayment}
            onChange={set('accountCodeForPayment')}
            helperText={`Default: ${DEFAULT_ACCOUNT_CODE}`}
          />
        </Grid>
      </Grid>
      <DeskDecision
        module="capacityBuildingOfficials" dto={dto} desk="HO_MAKER" approveLabel="Approve & send to HO Checker"
        problem={problem} beforeMove={save} onDone={onDone}
      />
    </SubCard>
  )
}
