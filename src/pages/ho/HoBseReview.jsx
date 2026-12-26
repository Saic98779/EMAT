import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Box, Card, CardContent, Grid, Stack, Typography, Button, Chip, Divider,
  CircularProgress, Snackbar, Alert, TextField, MenuItem,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SaveIcon from '@mui/icons-material/Save'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import { SectionCard } from '../../components/shared'
import DocUpload from '../../components/DocUpload'
import ChangeIaDialog from '../../components/ChangeIaDialog'
import { useBse, useUpdateBse } from '../../queries'
import {
  toUpdatePayload, fromDto, committeeDecisionOf, isCommitteeSelected, decisionDate, todayIso,
} from '../../apis/bseRecommendations'
import { uploadFile, viewFile } from '../../apis/files'

// SIDBI HO Maker workspace for a single BSE recommendation.
//
// Perf shape: each editable card is a memoized child that owns its own local
// draft state. The parent only holds `dto`, the toast, and stable save
// callbacks. Typing in one card doesn't re-render the others or the
// read-only sections. DocUpload is memoized in its own module.
//
// Layout:
//   ① Candidate profile (read-only, from GT)
//   ② Upstream recommendations (GT, PMU — read-only)
//   ③ HO recommendation  (editable)
//   ④ Committee decision (editable — with MoM filename)
//   ⑤ Onboarding block   (revealed after Committee = "Selected")
//   + Supporting documents sidebar

const RECOMMENDATION_OPTIONS = ['Recommended', 'Not Recommended', 'Hold']

function statusColor(status) {
  switch (status) {
    case 'Onboarded': return 'success'
    case 'Committee reviewed':
    case 'HO reviewed': return 'info'
    case 'PMU reviewed': return 'warning'
    case 'Proposed by Field Manager': return 'primary'
    default: return 'default'
  }
}

