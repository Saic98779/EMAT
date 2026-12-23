import { useCallback, useEffect, useMemo, useState } from 'react'
import { Box, Button, CircularProgress, Alert, Paper, Stack, Typography } from '@mui/material'
import SaveIcon from '@mui/icons-material/Save'
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined'
import { alpha, useTheme } from '@mui/material/styles'
import FormRenderer, { fieldError } from './FormRenderer'
import SustainabilityMatrixModal from './SustainabilityMatrixModal'
import SectionStepper from '../pages/gt/workspace/registration/SectionStepper'
import RegistrationFooter from '../pages/gt/workspace/registration/RegistrationFooter'
import { stackedLabelSx } from './workspace/formStyles'
import { appraisalSchema } from '../formSchemas'
import {
  useIA,
  useAllStages,
  useAppraisalByRegistration,
  useBranchesByState,
  useCreateAppraisal,
  useUpdateAppraisal,
  useFilesByIa,
} from '../queries'
import {
  buildIaSeed,
  toCreatePayload,
  toUpdatePayload,
  toFormValues,
} from '../apis/industryAssociationAppraisals'
import { STAGE } from '../apis/registrationStages'
import { stageIdForStage } from '../apis/stageActions'
import { uploadFilesBatch } from '../apis/files'
import { encodeFilename, FILE_FIELD_LABELS, FILE_FIELD_SEP } from '../fileFieldLabels'
import { useAuth } from '../auth'

// Same validation walk used across all form pages — returns the first
// True if at least one of the "autofetched from parent IA" fields carries
// a real value. Used as a safety net before POSTing a NEW appraisal — if
// none of these are filled, either the seed never ran or the parent IA
// is a matrix-only stub with no In-Principle profile. Either way, POSTing
// would create a garbage row of all-nulls on the backend.
function valuesLookHydrated(values) {
  const anchors = [
    'apex_name', 'apex_designation', 'apex_email', 'nodal_name',
    'nodal_email', 'sidbi_branch', 'district', 'pincode', 'ia_name',
  ]
  return anchors.some((k) => {
    const v = values?.[k]
    return typeof v === 'string' ? v.trim() !== '' : v != null && v !== ''
  })
}

// missing-required / bad-pattern field, or null if the form is submittable.
// Skips the same non-input pseudo-types the renderer already skips
// (subheading / computed / coordinates capture / disclaimer) — those
// carry no user value and must never surface as "required".
const NON_INPUT_TYPES = new Set(['subheading', 'computed', 'coordinates_capture', 'disclaimer'])
function firstProblem(schema, values) {
  for (const sec of schema.sections) {
    for (const f of sec.fields) {
      if (NON_INPUT_TYPES.has(f.type)) continue
      if (f.showIf && !f.showIf(values)) continue
      const v = values[f.name]
      const filled = Array.isArray(v)
        ? v.length > 0
        : (typeof v === 'string' ? v.trim() !== '' : v != null && v !== '')
      if (f.required && !filled) return `${sec.title}: “${f.label}” is required`
      const err = fieldError(f, v, values)
      if (err) return `${sec.title}: ${f.label} — ${err}`
    }
  }
  return null
}

// The only fields a Cluster Expert may edit — everything else on the appraisal
// is other roles' work and is shown to them strictly for review.
const CE_EDITABLE = new Set(['cluster_expert_comments', 'cluster_expert_terms_comments'])

