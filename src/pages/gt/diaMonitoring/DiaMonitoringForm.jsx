import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Box, Button, Stack, Typography, Paper, Snackbar, Alert, Chip,
  Card, Table, TableHead, TableBody, TableRow, TableCell, IconButton,
  Tooltip, Divider, CircularProgress, Dialog, DialogTitle, DialogContent,
  DialogActions, Grid, Autocomplete, TextField, MenuItem,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SaveIcon from '@mui/icons-material/Save'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import CloseIcon from '@mui/icons-material/Close'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import FormRenderer, { defaultsFor, fieldError } from '../../../components/FormRenderer'
import { formBySlug } from './schemas'
import { useQueryClient } from '@tanstack/react-query'
import {
  useDiaMonitoringList, useDiaMonitoringCreate, useDiaMonitoringUpdate,
  useDiaMonitoringDelete, useIndustryAssociationsDropdown,
  useRegionalOfficeOptions, useUsersByRole,
  useCapacityBuildingReport,
} from '../../../queries'
import {
  BY_SLUG,
  downloadCbParticipantTemplate, downloadExposureVisitParticipantTemplate,
  importCbParticipants, importExposureVisitParticipants,
} from '../../../apis/diaMonitoring'
import { uploadContentAttachments } from '../../../apis/diaContent'

// Generic form host — resolves the schema from `formBySlug(:form)` and
// talks to the backend via the useDiaMonitoring* hooks. Dropdown sources
// (IA list, RO list, user lists for POC, parent-record selectors for
// participants) are fetched here and injected into reserved `_*` keys on
// `values` so FormRenderer's `optionsFrom(values)` finds them.
export default function DiaMonitoringForm() {
  const { form: slug } = useParams()
  const navigate = useNavigate()
  const def = formBySlug(slug)

  if (!def) {
    return (
      <Box sx={{ maxWidth: 720, mx: 'auto', pb: 6 }}>
        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/gt/dia-monitoring')} sx={{ mb: 2 }}>
          DIA Monitoring
        </Button>
        <Alert severity="warning">That DIA monitoring form doesn’t exist.</Alert>
      </Box>
    )
  }

  return <FormHost def={def} navigate={navigate} />
}