export default function HoBseReview() {
  const { uuid } = useParams()
  const navigate = useNavigate()

  const bseQ = useBse(uuid)
  const updateM = useUpdateBse()
  const dto = bseQ.data
  const view = useMemo(() => (dto ? fromDto(dto) : null), [dto])

  const [toast, setToast] = useState({ severity: '', msg: '' })
  const [changeIaOpen, setChangeIaOpen] = useState(false)

  // Save handlers are `useCallback` so child components never see a fresh
  // prop identity between keystrokes.
  const doSave = useCallback(async (label, patchSource) => {
    // Guard: bail out before the mutation if the route param never
    // resolved. Same rationale as PmuReview — prevents PUT to
    // `/bse-recommendations/undefined` from ever leaving the browser.
    if (!uuid) {
      setToast({ severity: 'error', msg: 'This candidate\'s id is missing — reopen from the BSE approvals list.' })
      return
    }
    try {
      const patch = toUpdatePayload(patchSource)
      await updateM.mutateAsync({ id: uuid, patch })
      setToast({ severity: 'success', msg: `${label} saved.` })
    } catch (err) {
      setToast({ severity: 'error', msg: err.message || 'Failed to save.' })
    }
  }, [updateM, uuid])

  const saveHo = useCallback((d) => doSave('HO recommendation', {
    hoRecommendation: d.recommendation,
    hoRecommendationDate: d.date,
    hoRemarks: d.remarks,
  }), [doSave])

  const saveCommittee = useCallback((d) => doSave('Committee decision', {
    committeeRecommendation: d.recommendation,
    committeeDate: d.date,
    committeeRemarks: d.remarks,
    // UAT 2026-10-01 — attach the Minutes-of-Meeting filename when the
    // committee block has one (either freshly picked in this session or
    // already saved on the DTO). Only sent when non-empty so a save of
    // just the recommendation / date / remarks doesn't null the file.
    ...(d.committeeMom ? { committeeMom: d.committeeMom } : null),
  }), [doSave])

  const saveOnboarding = useCallback((d) => doSave('Onboarding details', {
    approvedSalary: d.approvedSalary,
    approvedTravelAllowance: d.approvedTravelAllowance,
    dateOfJoining: d.dateOfJoining || todayIso(),
    iaMapped: d.iaMapped,
    // Mirror `iaMapped` onto `iaSelected` — the backend `/user/{id}/selected`
    // endpoint filters on `iaSelected`, so without this the MPA disbursement
    // resource list stays empty even after a candidate is onboarded.
    iaSelected: d.iaMapped,
    contractStartDate: d.contractStartDate,
    contractEndDate: d.contractEndDate,
  }), [doSave])

  if (bseQ.isLoading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
  }
  if (bseQ.error) {
    return (
      <Box>
        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/sde/bse-approvals')} sx={{ mb: 2 }}>BSE Approvals</Button>
        <Alert severity="error">{bseQ.error.message || 'Failed to load candidate'}</Alert>
      </Box>
    )
  }
  if (!view) return null

  // UAT 2026-12-17 — once the committee selects the candidate and the MoM is
  // uploaded, HO Maker records approved salary + TA. Candidates onboarded
  // before the MoM became a prerequisite keep their section.
  const committeeSelected = isCommitteeSelected(dto)
  const onboardingOpen = committeeSelected && (!!dto.committeeMom || isOnboarded(dto))

  return (
    <Box>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/sde/bse-approvals')} sx={{ mb: 2 }}>BSE Approvals</Button>

      <Card sx={{ mb: 2.5 }}>
        <CardContent>
          <Stack direction="row" alignItems="center" spacing={2} flexWrap="wrap">
            <Typography variant="h5">{view.name}</Typography>
            <Chip size="small" color={statusColor(view.status)} label={view.status} />
            <Box sx={{ flexGrow: 1 }} />
            <Typography variant="body2" color="text.secondary">
              Submitted {view.submitted} · Industry Association: {view.ia}
            </Typography>
            <Button
              size="small" variant="outlined" startIcon={<SwapHorizIcon />}
              onClick={() => setChangeIaOpen(true)}
              sx={{ textTransform: 'none' }}
            >
              Change IA
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack spacing={2.5}>
            <CandidateProfile view={view} />
            <UpstreamRecommendations dto={dto} />
            <HoBlock initial={dto} onSave={saveHo} />
            <CommitteeBlock
              initial={dto}
              onSave={saveCommittee}
              bseId={uuid}
              // UAT 2026-12-17 — gate committee section on HO save.
              hoRecommendationSaved={!!dto.hoRecommendation}
            />
            {/* Keyed on the IA so a Change IA (which resets IA Mapped on the
                backend) remounts the block with the fresh values. */}
            {onboardingOpen && <OnboardingBlock key={dto.registrationId} initial={dto} onSave={saveOnboarding} />}
            {committeeSelected && !onboardingOpen && (
              <Alert severity="info">
                Attach the Minutes of Meeting above and save the committee decision to enter the
                approved salary, travel allowance and joining date.
              </Alert>
            )}
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={2.5} sx={{ position: { md: 'sticky' }, top: { md: 88 } }}>
            {/* Files uploaded during BSE create are keyed by the BSE
                record's own id, so scope the panel to `dto.id`. HO can
                also attach the Committee MoM here. */}
            <DocUpload registrationId={dto.id} stage="bse" />
          </Stack>
        </Grid>
      </Grid>

      <ChangeIaDialog
        open={changeIaOpen}
        onClose={() => setChangeIaOpen(false)}
        bseId={uuid}
        currentIaId={dto.registrationId}
        currentIaName={view.ia}
        onChanged={(ia) => setToast({ severity: 'success', msg: `Moved to ${ia.name}. Map the BSE again for this IA.` })}
      />

      <Snackbar
        open={!!toast.msg}
        autoHideDuration={7000}
        onClose={() => setToast({ severity: '', msg: '' })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={toast.severity || 'info'} variant="filled" onClose={() => setToast({ severity: '', msg: '' })}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </Box>
  )
}

// ── Read-only sections ──────────────────────────────────────────────────────

const CandidateProfile = memo(function CandidateProfile({ view }) {
  return (
    <SectionCard title="Candidate profile" subtitle="Captured by the Field Manager.">
      <Grid container spacing={2}>
        <ReadField label="Mobile" value={view.mobile} />
        <ReadField label="Email" value={view.email} />
        <ReadField label="Qualification" value={view.qualification} />
        <ReadField label="Experience" value={view.experience} />
        <ReadField label="Employment status" value={view.employmentStatus} />
        <ReadField label="Current / last drawn salary" value={view.currentOrLastSalary != null ? `₹${view.currentOrLastSalary}` : '—'} />
        <ReadField label="Notice period" value={view.noticePeriod != null ? `${view.noticePeriod}d` : '—'} />
        <ReadField label="Expected salary" value={view.expectedSalary ? `₹${view.expectedSalary}` : '—'} />
        <ReadField label="Resume status" value={view.resumeStatus} />
      </Grid>
    </SectionCard>
  )
})

const UpstreamRecommendations = memo(function UpstreamRecommendations({ dto }) {
  return (
    <SectionCard title="Upstream recommendations" subtitle="Field Manager and PMU have already reviewed this candidate.">
      <Stack divider={<Divider flexItem />} spacing={2}>
        <StageRow label="Field Manager" status={dto.gtRecommendation} date={dto.gtRecommendationDate} remarks={dto.gtRemarks} />
        <StageRow label="PMU" status={dto.pmuRecommendation} date={dto.pmuRecommendationDate} remarks={dto.pmuRemarks} />
      </Stack>
    </SectionCard>
  )
})

// ── Editable blocks — each owns its own state ───────────────────────────────

const HO_MAPPING = [
  ['recommendation', 'hoRecommendation'],
  ['remarks', 'hoRemarks'],
]

const HoBlock = memo(function HoBlock({ initial, onSave }) {
  // UAT 2026-12-17 — stages go in order: HO Maker decides only after PMU, and
  // no longer changes that decision once the committee's is recorded. The date
  // is the day of the decision, so it can't fall before PMU's.
  const pmuDone = !!initial.pmuRecommendation
  const locked = !!initial.hoRecommendation && !!initial.committeeRecommendation
  const [d, setD] = useState({
    recommendation: initial.hoRecommendation || '',
    remarks: initial.hoRemarks || '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = useCallback((k) => (v) => {
    setD((p) => ({ ...p, [k]: v }))
    if (error) setError('')
  }, [error])
  const dateNow = () => decisionDate({
    savedDate: initial.hoRecommendationDate,
    changed: d.recommendation !== (initial.hoRecommendation || ''),
    previousStageDate: initial.pmuRecommendationDate,
  })
  const save = async () => {
    if (!d.recommendation) {
      setError('Choose a recommendation.')
      return
    }
    setSaving(true)
    try { await onSave({ ...d, date: dateNow() }) } finally { setSaving(false) }
  }

  const dirty = pmuDone && !locked && isDirty(d, initial, HO_MAPPING)

  return (
    <SectionCard
      title="HO recommendation"
      subtitle="Your review at the SIDBI HO stage."
      action={<SavedChip status={initial.hoRecommendation} date={initial.hoRecommendationDate} />}
    >
      {!pmuDone && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          PMU has not recorded a recommendation yet. You can record yours after that.
        </Alert>
      )}
      {locked && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          The committee decision is already recorded, so this recommendation can no longer be changed.
        </Alert>
      )}
      <Grid container spacing={1.5}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <RecommendationSelect value={d.recommendation} onChange={set('recommendation')} label="Recommendation" disabled={!pmuDone || locked} />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <DateField value={locked ? (initial.hoRecommendationDate || '').slice(0, 10) : dateNow()} label="Date" />
        </Grid>
        <Grid size={{ xs: 12, sm: 5 }}>
          <TextInput value={d.remarks} onChange={set('remarks')} label="Remarks" disabled={!pmuDone || locked} />
        </Grid>
      </Grid>
      {error && (
        <Typography sx={{ mt: 1, fontSize: 13, color: 'error.main' }}>{error}</Typography>
      )}
      <SaveRow onSave={save} saving={saving} dirty={dirty} label="Save HO recommendation" />
    </SectionCard>
  )
})