// Role-shaped schema:
//   CLUSTER_EXPERT → whole application visible, read-only, except its two
//                    comment fields. `required` is dropped from the locked
//                    fields: the CE cannot fix someone else's blank, so
//                    leaving it on would make their own save unreachable.
//   SIDBI_SDE      → base schema, minus Cluster Expert Comments section.
//   GT / default   → base minus Cluster Expert Comments AND Comments on
//                    Due Diligence (SDE-owned).
function schemaFor(role) {
  const src = appraisalSchema
  if (role === 'CLUSTER_EXPERT') {
    return {
      ...src,
      sections: src.sections.map((sec) => ({
        ...sec,
        fields: sec.fields.map((f) => (
          CE_EDITABLE.has(f.name)
            ? f
            : { ...f, readOnly: true, required: false, otp: false }
        )),
      })),
    }
  }
  if (role === 'SIDBI_SDE' || role === 'SIDBI_HO_MAKER' || role === 'SIDBI_HO_CHECKER') {
    // SDE, HO Maker, and HO Checker share the editable review surface.
    // None of them own CE-only fields (that content stays with the
    // Cluster Expert). Drop the CE-authored section and any `ceOnly`
    // inputs entirely, matching the GT flow. Panel-letter upload for
    // HO Checker happens on a dedicated post-approval screen — not
    // on the appraisal form itself.
    return {
      ...src,
      sections: src.sections
        .filter((sec) => sec.title !== 'Cluster Expert Comments')
        .map((sec) => ({
          ...sec,
          fields: sec.fields.filter((f) => !f.ceOnly),
        })),
    }
  }
  // GT flow — collapse the many tiny autofilled sections (1–6, 8–10) into
  // two consolidated sections so the stepper isn't a wall of green dots
  // each hiding a couple of read-only fields. Also drop any Cluster
  // Expert fields entirely (not just lock them) — GT shouldn't even see
  // an empty CE remarks box tucked into their Terms section. Client
  // UAT 2026-09-28 §5.v — Sanction & Recommendation (Budget,
  // Delegation of Power, Recommendation) are SDE-owned; hide from GT
  // entirely.
  const GT_HIDDEN_TITLES = new Set([
    'Cluster Expert Comments',
    'Comments on Due Diligence',
    'Budget',
    'Delegation of Power',
    'Recommendation',
  ])
  return {
    ...src,
    sections: consolidateForGt(
      src.sections
        .filter((sec) => !GT_HIDDEN_TITLES.has(sec.title))
        .map((sec) => ({
          ...sec,
          fields: sec.fields
            .filter((f) => !f.ceOnly)
            .map(compactDiaTextareas),
        })),
    ),
  }
}

// The DIA Specific Details section pairs a yes/no toggle with a big
// "remarks" textarea in the same row. The textarea defaults to `rows: 2`
// (~90px tall), while the toggle sits ~55px tall — the mismatch leaves a
// dead gap under every toggle. Shrink the paired textareas to `rows: 1`
// so they start at toggle-height and auto-grow on typing. Same treatment
// for the sector-name / sector-problems pairs.
const GT_DIA_COMPACT_TEXTAREAS = new Set([
  'ready_referral', 'ready_bse',
  'sector_1_problems', 'sector_2_problems', 'sector_3_problems',
])
function compactDiaTextareas(f) {
  if (!GT_DIA_COMPACT_TEXTAREAS.has(f?.name) || f.type !== 'textarea') return f
  return { ...f, rows: 1 }
}

// The identity sections (State, IA, Constitution, Address, Apex, Nodal)
// and the location-block sections (SIDBI Branch, Cluster / District,
// Existing Infra) are all auto-fetched from the parent In-Principle
// registration. Splitting each into its own stepper row makes GT click
// through a dozen 1-field pages of green ticks. Fuse them into two
// well-sized sections instead. Order is preserved; every other section
// (DIA Specific, Terms, Budget, DoP, Recommendation) is untouched.
const IA_SNAPSHOT_TITLES = new Set([
  'State', 'Industry Association (IA)', 'Constitution of IA', 'Address of IA',
  'Apex Office Holder Details of IA', 'Nodal Person Details of IA',
])
const LOCATION_INFRA_TITLES = new Set([
  'Nearest SIDBI Branch Office', 'Cluster / District Details', 'Existing Infra Details',
])
// The tail sections each carry only 1–2 GT-visible fields after CE
// filtering, so each getting its own stepper row wastes clicks. Merge
// them into a single "Sanction & Recommendation" section. Terms of
// Assistance stays its own section (below Annexure VI) — it's a list.
const SANCTION_TAIL_TITLES = new Set([
  'Budget', 'Delegation of Power', 'Recommendation',
])

