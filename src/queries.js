// Centralised query-key catalogue + hooks. All React Query interactions in
// the app should go through here so mutations know which caches to invalidate
// after an update.
//
// Key shape convention:
//   [entity, kind, ...selectors]
// e.g. ['ias', 'list'], ['ias', 'detail', id], ['appraisals', 'byRegistration', regId]
//
// When you add a new endpoint:
//   1. Add its key here in queryKeys.
//   2. Add a `useX` (query) or `useXMutation` hook.
//   3. In the mutation's onSuccess, call qc.invalidateQueries({ queryKey: keys.X })
//      for anything that could be affected.
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import {
  listIndustryAssociations,
  listIndustryAssociationsDropdown,
  getIndustryAssociation,
  approveIndustryAssociation,
  updateIndustryAssociation,
  fromDto as iaFromDto,
} from './apis/industryAssociations'
import {
  listAllStages,
  getStageHistory,
  listRegistrationsByStage,
} from './apis/registrationStages'
import {
  listAppraisals,
  getAppraisal,
  getAppraisalByRegistration,
  getAppraisalGrantProposal,
  createAppraisal,
  updateAppraisal,
  approveAppraisal,
  fromDto as appraisalFromDto,
} from './apis/industryAssociationAppraisals'
import {
  listBseRecommendations,
  getBseRecommendation,
  searchBseRecommendations,
  listBseRecommendationsByGtStatus,
  listBseRecommendationsByPmuStatus,
  listBseRecommendationsByHoStatus,
  listBseRecommendationsByMappedStatus,
  listBseRecommendationsByRegistration,
  listBseByUserSelected,
  listBseByVendorSelected,
  listMyIndustryAssociations,
  createBseRecommendation,
  updateBseRecommendation,
  fromDto as bseFromDto,
} from './apis/bseRecommendations'
import {
  listUsers, createUser, updateUserStatus,
  searchUsers, listUsersByRole, unwrapList as unwrapUsers,
} from './apis/users'
import { listBranchesByState, listSdesByBranch } from './apis/dropdowns'
import {
  listVendors, getVendor, getVendorByUser, createVendor, updateVendor, deleteVendor,
  listVendorsDropdown,
} from './apis/vendors'
import { listFiles, FILE_STAGE } from './apis/files'
import { listPincodeStates, listPincodeDistricts } from './apis/pincodes'
import { validatePan } from './apis/validations'
import {
  listVendorDisbursements, getVendorDisbursement,
  updateVendorDisbursement, reviewerUpdateVendorDisbursement,
  deleteVendorDisbursement,
  flattenInvoiceForList as flattenSalaryForList,
  getVendorDisbursedTillDate,
} from './apis/vendorDisbursements'
import {
  listBseAttendance, getBseAttendance, createBseAttendance,
  updateBseAttendance, deleteBseAttendance,
  listBseAttendanceByRecommendation,
} from './apis/bseAttendance'
import {
  listBseAttendanceManualRequests, getBseAttendanceManualRequest,
  listBseAttendanceManualRequestsByRecommendation,
  listBseAttendanceManualRequestsByStatus,
  createBseAttendanceManualRequest, updateBseAttendanceManualRequest,
  deleteBseAttendanceManualRequest,
  approveBseAttendanceManualRequest, rejectBseAttendanceManualRequest,
} from './apis/bseAttendanceManualRequest'
import {
  listDisbursementCapex, getDisbursementCapex,
  listDisbursementCapexByRegistration,
  createDisbursementCapex, updateDisbursementCapex, deleteDisbursementCapex,
  flattenInvoiceForList as flattenCapexForList,
  getDisbursementCapexDisbursedTillDate,
} from './apis/disbursementCapex'
import {
  patchCapexStage,
  patchCapacityBuildingIaStage,
  patchBseSalaryStage,
  listStages, findStageId, CAPEX_STAGE,
} from './apis/stageTransitions'
import {
  listDisbursementCapacityBuilding, getDisbursementCapacityBuilding,
  listDisbursementCapacityBuildingByRegistration,
  createDisbursementCapacityBuilding, updateDisbursementCapacityBuilding,
  deleteDisbursementCapacityBuilding,
  flattenInvoiceForList,
  getDisbursementCapacityBuildingDisbursedTillDate,
} from './apis/disbursementCapacityBuilding'
import {
  listCapacityBuildingOfficials, getCapacityBuildingOfficials,
  listCapacityBuildingOfficialsByRegistration,
  createCapacityBuildingOfficials, updateCapacityBuildingOfficials,
  deleteCapacityBuildingOfficials,
} from './apis/disbursementCapacityBuildingOfficials'
import {
  listActionPlans, getActionPlan,
  createActionPlan, updateActionPlan, deleteActionPlan,
} from './apis/actionPlans'
import {
  listEligibilityMatrix, getEligibilityMatrix,
  listEligibilityMatrixRegistrationsDropdown,
  getEligibilityMatrixByRegistration,
  createEligibilityMatrix, updateEligibilityMatrix, deleteEligibilityMatrix,
} from './apis/eligibilityMatrix'
import {
  getSustainabilityMatrix,
  getSustainabilityMatrixByAppraisal,
  createSustainabilityMatrix, updateSustainabilityMatrix, deleteSustainabilityMatrix,
  updateSustainabilityActionPlan,
} from './apis/sustainabilityMatrix'
import {
  updateContentStatus, updateLegacyContentStatus, listContent, getContent,
} from './apis/contentStatus'
import { updateContent, resubmitContent } from './apis/diaContent'
import { BY_SLUG as DIA_BY_SLUG, unwrapList as unwrapDiaList, diaExposureVisit } from './apis/diaMonitoring'
import { listRegionalOffices, unwrapList as unwrapROs, toRoOption } from './apis/regionalOffice'
import {
  getCapacityBuildingReport, unwrapList as unwrapCbReport,
  getCapacityBuildingEventNames,
} from './apis/capacityBuildingReport'

// ── Key catalogue ─────────────────────────────────────────────────────────
export const keys = {
  ias: {
    all: ['ias'],
    lists: () => ['ias', 'list'],
    // Normalise to string — the id arrives as a number from DTOs (setQueryData
    // in useApproveIA / useUpdateIA) and as a string from useParams (useIA on
    // detail pages). Without coercion the two write / read at different
    // cache slots and the post-approve UI stays stale.
    detail: (id) => ['ias', 'detail', String(id)],
    stageHistory: (id) => ['ias', 'stageHistory', String(id)],
    byStage: (stageId) => ['ias', 'byStage', String(stageId)],
  },
  registrationStages: {
    all: ['registrationStages', 'all'],
  },
  appraisals: {
    all: ['appraisals'],
    lists: () => ['appraisals', 'list'],
    detail: (id) => ['appraisals', 'detail', String(id)],
    byRegistration: (regId) => ['appraisals', 'byRegistration', String(regId)],
  },
  bse: {
    all: ['bse'],
    lists: () => ['bse', 'list'],
    detail: (id) => ['bse', 'detail', id],
    search: (name) => ['bse', 'search', name],
    byGtStatus: (status) => ['bse', 'gt-status', status],
    byPmuStatus: (status) => ['bse', 'pmu-status', status],
    byHoStatus: (status) => ['bse', 'ho-status', status],
    byMappedStatus: (status) => ['bse', 'mapped', status],
    byRegistration: (regId) => ['bse', 'byRegistration', regId],
    byUserSelected: (userId) => ['bse', 'byUserSelected', String(userId)],
    // Cached lookup for "the recommendation belonging to the logged-in BSE
    // user" — resolved via bseName search + email/mobile disambiguation.
    forBseLogin: (id) => ['bse', 'forBseLogin', String(id)],
  },
  users: {
    all: ['users'],
    search: (params) => ['users', 'search', params],
    byRole: (role) => ['users', 'byRole', role],
  },
  dia: {
    monitoring: (slug) => ['dia', 'monitoring', slug],
    monitoringDetail: (slug, id) => ['dia', 'monitoring', slug, 'detail', String(id)],
  },
  regionalOffices: {
    all: ['regional-offices'],
  },
  capacityBuildingReport: {
    all: (params) => ['capacity-building-report', params || {}],
  },
  branches: {
    byState: (state) => ['branches', 'byState', state],
  },
  sdes: {
    byBranch: (branchId) => ['sdes', 'byBranch', branchId],
  },
  vendors: {
    all: ['vendors'],
    lists: () => ['vendors', 'list'],
    detail: (id) => ['vendors', 'detail', id],
    byUser: (userId) => ['vendors', 'byUser', String(userId)],
    dropdown: () => ['vendors', 'dropdown'],
  },
  vendorDisbursements: {
    all: ['vendor-disbursements'],
    lists: () => ['vendor-disbursements', 'list'],
    detail: (id) => ['vendor-disbursements', 'detail', String(id)],
  },
  capex: {
    all: ['capex'],
    lists: () => ['capex', 'list'],
    detail: (id) => ['capex', 'detail', id],
    byRegistration: (regId) => ['capex', 'byRegistration', regId],
  },
  capacityBuilding: {
    all: ['capacity-building'],
    lists: () => ['capacity-building', 'list'],
    detail: (id) => ['capacity-building', 'detail', id],
    byRegistration: (regId) => ['capacity-building', 'byRegistration', regId],
  },
  capacityBuildingOfficials: {
    all: ['capacity-building-officials'],
    lists: () => ['capacity-building-officials', 'list'],
    detail: (id) => ['capacity-building-officials', 'detail', id],
    byRegistration: (regId) => ['capacity-building-officials', 'byRegistration', regId],
  },
  actionPlans: {
    all: ['action-plans'],
    lists: () => ['action-plans', 'list'],
    detail: (id) => ['action-plans', 'detail', String(id)],
  },
  eligibility: {
    all: ['eligibility'],
    lists: () => ['eligibility', 'list'],
    detail: (id) => ['eligibility', 'detail', id],
    byRegistration: (regId) => ['eligibility', 'byRegistration', regId],
    registrationsDropdown: () => ['eligibility', 'registrationsDropdown'],
  },
  sustainability: {
    all: ['sustainability'],
    detail: (id) => ['sustainability', 'detail', id],
    byAppraisal: (appraisalId) => ['sustainability', 'byAppraisal', appraisalId],
  },
  files: {
    // Now keyed by (registrationId, stage, stageId) since the backend path
    // changed to `/files/{registrationId}/{stage}/{stageId}`. Old callers
    // that only knew registrationId collide across entity types (IA 21 vs
    // BSE 21); the stage tag disambiguates them.
    byScope: (regId, stage, stageId) =>
      ['files', 'byScope', String(regId), String(stage), String(stageId)],
  },
  bseAttendance: {
    all: ['bse-attendance'],
    lists: () => ['bse-attendance', 'list'],
    detail: (id) => ['bse-attendance', 'detail', String(id)],
    byRecommendation: (recId) => ['bse-attendance', 'byRecommendation', recId],
  },
  bseAttendanceManualRequest: {
    all: ['bse-attendance-manual-request'],
    lists: () => ['bse-attendance-manual-request', 'list'],
    detail: (id) => ['bse-attendance-manual-request', 'detail', String(id)],
    byRecommendation: (recId) => ['bse-attendance-manual-request', 'byRecommendation', recId],
    byStatus: (status) => ['bse-attendance-manual-request', 'byStatus', status],
  },
}

