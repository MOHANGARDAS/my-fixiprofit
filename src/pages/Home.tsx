import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Package, Boxes, ScanSearch, Upload, ArrowRight, ArrowUpRight,
  AlertTriangle, CheckCircle2, ClipboardCheck, Search, MapPin, Wallet,
} from 'lucide-react';
import { useStats, useSessions } from '@/hooks/useStock';
import { sessionService } from '@/database/db';
import { formatCurrency, formatQty, formatDateTime } from '@/utils/dateUtils';

function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  icon: typeof Package;
  label: string;
  value: string;
  hint?: string;
  tone?: 'neutral' | 'accent' | 'warn';
}) {
  const iconTone =
    tone === 'accent'
      ? 'text-primary-300 bg-primary-500/10 border-primary-500/20'
      : tone === 'warn'
        ? 'text-amber-300 bg-amber-500/10 border-amber-500/20'
        : 'text-dark-400 bg-dark-700/60 border-dark-700';

  return (
    <div className="stat-card">
      <div className="flex items-center justify-between">
        <span className="label-xs">{label}</span>
        <span className={`w-7 h-7 rounded-lg grid place-items-center border ${iconTone}`}>
          <Icon size={14} strokeWidth={2.2} />
        </span>
      </div>
      <p className="text-[26px] leading-8 font-bold tracking-tight text-white font-mono">{value}</p>
      {hint && <p className="text-2xs text-dark-500 leading-tight">{hint}</p>}
    </div>
  );
}

