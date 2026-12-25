import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search, ScanSearch, X, MapPin, Barcode, Package, ClipboardCheck,
  Upload, Info, ChevronRight, Sigma,
} from 'lucide-react';
import { useAllBatches, useItems, useStats } from '@/hooks/useStock';
import { nameKeyOf } from '@/database/db';
import { formatQty, formatCurrency, formatDateTime } from '@/utils/dateUtils';
import type { Item } from '@/types';

const MAX_ROWS = 60;

/** all batch lines of an item add up to this (0 when there are none) */
function totalOrZero(g: { rows: unknown[]; totalQty: number }): number {
  return g.rows.length > 0 ? g.totalQty : 0;
}

interface BatchRow {
  batch: string;
  location: string;
  qty: number;
  rate?: number;
  value?: number;
  itemName: string;
  itemId: number;
  matched: boolean; // row itself matched the query (highlight)
}

interface ItemGroup {
  itemId: number;
  itemName: string;
  /** Tally book stock of the whole item (item total row) */
  bookQty: number;
  rows: BatchRow[];
  /** sum of all batch/location lines of this item */
  totalQty: number;
  /** sum of the lines that actually matched the query */
  matchedQty: number;
  /** stock value of the lines */
  value: number;
}

interface LocationGroup {
  location: string;
  rows: BatchRow[];
  totalQty: number;
  codeCount: number;
}