// Backends may return a raw array, a Spring Page (`{ content: [] }`), or the
// generic `{ items: [] }` shape.
function unwrapList(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.content)) return data.content
  if (Array.isArray(data?.items)) return data.items
  return []
}

// ── IA registrations ──────────────────────────────────────────────────────
// The list view derives its status from both the registration and its linked
// appraisal — so we fetch both in parallel and join by registrationId.
export function useIAs({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.ias.lists(),
    enabled,
    // Big joined payload (registrations + appraisals). Every IA mutation
    // already invalidates the cache, so a long stale window here only
    // skips redundant refetches during idle navigation — the data isn't
    // actually stale, we just stop re-hitting two big endpoints on every
    // page mount of the sidebar's live-badge hook.
    staleTime: 5 * 60 * 1000,   // 5 min
    gcTime: 30 * 60 * 1000,     // keep in memory 30 min after last use
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const [regsRaw, apprsRaw] = await Promise.all([
        listIndustryAssociations({ signal }),
        listAppraisals({ signal }).catch(() => []),
      ])
      const regs = unwrapList(regsRaw)
      const apprs = unwrapList(apprsRaw)
      // NOTE: `apprs` here is the raw list from listAppraisals — the DTO
      // shape (registrationId + id), not the fromDto-mapped version. Same
      // for `regs`, which is why we look up by `r.id`.
      const byReg = new Map(apprs.map((a) => [a.registrationId, a]).filter(([k]) => !!k))
      return regs.map((r) => iaFromDto(r, byReg.get(r.id) || null))
    },
  })
}

export function useIA(id, options = {}) {
  return useQuery({
    queryKey: keys.ias.detail(id),
    enabled: !!id && (options.enabled ?? true),
    queryFn: async ({ signal }) => {
      const [reg, appr] = await Promise.all([
        getIndustryAssociation(id, { signal }),
        getAppraisalByRegistration(id, { signal }).catch(() => null),
      ])
      return iaFromDto(reg, appr || null)
    },
  })
}

// PATCH approve — reviewer stamps a decision at a specific sub-stage.
// Accepts the same `{ isSidbeApproved, stageId, stageComments }` shape as
// the underlying API helper.
//
// `stageId`      — id of the sub-stage this decision applies to (from
//                  `useAllStages()`). Optional for the legacy L1-approval
//                  path where backend still infers the sub-stage.
// `stageComments`— reviewer's remarks. Required for reject / revert flows
//                  per backend contract; frontend gates that separately.
export function useApproveIA() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, isSidbeApproved = true, stageId, stageComments }) =>
      approveIndustryAssociation(id, { isSidbeApproved, stageId, stageComments }),
    onSuccess: (_updated, { id }) => {
      // Backend note: the PATCH /approve response body is stale — it
      // reflects the record state *before* the write, not after. Feeding
      // that stale DTO into the detail cache would make the page flash
      // pre-write data. Just invalidate and let the next GET show the
      // truth. Same pattern applies to every write hook below.
      qc.invalidateQueries({ queryKey: keys.ias.stageHistory(id) })
      qc.invalidateQueries({ queryKey: keys.ias.detail(id), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.ias.lists(), refetchType: 'all' })
    },
  })
}

// ── Stage / sub-stage workflow ──────────────────────────────────────────

// Master list of every stage/sub-stage the backend knows about. Small
// static payload — cached for a long time so the workflow renderer
// doesn't refetch it on every workspace open.
export function useAllStages() {
  return useQuery({
    queryKey: keys.registrationStages.all,
    queryFn: ({ signal }) => listAllStages({ signal }),
    staleTime: 60 * 60 * 1000, // 1h — this list changes with backend deploys, not user actions
    gcTime: 24 * 60 * 60 * 1000,
  })
}

// Per-IA audit trail — every sub-stage transition in ascending time order.
// Drives the workflow tracker's sub-stage completion state and the
// stage-history timeline.
export function useStageHistory(registrationId) {
  return useQuery({
    queryKey: keys.ias.stageHistory(registrationId),
    enabled: registrationId != null && registrationId !== 'new',
    queryFn: ({ signal }) => getStageHistory(registrationId, { signal }),
  })
}

// Every IA currently sitting at a given sub-stage — feeds reviewer queues.
export function useRegistrationsByStage(stageId) {
  return useQuery({
    queryKey: keys.ias.byStage(stageId),
    enabled: stageId != null,
    queryFn: ({ signal }) => listRegistrationsByStage(stageId, { signal }),
  })
}

// India-wide pincode master fetchers used by any page that needs a
// state / district picker fed from backend data instead of hardcoded
// geo constants. Cached forever within the session — the master rarely
// changes and each list is a few KB.
const FOREVER = { staleTime: Infinity, gcTime: 24 * 60 * 60 * 1000 }

export function usePincodeStates() {
  return useQuery({
    queryKey: ['pincodes', 'states'],
    queryFn: ({ signal }) => listPincodeStates({ signal }),
    ...FOREVER,
  })
}

export function usePincodeDistricts(state) {
  return useQuery({
    queryKey: ['pincodes', 'districts', state || ''],
    enabled: !!state,
    queryFn: ({ signal }) => listPincodeDistricts(state, { signal }),
    ...FOREVER,
  })
}

// UAT 2026-10-01 — live PAN duplicate check. The IA onboarding form
// used to let the user fill the whole L1 record and only discover a
// PAN collision via the backend's unique-constraint 400 on submit.
// `/validations/pan` returns `{ panNo, duplicate }` synchronously, so
// we fire it as soon as the typed value matches the 10-char PAN regex
// and surface the result inline on the field.
//
// Cached forever per PAN — the answer only changes when another IA
// claims that PAN, which is a rare write path and worth a stale read
// vs. refetching on every keystroke.
export function useValidatePan(panNo) {
  const normalised = String(panNo || '').toUpperCase().trim()
  const looksLikePan = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalised)
  return useQuery({
    queryKey: ['validations', 'pan', normalised],
    enabled: looksLikePan,
    queryFn: ({ signal }) => validatePan(normalised, { signal }),
    // When the endpoint 500s (e.g. deployed backend hasn't picked up
    // the /validations/pan handler yet) React Query's default of 3
    // retries fires 4 requests per typed PAN and spams DevTools. One
    // attempt is enough: the UI already degrades to a soft "couldn't
    // verify" message, and the backend's own unique-constraint catches
    // a real duplicate at save-time.
    retry: false,
    ...FOREVER,
  })
}