function consolidateForGt(sections) {
  const snapshotFields = []
  const locationFields = []
  const sanctionFields = []
  const passthrough = []
  for (const sec of sections) {
    if (IA_SNAPSHOT_TITLES.has(sec.title)) {
      // Sub-heading per source-section keeps the fields visually grouped
      // inside the consolidated section without losing context.
      snapshotFields.push({
        name: `_snap_${sec.n}`, label: sec.title, type: 'subheading', span: 12,
      })
      snapshotFields.push(...sec.fields)
      continue
    }
    if (LOCATION_INFRA_TITLES.has(sec.title)) {
      locationFields.push({
        name: `_loc_${sec.n}`, label: sec.title, type: 'subheading', span: 12,
      })
      locationFields.push(...sec.fields)
      continue
    }
    if (SANCTION_TAIL_TITLES.has(sec.title) && sec.fields.length > 0) {
      sanctionFields.push({
        name: `_tail_${sec.n}`, label: sec.title, type: 'subheading', span: 12,
      })
      sanctionFields.push(...sec.fields)
      continue
    }
    passthrough.push(sec)
  }
  const merged = []
  let nextN = 1
  if (snapshotFields.length) {
    merged.push({
      n: nextN++,
      title: 'IA snapshot',
      desc: 'Auto-fetched from the In-Principle registration. Modifiable where the source section allowed it.',
      fields: snapshotFields,
    })
  }
  if (locationFields.length) {
    merged.push({
      n: nextN++,
      title: 'Location, cluster & infrastructure',
      desc: 'Auto-fetched from the In-Principle registration — modifiable.',
      fields: locationFields,
    })
  }
  for (const sec of passthrough) merged.push({ ...sec, n: nextN++ })
  if (sanctionFields.length) {
    merged.push({
      n: nextN++,
      title: 'Sanction & recommendation',
      desc: 'Budget, delegation of power, and final recommendation.',
      fields: sanctionFields,
    })
  }
  return merged
}