export function Verify() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [showAllRows, setShowAllRows] = useState(false);
  const batches = useAllBatches();
  const items = useItems();
  const stats = useStats();

  const q = nameKeyOf(query);
  const hasQuery = q.length > 0;
  const hasBatchData = batches.length > 0;

  const itemMap = useMemo(() => {
    const m = new Map<number, Item>();
    for (const i of items) if (i.id != null) m.set(i.id, i);
    return m;
  }, [items]);

  // ---------- search: every item that matches, with ALL its batch lines ----------
  const itemGroups: ItemGroup[] = useMemo(() => {
    if (!hasQuery) return [];
    const byItem = new Map<number, BatchRow[]>();
    for (const b of batches) {
      const batchMatch = b.batch.toLowerCase().includes(q);
      const itemMatch = b.itemName.toLowerCase().includes(q);
      if (!batchMatch && !itemMatch) continue;
      const rows = byItem.get(b.itemId) ?? [];
      rows.push({
        batch: b.batch, location: b.location, qty: b.qty, rate: b.rate, value: b.value,
        itemName: b.itemName, itemId: b.itemId,
        matched: batchMatch,
      });
      byItem.set(b.itemId, rows);
    }
    // item name match even when it has no batch rows (or plain imports)
    for (const it of items) {
      if (it.id == null || byItem.has(it.id)) continue;
      if (!it.nameKey.includes(q)) continue;
      byItem.set(it.id, []);
    }

    const groups: ItemGroup[] = [];
    for (const [itemId, rows] of byItem) {
      const item = itemMap.get(itemId);
      const sorted = [...rows].sort(
        (a, b) => a.batch.localeCompare(b.batch) || a.location.localeCompare(b.location)
      );
      const totalQty = sorted.reduce((s, r) => s + r.qty, 0);
      groups.push({
        itemId,
        itemName: item?.name ?? rows[0].itemName,
        bookQty: item?.systemQty ?? totalQty,
        rows: sorted,
        totalQty,
        matchedQty: sorted.filter(r => r.matched).reduce((s, r) => s + r.qty, 0),
        value: sorted.reduce((s, r) => s + (r.value ?? 0), 0),
      });
    }
    // items where the searched code itself matched rank first
    return groups.sort((a, b) => {
      const am = a.rows.some(r => r.matched) ? 0 : 1;
      const bm = b.rows.some(r => r.matched) ? 0 : 1;
      if (am !== bm) return am - bm;
      return a.itemName.localeCompare(b.itemName);
    });
  }, [batches, q, hasQuery, itemMap, items]);

  /** Totals of everything that matched the query */
  const resultTotals = useMemo(() => {
    let qty = 0, value = 0, rows = 0, matchedQty = 0;
    for (const g of itemGroups) {
      qty += g.rows.length > 0 ? g.totalQty : g.bookQty;
      value += g.value;
      rows += g.rows.length;
      matchedQty += g.matchedQty;
    }
    return { qty, value, rows, matchedQty };
  }, [itemGroups]);

  const locationGroups: LocationGroup[] = useMemo(() => {
    if (!hasQuery) return [];
    const byLoc = new Map<string, BatchRow[]>();
    for (const b of batches) {
      if (!b.location.toLowerCase().includes(q)) continue;
      const rows = byLoc.get(b.location) ?? [];
      rows.push({
        batch: b.batch, location: b.location, qty: b.qty, rate: b.rate, value: b.value,
        itemName: b.itemName, itemId: b.itemId,
        matched: b.batch.toLowerCase().includes(q),
      });
      byLoc.set(b.location, rows);
    }
    const groups: LocationGroup[] = [];
    for (const [loc, rows] of byLoc) {
      groups.push({
        location: loc,
        rows: rows.sort((a, b) => b.qty - a.qty),
        totalQty: rows.reduce((s, r) => s + r.qty, 0),
        codeCount: new Set(rows.filter(r => r.batch).map(r => r.batch)).size,
      });
    }
    return groups.sort((a, b) => b.totalQty - a.totalQty).slice(0, 20);
  }, [batches, q, hasQuery]);

  // empty-query: top locations as quick chips
  const topLocations = useMemo(() => {
    if (hasQuery || !hasBatchData) return [];
    const byLoc = new Map<string, { qty: number; codes: Set<string> }>();
    for (const b of batches) {
      const e = byLoc.get(b.location) ?? { qty: 0, codes: new Set<string>() };
      e.qty += b.qty;
      if (b.batch) e.codes.add(b.batch);
      byLoc.set(b.location, e);
    }
    return [...byLoc.entries()]
      .sort((a, b) => b[1].qty - a[1].qty)
      .slice(0, 12)
      .map(([loc, e]) => ({ location: loc, totalQty: e.qty, codeCount: e.codes.size }));
  }, [batches, hasQuery, hasBatchData]);

  const toggleItem = (id: number) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const noResults = hasQuery && itemGroups.length === 0 && locationGroups.length === 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-3 py-4 pb-6 max-w-3xl"
    >
      {/* Search bar */}
      <div className="relative">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-500" />
        <input
          value={query}
          onChange={e => { setQuery(e.target.value); setExpanded(new Set()); }}
          placeholder="Batch / code / location search karein..."
          autoFocus
          className="input-field pl-10 pr-10 text-base"
        />
        {query && (
          <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-500 hover:text-white">
            <X size={16} />
          </button>
        )}
      </div>

      {/* Data source info */}
      {hasBatchData && (
        <div className="flex items-center gap-2 px-1">
          <Info size={12} className="text-dark-500 flex-shrink-0" />
          <p className="text-[10px] text-dark-500">
            Tally book stock (batch-wise){stats.lastImport ? ` · import: ${formatDateTime(stats.lastImport.importedAt)}` : ''}
          </p>
        </div>
      )}

      {/* Empty query state */}
      {!hasQuery && (
        <>
          {!hasBatchData ? (
            <div className="card text-center py-10 space-y-3">
              <div className="w-14 h-14 mx-auto bg-dark-700 rounded-2xl flex items-center justify-center">
                <Upload size={26} className="text-dark-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Pehle Tally stock import karein</p>
                <p className="text-xs text-dark-400 mt-1 max-w-xs mx-auto">
                  Batch-wise aur location-wise search Tally import ke baad hi kaam karta hai (Excel/CSV jo batch + godown breakdown ke saath ho).
                </p>
              </div>
              <button onClick={() => navigate('/import')} className="btn-primary text-sm">Tally Import</button>
            </div>
          ) : (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-dark-400 uppercase tracking-wide px-1">Top Locations (tap karein)</h3>
              {topLocations.map(l => (
                <button
                  key={l.location}
                  onClick={() => setQuery(l.location)}
                  className="card w-full text-left flex items-center gap-3 hover:bg-dark-700/50 transition-colors !py-3"
                >
                  <div className="w-9 h-9 bg-blue-500/10 rounded-xl flex items-center justify-center flex-shrink-0">
                    <MapPin size={16} className="text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">{l.location}</p>
                    <p className="text-[10px] text-dark-500">{l.codeCount} codes · total {formatQty(l.totalQty)} qty</p>
                  </div>
                  <ChevronRight size={16} className="text-dark-600 flex-shrink-0" />
                </button>
              ))}
            </div>
          )}

          {/* Count entry point */}
          {stats.hasData && (
            <button
              onClick={() => navigate('/count')}
              className="card w-full flex items-center gap-3 border-primary-500/30 bg-primary-500/5 hover:bg-primary-500/10 transition-colors"
            >
              <div className="w-10 h-10 bg-primary-500/15 rounded-xl flex items-center justify-center flex-shrink-0">
                <ClipboardCheck size={20} className="text-primary-400" />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-semibold text-white">Count Session</p>
                <p className="text-[10px] text-dark-400">
                  {stats.activeSession ? `Chal raha hai: ${stats.activeSession.name}` : 'Physical counting shuru karein'}
                </p>
              </div>
              <ChevronRight size={16} className="text-primary-400 flex-shrink-0" />
            </button>
          )}
        </>
      )}

      {/* No results */}
      {noResults && (
        <div className="card text-center py-8">
          <ScanSearch size={24} className="mx-auto text-dark-500" />
          <p className="text-sm text-dark-300 mt-2">"{query}" ke liye kuch nahi mila</p>
          <p className="text-[10px] text-dark-500 mt-1">Batch code (e.g. MR-061), item name, ya location (e.g. W1-D9) try karein</p>
        </div>
      )}

      {/* ===== Location results ===== */}
      {locationGroups.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-blue-400 uppercase tracking-wide px-1 flex items-center gap-1.5">
            <MapPin size={12} /> Locations ({locationGroups.length})
          </h3>
          {locationGroups.map(g => (
            <div key={g.location} className="card !p-0 overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 bg-blue-500/5 border-b border-dark-700">
                <MapPin size={14} className="text-blue-400 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{g.location}</p>
                  <p className="text-[10px] text-dark-500">{g.codeCount} codes · {g.rows.length} entries</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-bold text-white">{formatQty(g.totalQty)}</p>
                  <p className="text-[9px] text-dark-500">total qty</p>
                </div>
              </div>
              <div className="divide-y divide-dark-800">
                {(showAllRows ? g.rows : g.rows.slice(0, MAX_ROWS)).map((r, i) => (
                  <div key={i} className={`flex items-center gap-2 px-4 py-2 ${r.matched ? 'bg-primary-500/5' : ''}`}>
                    <div className="w-6 h-6 rounded-lg bg-dark-700 flex items-center justify-center flex-shrink-0">
                      {r.batch ? <Barcode size={12} className="text-dark-400" /> : <Package size={12} className="text-dark-500" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs truncate ${r.batch ? 'text-dark-100 font-medium' : 'text-dark-400 italic'}`}>
                        {r.batch || '(no batch)'}
                      </p>
                      <p className="text-[9px] text-dark-500 truncate">{r.itemName}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-bold text-white">{formatQty(r.qty)}</p>
                      {r.rate != null && <p className="text-[9px] text-dark-500">@ ₹{formatQty(r.rate)}</p>}
                    </div>
                  </div>
                ))}
                {!showAllRows && g.rows.length > MAX_ROWS && (
                  <button onClick={() => setShowAllRows(true)} className="w-full text-[11px] text-primary-400 py-2 hover:bg-dark-800">
                    +{g.rows.length - MAX_ROWS} more — show all
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ===== Item / Batch results (total ke saath) ===== */}
      {itemGroups.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-end justify-between px-1">
            <h3 className="text-xs font-semibold text-primary-400 uppercase tracking-wide flex items-center gap-1.5">
              <Package size={12} /> Items &amp; Batches ({itemGroups.length})
            </h3>
            <div className="text-right">
              <p className="text-sm font-bold text-white leading-none">{formatQty(resultTotals.qty)}</p>
              <p className="text-[9px] text-dark-500 mt-0.5">
                {resultTotals.rows} entries ka total qty
              </p>
            </div>
          </div>

          {itemGroups.map(g => {
            // item without any batch/location detail -> single row card
            if (g.rows.length === 0) {
              return (
                <button
                  key={g.itemId}
                  onClick={() => navigate(`/items/${g.itemId}/edit`)}
                  className="card w-full text-left flex items-center gap-3 hover:bg-dark-700/50 transition-colors !py-3"
                >
                  <div className="w-9 h-9 rounded-xl bg-dark-700 flex items-center justify-center flex-shrink-0">
                    <Package size={15} className="text-dark-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">{g.itemName}</p>
                    <p className="text-[10px] text-dark-500">batch/location detail nahi · book stock</p>
                  </div>
                  <p className="text-base font-bold text-white flex-shrink-0">{formatQty(g.bookQty)}</p>
                </button>
              );
            }

            const isOpen = expanded.has(g.itemId);
            const visibleRows = isOpen ? (showAllRows ? g.rows : g.rows.slice(0, MAX_ROWS)) : g.rows.slice(0, 4);
            const partialMatch = g.matchedQty !== totalOrZero(g);

            return (
              <div key={g.itemId} className="card !p-0 overflow-hidden">
                <button onClick={() => toggleItem(g.itemId)} className="w-full flex items-center gap-2 px-4 py-3 bg-dark-800/60 text-left">
                  <Package size={14} className="text-primary-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{g.itemName}</p>
                    <p className="text-[10px] text-dark-500">
                      {g.rows.length} batch/location entries{isOpen ? '' : ' · tap to open'}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0 mr-1">
                    <p className="text-base font-bold text-white leading-none">{formatQty(g.bookQty)}</p>
                    <p className="text-[9px] text-dark-500 mt-0.5">book total</p>
                  </div>
                  <ChevronRight size={14} className={`text-dark-500 transition-transform flex-shrink-0 ${isOpen ? 'rotate-90' : ''}`} />
                </button>
                <div className="divide-y divide-dark-800">
                  {visibleRows.map((r, i) => (
                    <div key={i} className={`flex items-center gap-2 px-4 py-2 ${r.matched ? 'bg-primary-500/5 border-l-2 border-primary-500' : ''}`}>
                      <div className="w-6 h-6 rounded-lg bg-dark-700 flex items-center justify-center flex-shrink-0">
                        <Barcode size={12} className={r.batch ? 'text-dark-400' : 'text-dark-600'} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-xs truncate ${r.batch ? 'text-dark-100 font-medium' : 'text-dark-400 italic'}`}>
                          {r.batch || '(no batch)'}
                        </p>
                        <p className="text-[9px] text-dark-500 flex items-center gap-1 truncate">
                          <MapPin size={8} className="flex-shrink-0" /> {r.location}
                          {r.rate != null && <span> · @₹{formatQty(r.rate)}</span>}
                          {r.value != null && <span> · ₹{formatQty(r.value)}</span>}
                        </p>
                      </div>
                      <p className={`text-sm font-bold flex-shrink-0 ${r.qty < 0 ? 'text-red-400' : 'text-white'}`}>{formatQty(r.qty)}</p>
                    </div>
                  ))}
                  {g.rows.length > 4 && (
                    <button onClick={() => toggleItem(g.itemId)} className="w-full text-[11px] text-primary-400 py-2 hover:bg-dark-800">
                      {isOpen ? 'Chhota karein' : `+${g.rows.length - 4} more batches — sab dekhein`}
                    </button>
                  )}
                  {/* total row for this item */}
                  <div className="flex items-center gap-2 px-4 py-2.5 bg-dark-800/80">
                    <div className="w-6 h-6 rounded-lg bg-primary-500/15 flex items-center justify-center flex-shrink-0">
                      <Sigma size={12} className="text-primary-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-white">Total</p>
                      <p className="text-[9px] text-dark-500 truncate">
                        {g.rows.length} batches
                        {partialMatch ? ` · is code ka ${formatQty(g.matchedQty)}` : ''}
                        {g.value > 0 ? ` · ₹${formatQty(g.value)}` : ''}
                      </p>
                    </div>
                    <p className="text-sm font-bold text-primary-400 flex-shrink-0">{formatQty(g.totalQty)}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Summary footer when batch data exists */}
      {hasBatchData && (
        <p className="text-center text-[10px] text-dark-600 pt-2">
          {batches.length} batch/location entries · {items.length} items
          {stats.lastImport ? ` · last import: ${stats.lastImport.fileName}` : ''}
          {stats.totalValue > 0 && ` · stock value ${formatCurrency(stats.totalValue)}`}
        </p>
      )}
    </motion.div>
  );
}