// Parallel fetch of the same by-stage endpoint for several stage ids —
// returns the de-duplicated union. Used by pages that need "IAs at
// stage X OR Y OR …" (e.g. the BSE candidate form, which wants any IA
// past L1 approval regardless of where it sits in the L2 workflow).
// Shape mirrors useRegistrationsByStage — { data, isLoading, isFetching,
// error }. `data` is always a plain array; empty when no stages given.
export function useRegistrationsByStages(stageIds = []) {
  const ids = Array.isArray(stageIds) ? stageIds.filter((n) => n != null) : []
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: keys.ias.byStage(id),
      queryFn: ({ signal }) => listRegistrationsByStage(id, { signal }),
    })),
  })
  const data = useMemo(() => {
    const seen = new Set()
    const out = []
    for (const r of results) {
      for (const ia of unwrapList(r?.data) || []) {
        const key = ia?.id != null ? String(ia.id) : null
        if (!key || seen.has(key)) continue
        seen.add(key)
        out.push(ia)
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results.map((r) => r?.data).join('|')])
  return {
    data,
    isLoading: results.some((r) => r.isLoading),
    isFetching: results.some((r) => r.isFetching),
    error: results.find((r) => r.error)?.error || null,
  }
}

// SDE edit / L1 submit — PUT the full IA registration. Backend's PUT
// response body is stale (returns pre-write state), so we never seed the
// cache from `updated`. Just invalidate detail + list + stage-history and
// let the next GET show the freshly-persisted record.
export function useUpdateIA() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values, extra }) => updateIndustryAssociation(id, values, extra),
    onSuccess: (_updated, { id }) => {
      qc.invalidateQueries({ queryKey: keys.ias.detail(id), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.ias.lists(), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.ias.stageHistory(id) })
    },
  })
}

// ── IA appraisals (Level 2) ───────────────────────────────────────────────
export function useAppraisals({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.appraisals.lists(),
    enabled,
    // Same rationale as useIAs — cache aggressively; mutations invalidate.
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => listAppraisals({ signal }).then((d) => unwrapList(d).map(appraisalFromDto)),
  })
}

export function useAppraisal(id) {
  return useQuery({
    queryKey: keys.appraisals.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getAppraisal(id, { signal }).then(appraisalFromDto),
  })
}

// Returns the raw appraisal DTO (not fromDto-mapped) — the GT Appraisal form
// needs the full backend field set to prefill.
export function useAppraisalByRegistration(regId) {
  return useQuery({
    queryKey: keys.appraisals.byRegistration(regId),
    enabled: !!regId,
    queryFn: ({ signal }) => getAppraisalByRegistration(regId, { signal }).catch(() => null),
  })
}

// Dedicated grant-split endpoint — 2026-12-08.
// `GET /industry-association-appraisals/registration/{registrationId}/grant-proposal`
// returns `{ grantProposedSalary, grantProposedCapex, grantProposedCapacityBuilding }`.
// Used as the authoritative "Sanctioned Amount" source on every disbursement
// form (BSE CB, BSE CAPEX, MPA salary). The `.catch(() => null)` keeps the
// form usable on IAs that have no appraisal yet (the controller 404s there)
// — callers show the field as blank + fall through to the prior-note
// fallback as a secondary source.
export function useAppraisalGrantProposal(regId) {
  return useQuery({
    queryKey: ['appraisals', 'grant-proposal', regId],
    enabled: !!regId,
    queryFn: ({ signal }) => getAppraisalGrantProposal(regId, { signal }).catch(() => null),
    staleTime: 5 * 60_000,
  })
}

// Bulk variant — one fetch per unique registrationId in the input list,
// cached under the same keys as the single-registration hook so a page
// that uses both doesn't double-fetch. Returns a Map keyed by
// registrationId so consumers can look the three grant splits up per row
// (used by the MPA salary form to show each selected BSE's IA sanctioned
// salary alongside the deductions table).
export function useAppraisalGrantProposals(regIds) {
  const uniqueIds = useMemo(() => {
    const seen = new Set()
    const out = []
    for (const id of (regIds || [])) {
      if (id == null || id === '' || seen.has(id)) continue
      seen.add(id)
      out.push(id)
    }
    return out
  }, [JSON.stringify(regIds || [])])

  const results = useQueries({
    queries: uniqueIds.map((id) => ({
      queryKey: ['appraisals', 'grant-proposal', id],
      enabled: !!id,
      queryFn: ({ signal }) => getAppraisalGrantProposal(id, { signal }).catch(() => null),
      staleTime: 5 * 60_000,
    })),
  })

  // Map<registrationId, { grantProposedSalary, grantProposedCapex, grantProposedCapacityBuilding } | null>
  const byId = useMemo(() => {
    const m = new Map()
    uniqueIds.forEach((id, i) => m.set(id, results[i]?.data ?? null))
    return m
  }, [uniqueIds, results])

  const isLoading = results.some((r) => r.isLoading)
  return { byId, isLoading }
}

// GT submits the detailed appraisal for the first time. On success we
// invalidate the parent IA (status flips to "Final Review (L2)") + lists.
// registrationId is read from the *request* body — we can't rely on the
// response echoing it back. Backend's write responses are stale, so we
// invalidate everywhere and let the next GET show truth.
export function useCreateAppraisal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createAppraisal(body),
    onSuccess: (_created, body) => {
      const regId = body?.registrationId
      qc.invalidateQueries({ queryKey: keys.appraisals.all, refetchType: 'all' })
      if (regId) {
        qc.invalidateQueries({ queryKey: keys.appraisals.byRegistration(regId), refetchType: 'all' })
        qc.invalidateQueries({ queryKey: keys.ias.detail(regId), refetchType: 'all' })
        // Backend writes a stage-history row when `stageId` rides on the
        // create — without invalidating this cache, the workspace's
        // stage tracker keeps rendering the just-submitted sub-stage as
        // IN_PROGRESS instead of COMPLETED until the next natural
        // refetch, because deriveSubStage falls through to the
        // currentStage-matching branch when no matching history entry
        // is found.
        qc.invalidateQueries({ queryKey: keys.ias.stageHistory(regId), refetchType: 'all' })
      }
      qc.invalidateQueries({ queryKey: keys.ias.lists(), refetchType: 'all' })
    },
  })
}

// GT revises an existing appraisal (or Cluster Expert adds comments).
export function useUpdateAppraisal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }) => updateAppraisal(id, body),
    onSuccess: (_updated, { id, body }) => {
      const regId = body?.registrationId
      qc.invalidateQueries({ queryKey: keys.appraisals.detail(id), refetchType: 'all' })
      if (regId) {
        qc.invalidateQueries({ queryKey: keys.appraisals.byRegistration(regId), refetchType: 'all' })
        qc.invalidateQueries({ queryKey: keys.ias.detail(regId), refetchType: 'all' })
        // Stage-history refetch — see comment on useCreateAppraisal.
        qc.invalidateQueries({ queryKey: keys.ias.stageHistory(regId), refetchType: 'all' })
      }
      qc.invalidateQueries({ queryKey: keys.appraisals.lists(), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.ias.lists(), refetchType: 'all' })
    },
  })
}

// Reviewer decision on the L2 appraisal — SDE grants sanction, CE adds
// comments, HO Maker signs off. Callers should pass `registrationId` in the
// variables so we can invalidate the parent IA even if the response omits
// it. Workflow keys (`stageId`, `stageComments`) are forwarded through to
// the underlying PUT so the appraisal's sub-stage advances atomically.
export function useApproveAppraisal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, isSidbeApproved = null, stageId, stageComments }) =>
      approveAppraisal(id, { isSidbeApproved, stageId, stageComments }),
    onSuccess: (_updated, { id, registrationId }) => {
      qc.invalidateQueries({ queryKey: keys.appraisals.detail(id), refetchType: 'all' })
      if (registrationId) {
        qc.invalidateQueries({ queryKey: keys.appraisals.byRegistration(registrationId), refetchType: 'all' })
        qc.invalidateQueries({ queryKey: keys.ias.detail(registrationId), refetchType: 'all' })
        qc.invalidateQueries({ queryKey: keys.ias.stageHistory(registrationId) })
      }
      qc.invalidateQueries({ queryKey: keys.appraisals.lists(), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.ias.lists(), refetchType: 'all' })
    },
  })
}

// ── BSE recommendations ────────────────────────────────────────────────────
export function useBseList({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.bse.lists(),
    enabled,
    queryFn: ({ signal }) => listBseRecommendations({ signal }).then((d) => unwrapList(d).map(bseFromDto)),
  })
}

export function useBse(id) {
  return useQuery({
    queryKey: keys.bse.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getBseRecommendation(id, { signal }),
  })
}

export function useBseSearch(name) {
  return useQuery({
    queryKey: keys.bse.search(name),
    enabled: !!name && name.length > 0,
    queryFn: ({ signal }) => searchBseRecommendations(name, { signal }).then((d) => unwrapList(d).map(bseFromDto)),
  })
}

export function useBseByGtStatus(status) {
  return useQuery({
    queryKey: keys.bse.byGtStatus(status),
    enabled: !!status,
    queryFn: ({ signal }) => listBseRecommendationsByGtStatus(status, { signal }).then((d) => unwrapList(d).map(bseFromDto)),
  })
}

export function useBseByPmuStatus(status) {
  return useQuery({
    queryKey: keys.bse.byPmuStatus(status),
    enabled: !!status,
    queryFn: ({ signal }) => listBseRecommendationsByPmuStatus(status, { signal }).then((d) => unwrapList(d).map(bseFromDto)),
  })
}

export function useBseByHoStatus(status) {
  return useQuery({
    queryKey: keys.bse.byHoStatus(status),
    enabled: !!status,
    queryFn: ({ signal }) => listBseRecommendationsByHoStatus(status, { signal }).then((d) => unwrapList(d).map(bseFromDto)),
  })
}

