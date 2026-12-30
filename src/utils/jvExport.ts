import { saveAs } from 'file-saver';
import { jvOfCheck } from '@/database/db';
import type { BatchCheck } from '@/types';
import { toDmy } from '@/utils/dateUtils';

/** JV register layout: Date | Code | Batch | New Batch | Qty | Location | New Location
 *  Change na ho to `NA` — register me khaali cell nahi.
 */
export const JV_HEADERS = ['Date', 'Code', 'Batch', 'New Batch', 'Qty', 'Location', 'New Location'];
export const JV_NA = 'NA';

/** Tally naam se item code: pehla token jo code jaisa ho ("AL-13 Acrylic Sheet..." -> "AL-13").
 *  Sirf-digit token (jaise "5 LTR ...") code nahi maana jaata. */
export function itemCode(name: string): string {
  const trimmed = name.trim();
  const first = trimmed.split(/\s+/)[0] ?? '';
  const codeLike = /[a-z]/i.test(first) && /\d/.test(first) && first.length <= 24;
  return codeLike && trimmed.includes(' ') ? first : trimmed;
}

type JvCell = string | number;

export interface JvRow {
  date: string;
  code: string;
  batch: string;
  newBatch: string;
  qty: number;
  location: string;
  newLocation: string;
  /** difference flags - used only for UI badges, never exported */
  flags: { batch: boolean; qty: boolean; location: boolean };
  checkedAt: string;
}

export function buildJvRows(checks: BatchCheck[]): JvRow[] {
  return checks.map(c => {
    const j = jvOfCheck(c);
    return {
      date: toDmy(j.date),
      code: itemCode(j.code),
      batch: j.batch,
      newBatch: j.batchChanged ? j.newBatch : '',
      qty: j.qty,
      location: j.location,
      newLocation: j.locationChanged ? j.newLocation : '',
      flags: { batch: j.batchChanged, qty: j.qtyChanged, location: j.locationChanged },
      checkedAt: c.checkedAt,
    };
  });
}

function jvRowToCells(r: JvRow): JvCell[] {
  return [r.date, r.code, r.batch, r.newBatch || JV_NA, r.qty, r.location, r.newLocation || JV_NA];
}

const csvEscape = (v: JvCell) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function downloadJvCsv(rows: JvRow[], fileName = 'Stock Verify JV.csv') {
  const lines = [JV_HEADERS.join(','), ...rows.map(r => jvRowToCells(r).map(csvEscape).join(','))];
  saveAs(new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }), fileName);
}

export async function downloadJvExcel(rows: JvRow[], fileName = 'Stock Verify JV.xlsx') {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Stock Verify';
  wb.created = new Date();
  const ws = wb.addWorksheet('JV');

  ws.columns = [
    { header: 'Date', key: 'date', width: 13 },
    { header: 'Code', key: 'code', width: 42 },
    { header: 'Batch', key: 'batch', width: 18 },
    { header: 'New Batch', key: 'newBatch', width: 18 },
    { header: 'Qty', key: 'qty', width: 12 },
    { header: 'Location', key: 'location', width: 18 },
    { header: 'New Location', key: 'newLocation', width: 18 },
  ];
  ws.getRow(1).font = { bold: true };

  for (const r of rows) {
    const cells = jvRowToCells(r);
    ws.addRow(cells);
  }

  const buf = await wb.xlsx.writeBuffer();
  saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
}
