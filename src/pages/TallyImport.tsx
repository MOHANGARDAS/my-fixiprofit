import { Fragment, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, ArrowRight,
  RefreshCw, ArrowLeft, Replace, GitMerge, CloudDownload, Cloud,
  ChevronDown, MapPin, Barcode, Layers, Info, Sigma, Hash, ShieldCheck,
} from 'lucide-react';
import { parseTallyFile, type ParseResult } from '@/utils/tallyParser';
import { importService } from '@/database/db';
import {
  getSavedMasterFile, saveMasterFile, pickDriveFile, fetchDriveFileAsFile,
  type DriveSourceFile,
} from '@/utils/driveImport';
import { useBackup } from '@/context/BackupContext';
import { formatQty, formatDateTime } from '@/utils/dateUtils';

type Stage = 'upload' | 'preview' | 'done';

/** Warnings that mean "check this", vs. plain informational notes. */
function isRiskNote(text: string): boolean {
  return /match nahi|skip kar di gayi|best-effort|auto-detect|nahi mila/i.test(text);
}

function StatTile({ icon: Icon, value, label }: { icon: typeof Layers; value: string | number; label: string }) {
  return (
    <div className="rounded-xl border border-dark-700 bg-dark-900/50 px-3 py-2.5">
      <div className="flex items-center gap-1.5">
        <Icon size={11} className="text-dark-500" />
        <span className="text-2xs uppercase tracking-[0.08em] text-dark-500 font-semibold">{label}</span>
      </div>
      <p className="mt-1 text-lg font-bold text-white font-mono tabular-nums leading-none">{value}</p>
    </div>
  );
}