export function useBseByMappedStatus(status) {
  return useQuery({
    queryKey: keys.bse.byMappedStatus(status),
    enabled: status != null,
    queryFn: ({ signal }) => listBseRecommendationsByMappedStatus(status, { signal }).then((d) => unwrapList(d).map(bseFromDto)),
  })
}

export function useBseByRegistration(regId) {
  return useQuery({
    queryKey: keys.bse.byRegistration(regId),
    enabled: !!regId,
    queryFn: ({ signal }) => listBseRecommendationsByRegistration(regId, { signal }).then((d) => unwrapList(d).map(bseFromDto)),
  })
}

// Active BSE recommendations mapped to a vendor and marked as selected —
// the vendor's own resource pool (View My Resources + Raise Disbursement).
// Returns the raw DTOs (not `fromDto`-adapted) because we want the extra
// vendor-side fields like `iaSelected`, `vendorName`, `createdAt`.
export function useBseByUserSelected(userId) {
  return useQuery({
    queryKey: keys.bse.byUserSelected(userId),
    enabled: userId != null,
    queryFn: ({ signal }) => listBseByUserSelected(userId, { signal }).then(unwrapList),
  })
}

// Vendor-scoped selected BSEs — 2026-12-08 preferred source.
// GET /bse-recommendations/vendor/{vendorId}/selected returns every BSE
// whose `vendorId` points at this vendor AND whose `iaSelected` flag is
// true. Mirrors `useBseByUserSelected` but keyed by the vendor's own PK
// so the MPA form no longer depends on the (now-fragile) user-id anchor.
export function useBseByVendorSelected(vendorId) {
  return useQuery({
    queryKey: ['bse-recommendations', 'vendor-selected', vendorId],
    enabled: vendorId != null,
    queryFn: ({ signal }) => listBseByVendorSelected(vendorId, { signal }).then(unwrapList),
  })
}

// Resolves the BSE recommendation belonging to the currently logged-in
// BSE user. The backend does not model a direct BSE-user → recommendation
// link (userId on the DTO points to the MANPOWER_AGENCY vendor, not the
// BSE), so we hit `/bse-recommendations/search?bseName=…` and disambiguate
// on email or mobile — either uniquely identifies the record.
//
// `me` is the auth user object: { userId, email, contactNo?, name? }.
// GET /bse-recommendations/my-industry-associations — the IAs mapped to
// the authenticated BSE through active recommendations. Live-verified
// 2026-12-03 against `aiswarya@gmail.com` → returns one row for IA
// "Test25" (reg.id=129) with the apex-holder PII decrypting cleanly
// through the walker.
//
// Each row is `{ registration, appraisal }` — both the same DTOs other
// pages already consume. Replaces `useMyBseRecommendation` + `useIAs`
// fallback on the BSE workspace. `retry: false` because a 403 (role
// mis-assigned) or empty-array response shouldn't thrash.
export function useBseMyIndustryAssociations() {
  return useQuery({
    queryKey: ['bse', 'my-industry-associations'],
    queryFn: ({ signal }) => listMyIndustryAssociations({ signal }).then(unwrapList),
    retry: false,
    staleTime: 60 * 1000,
  })
}

export function useMyBseRecommendation(me) {
  const fullName = (me?.name || '').trim()
  const email = (me?.email || '').trim().toLowerCase()
  const mobile = (me?.contactNo || me?.mobile || '').trim()
  return useQuery({
    queryKey: keys.bse.forBseLogin(me?.userId ?? ''),
    enabled: !!me?.userId && !!fullName,
    queryFn: async ({ signal }) => {
      const raw = await searchBseRecommendations(fullName, { signal })
      const rows = unwrapList(raw)
      if (!rows.length) return null
      // Prefer email match, then mobile, then a single-name-match fallback.
      const byEmail = email
        ? rows.find((r) => String(r.emailId || '').trim().toLowerCase() === email)
        : null
      if (byEmail) return byEmail
      const byMobile = mobile
        ? rows.find((r) => String(r.mobileNumber || '').trim() === mobile)
        : null
      if (byMobile) return byMobile
      return rows.length === 1 ? rows[0] : null
    },
  })
}

export function useCreateBse() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ values, registrationId }) => createBseRecommendation(values, registrationId),
    onSuccess: (_created, { registrationId }) => {
      qc.invalidateQueries({ queryKey: keys.bse.lists() })
      if (registrationId) qc.invalidateQueries({ queryKey: keys.bse.byRegistration(registrationId) })
    },
  })
}

export function useUpdateBse() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }) => updateBseRecommendation(id, patch),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.bse.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.bse.all })
    },
  })
}

// ── Users ─────────────────────────────────────────────────────────────────
// Full user directory — fed to the admin workspace User Management page.
// `unwrapUsers` tolerates both Spring Page and plain-array response shapes.
export function useAllUsers() {
  return useQuery({
    queryKey: keys.users.all,
    queryFn: ({ signal }) => listUsers({ signal }).then((d) => unwrapUsers(d)),
  })
}

// POST /users via the admin workspace. Backend AES-encrypts `password`,
// `email`, `contactNo` on the way out through the walker in api.js
// (ENDPOINT_PII_MAP entry for `POST /users`), so this hook ships plaintext
// in and the crypto layer handles it.
export function useCreateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createUser(body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.users.all }) },
  })
}

export function useUpdateUserStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, active }) => updateUserStatus(id, active),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.users.all }) },
  })
}

export function useUsersSearch(params) {
  return useQuery({
    queryKey: keys.users.search(params),
    enabled: !!params && Object.values(params).some(Boolean),
    queryFn: ({ signal }) => searchUsers(params, { signal }).then((d) => unwrapUsers(d)),
  })
}

// All users with a given role — e.g. `MANPOWER_AGENCY` for the vendor picker
// on the BSE candidate form. Returns `[{ id, username, firstName, lastName,
// email, district, state, ... }]`.
export function useUsersByRole(role) {
  return useQuery({
    queryKey: keys.users.byRole(role),
    enabled: !!role,
    queryFn: ({ signal }) => listUsersByRole(role, { signal }).then((d) => unwrapUsers(d)),
    staleTime: 5 * 60_000,
  })
}

// ── Dropdown data (cascading in the In-Principle Approval form) ────────────
// SIDBI branch list for a given state. Returns `[{ id, branchName }]`.
export function useBranchesByState(state) {
  return useQuery({
    queryKey: keys.branches.byState(state),
    enabled: !!state,
    queryFn: ({ signal }) => listBranchesByState(state, { signal }),
  })
}

// Bulk variant — fetches branch dropdowns for every unique state in the
// input list and returns a single Map<branchId, branchName>. Useful for
// list views that render `sidbiBranch` ids from many different states.
//
// Result key is `byId` (backend switched from uuid → id Aug '26). Callers
// that previously destructured `byUuid` need to rename their reference.
export function useBranchesByStates(states = []) {
  const unique = useMemo(
    () => Array.from(new Set((states || []).filter(Boolean))),
    [states],
  )
  return useQueries({
    queries: unique.map((state) => ({
      queryKey: keys.branches.byState(state),
      queryFn: ({ signal }) => listBranchesByState(state, { signal }),
      staleTime: 5 * 60_000,
    })),
    combine: (results) => {
      const byId = new Map()
      for (const r of results) {
        if (Array.isArray(r.data)) for (const b of r.data) byId.set(b.id, b.branchName)
      }
      return { byId, isLoading: results.some((r) => r.isLoading) }
    },
  })
}

// SDEs posted at a given branch. Returns `[{ id, name }]`.
export function useSdesByBranch(branchId) {
  return useQuery({
    queryKey: keys.sdes.byBranch(branchId),
    enabled: !!branchId,
    queryFn: ({ signal }) => listSdesByBranch(branchId, { signal }),
  })
}

// Resolve the vendor record for the logged-in Manpower Agency user.
// Now backed by `GET /vendor/user/{userId}` — a direct single-record fetch,
// so we no longer download the full vendor list to filter by email.
// Pass `user.userId` from the auth session.
export function useMyVendor(userId) {
  return useQuery({
    queryKey: keys.vendors.byUser(userId),
    enabled: userId != null,
    queryFn: ({ signal }) => getVendorByUser(userId, { signal }),
  })
}

// ── Vendors (SDE-managed) ─────────────────────────────────────────────────
// Third-party vendors that dispatch the BSE offer letter. Managed by SDE via
// the Vendor Management page.

export function useVendors() {
  return useQuery({
    queryKey: keys.vendors.lists(),
    queryFn: ({ signal }) => listVendors({ signal }).then(unwrapList),
  })
}

export function useVendor(id) {
  return useQuery({
    queryKey: keys.vendors.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getVendor(id, { signal }),
  })
}

// Dropdown-only slice (`{ id, name }[]`) used by the BSE candidate form.
export function useVendorsDropdown() {
  return useQuery({
    queryKey: keys.vendors.dropdown(),
    queryFn: ({ signal }) => listVendorsDropdown({ signal }),
    staleTime: 15 * 60_000,
  })
}

export function useCreateVendor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createVendor(values),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.vendors.all }) },
  })
}

