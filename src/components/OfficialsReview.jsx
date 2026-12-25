import { Grid, Typography } from '@mui/material'
import {
  ApprovalQueue, Snippet, SubCard, formatDate, formatMoney,
} from './DeskApproval'
import { useCapacityBuildingOfficials } from '../queries'

// Capacity Building of IA officials queue:
// Manpower Agency → GT PMU → HO Maker → HO Checker.
export function OfficialsQueue(props) {
  return (
    <ApprovalQueue
      module="capacityBuildingOfficials"
      query={useCapacityBuildingOfficials()}
      renderDetails={(dto) => <NoteDetails dto={dto} />}
      {...props}
    />
  )
}

// Everything recorded on a note so far, read-only.
function NoteDetails({ dto }) {
  return (
    <>
      <SubCard title="Agency">
        <Grid container spacing={2.5}>
          <Snippet label="Event Management Agency" value={dto.eventManagementAgencyName} span={{ xs: 12, md: 4 }} />
          <Snippet label="GSTIN of Agency" value={dto.gstinOfAgency || 'Not applicable'} span={{ xs: 12, sm: 6, md: 4 }} />
          <Snippet label="GSTIN of SIDBI" value={dto.gstinOfSidbi} span={{ xs: 12, sm: 6, md: 4 }} />
          {dto.gstinNotApplicableReason && (
            <Snippet label="Reason GSTIN not applicable" value={dto.gstinNotApplicableReason} span={{ xs: 12 }} />
          )}
        </Grid>
      </SubCard>

      <SubCard title="Invoice">
        <Grid container spacing={2.5}>
          <Snippet label="Invoice Date" value={formatDate(dto.invoiceDate)} />
          <Snippet label="Invoice Number" value={dto.invoiceNumber} />
          <Snippet label="Value of Service" value={formatMoney(dto.valueOfServiceItemsSupplied)} prefix="₹" />
          <Snippet label="IGST @18%" value={formatMoney(dto.igstAt18Percent)} prefix="₹" />
          <Snippet label="Total" value={formatMoney(dto.totalAmount)} prefix="₹" strong />
        </Grid>
      </SubCard>

      <SubCard title="Nature of Payment">
        <Typography sx={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{dto.natureOfPayment || '—'}</Typography>
      </SubCard>

      <SubCard title="Summary">
        <Grid container spacing={2.5}>
          <Snippet label="Disbursement Sought" value={formatMoney(dto.disbursementSought ?? dto.totalAmount)} prefix="₹" strong />
          <Snippet label="Sanctioned (CB split)" value={formatMoney(dto.sanctionedAmount)} prefix="₹" />
          <Snippet label="Disbursed till Date" value={formatMoney(dto.disbursedTillDate ?? 0)} prefix="₹" />
          <Snippet label="TDS" value={dto.tdsApplicable === true ? 'Yes' : dto.tdsApplicable === false ? 'No' : null} />
          {dto.tdsApplicable === false && (
            <Snippet label="Reason TDS not applicable" value={dto.tdsNotApplicableReason} span={{ xs: 12, lg: 4 }} />
          )}
          <Snippet label="Compliance" value={dto.compliancePreDisbursementTerms} span={{ xs: 12 }} />
        </Grid>
      </SubCard>

      {dto.gtCommentsOnEventOutcomeImpact && (
        <SubCard title="GT PMU — Event Organisation, Outcome & Impact">
          <Typography sx={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{dto.gtCommentsOnEventOutcomeImpact}</Typography>
        </SubCard>
      )}

      {dto.amountRecommendedForDisbursement != null && (
        <SubCard title="HO Maker — Recommendation">
          <Grid container spacing={2.5}>
            <Snippet label="Amount Recommended" value={formatMoney(dto.amountRecommendedForDisbursement)} prefix="₹" strong />
            <Snippet label="Account Code" value={dto.accountCodeForPayment} />
          </Grid>
        </SubCard>
      )}
    </>
  )
}
