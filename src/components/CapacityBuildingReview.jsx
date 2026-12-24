import { Grid, Typography } from '@mui/material'
import {
  ApprovalQueue, Snippet, SubCard, formatDate, formatMoney,
} from './DeskApproval'
import {
  useAppraisalGrantProposal, useDisbursementCapacityBuilding,
  useDisbursementCapacityBuildingDisbursedTillDate,
} from '../queries'

// Capacity Building of IA members queue:
// BSE → Field Manager → SDE → HO Maker → HO Checker.
export function CapacityBuildingQueue(props) {
  return (
    <ApprovalQueue
      module="capacityBuildingIa"
      query={useDisbursementCapacityBuilding()}
      renderDetails={(dto) => <NoteDetails dto={dto} />}
      {...props}
    />
  )
}

// Everything recorded on a note so far, read-only.
function NoteDetails({ dto }) {
  // Sanctioned amount and running total live on their own endpoints, the same
  // ones the BSE form uses.
  const grantProposalQ = useAppraisalGrantProposal(dto.registrationId)
  const disbursedTillDateQ = useDisbursementCapacityBuildingDisbursedTillDate(dto.registrationId)
  const invoices = Array.isArray(dto.invoices) ? dto.invoices : []

  return (
    <>
      {invoices.map((inv, idx) => (
        <SubCard key={idx} title={`Invoice #${idx + 1}${invoices.length > 1 ? ` of ${invoices.length}` : ''}`}>
          <Grid container spacing={2.5}>
            <Snippet label="Invoice Date" value={formatDate(inv.invoiceDate)} />
            <Snippet label="Invoice Number" value={inv.invoiceNumber} />
            <Snippet label="Value of Service" value={formatMoney(inv.valueOfServiceItemsSupplied)} prefix="₹" />
            <Snippet label="IGST @18%" value={formatMoney(inv.igstAt18Percent)} prefix="₹" />
            <Snippet label="Total" value={formatMoney(inv.totalAmount)} prefix="₹" strong />
            <Snippet label="Event / Exposure Visit" value={inv.eventOrExposureVisitName} span={{ xs: 12 }} />
          </Grid>
        </SubCard>
      ))}

      <SubCard title="Nature of Payment">
        <Typography sx={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{dto.natureOfPayment || '—'}</Typography>
      </SubCard>

      <SubCard title="Summary">
        <Grid container spacing={2.5}>
          <Snippet label="Disbursement Sought" value={formatMoney(dto.disbursementSought ?? dto.totalAmount)} prefix="₹" strong />
          <Snippet label="Sanctioned (CB split)" value={formatMoney(grantProposalQ.data?.grantProposedCapacityBuilding)} prefix="₹" />
          <Snippet label="Disbursed till Date" value={formatMoney(disbursedTillDateQ.data ?? 0)} prefix="₹" />
          <Snippet label="TDS" value={dto.tdsApplicable === true ? 'Yes' : dto.tdsApplicable === false ? 'No' : null} />
          {dto.tdsApplicable === false && (
            <Snippet label="Reason TDS not applicable" value={dto.tdsNotApplicableReason} span={{ xs: 12, lg: 4 }} />
          )}
          <Snippet label="Compliance" value={dto.compliancePreDisbursementTerms} span={{ xs: 12 }} />
        </Grid>
      </SubCard>

      {dto.gtCommentsOnEventOutcomeImpact && (
        <SubCard title="Field Manager — Event Organisation, Outcome & Impact">
          <Typography sx={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{dto.gtCommentsOnEventOutcomeImpact}</Typography>
        </SubCard>
      )}

      {dto.amountRecommendedForDisbursement != null && (
        <SubCard title="SDE — Recommendation">
          <Grid container spacing={2.5}>
            <Snippet label="Amount Recommended" value={formatMoney(dto.amountRecommendedForDisbursement)} prefix="₹" strong />
            <Snippet label="Account Code" value={dto.accountCodeForPayment} />
          </Grid>
        </SubCard>
      )}
    </>
  )
}