export function useUpdateVendor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateVendor(id, values),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: keys.vendors.all })
      qc.invalidateQueries({ queryKey: keys.vendors.detail(id) })
    },
  })
}

export function useDeleteVendor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id) => deleteVendor(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.vendors.all }) },
  })
}

// ── Files ─────────────────────────────────────────────────────────────────
// All files attached to an entity (IA / BSE / etc.). The backend path is
// `/files/{registrationId}/{stage}/{stageId}` — for top-level entities
// like IA and BSE, `registrationId` and `stageId` are the entity's own
// id, and `stage` is a lowercase tag ("ia", "bse"). Returns the raw
// UploadedFileResponse[]; callers decode slug-prefixed filenames via
// decodeFilename() from fileFieldLabels.js.
export function useFilesByScope(registrationId, stage, stageId) {
  return useQuery({
    queryKey: keys.files.byScope(registrationId, stage, stageId),
    enabled: !!registrationId && !!stage && !!stageId,
    queryFn: ({ signal }) => listFiles(registrationId, stage, stageId, { signal }),
  })
}

// Convenience for IA-scoped file lists — the common case. Backend renamed
// the tag `ia` → `registration` in Sep '26, so uploads and reads must both
// use FILE_STAGE.IA (= 'registration') or GETs return an empty list even
// after successful uploads.
export function useFilesByIa(iaId) {
  return useFilesByScope(iaId, FILE_STAGE.IA, iaId)
}

// ── Vendor disbursements (HO Maker review) ────────────────────────────────
// MPA raises disbursements via `createVendorDisbursement`; HO Maker reviews
// them through the list + detail + PUT hooks below.

export function useVendorDisbursements() {
  return useQuery({
    queryKey: keys.vendorDisbursements.lists(),
    // Backend 2026-12-06 moved the flat invoice columns inside an
    // `invoices[]` array. MPA + HO Maker review screens still read the flat
    // fields on list rows — mirror the first invoice back up + sum the money
    // across rows so the screens keep working untouched.
    queryFn: ({ signal }) => listVendorDisbursements({ signal })
      .then(unwrapList)
      .then((rows) => rows.map(flattenSalaryForList)),
  })
}

// Filtered view — only the disbursements raised by the currently signed-in
// user. Backend doesn't expose a "mine" endpoint yet, and `createdBy` is
// currently stamped with the auth admin (not the MPA username), so we fall
// back to the unfiltered list until backend threads the real user through.
// When backend adds `GET /bse-salary/mine` (or filters server-side by JWT),
// swap this hook's body — nothing else changes.
export function useMyVendorDisbursements(username) {
  const q = useVendorDisbursements()
  const uname = (username || '').toLowerCase()
  const all = q.data || []
  const matched = uname
    ? all.filter((d) => (d.createdBy || '').toLowerCase() === uname)
    : []
  // If nothing matches by createdBy, fall through to the full list so MPA
  // still sees their notes. Server-side scoping will replace this.
  return { ...q, data: matched.length > 0 ? matched : all }
}

export function useVendorDisbursement(id) {
  return useQuery({
    queryKey: keys.vendorDisbursements.detail(id),
    enabled: id != null,
    // Same flat-field mirror as the list hook so detail screens that still
    // read `dto.invoiceDate` / `.invoiceValue` / `.gstAmount` / `.totalAmount`
    // keep working after the backend's invoices[]-only refactor.
    queryFn: ({ signal }) => getVendorDisbursement(id, { signal })
      .then(flattenSalaryForList),
  })
}

export function useUpdateVendorDisbursement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateVendorDisbursement(id, values),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.vendorDisbursements.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.vendorDisbursements.all })
    },
  })
}

// Running "disbursed till date" figure for one vendor — backend 2026-12-06
// moved this out of the BSE salary DTO and into a dedicated endpoint.
// Response payload is a bare number (0 when nothing has been disbursed yet).
// Hook returns the number directly; the apiFetch envelope unwrap already
// strips `{ status, message, data }`. Used by the MPA raise-disbursement
// form so the agency sees their cumulative payout for this vendor.
export function useVendorDisbursedTillDate(vendorId) {
  return useQuery({
    queryKey: ['bse-salary', 'vendor-disbursed-till-date', vendorId],
    enabled: !!vendorId,
    queryFn: ({ signal }) => getVendorDisbursedTillDate(vendorId, { signal }),
    staleTime: 5 * 60_000,
  })
}

// Minimal PUT for reviewer roles (GT, HO). Sends only the reviewer's
// changed fields; assumes backend does merge-on-PUT.
export function useReviewerUpdateVendorDisbursement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }) => reviewerUpdateVendorDisbursement(id, patch),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.vendorDisbursements.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.vendorDisbursements.all })
    },
  })
}

export function useDeleteVendorDisbursement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id) => deleteVendorDisbursement(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.vendorDisbursements.all }),
  })
}

// ── CAPEX disbursements (BSE raise → GT verify → SDE recommend) ───────────

export function useDisbursementCapex() {
  return useQuery({
    queryKey: keys.capex.lists(),
    // Backend 2026-12-06 moved the flat invoice columns inside an
    // `invoices[]` array. GT / SDE / HO reviewer screens still read the flat
    // fields on list rows — mirror the first invoice back up + sum the
    // money across rows so the screens keep working untouched.
    queryFn: ({ signal }) => listDisbursementCapex({ signal })
      .then(unwrapList)
      .then((rows) => rows.map(flattenCapexForList)),
  })
}

export function useDisbursementCapexOne(id) {
  return useQuery({
    queryKey: keys.capex.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getDisbursementCapex(id, { signal })
      .then(flattenCapexForList),
  })
}

// Backend currently returns a single object (not a list) — Swagger types
// it that way and the handler uses findOne semantics. We DON'T unwrap here
// because unwrapList would turn a plain object into `[]`. The component
// coerces single-vs-list itself. Once backend fixes the endpoint to
// always return a list, restore `.then(unwrapList)`.
// `flattenCapexForList` tolerates either shape.
export function useDisbursementCapexByRegistration(registrationId) {
  return useQuery({
    queryKey: keys.capex.byRegistration(registrationId),
    enabled: !!registrationId,
    queryFn: ({ signal }) => listDisbursementCapexByRegistration(registrationId, { signal })
      .then((d) => Array.isArray(d) ? d.map(flattenCapexForList) : flattenCapexForList(d)),
  })
}

// Running "disbursed till date" figure for one IA — backend 2026-12-06 moved
// this out of the CAPEX DTO and into a dedicated endpoint. Response payload
// is a bare number (0 when nothing has been disbursed yet). Hook returns the
// number directly; the apiFetch envelope unwrap already strips `{ status,
// message, data }`.
export function useDisbursementCapexDisbursedTillDate(registrationId) {
  return useQuery({
    queryKey: ['disbursement-capex', 'disbursed-till-date', registrationId],
    enabled: !!registrationId,
    queryFn: ({ signal }) => getDisbursementCapexDisbursedTillDate(registrationId, { signal }),
    // Running total doesn't change often; cache hard between navigations.
    staleTime: 5 * 60_000,
  })
}

export function useCreateDisbursementCapex() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createDisbursementCapex(values),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.capex.all }),
  })
}

export function useUpdateDisbursementCapex() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateDisbursementCapex(id, values),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.capex.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.capex.all })
    },
  })
}

export function useDeleteDisbursementCapex() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id) => deleteDisbursementCapex(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.capex.all }),
  })
}

// Stage registry — one fetch, cached forever (stages are a slowly-changing
// dimension; the FE invalidates only on manual refetch). Returns the raw
// array of { id, stage, subStage }; `findStageId` maps a step to its id.
export function useStages() {
  return useQuery({
    queryKey: ['stages', 'all'],
    queryFn: ({ signal }) => listStages({ signal }),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
}

// ── Stage transitions (backend 2026-12-21) ────────────────────────────────
// Shared PATCH /{endpoint}/{id}/stage across five modules. Each hook below
// invalidates the right cache on success. Pattern:
//   mutate({ id, stageId, stageRemark })
// `stageId` is auto-PII-encrypted by `apiFetch` via the matching entry in
// ENDPOINT_PII_MAP (src/api.js). `stageRemark` goes plaintext (max 255).

// Moves a CAPEX note to a workflow step (a key of STEPS). The stage's numeric
// id is looked up by name, so nothing here depends on database ids.
export function useMoveCapex() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, step, remark }) => {
      const stages = await qc.fetchQuery({
        queryKey: ['stages', 'all'],
        queryFn: ({ signal }) => listStages({ signal }),
        staleTime: Infinity,
      })
      const stageId = findStageId(stages, CAPEX_STAGE, step)
      if (stageId == null) throw new Error(`Stage ${CAPEX_STAGE}_${step} is not set up on the server.`)
      return patchCapexStage(id, { stageId, stageRemark: remark?.trim() || null })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.capex.all }),
  })
}

export function usePatchCapacityBuildingIaStage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, stageId, stageRemark }) =>
      patchCapacityBuildingIaStage(id, { stageId, stageRemark }),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.capacityBuilding.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.capacityBuilding.all })
    },
  })
}

