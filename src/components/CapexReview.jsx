import { Box, Grid, Stack, Typography } from '@mui/material'
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined'
import {
  ApprovalQueue, FieldLabel, Snippet, SubCard, formatDate, formatMoney,
} from './DeskApproval'
import ViewFileButton from './ViewFileButton'
import {
  useDisbursementCapex, useAppraisalGrantProposal, useDisbursementCapexDisbursedTillDate,
} from '../queries'
import { CAPEX_FILE_STAGE, isLetter } from '../apis/disbursementCapex'
import { filenameFromUrl, viewFile, viewFileUrl } from '../apis/files'

// CAPEX queue: BSE → Field Manager → SDE → HO Maker → HO Checker.
export function CapexQueue(props) {
  return (
    <ApprovalQueue
      module="capex"
      query={useDisbursementCapex()}
      renderDetails={(dto) => <CapexNoteDetails dto={dto} />}
      {...props}
    />
  )
}

// Everything recorded on a note so far, read-only.
function CapexNoteDetails({ dto }) {
  // Sanctioned amount and running total live on their own endpoints, the same
  // ones the BSE form uses.
  const grantProposalQ = useAppraisalGrantProposal(dto.registrationId)
  const disbursedTillDateQ = useDisbursementCapexDisbursedTillDate(dto.registrationId)
  const invoices = Array.isArray(dto.invoices) ? dto.invoices : []
  const attachments = Array.isArray(dto.capexItemAttachments) ? dto.capexItemAttachments : []
  const letters = attachments.filter(isLetter)
  const photos = attachments.filter((f) => !isLetter(f))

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
            <Snippet label="Details of Items" value={inv.detailsOfItems || inv.eventOrExposureVisitName} span={{ xs: 12 }} />
            <Grid size={12}>
              <FileGroup label="Invoice copy" dto={dto} files={inv.invoiceFile ? [inv.invoiceFile] : []} />
            </Grid>
          </Grid>
        </SubCard>
      ))}

      <SubCard title="Photographs & IA request letter">
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, md: 6 }}><FileGroup label="Photographs of CAPEX items" dto={dto} files={photos} /></Grid>
          <Grid size={{ xs: 12, md: 6 }}><FileGroup label="IA reimbursement request letter" dto={dto} files={letters} /></Grid>
        </Grid>
      </SubCard>

      <SubCard title="CAPEX Summary">
        <Grid container spacing={2.5}>
          <Snippet label="Grand Total (Σ Invoice Totals)" value={formatMoney(dto.totalAmount)} prefix="₹" strong />
          <Snippet label="Sanctioned (CAPEX split)" value={formatMoney(grantProposalQ.data?.grantProposedCapex ?? dto.sanctionedAmount)} prefix="₹" />
          <Snippet label="Disbursed till Date" value={formatMoney(disbursedTillDateQ.data ?? dto.disbursedTillDate ?? 0)} prefix="₹" />
          <Snippet label="Compliance" value={dto.preDisbursementCompliance} span={{ xs: 12 }} />
        </Grid>
      </SubCard>

      {dto.gtCapexVerificationComments && (
        <SubCard title="Field Manager — CAPEX Verification">
          <Typography sx={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{dto.gtCapexVerificationComments}</Typography>
        </SubCard>
      )}

      {dto.recommendation === true && (
        <SubCard title="SDE — Recommendation">
          <Grid container spacing={2.5}>
            <Snippet label="Amount Recommended" value={formatMoney(dto.amountRecommendedForDisbursement)} prefix="₹" strong />
            <Snippet label="Account Code" value={dto.accountCode} />
          </Grid>
        </SubCard>
      )}
    </>
  )
}

export function FileGroup({ label, dto, files }) {
  return (
    <Box>
      <FieldLabel>{label}</FieldLabel>
      {files.length === 0
        ? <Typography variant="body2" color="text.disabled">Not uploaded</Typography>
        : files.map((f) => <StoredFile key={f} dto={dto} name={f} />)}
    </Box>
  )
}

// A stored value is a file name; full URLs are opened as they are.
export function StoredFile({ dto, name, action }) {
  const isUrl = /^https?:\/\//.test(name)
  return (
    <Stack direction="row" alignItems="center" spacing={0.75}>
      <InsertDriveFileOutlinedIcon fontSize="small" color="primary" />
      <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>{isUrl ? filenameFromUrl(name) : name}</Typography>
      <ViewFileButton text onView={() => (isUrl
        ? viewFileUrl(name)
        : viewFile(dto.registrationId, CAPEX_FILE_STAGE, dto.id, name))} />
      {action}
    </Stack>
  )
}