function FormHost({ def, navigate }) {
  const { schema, title, subtitle, sourceSheet, slug } = def
  const [values, setValues] = useState(() => defaultsFor(schema))
  const [showAllErrors, setShowAllErrors] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [viewingRow, setViewingRow] = useState(null)
  const [toast, setToast] = useState({ severity: '', msg: '' })

  // Parent-record dropdowns for the participant forms (existing).
  const parentSlug = PARENT_LIST_FOR[slug]
  const parentList = useDiaMonitoringList(parentSlug || null)

  // New: shared dropdown sources. All hooks are always wired (React rules of
  // hooks) but each query is enabled only when the current form actually
  // uses it, so unrelated screens don't trigger pointless network traffic.
  const iaDropdown = useIndustryAssociationsDropdown({
    enabled: FORMS_NEED_IA.has(slug),
  })
  const roOptions = useRegionalOfficeOptions()
  const needsRoOptions = FORMS_NEED_RO.has(slug)
  const sidbiUsers = useUsersByRole(slug === 'dia-enhancement' ? 'SIDBI_SDE' : null)
  const gtUsers = useUsersByRole(slug === 'dia-enhancement' ? 'GT_FIELD_TEAM' : null)

  // Own-slug CRUD.
  const list = useDiaMonitoringList(slug)
  const qc = useQueryClient()
  const createM = useDiaMonitoringCreate(slug)
  const updateM = useDiaMonitoringUpdate(slug)
  const deleteM = useDiaMonitoringDelete(slug)

  // Hydrate every reserved `_*` option bag the schema might read. Also
  // triggers when the user switches into Edit mode so autocomplete
  // preserves the picked option labels.
  useEffect(() => {
    setValues((prev) => {
      const next = { ...prev }
      if (parentSlug) {
        const mod = BY_SLUG[parentSlug]
        const rows = parentList.data || []
        next[PARENT_FIELD_NAME[slug]] = mod?.toOption
          ? rows.map((r) => mod.toOption(r._raw || r))
          : rows.map((r) => ({ value: r.id, label: `#${r.id}` }))
      }
      // IA / RO / user options use the real backend id as the autocomplete
      // value so `diaMonitoring.toRequest` can lift it into the FK fields
      // the backend added on 2026-11-09 (roId, industryAssociationId,
      // sidbiPocId, gtPocId). freeSolo entries ship with id=null and the
      // typed name — the backend accepts both.
      if (FORMS_NEED_IA.has(slug)) {
        const rows = iaDropdown.data || []
        next._ia_options = rows.map((r) => ({
          value: r.id,
          label: r.name || r.industryAssociationName || `IA #${r.id}`,
        }))
      }
      if (needsRoOptions) {
        next._ro_options = roOptions.data || []
      }
      if (slug === 'dia-enhancement') {
        next._sidbi_users = (sidbiUsers.data || []).map(userToOption)
        next._gt_users = (gtUsers.data || []).map(userToOption)
      }
      return next
    })
  }, [slug, parentSlug, parentList.data, iaDropdown.data, roOptions.data,
      sidbiUsers.data, gtUsers.data, needsRoOptions])

  const setValue = useCallback(
    (name, v) => setValues((prev) => ({ ...prev, [name]: v })),
    [],
  )

  const problems = useMemo(() => {
    const out = []
    for (const sec of schema.sections) {
      for (const f of sec.fields) {
        if (['subheading', 'computed'].includes(f.type)) continue
        if (f.showIf && !f.showIf(values)) continue
        const err = fieldError(f, values[f.name], values, { showRequired: true })
        if (err) out.push({ field: f.name, label: f.label, err })
      }
    }
    return out
  }, [schema, values])

  const resetToDefaults = useCallback(() => {
    // Keep the reserved `_*` option bags so dropdowns don't blank out.
    const preserved = Object.fromEntries(
      Object.entries(values).filter(([k]) => k.startsWith('_')),
    )
    setValues({ ...defaultsFor(schema), ...preserved })
    setShowAllErrors(false)
  }, [schema, values])

  const stripReserved = (v) => Object.fromEntries(
    Object.entries(v).filter(([k]) => !k.startsWith('_')),
  )

  const save = async () => {
    if (problems.length) {
      setShowAllErrors(true)
      setToast({
        severity: 'warning',
        msg: `Please fix ${problems.length} field${problems.length === 1 ? '' : 's'} highlighted above.`,
      })
      return
    }
    try {
      const clean = stripReserved(values)
      // DIA Enhancement is the only slug with a `type: 'file'` field right
      // now. If a fresh `File` was picked we do the two-phase upload after
      // the record is persisted (same pattern as Dia3cInfoSeries):
      //   1. create/update the record (file field left as null)
      //   2. uploadContentAttachments(stage, id, [file]) → URL
      //   3. PUT the URL back into enhancementSupportFilePath
      const pickedFile = slug === 'dia-enhancement'
        ? firstFileObject(values.attachment_path)
        : null

      let savedId
      if (editingId != null) {
        await updateM.mutateAsync({ id: editingId, values: clean })
        savedId = editingId
      } else {
        const saved = await createM.mutateAsync(clean)
        // apiFetch unwraps the envelope → payload.id is the new record.
        savedId = saved?.id
      }

      if (pickedFile && savedId) {
        try {
          const urls = await uploadContentAttachments('dia-enhancement', savedId, [pickedFile])
          const url = urls?.[0]
          if (url) {
            // PUT the record again with the uploaded URL, preserving
            // everything else the user just saved.
            await updateM.mutateAsync({
              id: savedId,
              values: { ...clean, attachment_path: [url] },
            })
          }
        } catch (uploadErr) {
          setToast({
            severity: 'warning',
            msg: `Entry saved, but attachment upload failed: ${uploadErr?.message || 'unknown error'}.`,
          })
          setEditingId(null)
          resetToDefaults()
          return
        }
      }

      setToast({ severity: 'success', msg: editingId != null ? 'Entry updated.' : 'Entry saved.' })
      // Invalidate the consolidated report when we're on the CB Program
      // tab — the saved-rows table under that form reads from
      // /capacity-building, not /dia-capacity-building-program.
      if (slug === 'capacity-building') {
        qc.invalidateQueries({ queryKey: ['capacity-building-report'] })
      }
      setEditingId(null)
      resetToDefaults()
    } catch (err) {
      setToast({
        severity: 'error',
        msg: err?.message || 'Could not save — please try again.',
      })
    }
  }

  const remove = async (id) => {
    try {
      await deleteM.mutateAsync(id)
      setToast({ severity: 'info', msg: 'Entry removed.' })
      if (slug === 'capacity-building') {
        qc.invalidateQueries({ queryKey: ['capacity-building-report'] })
      }
    } catch (err) {
      setToast({ severity: 'error', msg: err?.message || 'Could not delete.' })
    }
  }

  const startEdit = (row) => {
    const raw = row._raw || row
    const mod = BY_SLUG[slug]
    const formValues = mod?.fromResponse ? mod.fromResponse(raw) : raw
    // Merge in the reserved option keys so dropdowns stay populated.
    const preserved = Object.fromEntries(
      Object.entries(values).filter(([k]) => k.startsWith('_')),
    )
    setValues({ ...defaultsFor(schema), ...formValues, ...preserved })
    setEditingId(raw.id)
    setShowAllErrors(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEdit = () => {
    setEditingId(null)
    resetToDefaults()
  }

  const busy = createM.isPending || updateM.isPending

  const rows = list.data || []
  const mod = BY_SLUG[slug]

  return (
    <Box sx={{ maxWidth: 1100, mx: 'auto', pb: 10 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
        <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/gt/dia-monitoring')}>
          DIA Monitoring
        </Button>
        {rows.length > 0 && (
          <Chip
            icon={<HistoryOutlinedIcon sx={{ fontSize: 16 }} />}
            size="small"
            label={`${rows.length} record${rows.length === 1 ? '' : 's'} on file`}
            variant="outlined"
          />
        )}
      </Stack>

      <Box textAlign="center" mb={3}>
        <Chip
          label={editingId != null ? `Editing · Annexure XVI · ${sourceSheet}` : `Annexure XVI · ${sourceSheet}`}
          sx={{
            bgcolor: editingId != null ? 'warning.light' : 'primary.light',
            color: editingId != null ? 'warning.dark' : 'primary.dark',
            mb: 1.5, fontWeight: 700,
          }}
        />
        <Typography variant="h4">{title}</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5, maxWidth: 620, mx: 'auto' }}>
          {subtitle}
        </Typography>
      </Box>

      {parentSlug && parentList.isError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Could not load the {PARENT_LABEL[slug]} list from the backend. The
          selector will be empty until the parent endpoint is reachable.
        </Alert>
      )}

      {/* Bulk import — only on the two participant forms. Sits above the
          single-record form so power users can import without scrolling
          past the one-off entry controls. */}
      {IMPORT_CONFIG[slug] && (
        <BulkImportCard
          config={IMPORT_CONFIG[slug]}
          parentOptions={values[PARENT_FIELD_NAME[slug]] || []}
          onImported={() => list.refetch()}
        />
      )}

      <FormRenderer
        schema={schema}
        accent="primary"
        values={values}
        setValue={setValue}
        showAllErrors={showAllErrors}
        // When editing an existing DIA Enhancement, scope the file
        // previews back to the /files endpoint using the same
        // `(id, stage, id)` triple the upload step used. Lets the
        // FileChip click-through work for files saved earlier.
        fileScope={slug === 'dia-enhancement' && editingId != null
          ? { registrationId: editingId, stage: 'dia-enhancement', stageId: editingId }
          : null}
      />

      <Paper
        elevation={3}
        sx={{
          position: 'sticky', bottom: 16, mt: 3, p: 1.5, borderRadius: 3,
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1.5,
        }}
      >
        <Typography variant="body2" color={problems.length ? 'warning.dark' : 'success.dark'}>
          {problems.length === 0
            ? 'All required fields are filled.'
            : `${problems.length} field${problems.length === 1 ? '' : 's'} still need${problems.length === 1 ? 's' : ''} attention.`}
        </Typography>
        <Stack direction="row" spacing={1}>
          {editingId != null && (
            <Button color="inherit" onClick={cancelEdit} disabled={busy}>Cancel edit</Button>
          )}
          <Button color="inherit" onClick={resetToDefaults} disabled={busy}>Reset</Button>
          <Button
            variant="contained"
            startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
            onClick={save}
            disabled={busy}
          >
            {busy ? 'Saving…' : editingId != null ? 'Update entry' : 'Save entry'}
          </Button>
        </Stack>
      </Paper>

      {slug === 'capacity-building' ? (
        <CapacityBuildingReportSection
          mod={mod}
          onView={setViewingRow}
          onEdit={startEdit}
          onRemove={remove}
          isDeleting={deleteM.isPending}
          editingId={editingId}
        />
      ) : (
        <SavedRows
          rows={rows}
          isLoading={list.isLoading}
          isError={list.isError}
          error={list.error}
          mod={mod}
          onView={setViewingRow}
          onEdit={startEdit}
          onRemove={remove}
          isDeleting={deleteM.isPending}
          editingId={editingId}
        />
      )}

      <ViewRowDialog
        row={viewingRow}
        onClose={() => setViewingRow(null)}
      />

      <Snackbar
        open={!!toast.msg}
        autoHideDuration={5000}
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

// Which form depends on which parent-record list (for the FK selector).
const PARENT_LIST_FOR = {
  'cb-participant':             'capacity-building',
  'exposure-visit-participant': 'exposure-visit',
}
const PARENT_FIELD_NAME = {
  'cb-participant':             '_cb_events',
  'exposure-visit-participant': '_exposure_visits',
}
const PARENT_LABEL = {
  'cb-participant':             'Capacity Building Event',
  'exposure-visit-participant': 'Exposure Visit',
}

// Config for the per-slug bulk-import card. Each entry wires the two
// backend endpoints to the parent selector the form already surfaces.
const IMPORT_CONFIG = {
  'cb-participant': {
    parentLabel: 'Capacity Building Event',
    downloadTemplate: downloadCbParticipantTemplate,
    upload: importCbParticipants,
    templateHint: 'Download the Excel template, fill one row per participant, then upload.',
  },
  'exposure-visit-participant': {
    parentLabel: 'Exposure Visit',
    downloadTemplate: downloadExposureVisitParticipantTemplate,
    upload: importExposureVisitParticipants,
    templateHint: 'Download the Excel template, fill one row per participant, then upload.',
  },
}

// Which forms need which dropdown source hydrated into `values._*`.
const FORMS_NEED_IA = new Set(['capacity-building', 'exposure-visit'])
const FORMS_NEED_RO = new Set(['capacity-building', 'exposure-visit'])

// Format a user row as an autocomplete option. Backend now accepts both
// the FK id (`sidbiPocId` / `gtPocId`) and the display name
// (`pocSidbi` / `pocGt`), so we keep the id as the option value and the
// human name as the label.
function userToOption(u = {}) {
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim()
    || u.username || `User #${u.id}`
  return { value: u.id, label: name }
}

// Pull the first browser `File` object out of an Uploader value — used to
// decide whether a two-phase post-save upload is needed. Strings are
// already-persisted URLs and skip the upload step.
function firstFileObject(v) {
  const arr = Array.isArray(v) ? v : (v ? [v] : [])
  for (const item of arr) {
    if (item instanceof File) return item
  }
  return null
}

function SavedRows({ rows, isLoading, isError, error, mod, onView, onEdit, onRemove, isDeleting, editingId }) {
  if (isLoading) {
    return (
      <Box sx={{ mt: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress size={28} />
      </Box>
    )
  }
  if (isError) {
    return (
      <Alert severity="warning" sx={{ mt: 4 }}>
        Couldn’t load saved records: {error?.message || 'Backend unreachable.'}
        &nbsp;New entries will still try to save when you click Save entry.
      </Alert>
    )
  }
  if (!rows.length) return null
  return (
    <Card sx={{ mt: 4, borderRadius: 2.5 }}>
      <Box sx={{ p: 2.5, pb: 1.5 }}>
        <Typography fontWeight={700} fontSize="1rem">Recently saved · {rows.length}</Typography>
        <Typography variant="caption" color="text.secondary">
          Loaded from the backend record store. Use the view icon for full details, the pencil to edit.
        </Typography>
      </Box>
      <Divider />
      <Table size="small" sx={{ '& tbody tr:last-of-type td': { border: 0 } }}>
        <TableHead>
          <TableRow>
            <TableCell>When</TableCell>
            <TableCell>Summary</TableCell>
            <TableCell align="right">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.slice(0, 20).map((r) => {
            const raw = r._raw || r
            const isCurrent = editingId != null && String(editingId) === String(raw.id)
            return (
              <TableRow key={raw.id} hover selected={isCurrent}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Typography variant="body2">{formatWhen(raw.createdAt)}</Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="body2" sx={{
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 540,
                  }}>
                    {mod?.summary ? mod.summary(raw) : (raw.id || '—')}
                  </Typography>
                  {isCurrent && (
                    <Chip size="small" color="warning" label="Editing" sx={{ mt: 0.5 }} />
                  )}
                </TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                    <Tooltip title="View details">
                      <IconButton size="small" onClick={() => onView(r)}>
                        <VisibilityOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Edit">
                      <IconButton size="small" color="primary" onClick={() => onEdit(r)}>
                        <EditOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton size="small" color="error" onClick={() => onRemove(raw.id)} disabled={isDeleting}>
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Card>
  )
}

// Read-only view of every field in a saved row, grouped by schema section.
// Pretty-prints booleans, ISO dates, numbers and arrays; renders unknown
// values via JSON.stringify so bugs are visible rather than silent.
function ViewRowDialog({ row, onClose }) {
  const raw = row?._raw || row
  if (!raw) return null
  return (
    <Dialog open={!!raw} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>Record #{raw.id}</span>
        <IconButton size="small" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={2}>
          {flattenEntries(raw).map(([k, v]) => (
            <Grid key={k} size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: '0.06em', textTransform: 'uppercase', fontWeight: 700 }}>
                {humanKey(k)}
              </Typography>
              <Typography variant="body2" sx={{
                mt: 0.25, color: v == null || v === '' ? 'text.disabled' : 'text.primary',
                wordBreak: 'break-word', whiteSpace: 'pre-wrap',
              }}>
                {formatValue(v)}
              </Typography>
            </Grid>
          ))}
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}

function flattenEntries(obj) {
  // Hide walker-wrapper keys + the audit metadata at the bottom of every
  // DTO. Keeps the view focused on the user-entered fields.
  const HIDE = new Set(['_raw', 'isActive'])
  const META = new Set(['createdAt', 'updatedAt', 'createdBy', 'updatedBy'])
  const main = []
  const meta = []
  for (const [k, v] of Object.entries(obj)) {
    if (HIDE.has(k)) continue
    if (META.has(k)) meta.push([k, v])
    else main.push([k, v])
  }
  return [...main, ...meta]
}

function humanKey(k) {
  return k
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim()
}

function formatValue(v) {
  if (v == null || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (Array.isArray(v)) return v.length ? v.join(', ') : '—'
  if (typeof v === 'object') return JSON.stringify(v)
  const s = String(v)
  // ISO date-time → local-friendly format.
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s)
    if (!isNaN(d.getTime())) return d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  }
  return s
}

function formatWhen(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

// Bulk Excel import card — picks a parent record (CB event or Exposure
// Visit), downloads a template, uploads a filled .xlsx. Renders the
// per-row breakdown (imported / skipped / invalid) with the detail
// arrays tucked behind a disclosure so a clean import stays compact.
function BulkImportCard({ config, parentOptions, onImported }) {
  const [parent, setParent] = useState(null)
  const [downloading, setDownloading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [showDetail, setShowDetail] = useState(false)
  const fileInputRef = useRef(null)

  const parents = Array.isArray(parentOptions) ? parentOptions : []

  const download = async () => {
    setError('')
    setDownloading(true)
    try { await config.downloadTemplate() }
    catch (e) { setError(e?.message || 'Could not download template.') }
    finally { setDownloading(false) }
  }

  const pick = () => fileInputRef.current?.click()

  const onFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!parent?.value) {
      setError(`Pick a ${config.parentLabel} first.`)
      return
    }
    setError('')
    setResult(null)
    setUploading(true)
    try {
      const res = await config.upload(parent.value, file)
      setResult(res || {})
      if ((res?.importedCount || 0) > 0) onImported?.()
    } catch (e2) {
      setError(e2?.message || 'Import failed.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Card sx={{ mb: 3, borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ p: 2.5 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
          <Box>
            <Typography fontWeight={700} fontSize="1rem">Bulk import from Excel</Typography>
            <Typography variant="caption" color="text.secondary">
              {config.templateHint}
            </Typography>
          </Box>
          <Chip size="small" variant="outlined" label=".xlsx" />
        </Stack>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
          <Autocomplete
            size="small"
            options={parents}
            getOptionLabel={(o) => (typeof o === 'string' ? o : (o?.label ?? ''))}
            isOptionEqualToValue={(o, v) => String(o?.value) === String(v?.value)}
            value={parent}
            onChange={(_e, v) => setParent(v)}
            sx={{ flex: 1, minWidth: 260 }}
            renderInput={(params) => (
              // No asterisk — this is a prerequisite for the Upload
              // button, not a required form field. The inline
              // "Needed before you can upload" hint lives OUTSIDE the
              // row (see the Typography below the Stack) so an injected
              // helperText doesn't stretch the input's box and push the
              // Template / Upload buttons visually below the baseline.
              <TextField
                {...params}
                label={config.parentLabel}
                placeholder="Pick one to enable upload"
              />
            )}
            renderOption={(props, o) => (<li {...props} key={String(o.value)}>{o.label}</li>)}
          />
          <Button
            variant="outlined"
            startIcon={downloading ? <CircularProgress size={14} /> : <DownloadOutlinedIcon />}
            onClick={download}
            disabled={downloading}
          >
            {downloading ? 'Downloading…' : 'Template'}
          </Button>
          <Button
            variant="contained"
            startIcon={uploading ? <CircularProgress size={14} color="inherit" /> : <UploadFileOutlinedIcon />}
            onClick={pick}
            disabled={uploading || !parent?.value}
          >
            {uploading ? 'Importing…' : 'Upload Excel'}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={onFile}
          />
        </Stack>
        {!parent?.value && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75, pl: 0.25 }}>
            Pick a {config.parentLabel.toLowerCase()} first to enable the upload.
          </Typography>
        )}

        {error && (
          <Alert severity="error" sx={{ mt: 2 }} onClose={() => setError('')}>
            {error}
          </Alert>
        )}

        {result && (
          <Box sx={{ mt: 2 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap">
              <Chip size="small" color="primary" label={`Total ${result.totalRecords ?? 0}`} />
              <Chip size="small" color="success" label={`Imported ${result.importedCount ?? 0}`} />
              <Chip size="small" color="warning" label={`Skipped ${result.skippedCount ?? 0}`} variant="outlined" />
              <Chip size="small" color="error"   label={`Invalid ${result.invalidCount ?? 0}`} variant="outlined" />
              {(result.skippedCount > 0 || result.invalidCount > 0) && (
                <Button size="small" onClick={() => setShowDetail((s) => !s)}>
                  {showDetail ? 'Hide details' : 'Show details'}
                </Button>
              )}
            </Stack>
            {showDetail && (
              <Box sx={{ mt: 1.5 }}>
                {result.skipped?.length > 0 && (
                  <DetailList title="Skipped" rows={result.skipped} color="warning.dark" />
                )}
                {result.invalid?.length > 0 && (
                  <DetailList title="Invalid" rows={result.invalid} color="error.dark" />
                )}
              </Box>
            )}
          </Box>
        )}
      </Box>
    </Card>
  )
}

function DetailList({ title, rows, color }) {
  return (
    <Box sx={{ mt: 1 }}>
      <Typography variant="caption" fontWeight={700} sx={{ color, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        {title} ({rows.length})
      </Typography>
      <Box component="ul" sx={{ m: 0, pl: 2.5, mt: 0.5 }}>
        {rows.slice(0, 25).map((r, i) => (
          <Typography key={i} component="li" variant="body2" sx={{ color: 'text.secondary' }}>
            {typeof r === 'string' ? r : JSON.stringify(r)}
          </Typography>
        ))}
        {rows.length > 25 && (
          <Typography variant="caption" color="text.secondary">
            …and {rows.length - 25} more
          </Typography>
        )}
      </Box>
    </Box>
  )
}

// ── CapacityBuildingReportSection ──────────────────────────────────────────
// Reads from the consolidated `GET /capacity-building` report instead of
// the single-controller CRUD list. Richer columns (RO, IA, nature, type,
// theme) but Edit / Delete still route through the source controller via
// `sourceId`. Rows whose `source` isn't recognised get a View-only action
// set, so the table stays safe when the backend adds new sources later.
function CapacityBuildingReportSection({ mod, onView, onEdit, onRemove, isDeleting, editingId }) {
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [source, setSource] = useState('')
  const [loadingEditId, setLoadingEditId] = useState(null)

  const filters = useMemo(() => {
    const f = {}
    if (fromDate) f.fromDate = fromDate
    if (toDate)   f.toDate   = toDate
    if (source)   f.source   = source
    return f
  }, [fromDate, toDate, source])

  const report = useCapacityBuildingReport(filters)
  const rows = report.data || []
  const sources = useMemo(() => {
    const s = new Set()
    for (const r of rows) if (r.source) s.add(r.source)
    return Array.from(s).sort()
  }, [rows])

  const clearFilters = () => { setFromDate(''); setToDate(''); setSource('') }
  const hasFilters = !!(fromDate || toDate || source)

  const editReportRow = async (row) => {
    // The report row's shape doesn't match the CRUD DTO, so we re-fetch
    // the canonical record via /dia-capacity-building-program/{sourceId}
    // and hand that to startEdit — keeping a single edit code path.
    const sourceId = row.sourceId
    if (!sourceId) return
    setLoadingEditId(sourceId)
    try {
      const dto = await mod.get(sourceId)
      // apiFetch decrypts the walker response; dto is the row with `.id`.
      onEdit({ _raw: dto })
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('Edit fetch failed:', err)
    } finally {
      setLoadingEditId(null)
    }
  }

  return (
    <Card sx={{ mt: 4, borderRadius: 2.5 }}>
      <Box sx={{ p: 2.5, pb: 1.5 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
          <Box>
            <Typography fontWeight={700} fontSize="1rem">
              Recently saved · {report.isLoading ? '…' : rows.length}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Consolidated from the backend Capacity Building report.
            </Typography>
          </Box>
          {hasFilters && (
            <Button size="small" onClick={clearFilters}>Clear filters</Button>
          )}
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
          <TextField
            label="From date" type="date" size="small"
            InputLabelProps={{ shrink: true }}
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            sx={{ minWidth: 160 }}
          />
          <TextField
            label="To date" type="date" size="small"
            InputLabelProps={{ shrink: true }}
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            sx={{ minWidth: 160 }}
          />
          <TextField
            label="Source" select size="small"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value=""><em>All sources</em></MenuItem>
            {sources.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </TextField>
        </Stack>
      </Box>
      <Divider />
      {report.isLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress size={28} />
        </Box>
      ) : report.isError ? (
        <Alert severity="warning" sx={{ m: 2 }}>
          Couldn’t load the Capacity Building report:{' '}
          {report.error?.message || 'Backend unreachable.'}
        </Alert>
      ) : rows.length === 0 ? (
        <Box sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            {hasFilters ? 'No records match the current filters.' : 'No records yet.'}
          </Typography>
        </Box>
      ) : (
        <Table size="small" sx={{ '& tbody tr:last-of-type td': { border: 0 } }}>
          <TableHead>
            <TableRow>
              <TableCell>When</TableCell>
              <TableCell>Event</TableCell>
              <TableCell>IA / RO</TableCell>
              <TableCell>Type · Nature</TableCell>
              <TableCell align="right">Attendees</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.slice(0, 50).map((r) => {
              const key = `${r.source}-${r.sourceId}`
              const isCurrent = editingId != null && String(editingId) === String(r.sourceId) && r.source === 'EVENT'
              const canEditDelete = r.source === 'EVENT'
              return (
                <TableRow key={key} hover selected={isCurrent}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography variant="body2">{formatDateOnly(r.eventDate)}</Typography>
                    {r.source && (
                      <Chip size="small" variant="outlined" label={r.source} sx={{ mt: 0.5, height: 18, fontSize: 10 }} />
                    )}
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600} sx={{
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 320,
                    }}>
                      {r.eventName || '—'}
                    </Typography>
                    {r.theme && (
                      <Typography variant="caption" color="text.secondary">{r.theme}</Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{r.industryAssociationName || '—'}</Typography>
                    <Typography variant="caption" color="text.secondary">{r.nameOfRo || '—'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{r.eventType || '—'}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {[r.nature, r.duration].filter(Boolean).join(' · ') || '—'}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography variant="body2">{r.attendees ?? '—'}</Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <Tooltip title="View details">
                        <IconButton size="small" onClick={() => onView(r)}>
                          <VisibilityOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {canEditDelete ? (
                        <>
                          <Tooltip title="Edit">
                            <IconButton
                              size="small"
                              color="primary"
                              onClick={() => editReportRow(r)}
                              disabled={loadingEditId === r.sourceId}
                            >
                              {loadingEditId === r.sourceId
                                ? <CircularProgress size={14} />
                                : <EditOutlinedIcon fontSize="small" />}
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete">
                            <IconButton
                              size="small" color="error"
                              onClick={() => onRemove(r.sourceId)}
                              disabled={isDeleting}
                            >
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </>
                      ) : (
                        <Tooltip title={`Source "${r.source}" — view only here, edit in its own section.`}>
                          <span>
                            <IconButton size="small" disabled><EditOutlinedIcon fontSize="small" /></IconButton>
                          </span>
                        </Tooltip>
                      )}
                    </Stack>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {rows.length > 50 && (
        <Box sx={{ p: 2, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" color="text.secondary">
            Showing the first 50 of {rows.length}. Narrow the date range or source to see the rest.
          </Typography>
        </Box>
      )}
    </Card>
  )
}

function formatDateOnly(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}
