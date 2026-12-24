import { useState } from 'react'
import { Grid, InputAdornment, TextField } from '@mui/material'
import { CapacityBuildingQueue } from '../../components/CapacityBuildingReview'
import { DeskDecision, SubCard, formatMoney } from '../../components/DeskApproval'
import { useUpdateDisbursementCapacityBuilding } from '../../queries'
import { DEFAULT_ACCOUNT_CODE, toFormValues } from '../../apis/disbursementCapacityBuilding'

// SIDBI SDE — capacity building queue. Records the amount recommended and the
// account code, may correct the BSE's entries, then recommends the note to HO
// Maker or sends it back to the Field Manager.
export default function SdeCapacityBuildingReview() {
  return (
    <CapacityBuildingQueue
      desk="SDE"
      title="Capacity Building Approvals"
      renderAction={(props) => <RecommendationPanel {...props} />}
    />
  )
}

const RUPEE = { startAdornment: <InputAdornment position="start">₹</InputAdornment> }
const withGst = (value) => +((Number(value) || 0) * 1.18).toFixed(2)

function RecommendationPanel({ dto, onDone }) {
  const initial = toFormValues(dto)
  const [v, setV] = useState({
    natureOfPayment: initial.natureOfPayment,
    invoices: initial.invoices,
    compliancePreDisbursementTerms: initial.compliancePreDisbursementTerms,
    amountRecommendedForDisbursement: initial.amountRecommendedForDisbursement,
    accountCodeForPayment: initial.accountCodeForPayment,
  })
  const update = useUpdateDisbursementCapacityBuilding()
  const set = (name) => (e) => setV((prev) => ({ ...prev, [name]: e.target.value }))
  const setInvoice = (idx, name) => (e) => setV((prev) => ({
    ...prev,
    invoices: prev.invoices.map((r, i) => (i === idx ? { ...r, [name]: e.target.value } : r)),
  }))

  const total = +v.invoices.reduce((sum, r) => sum + withGst(r.valueOfServiceItemsSupplied), 0).toFixed(2)

  const problem = (() => {
    if (!v.natureOfPayment.trim()) return 'Nature of payment cannot be blank.'
    for (const [idx, r] of v.invoices.entries()) {
      const label = v.invoices.length > 1 ? ` on Invoice #${idx + 1}` : ''
      if (!r.invoiceDate) return `Enter the invoice date${label}.`
      if (!r.invoiceNumber.trim()) return `Enter the invoice number${label}.`
      if (!(Number(r.valueOfServiceItemsSupplied) > 0)) return `Enter a valid value of service${label}.`
    }
    const n = Number(v.amountRecommendedForDisbursement)
    if (!(n > 0)) return 'Enter the amount recommended for disbursement.'
    if (n > total) return `Cannot exceed the total invoice amount (₹${total.toLocaleString('en-IN')}).`
    if (!v.accountCodeForPayment.trim()) return 'Account Code is required.'
    return null
  })()

  // Sending back only clears the recommendation: half-typed corrections must
  // not reach the note.
  const save = (recommended) => update.mutateAsync({
    id: dto.id,
    values: recommended
      ? { ...initial, ...v, recommendation: true }
      : { ...initial, amountRecommendedForDisbursement: null, recommendation: false },
  })

  return (
    <SubCard title="SDE — Your decision" accent="primary">
      <Grid container spacing={2}>
        <Grid size={12}>
          <TextField
            fullWidth size="small" multiline minRows={5}
            label="Nature of Payment"
            value={v.natureOfPayment}
            onChange={set('natureOfPayment')}
            helperText="Editable — SDE may revise the BSE's entries."
          />
        </Grid>
        {v.invoices.map((r, idx) => {
          const n = v.invoices.length > 1 ? ` #${idx + 1}` : ''
          return (
            <Grid key={idx} container size={12} spacing={2}>
              <Grid size={{ xs: 12, md: 3 }}>
                <TextField
                  fullWidth size="small" type="date" label={`Invoice Date${n}`}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ max: new Date().toISOString().slice(0, 10) }}
                  value={r.invoiceDate.slice(0, 10)}
                  onChange={setInvoice(idx, 'invoiceDate')}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 3 }}>
                <TextField
                  fullWidth size="small" label={`Invoice Number${n}`}
                  value={r.invoiceNumber}
                  onChange={setInvoice(idx, 'invoiceNumber')}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField
                  fullWidth size="small" type="number" label={`Value of service / Items supplied${n}`}
                  value={r.valueOfServiceItemsSupplied}
                  onChange={setInvoice(idx, 'valueOfServiceItemsSupplied')}
                  InputProps={RUPEE}
                  helperText={`Total with IGST @18%: ₹${formatMoney(withGst(r.valueOfServiceItemsSupplied))}`}
                />
              </Grid>
            </Grid>
          )
        })}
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
        module="capacityBuildingIa" dto={dto} desk="SDE" approveLabel="Recommend to HO Maker"
        problem={problem} beforeMove={save} onDone={onDone}
      />
    </SubCard>
  )
}