// Standalone appraisal form. Handles schema selection, seed from parent IA,
// value editing, file uploads, and PUT/POST.
//
// Props:
//   registrationId : the parent IA id — required.
//   onSaved(msg, severity) : optional callback after save/upload finish.
//   stickyFooter (default false) : renders the save button in a sticky Paper
//                                  bar (page-mode); when embedded, pass
//                                  false and the button sits inline below.
//   stepper (default false) : opts into the workspace L1-style layout —
//                             SectionStepper on the left, one section at a
//                             time on the right, Prev / Continue / Submit
//                             footer at the bottom. Ignored when the
//                             viewer's schema only exposes 1–2 sections
//                             (Cluster Expert), where a single scroll is
//                             lighter than a stepper.
export default function AppraisalForm({
  registrationId, onSaved, stickyFooter = false, stepper = false, readOnly = false,
  // Optional parent hook: when provided, the current form snapshot
  // (`{ values, seeded, isValid, collectFiles }`) is written to
  // `formRef.current` on every render. A wrapper like `SdeL2ReviewEdit`
  // uses this to compose a decision bar that saves the DD fields + flips
  // the approval flag in a single PUT — without duplicating any of the
  // seeding / schema / hydration logic that lives here.
  formRef,
  // Optional footer replacement — when provided, StepperLayout renders
  // this instead of the built-in RegistrationFooter (which carries the
  // per-role "Save changes" / "Submit for L2 review" button). Callers
  // provide their own sticky action bar; navigation still happens via
  // the clickable left-rail SectionStepper.
  renderFooter,
}) {
  const { rawRole } = useAuth()
  const isClusterExpert = rawRole === 'CLUSTER_EXPERT'
  const isSde = rawRole === 'SIDBI_SDE'
  // Base schema per role, then a global read-only overlay when the
  // caller opts in (e.g., GT viewing a submitted appraisal). The
  // overlay flips every field to read-only + non-required so the
  // stepper's own submit gate doesn't refuse a "no changes" click.
  const schema = useMemo(() => {
    const base = schemaFor(rawRole)
    if (!readOnly) return base
    return {
      ...base,
      sections: base.sections.map((sec) => ({
        ...sec,
        fields: sec.fields.map((f) => ({ ...f, readOnly: true, required: false })),
      })),
    }
  }, [rawRole, readOnly])

  const iaQ = useIA(registrationId)
  const apprQ = useAppraisalByRegistration(registrationId)
  const branchesQ = useBranchesByState(iaQ.data?.state)
  const filesQ = useFilesByIa(registrationId)
  const createM = useCreateAppraisal()
  const updateM = useUpdateAppraisal()
  // Master stage list — used to resolve the numeric `stageId` we stamp
  // on the appraisal submit so the backend advances currentStage to
  // DETAILED_APPRAISAL_SUBMITTED and writes an audit row.
  const stagesQ = useAllStages()

  const [values, setValues] = useState({})
  const [showAllErrors, setShowAllErrors] = useState(false)
  const setValue = useCallback((name, v) => setValues((p) => ({ ...p, [name]: v })), [])
  // Once the initial seed has run, background query refetches (react-query
  // stale-time expiry, refetchOnWindowFocus, cache invalidation) must NOT
  // clobber in-progress edits. Without this guard, a failed save that
  // triggers any refetch — or even a re-render that races with a pending
  // fetch — would wipe every field the user just typed.
  const seeded = Boolean(values._seeded)

  // Seed the form once IA + appraisal + branches + files have loaded.
  // Preserves any DD keys already on the appraisal even if the current
  // role's schema hides them, so GT re-saves don't wipe SDE's DD data.
  useEffect(() => {
    if (seeded) return
    if (iaQ.isLoading || apprQ.isLoading) return
    if (filesQ.isLoading) return
    // Branches load after IA (they're keyed on the IA's state). If we seed
    // before the branch list is available, the UUID → name lookup below
    // falls back to the raw UUID and the user sees a GUID in the SIDBI
    // Branch field. `isLoading` alone isn't reliable: react-query returns
    // false during the brief window between "enabled=true" and the fetch
    // actually starting. Explicit `data` check is the sturdy version.
    if (iaQ.data?.state && !branchesQ.data) return
    const ia = iaQ.data
    // Shared IA→appraisal seed handles secretariat_details from IA's
    // `secretariatStaff` string field directly (client UAT 2026-09-25
    // flattened this from a structured array to a single textarea).
    const seed = ia ? buildIaSeed(ia, branchesQ.data) : {}
    // Group already-uploaded files under their slot slug so the appraisal
    // form shows chips for what's on the server, not an empty picker.
    const filesBySlot = {}
    for (const f of filesQ.data || []) {
      const fname = f?.filename
      if (typeof fname !== 'string') continue
      const idx = fname.indexOf(FILE_FIELD_SEP)
      if (idx <= 0) continue
      const slug = fname.slice(0, idx)
      if (!(slug in FILE_FIELD_LABELS)) continue
      if (!filesBySlot[slug]) filesBySlot[slug] = []
      filesBySlot[slug].push(fname)
    }
    const merged = { ...seed, ...toFormValues(apprQ.data), ...filesBySlot }
    // `toFormValues` may overlay `sidbi_branch` with the raw id stored on
    // the appraisal DTO (backend copies it from the IA at creation). If it
    // hasn't been swapped for a name yet, resolve it against the branches
    // list so the field doesn't render as a bare id.
    if (merged.sidbi_branch != null && merged.sidbi_branch !== '') {
      const match = branchesQ.data?.find((b) => String(b.id) === String(merged.sidbi_branch))
      if (match?.branchName) merged.sidbi_branch = match.branchName
    }
    setValues({ ...merged, _seeded: true })
  }, [seeded, iaQ.data, iaQ.isLoading, apprQ.data, apprQ.isLoading, branchesQ.data, branchesQ.isLoading, filesQ.data, filesQ.isLoading])

  const busy = createM.isPending || updateM.isPending
  const existing = apprQ.data
  const [sustainOpen, setSustainOpen] = useState(false)

  const collectFiles = () => {
    const out = []
    for (const [name, v] of Object.entries(values)) {
      if (!Array.isArray(v)) continue
      for (const item of v) if (item instanceof File) out.push({ file: item, slug: name })
    }
    return out
  }

  // Expose the live form snapshot to a parent (e.g. SdeL2ReviewEdit) so
  // it can build a decision bar that atomically saves + advances the
  // stage. Written to `formRef.current` after every render — the object
  // reference is stable across renders (parent supplies a stable
  // `useRef`), only its `.current` payload changes.
  useEffect(() => {
    if (!formRef) return
    // Preserve any stepper-published hooks on the ref (e.g.
    // `goToFirstMissing`) across re-renders. StepperLayout augments
    // this object with its own methods inside its own useEffect; we
    // don't want to overwrite them here.
    const prev = formRef.current || {}
    formRef.current = {
      ...prev,
      values,
      seeded,
      isValid: () => firstProblem(schema, values) == null,
      firstProblem: () => firstProblem(schema, values),
      collectFiles,
      showAllErrors: () => setShowAllErrors(true),
      // UAT 2026-10-03 — count of sections the user still needs to
      // address (missing required or has an error). SDE's decision bar
      // uses this for a "Show missing (N)" affordance so they can find
      // the blocking fields without clicking Approve first.
      missingCount: () => {
        const parts = schema.sections.map((s) => sectionState(s, values))
        return parts.filter((st) => st !== 'done' && st !== 'optional-empty').length
      },
    }
  })

  const submit = async () => {
    // Bail out if the form hasn't finished hydrating from the parent IA
    // + prior appraisal + branches + files. Without this guard, a Save
    // click during load fires with `values = {}`, and every mapped field
    // lands on the backend as null — including the autofilled apex /
    // nodal / cluster / branch fields that are supposed to round-trip
    // from the IA record.
    if (!seeded) {
      onSaved?.('Form is still loading — please wait a moment before saving.', 'warning')
      return
    }
    // Additional guard: refuse to POST an appraisal that has none of its
    // autofilled-from-IA context. Almost always means the parent IA is a
    // matrix-only stub (In-Principle profile wasn't filled) — sending a
    // null-only appraisal would create a garbage row on the backend.
    if (!existing?.id && !valuesLookHydrated(values)) {
      onSaved?.(
        'The parent IA is missing its In-Principle profile — complete it before submitting the appraisal.',
        'warning',
      )
      return
    }
    const problem = firstProblem(schema, values)
    if (problem) {
      setShowAllErrors(true)
      onSaved?.('Please fix the highlighted fields.', 'warning')
      return
    }
    try {
      // Stamp the destination sub-stage so the backend advances the
      // workflow to DETAILED_APPRAISAL_SUBMITTED (id 10) when GT submits.
      // Updates go without a stageId — reviewer transitions ride the
      // approve endpoint (useApproveAppraisal), not the plain PUT.
      const submitStageId = stageIdForStage(
        stagesQ.data,
        STAGE.DETAILED_APPRAISAL,
        'DETAILED_APPRAISAL_SUBMITTED',
      )
      // GT submits stamp the destination sub-stage so backend advances
      // currentStage → DETAILED_APPRAISAL_SUBMITTED. SDE / CE updates
      // don't advance — they only edit the record.
      const withStage = (!isClusterExpert && !isSde)
        ? { ...values, stageId: submitStageId }
        : values
      if (existing?.id) {
        await updateM.mutateAsync({ id: existing.id, body: toUpdatePayload(withStage, registrationId) })
      } else if (!isClusterExpert && !isSde) {
        await createM.mutateAsync(toCreatePayload(withStage, registrationId))
      } else {
        onSaved?.('No appraisal exists yet — the Field Manager must submit one first.', 'warning')
        return
      }

      const files = collectFiles()
      let uploadFailure = null
      if (files.length) {
        const tagged = files.map(({ file, slug }) => encodeFilename(file, slug))
        try {
          await uploadFilesBatch(registrationId, 'registration', registrationId, tagged)
        } catch (err) {
          uploadFailure = `${files.length} file${files.length === 1 ? '' : 's'} failed to upload (${err.message || 'unknown error'})`
        }
      }

      if (uploadFailure) {
        onSaved?.(`Appraisal saved. ${uploadFailure}.`, 'warning')
      } else {
        onSaved?.(
          isClusterExpert
            ? 'Cluster Expert comments saved.'
            : isSde
              ? 'Appraisal updated.'
              : 'Detailed appraisal submitted — now at Final Review (L2).',
          'success',
        )
      }
    } catch (err) {
      onSaved?.(err.message || 'Failed to submit appraisal.', 'error')
    }
  }

  if (iaQ.isLoading || apprQ.isLoading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress /></Box>
  }
  if (iaQ.error) {
    return <Alert severity="error">{iaQ.error.message || 'Failed to load IA'}</Alert>
  }

  const canSave = existing?.id || (!isClusterExpert && !isSde)
  const submitLabel = isClusterExpert
    ? (busy ? 'Saving…' : 'Save Comments')
    : isSde
      ? (busy ? 'Saving…' : 'Save changes')
      : (busy ? 'Submitting…' : existing ? 'Update & Resubmit' : 'Submit to SDE for Final Approval')
  // Stepper footer handles its own "Submitting…" state, so pass the
  // busy-less label. Also GT's existing-appraisal case reads clearer as
  // "Submit for L2 review" in the footer.
  const footerSubmitLabel = isClusterExpert
    ? 'Save Comments'
    : isSde
      ? 'Save changes'
      : 'Submit for L2 review'

  const saveButton = (
    <Button
      variant="contained"
      startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
      disabled={busy || !canSave || !seeded}
      onClick={submit}
    >
      {submitLabel}
    </Button>
  )

  // Sustainability matrix is FK'd to the appraisal, so only offer the view
  // once an appraisal record actually exists (id resolved).
  // Small text-only affordance — the sustainability matrix is just
  // reference context, not a primary action, so keep it out of the way.
  const viewSustainability = (
    <Button
      size="small"
      variant="text"
      startIcon={<AssessmentOutlinedIcon sx={{ fontSize: 16 }} />}
      onClick={() => setSustainOpen(true)}
      disabled={!existing?.id}
      sx={{ textTransform: 'none', fontWeight: 600, fontSize: 12.5, px: 1 }}
    >
      View Sustainability Matrix
    </Button>
  )

  if (stepper && schema.sections.length > 2) {
    return (
      <StepperLayout
        schema={schema}
        values={values}
        setValue={setValue}
        showAllErrors={showAllErrors}
        setShowAllErrors={setShowAllErrors}
        submit={submit}
        busy={busy}
        canSave={canSave}
        submitLabel={footerSubmitLabel}
        viewSustainability={viewSustainability}
        sustainOpen={sustainOpen}
        setSustainOpen={setSustainOpen}
        existing={existing}
        registrationId={registrationId}
        readOnly={readOnly}
        renderFooter={renderFooter}
        formRef={formRef}
      />
    )
  }

  return (
    <>
      {/* Top-right entry point for the read-only sustainability viewer.
          Sits above the form so it's reachable without scrolling to the
          sticky footer — reviewers usually want this context first. */}
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
        {viewSustainability}
      </Box>

      <FormRenderer schema={schema} accent="primary" values={values} setValue={setValue} showAllErrors={showAllErrors}
        fileScope={{ registrationId, stage: 'registration', stageId: registrationId }} />

      {stickyFooter ? (
        <Paper elevation={3} sx={{ position: 'sticky', bottom: 16, mt: 3, p: 1.5, borderRadius: 3, display: 'flex', justifyContent: 'flex-end', gap: 1.5 }}>
          {saveButton}
        </Paper>
      ) : (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
          {saveButton}
        </Box>
      )}

      <SustainabilityMatrixModal
        open={sustainOpen}
        onClose={() => setSustainOpen(false)}
        appraisalId={existing?.id}
        registrationId={registrationId}
      />
    </>
  )
}

