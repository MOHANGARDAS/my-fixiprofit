import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft, Barcode, MapPin, Check, CheckCheck, Pencil, X, Undo2,
  Sigma, Layers, FileSpreadsheet, AlertTriangle, Search, ChevronRight, Hash,
  Plus, TrendingDown, TrendingUp, Scale,
} from 'lucide-react';
import { useItem, useItemBatches, useItemChecks } from '@/hooks/useStock';
import { verifyService } from '@/database/db';
import { balanceOf } from '@/utils/verifyMath';
import { formatQty, formatDateTime } from '@/utils/dateUtils';
import type { BatchCheck, StockBatch } from '@/types';

type EditState = { batch: string; location: string; qty: string };

const EMPTY_NEW: EditState = { batch: '', location: '', qty: '' };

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
  const [adding, setAdding] = useState(false);
  const [newLine, setNewLine] = useState<EditState>(EMPTY_NEW);
  const [error, setError] = useState('');
  const [newError, setNewError] = useState('');
  const [busy, setBusy] = useState(false);

  const checkMap = useMemo(() => {
    const m = new Map<number, BatchCheck>();
    for (const c of checks) if (!c.isNew) m.set(c.batchId, c);
    return m;
  }, [checks]);

  const newLines = useMemo(
    () => checks.filter(c => c.isNew).sort((a, b) => a.checkedAt.localeCompare(b.checkedAt)),
    [checks]
  );

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter(
      b => b.batch.toLowerCase().includes(q) || b.location.toLowerCase().includes(q)
    );
  }, [batches, filter]);

  /** Overall Tally vs physical — sirf batch lines se banta hai */
  const balance = useMemo(() => balanceOf(item?.systemQty ?? 0, checks), [item?.systemQty, checks]);

  const stats = useMemo(() => {
    let matched = 0, changed = 0;
    for (const c of checks) {
      if (c.isNew) continue;
      if (c.status === 'matched') matched++;
      else changed++;
    }
    const locations = new Set(batches.map(b => b.location).filter(Boolean)).size;
    const tallyQty = batches.reduce((s, b) => s + b.qty, 0);
    return { matched, changed, locations, tallyQty, pending: batches.length - matched - changed };
  }, [batches, checks]);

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

  const addLine = async () => {
    if (!item) return;
    setBusy(true);
    setNewError('');
    const qty = Number(newLine.qty.trim());
    if (!Number.isFinite(qty)) {
      setNewError('Qty number me daalein.');
      setBusy(false);
      return;
    }
    const res = await verifyService.addPhysicalLine(item, {
      batch: newLine.batch,
      location: newLine.location,
      qty,
    });
    setBusy(false);
    if (!res.ok) {
      setNewError(res.error || 'Line add nahi hui.');
      return;
    }
    setNewLine(EMPTY_NEW);
    setAdding(false);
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

  const diffLabel =
    balance.status === 'matched'
      ? 'balanced'
      : balance.status === 'short'
        ? `${formatQty(balance.short)} short`
        : `${formatQty(balance.excess)} excess`;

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

            <div className="grid grid-cols-3 gap-2 mt-3">
              <div>
                <p className="label-xs">Tally total</p>
                <p className={`text-xl font-bold font-mono tabular-nums leading-none mt-1 ${balance.tally < 0 ? 'text-red-400' : 'text-dark-100'}`}>
                  {formatQty(balance.tally)}
                </p>
              </div>
              <div>
                <p className="label-xs">Physical total</p>
                <p className="text-xl font-bold font-mono tabular-nums leading-none mt-1 text-primary-300">
                  {formatQty(balance.physical)}
                </p>
              </div>
              <div>
                <p className="label-xs">Difference</p>
                <p className={`text-xl font-bold font-mono tabular-nums leading-none mt-1 ${
                  balance.status === 'matched' ? 'text-dark-500'
                    : balance.status === 'short' ? 'text-red-400' : 'text-sky-300'
                }`}>
                  {balance.status === 'matched' ? '0' : balance.status === 'short' ? `-${formatQty(balance.short)}` : `+${formatQty(balance.excess)}`}
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-1.5 rounded-lg px-2.5 py-2 border text-[11px] leading-snug ${
              balance.status === 'matched'
                ? 'border-primary-500/25 bg-primary-500/[0.07] text-primary-200'
                : balance.status === 'short'
                  ? 'border-red-500/25 bg-red-500/[0.07] text-red-200'
                  : 'border-sky-500/25 bg-sky-500/[0.07] text-sky-200'
            }">
              {balance.status === 'matched' ? <Scale size={12} className="shrink-0" />
                : balance.status === 'short' ? <TrendingDown size={12} className="shrink-0" />
                  : <TrendingUp size={12} className="shrink-0" />}
              <span>
                {balance.status === 'matched'
                  ? 'Overall balanced — physical total Tally ke barabar hai.'
                  : balance.status === 'short'
                    ? `Overall ${formatQty(balance.short)} SHORT hai — ek jagah kam kiya to dusri jagah +${formatQty(balance.short)} milna chahiye tha, nahi mila.`
                    : `Overall ${formatQty(balance.excess)} EXCESS hai — Tally se zyada mila.`}
              </span>
            </div>

            <p className="text-[10px] text-dark-500 mt-1.5 flex items-start gap-1">
              <Sigma size={10} className="mt-0.5 shrink-0" />
              Overall qty alag se edit nahi hoti — har batch ki physical line se hi banti hai.
            </p>

            <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
              <span className="chip chip-muted"><Layers size={10} /> {batches.length} batches</span>
              {newLines.length > 0 && <span className="chip chip-info">+{newLines.length} extra</span>}
              <span className="chip chip-muted"><MapPin size={10} /> {stats.locations} godowns</span>
              <span className="chip chip-accent"><Check size={10} /> {stats.matched} matched</span>
              {stats.changed > 0 && <span className="chip chip-warn"><AlertTriangle size={10} /> {stats.changed} changed</span>}
              {stats.pending > 0 && <span className="chip chip-info">{stats.pending} pending</span>}
            </div>

            <div className="flex flex-wrap gap-2 mt-3.5">
              <button onClick={markAll} disabled={busy || batches.length === 0} className="btn-secondary btn-sm">
                <CheckCheck size={14} /> Sab match
              </button>
              <button onClick={() => { setAdding(a => !a); setNewError(''); }} className="btn-secondary btn-sm">
                <Plus size={14} /> Extra qty line
              </button>
              <button onClick={() => navigate('/jv')} className="btn-ghost btn-sm !border-dark-700">
                <FileSpreadsheet size={14} /> JV
                {changedChecks.length > 0 && (
                  <span className="chip chip-warn !py-0 !px-1.5">{changedChecks.length}</span>
                )}
              </button>
            </div>
          </div>

          {/* Extra physical line form */}
          {adding && (
            <div className="card !p-3.5 border-sky-500/30 bg-sky-500/[0.04] animate-fadeIn">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Plus size={13} className="text-sky-300" /> Physical me extra line mili
                </p>
                <button onClick={() => setAdding(false)} className="text-dark-500 hover:text-white">
                  <X size={14} />
                </button>
              </div>
              <p className="text-[10px] text-dark-500 mt-1 leading-relaxed">
                Jo batch / godown Tally me hi nahi tha. Ye qty overall me add hogi — shortage cover karne ke liye.
              </p>
              <div className="grid grid-cols-2 gap-2 mt-2.5">
                <div>
                  <label className="input-label">Batch</label>
                  <input
                    value={newLine.batch}
                    onChange={e => setNewLine(v => ({ ...v, batch: e.target.value }))}
                    placeholder="MR-1234"
                    className="input-field h-10 text-[13px] font-mono"
                  />
                </div>
                <div>
                  <label className="input-label">Godown</label>
                  <input
                    value={newLine.location}
                    onChange={e => setNewLine(v => ({ ...v, location: e.target.value }))}
                    placeholder="W1-D9"
                    className="input-field h-10 text-[13px] font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="input-label">Qty</label>
                  <input
                    value={newLine.qty}
                    onChange={e => setNewLine(v => ({ ...v, qty: e.target.value }))}
                    inputMode="decimal"
                    placeholder="2"
                    className="input-field h-10 text-[13px] font-mono"
                  />
                </div>
              </div>
              {newError && (
                <p className="text-2xs text-red-300 mt-2 flex items-center gap-1.5">
                  <AlertTriangle size={11} /> {newError}
                </p>
              )}
              <button onClick={addLine} disabled={busy} className="btn-primary btn-sm w-full mt-2.5">
                <Check size={14} /> Line add karein
              </button>
            </div>
          )}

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
                            <p className="input-hint">
                              Tally: <span className="font-mono">{formatQty(b.qty)}</span> · difference{' '}
                              <span className="font-mono">{formatQty(Number(draft.qty) - b.qty)}</span> (overall me adjust hoga)
                            </p>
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
                        Jo field nahi badla wo Tally ki value hi rahegi. Qty change overall total me turant dikhega.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Extra physical lines (Tally me nahi thi) */}
            {newLines.map(c => (
              <div key={c.id} className="rounded-xl border border-sky-500/30 bg-sky-500/[0.05] overflow-hidden">
                <div className="flex items-center gap-2.5 px-3 py-2.5">
                  <span className="w-8 h-8 rounded-lg grid place-items-center border bg-sky-500/10 border-sky-500/20 text-sky-300 shrink-0">
                    <Plus size={14} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className="font-mono text-[12.5px] font-semibold text-dark-100">{c.newBatch}</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="inline-flex items-center gap-1 text-[10px] text-dark-400 font-mono">
                        <MapPin size={9} /> {c.newLocation}
                      </span>
                      <span className="chip chip-info !py-0 !px-1.5">Tally me nahi tha</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold font-mono tabular-nums leading-none text-sky-200">+{formatQty(c.newQty ?? 0)}</p>
                    <p className="text-[9px] uppercase tracking-wide text-dark-500 mt-1">extra qty</p>
                  </div>
                  <button
                    onClick={() => verifyService.revert(c.batchId)}
                    title="Extra line hatao"
                    className="w-9 h-9 grid place-items-center rounded-lg border border-dark-700 text-dark-500 hover:text-red-300 hover:border-red-500/40 transition-colors shrink-0"
                  >
                    <Undo2 size={14} />
                  </button>
                </div>
              </div>
            ))}

            {batches.length === 0 && newLines.length === 0 && (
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
                        {c.isNew ? c.newBatch : (c.tallyBatch || '(no batch)')}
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
                      {c.isNew ? (
                        <>
                          <p className="text-[10px] text-sky-200/90 font-mono">nayi line +{formatQty(c.newQty ?? 0)} @ {c.newLocation}</p>
                        </>
                      ) : (
                        <>
                          {c.batchChanged && (
                            <p className="text-[10px] text-amber-200/90 font-mono">batch {c.tallyBatch || '—'} → {c.newBatch}</p>
                          )}
                          {c.locationChanged && (
                            <p className="text-[10px] text-amber-200/90 font-mono">godown {c.tallyLocation || '—'} → {c.newLocation}</p>
                          )}
                          {c.qtyChanged && (
                            <p className="text-[10px] text-amber-200/90 font-mono">qty {formatQty(c.tallyQty)} → {formatQty(c.newQty ?? 0)}</p>
                          )}
                        </>
                      )}
                      <p className="text-[9px] text-dark-500">{formatDateTime(c.checkedAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Net balance card */}
          <div className="card !p-3">
            <p className="label-xs">Net overall</p>
            <div className="flex items-center justify-between mt-1.5">
              <span className="text-[11px] text-dark-400">Tally</span>
              <span className="text-[12px] font-mono tabular-nums text-dark-200">{formatQty(balance.tally)}</span>
            </div>
            <div className="flex items-center justify-between mt-1">
              <span className="text-[11px] text-dark-400">Physical</span>
              <span className="text-[12px] font-mono tabular-nums text-primary-300">{formatQty(balance.physical)}</span>
            </div>
            <div className="flex items-center justify-between mt-1 pt-1.5 border-t border-dark-700">
              <span className="text-[11px] text-dark-300 font-semibold">Difference</span>
              <span className={`text-[12px] font-mono tabular-nums font-bold ${
                balance.status === 'matched' ? 'text-dark-400' : balance.status === 'short' ? 'text-red-400' : 'text-sky-300'
              }`}>
                {diffLabel}
              </span>
            </div>
            <p className="text-[9.5px] text-dark-500 mt-1.5 leading-relaxed">
              Ek batch me kam kiya to dusri jagah milna chahiye (ya extra line add karein) — warna overall short rahega.
            </p>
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
        </div>
      </div>
    </motion.div>
  );
}