const COMMITTEE_MAPPING = [
  ['recommendation', 'committeeRecommendation'],
  ['remarks', 'committeeRemarks'],
  ['committeeMom', 'committeeMom'],
]

const CommitteeBlock = memo(function CommitteeBlock({ initial, onSave, bseId, hoRecommendationSaved = false }) {
  // UAT 2026-12-17 — the committee date is the day the decision is recorded.
  // With the `hoRecommendationSaved` gate below it can't fall before HO's.
  const [d, setD] = useState({
    recommendation: committeeDecisionOf(initial),
    remarks: initial.committeeRemarks || '',
    // UAT 2026-10-01 — committee MoM filename (goes into backend
    // `committeeMom` column). Pre-seed from the DTO so an existing file
    // shows in the "Currently attached" line.
    committeeMom: initial.committeeMom || '',
  })
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const momInputRef = useRef(null)

  const set = useCallback((k) => (v) => {
    setD((p) => ({ ...p, [k]: v }))
    if (error) setError('')
  }, [error])
  const dateNow = () => decisionDate({
    savedDate: initial.committeeDate,
    changed: d.recommendation !== committeeDecisionOf(initial),
    previousStageDate: initial.hoRecommendationDate,
  })
  const save = async () => {
    if (!hoRecommendationSaved) {
      setError('Save the HO recommendation first.')
      return
    }
    if (!d.recommendation) {
      setError('Choose the committee decision.')
      return
    }
    setSaving(true)
    try { await onSave({ ...d, date: dateNow() }) } finally { setSaving(false) }
  }

  // MoM upload — the file goes to the server immediately against this BSE record's id; the
  // returned filename sits in `d.committeeMom` and gets persisted on the
  // next "Save committee decision" click.
  const pickMom = () => momInputRef.current?.click()
  const onMomChosen = useCallback(async (e) => {
    const file = e.target.files?.[0]
    if (momInputRef.current) momInputRef.current.value = ''
    if (!file || !bseId) return
    setUploading(true)
    try {
      const res = await uploadFile(bseId, 'bse', bseId, file)
      const filename = res?.filename || file.name
      setD((p) => ({ ...p, committeeMom: filename }))
      setError('')
    } catch (err) {
      setError(err?.message || 'Upload failed. Please try again.')
    } finally {
      setUploading(false)
    }
  }, [bseId])
  const viewMom = () => d.committeeMom && bseId && viewFile(bseId, 'bse', bseId, d.committeeMom)

  const dirty = hoRecommendationSaved && isDirty(
    d,
    { ...initial, committeeRecommendation: committeeDecisionOf(initial) },
    COMMITTEE_MAPPING,
  )

  return (
    <SectionCard
      title="Committee decision"
      subtitle="Recorded by SIDBI HO Maker on behalf of the committee."
      action={<SavedChip status={committeeDecisionOf(initial)} date={initial.committeeDate} />}
    >
      {/* UAT 2026-12-17 — committee cannot be captured until HO Maker
          has saved their recommendation. Shows a banner instead of the
          form controls so the reviewer isn't guessing why fields are
          locked. */}
      {!hoRecommendationSaved && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          Save the HO recommendation above before recording the committee decision.
        </Alert>
      )}
      <Grid container spacing={1.5}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <RecommendationSelect
            value={d.recommendation} onChange={set('recommendation')}
            label="Committee decision"
            options={COMMITTEE_DECISION_OPTIONS}
            disabled={!hoRecommendationSaved}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 8 }}>
          <DateField value={dateNow()} label="Committee date" />
        </Grid>
        <Grid size={12}>
          <TextInput value={d.remarks} onChange={set('remarks')} label="Committee remarks" multiline disabled={!hoRecommendationSaved} />
        </Grid>
        {/* MoM upload row — UAT 2026-10-01. */}
        <Grid size={12}>
          <Box
            sx={{
              mt: 0.5, p: 1.5, borderRadius: 1.5,
              border: 1, borderColor: 'divider',
              bgcolor: 'action.hover',
              display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap',
            }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.disabled' }}>
                Minutes of Meeting (MoM)
              </Typography>
              {d.committeeMom
                ? (
                  <Typography sx={{ mt: 0.25, fontSize: 13, fontWeight: 600, color: 'text.primary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.committeeMom}>
                    {d.committeeMom}
                  </Typography>
                )
                : (
                  <Typography sx={{ mt: 0.25, fontSize: 12.5, color: 'text.secondary' }}>
                    No MoM attached yet. Upload the signed committee minutes (PDF).
                  </Typography>
                )}
            </Box>
            {d.committeeMom && bseId && (
              <Button size="small" onClick={viewMom} sx={{ textTransform: 'none' }}>
                View
              </Button>
            )}
            <Button
              size="small"
              variant="outlined"
              startIcon={uploading ? <CircularProgress size={14} /> : <CloudUploadOutlinedIcon />}
              disabled={uploading || !bseId || !hoRecommendationSaved}
              onClick={pickMom}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              {d.committeeMom ? 'Replace file' : 'Choose PDF'}
            </Button>
            <input ref={momInputRef} type="file" accept=".pdf,.doc,.docx" style={{ display: 'none' }} onChange={onMomChosen} />
          </Box>
        </Grid>
      </Grid>
      {error && (
        <Typography sx={{ mt: 1, fontSize: 13, color: 'error.main' }}>{error}</Typography>
      )}
      <SaveRow onSave={save} saving={saving} dirty={dirty} label="Save committee decision" />
    </SectionCard>
  )
})


