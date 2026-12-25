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
//   /disbursement-note-capacity-building-ia-officials/{id}/stage (2026-12-25)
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
  capacityBuildingOfficials: '/disbursement-note-capacity-building-ia-officials',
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
export const patchDiaEnhancementStage     = (id, body) => patchStage('diaEnhancement', id, body)
export const patchDiaExposureVisitStage   = (id, body) => patchStage('diaExposureVisit', id, body)

// ── Disbursement approval flows ───────────────────────────────────────────
// Live registry checked 2026-12-24: backend seeded the same steps for CAPEX,
// Capacity Building, Salary and Exposure Visit, named `<STAGE>_<STEP>`.
// `currentStage` on a record reads `<STAGE>.<SUB_STAGE>`.
//
// A step is RAISED, or `<desk>_APPROVED` / `<desk>_REVERT`. It records what
// was DONE, so the entry sits with the neighbouring desk: GT_APPROVED means
// it is waiting for the next one, GT_REVERT that it is back with the raiser.
// The raiser resubmits by moving the entry to RAISED again.
export const DESK_LABEL = {
  BSE: 'BSE',
  MPA: 'Manpower Agency',
  GT: 'Field Manager',
  PMU: 'GT PMU',
  SDE: 'SIDBI SDE',
  HO_MAKER: 'SIDBI HO Maker',
  HO_CHECKER: 'SIDBI HO Checker',
}

// Backend calls the SDE's steps SIDBI_*. GT PMU takes the GT_* steps in the
// flow it reviews.
const STEP_PREFIX = { GT: 'GT', PMU: 'GT', SDE: 'SIDBI', HO_MAKER: 'HO_MAKER', HO_CHECKER: 'HO_CHECKER' }

// `desks` runs from the raiser to the final approver. `legacyStep` places
// notes that have no stage of their own (raised before the stages existed, or
// not moved since they were raised) from their review columns.
export const FLOWS = {
  capex: {
    stage: 'DISBURSEMENT_CAPEX',
    raised: 'RAISED',
    desks: ['BSE', 'GT', 'SDE', 'HO_MAKER', 'HO_CHECKER'],
    legacyStep: (dto) => (
      dto.recommendation === true ? 'SIDBI_APPROVED'
      : dto.recommendation === false ? 'SIDBI_REVERT'
      : dto.gtCapexVerificationComments ? 'GT_APPROVED'
      : 'RAISED'),
  },
  capacityBuildingIa: {
    stage: 'DISBURSEMENT_CAPACITY_BUILDING',
    raised: 'RAISED',
    desks: ['BSE', 'GT', 'SDE', 'HO_MAKER', 'HO_CHECKER'],
    legacyStep: (dto) => (
      dto.status === 'APPROVED' || dto.recommendation === true ? 'SIDBI_APPROVED'
      : dto.status || dto.recommendation === false ? 'SIDBI_REVERT'
      : dto.gtCommentsOnEventOutcomeImpact ? 'GT_APPROVED'
      : 'RAISED'),
  },
  // IA officials notes share the Capacity Building stages, but go from the
  // agency to GT PMU and skip the SDE.
  capacityBuildingOfficials: {
    stage: 'DISBURSEMENT_CAPACITY_BUILDING',
    raised: 'RAISED',
    desks: ['MPA', 'PMU', 'HO_MAKER', 'HO_CHECKER'],
    legacyStep: (dto) => (
      isApproved(dto) || dto.recommendation === 'Recommended' ? 'HO_MAKER_APPROVED'
      : dto.status || dto.recommendation ? 'HO_MAKER_REVERT'
      : dto.gtCommentsOnEventOutcomeImpact ? 'GT_APPROVED'
      : 'RAISED'),
  },
  // Salary has no SDE desk.
  bseSalary: {
    stage: 'SALARY',
    raised: 'REQUEST_RAISED',
    desks: ['MPA', 'GT', 'HO_MAKER', 'HO_CHECKER'],
    legacyStep: (dto) => (
      isApproved(dto) || dto.recommendation === true ? 'HO_MAKER_APPROVED'
      : dto.recommendation === false ? 'HO_MAKER_REVERT'
      : String(dto.verifiedBy || '').trim() ? 'GT_APPROVED'
      : 'RAISED'),
  },
}

// Older salary notes carry 'APPROVED' or 'Approved'.
export const isApproved = (dto) => String(dto?.status || '').toUpperCase() === 'APPROVED'

// What a reviewing desk may do from its own queue.
export const movesOf = (desk) => ({
  approve: `${STEP_PREFIX[desk]}_APPROVED`,
  revert: `${STEP_PREFIX[desk]}_REVERT`,
})

// Which desk an entry sits with after a step; 'DONE' after the last approval.
// Undefined when the step doesn't belong to this module's flow.
export function deskAfter(module, step) {
  const { desks } = FLOWS[module]
  if (step === 'RAISED') return desks[1]
  const at = desks.findIndex((d) => STEP_PREFIX[d] && step.startsWith(`${STEP_PREFIX[d]}_`))
  if (at < 0) return undefined
  if (step === movesOf(desks[at]).approve) return desks[at + 1] ?? 'DONE'
  if (step === movesOf(desks[at]).revert) return desks[at - 1]
  return undefined
}

// Where a note is now, e.g.
// 'DISBURSEMENT_CAPEX.DISBURSEMENT_CAPEX_GT_APPROVED' → 'GT_APPROVED'.
export function stepOf(module, dto) {
  const { stage, raised, legacyStep } = FLOWS[module]
  const sub = String(dto.currentStage || '').split('.').pop()
  if (sub.startsWith(`${stage}_`)) {
    const name = sub.slice(stage.length + 1)
    const step = name === raised ? 'RAISED' : name
    if (deskAfter(module, step)) return step
  }
  return legacyStep(dto)
}

export const deskOf = (module, dto) => deskAfter(module, stepOf(module, dto))

export function stepLabel(module, step) {
  const desk = deskAfter(module, step)
  if (desk === 'DONE') return 'Approved'
  const name = DESK_LABEL[desk].replace('SIDBI ', '')
  return step.endsWith('_REVERT') ? `Sent back to ${name}` : `With ${name}`
}

// GET /industry-association-registrations/stages
// Returns `[{ id, stage, subStage }]` — the global stage registry. The
// endpoint path is IA-registration-scoped but the table is shared across
// modules, so the disbursement stages are listed here too.
export function listStages({ signal } = {}) {
  return apiFetch('/industry-association-registrations/stages', { signal })
}

// Backend numeric id for a step. The registry is matched by name, so nothing
// here depends on database ids.
export function findStageId(stages, module, step) {
  const { stage, raised } = FLOWS[module]
  const subStage = `${stage}_${step === 'RAISED' ? raised : step}`
  const row = (Array.isArray(stages) ? stages : [])
    .find((s) => s.stage === stage && s.subStage === subStage)
  if (row?.id == null) throw new Error(`Stage ${subStage} is not set up on the server.`)
  return row.id
}
