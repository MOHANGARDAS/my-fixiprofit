import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft, Barcode, MapPin, Check, CheckCheck, Pencil, X, Undo2,
  Sigma, Layers, FileSpreadsheet, AlertTriangle, Search, ChevronRight, Hash,
} from 'lucide-react';
import { useItem, useItemBatches, useItemChecks } from '@/hooks/useStock';
import { verifyService } from '@/database/db';
import { formatQty, formatDateTime } from '@/utils/dateUtils';
import type { BatchCheck, StockBatch } from '@/types';

type EditState = { batch: string; location: string; qty: string };

export function BatchVerify() {
  const navigate = useNavigate();
  const params = useParams();
  const itemId = params.id ? Number(params.id) : undefined;
  const item = useItem(itemId);
  const batches = useItemBatches(itemId);
  const checks = useItemChecks(itemId);

  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<number | null>(null); // StockBatch.id
  const [draft, setDraft] = useState<EditState>({ batch: '', location: '', qty: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const checkMap = useMemo(() => {
    const m = new Map<number, BatchCheck>();
    for (const c of checks) m.set(c.batchId, c);
    return m;
  }, [checks]);

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter(
      b => b.batch.toLowerCase().includes(q) || b.location.toLowerCase().includes(q)
    );
  }, [batches, filter]);

  const stats = useMemo(() => {
    let matched = 0, changed = 0;
    for (const c of checks) {
      if (c.status === 'matched') matched++;
      else changed++;
    }
    const locations = new Set(batches.map(b => b.location).filter(Boolean)).size;
    const tallyQty = batches.reduce((s, b) => s + b.qty, 0);
    const physicalQty = batches.reduce((s, b) => {
      const c = checkMap.get(b.id!);
      if (c?.status === 'changed' && c.qtyChanged) return s + (c.newQty ?? b.qty);
      return s + b.qty;
    }, 0);
    return { matched, changed, locations, tallyQty, physicalQty, pending: batches.length - matched - changed };
  }, [batches, checks, checkMap]);

  const changedChecks = useMemo(
    () => checks.filter(c => c.status === 'changed').sort((a, b) => b.checkedAt.localeCompare(a.checkedAt)),
    [checks]
  );

  const startEdit = (b: StockBatch) => {
    const c = checkMap.get(b.id!);
    setEditing(b.id!);
    setError('');
    setDraft({
      batch: c?.newBatch ?? b.batch,
      location: c?.newLocation ?? b.location,
      qty: String(c?.newQty ?? b.qty),
    });
  };

  const saveEdit = async (b: StockBatch) => {
    setBusy(true);
    setError('');
    const qty = Number(draft.qty.trim());
    if (!Number.isFinite(qty)) {
      setError('Qty number me daalein.');
      setBusy(false);
      return;
    }
    const res = await verifyService.saveChanged(b, {
      batch: draft.batch,
      location: draft.location,
      qty,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Save nahi hua.');
      return;
    }
    setEditing(null);
  };

  const markMatched = async (b: StockBatch) => {
    await verifyService.markMatched(b);
    if (editing === b.id) setEditing(null);
  };

  const markAll = async () => {
    if (itemId == null) return;
    setBusy(true);
    await verifyService.markAllMatched(itemId);
    setBusy(false);
  };

  if (itemId == null || Number.isNaN(itemId)) {
    return (
      <div className="card">
        <div className="empty-state">
          <div className="empty-icon"><Search size={22} /></div>
          <p className="text-sm font-semibold text-dark-200">Item nahi mila</p>
          <button onClick={() => navigate('/verify')} className="btn-secondary btn-sm">Wapas search</button>
        </div>
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pb-4">
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-2xs font-semibold text-dark-400 hover:text-white transition-colors mb-3"
      >
        <ArrowLeft size={13} /> Search
      </button>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-3.5 items-start">
        {/* ================= LEFT: batch lines ================= */}
        <div className="space-y-3 min-w-0">
          {/* Item header */}
          <div className="card !p-4">
            <p className="text-2xs uppercase tracking-[0.08em] text-dark-500 font-semibold">Item / code</p>
            <h2 className="text-[15px] font-bold text-white mt-1 leading-snug">{item?.name ?? 'Item'}</h2>

            <div className="flex items-end justify-between gap-3 mt-3">
              <div>
                <p className="label-xs">Tally total</p>
                <p className={`text-2xl font-bold font-mono tabular-nums leading-none mt-1 ${stats.tallyQty < 0 ? 'text-red-400' : 'text-white'}`}>
                  {formatQty(stats.tallyQty)}
                </p>
              </div>
              <div className="text-right">
                <p className="label-xs">Physical total</p>
                <p className="text-2xl font-bold font-mono tabular-nums leading-none mt-1 text-primary-300">
                  {formatQty(stats.physicalQty)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 mt-3">
              <span className="chip chip-muted"><Layers size={10} /> {batches.length} batches</span>
              <span className="chip chip-muted"><MapPin size={10} /> {stats.locations} godowns</span>
              <span className="chip chip-accent"><Check size={10} /> {stats.matched} matched</span>
              {stats.changed > 0 && <span className="chip chip-warn"><AlertTriangle size={10} /> {stats.changed} changed</span>}
              {stats.pending > 0 && <span className="chip chip-info">{stats.pending} pending</span>}
            </div>

            <div className="flex flex-wrap gap-2 mt-3.5">
              <button onClick={markAll} disabled={busy || batches.length === 0} className="btn-secondary btn-sm">
                <CheckCheck size={14} /> Sab match
              </button>
              <button onClick={() => navigate('/jv')} className="btn-ghost btn-sm !border-dark-700">
                <FileSpreadsheet size={14} /> JV register
                {changedChecks.length > 0 && (
                  <span className="chip chip-warn !py-0 !px-1.5">{changedChecks.length}</span>
                )}
              </button>
            </div>
          </div>

          {/* Filter */}
          {batches.length > 4 && (
            <div className="relative">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-500" />
              <input
                value={filter}
                onChange={e => setFilter(e.target.value)}
                placeholder="Batch ya godown filter karein..."
                className="input-field pl-9 h-10 text-[13px]"
              />
            </div>
          )}

          {/* Batch rows */}
          <div className="space-y-2">
            {rows.map(b => {
              const c = checkMap.get(b.id!);
              const isEditing = editing === b.id;
              const changed = c?.status === 'changed';
              const matched = c?.status === 'matched';
              const physicalQty = changed && c?.qtyChanged ? (c.newQty ?? b.qty) : b.qty;

              return (
                <div
                  key={b.id}
                  className={`rounded-xl border transition-colors duration-200 overflow-hidden ${
                    changed
                      ? 'border-amber-500/30 bg-amber-500/[0.05]'
                      : matched
                        ? 'border-primary-500/25 bg-primary-500/[0.05]'
                        : 'border-dark-700 bg-dark-800'
                  }`}
                >
                  <div className="flex items-center gap-2.5 px-3 py-2.5">
                    <span className={`w-8 h-8 rounded-lg grid place-items-center border shrink-0 ${
                      changed ? 'bg-amber-500/10 border-amber-500/20 text-amber-300'
                        : matched ? 'bg-primary-500/12 border-primary-500/25 text-primary-300'
                          : 'bg-dark-700/60 border-dark-700 text-dark-400'
                    }`}>
                      {matched ? <Check size={15} />
                        : changed ? <Pencil size={13} />
                          : <Barcode size={14} />}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`font-mono text-[12.5px] font-semibold ${b.batch ? 'text-dark-100' : 'text-dark-500 italic'}`}>
                          {b.batch || '(no batch)'}
                        </span>
                        {changed && c?.batchChanged && (
                          <span className="chip chip-warn !py-0 !px-1.5">
                            → <span className="font-mono">{c.newBatch}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[10px] text-dark-400 font-mono">
                          <MapPin size={9} /> {b.location || '—'}
                        </span>
                        {changed && c?.locationChanged && (
                          <span className="chip chip-warn !py-0 !px-1.5">
                            → <span className="font-mono">{c.newLocation}</span>
                          </span>
                        )}
                        {b.rate != null && (
                          <span className="text-[10px] text-dark-500 font-mono">@₹{formatQty(b.rate)}</span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold font-mono tabular-nums leading-none text-white">
                        {formatQty(physicalQty)}
                      </p>
                      <p className="text-[9px] uppercase tracking-wide text-dark-500 mt-1">
                        {changed && c?.qtyChanged ? `tally ${formatQty(b.qty)}` : 'qty'}
                      </p>
                    </div>

                    {/* quick actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      {!isEditing && (
                        <>
                          <button
                            onClick={() => markMatched(b)}
                            title="Physical stock Tally ke barabar hai"
                            className={`w-9 h-9 grid place-items-center rounded-lg border transition-colors ${
                              matched
                                ? 'bg-primary-500/15 border-primary-500/30 text-primary-300'
                                : 'border-dark-700 text-dark-400 hover:text-primary-300 hover:border-primary-500/40'
                            }`}
                          >
                            <Check size={16} />
                          </button>
                          <button
                            onClick={() => startEdit(b)}
                            title="Physical me kuch alag mila"
                            className={`w-9 h-9 grid place-items-center rounded-lg border transition-colors ${
                              changed
                                ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                : 'border-dark-700 text-dark-400 hover:text-amber-300 hover:border-amber-500/40'
                            }`}
                          >
                            <Pencil size={14} />
                          </button>
                          {c && (
                            <button
                              onClick={() => verifyService.revert(b.id!)}
                              title="Verification hatao"
                              className="w-9 h-9 grid place-items-center rounded-lg border border-dark-700 text-dark-500 hover:text-red-300 hover:border-red-500/40 transition-colors"
                            >
                              <Undo2 size={14} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* edit panel */}
                  {isEditing && (
                    <div className="px-3 pb-3 pt-1 border-t border-dark-700/70 animate-fadeIn">
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        <div>
                          <label className="input-label">Batch (physical)</label>
                          <input
                            value={draft.batch}
                            onChange={e => setDraft(d => ({ ...d, batch: e.target.value }))}
                            placeholder={b.batch || 'batch code'}
                            className="input-field h-10 text-[13px] font-mono"
                          />
                          {draft.batch !== b.batch && (
                            <p className="input-hint">Tally: <span className="font-mono">{b.batch || '(no batch)'}</span></p>
                          )}
                        </div>
                        <div>
                          <label className="input-label">Godown (physical)</label>
                          <input
                            value={draft.location}
                            onChange={e => setDraft(d => ({ ...d, location: e.target.value }))}
                            placeholder={b.location || 'location'}
                            className="input-field h-10 text-[13px] font-mono"
                          />
                          {draft.location !== b.location && (
                            <p className="input-hint">Tally: <span className="font-mono">{b.location || '—'}</span></p>
                          )}
                        </div>
                        <div className="col-span-2">
                          <label className="input-label">Qty (physical)</label>
                          <input
                            value={draft.qty}
                            onChange={e => setDraft(d => ({ ...d, qty: e.target.value }))}
                            inputMode="decimal"
                            className="input-field h-10 text-[13px] font-mono"
                          />
                          {Number(draft.qty) !== b.qty && (
                            <p className="input-hint">Tally: <span className="font-mono">{formatQty(b.qty)}</span></p>
                          )}
                        </div>
                      </div>

                      {error && (
                        <p className="text-2xs text-red-300 mt-2 flex items-center gap-1.5">
                          <AlertTriangle size={11} /> {error}
                        </p>
                      )}

                      <div className="flex gap-2 mt-3">
                        <button onClick={() => saveEdit(b)} disabled={busy} className="btn-primary btn-sm flex-1">
                          <Check size={14} /> Save change
                        </button>
                        <button onClick={() => setEditing(null)} className="btn-secondary btn-sm">
                          <X size={14} /> Cancel
                        </button>
                      </div>
                      <p className="text-[10px] text-dark-500 mt-2 leading-relaxed">
                        Jo field nahi badla wo Tally ki value hi rahegi. Change JV register me record hoga.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}

            {batches.length === 0 && (
              <div className="card">
                <div className="empty-state">
                  <div className="empty-icon"><Layers size={22} /></div>
                  <div>
                    <p className="text-sm font-semibold text-dark-200">Is item ka batch breakdown nahi hai</p>
                    <p className="text-2xs text-dark-500 mt-1.5">Sirf total qty import hui thi — koi godown/batch row nahi</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ================= RIGHT: change log (side panel) ================= */}
        <div className="space-y-2.5 lg:sticky lg:top-[4.5rem]">
          <div className="card !p-3">
            <div className="flex items-center justify-between">
              <p className="label-xs">Aapke changes</p>
              <span className="chip chip-muted">{changedChecks.length}</span>
            </div>

            {changedChecks.length === 0 ? (
              <p className="text-[11px] text-dark-500 mt-2 leading-relaxed">
                Abhi koi manual change nahi. Batch par ✏️ dabakar physical batch / godown / qty change karein —
                wo yahan alag dikhega aur naya import hone tak safe rahega.
              </p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {changedChecks.map(c => (
                  <div key={c.id} className="rounded-lg border border-dark-700 bg-dark-900/50 px-2.5 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-semibold text-dark-100 font-mono truncate">
                        {c.tallyBatch || '(no batch)'}
                      </p>
                      <button
                        onClick={() => verifyService.revert(c.batchId)}
                        title="Undo"
                        className="text-dark-500 hover:text-red-300 shrink-0"
                      >
                        <Undo2 size={12} />
                      </button>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {c.batchChanged && (
                        <p className="text-[10px] text-amber-200/90 font-mono">batch {c.tallyBatch || '—'} → {c.newBatch}</p>
                      )}
                      {c.locationChanged && (
                        <p className="text-[10px] text-amber-200/90 font-mono">godown {c.tallyLocation || '—'} → {c.newLocation}</p>
                      )}
                      {c.qtyChanged && (
                        <p className="text-[10px] text-amber-200/90 font-mono">qty {formatQty(c.tallyQty)} → {formatQty(c.newQty ?? 0)}</p>
                      )}
                      <p className="text-[9px] text-dark-500">{formatDateTime(c.checkedAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={() => navigate('/jv')}
            className="card card-hover w-full text-left !p-3 flex items-center gap-2.5"
          >
            <span className="w-8 h-8 rounded-lg grid place-items-center bg-primary-500/10 border border-primary-500/20 shrink-0">
              <FileSpreadsheet size={15} className="text-primary-300" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-white">JV register</p>
              <p className="text-[10px] text-dark-500">Date · Code · Batch · Qty · Godown</p>
            </div>
            <ChevronRight size={14} className="text-dark-500 shrink-0" />
          </button>

          <p className="text-[10px] text-dark-600 px-1 flex items-center gap-1.5">
            <Hash size={10} /> {stats.matched} matched · {stats.changed} changed · {stats.pending} pending
          </p>
          <p className="text-[10px] text-dark-600 px-1 flex items-center gap-1.5">
            <Sigma size={10} /> Physical total {formatQty(stats.physicalQty)} vs Tally {formatQty(stats.tallyQty)}
          </p>
        </div>
      </div>
    </motion.div>
  );
}