// ── Workspace-style stepper layout ──────────────────────────────────────
// Mirrors the RegistrationTab UX: left-rail SectionStepper + one active
// section rendered via FormRenderer(chrome="minimal") + sticky footer
// with Prev / Continue / Submit. Keeps the workspace visually consistent
// across L1 and L2 forms.
function StepperLayout({
  schema, values, setValue, showAllErrors, setShowAllErrors, submit, busy, canSave, submitLabel,
  viewSustainability, sustainOpen, setSustainOpen, existing, registrationId,
  readOnly = false, renderFooter = null, formRef = null,
}) {
  const theme = useTheme()
  const sections = schema.sections
  const [activeIndex, setActiveIndex] = useState(0)
  const clampedActive = Math.min(activeIndex, sections.length - 1)
  const activeSection = sections[clampedActive]

  // Per-section completion. Cheap enough to recompute on every render —
  // no useDeferredValue plumbing yet; add if we see input jank.
  const completion = useMemo(() => {
    const map = {}
    for (const sec of sections) map[sec.n] = sectionState(sec, values)
    return map
  }, [sections, values])
  // UAT 2026-10-03 — treat `done` AND `optional-empty` as "nothing more
  // needed from the user" for the submit gate. An optional-only section
  // (e.g. Annexure VI) legitimately may be submitted empty; it just
  // shouldn't DISPLAY as green/done when it is. See `sectionState` below
  // for the state definitions.
  const completedCount = useMemo(
    () => Object.values(completion).filter((s) => s === 'done' || s === 'optional-empty').length,
    [completion],
  )
  const canSubmit = canSave && !busy && completedCount === sections.length

  // Single-section schema — reuses the exact FormRenderer pipeline the
  // L1 form uses, just narrowed to the active section.
  const sectionSchema = useMemo(
    () => ({ ...schema, sections: [activeSection] }),
    [schema, activeSection],
  )

  const goPrev = useCallback(() => setActiveIndex((i) => Math.max(0, i - 1)), [])
  const goNext = useCallback(() => setActiveIndex((i) => Math.min(sections.length - 1, i + 1)), [sections.length])
  const goTo = useCallback((i) => setActiveIndex(i), [])

  // UAT 2026-10-03 — publish a "jump to first incomplete section" hook
  // on the shared formRef so parent-owned footers (like SdeDecisionBar
  // on the L2 review) can wire a "Show missing (N)" button that lights
  // up every red inline error AND scrolls the stepper to the first
  // blocker. Without this the SDE's decision bar had no way to drive
  // the stepper's active index.
  useEffect(() => {
    if (!formRef) return
    const isDone = (st) => st === 'done' || st === 'optional-empty'
    formRef.current = {
      ...(formRef.current || {}),
      goToFirstMissing: () => {
        if (typeof setShowAllErrors === 'function') setShowAllErrors(true)
        const idx = sections.findIndex((s) => !isDone(completion[s.n]))
        if (idx >= 0) setActiveIndex(idx)
      },
    }
  })
  const onSubmit = useCallback(() => {
    if (!canSubmit) {
      // Flip on the "show ALL errors" flag so every required-but-empty
      // field renders its red inline error, not just the ones the user
      // touched. Without this the user gets bounced to the first
      // incomplete section with no visual cue about which fields are
      // missing — the same "why is the button disabled?" UX bug the
      // stepper's warning-coloured dots try (but fail) to answer alone.
      if (typeof setShowAllErrors === 'function') setShowAllErrors(true)
      // `optional-empty` is also acceptable — skip past it when hunting
      // for the first truly-blocking section.
      const isDone = (st) => st === 'done' || st === 'optional-empty'
      const firstBad = sections.findIndex((s) => !isDone(completion[s.n]))
      if (firstBad >= 0) setActiveIndex(firstBad)
      return
    }
    submit()
  }, [canSubmit, sections, completion, submit, setShowAllErrors])

  return (
    <>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1, mt: -0.5 }}>
        <Box sx={{ flex: 1 }} />
        {viewSustainability}
      </Stack>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '260px 1fr' },
          columnGap: 4,
          rowGap: 3,
          alignItems: 'flex-start',
        }}
      >
        <Box sx={{ position: { md: 'sticky' }, top: { md: 96 } }}>
          <SectionStepper
            sections={sections}
            activeIndex={clampedActive}
            completion={completion}
            completedCount={completedCount}
            onSelect={goTo}
          />
        </Box>

        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ mb: 3, pb: 2, borderBottom: 1, borderColor: alpha(theme.palette.text.primary, 0.08) }}>
            <Stack direction="row" alignItems="baseline" spacing={1.25} flexWrap="wrap">
              <Typography sx={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.015em' }}>
                {activeSection?.title || 'Section'}
              </Typography>
              <Typography sx={{ fontSize: 12.5, color: theme.palette.text.disabled, fontWeight: 500 }}>
                Section {clampedActive + 1} of {sections.length}
              </Typography>
            </Stack>
            {activeSection?.desc && (
              <Typography sx={{ mt: 0.75, fontSize: 13.5, color: theme.palette.text.secondary }}>
                {activeSection.desc}
              </Typography>
            )}
          </Box>

          <Box sx={stackedLabelSx}>
            <FormRenderer
              schema={sectionSchema}
              fileScope={{ registrationId, stage: 'registration', stageId: registrationId }}
              accent="primary"
              values={values}
              setValue={setValue}
              showAllErrors={showAllErrors}
              chrome="minimal"
            />
          </Box>
        </Box>
      </Box>

      {/* Parent-provided decision bar wins when supplied (e.g. SDE
          reviewer view); otherwise fall back to the built-in save
          footer. `readOnly` still suppresses everything for GT-locked
          views. */}
      {!readOnly && (renderFooter ? renderFooter : (
        <RegistrationFooter
          activeIndex={clampedActive}
          sectionCount={sections.length}
          sectionName={activeSection?.title || ''}
          canSubmit={canSubmit}
          submitting={busy}
          completedCount={completedCount}
          onPrev={goPrev}
          onNext={goNext}
          onSubmit={onSubmit}
          submitLabel={submitLabel}
        />
      ))}

      <SustainabilityMatrixModal
        open={sustainOpen}
        onClose={() => setSustainOpen(false)}
        appraisalId={existing?.id}
        registrationId={registrationId}
      />
    </>
  )
}

