// The backend returns a note's invoices in no fixed order, so "Invoice #1"
// could be a different one at each desk. Oldest first, then by number.
export function withSortedInvoices(dto) {
  if (!Array.isArray(dto?.invoices) || dto.invoices.length < 2) return dto
  const key = (r) => `${r?.invoiceDate || ''}|${r?.invoiceNumber || ''}`
  return { ...dto, invoices: [...dto.invoices].sort((a, b) => key(a).localeCompare(key(b))) }
}
