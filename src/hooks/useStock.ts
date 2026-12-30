import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/database/db';
import { hitTokens } from '@/utils/search';
import type { Item, CountSession, CountEntry, StockAdjustment, TallyImportRecord, StockBatch, BatchCheck } from '@/types';

export function useItems(group?: string) {
  return useLiveQuery(async () => {
    const items: Item[] = await db.items.toArray();
    const scoped = group ? items.filter(i => i.group === group) : items;
    return scoped.sort((a, b) => a.name.localeCompare(b.name));
  }, [group], []);
}

export function useGroups(): string[] {
  const groups = useLiveQuery(async () => {
    const items = await db.items.toArray();
    return Array.from(new Set(items.map(i => i.group).filter(Boolean) as string[])).sort();
  }, []);
  return groups ?? [];
}

export function useItem(id: number | undefined): Item | undefined {
  return useLiveQuery(() => (id != null ? db.items.get(id) : undefined), [id]);
}

export function useStats() {
  return useLiveQuery(async () => {
    const items = await db.items.toArray();
    const lastImport = await db.tallyImports.orderBy('importedAt').reverse().first();
    let totalQty = 0;
    for (const i of items) totalQty += i.systemQty || 0;
    return {
      totalItems: items.length,
      totalQty,
      lastImport: lastImport ?? null,
      hasData: items.length > 0,
    };
  }, [], { totalItems: 0, totalQty: 0, lastImport: null as TallyImportRecord | null, hasData: false });
}

export function useSessions(): CountSession[] {
  return useLiveQuery(
    () => db.sessions.orderBy('startedAt').reverse().toArray(),
    [], 
  ) ?? [];
}

export function useSession(id: number | undefined): CountSession | undefined {
  return useLiveQuery(() => (id != null ? db.sessions.get(id) : undefined), [id]);
}

/** Session entries + pending items (items not yet counted) */
export function useSessionData(sessionId: number | undefined) {
  return useLiveQuery(async () => {
    if (sessionId == null) return { entries: [] as CountEntry[], pending: [] as Item[] };
    const session = await db.sessions.get(sessionId);
    if (!session) return { entries: [] as CountEntry[], pending: [] as Item[] };

    const entries = await db.countEntries.where('sessionId').equals(sessionId).toArray();
    entries.sort((a, b) => a.itemName.localeCompare(b.itemName));
    const countedIds = new Set(entries.map(e => e.itemId));

    let items: Item[] = session.scopeGroup
      ? await db.items.where('group').equals(session.scopeGroup).toArray()
      : await db.items.toArray();

    const pending = items
      .filter(i => !countedIds.has(i.id!))
      .sort((a, b) => a.name.localeCompare(b.name));

    return { entries, pending, session };
  }, [sessionId], { entries: [] as CountEntry[], pending: [] as Item[], session: undefined as CountSession | undefined });
}

export function useAdjustments(): StockAdjustment[] {
  return useLiveQuery(() => db.adjustments.orderBy('appliedAt').reverse().toArray(), []) ?? [];
}

export function useImportHistory(): TallyImportRecord[] {
  return useLiveQuery(() => db.tallyImports.orderBy('importedAt').reverse().toArray(), []) ?? [];
}

export interface BatchHitLine { itemId: number; batch: string; location: string; qty: number }

/** Stock list search ke liye: query se match hone wali batch / godown lines */
export function useBatchHits(query: string): BatchHitLine[] {
  const q = query.trim();
  return useLiveQuery(async () => {
    if (q.length < 2) return [] as BatchHitLine[];
    const rows = await db.stockBatches.toArray();
    const hits: BatchHitLine[] = [];
    for (const r of rows) {
      if (!hitTokens([r.batch, r.location], q)) continue;
      hits.push({ itemId: r.itemId, batch: r.batch, location: r.location, qty: r.qty });
      if (hits.length >= 400) break;
    }
    return hits;
  }, [q], [] as BatchHitLine[]) ?? [];
}

/** All batch/location rows (Tally mirror) - used by the verification search page */
export function useAllBatches(): StockBatch[] {
  return useLiveQuery(() => db.stockBatches.toArray(), []) ?? [];
}

/** Tally batch/location lines of a single item */
export function useItemBatches(itemId: number | undefined): StockBatch[] {
  return useLiveQuery(
    async () => {
      if (itemId == null) return [];
      const rows = await db.stockBatches.where('itemId').equals(itemId).toArray();
      return rows.sort((a, b) => a.batch.localeCompare(b.batch) || a.location.localeCompare(b.location));
    },
    [itemId],
    [] as StockBatch[]
  ) ?? [];
}

/** Physical verification rows of a single item (keyed by StockBatch.id) */
export function useItemChecks(itemId: number | undefined): BatchCheck[] {
  return useLiveQuery(
    async () => {
      if (itemId == null) return [];
      return db.batchChecks.where('itemId').equals(itemId).toArray();
    },
    [itemId],
    [] as BatchCheck[]
  ) ?? [];
}

/** Every verification row (used by the JV register + home counters) */
export function useAllChecks(): BatchCheck[] {
  return useLiveQuery(() => db.batchChecks.toArray(), [], [] as BatchCheck[]) ?? [];
}

/** Only the physical differences -> the JV register rows */
export function useJvChecks(): BatchCheck[] {
  return useLiveQuery(
    async () => {
      const rows = await db.batchChecks.where('status').equals('changed').toArray();
      return rows.sort((a, b) => b.checkedAt.localeCompare(a.checkedAt));
    },
    [],
    [] as BatchCheck[]
  ) ?? [];
}
