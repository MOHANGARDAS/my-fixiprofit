import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, Plus, PackageX, ScanSearch, Package, X, Sigma, Pencil, Layers, Barcode } from 'lucide-react';
import { useItems, useGroups, useBatchHits, type BatchHitLine } from '@/hooks/useStock';
import { formatQty } from '@/utils/dateUtils';
import { EmptyState } from '@/components/ui';
import { hitTokens } from '@/utils/search';
import { batchUrl } from '@/utils/batchSearch';
import type { Item } from '@/types';

interface Row { item: Item; hits: BatchHitLine[]; nameHit: boolean }

export function Items() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const items = useItems(group || undefined);
  const groups = useGroups();
  // typing smooth rahe: batch scan deferred value par chalta hai
  const q = useDeferredValue(search.trim());
  const batchHits = useBatchHits(q);

  // naam + batch + godown, teeno se ek hi list me search
  const rows: Row[] = useMemo(() => {
    if (!q) return items.map(item => ({ item, hits: [], nameHit: false }));
    const byItem = new Map<number, BatchHitLine[]>();
    for (const h of batchHits) {
      const list = byItem.get(h.itemId) ?? [];
      list.push(h);
      byItem.set(h.itemId, list);
    }
    return items
      .map(item => ({
        item,
        hits: (byItem.get(item.id!) ?? []).slice(0, 2),
        nameHit: hitTokens([item.name], q),
      }))
      .filter(r => r.nameHit || r.hits.length > 0)
      .sort((a, b) => (a.nameHit === b.nameHit ? a.item.name.localeCompare(b.item.name) : a.nameHit ? -1 : 1));
  }, [batchHits, items, q]);

  const totalQty = useMemo(() => rows.reduce((s, r) => s + (r.item.systemQty || 0), 0), [rows]);
  const openItem = (item: Item, hit?: BatchHitLine) => navigate(batchUrl(item.id!, hit));

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="max-w-3xl">
      {/* Search + filter (sticky) */}
      <div className="sticky top-14 z-30 -mx-4 px-4 py-3 glass border-b border-dark-700/60">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-500" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Item / batch / godown search..."
              className="input-field pl-10 pr-9 h-11 text-sm"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                aria-label="Clear"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded-lg text-dark-400 hover:text-white hover:bg-dark-700"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <select
            value={group}
            onChange={e => setGroup(e.target.value)}
            className="input-field h-11 text-sm w-auto max-w-[132px] pr-8"
          >
            <option value="">All groups</option>
            {groups.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>

        <div className="flex items-center justify-between gap-2 mt-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="chip chip-muted">{rows.length} items</span>
            <span className="chip chip-accent">
              <Sigma size={10} /> {formatQty(totalQty)}
            </span>
          </div>
          <button onClick={() => navigate('/items/new')} className="btn-secondary btn-sm shrink-0">
            <Plus size={14} /> Add
          </button>
        </div>
      </div>

      {/* List */}
      <div className="space-y-2 pt-3 pb-4">
        {rows.map(({ item, hits, nameHit }) => {
          const counted = item.lastCountedAt != null;
          const mismatch = counted && item.lastCountedQty !== item.systemQty;
          return (
            <div
              key={item.id}
              onClick={() => openItem(item, hits[0])}
              role="button"
              tabIndex={0}
              onKeyDown={e => { if (e.key === 'Enter') openItem(item, hits[0]); }}
              className="card card-hover w-full text-left flex items-center gap-3 !py-2.5 cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg grid place-items-center bg-dark-700/60 border border-dark-700 shrink-0">
                <Package size={15} className="text-dark-400" />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-white truncate">{item.name}</p>
                {hits.length > 0 ? (
                  <div className="flex items-center gap-1 flex-wrap mt-1">
                    {hits.map(h => (
                      <span key={`${h.batch}|${h.location}`} className="chip chip-info !py-0 !px-1.5 font-mono">
                        <Barcode size={9} /> {h.batch || '—'}{h.location ? ` · ${h.location}` : ''}
                        <span className="text-dark-300"> · {formatQty(h.qty)}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-2xs text-dark-500 truncate mt-0.5">
                    {[item.group, item.unit].filter(Boolean).join(' · ') || 'tap → batch verification'}
                  </p>
                )}
                {hits.length > 0 && nameHit && <p className="text-[9px] text-dark-500 mt-0.5">naam + batch match</p>}
              </div>
              <div className="text-right shrink-0">
                <p className={`text-sm font-bold font-mono tabular-nums leading-tight ${(item.systemQty || 0) < 0 ? 'text-red-400' : 'text-white'}`}>
                  {formatQty(item.systemQty)}
                </p>
                <div className="flex items-center justify-end gap-1 mt-1">
                  {counted ? (
                    <span className={`chip !py-0 !px-1.5 ${mismatch ? 'chip-warn' : 'chip-accent'}`}>
                      <ScanSearch size={9} />
                      {mismatch ? `last ${formatQty(item.lastCountedQty!)}` : 'verified'}
                    </span>
                  ) : (
                    <span className="text-[9px] font-medium text-dark-500 uppercase tracking-wide">not counted</span>
                  )}
                </div>
              </div>

              <span className="flex items-center gap-0.5 shrink-0 pl-0.5">
                <button
                  onClick={e => { e.stopPropagation(); openItem(item, hits[0]); }}
                  title="Batch verification"
                  className="w-8 h-8 grid place-items-center rounded-lg text-dark-500 hover:text-primary-300 hover:bg-primary-500/10"
                >
                  <Layers size={14} />
                </button>
                <button
                  onClick={e => { e.stopPropagation(); navigate(`/items/${item.id}/edit`); }}
                  title="Edit item"
                  className="w-8 h-8 grid place-items-center rounded-lg text-dark-500 hover:text-white hover:bg-dark-700"
                >
                  <Pencil size={13} />
                </button>
              </span>
            </div>
          );
        })}

        {rows.length === 0 && (
          <div className="card">
            <EmptyState
              icon={search || group ? PackageX : Package}
              title={search || group ? 'Koi item match nahi hua' : 'Stock list khali hai'}
              note={search || group
                ? 'Item naam, batch code (MR-061) ya godown (W1-D9) — ya dono ek saath: MR-061 W1'
                : 'Tally se import karein ya manually item add karein.'}
            >
              {!search && !group && (
                <div className="flex gap-2 pt-1">
                  <button onClick={() => navigate('/settings')} className="btn-primary btn-sm">Settings → Import</button>
                  <button onClick={() => navigate('/items/new')} className="btn-secondary btn-sm">Add Item</button>
                </div>
              )}
            </EmptyState>
          </div>
        )}
      </div>
    </motion.div>
  );
}
