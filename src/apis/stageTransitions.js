import { apiFetch } from '../api'

// Shared stage-transition API — backend 2026-12-21 added `PATCH /{endpoint}/{id}/stage`
// on five modules, each taking the same body shape:
//
//   { stageId: <encrypted Long>, stageRemark: <string, max 255> }
//
// The endpoints:
//   /bse-salary/{id}/stage
//   /disbursement-capex/{id}/stage
//   /disbursement-note-capacity-building-ia/{id}/stage
//   /dia-enhancement/{id}/stage
//   /dia-exposure-visit/{id}/stage
//
// Response is the full record with the new `currentStageId` / `currentStage` /
// `stageRemark` reflected. `stageId` on the way out is PII-encrypted (same
// convention as every other Long FK); the `ENDPOINT_PII_MAP` entry below
// handles that automatically.

const STAGE_MODULES = {
  bseSalary:            '/bse-salary',
  capex:                '/disbursement-capex',
  capacityBuildingIa:   '/disbursement-note-capacity-building-ia',
  diaEnhancement:       '/dia-enhancement',
  diaExposureVisit:     '/dia-exposure-visit',
}

export function patchStage(module, id, { stageId, stageRemark, signal } = {}) {
  const base = STAGE_MODULES[module]
  if (!base) throw new Error(`patchStage: unknown module "${module}"`)
  return apiFetch(`${base}/${encodeURIComponent(id)}/stage`, {
    method: 'PATCH',
    body: { stageId, stageRemark: stageRemark ?? null },
    signal,
  })
}

// Convenience wrappers so each caller reads with the right vocabulary.
export const patchCapexStage              = (id, body) => patchStage('capex', id, body)
export const patchCapacityBuildingIaStage = (id, body) => patchStage('capacityBuildingIa', id, body)
export const patchBseSalaryStage          = (id, body) => patchStage('bseSalary', id, body)
export const patchDiaEnhancementStage     = (id, body) => patchStage('diaEnhancement', id, body)
export const patchDiaExposureVisitStage   = (id, body) => patchStage('diaExposureVisit', id, body)

// ── Sub-stage registry ────────────────────────────────────────────────────
// 2026-12-21 — backend added the PATCH plumbing on all five modules but
// did NOT seed disbursement-specific sub-stages in the `STAGES` table.
// The registry (/industry-association-registrations/stages) currently
// holds only IA-registration sub-stages (ids 1..26). Setting a
// CAPEX / CB IA / salary record's stage to id=15 "literally" works but
// ends up with `currentStage = DETAILED_APPRAISAL.DETAILED_APPRAISAL_
// APPROVAL_BY_HO_MAKER` — semantically wrong.
//
// Proposed DB seed (file an issue with backend if not in flight):
//
//   DISB_CAPEX:        SUBMITTED_BY_BSE, WITH_GT, WITH_SDE,
//                      WITH_HO_MAKER, WITH_HO_CHECKER,
//                      REVERTED_TO_BSE, REJECTED, APPROVED
//   DISB_CB_IA:        same eight
//   DISB_BSE_SALARY:   SUBMITTED_BY_MPA, WITH_GT, WITH_HO_MAKER,
//                      WITH_HO_CHECKER, REVERTED_TO_MPA, REJECTED, APPROVED
//
// Until the seed lands, every FE caller resolves its target stage id
// dynamically via `useStages()` + `findStageId(stages, stageKey,
// subStageKey)` below. No hardcoded numeric ids anywhere in the FE —
// so when backend ships the seed, no FE recompile is needed.

