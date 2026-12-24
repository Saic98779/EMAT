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

// ── Disbursement stages ───────────────────────────────────────────────────
// Live registry checked 2026-12-24: backend seeded the same steps for CAPEX,
// Capacity Building, Salary and Exposure Visit, named `<PREFIX>_<STEP>`.
// `currentStage` on a record reads `<STAGE>.<SUB_STAGE>`.
//
// A step records what was DONE, so the entry sits with the next desk:
// GT_APPROVED means it is waiting for the SDE. Each send-back goes one desk
// down, and BSE resubmits by moving the entry to RAISED again.
export const CAPEX_STAGE = 'DISBURSEMENT_CAPEX'

export const DESK = {
  BSE: 'BSE',
  GT: 'GT',
  SDE: 'SDE',
  HO_MAKER: 'HO_MAKER',
  HO_CHECKER: 'HO_CHECKER',
  DONE: 'DONE',
}

export const DESK_LABEL = {
  BSE: 'BSE',
  GT: 'Field Manager',
  SDE: 'SIDBI SDE',
  HO_MAKER: 'SIDBI HO Maker',
  HO_CHECKER: 'SIDBI HO Checker',
}

export const STEPS = {
  RAISED:              { desk: DESK.GT,         label: 'With Field Manager' },
  GT_APPROVED:         { desk: DESK.SDE,        label: 'With SDE' },
  GT_REVERT:           { desk: DESK.BSE,        label: 'Sent back to BSE' },
  SIDBI_APPROVED:      { desk: DESK.HO_MAKER,   label: 'With HO Maker' },
  SIDBI_REVERT:        { desk: DESK.GT,         label: 'Sent back to Field Manager' },
  HO_MAKER_APPROVED:   { desk: DESK.HO_CHECKER, label: 'With HO Checker' },
  HO_MAKER_REVERT:     { desk: DESK.SDE,        label: 'Sent back to SDE' },
  HO_CHECKER_APPROVED: { desk: DESK.DONE,       label: 'Approved' },
  HO_CHECKER_REVERT:   { desk: DESK.HO_MAKER,   label: 'Sent back to HO Maker' },
}

// What each reviewing desk may do from its own queue.
export const DESK_MOVES = {
  GT:         { approve: 'GT_APPROVED',         revert: 'GT_REVERT' },
  SDE:        { approve: 'SIDBI_APPROVED',      revert: 'SIDBI_REVERT' },
  HO_MAKER:   { approve: 'HO_MAKER_APPROVED',   revert: 'HO_MAKER_REVERT' },
  HO_CHECKER: { approve: 'HO_CHECKER_APPROVED', revert: 'HO_CHECKER_REVERT' },
}

// 'DISBURSEMENT_CAPEX.DISBURSEMENT_CAPEX_GT_APPROVED' → 'GT_APPROVED'.
// Null when there is no stage, or it belongs to another module.
export function stepFromStage(currentStage, stage) {
  const sub = String(currentStage || '').split('.').pop()
  if (!sub.startsWith(`${stage}_`)) return null
  const step = sub.slice(stage.length + 1)
  return STEPS[step] ? step : null
}

// GET /industry-association-registrations/stages
// Returns `[{ id, stage, subStage }]` — the global stage registry. The
// endpoint path is IA-registration-scoped but the table is shared across
// modules, so the disbursement stages are listed here too.
export function listStages({ signal } = {}) {
  return apiFetch('/industry-association-registrations/stages', { signal })
}

// Backend numeric id for a step, or null when the registry doesn't have it.
export function findStageId(stages, stage, step) {
  if (!Array.isArray(stages)) return null
  const row = stages.find((s) => s.stage === stage && s.subStage === `${stage}_${step}`)
  return row?.id ?? null
}