export function Home() {
  const navigate = useNavigate();
  const stats = useStats();
  const sessions = useSessions();

  const completed = sessions.filter(s => s.status === 'completed').slice(0, 3);

  const startCount = async () => {
    if (!stats.hasData) return;
    const id = await sessionService.create();
    navigate(`/count/${id}`);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4 pb-4 max-w-4xl"
    >
      {/* ===== Primary action: physical verification ===== */}
      <button
        onClick={() => navigate('/verify')}
        className="group relative w-full text-left rounded-3xl overflow-hidden border border-primary-500/30
                   bg-gradient-to-br from-primary-500/[0.16] via-primary-500/[0.06] to-transparent
                   p-5 transition-colors duration-200 hover:border-primary-500/50"
      >
        <div className="absolute -right-16 -top-20 w-56 h-56 rounded-full bg-primary-500/10 blur-3xl pointer-events-none" />
        <div className="relative flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl grid place-items-center bg-gradient-to-b from-primary-400 to-primary-600 shadow-glow shrink-0">
            <ScanSearch size={24} className="text-white" strokeWidth={2.2} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-[15px] font-bold text-white tracking-[-0.01em]">Physical Stock Verification</p>
              <span className="hidden sm:inline-flex chip chip-accent">live</span>
            </div>
            <p className="text-xs text-dark-400 mt-1">
              Batch / code / godown se Tally stock search karein — total ke saath
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3">
              <span className="inline-flex items-center gap-1.5 text-2xs text-dark-400">
                <Search size={12} className="text-primary-400" /> Code → batch-wise rows
              </span>
              <span className="inline-flex items-center gap-1.5 text-2xs text-dark-400">
                <MapPin size={12} className="text-primary-400" /> Godown → saare codes
              </span>
            </div>
          </div>
          <ArrowRight
            size={18}
            className="text-primary-300 shrink-0 mt-1 transition-transform duration-200 group-hover:translate-x-0.5"
          />
        </div>
      </button>

      {/* ===== KPIs ===== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={Package} label="Stock Items" value={String(stats.totalItems)} tone="accent" hint="master items" />
        <KpiCard icon={Boxes} label="Total Qty" value={formatQty(stats.totalQty)} hint="all batches" />
        <KpiCard
          icon={Wallet}
          label="Stock Value"
          value={stats.totalValue > 0 ? formatCurrency(stats.totalValue) : '—'}
          hint="rate set items only"
        />
        <KpiCard
          icon={ScanSearch}
          label="Never Counted"
          value={String(stats.neverCounted)}
          hint={stats.neverCounted > 0 ? 'verification pending' : 'sab count ho chuke'}
          tone={stats.neverCounted > 0 ? 'warn' : 'neutral'}
        />
      </div>

      {/* ===== Active session ===== */}
      {stats.activeSession && (
        <button
          onClick={() => navigate(`/count/${stats.activeSession!.id}`)}
          className="card card-hover w-full text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl grid place-items-center bg-primary-500/[0.12] border border-primary-500/25 shrink-0">
              <ClipboardCheck size={19} className="text-primary-300" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-white truncate">{stats.activeSession.name}</p>
                <span className="chip chip-accent shrink-0">
                  {stats.activeSession.countedItems}/{stats.activeSession.totalItems}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-dark-700 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-400 transition-all duration-500"
                  style={{
                    width: `${stats.activeSession.totalItems
                      ? (stats.activeSession.countedItems / stats.activeSession.totalItems) * 100
                      : 0}%`,
                  }}
                />
              </div>
              <p className="text-2xs text-dark-500 mt-1.5">Counting in progress — tap to continue</p>
            </div>
            <ArrowRight size={17} className="text-dark-500 shrink-0" />
          </div>
        </button>
      )}

      {/* ===== Quick actions ===== */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={startCount}
          disabled={!stats.hasData}
          className="card card-hover text-left disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg grid place-items-center bg-primary-500/[0.12] border border-primary-500/25">
              <ClipboardCheck size={16} className="text-primary-300" />
            </span>
            <span className="text-[13px] font-semibold text-white">Start Count</span>
          </div>
          <p className="text-2xs text-dark-500 mt-2">Naya physical count session</p>
        </button>

        <button onClick={() => navigate('/import')} className="card card-hover text-left">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg grid place-items-center bg-dark-700/60 border border-dark-700">
              <Upload size={16} className="text-sky-300" />
            </span>
            <span className="text-[13px] font-semibold text-white">Tally Import</span>
          </div>
          <p className="text-2xs text-dark-500 mt-2">Excel / CSV / Drive file</p>
        </button>
      </div>

      {/* ===== Last import ===== */}
      {stats.lastImport && (
        <div className="card flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl grid place-items-center bg-dark-700/60 border border-dark-700 shrink-0">
            <Upload size={15} className="text-sky-300" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="label-xs">Last Tally import</p>
            <p className="text-[13px] font-semibold text-white truncate mt-0.5">{stats.lastImport.fileName}</p>
            <p className="text-2xs text-dark-500 mt-0.5">
              {formatDateTime(stats.lastImport.importedAt)} ·{' '}
              <span className="num">{stats.lastImport.itemCount}</span> items · {stats.lastImport.mode}
            </p>
          </div>
          <ArrowUpRight size={16} className="text-dark-500 shrink-0" />
        </div>
      )}

      {/* ===== Empty state ===== */}
      {!stats.hasData && (
        <div className="card">
          <div className="empty-state">
            <div className="empty-icon">
              <Upload size={24} />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Shuru karein: Tally se stock import</p>
              <p className="text-xs text-dark-400 max-w-xs mx-auto mt-1.5 leading-relaxed">
                Tally se Stock Summary export karein (Excel ya CSV) — batch + godown wise —
                phir yahan import karein. Uske baad verification search kaam karegi.
              </p>
            </div>
            <button onClick={() => navigate('/import')} className="btn-primary btn-sm mt-1">
              <Upload size={15} /> Import from Tally
            </button>
          </div>
        </div>
      )}

      {/* ===== Recent sessions ===== */}
      {completed.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="label-xs">Recent sessions</h3>
            <button onClick={() => navigate('/history')} className="text-2xs font-semibold text-primary-300 hover:text-primary-200">
              View all
            </button>
          </div>
          <div className="card !p-1.5 divide-y divide-dark-700/60">
            {completed.map(s => (
              <button
                key={s.id}
                onClick={() => navigate(`/count/${s.id}/review`)}
                className="list-row w-full text-left first:rounded-t-xl last:rounded-b-xl"
              >
                <span className="w-8 h-8 rounded-lg grid place-items-center bg-dark-700/60 border border-dark-700 shrink-0">
                  {s.shortageItems > 0 ? (
                    <AlertTriangle size={15} className="text-amber-400" />
                  ) : (
                    <CheckCircle2 size={15} className="text-primary-400" />
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-semibold text-white truncate">{s.name}</p>
                  <p className="text-2xs text-dark-500 mt-0.5">
                    {formatDateTime(s.completedAt || s.startedAt)} ·{' '}
                    <span className="num">{s.countedItems}/{s.totalItems}</span> counted
                    {s.shortageItems > 0 ? ` · ${s.shortageItems} shortage` : ''}
                    {s.excessItems > 0 ? ` · ${s.excessItems} excess` : ''}
                    {s.shortageItems === 0 && s.excessItems === 0 ? ' · all matched' : ''}
                  </p>
                </div>
                <ArrowRight size={15} className="text-dark-600 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}
