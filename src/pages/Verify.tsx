import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search, X, MapPin, Package, Upload, ChevronRight, Sigma, Layers, Check, FileSpreadsheet,
} from 'lucide-react';
import { useAllBatches, useAllChecks, useItems, useStats } from '@/hooks/useStock';
import { nameKeyOf } from '@/database/db';
import { formatQty, formatDateTime } from '@/utils/dateUtils';

interface ResultRow {
  itemId: number;
  itemName: string;
  tallyQty: number;
  batches: number;
  godowns: number;
  matched: number;
  changed: number;
  /** batch rows that matched the typed code */
  codeHits: number;
}

export function Verify() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const batches = useAllBatches();
  const checks = useAllChecks();
  const items = useItems();
  const stats = useStats();

  // keep ?q= in the URL so the back button restores the search
  useEffect(() => {
    const current = params.get('q') ?? '';
    if (query === current) return;
    const next = new URLSearchParams(params);
    if (query) next.set('q', query);
    else next.delete('q');
    setParams(next, { replace: true });
  }, [query, params, setParams]);

  const q = nameKeyOf(query);
  const hasQuery = q.length > 0;
  const hasBatchData = batches.length > 0;

  const results: ResultRow[] = useMemo(() => {
    if (!hasQuery) return [];
    const itemName = new Map<number, string>();
    for (const it of items) if (it.id != null) itemName.set(it.id, it.name);

    const byItem = new Map<number, ResultRow>();
    for (const b of batches) {
      const batchHit = b.batch.toLowerCase().includes(q);
      const itemHit = b.itemName.toLowerCase().includes(q) || (itemName.get(b.itemId) ?? '').toLowerCase().includes(q);
      if (!batchHit && !itemHit) continue;
      const row = byItem.get(b.itemId) ?? {
        itemId: b.itemId,
        itemName: itemName.get(b.itemId) ?? b.itemName,
        tallyQty: 0,
        batches: 0,
        godowns: 0,
        matched: 0,
        changed: 0,
        codeHits: 0,
      };
      row.tallyQty += b.qty;
      row.batches += 1;
      if (batchHit) row.codeHits += 1;
      byItem.set(b.itemId, row);
    }

    // items that only match by name and have no batch rows (plain import)
    for (const it of items) {
      if (it.id == null || byItem.has(it.id)) continue;
      if (!it.nameKey.includes(q)) continue;
      byItem.set(it.id, {
        itemId: it.id,
        itemName: it.name,
        tallyQty: it.systemQty,
        batches: 0,
        godowns: 0,
        matched: 0,
        changed: 0,
        codeHits: 0,
      });
    }

    // fill godown counts + verification counters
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
    for (const [id, row] of byItem) row.godowns = locs.get(id)?.size ?? 0;

    return [...byItem.values()].sort((a, b) => {
      const ah = a.codeHits > 0 ? 0 : 1;
      const bh = b.codeHits > 0 ? 0 : 1;
      if (ah !== bh) return ah - bh;
      return a.itemName.localeCompare(b.itemName);
    });
  }, [batches, checks, hasQuery, items, q]);

  const totals = useMemo(
    () => ({
      items: results.length,
      batches: results.reduce((s, r) => s + r.batches, 0),
      qty: results.reduce((s, r) => s + r.tallyQty, 0),
    }),
    [results]
  );

  const topGodowns = useMemo(() => {
    if (hasQuery || !hasBatchData) return [];
    const map = new Map<string, number>();
    for (const b of batches) {
      if (!b.location) continue;
      map.set(b.location, (map.get(b.location) ?? 0) + b.qty);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([location, qty]) => ({ location, qty }));
  }, [batches, hasQuery, hasBatchData]);

  const changedTotal = checks.filter(c => c.status === 'changed').length;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="max-w-3xl">
      {/* Search */}
      <div className="sticky top-14 z-30 -mx-4 px-4 py-3 glass border-b border-dark-700/60">
        <div className="relative">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-500" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Item code / batch / godown search karein..."
            autoFocus
            className="input-field pl-10 pr-10 h-12 text-[15px]"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label="Clear"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded-lg text-dark-400 hover:text-white hover:bg-dark-700"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {hasQuery && results.length > 0 && (
          <div className="flex items-center gap-1.5 mt-2.5 animate-fadeIn">
            <span className="chip chip-muted"><Layers size={10} /> {totals.items} items</span>
            <span className="chip chip-muted">{totals.batches} batches</span>
            <span className="chip chip-accent ml-auto"><Sigma size={10} /> {formatQty(totals.qty)}</span>
          </div>
        )}
      </div>

      <div className="space-y-2.5 pt-3 pb-4">
        {hasBatchData && (
          <div className="flex items-center justify-between px-1">
            <p className="text-2xs text-dark-500">
              Tally book stock · batch-wise
              {stats.lastImport ? ` · ${formatDateTime(stats.lastImport.importedAt)}` : ''}
            </p>
            <button
              onClick={() => navigate('/jv')}
              className="inline-flex items-center gap-1 text-2xs font-semibold text-primary-300 hover:text-primary-200"
            >
              <FileSpreadsheet size={11} /> JV {changedTotal > 0 ? `(${changedTotal})` : ''}
            </button>
          </div>
        )}

        {/* Empty query */}
        {!hasQuery && (
          <>
            {!hasBatchData ? (
              <div className="card">
                <div className="empty-state">
                  <div className="empty-icon"><Upload size={24} /></div>
                  <div>
                    <p className="text-sm font-semibold text-white">Pehle stock import karein</p>
                    <p className="text-xs text-dark-400 mt-1.5 max-w-xs mx-auto leading-relaxed">
                      Settings → Tally Import se Excel / CSV import karein. Uske baad batch-level verification kaam karegi.
                    </p>
                  </div>
                  <button onClick={() => navigate('/settings')} className="btn-primary btn-sm">
                    Settings kholein
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="card !p-3.5">
                  <p className="text-[13px] font-semibold text-white">Kaise search karein</p>
                  <div className="mt-2 space-y-1.5">
                    <p className="text-2xs text-dark-400 flex items-center gap-1.5">
                      <Package size={11} className="text-primary-300" /> Item code ya naam — poora batch list khulega
                    </p>
                    <p className="text-2xs text-dark-400 flex items-center gap-1.5">
                      <MapPin size={11} className="text-primary-300" /> Batch code — uska item seedha khulega
                    </p>
                    <p className="text-2xs text-dark-400 flex items-center gap-1.5">
                      <Check size={11} className="text-primary-300" /> Item par tap → batch-level verification
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between px-1">
                  <h3 className="label-xs">Top godowns</h3>
                  <span className="text-2xs text-dark-500">tap to search</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {topGodowns.map(g => (
                    <button
                      key={g.location}
                      onClick={() => setQuery(g.location)}
                      className="card card-hover !p-3 text-left"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <MapPin size={12} className="text-primary-400 shrink-0" />
                        <p className="text-xs font-semibold text-white truncate font-mono">{g.location}</p>
                      </div>
                      <p className="text-2xs text-dark-500 mt-1.5">
                        <span className="num text-dark-300">{formatQty(g.qty)}</span> qty
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* No results */}
        {hasQuery && results.length === 0 && (
          <div className="card">
            <div className="empty-state !py-8">
              <div className="empty-icon"><Search size={22} /></div>
              <div>
                <p className="text-sm font-semibold text-dark-200">"{query}" ke liye kuch nahi mila</p>
                <p className="text-2xs text-dark-500 mt-1.5">
                  Item ka code/naam, batch code (MR-061) ya godown (W1-D9) try karein
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Results -> tap opens that specific item */}
        {results.map(r => {
          const verified = r.matched + r.changed;
          return (
            <button
              key={r.itemId}
              onClick={() => navigate(`/verify/item/${r.itemId}`)}
              className="card card-hover w-full text-left !py-3"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg grid place-items-center bg-primary-500/10 border border-primary-500/20 shrink-0">
                  <Package size={15} className="text-primary-300" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-semibold text-white truncate">{r.itemName}</p>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                    <span className="chip chip-muted">{r.batches} batches</span>
                    {r.godowns > 0 && <span className="chip chip-muted"><MapPin size={9} /> {r.godowns}</span>}
                    {r.codeHits > 0 && <span className="chip chip-accent">{r.codeHits} match</span>}
                    {r.changed > 0 && <span className="chip chip-warn">{r.changed} changed</span>}
                    {verified > 0 && r.changed === 0 && <span className="chip chip-accent"><Check size={9} /> {verified}</span>}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-sm font-bold font-mono tabular-nums leading-none ${r.tallyQty < 0 ? 'text-red-400' : 'text-white'}`}>
                    {formatQty(r.tallyQty)}
                  </p>
                  <p className="text-[9px] uppercase tracking-wide text-dark-500 mt-1">total</p>
                </div>
                <ChevronRight size={15} className="text-dark-600 shrink-0" />
              </div>
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}
