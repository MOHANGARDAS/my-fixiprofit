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

/** '2026-12-30' -> '30-12-2026' (JV register ka date format) */
export function toDmy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}-${m}-${y}` : iso;
}