function isOnboarded(dto) {
  return !!dto.dateOfJoining || dto.approvedSalary != null || !!dto.iaMapped
}

const OnboardingBlock = memo(function OnboardingBlock({ initial, onSave }) {
  const [d, setD] = useState({
    approvedSalary: initial.approvedSalary ?? '',
    approvedTravelAllowance: initial.approvedTravelAllowance ?? '',
    dateOfJoining: (initial.dateOfJoining || '').slice(0, 10),
    iaMapped: !!initial.iaMapped,
    contractStartDate: (initial.contractStartDate || '').slice(0, 10),
    contractEndDate: (initial.contractEndDate || '').slice(0, 10),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = useCallback((k) => (v) => {
    setD((p) => ({ ...p, [k]: v }))
    if (error) setError('')
  }, [error])

  // UAT 2026-09-30 items 39 / 40 / 41 / 42.
  //   • 39 — Date of Joining cannot be a past date.
  //   • 40 — Date of Joining cannot be earlier than Committee Approval date.
  //   • 41 — Approved Salary and Approved TA are required and must be > 0.
  //   • 42 — Once the record has been onboarded (DOJ set on the backend),
  //          Date of Joining becomes read-only so the joining date can't
  //          be silently rewritten post-hoc.
  const committeeApprovalIso = (initial.committeeDate || '').slice(0, 10)
  const onboarded = isOnboarded(initial)
  const dojLocked = !!initial.dateOfJoining
  const todayIsoStr = todayIso()

  // Manual dirty-check because iaMapped is a boolean coerced from a string.
  const dirty =
    String(d.approvedSalary ?? '') !== String(initial.approvedSalary ?? '') ||
    String(d.approvedTravelAllowance ?? '') !== String(initial.approvedTravelAllowance ?? '') ||
    (d.dateOfJoining || '') !== (initial.dateOfJoining || '').slice(0, 10) ||
    !!d.iaMapped !== !!initial.iaMapped ||
    d.contractStartDate !== (initial.contractStartDate || '').slice(0, 10) ||
    d.contractEndDate !== (initial.contractEndDate || '').slice(0, 10)

  const validate = useCallback(() => {
    const salary = Number(d.approvedSalary)
    const ta = Number(d.approvedTravelAllowance)
    if (d.approvedSalary === '' || d.approvedSalary == null || !Number.isFinite(salary) || salary <= 0) {
      return 'Approved salary is required and must be greater than 0.'
    }
    if (d.approvedTravelAllowance === '' || d.approvedTravelAllowance == null || !Number.isFinite(ta) || ta <= 0) {
      return 'Approved TA is required and must be greater than 0.'
    }
    // Only enforce the DOJ rules when the field is still editable —
    // once dojLocked, we're saving other fields (IA mapped / salary
    // corrections) against a joining date the backend already accepted.
    if (!dojLocked) {
      if (!d.dateOfJoining) return 'Date of joining is required.'
      if (d.dateOfJoining < todayIsoStr) {
        return 'Date of joining cannot be a past date.'
      }
      if (committeeApprovalIso && d.dateOfJoining < committeeApprovalIso) {
        return 'Date of joining cannot be earlier than the committee approval date.'
      }
    }
    // UAT 2026-12-25 — contract start cannot predate the joining date.
    // Only enforced when both are present; the picker's `min` below also
    // blocks it visually, this catches paste / DevTools bypass.
    if (d.contractStartDate && d.dateOfJoining && d.contractStartDate < d.dateOfJoining) {
      return 'Contract start date cannot be before the date of joining.'
    }
    // Same-day start / end is explicitly called out by the UAT — the
    // existing `<=` check below already rejects it, keeping the two rules
    // in one message.
    if (d.contractStartDate && d.contractEndDate && d.contractEndDate <= d.contractStartDate) {
      return 'Contract end date must be after the contract start date (they cannot be the same).'
    }
    return ''
  }, [d, dojLocked, todayIsoStr, committeeApprovalIso])

  // UAT 2026-12-25 — contract-date picker `min` bounds.
  //   Start: ≥ Date of Joining
  //   End:   > Contract Start (next day), so the native picker won't let the
  //          user land on the same day. The `+1 day` math stays in the
  //          user's local timezone which is fine for ISO dates.
  const addOneDay = (iso) => {
    if (!iso) return undefined
    const d = new Date(iso + 'T00:00:00')
    d.setDate(d.getDate() + 1)
    return d.toISOString().slice(0, 10)
  }
  const contractStartMin = d.dateOfJoining || undefined
  const contractEndMin = addOneDay(d.contractStartDate)

  const save = useCallback(async () => {
    const problem = validate()
    if (problem) { setError(problem); return }
    setSaving(true)
    try { await onSave(d) } finally { setSaving(false) }
  }, [validate, onSave, d])

  // `min` bound for the date picker — whichever is later of today or the
  // committee approval date. Empty when the field is locked (item 42).
  const dojMin = dojLocked
    ? undefined
    : (committeeApprovalIso && committeeApprovalIso > todayIsoStr
        ? committeeApprovalIso
        : todayIsoStr)

  return (
    <SectionCard
      title="Onboarding"
      subtitle={dojLocked
        ? 'Salary, TA and IA mapping remain editable; joining date is locked once onboarded.'
        : 'Confirm salary, travel allowance, joining date and IA mapping.'}
      action={
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip size="small" color="success" icon={<CheckCircleOutlineIcon />} label="Committee selected" />
          {onboarded && (
            <Chip
              size="small" color="success" variant="outlined"
              icon={<CheckCircleOutlineIcon />}
              label={initial.dateOfJoining
                ? `Onboarded · DOJ ${new Date(initial.dateOfJoining).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}`
                : 'Onboarded'}
              sx={{ fontWeight: 700 }}
            />
          )}
        </Stack>
      }
    >
      <Grid container spacing={1.5}>
        <Grid size={{ xs: 12, sm: 3 }}>
          <MoneyField value={d.approvedSalary} onChange={set('approvedSalary')} label="Approved salary (₹/month) *" />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <MoneyField value={d.approvedTravelAllowance} onChange={set('approvedTravelAllowance')} label="Approved TA (₹/month) *" />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <DateField
            editable
            value={d.dateOfJoining}
            onChange={set('dateOfJoining')}
            label={dojLocked ? 'Date of joining (locked)' : 'Date of joining *'}
            inputProps={dojLocked ? { readOnly: true } : { min: dojMin }}
            disabled={dojLocked}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <TextField
            select fullWidth size="small" label="IA Mapped"
            value={d.iaMapped ? 'yes' : 'no'}
            onChange={(e) => set('iaMapped')(e.target.value === 'yes')}
          >
            <MenuItem value="no">No</MenuItem>
            <MenuItem value="yes">Yes</MenuItem>
          </TextField>
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <DateField
            editable
            value={d.contractStartDate}
            onChange={set('contractStartDate')}
            label="Contract start date"
            inputProps={contractStartMin ? { min: contractStartMin } : undefined}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <DateField
            editable
            value={d.contractEndDate}
            onChange={set('contractEndDate')}
            label="Contract end date"
            inputProps={contractEndMin ? { min: contractEndMin } : undefined}
          />
        </Grid>
      </Grid>
      {error && (
        <Typography sx={{ mt: 1.5, fontSize: 13, color: 'error.main' }}>{error}</Typography>
      )}
      <SaveRow onSave={save} saving={saving} dirty={dirty} label="Save onboarding details" color="success" />
    </SectionCard>
  )
})

// ── Small reusable inputs (each takes primitive value + setter) ─────────────

const RecommendationSelect = memo(function RecommendationSelect({ value, onChange, label, options, disabled }) {
  const opts = options || RECOMMENDATION_OPTIONS
  return (
    <TextField
      select fullWidth size="small" label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
    >
      <MenuItem value=""><em>None</em></MenuItem>
      {opts.map((o) => <MenuItem key={o} value={o}>{o}</MenuItem>)}
    </TextField>
  )
})

// UAT 2026-12-17 — Committee uses "Selected" (not "Recommended") in its
// decision dropdown because the committee's call is terminal selection
// of the candidate, not a next-stage recommendation.
const COMMITTEE_DECISION_OPTIONS = ['Selected', 'Not Recommended', 'Hold']

// UAT 2026-12-17 — reviewer decision dates are "today" anchored and
// read-only. Dates HO Maker actually chooses (joining, contract) pass
// `editable`.
const DateField = memo(function DateField({ value, onChange, label, inputProps, disabled, editable }) {
  return (
    <TextField
      fullWidth size="small" type="date" label={label}
      InputLabelProps={{ shrink: true }}
      value={value}
      onChange={editable ? (e) => onChange(e.target.value) : undefined}
      InputProps={{ readOnly: !editable }}
      inputProps={inputProps}
      disabled={disabled}
      helperText={editable ? undefined : 'Set automatically when you save'}
    />
  )
})

const TextInput = memo(function TextInput({ value, onChange, label, placeholder, helperText, multiline, disabled }) {
  return (
    <TextField
      fullWidth size="small" label={label}
      placeholder={placeholder}
      helperText={helperText}
      disabled={disabled}
      multiline={!!multiline}
      minRows={multiline ? 2 : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  )
})

const MoneyField = memo(function MoneyField({ value, onChange, label }) {
  return (
    <TextField
      fullWidth size="small" type="number" label={label}
      InputProps={{ startAdornment: <Typography sx={{ mr: 0.5 }}>₹</Typography> }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  )
})

// Save button row + inline "unsaved changes" hint. When the local draft
// matches the DTO's saved values the button greys out and reads "Saved" —
// clearly signalling the write has landed and there's nothing to do.
function SaveRow({ onSave, saving, label, color = 'primary', dirty = true }) {
  return (
    <Stack direction="row" spacing={1.5} justifyContent="flex-end" alignItems="center" mt={1.5}>
      {dirty && !saving && (
        <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>
          Unsaved changes
        </Typography>
      )}
      <Button
        size="small" variant="contained" color={color}
        startIcon={saving
          ? <CircularProgress size={14} color="inherit" />
          : dirty ? <SaveIcon /> : <CheckCircleOutlineIcon />}
        disabled={saving || !dirty}
        onClick={onSave}
      >
        {saving ? 'Saving…' : dirty ? label : 'Saved'}
      </Button>
    </Stack>
  )
}

// Small "already saved" chip that lives in a SectionCard's `action` slot.
// Renders nothing until the DTO has a recorded status — after that, it
// shows the decision + the date it was recorded so the reviewer sees at a
// glance that the stage is done.
function SavedChip({ status, date }) {
  if (!status) return null
  const color = status === 'Recommended' || status === 'Selected' ? 'success'
    : status === 'Not Recommended' ? 'error' : 'warning'
  const dateLabel = date ? new Date(date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : null
  return (
    <Chip
      size="small" color={color}
      icon={<CheckCircleOutlineIcon />}
      label={dateLabel ? `${status} · ${dateLabel}` : status}
      sx={{ fontWeight: 700 }}
    />
  )
}

// Detects whether the current draft matches the DTO's saved values. Used to
// gate the Save button + show the "Unsaved changes" hint.
function isDirty(d, initial, mapping) {
  for (const [draftKey, dtoKey] of mapping) {
    const draftVal = d[draftKey] ?? ''
    const savedVal = initial[dtoKey] ?? ''
    if (String(draftVal) !== String(savedVal)) return true
  }
  return false
}

function ReadField({ label, value }) {
  return (
    <Grid size={{ xs: 6, sm: 4, md: 3 }}>
      <Typography variant="overline" color="text.secondary" display="block">{label}</Typography>
      <Typography fontWeight={500}>{value ?? '—'}</Typography>
    </Grid>
  )
}

function StageRow({ label, status, date, remarks }) {
  const decided = !!status
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
      <Typography variant="subtitle2" sx={{ minWidth: 100 }}>{label}</Typography>
      <Chip size="small"
        color={status === 'Recommended' ? 'success' : status === 'Not Recommended' ? 'error' : 'default'}
        label={decided ? status : 'Pending'}
        sx={{ fontWeight: 600 }} />
      <Typography variant="body2" color="text.secondary" sx={{ minWidth: 110 }}>
        {date ? new Date(date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
      </Typography>
      <Typography variant="body2" sx={{ flexGrow: 1 }}>
        {remarks || <Box component="span" sx={{ color: 'text.disabled' }}>No remarks</Box>}
      </Typography>
    </Stack>
  )
}
