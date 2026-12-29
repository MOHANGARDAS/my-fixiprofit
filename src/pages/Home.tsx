import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Package, Boxes, ScanSearch, ArrowRight, FileSpreadsheet,
  Search, Layers, CheckCircle2, AlertTriangle, MapPin,
} from 'lucide-react';
import { useStats, useAllBatches, useAllChecks, useItems } from '@/hooks/useStock';
import { overallBalance } from '@/utils/verifyMath';
import { formatQty } from '@/utils/dateUtils';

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
      <p className="text-[26px] leading-8 font-bold tracking-tight text-white font-mono tabular-nums">{value}</p>
      {hint && <p className="text-2xs text-dark-500 leading-tight">{hint}</p>}
    </div>
  );
}

export function Home() {
  const navigate = useNavigate();
  const stats = useStats();
  const batches = useAllBatches();
  const checks = useAllChecks();
  const items = useItems();
  const net = overallBalance(items, checks);
  const [q, setQ] = useState('');

  const matched = checks.filter(c => c.status === 'matched').length;
  const changed = checks.filter(c => c.status === 'changed').length;
  const verified = matched + changed;
  const pending = Math.max(batches.length - verified, 0);
  const pct = batches.length ? Math.round((verified / batches.length) * 100) : 0;

  const goSearch = () => navigate(q.trim() ? `/verify?q=${encodeURIComponent(q.trim())}` : '/verify');

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4 pb-4 max-w-4xl"
    >
      {/* ===== Search first: code → item → batch verification ===== */}
      <div className="relative rounded-3xl overflow-hidden border border-primary-500/30 bg-gradient-to-br from-primary-500/[0.16] via-primary-500/[0.06] to-transparent p-4 sm:p-5">
        <div className="absolute -right-16 -top-20 w-56 h-56 rounded-full bg-primary-500/10 blur-3xl pointer-events-none" />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl grid place-items-center bg-gradient-to-b from-primary-400 to-primary-600 shadow-glow shrink-0">
              <ScanSearch size={18} className="text-white" strokeWidth={2.3} />
            </span>
            <div>
              <p className="text-[15px] font-bold text-white tracking-[-0.01em]">Batch-wise verification</p>
              <p className="text-2xs text-dark-400 mt-0.5">Code daalein → item khulega → har batch OK / change</p>
            </div>
          </div>

          <div className="mt-3.5 flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-500" />
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && goSearch()}
                placeholder="Item code / batch / godown"
                className="input-field pl-10 h-12 text-[15px]"
              />
            </div>
            <button onClick={goSearch} className="btn-primary px-4 h-12">
              <ArrowRight size={17} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2.5">
            <span className="inline-flex items-center gap-1.5 text-2xs text-dark-400">
              <Layers size={11} className="text-primary-400" /> har batch alag
            </span>
            <span className="inline-flex items-center gap-1.5 text-2xs text-dark-400">
              <MapPin size={11} className="text-primary-400" /> godown + qty ke saath
            </span>
            <span className="inline-flex items-center gap-1.5 text-2xs text-dark-400">
              <FileSpreadsheet size={11} className="text-primary-400" /> change → JV
            </span>
          </div>
        </div>
      </div>

      {/* ===== KPIs (qty only, no ₹) ===== */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <KpiCard icon={Package} label="Stock Items" value={String(stats.totalItems)} tone="accent" hint="master items" />
        <KpiCard icon={Boxes} label="Total Qty" value={formatQty(stats.totalQty)} hint="saare batch milakar" />
        <KpiCard
          icon={FileSpreadsheet}
          label="JV Rows"
          value={String(changed)}
          hint={changed > 0 ? 'physical differences' : 'abhi koi difference nahi'}
          tone={changed > 0 ? 'warn' : 'neutral'}
        />
      </div>

      {/* ===== Verification progress (batch level) ===== */}
      {batches.length > 0 && (
        <div className="card space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg grid place-items-center bg-primary-500/[0.12] border border-primary-500/25">
                <CheckCircle2 size={15} className="text-primary-300" />
              </span>
              <div>
                <p className="text-[13px] font-semibold text-white">Verification progress</p>
                <p className="text-2xs text-dark-500">
                  <span className="num">{verified}</span> / <span className="num">{batches.length}</span> batches checked
                </p>
              </div>
            </div>
            <button onClick={() => navigate('/verify')} className="text-2xs font-semibold text-primary-300 hover:text-primary-200">
              Kholen
            </button>
          </div>

          <div className="h-2 rounded-full bg-dark-700 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-400 transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>

          {net.status !== 'matched' && (
            <p className={`text-[11px] font-semibold flex items-center gap-1.5 ${
              net.status === 'short' ? 'text-red-300' : 'text-sky-300'
            }`}>
              <AlertTriangle size={12} />
              Overall {net.status === 'short' ? `${formatQty(net.short)} short` : `${formatQty(net.excess)} excess`}
              {' '}· physical {formatQty(net.physical)} vs Tally {formatQty(net.tally)}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip chip-accent">{matched} matched</span>
            {changed > 0 && <span className="chip chip-warn"><AlertTriangle size={10} /> {changed} changed</span>}
            {pending > 0 && <span className="chip chip-muted">{pending} pending</span>}
            <button
              onClick={() => navigate('/jv')}
              className="chip chip-info ml-auto inline-flex items-center gap-1 hover:brightness-110"
            >
              <FileSpreadsheet size={10} /> JV register
            </button>
          </div>
        </div>
      )}

      {/* ===== Empty state ===== */}
      {!stats.hasData && (
        <div className="card">
          <div className="empty-state">
            <div className="empty-icon">
              <Package size={24} />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Shuru karein: Tally se stock import</p>
              <p className="text-xs text-dark-400 max-w-xs mx-auto mt-1.5 leading-relaxed">
                Tally import ab Settings me hai — Stock Summary (Excel / CSV) wahan se import karein.
                Uske baad code search aur batch-wise verification kaam karegi.
              </p>
            </div>
            <button onClick={() => navigate('/settings')} className="btn-primary btn-sm mt-1">
              <FileSpreadsheet size={15} /> Settings me import
            </button>
          </div>
        </div>
      )}

      {/* ===== Data freshness ===== */}
      {stats.lastImport && (
        <p className="text-2xs text-dark-500 px-1 text-center">
          Last Tally import · <span className="num">{stats.lastImport.itemCount}</span> items ·{' '}
          {new Date(stats.lastImport.importedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
        </p>
      )}
    </motion.div>
  );
}
