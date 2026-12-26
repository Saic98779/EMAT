import { useMemo } from 'react'
import { useIAs } from '../queries'

// IAs a BSE can be linked to: any IA past In-Principle (L1) approval,
// regardless of where it sits in the L2 / documentation chain. Shared by the
// BSE proposal form (GT) and the Change IA dialog (HO Maker).
//
// UAT 2026-09-30 — earlier we fanned out to `/registrations/stage/{id}` once
// per sub-stage (12 parallel calls). That slowed the page and thrashed the
// dropdown options as each query resolved, so this is a single `useIAs()`
// fetch + client-side filter.

// Backend sometimes emits `currentStage` as "STAGE.SUB_STAGE" and sometimes
// as the bare "SUB_STAGE"; strip the dotted prefix so either shape matches.
const stripStageDot = (raw) => {
  if (!raw || typeof raw !== 'string') return raw
  const dot = raw.indexOf('.')
  return dot >= 0 ? raw.slice(dot + 1) : raw
}

const BSE_ELIGIBLE_SUBSTAGES = new Set([
  'IN_PRINCIPLE_APPROVAL_OF_IA_SDE_APPROVAL',
  'SUSTAINABILITY_MATRIX_SUBMITTED',
  'SUSTAINABILITY_MATRIX_APPROVED',
  'SUSTAINABILITY_MATRIX_AND_ACTION_PLAN_COMPLETED',
  'ACTION_PLAN_SUBMITTED',
  'CLUSTER_EXPERT_APPROVED',
  'DETAILED_APPRAISAL_SUBMITTED',
  'DETAILED_APPRAISAL_APPROVAL_BY_SDE',
  'DETAILED_APPRAISAL_CE_COMMENTS_SUBMITTED',
  'DETAILED_APPRAISAL_APPROVAL_BY_HO_MAKER',
  'DETAILED_APPRAISAL_APPROVAL_BY_HO_CHECKER',
  'DOCUMENTATION_OF_IA',
])

// Returns `{ data: [{ id, name, state, district, raw }], query }`.
export function useBseEligibleIAs({ enabled = true } = {}) {
  const query = useIAs({ enabled })
  const data = useMemo(() => {
    const rows = query.data || []
    return rows
      .filter((r) => {
        if (!r || r.id == null) return false
        // New workflow: post-L1 sub-stage. Legacy: records from before the
        // stage column carry `isSidbeApproved = true` instead.
        const stage = r.currentStage || stripStageDot(r.raw?.currentStage)
        if (stage && BSE_ELIGIBLE_SUBSTAGES.has(stage)) return true
        if (r.raw?.isSidbeApproved === true) return true
        return false
      })
      .map((r) => ({
        id: r.id,
        name: r.raw?.industryAssociationName || r.name || String(r.id),
        state: r.raw?.state || r.state || '',
        district: r.raw?.district || r.district || '',
        raw: r.raw || r,
      }))
    // Stable key so a re-fetch returning the same rows keeps the same
    // reference and doesn't reset dropdown selections.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(query.data || []).map((r) => `${r?.id}:${r?.currentStage || r?.raw?.currentStage || ''}:${r?.raw?.isSidbeApproved ? 'A' : '_'}`).join('|')])
  return { data, query }
}