export function usePatchBseSalaryStage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, stageId, stageRemark }) =>
      patchBseSalaryStage(id, { stageId, stageRemark }),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.vendorDisbursements.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.vendorDisbursements.all })
    },
  })
}

// ── Capacity building disbursements (BSE raise → GT comment → SDE recommend) ──

export function useDisbursementCapacityBuilding() {
  return useQuery({
    queryKey: keys.capacityBuilding.lists(),
    // Backend swap 2026-12-01 collapsed flat invoice fields into an
    // `invoices[]` array. Legacy GT / SDE / HO reviewer screens still
    // read the flat fields on list rows — flatten the first invoice
    // back up so they keep working untouched.
    queryFn: ({ signal }) => listDisbursementCapacityBuilding({ signal })
      .then(unwrapList)
      .then((rows) => rows.map(flattenInvoiceForList)),
  })
}

export function useDisbursementCapacityBuildingOne(id) {
  return useQuery({
    queryKey: keys.capacityBuilding.detail(id),
    enabled: !!id,
    // Run the same registrationName → industryAssociationName mirror the
    // list hook does, so detail screens that still read the legacy key
    // keep showing the IA name after the 2026-12-06 field rename.
    queryFn: ({ signal }) => getDisbursementCapacityBuilding(id, { signal })
      .then(flattenInvoiceForList),
  })
}

// Same single-object-vs-list caveat as the CAPEX equivalent above — no
// `unwrapList` here; the component coerces whichever shape comes back.
// `flattenInvoiceForList` tolerates either a single DTO or an array, so
// the BSE form's "prior notes for this IA" summariser still reads flat
// invoice fields without a parallel refactor.
export function useDisbursementCapacityBuildingByRegistration(registrationId) {
  return useQuery({
    queryKey: keys.capacityBuilding.byRegistration(registrationId),
    enabled: !!registrationId,
    queryFn: ({ signal }) => listDisbursementCapacityBuildingByRegistration(registrationId, { signal })
      .then((d) => Array.isArray(d) ? d.map(flattenInvoiceForList) : flattenInvoiceForList(d)),
  })
}

// Running "disbursed till date" figure for one IA — backend 2026-12-06 moved
// this out of the CB IA DTO and into a dedicated endpoint. Response payload
// is a bare number (0 when nothing has been disbursed yet). Hook returns the
// number directly; the apiFetch envelope unwrap already strips `{ status,
// message, data }`.
export function useDisbursementCapacityBuildingDisbursedTillDate(registrationId) {
  return useQuery({
    queryKey: ['disbursement-capacity-building', 'disbursed-till-date', registrationId],
    enabled: !!registrationId,
    queryFn: ({ signal }) => getDisbursementCapacityBuildingDisbursedTillDate(registrationId, { signal }),
    staleTime: 5 * 60_000,
  })
}

export function useCreateDisbursementCapacityBuilding() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createDisbursementCapacityBuilding(values),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.capacityBuilding.all }),
  })
}

export function useUpdateDisbursementCapacityBuilding() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateDisbursementCapacityBuilding(id, values),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.capacityBuilding.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.capacityBuilding.all })
    },
  })
}

// PATCH /disbursement-note-capacity-building-ia/{id}/status — the new
// maker-checker style status transition (APPROVED / REJECT / REVERT).
// SDE screen calls this after a decision; PUT is still used for the
// field-level amendments (invoice trio, nature, compliance).
export function useUpdateDisbursementCapacityBuildingStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status, remarks }) =>
      // Uses the LEGACY single-`status` shape — the CB endpoints were
      // NOT migrated to the maker/checker split (per backend team
      // 2026-09-25 handoff doc + verified live 2026-09-26).
      updateLegacyContentStatus('disbursement-note-capacity-building-ia', id, { status, remarks }),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: keys.capacityBuilding.all })
      if (id) qc.invalidateQueries({ queryKey: keys.capacityBuilding.detail(id) })
    },
  })
}

export function useDeleteDisbursementCapacityBuilding() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id) => deleteDisbursementCapacityBuilding(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.capacityBuilding.all }),
  })
}

// ── Capacity building, IA officials (Agency raise → PMU comment → HO recommend) ──

export function useCapacityBuildingOfficials() {
  return useQuery({
    queryKey: keys.capacityBuildingOfficials.lists(),
    queryFn: ({ signal }) => listCapacityBuildingOfficials({ signal }).then(unwrapList),
  })
}

export function useCapacityBuildingOfficialsOne(id) {
  return useQuery({
    queryKey: keys.capacityBuildingOfficials.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getCapacityBuildingOfficials(id, { signal }),
  })
}

// Same single-object-vs-list caveat as the other disbursement endpoints — no
// `unwrapList` here; the component coerces whichever shape comes back.
export function useCapacityBuildingOfficialsByRegistration(registrationId) {
  return useQuery({
    queryKey: keys.capacityBuildingOfficials.byRegistration(registrationId),
    enabled: !!registrationId,
    queryFn: ({ signal }) => listCapacityBuildingOfficialsByRegistration(registrationId, { signal }),
  })
}

export function useCreateCapacityBuildingOfficials() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createCapacityBuildingOfficials(values),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.capacityBuildingOfficials.all }),
  })
}

export function useUpdateCapacityBuildingOfficials() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateCapacityBuildingOfficials(id, values),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.capacityBuildingOfficials.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.capacityBuildingOfficials.all })
    },
  })
}

// PATCH /disbursement-note-capacity-building-ia-officials/{id}/status —
// sibling of the members-side status hook, wired for the HO Maker's
// Approve / Reject / Revert flow. PUT still handles amendments.
export function useUpdateCapacityBuildingOfficialsStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status, remarks }) =>
      // Same legacy shape as the members endpoint — see notes on
      // useUpdateDisbursementCapacityBuildingStatus above.
      updateLegacyContentStatus('disbursement-note-capacity-building-ia-officials', id, { status, remarks }),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: keys.capacityBuildingOfficials.all })
      if (id) qc.invalidateQueries({ queryKey: keys.capacityBuildingOfficials.detail(id) })
    },
  })
}

export function useDeleteCapacityBuildingOfficials() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id) => deleteCapacityBuildingOfficials(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.capacityBuildingOfficials.all }),
  })
}

// ── Action Plan (Year-1 activities per IA) ────────────────────────────────

export function useActionPlans({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.actionPlans.lists(),
    enabled,
    queryFn: ({ signal }) => listActionPlans({ signal }).then(unwrapList),
  })
}

export function useActionPlan(id) {
  return useQuery({
    queryKey: keys.actionPlans.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getActionPlan(id, { signal }),
  })
}

export function useCreateActionPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createActionPlan(values),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.actionPlans.all }),
  })
}

export function useUpdateActionPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateActionPlan(id, values),
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(keys.actionPlans.detail(id), updated)
      qc.invalidateQueries({ queryKey: keys.actionPlans.all })
    },
  })
}

export function useDeleteActionPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id) => deleteActionPlan(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.actionPlans.all }),
  })
}

// ── Eligibility Matrix (GT Field Team assessment) ─────────────────────────

export function useEligibilityMatrix() {
  return useQuery({
    queryKey: keys.eligibility.lists(),
    queryFn: ({ signal }) => listEligibilityMatrix({ signal }).then(unwrapList),
  })
}

// IAs with an eligibility matrix on record — populates the "pick an IA"
// dropdown that gates the In-Principle form. Cached generously since the
// list only changes when a new matrix is submitted (which invalidates
// keys.eligibility.all anyway).
export function useEligibilityRegistrationsDropdown({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.eligibility.registrationsDropdown(),
    enabled,
    staleTime: 60 * 1000,
    queryFn: ({ signal }) => listEligibilityMatrixRegistrationsDropdown({ signal }).then(unwrapList),
  })
}

// GT PMU's Action Plan and other pages that need "which IAs can I pick?"
// filtered by the caller's state. Hits the lightweight
// `/industry-association-registrations/dropdown` endpoint with query
// filters — server-side filter beats client-side because we don't need
// the full IA DTOs and it dodges the 403 GT_PMU gets on the raw list.
export function useIndustryAssociationsDropdown({ state, district, createdBy, stageId, enabled = true } = {}) {
  return useQuery({
    queryKey: ['ias', 'dropdown', { state: state || null, district: district || null, createdBy: createdBy || null, stageId: stageId || null }],
    enabled,
    staleTime: 60 * 1000,
    queryFn: ({ signal }) => listIndustryAssociationsDropdown({ state, district, createdBy, stageId, signal }).then(unwrapList),
  })
}

export function useEligibilityMatrixOne(id) {
  return useQuery({
    queryKey: keys.eligibility.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getEligibilityMatrix(id, { signal }),
  })
}

// Backend may return single object or list — caller coerces defensively.
export function useEligibilityMatrixByRegistration(registrationId) {
  return useQuery({
    queryKey: keys.eligibility.byRegistration(registrationId),
    enabled: !!registrationId,
    queryFn: ({ signal }) => getEligibilityMatrixByRegistration(registrationId, { signal }),
  })
}

export function useCreateEligibilityMatrix() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createEligibilityMatrix(values),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.eligibility.all }),
  })
}

