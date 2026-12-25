// Life-cycle buckets for the IA list page and the dashboards. Each bucket matches
// on the record's `currentStage` (backend enum) — cheaper + more
// accurate than pattern-matching the display `status` string. Keep the
// order aligned with the actual workflow so the filter reads like a
// timeline (Draft → L1 → Matrix → Action Plan → L2 → Approved).
export const IA_STATUS_FILTERS = [
  { key: 'all',        label: 'All',                tone: 'default' },
  { key: 'eligibility',label: 'Eligibility',        tone: 'info',    stages: new Set(['ELIGIBILITY_MATRIX']) },
  { key: 'l1',         label: 'In-Principle (L1)',  tone: 'info',    stages: new Set([
    'IN_PRINCIPLE_APPROVAL_OF_IA_SUBMITTED',
    'IN_PRINCIPLE_APPROVAL_OF_IA_SDE_APPROVAL',
  ]) },
  { key: 'sustain',    label: 'Sustainability',     tone: 'info',    stages: new Set([
    'SUSTAINABILITY_MATRIX_SUBMITTED',
    'SUSTAINABILITY_MATRIX_APPROVED',
  ]) },
  { key: 'action_plan',label: 'Action Plan',        tone: 'info',    stages: new Set([
    'ACTION_PLAN_SUBMITTED',
    'CLUSTER_EXPERT_APPROVED',
    'SUSTAINABILITY_MATRIX_AND_ACTION_PLAN_COMPLETED',
  ]) },
  { key: 'l2',         label: 'Detailed Appraisal', tone: 'info',    stages: new Set([
    'DETAILED_APPRAISAL_SUBMITTED',
    'DETAILED_APPRAISAL_APPROVAL_BY_SDE',
    'DETAILED_APPRAISAL_CE_COMMENTS_SUBMITTED',
    'DETAILED_APPRAISAL_APPROVAL_BY_HO_MAKER',
  ]) },
  { key: 'approved',   label: 'Approved',           tone: 'success', stages: new Set([
    'DETAILED_APPRAISAL_APPROVAL_BY_HO_CHECKER',
    'DOCUMENTATION_OF_IA',
  ]) },
  { key: 'reverted',   label: 'Reverted',           tone: 'warning', stages: new Set([
    'IN_PRINCIPLE_APPROVAL_OF_IA_SDE_REVERTED',
    'SUSTAINABILITY_MATRIX_REVERTED',
    'CLUSTER_EXPERT_REVERTED',
    'DETAILED_APPRAISAL_REVERTED_BY_SDE',
    'DETAILED_APPRAISAL_REVERTED_BY_HO_MAKER',
    'DETAILED_APPRAISAL_REVERTED_BY_HO_CHECKER',
  ]) },
  { key: 'rejected',   label: 'Rejected',           tone: 'error',   stages: new Set([
    'IN_PRINCIPLE_APPROVAL_OF_IA_SDE_REJECTED',
    'SUSTAINABILITY_MATRIX_REJECTED',
    'DETAILED_APPRAISAL_REJECTED_BY_SDE',
    'DETAILED_APPRAISAL_REJECTED_BY_HO_MAKER',
    'DETAILED_APPRAISAL_REJECTED_BY_HO_CHECKER',
  ]) },
]

// The two steps where the IA waits for the SDE. Goes by stage because the
// backend's list no longer carries `isSidbeApproved`.
export const isL1Pending = (ia) => ia.currentStage === 'IN_PRINCIPLE_APPROVAL_OF_IA_SUBMITTED'
export const isL2Pending = (ia) => ia.currentStage === 'DETAILED_APPRAISAL_SUBMITTED'