// Section-level state for the stepper — same three buckets the L1
// stepper uses.
// Section state the stepper and submit-gate both read:
//   'done'           — user filled at least one field, no errors / no required missing
//   'optional-empty' — section has no required fields AND is empty (e.g. Annexure VI).
//                      Doesn't block submit, but displays as un-filled so the stepper
//                      doesn't lie that it's "done".
//   'empty'          — section has required fields AND nothing is filled; needs attention
//   'error' / 'partial' — section has something filled AND an issue
function sectionState(sec, values) {
  // UAT 2026-10-03 — `disclaimer` fields (Annexure V/VI legal notes etc.)
  // used to leak through this filter and get counted as "visible inputs".
  // Combined with the "no errors + nothing missing = done" return below,
  // an all-optional section like Annexure VI showed up green even when
  // completely empty. Treat disclaimer the same as subheading /
  // computed / coordinates_capture: not a user input at all.
  const visible = (sec.fields || []).filter((f) => {
    if (['subheading', 'computed', 'coordinates_capture', 'disclaimer'].includes(f.type)) return false
    if (typeof f.showIf === 'function' && !f.showIf(values)) return false
    return true
  })
  // Sections where every field is either filtered out or hidden by
  // `showIf` have nothing for the user to action — keep as 'done' so
  // the stepper doesn't block submit.
  if (visible.length === 0) return 'done'
  let hasError = false
  let hasFilled = false
  let hasMissing = false
  let hasRequired = false
  for (const f of visible) {
    if (f.required) hasRequired = true
    const v = values[f.name]
    const filled = Array.isArray(v)
      ? v.length > 0
      : typeof v === 'string' ? v.trim() !== '' : v != null && v !== ''
    if (filled) hasFilled = true
    if (f.required && !filled) { hasMissing = true; continue }
    const err = fieldError(f, v, values)
    if (err) hasError = true
  }
  if (hasError || hasMissing) return hasFilled ? 'error' : 'empty'
  // UAT 2026-10-03 — "no errors, nothing filled" is NOT done. Previously
  // this returned 'done' and Annexure VI (optional-only, empty) showed
  // up green in the stepper. Now return a distinct 'optional-empty' when
  // the section has no required fields (so submit still proceeds — see
  // `completedCount` above), and plain 'empty' when it has required
  // fields the user hasn't filled.
  if (!hasFilled) return hasRequired ? 'empty' : 'optional-empty'
  return 'done'
}