export function useUpdateEligibilityMatrix() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateEligibilityMatrix(id, values),
    onSuccess: (_updated, { id }) => {
      // Backend write responses are stale — invalidate and refetch.
      qc.invalidateQueries({ queryKey: keys.eligibility.detail(id), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.eligibility.all, refetchType: 'all' })
    },
  })
}

export function useDeleteEligibilityMatrix() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id) => deleteEligibilityMatrix(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.eligibility.all }),
  })
}


// ── Sustainability Matrix (post In-Principle, pre Detailed Appraisal) ────

export function useSustainabilityMatrixOne(id) {
  return useQuery({
    queryKey: keys.sustainability.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getSustainabilityMatrix(id, { signal }),
  })
}

// Used to check whether the matrix has already been submitted for this
// IA's appraisal — gates the flow into Detailed Appraisal.
// Backend returns a *list* wrapper (`{data: [ … ]}`) even for the
// per-appraisal lookup, but the FK is one-to-one — an appraisal has at
// most one matrix. Collapse to the first row (or null) so callers can
// destructure `data.id`, `data.totalScore`, `data.actionPlans` without
// tripping on an array. Silences an "undefined" URL bug the Action Plan
// submit hit when `data.id` was read straight off the array.
export function useSustainabilityMatrixByAppraisal(appraisalId) {
  return useQuery({
    queryKey: keys.sustainability.byAppraisal(appraisalId),
    enabled: !!appraisalId,
    queryFn: ({ signal }) =>
      getSustainabilityMatrixByAppraisal(appraisalId, { signal })
        .then((res) => (Array.isArray(res) ? (res[0] ?? null) : (res ?? null)))
        .catch(() => null),
  })
}

export function useCreateSustainabilityMatrix() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createSustainabilityMatrix(values),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.sustainability.all })
      // Row action on the IAs list changes once sustainability is done
      // (Sustainability → Continue Appraisal). Force refetch even when
      // the list is currently inactive so the user sees the updated CTA
      // when they navigate back.
      qc.invalidateQueries({ queryKey: keys.ias.lists(), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.appraisals.lists(), refetchType: 'all' })
    },
  })
}

export function useUpdateSustainabilityMatrix() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateSustainabilityMatrix(id, values),
    onSuccess: (_updated, { id }) => {
      // Backend write responses are stale — invalidate and refetch.
      qc.invalidateQueries({ queryKey: keys.sustainability.detail(id), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.sustainability.all, refetchType: 'all' })
    },
  })
}

export function useDeleteSustainabilityMatrix() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id) => deleteSustainabilityMatrix(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.sustainability.all }),
  })
}

// ── Action Plan (Annexure IV) ─────────────────────────────────────────
// GT ticks the 8 checkboxes below the sustainability matrix; Cluster
// Expert then reviews and either approves the plan or reverts it with a
// comment. Both writes reuse the sustainability-matrix row via
// `updateSustainabilityActionPlan` (slim PUT body — see the API helper).
// Callers pass the parent registrationId in `variables` so we can
// invalidate the workflow / stage-history views that the workspace
// listens on. Without that, the stage cards would keep showing the old
// "action plan submission pending" state until a manual refresh.
export function useSubmitActionPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ matrixId, dto, actionPlans, stageId, stageComments }) =>
      updateSustainabilityActionPlan(matrixId, { dto, actionPlans, stageId, stageComments }),
    onSuccess: (_updated, { matrixId, registrationId }) => {
      qc.invalidateQueries({ queryKey: keys.sustainability.detail(matrixId), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.sustainability.all, refetchType: 'all' })
      if (registrationId) {
        qc.invalidateQueries({ queryKey: keys.ias.detail(registrationId), refetchType: 'all' })
        qc.invalidateQueries({ queryKey: keys.ias.stageHistory(registrationId) })
      }
      qc.invalidateQueries({ queryKey: keys.ias.lists(), refetchType: 'all' })
    },
  })
}

export function useDecideActionPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ matrixId, dto, actionPlanClusterExpertComment, stageId, stageComments }) =>
      updateSustainabilityActionPlan(matrixId, {
        dto,
        actionPlanClusterExpertComment,
        stageId,
        stageComments,
      }),
    onSuccess: (_updated, { matrixId, registrationId }) => {
      qc.invalidateQueries({ queryKey: keys.sustainability.detail(matrixId), refetchType: 'all' })
      qc.invalidateQueries({ queryKey: keys.sustainability.all, refetchType: 'all' })
      if (registrationId) {
        qc.invalidateQueries({ queryKey: keys.ias.detail(registrationId), refetchType: 'all' })
        qc.invalidateQueries({ queryKey: keys.ias.stageHistory(registrationId) })
      }
      qc.invalidateQueries({ queryKey: keys.ias.lists(), refetchType: 'all' })
    },
  })
}


// ── BSE attendance ────────────────────────────────────────────────────────
// One record = one day of presence for one BSE. Vendor-filled from the MPA
// "View Attendance of My Resources" page.

export function useBseAttendanceByRecommendation(recommendationId) {
  return useQuery({
    queryKey: keys.bseAttendance.byRecommendation(recommendationId),
    enabled: !!recommendationId,
    queryFn: ({ signal }) => listBseAttendanceByRecommendation(recommendationId, { signal }).then(unwrapList),
  })
}

// Parallel per-BSE attendance fetch. Used by MpaRaiseDisbursement's
// Annexure I so each selected BSE gets its own attendance count for the
// working-days column. Returns an object of results keyed by BSE id,
// plus an aggregate `isLoading` flag.
export function useBseAttendanceForRecommendations(recommendationIds = []) {
  const ids = recommendationIds.filter(Boolean)
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: keys.bseAttendance.byRecommendation(id),
      queryFn: ({ signal }) => listBseAttendanceByRecommendation(id, { signal }).then(unwrapList),
    })),
  })
  const byId = {}
  ids.forEach((id, i) => { byId[id] = results[i]?.data || [] })
  const isLoading = results.some((r) => r.isLoading)
  return { byId, isLoading }
}

export function useBseAttendanceList() {
  return useQuery({
    queryKey: keys.bseAttendance.lists(),
    queryFn: ({ signal }) => listBseAttendance({ signal }).then(unwrapList),
  })
}

export function useBseAttendance(id) {
  return useQuery({
    queryKey: keys.bseAttendance.detail(id),
    enabled: id != null,
    queryFn: ({ signal }) => getBseAttendance(id, { signal }),
  })
}

export function useCreateBseAttendance() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createBseAttendance(values),
    onSuccess: (_data, values) => {
      qc.invalidateQueries({ queryKey: keys.bseAttendance.all })
      if (values?.bseRecommendationId) {
        qc.invalidateQueries({
          queryKey: keys.bseAttendance.byRecommendation(values.bseRecommendationId),
        })
      }
    },
  })
}

export function useUpdateBseAttendance() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateBseAttendance(id, values),
    onSuccess: (_data, { values }) => {
      qc.invalidateQueries({ queryKey: keys.bseAttendance.all })
      if (values?.bseRecommendationId) {
        qc.invalidateQueries({
          queryKey: keys.bseAttendance.byRecommendation(values.bseRecommendationId),
        })
      }
    },
  })
}

export function useDeleteBseAttendance() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id }) => deleteBseAttendance(id),
    onSuccess: (_data, { recommendationId }) => {
      qc.invalidateQueries({ queryKey: keys.bseAttendance.all })
      if (recommendationId) {
        qc.invalidateQueries({
          queryKey: keys.bseAttendance.byRecommendation(recommendationId),
        })
      }
    },
  })
}

// ── BSE attendance — manual requests ──────────────────────────────────────
// Backdated / missed-day attendance the BSE files themselves, subject to
// approval. Same shape as bse-attendance + `reason` + approval fields.

export function useBseAttendanceManualRequestsByRecommendation(recommendationId) {
  return useQuery({
    queryKey: keys.bseAttendanceManualRequest.byRecommendation(recommendationId),
    enabled: !!recommendationId,
    queryFn: ({ signal }) =>
      listBseAttendanceManualRequestsByRecommendation(recommendationId, { signal }).then(unwrapList),
  })
}

export function useBseAttendanceManualRequestsByStatus(status) {
  return useQuery({
    queryKey: keys.bseAttendanceManualRequest.byStatus(status),
    enabled: !!status,
    queryFn: ({ signal }) =>
      listBseAttendanceManualRequestsByStatus(status, { signal }).then(unwrapList),
  })
}

export function useBseAttendanceManualRequestList({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.bseAttendanceManualRequest.lists(),
    enabled,
    queryFn: ({ signal }) => listBseAttendanceManualRequests({ signal }).then(unwrapList),
  })
}

export function useBseAttendanceManualRequest(id) {
  return useQuery({
    queryKey: keys.bseAttendanceManualRequest.detail(id),
    enabled: !!id,
    queryFn: ({ signal }) => getBseAttendanceManualRequest(id, { signal }),
  })
}

// Small helper to invalidate every read of this entity at once — the four
// mutations below all need it, so keeping it in one place avoids drift.
function invalidateManualRequests(qc, recommendationId) {
  qc.invalidateQueries({ queryKey: keys.bseAttendanceManualRequest.all })
  if (recommendationId) {
    qc.invalidateQueries({
      queryKey: keys.bseAttendanceManualRequest.byRecommendation(recommendationId),
    })
  }
}

export function useCreateBseAttendanceManualRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (values) => createBseAttendanceManualRequest(values),
    onSuccess: (_data, values) => invalidateManualRequests(qc, values?.bseRecommendationId),
  })
}

export function useUpdateBseAttendanceManualRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }) => updateBseAttendanceManualRequest(id, values),
    onSuccess: (_data, { values }) => invalidateManualRequests(qc, values?.bseRecommendationId),
  })
}

export function useDeleteBseAttendanceManualRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id }) => deleteBseAttendanceManualRequest(id),
    onSuccess: (_data, { recommendationId }) => invalidateManualRequests(qc, recommendationId),
  })
}

export function useApproveBseAttendanceManualRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, approvedBy }) => approveBseAttendanceManualRequest(id, { approvedBy }),
    onSuccess: (_data, { recommendationId }) => {
      invalidateManualRequests(qc, recommendationId)
      // Approving a request effectively becomes attendance — invalidate
      // the primary attendance cache so calendars/counts refresh too.
      qc.invalidateQueries({ queryKey: keys.bseAttendance.all })
    },
  })
}

export function useRejectBseAttendanceManualRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, approvedBy }) => rejectBseAttendanceManualRequest(id, { approvedBy }),
    onSuccess: (_data, { recommendationId }) => invalidateManualRequests(qc, recommendationId),
  })
}

// ── DIA content approvals (SIDBI HO Checker) ──────────────────────────────
// Twelve endpoints, uniform shape. The `path` is the endpoint slug
// (e.g. `dia-3c-info-series`); see apis/contentStatus.js CONTENT_TYPES.
//
// `list` and `detail` share a cache namespace per path so the review
// mutation can invalidate the exact tab that changed.
const contentKey = {
  list:   (path) => ['content', path, 'list'],
  detail: (path, id) => ['content', path, 'detail', String(id)],
}

export function useContentList(path, { enabled = true } = {}) {
  return useQuery({
    queryKey: contentKey.list(path),
    enabled: !!path && enabled,
    queryFn: ({ signal }) => listContent(path, { signal }).then(unwrapList),
    // No stale window: the checker's queue and the GT-PMU's list must
    // reflect status transitions and resubmits immediately. A 60s TTL
    // hid GT-PMU resubmits from the checker until they hit Refresh.
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  })
}

export function useContentRecord(path, id) {
  return useQuery({
    queryKey: contentKey.detail(path, id),
    enabled: !!path && !!id,
    queryFn: ({ signal }) => getContent(path, id, { signal }),
  })
}

// PUT /<path>/{id} — used by the GT-PMU resubmit flow to update a
// REVERT'd record. Invalidates both the list and detail cache so the
// checker's queue reflects the resubmit immediately (paired with the
// zero-stale useContentList above).
export function useUpdateContent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ path, id, body }) => updateContent(path, id, body),
    onSuccess: (_data, { path, id }) => {
      qc.invalidateQueries({ queryKey: contentKey.list(path), refetchType: 'all' })
      if (id) qc.invalidateQueries({ queryKey: contentKey.detail(path, id) })
    },
  })
}

// Same as `useUpdateContent`, but goes through `resubmitContent` — which
// also nulls out `makerStatus` / `checkerStatus` / `remark` on the PUT
// body so a REVERT'd row goes back to PENDING and the HO Maker sees a
// fresh queue entry. Call this from the DIA form edit flows instead of
// updateContent when the form is in "edit-after-revert" mode.
export function useResubmitContent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ path, id, body }) => resubmitContent(path, id, body),
    onSuccess: (_data, { path, id }) => {
      qc.invalidateQueries({ queryKey: contentKey.list(path), refetchType: 'all' })
      if (id) qc.invalidateQueries({ queryKey: contentKey.detail(path, id) })
    },
  })
}

// PATCH /<path>/{id}/status. Backend split the single `status` into
// `makerStatus` + `checkerStatus` on 2026-09-25 — callers must supply
// both. The helper stays thin; deriving/defaulting values based on
// current role belongs at the call site, not here, so the same helper
// serves both HO Maker and HO Checker workspaces.
export function useUpdateContentStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ path, id, makerStatus, checkerStatus, remarks }) =>
      updateContentStatus(path, id, { makerStatus, checkerStatus, remarks }),
    onSuccess: (_data, { path, id }) => {
      qc.invalidateQueries({ queryKey: contentKey.list(path), refetchType: 'all' })
      if (id) qc.invalidateQueries({ queryKey: contentKey.detail(path, id) })
    },
  })
}

// ── DIA Monitoring (Annexure XVI) ───────────────────────────────────────────
// One shared factory for all six monitoring forms — the form slug maps to
// an API module in `DIA_BY_SLUG`, so the hub + form pages can stay
// slug-driven without a special hook per endpoint.
export function useDiaMonitoringList(slug) {
  const mod = DIA_BY_SLUG[slug]
  return useQuery({
    queryKey: keys.dia.monitoring(slug),
    enabled: !!mod,
    // `throwOnError: false` so an in-flight backend migration doesn't break
    // the hub — list endpoints return 404 "table does not exist" until the
    // DB catches up, and we want the hub cards to still render with a 0.
    queryFn: ({ signal }) => mod.list({ signal }).then((d) => unwrapDiaList(d).map(mod.fromResponse ? (r) => ({ ...r, _raw: r }) : (r) => r)),
    retry: false,
    refetchOnWindowFocus: false,
  })
}

// IA-scoped exposure visits — feeds the BSE Capacity Building form's
// exposure-visit picker. Backend path:
//   GET /dia-exposure-visit/registration/{registrationId}
// Returns `[{ id, name }]` where `name` is composed server-side (theme / IA
// / date) — simpler than the client-side composition the full list hook
// used, and scoped to the BSE's own IA.
export function useDiaExposureVisitsByRegistration(registrationId) {
  return useQuery({
    queryKey: ['dia-exposure-visit', 'by-registration', registrationId],
    enabled: !!registrationId,
    queryFn: ({ signal }) =>
      diaExposureVisit.listByRegistration(registrationId, { signal })
        .then((d) => unwrapDiaList(d)),
    retry: false,
    refetchOnWindowFocus: false,
  })
}

export function useDiaMonitoringCreate(slug) {
  const qc = useQueryClient()
  const mod = DIA_BY_SLUG[slug]
  return useMutation({
    mutationFn: (formValues) => {
      if (!mod) throw new Error(`Unknown DIA monitoring form: ${slug}`)
      return mod.create(mod.toRequest(formValues))
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.dia.monitoring(slug) }) },
  })
}

export function useDiaMonitoringDelete(slug) {
  const qc = useQueryClient()
  const mod = DIA_BY_SLUG[slug]
  return useMutation({
    mutationFn: (id) => {
      if (!mod) throw new Error(`Unknown DIA monitoring form: ${slug}`)
      return mod.remove(id)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.dia.monitoring(slug) }) },
  })
}

// Full-record update (PUT /dia-*/{id}). Same `toRequest` mapper as the
// create mutation so edits ship the same shape as inserts.
export function useDiaMonitoringUpdate(slug) {
  const qc = useQueryClient()
  const mod = DIA_BY_SLUG[slug]
  return useMutation({
    mutationFn: ({ id, values }) => {
      if (!mod) throw new Error(`Unknown DIA monitoring form: ${slug}`)
      return mod.update(id, mod.toRequest(values))
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.dia.monitoring(slug) }) },
  })
}

// ── Capacity Building consolidated report ──────────────────────────────────
// Backend `/capacity-building` (2026-11-28) — richer aggregate view than
// the single-controller `/dia-capacity-building-program` list. Displayed
// under the CB Program form as the "Recently saved" table. Date / source
// filters are passed straight through to the backend.
export function useCapacityBuildingReport(filters = {}) {
  return useQuery({
    queryKey: keys.capacityBuildingReport.all(filters),
    queryFn: ({ signal }) => getCapacityBuildingReport({ ...filters, signal }).then(unwrapCbReport),
    retry: false,
    staleTime: 60 * 1000,
  })
}

// Deduped event-name list used by the CB Participant dropdown. Backend
// returns `data: [string, ...]`; collapse to a flat array here. Cached
// for a minute — these change rarely and the picker opens often.
export function useCapacityBuildingEventNames() {
  return useQuery({
    queryKey: ['capacity-building', 'event-names'],
    queryFn: ({ signal }) => getCapacityBuildingEventNames({ signal })
      .then((d) => Array.isArray(d) ? d : (d?.items || [])),
    retry: false,
    staleTime: 60 * 1000,
  })
}

// ── Regional Offices ────────────────────────────────────────────────────────
// Lightweight list used as a searchable-dropdown source on the DIA monitoring
// forms. `retry: false` so an endpoint 403 (policy still being added for
// GT_FIELD_TEAM) doesn't thrash — the autocomplete gracefully falls back to
// free-text input via `freeSolo`.
export function useRegionalOfficeOptions() {
  return useQuery({
    queryKey: keys.regionalOffices.all,
    queryFn: ({ signal }) => listRegionalOffices({ signal })
      .then((d) => unwrapROs(d).map(toRoOption)),
    retry: false,
    staleTime: 5 * 60_000,
  })
}
