import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft, FileSpreadsheet, Download, Search, MapPin, Barcode,
  Info, CheckCheck, Calendar, TrendingDown, TrendingUp, Scale,
} from 'lucide-react';
import { useAllChecks, useItems, useJvChecks } from '@/hooks/useStock';
import { overallBalance } from '@/utils/verifyMath';
import { buildJvRows, downloadJvCsv, downloadJvExcel, JV_HEADERS } from '@/utils/jvExport';
import { formatQty } from '@/utils/dateUtils';

export function Jv() {
  const navigate = useNavigate();
  const checks = useJvChecks();
  const allChecks = useAllChecks();
  const items = useItems();
  const net = useMemo(() => overallBalance(items, allChecks), [items, allChecks]);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState<'csv' | 'xlsx' | null>(null);

  const rows = useMemo(() => {
    const all = buildJvRows(checks);
    const q = filter.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      r =>
        r.code.toLowerCase().includes(q) ||
        r.batch.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.newBatch.toLowerCase().includes(q) ||
        r.newLocation.toLowerCase().includes(q)
    );
  }, [checks, filter]);

  const exportCsv = () => downloadJvCsv(rows);
  const exportExcel = async () => {
    setBusy('xlsx');
    try {
      await downloadJvExcel(rows);
    } finally {
      setBusy(null);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3 max-w-4xl">
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-2xs font-semibold text-dark-400 hover:text-white transition-colors"
      >
        <ArrowLeft size={13} /> Wapas
      </button>

      {/* Header */}
      <div className="card !p-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl grid place-items-center bg-primary-500/10 border border-primary-500/25 shrink-0">
            <FileSpreadsheet size={18} className="text-primary-300" />
          </span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[15px] font-bold text-white">JV register</h2>
            <p className="text-2xs text-dark-500 mt-0.5">
              Physical verification me mile differences — batch / godown / qty
            </p>
          </div>
          <span className="chip chip-accent shrink-0">{rows.length} rows</span>
        </div>

        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={exportExcel} disabled={busy !== null || rows.length === 0} className="btn-primary btn-sm">
            <Download size={14} /> {busy === 'xlsx' ? 'Ban raha hai…' : 'Excel'}
          </button>
          <button onClick={exportCsv} disabled={rows.length === 0} className="btn-secondary btn-sm">
            <Download size={14} /> CSV
          </button>
          {rows.length > 0 && (
            <span className="chip chip-muted self-center">
              <Calendar size={10} /> {rows[0].date}
            </span>
          )}
        </div>

        <p className="text-[10px] text-dark-500 mt-3 flex items-start gap-1.5 leading-relaxed">
          <Info size={11} className="mt-0.5 shrink-0" />
          <span>
            Naya Tally import karne par ye register reset ho jayega (record tab tak safe rehta hai).
            Sirf physical differences yahan aate hain — jo batch Tally se match hai usme kuch nahi bharta.
          </span>
        </p>
      </div>

      {/* Net overall — short / excess */}
      {allChecks.length > 0 && (
        <div className="card !p-4">
          <div className="flex items-center justify-between">
            <p className="label-xs">Net overall qty</p>
            <span className={`chip ${
              net.status === 'matched' ? 'chip-accent' : net.status === 'short' ? 'chip-warn' : 'chip-info'
            }`}>
              {net.status === 'matched'
                ? 'balanced'
                : net.status === 'short'
                  ? `${formatQty(net.short)} short`
                  : `${formatQty(net.excess)} excess`}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-2.5">
            <div>
              <p className="text-[10px] text-dark-500 uppercase tracking-wide">Tally</p>
              <p className="text-base font-bold font-mono tabular-nums text-dark-200 mt-0.5">{formatQty(net.tally)}</p>
            </div>
            <div>
              <p className="text-[10px] text-dark-500 uppercase tracking-wide">Physical</p>
              <p className="text-base font-bold font-mono tabular-nums text-primary-300 mt-0.5">{formatQty(net.physical)}</p>
            </div>
            <div>
              <p className="text-[10px] text-dark-500 uppercase tracking-wide">Difference</p>
              <p className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                net.status === 'matched' ? 'text-dark-400' : net.status === 'short' ? 'text-red-400' : 'text-sky-300'
              }`}>
                {net.diff === 0 ? '0' : net.diff > 0 ? `+${formatQty(net.diff)}` : formatQty(net.diff)}
              </p>
            </div>
          </div>

          {net.perItem.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-dark-700 space-y-1">
              {net.perItem.slice(0, 6).map(row => (
                <div key={row.itemId} className="flex items-center gap-2">
                  {row.balance.status === 'short'
                    ? <TrendingDown size={11} className="text-red-400 shrink-0" />
                    : <TrendingUp size={11} className="text-sky-300 shrink-0" />}
                  <span className="text-[11px] text-dark-300 truncate flex-1">{row.name}</span>
                  <span className={`text-[11px] font-mono tabular-nums shrink-0 ${
                    row.balance.status === 'short' ? 'text-red-300' : 'text-sky-300'
                  }`}>
                    {row.balance.diff > 0 ? `+${formatQty(row.balance.diff)}` : formatQty(row.balance.diff)}
                  </span>
                </div>
              ))}
              {net.perItem.length > 6 && (
                <p className="text-[10px] text-dark-500">+{net.perItem.length - 6} aur items</p>
              )}
            </div>
          )}

          <p className="text-[10px] text-dark-500 mt-2 flex items-start gap-1.5 leading-relaxed">
            <Scale size={10} className="mt-0.5 shrink-0" />
            Overall qty batch lines se banti hai — ek jagah kam, dusri jagah na mila to yahi short dikhta hai.
          </p>
        </div>
      )}

      {/* Filter */}
      {checks.length > 3 && (
        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark-500" />
          <input
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Code / batch / godown filter..."
            className="input-field pl-9 h-10 text-[13px]"
          />
        </div>
      )}

      {/* Table */}
      {rows.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="empty-icon"><CheckCheck size={22} /></div>
            <div>
              <p className="text-sm font-semibold text-dark-200">JV khali hai</p>
              <p className="text-2xs text-dark-500 mt-1.5 max-w-xs mx-auto leading-relaxed">
                Jab aap batch verification me koi change karenge (batch / godown / qty), wo yahan JV row ban jayega.
              </p>
            </div>
            <button onClick={() => navigate('/verify')} className="btn-secondary btn-sm">Verification kholein</button>
          </div>
        </div>
      ) : (
        <div className="card !p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px]">
              <thead>
                <tr className="bg-dark-900/60 border-b border-dark-700">
                  {JV_HEADERS.map(h => (
                    <th
                      key={h}
                      className={`px-2.5 py-2 text-left font-semibold text-2xs uppercase tracking-[0.06em] text-dark-500 whitespace-nowrap ${
                        h === 'Qty' ? 'text-right' : ''
                      }`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-700/50">
                {rows.map((r, i) => (
                  <tr key={i} className="hover:bg-dark-700/20">
                    <td className="px-2.5 py-2 text-dark-400 font-mono whitespace-nowrap">{r.date}</td>
                    <td className="px-2.5 py-2 text-dark-100 max-w-[220px] truncate" title={r.code}>{r.code}</td>
                    <td className="px-2.5 py-2 font-mono text-dark-200 whitespace-nowrap">{r.batch || '—'}</td>
                    <td className="px-2.5 py-2 font-mono whitespace-nowrap">
                      {r.newBatch ? <span className="text-amber-300">{r.newBatch}</span> : null}
                    </td>
                    <td className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${r.flags.qty ? 'text-amber-300 font-semibold' : 'text-white'}`}>
                      {formatQty(r.qty)}
                    </td>
                    <td className="px-2.5 py-2 font-mono text-dark-300 whitespace-nowrap">{r.location || '—'}</td>
                    <td className="px-2.5 py-2 font-mono whitespace-nowrap">
                      {r.newLocation ? <span className="text-amber-300">{r.newLocation}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Legend */}
      {rows.length > 0 && (
        <div className="card !p-3 space-y-1.5">
          <p className="label-xs">Rule</p>
          <p className="text-[10.5px] text-dark-400 flex items-start gap-1.5 leading-relaxed">
            <Barcode size={11} className="mt-0.5 shrink-0 text-amber-300" />
            Batch change hua to <span className="text-dark-200">New Batch</span> column bharta hai, warna khali.
          </p>
          <p className="text-[10.5px] text-dark-400 flex items-start gap-1.5 leading-relaxed">
            <MapPin size={11} className="mt-0.5 shrink-0 text-amber-300" />
            Sirf godown change hua to <span className="text-dark-200">New Location</span> bharta hai.
          </p>
          <p className="text-[10.5px] text-dark-400 flex items-start gap-1.5 leading-relaxed">
            <CheckCheck size={11} className="mt-0.5 shrink-0 text-primary-300" />
            Qty me change hua to physical qty, warna Tally ki qty (batch/godown change hone par bhi Tally qty).
          </p>
        </div>
      )}
    </motion.div>
  );
}
