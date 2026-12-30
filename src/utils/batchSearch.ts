import type { BatchCheck, Item, StockBatch } from '@/types';
import { hitTokens, queryTokens, tokenHits } from '@/utils/search';

/** Query se mili ek batch/godown line */
export interface BatchHit {
  batch: string;
  location: string;
  qty: number;
  /** 2 = batch code match, 1 = godown match */
  score: number;
}

export interface ItemSearchRow {
  itemId: number;
  itemName: string;
  tallyQty: number;
  batches: number;
  godowns: number;
  matched: number;
  changed: number;
  nameHit: boolean;
  /** matched batch / godown lines (max 3) */
  hits: BatchHit[];
  hitCount: number;
}

/**
 * Item code / naam / batch code / godown — sabse ek hi search.
 * Batch ya godown match hone par us line ka batch + godown + qty bhi wapas aata hai,
 * taaki list se seedha usi batch par jump ho sake.
 */
export function searchItems(
  query: string,
  items: Item[],
  batches: StockBatch[],
  checks: BatchCheck[]
): ItemSearchRow[] {
  if (!query.trim()) return [];

  const nameOf = new Map<number, string>();
  for (const it of items) if (it.id != null) nameOf.set(it.id, it.name);

  const byItem = new Map<number, ItemSearchRow>();
  for (const b of batches) {
    const name = nameOf.get(b.itemId) ?? b.itemName;
    // token batch me, ya godown me, ya dono me bant sakte hain ("MR-061 W1")
    const codeHit = queryTokens(query).some(tok => tokenHits([b.batch, b.location], tok));
    const batchHit = queryTokens(query).some(tok => tokenHits([b.batch], tok));
    const nameHit = hitTokens([name], query) || (b.itemName !== name && hitTokens([b.itemName], query));
    if (!hitTokens([name, b.batch, b.location], query)) continue;

    const row = byItem.get(b.itemId) ?? {
      itemId: b.itemId,
      itemName: name,
      tallyQty: 0,
      batches: 0,
      godowns: 0,
      matched: 0,
      changed: 0,
      nameHit: false,
      hits: [],
      hitCount: 0,
    };
    row.tallyQty += b.qty;
    row.batches += 1;
    row.nameHit = row.nameHit || nameHit;
    if (codeHit) {
      row.hits.push({ batch: b.batch, location: b.location, qty: b.qty, score: batchHit ? 2 : 1 });
      row.hitCount += 1;
    }
    byItem.set(b.itemId, row);
  }

  // plain import: batch rows nahi, sirf naam se match
  for (const it of items) {
    if (it.id == null || byItem.has(it.id)) continue;
    if (!hitTokens([it.name], query)) continue;
    byItem.set(it.id, {
      itemId: it.id,
      itemName: it.name,
      tallyQty: it.systemQty,
      batches: 0,
      godowns: 0,
      matched: 0,
      changed: 0,
      nameHit: true,
      hits: [],
      hitCount: 0,
    });
  }

  const locs = new Map<number, Set<string>>();
  for (const b of batches) {
    if (!byItem.has(b.itemId)) continue;
    const set = locs.get(b.itemId) ?? new Set<string>();
    if (b.location) set.add(b.location);
    locs.set(b.itemId, set);
  }
  for (const c of checks) {
    const row = byItem.get(c.itemId);
    if (!row) continue;
    if (c.status === 'matched') row.matched += 1;
    else row.changed += 1;
  }
  for (const [id, row] of byItem) {
    row.godowns = locs.get(id)?.size ?? 0;
    row.hits = row.hits.sort((a, b) => b.score - a.score || a.batch.localeCompare(b.batch)).slice(0, 3);
  }

  return [...byItem.values()].sort((a, b) => {
    const ah = a.hits.length > 0 ? 0 : 1;
    const bh = b.hits.length > 0 ? 0 : 1;
    if (ah !== bh) return ah - bh;
    const as = a.hits[0]?.score ?? 0;
    const bs = b.hits[0]?.score ?? 0;
    if (as !== bs) return bs - as;
    return a.itemName.localeCompare(b.itemName);
  });
}

/** Us exact batch line ka URL (item page usi line par highlight karke khulta hai) */
export function batchUrl(itemId: number, hit?: { batch: string; location: string }): string {
  return hit
    ? `/verify/item/${itemId}?b=${encodeURIComponent(hit.batch)}&loc=${encodeURIComponent(hit.location)}`
    : `/verify/item/${itemId}`;
}
