export function formatQty(qty: number): string {
  if (!Number.isFinite(qty)) return '0';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(qty);
}

export function formatDateTime(dateStr?: string): string {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '-';
  }
}
