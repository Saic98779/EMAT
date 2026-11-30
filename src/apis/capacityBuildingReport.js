import { apiFetch } from '../api'

// Backend consolidated "Capacity Building" report (2026-11-28). Aggregates
// every CB touch-point across sources — currently `/dia-capacity-building-program`
// (source: "EVENT") — and resolves master-table joins (RO name, IA name)
// into display strings. Used as the saved-rows table under the CB Program
// form so users see richer columns than the single CRUD endpoint returns.
//
//   GET /capacity-building?fromDate=&toDate=&source=
//
// Response row shape (CapacityBuildingResponse):
//   { source, sourceId, sn, nameOfRo, industryAssociationName,
//     forIaMembersOrBses, eventName, eventDate, eventEndDate,
//     durationMinutes, duration, nature, eventType, theme, description,
//     partOfDia, costIntervention, iaContribution, costBreakup,
//     trainerOrBdsProvider, attendees, trainingReportPrepared,
//     feedbackFormShared, uploadedOnDiaPortal, state, district }
//
// `sourceId` is the primary key on the source table — use it for Edit /
// Delete actions, routed to the matching controller (e.g.
// /dia-capacity-building-program/{sourceId}).

export function getCapacityBuildingReport({ fromDate, toDate, source, signal } = {}) {
  const q = new URLSearchParams()
  if (fromDate) q.set('fromDate', fromDate)
  if (toDate)   q.set('toDate',   toDate)
  if (source)   q.set('source',   source)
  const qs = q.toString()
  return apiFetch(`/capacity-building${qs ? '?' + qs : ''}`, { signal })
}

export function unwrapList(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.content)) return data.content
  if (Array.isArray(data?.items)) return data.items
  return []
}

// GET /capacity-building/event-names (2026-11-30) — returns a deduped
// array of event name strings across every source the backend
// aggregates. Used as the dropdown source on the CB Participant form —
// the backend swapped the participant POST from `eventId: int` to
// `eventName: string` on the same day, so no FK lookup is needed.
export function getCapacityBuildingEventNames({ signal } = {}) {
  return apiFetch('/capacity-building/event-names', { signal })
}

// A short row summary for the saved-rows table. Keeps the one-liner
// consistent with what users see on other DIA monitoring tabs.
export function summariseReportRow(r = {}) {
  return [r.eventName, r.industryAssociationName || r.nameOfRo, r.eventDate?.slice?.(0, 10)]
    .filter(Boolean).join(' · ')
}