export const SUBSTAGE_KEY = {
  // Keys for the CAPEX workflow (per UAT 2026-12-17). Backend will supply
  // the numeric ids via the registry fetch; these are the names we look up.
  CAPEX: {
    SUBMITTED_BY_BSE:    { stage: 'DISB_CAPEX', subStage: 'DISB_CAPEX_SUBMITTED_BY_BSE' },
    WITH_GT:             { stage: 'DISB_CAPEX', subStage: 'DISB_CAPEX_WITH_GT' },
    WITH_SDE:            { stage: 'DISB_CAPEX', subStage: 'DISB_CAPEX_WITH_SDE' },
    WITH_HO_MAKER:       { stage: 'DISB_CAPEX', subStage: 'DISB_CAPEX_WITH_HO_MAKER' },
    WITH_HO_CHECKER:     { stage: 'DISB_CAPEX', subStage: 'DISB_CAPEX_WITH_HO_CHECKER' },
    REVERTED_TO_BSE:     { stage: 'DISB_CAPEX', subStage: 'DISB_CAPEX_REVERTED_TO_BSE' },
    REJECTED:            { stage: 'DISB_CAPEX', subStage: 'DISB_CAPEX_REJECTED' },
    APPROVED:            { stage: 'DISB_CAPEX', subStage: 'DISB_CAPEX_APPROVED' },
  },
  CB_IA: {
    SUBMITTED_BY_BSE:    { stage: 'DISB_CB_IA', subStage: 'DISB_CB_IA_SUBMITTED_BY_BSE' },
    WITH_GT:             { stage: 'DISB_CB_IA', subStage: 'DISB_CB_IA_WITH_GT' },
    WITH_SDE:            { stage: 'DISB_CB_IA', subStage: 'DISB_CB_IA_WITH_SDE' },
    WITH_HO_MAKER:       { stage: 'DISB_CB_IA', subStage: 'DISB_CB_IA_WITH_HO_MAKER' },
    WITH_HO_CHECKER:     { stage: 'DISB_CB_IA', subStage: 'DISB_CB_IA_WITH_HO_CHECKER' },
    REVERTED_TO_BSE:     { stage: 'DISB_CB_IA', subStage: 'DISB_CB_IA_REVERTED_TO_BSE' },
    REJECTED:            { stage: 'DISB_CB_IA', subStage: 'DISB_CB_IA_REJECTED' },
    APPROVED:            { stage: 'DISB_CB_IA', subStage: 'DISB_CB_IA_APPROVED' },
  },
  BSE_SALARY: {
    SUBMITTED_BY_MPA:    { stage: 'DISB_BSE_SALARY', subStage: 'DISB_BSE_SALARY_SUBMITTED_BY_MPA' },
    WITH_GT:             { stage: 'DISB_BSE_SALARY', subStage: 'DISB_BSE_SALARY_WITH_GT' },
    WITH_HO_MAKER:       { stage: 'DISB_BSE_SALARY', subStage: 'DISB_BSE_SALARY_WITH_HO_MAKER' },
    WITH_HO_CHECKER:     { stage: 'DISB_BSE_SALARY', subStage: 'DISB_BSE_SALARY_WITH_HO_CHECKER' },
    REVERTED_TO_MPA:     { stage: 'DISB_BSE_SALARY', subStage: 'DISB_BSE_SALARY_REVERTED_TO_MPA' },
    REJECTED:            { stage: 'DISB_BSE_SALARY', subStage: 'DISB_BSE_SALARY_REJECTED' },
    APPROVED:            { stage: 'DISB_BSE_SALARY', subStage: 'DISB_BSE_SALARY_APPROVED' },
  },
}

// GET /industry-association-registrations/stages
// Returns `[{ id, stage, subStage }]` — the global stage registry. The
// endpoint path is IA-registration-scoped but the table is shared across
// modules, so disbursement stages (once seeded) will appear here too.
export function listStages({ signal } = {}) {
  return apiFetch('/industry-association-registrations/stages', { signal })
}

// Lookup helper — turns a `{ stage, subStage }` pair into the backend's
// numeric id. Returns null (not undefined) when the stage isn't seeded
// so callers can detect and gracefully disable the action.
//
//   const id = findStageId(stages, SUBSTAGE_KEY.CAPEX.REVERTED_TO_BSE)
//   if (id == null) → stage not seeded yet; show a disabled button + tooltip
export function findStageId(stages, key) {
  if (!Array.isArray(stages) || !key) return null
  const row = stages.find((s) => s.stage === key.stage && s.subStage === key.subStage)
  return row?.id ?? null
}
