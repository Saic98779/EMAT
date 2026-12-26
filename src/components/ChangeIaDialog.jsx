import { useMemo, useState } from 'react'
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, InputAdornment,
  List, ListSubheader, ListItemButton, ListItemText, Radio, Alert, Typography, Box,
  CircularProgress,
} from '@mui/material'
import SearchIcon from '@mui/icons-material/Search'
import { useBseEligibleIAs } from './useBseEligibleIAs'
import { useReassignBseIa } from '../queries'

// Move a BSE to a different Industry Association via
// PATCH /bse-recommendations/{id}/ia. One IA per BSE for now — the backend
// has no multi-IA mapping yet. IAs are grouped by state with a search box.
//
// The backend resets IA Mapped / IA Selected on the BSE, so the agency stops
// seeing it until HO Maker maps it again for the new IA.
export default function ChangeIaDialog({ open, onClose, bseId, currentIaId, currentIaName, onChanged }) {
  const { data: ias, query } = useBseEligibleIAs({ enabled: open })
  const reassign = useReassignBseIa()
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState(null)
  const [error, setError] = useState('')

  // Eligible IAs minus the current one, filtered by search, grouped by state.
  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    const byState = new Map()
    for (const ia of ias) {
      if (String(ia.id) === String(currentIaId)) continue
      if (term && ![ia.name, ia.state, ia.district].some((f) => (f || '').toLowerCase().includes(term))) continue
      const state = ia.state || 'State not set'
      if (!byState.has(state)) byState.set(state, [])
      byState.get(state).push(ia)
    }
    return [...byState.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([state, rows]) => [state, rows.sort((a, b) => a.name.localeCompare(b.name))])
  }, [ias, q, currentIaId])

  const pickedIa = ias.find((ia) => String(ia.id) === String(picked))

  const close = () => {
    if (reassign.isPending) return
    setQ(''); setPicked(null); setError('')
    onClose()
  }

  const confirm = async () => {
    if (!pickedIa) { setError('Pick the new Industry Association.'); return }
    setError('')
    try {
      await reassign.mutateAsync({ id: bseId, registrationId: pickedIa.id })
      onChanged?.(pickedIa)
      setQ(''); setPicked(null)
      onClose()
    } catch (err) {
      setError(err?.message || 'Could not change the Industry Association.')
    }
  }

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle>Change Industry Association</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Currently linked to <strong>{currentIaName || '—'}</strong>.
        </Typography>
        <Alert severity="warning" sx={{ mb: 2 }}>
          Changing the IA resets IA Mapped and IA Selected for this BSE. The manpower agency
          won&apos;t see the BSE until it is mapped again for the new IA.
        </Alert>
        <TextField
          fullWidth size="small" placeholder="Search IA, state or district…"
          value={q} onChange={(e) => setQ(e.target.value)}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
          sx={{ mb: 1 }}
        />
        <Box sx={{ maxHeight: 360, overflowY: 'auto', border: 1, borderColor: 'divider', borderRadius: 1 }}>
          {query.isLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress size={24} /></Box>
          ) : groups.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
              {q ? 'No IAs match your search.' : 'No other eligible IAs found.'}
            </Typography>
          ) : (
            <List dense disablePadding>
              {groups.map(([state, rows]) => (
                <li key={state}>
                  <ul style={{ padding: 0 }}>
                    <ListSubheader sx={{ lineHeight: '32px', fontWeight: 700, bgcolor: 'grey.100' }}>
                      {state} ({rows.length})
                    </ListSubheader>
                    {rows.map((ia) => (
                      <ListItemButton
                        key={ia.id}
                        selected={String(picked) === String(ia.id)}
                        onClick={() => { setPicked(ia.id); setError('') }}
                      >
                        <Radio size="small" checked={String(picked) === String(ia.id)} tabIndex={-1} sx={{ p: 0.5, mr: 1 }} />
                        <ListItemText primary={ia.name} secondary={ia.district || null} />
                      </ListItemButton>
                    ))}
                  </ul>
                </li>
              ))}
            </List>
          )}
        </Box>
        {error && <Typography sx={{ mt: 1.5, fontSize: 13, color: 'error.main' }}>{error}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={reassign.isPending}>Cancel</Button>
        <Button
          variant="contained" onClick={confirm}
          disabled={!pickedIa || reassign.isPending}
          startIcon={reassign.isPending ? <CircularProgress size={14} color="inherit" /> : null}
        >
          {pickedIa ? `Move to ${pickedIa.name}` : 'Change IA'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
