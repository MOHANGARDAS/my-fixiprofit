import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search, ScanSearch, X, MapPin, Barcode, Package, ClipboardCheck,
  Upload, ChevronRight, Sigma, Layers, Hash,
} from 'lucide-react';
import { useAllBatches, useItems, useStats } from '@/hooks/useStock';
import { nameKeyOf } from '@/database/db';
import { formatQty, formatCurrency, formatDateTime } from '@/utils/dateUtils';
import type { Item } from '@/types';

const MAX_ROWS = 60;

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

function QtyText({ qty, className = '' }: { qty: number; className?: string }) {
  return (
    <span
      className={`font-mono tabular-nums ${qty < 0 ? 'text-red-400' : 'text-white'} ${className}`}
    >
      {formatQty(qty)}
    </span>
  );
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
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="max-w-3xl">
      {/* ===== Search (sticky) ===== */}
      <div className="sticky top-14 z-30 -mx-4 px-4 py-3 glass border-b border-dark-700/60">
        <div className="relative">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-500" />
          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setExpanded(new Set()); }}
            placeholder="Batch code, item name ya godown..."
            autoFocus
            className="input-field pl-10 pr-10 h-12 text-[15px]"
          />
          {query && (
            <button
              onClick={() => { setQuery(''); setExpanded(new Set()); }}
              aria-label="Clear"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded-lg text-dark-400 hover:text-white hover:bg-dark-700"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Live result strip */}
        {hasQuery && !noResults && (
          <div className="flex items-center justify-between gap-2 mt-2.5 animate-fadeIn">
            <span className="chip chip-muted">
              <Layers size={10} /> {itemGroups.length} items
            </span>
            <span className="chip chip-muted">
              <Hash size={10} /> {resultTotals.rows} entries
            </span>
            <span className="chip chip-accent ml-auto">
              <Sigma size={10} /> total {formatQty(resultTotals.qty)}
            </span>
          </div>
        )}
      </div>

      <div className="space-y-3 pt-3 pb-4">
        {hasBatchData && (
          <p className="text-2xs text-dark-500 px-1">
            Tally book stock · batch-wise
            {stats.lastImport ? ` · import: ${formatDateTime(stats.lastImport.importedAt)}` : ''}
          </p>
        )}

        {/* ===== Empty query ===== */}
        {!hasQuery && (
          <>
            {!hasBatchData ? (
              <div className="card">
                <div className="empty-state">
                  <div className="empty-icon">
                    <Upload size={24} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Pehle Tally stock import karein</p>
                    <p className="text-xs text-dark-400 mt-1.5 max-w-xs mx-auto leading-relaxed">
                      Batch-wise aur godown-wise search Tally import ke baad hi kaam karta hai.
                    </p>
                  </div>
                  <button onClick={() => navigate('/import')} className="btn-primary btn-sm">
                    <Upload size={15} /> Tally Import
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h3 className="label-xs">Top godowns</h3>
                  <span className="text-2xs text-dark-500">tap to search</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {topLocations.map(l => (
                    <button
                      key={l.location}
                      onClick={() => setQuery(l.location)}
                      className="card card-hover !p-3 text-left"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <MapPin size={12} className="text-primary-400 shrink-0" />
                        <p className="text-xs font-semibold text-white truncate">{l.location}</p>
                      </div>
                      <p className="text-2xs text-dark-500 mt-1.5">
                        {l.codeCount} codes ·{' '}
                        <span className="num text-dark-300">{formatQty(l.totalQty)}</span> qty
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {stats.hasData && (
              <button
                onClick={() => navigate('/count')}
                className="card card-hover w-full flex items-center gap-3 border-primary-500/25 bg-primary-500/[0.06]"
              >
                <div className="w-9 h-9 rounded-xl grid place-items-center bg-primary-500/[0.12] border border-primary-500/25 shrink-0">
                  <ClipboardCheck size={17} className="text-primary-300" />
                </div>
                <div className="flex-1 text-left min-w-0">
                  <p className="text-[13px] font-semibold text-white">Count Session</p>
                  <p className="text-2xs text-dark-500 mt-0.5 truncate">
                    {stats.activeSession
                      ? `Chal raha hai: ${stats.activeSession.name}`
                      : 'Physical counting shuru karein'}
                  </p>
                </div>
                <ChevronRight size={16} className="text-primary-300 shrink-0" />
              </button>
            )}
          </>
        )}

        {/* ===== No results ===== */}
        {noResults && (
          <div className="card">
            <div className="empty-state !py-8">
              <div className="empty-icon">
                <ScanSearch size={22} />
              </div>
              <div>
                <p className="text-sm font-semibold text-dark-200">"{query}" ke liye kuch nahi mila</p>
                <p className="text-2xs text-dark-500 mt-1.5">
                  Batch code (MR-061), item name, ya godown (W1-D9) try karein
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ===== Location results ===== */}
        {locationGroups.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="label-xs px-1 flex items-center gap-1.5">
              <MapPin size={11} className="text-primary-400" /> Godowns ({locationGroups.length})
            </h3>
            {locationGroups.map(g => (
              <div key={g.location} className="card !p-0 overflow-hidden">
                <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-dark-700/70 bg-dark-900/40">
                  <MapPin size={14} className="text-primary-300 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-white truncate font-mono">{g.location}</p>
                    <p className="text-2xs text-dark-500">
                      {g.codeCount} codes · {g.rows.length} entries
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <QtyText qty={g.totalQty} className="text-sm font-bold" />
                    <p className="text-[9px] text-dark-500 uppercase tracking-wide">total qty</p>
                  </div>
                </div>
                <div className="divide-y divide-dark-700/50">
                  {(showAllRows ? g.rows : g.rows.slice(0, MAX_ROWS)).map((r, i) => (
                    <div
                      key={i}
                      className={`flex items-center gap-2.5 px-3.5 py-2 ${r.matched ? 'bg-primary-500/[0.06]' : ''}`}
                    >
                      <Barcode size={12} className={`shrink-0 ${r.batch ? 'text-dark-400' : 'text-dark-600'}`} />
                      <div className="flex-1 min-w-0">
                        <p className={`text-xs truncate font-mono ${r.batch ? 'text-dark-200 font-medium' : 'text-dark-500 italic'}`}>
                          {r.batch || '(no batch)'}
                        </p>
                        <p className="text-[10px] text-dark-500 truncate">{r.itemName}</p>
                      </div>
                      <QtyText qty={r.qty} className="text-xs font-bold" />
                    </div>
                  ))}
                  {!showAllRows && g.rows.length > MAX_ROWS && (
                    <button
                      onClick={() => setShowAllRows(true)}
                      className="w-full text-2xs font-semibold text-primary-300 py-2.5 hover:bg-dark-700/40"
                    >
                      +{g.rows.length - MAX_ROWS} more — show all
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ===== Item / batch results (batch-wise + total) ===== */}
        {itemGroups.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-end justify-between px-1">
              <h3 className="label-xs flex items-center gap-1.5">
                <Package size={11} className="text-primary-400" /> Items &amp; batches ({itemGroups.length})
              </h3>
              <div className="text-right">
                <QtyText qty={resultTotals.qty} className="text-base font-bold" />
                <p className="text-[9px] text-dark-500 uppercase tracking-wide">
                  {resultTotals.rows} entries ka total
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
                    className="card card-hover w-full text-left flex items-center gap-3 !py-3"
                  >
                    <span className="w-8 h-8 rounded-lg grid place-items-center bg-dark-700/60 border border-dark-700 shrink-0">
                      <Package size={14} className="text-dark-400" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-medium text-white truncate">{g.itemName}</p>
                      <p className="text-2xs text-dark-500">batch detail nahi · book stock</p>
                    </div>
                    <QtyText qty={g.bookQty} className="text-base font-bold" />
                  </button>
                );
              }

              const isOpen = expanded.has(g.itemId);
              const visibleRows = isOpen ? (showAllRows ? g.rows : g.rows.slice(0, MAX_ROWS)) : g.rows.slice(0, 4);
              const hasMatchedRows = g.rows.some(r => r.matched);
              const partialMatch = hasMatchedRows && g.matchedQty !== g.totalQty;

              return (
                <div key={g.itemId} className="card !p-0 overflow-hidden">
                  <button
                    onClick={() => toggleItem(g.itemId)}
                    className="w-full flex items-center gap-2.5 px-3.5 py-3 text-left hover:bg-dark-700/30 transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg grid place-items-center bg-primary-500/10 border border-primary-500/20 shrink-0">
                      <Package size={14} className="text-primary-300" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold text-white truncate">{g.itemName}</p>
                      <p className="text-2xs text-dark-500 mt-0.5">
                        {g.rows.length} batch/location rows{isOpen ? '' : ' · tap to open'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <QtyText qty={g.bookQty} className="text-[15px] font-bold" />
                      <p className="text-[9px] text-dark-500 uppercase tracking-wide">book total</p>
                    </div>
                    <ChevronRight
                      size={14}
                      className={`text-dark-500 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`}
                    />
                  </button>

                  <div className="divide-y divide-dark-700/50 border-t border-dark-700/60">
                    {visibleRows.map((r, i) => (
                      <div
                        key={i}
                        className={`flex items-center gap-2.5 px-3.5 py-2 ${
                          r.matched ? 'bg-primary-500/[0.07] border-l-2 border-primary-400' : ''
                        }`}
                      >
                        <Barcode size={12} className={`shrink-0 ${r.batch ? 'text-dark-400' : 'text-dark-600'}`} />
                        <div className="flex-1 min-w-0">
                          <p className={`text-xs truncate font-mono ${r.batch ? 'text-dark-200 font-medium' : 'text-dark-500 italic'}`}>
                            {r.batch || '(no batch)'}
                          </p>
                          <p className="text-[10px] text-dark-500 flex items-center gap-1 truncate">
                            <MapPin size={8} className="shrink-0" />
                            <span className="font-mono">{r.location}</span>
                            {r.rate != null && <span> · @₹{formatQty(r.rate)}</span>}
                          </p>
                        </div>
                        <QtyText qty={r.qty} className="text-xs font-bold" />
                      </div>
                    ))}

                    {g.rows.length > 4 && (
                      <button
                        onClick={() => toggleItem(g.itemId)}
                        className="w-full text-2xs font-semibold text-primary-300 py-2.5 hover:bg-dark-700/40"
                      >
                        {isOpen ? 'Chhota karein' : `+${g.rows.length - 4} more batches — sab dekhein`}
                      </button>
                    )}

                    {/* total row for this item */}
                    <div className="flex items-center gap-2.5 px-3.5 py-3 bg-dark-900/50">
                      <span className="w-7 h-7 rounded-lg grid place-items-center bg-primary-500/[0.12] border border-primary-500/25 shrink-0">
                        <Sigma size={13} className="text-primary-300" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-white">Total</p>
                        <p className="text-[10px] text-dark-500 truncate">
                          {g.rows.length} batches
                          {partialMatch ? ` · is code ka ${formatQty(g.matchedQty)}` : ''}
                          {g.value > 0 ? ` · ₹${formatQty(g.value)}` : ''}
                        </p>
                      </div>
                      <QtyText qty={g.totalQty} className="text-[15px] font-bold text-primary-300" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer summary */}
        {hasBatchData && (
          <p className="text-center text-[10px] text-dark-600 pt-2">
            {batches.length} batch/location entries · {items.length} items
            {stats.lastImport ? ` · last import: ${stats.lastImport.fileName}` : ''}
            {stats.totalValue > 0 && ` · stock value ${formatCurrency(stats.totalValue)}`}
          </p>
        )}
      </div>
    </motion.div>
  );
}