export function TallyImport() {
  const navigate = useNavigate();
  const { isGoogleConnected, connectGoogle } = useBackup();
  const fileInput = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>('upload');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [importError, setImportError] = useState('');
  const [doneInfo, setDoneInfo] = useState<{ itemCount: number; newItems?: number; updatedItems?: number } | null>(null);
  const [showAllPreview, setShowAllPreview] = useState(false);
  const [openPreviewItems, setOpenPreviewItems] = useState<Set<number>>(new Set());
  const [dragOver, setDragOver] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);

  // Google Drive master inventory
  const [savedDriveFile, setSavedDriveFile] = useState<DriveSourceFile | null>(getSavedMasterFile());
  const [driveBusy, setDriveBusy] = useState<null | 'picker' | 'download'>(null);
  const [driveError, setDriveError] = useState('');

  const handleFile = async (f: File) => {
    setFile(f);
    setParsing(true);
    setImportError('');
    setShowAllPreview(false);
    setNotesOpen(false);
    try {
      const res = await parseTallyFile(f);
      setResult(res);
      setStage('preview');
    } catch (e: any) {
      setImportError(e?.message || 'File parse nahi ho saki.');
      setStage('upload');
    } finally {
      setParsing(false);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  // ---------- Google Drive import ----------
  const importFromDrive = async (pickNew: boolean) => {
    setDriveError('');
    let src: DriveSourceFile | null = pickNew ? null : getSavedMasterFile();

    if (!src) {
      setDriveBusy('picker');
      try {
        if (!isGoogleConnected) {
          const c = await connectGoogle();
          if (!c.success) {
            setDriveError(c.error || 'Google connect nahi hua');
            setDriveBusy(null);
            return;
          }
        }
        const picked = await pickDriveFile();
        if (!picked) { setDriveBusy(null); return; } // user cancelled
        src = { id: picked.id, name: picked.name, savedAt: new Date().toISOString() };
      } catch (e: any) {
        setDriveError(
          e?.name === 'DriveAuthError'
            ? 'Google session expire ho gaya - Settings me dobara Connect karein.'
            : e?.message || 'Drive Picker open nahi hua'
        );
        setDriveBusy(null);
        return;
      }
    }

    setDriveBusy('download');
    try {
      const driveFile = await fetchDriveFileAsFile(src.id, src.name);
      saveMasterFile(src.id, src.name);
      setSavedDriveFile({ ...src });
      setDriveBusy(null);
      await handleFile(driveFile);
    } catch (e: any) {
      setDriveError(e?.message || 'Drive se file download nahi hui. "Change File" se dobara select karein.');
      setDriveBusy(null);
    }
  };

  const runImport = async () => {
    if (!result || !file) return;
    setImporting(true);
    setImportError('');
    try {
      if (mode === 'replace') {
        const r = await importService.replaceAll(result.items, file.name);
        setDoneInfo(r);
      } else {
        const r = await importService.merge(result.items, file.name);
        setDoneInfo(r);
      }
      setStage('done');
    } catch (e: any) {
      setImportError(e?.message || 'Import fail hua.');
    } finally {
      setImporting(false);
    }
  };

  const reset = () => {
    setStage('upload');
    setFile(null);
    setResult(null);
    setDoneInfo(null);
    setImportError('');
    setShowAllPreview(false);
    setOpenPreviewItems(new Set());
  };

  const previewItems = result ? (showAllPreview ? result.items : result.items.slice(0, 20)) : [];

  const togglePreviewItem = (idx: number) => {
    setOpenPreviewItems(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx); else next.add(idx);
      return next;
    });
  };

  const previewTotalQty = result ? result.items.reduce((s, i) => s + i.qty, 0) : 0;
  const previewBatchRows = result ? result.batchRows ?? 0 : 0;
  const previewLocations = result ? result.locationCount ?? 0 : 0;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3.5 pb-4 max-w-3xl">
      <button
        onClick={() => navigate('/')}
        className="inline-flex items-center gap-1.5 text-2xs font-semibold text-dark-400 hover:text-white transition-colors"
      >
        <ArrowLeft size={13} /> Home
      </button>

      {/* ===== Upload stage ===== */}
      {stage === 'upload' && (
        <>
          {/* Google Drive master inventory */}
          <div className="card space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl grid place-items-center bg-sky-500/10 border border-sky-500/20 shrink-0">
                <CloudDownload size={17} className="text-sky-300" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-[13px] font-semibold text-white">Master Inventory from Drive</h3>
                <p className="text-2xs text-dark-500 mt-0.5">Drive me rakhi stock file seedha import karein</p>
              </div>
              {isGoogleConnected && (
                <span className="chip chip-accent shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary-400" /> connected
                </span>
              )}
            </div>

            {savedDriveFile ? (
              <div className="flex items-center gap-2.5 p-2.5 rounded-xl border border-dark-700 bg-dark-900/50">
                <FileSpreadsheet size={15} className="text-primary-300 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-dark-200 truncate">{savedDriveFile.name}</p>
                  <p className="text-[10px] text-dark-500">Saved · {formatDateTime(savedDriveFile.savedAt)}</p>
                </div>
              </div>
            ) : (
              <p className="text-2xs text-dark-400 leading-relaxed">
                Google Drive picker khulega — apni master inventory file (Excel/CSV) select karein.
                Ek baar select karne par app file yaad rakhta hai, phir ek tap me re-import hota hai.
              </p>
            )}

            {driveError && (
              <div className="p-2.5 rounded-xl border border-red-500/25 bg-red-500/10 flex items-start gap-2">
                <AlertTriangle size={13} className="text-red-400 mt-0.5 shrink-0" />
                <p className="text-2xs text-red-300">{driveError}</p>
              </div>
            )}

            <button
              onClick={() => importFromDrive(!!savedDriveFile ? false : true)}
              disabled={driveBusy !== null || parsing}
              className="btn btn-sm w-full py-2.5 bg-sky-500 text-white hover:bg-sky-400 disabled:opacity-50"
            >
              {driveBusy === 'picker' ? (
                <><RefreshCw size={14} className="animate-spin" /> Drive picker khul raha hai…</>
              ) : driveBusy === 'download' ? (
                <><RefreshCw size={14} className="animate-spin" /> Drive se download ho rahi hai…</>
              ) : savedDriveFile ? (
                <><CloudDownload size={14} /> Import from Drive</>
              ) : (
                <><Cloud size={14} /> Choose File from Drive</>
              )}
            </button>

            {savedDriveFile && (
              <button
                onClick={() => importFromDrive(true)}
                disabled={driveBusy !== null || parsing}
                className="w-full text-2xs text-dark-400 hover:text-white py-0.5"
              >
                Change file…
              </button>
            )}
          </div>

          {/* Manual upload */}
          <div className="card space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl grid place-items-center bg-dark-700/60 border border-dark-700 shrink-0">
                <FileSpreadsheet size={17} className="text-dark-300" />
              </div>
              <div>
                <h3 className="text-[13px] font-semibold text-white">Ya file upload karein</h3>
                <p className="text-2xs text-dark-500 mt-0.5">Stock Summary — batch + godown wise</p>
              </div>
            </div>

            <div
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              onClick={() => fileInput.current?.click()}
              className={`rounded-2xl border-2 border-dashed px-5 py-8 text-center cursor-pointer transition-colors duration-200 ${
                dragOver
                  ? 'border-primary-500 bg-primary-500/[0.07]'
                  : 'border-dark-600 hover:border-primary-500/60 hover:bg-dark-700/20'
              }`}
            >
              <div className="w-11 h-11 rounded-xl mx-auto grid place-items-center bg-dark-700/70 border border-dark-600">
                {parsing ? (
                  <RefreshCw size={20} className="text-primary-300 animate-spin" />
                ) : (
                  <Upload size={20} className="text-dark-300" />
                )}
              </div>
              <p className="text-[13px] font-semibold text-dark-200 mt-3">
                {parsing ? 'Parsing file…' : 'Tap to choose file ya drag & drop'}
              </p>
              <p className="text-2xs text-dark-500 mt-1 font-mono">.xlsx · .xls · .csv</p>
            </div>

            <input
              ref={fileInput}
              type="file"
              accept=".csv,.xlsx,.xls,.txt"
              className="hidden"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />

            {importError && (
              <div className="p-3 rounded-xl border border-red-500/25 bg-red-500/10 flex items-start gap-2">
                <AlertTriangle size={14} className="text-red-400 mt-0.5 shrink-0" />
                <p className="text-2xs text-red-300">{importError}</p>
              </div>
            )}
          </div>

          {/* How to export */}
          <div className="card space-y-2.5">
            <h3 className="label-xs">Tally me export kaise karein</h3>
            <ol className="text-xs text-dark-400 space-y-2">
              {[
                <>Tally me <span className="text-dark-200 font-medium">Stock Summary</span> open karein</>,
                <>Period set karein (jahan tak closing balance chahiye)</>,
                <><span className="text-dark-200 font-medium">Alt+E</span> (Export) → format <span className="text-dark-200 font-medium">Excel</span> ya <span className="text-dark-200 font-medium">CSV</span></>,
                <>File yahan import karein — columns auto-detect ho jayenge</>,
              ].map((step, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-md grid place-items-center bg-dark-700/70 border border-dark-700 text-[10px] font-bold text-dark-300 shrink-0 mt-px">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
            <p className="text-2xs text-dark-500 pt-1 border-t border-dark-700/60">
              Tip: Item name + Quantity columns sabse zaroori hain. Rate / Value optional (stock value ke liye).
            </p>
          </div>
        </>
      )}

      {/* ===== Preview stage ===== */}
      {stage === 'preview' && result && (
        <>
          <div className="card space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl grid place-items-center bg-primary-500/10 border border-primary-500/20 shrink-0">
                  <FileSpreadsheet size={16} className="text-primary-300" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-white truncate">{file?.name}</p>
                  <p className="text-2xs text-dark-500 mt-0.5">
                    {result.items.length} items
                    {previewBatchRows > 0 && ` · ${previewBatchRows} batch/location rows`}
                    {result.headerRow < 0 ? ' · auto-detect' : ''}
                  </p>
                </div>
              </div>
              <button onClick={reset} className="btn-secondary btn-sm shrink-0">Change file</button>
            </div>

            {/* Notices */}
            {result.warnings.length > 0 && (
              <div className="rounded-xl border border-dark-700 bg-dark-900/50 overflow-hidden">
                <button
                  onClick={() => setNotesOpen(o => !o)}
                  className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-dark-700/30 transition-colors"
                >
                  <Info size={13} className="text-sky-300 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-dark-100">
                      {result.warnings.length} import note{result.warnings.length > 1 ? 's' : ''}
                    </p>
                    <p className="text-[10px] text-dark-500">Data safe hai — details dekhein</p>
                  </div>
                  <ChevronDown
                    size={14}
                    className={`text-dark-500 shrink-0 transition-transform duration-200 ${notesOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {notesOpen && (
                  <div className="px-3 pb-2.5 space-y-1.5 border-t border-dark-700/60 pt-2.5 animate-fadeIn">
                    {result.warnings.map((w, i) => (
                      <div
                        key={i}
                        className={`flex items-start gap-2 rounded-lg px-2.5 py-2 border ${
                          isRiskNote(w)
                            ? 'bg-amber-500/[0.07] border-amber-500/20'
                            : 'bg-sky-500/[0.06] border-sky-500/20'
                        }`}
                      >
                        {isRiskNote(w) ? (
                          <AlertTriangle size={11} className="text-amber-300 mt-0.5 shrink-0" />
                        ) : (
                          <Info size={11} className="text-sky-300 mt-0.5 shrink-0" />
                        )}
                        <p className={`text-2xs leading-relaxed ${isRiskNote(w) ? 'text-amber-200' : 'text-sky-200'}`}>
                          {w}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* What was found */}
            <div className="grid grid-cols-3 gap-2">
              <StatTile icon={Layers} value={result.items.length} label="Items" />
              <StatTile icon={Hash} value={previewBatchRows} label="Batch/codes" />
              <StatTile icon={MapPin} value={previewLocations} label="Godowns" />
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary-500/25 bg-primary-500/[0.07] px-3 py-2.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sigma size={13} className="text-primary-300 shrink-0" />
                <span className="text-2xs font-semibold text-primary-200 truncate">
                  Total qty
                  {result.sheetName ? <span className="text-primary-200/60"> · {result.sheetName}</span> : null}
                </span>
              </div>
              <span className="text-sm font-bold text-primary-200 font-mono tabular-nums shrink-0">
                {formatQty(previewTotalQty)}
              </span>
            </div>

            <p className="text-[10px] text-dark-500 px-1">
              {previewBatchRows > 0 ? 'Item tap karke batch / godown breakdown dekhein' : 'Batch breakdown is file me nahi mila'}
            </p>

            {/* Preview table */}
            <div className="rounded-xl border border-dark-700 overflow-hidden bg-dark-900/40">
              <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-dark-800/95 backdrop-blur text-dark-500">
                      <th className="text-left px-3 py-2 font-semibold text-2xs uppercase tracking-wider">Item</th>
                      <th className="text-right px-3 py-2 font-semibold text-2xs uppercase tracking-wider">Qty</th>
                      <th className="text-left px-3 py-2 font-semibold text-2xs uppercase tracking-wider">Unit</th>
                      <th className="text-right px-3 py-2 font-semibold text-2xs uppercase tracking-wider">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-700/50">
                    {previewItems.map((p, i) => {
                      const batchList = p.batches ?? [];
                      const isOpen = openPreviewItems.has(i);
                      return (
                        <Fragment key={i}>
                          <tr
                            className={`${batchList.length > 0 ? 'cursor-pointer hover:bg-dark-700/30' : ''} transition-colors`}
                            onClick={() => batchList.length > 0 && togglePreviewItem(i)}
                          >
                            <td className="px-3 py-2 text-dark-200 max-w-[240px]">
                              <span className="flex items-center gap-1.5">
                                {batchList.length > 0 ? (
                                  <ChevronDown
                                    size={12}
                                    className={`text-dark-500 shrink-0 transition-transform duration-200 ${isOpen ? '' : '-rotate-90'}`}
                                  />
                                ) : (
                                  <span className="w-3 shrink-0" />
                                )}
                                <span className="truncate">{p.name}</span>
                                {batchList.length > 0 && (
                                  <span className="chip chip-muted shrink-0 !px-1.5 !py-0">{batchList.length}</span>
                                )}
                              </span>
                            </td>
                            <td className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${p.qty < 0 ? 'text-red-400' : 'text-white'}`}>
                              {formatQty(p.qty)}
                            </td>
                            <td className="px-3 py-2 text-dark-500">{p.unit || '—'}</td>
                            <td className="px-3 py-2 text-right text-dark-400 font-mono tabular-nums">
                              {p.rate != null ? `₹${p.rate}` : '—'}
                            </td>
                          </tr>
                          {isOpen && batchList.map((b, bi) => (
                            <tr key={`b${bi}`} className="bg-dark-800/40">
                              <td className="px-3 py-1.5 pl-8" colSpan={2}>
                                <span className="flex items-center gap-1.5 flex-wrap">
                                  <Barcode size={9} className={b.batch ? 'text-dark-500' : 'text-dark-600'} />
                                  <span className={`font-mono text-[10px] ${b.batch ? 'text-dark-200' : 'text-dark-500 italic'}`}>
                                    {b.batch || '(no batch)'}
                                  </span>
                                  <span className="flex items-center gap-0.5 text-[10px] text-dark-500 font-mono">
                                    <MapPin size={8} /> {b.location || '—'}
                                  </span>
                                </span>
                              </td>
                              <td className="px-3 py-1.5 text-[10px] text-dark-300 text-right font-mono tabular-nums">
                                {formatQty(b.qty)}
                              </td>
                              <td className="px-3 py-1.5 text-[10px] text-dark-500 text-right font-mono tabular-nums">
                                {b.rate != null ? `₹${b.rate}` : '—'}
                              </td>
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot className="sticky bottom-0">
                    <tr className="bg-dark-800 border-t border-dark-700">
                      <td className="px-3 py-2.5 text-[11px] font-bold text-white">
                        Total <span className="text-dark-500 font-medium">({result.items.length} items)</span>
                      </td>
                      <td className="px-3 py-2.5 text-right text-[11px] font-bold text-primary-300 font-mono tabular-nums">
                        {formatQty(previewTotalQty)}
                      </td>
                      <td />
                      <td className="px-3 py-2.5 text-right text-[10px] text-dark-500 font-mono">
                        {previewBatchRows > 0 ? `${previewBatchRows} rows` : ''}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {result.items.length > 20 && (
                <button
                  onClick={() => setShowAllPreview(!showAllPreview)}
                  className="w-full text-2xs font-semibold text-primary-300 py-2.5 border-t border-dark-700/60 hover:bg-dark-700/40"
                >
                  {showAllPreview ? 'Show less' : `+${result.items.length - 20} more — show all`}
                </button>
              )}
            </div>
          </div>

          {/* Import mode */}
          <div className="card space-y-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheck size={14} className="text-primary-300" />
              <h3 className="text-[13px] font-semibold text-white">Import mode</h3>
            </div>

            <button
              onClick={() => setMode('replace')}
              className={`w-full flex items-start gap-3 p-3 rounded-xl border text-left transition-colors duration-200 ${
                mode === 'replace'
                  ? 'border-primary-500/[0.45] bg-primary-500/[0.07]'
                  : 'border-dark-700 hover:bg-dark-700/30'
              }`}
            >
              <Replace size={17} className={`mt-0.5 shrink-0 ${mode === 'replace' ? 'text-primary-300' : 'text-dark-500'}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white flex items-center gap-1.5 flex-wrap">
                  Replace all
                  <span className="chip chip-accent !py-0 !px-1.5">recommended</span>
                </p>
                <p className="text-2xs text-dark-400 mt-1 leading-relaxed">
                  Purani item list hategi, Tally ki fresh list aayegi. Count sessions / adjustments reset ho jayenge.
                </p>
              </div>
              {mode === 'replace' && <CheckCircle2 size={16} className="text-primary-300 shrink-0 mt-0.5" />}
            </button>

            <button
              onClick={() => setMode('merge')}
              className={`w-full flex items-start gap-3 p-3 rounded-xl border text-left transition-colors duration-200 ${
                mode === 'merge'
                  ? 'border-primary-500/[0.45] bg-primary-500/[0.07]'
                  : 'border-dark-700 hover:bg-dark-700/30'
              }`}
            >
              <GitMerge size={17} className={`mt-0.5 shrink-0 ${mode === 'merge' ? 'text-primary-300' : 'text-dark-500'}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white">Merge with existing</p>
                <p className="text-2xs text-dark-400 mt-1 leading-relaxed">
                  Matching items ki qty Tally se refresh hogi, naye items add honge. Baaki data (adjustments, sessions) safe.
                </p>
              </div>
              {mode === 'merge' && <CheckCircle2 size={16} className="text-primary-300 shrink-0 mt-0.5" />}
            </button>

            {mode === 'merge' && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/[0.07] p-2.5">
                <AlertTriangle size={12} className="text-amber-300 mt-0.5 shrink-0" />
                <p className="text-2xs text-amber-200 leading-relaxed">
                  Merge me matched items ki system qty seedha Tally qty ban jayegi — agar Tally me adjustments post
                  kar diye hain to sahi hai, warna app ke adjustments overwrite ho sakte hain.
                </p>
              </div>
            )}

            {importError && (
              <div className="p-3 rounded-xl border border-red-500/25 bg-red-500/10 flex items-start gap-2">
                <AlertTriangle size={14} className="text-red-400 mt-0.5 shrink-0" />
                <p className="text-2xs text-red-300">{importError}</p>
              </div>
            )}

            <button onClick={runImport} disabled={importing} className="btn-primary w-full">
              {importing ? (
                <><RefreshCw size={15} className="animate-spin" /> Importing…</>
              ) : (
                <>Import {result.items.length} items <ArrowRight size={15} /></>
              )}
            </button>
          </div>
        </>
      )}

      {/* ===== Done stage ===== */}
      {stage === 'done' && doneInfo && (
        <div className="card">
          <div className="empty-state !py-8">
            <div className="w-14 h-14 rounded-2xl grid place-items-center bg-primary-500/[0.12] border border-primary-500/30">
              <CheckCircle2 size={28} className="text-primary-300" />
            </div>
            <div>
              <p className="text-base font-bold text-white">Import complete</p>
              <p className="text-xs text-dark-400 mt-1">
                <span className="font-mono tabular-nums text-dark-200">{doneInfo.itemCount}</span> items imported
                {doneInfo.newItems != null && ` · ${doneInfo.newItems} new`}
                {doneInfo.updatedItems != null && ` · ${doneInfo.updatedItems} updated`}
                {previewBatchRows > 0 && ` · ${previewBatchRows} batch/location rows`}
              </p>
              <p className="text-[10px] text-dark-500 mt-1 font-mono">{formatDateTime(new Date().toISOString())}</p>
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={() => navigate('/verify')} className="btn-primary btn-sm">
                Verify stock <ArrowRight size={14} />
              </button>
              <button onClick={reset} className="btn-secondary btn-sm">Import another</button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
