import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ClipboardCheck, ArrowRightLeft, AlertTriangle, CheckCircle2, Upload, ChevronRight } from 'lucide-react';
import { useAdjustments, useSessions, useImportHistory } from '@/hooks/useStock';
import { formatQty, formatDateTime } from '@/utils/dateUtils';
import type { StockAdjustment } from '@/types';

type Tab = 'sessions' | 'adjustments' | 'imports';

function AdjustmentRow({ a, onClick }: { a: StockAdjustment; onClick?: () => void }) {
  const diff = a.diffQty;
  const negative = diff < 0;
  return (
    <button
      onClick={onClick}
      className="card card-hover w-full text-left flex items-center gap-3 !py-2.5"
    >
      <span
        className={`w-8 h-8 rounded-lg grid place-items-center border shrink-0 ${
          negative
            ? 'bg-red-500/10 border-red-500/20 text-red-400'
            : 'bg-primary-500/10 border-primary-500/20 text-primary-300'
        }`}
      >
        <ArrowRightLeft size={14} />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-white truncate">{a.itemName}</p>
        <p className="text-2xs text-dark-500 truncate mt-0.5 font-mono tabular-nums">
          {formatQty(a.oldQty)} → {formatQty(a.newQty)}
          <span className="font-sans"> · {a.reason || 'Adjustment'}</span>
        </p>
        <p className="text-[10px] text-dark-600 mt-0.5">{formatDateTime(a.appliedAt)}</p>
      </div>
      <span
        className={`chip shrink-0 ${negative ? 'chip-danger' : 'chip-accent'} !text-[11px]`}
      >
        {diff > 0 ? '+' : ''}{formatQty(diff)}
      </span>
    </button>
  );
}

function MiniStat({ value, label, tone = 'neutral' }: { value: number | string; label: string; tone?: 'neutral' | 'accent' | 'danger' | 'warn' }) {
  const color =
    tone === 'accent' ? 'text-primary-300'
      : tone === 'danger' ? 'text-red-400'
        : tone === 'warn' ? 'text-amber-300'
          : 'text-dark-200';
  return (
    <div className="rounded-lg bg-dark-900/60 border border-dark-700/60 py-1.5 text-center">
      <p className={`text-xs font-bold font-mono tabular-nums ${color}`}>{value}</p>
      <p className="text-[9px] uppercase tracking-[0.06em] text-dark-500 mt-0.5">{label}</p>
    </div>
  );
}

export function History() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('sessions');
  const sessions = useSessions();
  const adjustments = useAdjustments();
  const imports = useImportHistory();

  const completed = sessions.filter(s => s.status === 'completed');

  const tabs: [Tab, string, number][] = [
    ['sessions', 'Sessions', completed.length],
    ['adjustments', 'Adjustments', adjustments.length],
    ['imports', 'Imports', imports.length],
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3 max-w-3xl">
      {/* Segmented tabs */}
      <div className="segmented sticky top-14 z-20">
        {tabs.map(([t, label, count]) => (
          <button
            key={t}
            data-active={tab === t}
            onClick={() => setTab(t)}
            className="segment flex items-center justify-center gap-1.5"
          >
            {label}
            <span className={`text-[10px] font-bold px-1.5 py-px rounded ${tab === t ? 'bg-dark-900/70 text-dark-300' : 'bg-dark-800 text-dark-500'}`}>
              {count}
            </span>
          </button>
        ))}
      </div>

      <div className="space-y-2 pb-4">
        {/* Sessions */}
        {tab === 'sessions' && (
          <>
            {completed.map(s => (
              <button
                key={s.id}
                onClick={() => navigate(`/count/${s.id}/review`)}
                className="card card-hover w-full text-left"
              >
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg grid place-items-center bg-dark-700/60 border border-dark-700 shrink-0">
                    {s.shortageItems > 0
                      ? <AlertTriangle size={15} className="text-amber-400" />
                      : <CheckCircle2 size={15} className="text-primary-400" />}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-white truncate">{s.name}</p>
                    <p className="text-2xs text-dark-500 mt-0.5">{formatDateTime(s.completedAt || s.startedAt)}</p>
                  </div>
                  <ChevronRight size={15} className="text-dark-600 shrink-0" />
                </div>
                <div className="grid grid-cols-4 gap-2 mt-3">
                  <MiniStat value={s.countedItems} label="counted" />
                  <MiniStat value={s.matchedItems} label="matched" tone="accent" />
                  <MiniStat value={s.shortageItems} label="short" tone="danger" />
                  <MiniStat value={s.excessItems} label="excess" tone="warn" />
                </div>
              </button>
            ))}
            {completed.length === 0 && (
              <div className="card">
                <div className="empty-state">
                  <div className="empty-icon"><ClipboardCheck size={22} /></div>
                  <div>
                    <p className="text-sm font-semibold text-dark-200">Koi completed session nahi</p>
                    <p className="text-2xs text-dark-500 mt-1.5">Physical count complete karne par yahan dikhega</p>
                  </div>
                  <button onClick={() => navigate('/count')} className="btn-secondary btn-sm">Count sessions</button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Adjustments */}
        {tab === 'adjustments' && (
          <>
            {adjustments.map(a => (
              <AdjustmentRow key={a.id} a={a} onClick={a.sessionId ? () => navigate(`/count/${a.sessionId}/review`) : undefined} />
            ))}
            {adjustments.length === 0 && (
              <div className="card">
                <div className="empty-state">
                  <div className="empty-icon"><ArrowRightLeft size={22} /></div>
                  <div>
                    <p className="text-sm font-semibold text-dark-200">Abhi tak koi adjustment nahi</p>
                    <p className="text-2xs text-dark-500 mt-1.5">Count review me qty approve karne par log yahan aayega</p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Imports */}
        {tab === 'imports' && (
          <>
            {imports.map(im => (
              <div key={im.id} className="card flex items-center gap-3 !py-2.5">
                <span className="w-8 h-8 rounded-lg grid place-items-center bg-sky-500/10 border border-sky-500/20 shrink-0">
                  <Upload size={14} className="text-sky-300" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-white truncate">{im.fileName}</p>
                  <p className="text-2xs text-dark-500 mt-0.5 font-mono tabular-nums">
                    {im.itemCount} items · {im.newItems} new / {im.updatedItems} updated
                  </p>
                  <p className="text-[10px] text-dark-600 mt-0.5">{formatDateTime(im.importedAt)}</p>
                </div>
                <span className={`chip shrink-0 ${im.mode === 'replace' ? 'chip-info' : 'chip-muted'}`}>{im.mode}</span>
              </div>
            ))}
            {imports.length === 0 && (
              <div className="card">
                <div className="empty-state">
                  <div className="empty-icon"><Upload size={22} /></div>
                  <div>
                    <p className="text-sm font-semibold text-dark-200">Koi Tally import nahi hua</p>
                    <p className="text-2xs text-dark-500 mt-1.5">Pehla import karne par history yahan dikhegi</p>
                  </div>
                  <button onClick={() => navigate('/import')} className="btn-primary btn-sm">Tally Import</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}
