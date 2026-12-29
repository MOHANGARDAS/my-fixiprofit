import type { BatchCheck, Item } from '@/types';

/**
 * Physical qty ka hisaab sirf batch lines se banta hai.
 * Overall qty kabhi alag se edit nahi hoti:
 *   physical = Tally total + (har batch ka physical delta)
 * Ek batch me 2 kam kiya aur dusri jagah 2 nahi mila -> overall 2 SHORT.
 */
export function lineDelta(c: BatchCheck): number {
  if (c.isNew) return c.newQty ?? 0;
  if (c.status !== 'changed' || !c.qtyChanged) return 0;
  return (c.newQty ?? c.tallyQty) - c.tallyQty;
}

export type BalanceStatus = 'matched' | 'short' | 'excess';

export interface ItemBalance {
  tally: number;
  physical: number;
  /** physical - tally. negative = short, positive = excess */
  diff: number;
  short: number;
  excess: number;
  status: BalanceStatus;
  changedLines: number;
  newLines: number;
  checkedLines: number;
}

/** Kisi ek item ka Tally vs Physical balance */
export function balanceOf(tallyQty: number, checks: BatchCheck[]): ItemBalance {
  let delta = 0;
  let changedLines = 0;
  let newLines = 0;
  let checkedLines = 0;

  for (const c of checks) {
    if (c.isNew) newLines++;
    else checkedLines++;
    if (c.status === 'changed') changedLines++;
    delta += lineDelta(c);
  }

  const physical = round2(tallyQty + delta);
  const diff = round2(physical - tallyQty);

  return {
    tally: round2(tallyQty),
    physical,
    diff,
    short: diff < 0 ? round2(Math.abs(diff)) : 0,
    excess: diff > 0 ? diff : 0,
    status: diff === 0 ? 'matched' : diff < 0 ? 'short' : 'excess',
    changedLines,
    newLines,
    checkedLines,
  };
}

/** Poori company ka net short / excess (sirf jinke batch data hai) */
export function overallBalance(items: Item[], checks: BatchCheck[]) {
  const byItem = new Map<number, BatchCheck[]>();
  for (const c of checks) {
    const list = byItem.get(c.itemId) ?? [];
    list.push(c);
    byItem.set(c.itemId, list);
  }

  let tally = 0;
  let physical = 0;
  let short = 0;
  let excess = 0;
  let shortItems = 0;
  let excessItems = 0;
  const perItem: { itemId: number; name: string; balance: ItemBalance }[] = [];

  for (const item of items) {
    if (item.id == null) continue;
    const list = byItem.get(item.id) ?? [];
    if (list.length === 0) continue;
    const b = balanceOf(item.systemQty || 0, list);
    tally += b.tally;
    physical += b.physical;
    if (b.status === 'short') {
      short += b.short;
      shortItems++;
    } else if (b.status === 'excess') {
      excess += b.excess;
      excessItems++;
    }
    if (b.status !== 'matched') perItem.push({ itemId: item.id, name: item.name, balance: b });
  }

  const diff = round2(physical - tally);
  return {
    tally: round2(tally),
    physical: round2(physical),
    diff,
    short: round2(short),
    excess: round2(excess),
    shortItems,
    excessItems,
    status: (diff === 0 ? 'matched' : diff < 0 ? 'short' : 'excess') as BalanceStatus,
    perItem: perItem.sort((a, b) => a.balance.diff - b.balance.diff),
  };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
