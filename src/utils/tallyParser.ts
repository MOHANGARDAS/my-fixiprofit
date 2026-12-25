import ExcelJS from 'exceljs';

// ============================================================
// Stock file parser (CSV / XLSX / XLS)
//
// Supported shapes:
//   1. "Stock Summary" (batch + location wise)  <-- main format
//        A                        B                C          D       E
//        (blank)                  (blank)          Quantity   Rate    Value
//        ITEM NAME                <location*>      31         5134    159167   <- item total row
//        BATCH CODE               W2-C28-05        1          6463    6463     <- batch row
//        BATCH CODE               W1-D10-30        2          6654    13308    <- batch row
//        (blank)                  WH-01 Bhiwandi   31         5134    159167   <- location row (no batch)
//        Grand Total              (blank)          364325     (blank) 136860570
//      * B on the item row is a stray godown value - it is NOT a batch line,
//        so it must never be imported as stock (it would double the quantity).
//
//   2. Tally Excel export with the name duplicated in A:B
//        ITEM NAME | ITEM NAME | qty | rate | value
//        batch     | godown    | qty | rate | value   (sub row)
//
//   3. Simple flat file: Stock Item | Quantity | Rate | Value
// ============================================================

export interface ParsedBatch {
  /** Batch code ("" when the item has no batch tracking - location-only row) */
  batch: string;
  /** Godown / bin location code */
  location: string;
  qty: number;
  rate?: number;
  value?: number;
}

export interface ParsedTallyItem {
  name: string;
  qty: number;
  unit?: string;
  rate?: number;
  hsn?: string;
  group?: string;
  /** batch/godown breakdown from the stock summary sub-rows */
  batches?: ParsedBatch[];
}

export interface ColumnMapping {
  name: number;
  qty: number;
  unit: number | null;
  rate: number | null;
  value: number | null;
  group: number | null;
  hsn: number | null;
  /** Batch / godown column (the 2nd label column of a stock summary export) */
  secondary?: number | null;
}

/** Which layout was detected in the file */
export type ParsedFormat = 'stock-summary' | 'tally-dup' | 'flat';

export interface ParseResult {
  items: ParsedTallyItem[];
  warnings: string[];
  columnMapping: ColumnMapping | null;
  headerRow: number; // -1 = no header found, heuristic mode
  totalRows: number;
  /** rows consumed as batch/location lines of an item */
  skippedSubRows: number;
  /** total batch/location lines attached to items */
  batchRows: number;
  /** distinct godown / location codes found */
  locationCount: number;
  /** number of items that have no batch/location breakdown */
  itemsWithoutBatches: number;
  format: ParsedFormat;
  sheetName?: string;
}

// ---------- low level helpers ----------

/** Parse a number from messy text: "1,234.56", "(5)" => -5, "150.00 Pc" => 150 */
export function parseNumber(raw: unknown): number | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  s = s.replace(/,/g, '').replace(/\s/g, '');
  // Match leading numeric part e.g. "-150.00" from "-150.00 Pc"
  const m = s.match(/^-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = parseFloat(m[0]);
  if (!Number.isFinite(n)) return null;
  return negative ? -Math.abs(n) : n;
}

/** Split "150.00 Pc" into { qty: 150, unit: 'Pc' } */
function parseQtyWithUnit(raw: unknown): { qty: number | null; unit?: string } {
  if (raw == null) return { qty: null };
  const s = String(raw).trim();
  if (!s) return { qty: null };
  // qty followed by unit letters (e.g. "150.00 Pc", "12.5 kg", "30 Box", "89.00 pcs")
  const m = s.match(/^(-?[\d,.]+(?:\s*\(\s*-?[\d,.]+\s*\))?)\s*([A-Za-z.\u0900-\u097F]{1,12})$/);
  if (m) {
    const qty = parseNumber(m[1]);
    if (qty != null) return { qty, unit: m[2].replace(/\./g, '').trim() || undefined };
  }
  return { qty: parseNumber(s) };
}

function cellText(row: string[] | undefined, idx: number | null | undefined): string {
  if (!row || idx == null || idx < 0) return '';
  const v = row[idx];
  return v == null ? '' : String(v).trim();
}

const TEXT_NOISE_RE = /^(Rs\.?|₹|INR|Dr|Cr)$/i;
function isTextCell(v: unknown): boolean {
  const s = String(v ?? '').trim();
  if (!s) return false;
  if (TEXT_NOISE_RE.test(s)) return false;
  return parseNumber(s) == null;
}

// ---------- file reading ----------

/** Parse CSV text into rows (handles quoted fields with commas/newlines) */
function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const push = () => { row.push(field); field = ''; };
  const endRow = () => { push(); rows.push(row); row = []; };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      push();
    } else if (c === '\n') {
      endRow();
    } else if (c === '\r') {
      // ignore
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) endRow();
  return rows.filter(r => r.some(c => String(c).trim() !== ''));
}

function sheetToRows(ws: ExcelJS.Worksheet): string[][] {
  const rows: string[][] = [];
  ws.eachRow((row, rowNumber) => {
    const values: string[] = [];
    const n = Math.max(row.cellCount, 1);
    for (let c = 1; c <= n; c++) {
      const cell = row.getCell(c);
      // ExcelJS repeats the merged master value in every merged cell. That makes
      // an item/location label show up in the next column too, which used to
      // make the parser pick the wrong layout. Only the master cell is real.
      const master = (cell as any).master as { address?: string } | undefined;
      if (cell.isMerged && master && master.address && master.address !== cell.address) {
        values.push('');
        continue;
      }
      const v = cell.value;
      if (v == null) { values.push(''); continue; }
      if (typeof v === 'object') {
        if ('richText' in v && Array.isArray((v as any).richText)) {
          values.push((v as any).richText.map((t: any) => t?.text ?? '').join(''));
        } else if ('result' in v) {
          values.push(String((v as any).result ?? ''));
        } else if ('text' in v) {
          values.push(String((v as any).text ?? ''));
        } else if (v instanceof Date) {
          values.push(v.toISOString());
        } else {
          values.push(String(v));
        }
      } else {
        values.push(String(v));
      }
    }
    if (values.some(v => v.trim() !== '')) rows[rowNumber - 1] = values;
  });
  return rows.filter(Boolean).map(r => r ?? []);
}

/** Heuristic "does this sheet look like a stock listing" score */
function scoreSheet(rows: string[][]): number {
  let numeric = 0, text = 0;
  for (const r of rows.slice(0, 500)) {
    for (const c of r) {
      const s = String(c ?? '').trim();
      if (!s) continue;
      if (parseNumber(s) != null) numeric++; else text++;
    }
  }
  return numeric * 2 + text;
}

/** Read every worksheet and keep the one that looks most like a stock summary */
async function readWorkbookRows(buf: ArrayBuffer): Promise<{ rows: string[][]; sheetName?: string }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  if (!wb.worksheets.length) return { rows: [] };
  let best: { rows: string[][]; sheetName: string } | null = null;
  let bestScore = -1;
  for (const ws of wb.worksheets) {
    const rows = sheetToRows(ws);
    if (rows.length === 0) continue;
    const score = scoreSheet(rows);
    if (score > bestScore) { bestScore = score; best = { rows, sheetName: ws.name }; }
  }
  return best ? { rows: best.rows, sheetName: best.sheetName } : { rows: [] };
}

// ---------- header detection ----------

const HEADER_HINTS: Record<'name' | 'qty' | 'unit' | 'rate' | 'value' | 'group' | 'hsn', string[]> = {
  name: ['stock item', 'item', 'particular', 'particulars', 'name', 'description', 'product', 'goods', 'material'],
  qty: ['qty', 'quantity', 'balance', 'closing', 'stock', 'physical', 'count', 'units'],
  unit: ['unit', 'uom', 'u.m.', 'measure'],
  rate: ['rate', 'price', 'cost', 'mrp'],
  value: ['value', 'amount', 'worth', 'total'],
  group: ['group', 'category', 'stock group', 'type'],
  hsn: ['hsn', 'hsn/sac', 'sac', 'part no', 'part-no', 'sku'],
};

/** True if the cell looks like a plain number (not header text) */
function isNumericCell(v: unknown): boolean {
  if (v == null) return false;
  const s = String(v).trim();
  if (!s) return false;
  return parseNumber(s) != null && /^[\s\d,.\-()]+$/.test(s);
}

/** Most common "is this column text?" answer for the data area */
function columnIsText(rows: string[][], col: number, startRow: number): boolean {
  let text = 0, filled = 0;
  for (let r = startRow; r < Math.min(rows.length, startRow + 300); r++) {
    const v = String(rows[r]?.[col] ?? '').trim();
    if (!v) continue;
    filled++;
    if (isTextCell(v)) text++;
  }
  return filled > 0 && text / filled >= 0.5;
}

/** First row that clearly holds data (>=2 plain numbers) - header scan stops there */
function headerScanWindow(rows: string[][]): number {
  const max = Math.min(rows.length, 20);
  for (let r = 0; r < max; r++) {
    const nums = (rows[r] ?? []).filter(c => isNumericCell(c)).length;
    if (nums >= 2) return r;
  }
  return max;
}

/** Header cells are short labels without digits ("Quantity", "Rate", "Closing Balance") */
function headerLabel(raw: unknown): string {
  const s = String(raw ?? '').toLowerCase().trim();
  if (!s || s.length > 22) return '';
  if (/\d/.test(s)) return '';
  return s;
}

const HEADER_FIELDS = ['qty', 'rate', 'value', 'unit', 'group', 'hsn'] as const;

/**
 * Detect the header, including Tally's multi-row header:
 *   Particulars | Particulars | Quantity | Rate | Value
 *   Particulars | Particulars | <period>
 *                               | Closing Balance
 * The name column may even be blank (pivot style stock summary) - in that
 * case the text columns to the left of the quantity column are used.
 */
function detectHeader(rows: string[][]): { headerRow: number; mapping: Partial<ColumnMapping> } {
  const limit = headerScanWindow(rows);
  let nameRow = -1, nameIdx = -1;

  type RowHints = Partial<Record<(typeof HEADER_FIELDS)[number], number>> & { secondary?: number };
  const rowsHints: { r: number; hints: RowHints }[] = [];

  for (let r = 0; r < limit; r++) {
    const hints: RowHints = {};
    const cells = rows[r] ?? [];
    for (let c = 0; c < cells.length; c++) {
      const cell = headerLabel(cells[c]);
      if (!cell) continue;
      if (nameRow < 0 && HEADER_HINTS.name.some(h => cell === h || cell.startsWith(h))) {
        nameRow = r; nameIdx = c;
        continue;
      }
      for (const field of HEADER_FIELDS) {
        if (hints[field] != null) continue;
        if (field === 'hsn' && cell === 'code') continue; // "Batch Code" is not HSN
        if (HEADER_HINTS[field].some(h => cell === h || cell.startsWith(h))) {
          hints[field] = c;
          break;
        }
      }
    }
    if (Object.keys(hints).length > 0) rowsHints.push({ r, hints });
  }

  // No usable header at all
  if (nameIdx < 0 && rowsHints.length === 0) return { headerRow: -1, mapping: {} };

  // Best header row = the one with most recognised labels
  let bestRow: { r: number; hints: RowHints } | null = null;
  let bestScore = -1;
  for (const rh of rowsHints) {
    const score = Object.keys(rh.hints).length;
    if (score > bestScore) { bestScore = score; bestRow = rh; }
  }
  const hints: RowHints = { ...(bestRow?.hints ?? {}) };
  let headerRow = bestRow ? bestRow.r : nameRow;

  // A multi-row header may spread qty/rate/value over the next couple of rows
  if (bestRow) {
    for (const rh of rowsHints) {
      if (rh.r <= bestRow.r || rh.r > bestRow.r + 3) continue;
      let used = false;
      for (const field of HEADER_FIELDS) {
        if (hints[field] == null && rh.hints[field] != null) { hints[field] = rh.hints[field]; used = true; }
      }
      if (used) headerRow = Math.max(headerRow, rh.r);
    }
  }

  const dataStart = headerRow + 1;

  if (nameIdx < 0) {
    // Pivot style: no "Particulars" label. Use the text columns left of qty.
    const qtyIdx = hints.qty != null ? hints.qty : 1;
    const textCols: number[] = [];
    for (let c = 0; c < qtyIdx; c++) {
      if (columnIsText(rows, c, dataStart)) textCols.push(c);
    }
    if (textCols.length >= 1) nameIdx = textCols[0];
    else nameIdx = Math.max(0, qtyIdx - 1);
    if (textCols.length >= 2) hints.secondary = textCols[1];
  }

  if (hints.qty == null) {
    // Header had a name only - qty is the first numeric column after the name
    const width = Math.max(...rows.slice(0, 30).map(r => r.length), 1);
    for (let c = nameIdx + 1; c < width; c++) {
      let numeric = 0, filled = 0;
      for (let r = dataStart; r < Math.min(rows.length, dataStart + 60); r++) {
        const v = String(rows[r]?.[c] ?? '').trim();
        if (!v) continue;
        filled++;
        if (parseQtyWithUnit(v).qty != null) numeric++;
      }
      if (filled > 0 && numeric / filled >= 0.5) { hints.qty = c; break; }
    }
  }

  const mapping: Partial<ColumnMapping> = {
    name: nameIdx,
    qty: hints.qty ?? undefined,
    unit: hints.unit ?? null,
    rate: hints.rate ?? null,
    value: hints.value ?? null,
    group: hints.group ?? null,
    hsn: hints.hsn ?? null,
    secondary: hints.secondary ?? null,
  };
  return { headerRow, mapping };
}

// ---------- heuristic mode (no usable header) ----------

function heuristicColumns(rows: string[][]): ColumnMapping {
  const sample = rows.slice(0, 40);
  const width = Math.max(...sample.map(r => r.length), 1);
  const nameCol = 0;

  let qtyCol = -1, qtyUnitCol: number | null = null;
  for (let c = nameCol + 1; c < width; c++) {
    let numericLike = 0, filled = 0;
    for (const r of sample) {
      const v = r[c];
      if (v == null || String(v).trim() === '') continue;
      filled++;
      if (parseQtyWithUnit(v).qty != null) numericLike++;
    }
    if (filled > 0 && numericLike / filled >= 0.5 && numericLike >= 2) { qtyCol = c; break; }
  }
  if (qtyCol === -1) qtyCol = nameCol + 1;
  for (let c = qtyCol + 1; c < width; c++) {
    let unitLike = 0, filled = 0;
    for (const r of sample) {
      const v = String(r[c] ?? '').trim();
      if (!v) continue;
      filled++;
      if (/^[A-Za-z.\u0900-\u097F]{1,8}$/.test(v)) unitLike++;
    }
    if (filled > 0 && unitLike / filled >= 0.6) { qtyUnitCol = c; break; }
  }

  // A text column between name and qty is the batch/godown (secondary) column
  let secondary: number | null = null;
  for (let c = nameCol + 1; c < qtyCol; c++) {
    if (columnIsText(rows, c, 1)) { secondary = c; break; }
  }

  return { name: nameCol, qty: qtyCol, unit: qtyUnitCol, rate: null, value: null, group: null, hsn: null, secondary };
}

// ---------- row filtering ----------

const SKIP_ROW_RE = /^(grand\s+total|total|sub\s*total|subtotal|closing\s*balance|opening\s*balance|closing\s*stock|opening\s*stock|net\s*balance|gross|stock\s*summary)/i;

function isLikelyTotalRow(nameCell: string): boolean {
  const n = String(nameCell || '').trim();
  if (!n) return false;
  if (SKIP_ROW_RE.test(n)) return true;
  return /^(group\s*)?total\b/i.test(n);
}

// ---------- stock summary (item total + batch/location lines) ----------

interface SummaryLine {
  label: string;
  secondary: string;
  qty: number;
  rate: number | null;
  value: number | null;
  unit?: string;
  group?: string;
}

const SEG_WINDOW = 200;
/**
 * Can this particular be a batch / godown line of the row above it?
 * Batch codes and godown names are short and have at most two words
 * ("MR-032", "240411", "Primary Batch", "Putway Pending", "WH-01 Bhiwandi"),
 * while item names are long and descriptive ("147 Mirror Acrylic Sheet 8x4x1.5
 * Acrosheen"). Without this, a subtotal that accidentally equals a neighbour's
 * total merges two items into one.
 */
function isBatchCodeLike(label: string): boolean {
  const t = label.trim();
  if (!t) return true; // location-only line
  const words = t.split(/\s+/).length;
  return words <= 2 && t.length <= 20;
}
const CHILDLESS_PENALTY = -1000;

function qtyClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.02, Math.abs(b) * 1e-6);
}

interface Segment { head: number; children: number[] }

/**
 * Split the flat row list into [item total row] + [its batch/location rows].
 * A row is an item total when the rows right below it add up to its quantity
 * (Excel/Tally subtotal pattern). Solved with DP so that a short accidental
 * match (e.g. one batch that happens to equal the total) never wins over the
 * real, fully-explained group.
 */
function segmentSummaryLines(lines: SummaryLine[], childEligible: (label: string) => boolean = () => true): Segment[] | null {
  const n = lines.length;
  if (n === 0) return [];
  const prefix = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + (lines[i].qty || 0);

  // Which rows may act as a batch / location line of the row above them:
  // an empty particular (location-only line) or a short batch code. A long
  // item name must never be swallowed as somebody's "batch".
  const childOk = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    const label = lines[i].label.trim();
    childOk[i] = childEligible(label);
  }
  // runOf[i] = how many child-eligible rows start at i
  const runOf = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) runOf[i] = childOk[i] ? runOf[i + 1] + 1 : 0;

  const best = new Array<number>(n + 1).fill(-Infinity);
  const choice = new Array<number>(n + 1).fill(-1);
  best[n] = 0;

  for (let i = n - 1; i >= 0; i--) {
    const line = lines[i];
    const hasLabel = line.label.trim() !== '';
    if (!hasLabel) { best[i] = -Infinity; continue; }

    // Option 1: item with no breakdown rows
    if (best[i + 1] > -Infinity) {
      const score = CHILDLESS_PENALTY + best[i + 1];
      if (score > best[i]) { best[i] = score; choice[i] = 0; }
    }

    // Option 2: item + k breakdown rows that add up to its quantity
    const maxK = Math.min(SEG_WINDOW, i + 1 < n ? runOf[i + 1] : 0, n - 1 - i);
    for (let k = 1; k <= maxK; k++) {
      const sum = prefix[i + k + 1] - prefix[i + 1];
      if (!qtyClose(sum, line.qty)) continue;
      if (!(best[i + k + 1] > -Infinity)) continue;
      const score = k + best[i + k + 1];
      if (score > best[i]) { best[i] = score; choice[i] = k; }
    }
  }

  if (!(best[0] > -Infinity)) return null;

  const segments: Segment[] = [];
  let i = 0;
  while (i < n) {
    const k = choice[i];
    if (k <= 0) { segments.push({ head: i, children: [] }); i += 1; continue; }
    const children: number[] = [];
    for (let j = i + 1; j <= i + k; j++) children.push(j);
    segments.push({ head: i, children });
    i += k + 1;
  }
  return segments;
}

/** Greedy fallback when the DP cannot explain every row */
function segmentSummaryLinesGreedy(lines: SummaryLine[]): Segment[] {
  const n = lines.length;
  const prefix = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + (lines[i].qty || 0);

  const segments: Segment[] = [];
  let i = 0;
  while (i < n) {
    if (lines[i].label.trim() === '') { i += 1; continue; }
    let matched = 0;
    for (let k = 1; k <= SEG_WINDOW && i + k < n; k++) {
      const sum = prefix[i + k + 1] - prefix[i + 1];
      if (qtyClose(sum, lines[i].qty)) { matched = k; break; }
    }
    const children: number[] = [];
    for (let j = i + 1; j <= i + matched; j++) children.push(j);
    segments.push({ head: i, children });
    i += matched + 1;
  }
  return segments;
}

// ---------- main ----------

export async function parseTallyFile(file: File): Promise<ParseResult> {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  const isZip = head[0] === 0x50 && head[1] === 0x4B; // PK -> xlsx container
  const lower = file.name.toLowerCase();
  let rows: string[][];
  let sheetName: string | undefined;

  if (isZip || lower.endsWith('.xlsx')) {
    const res = await readWorkbookRows(buf);
    rows = res.rows;
    sheetName = res.sheetName;
  } else if (lower.endsWith('.csv') || lower.endsWith('.txt') || !isZip) {
    const text = new TextDecoder('utf-8').decode(buf);
    if (/\u0000/.test(text.slice(0, 4000))) {
      throw new Error('Ye purani binary Excel (.xls) file hai. Isse Excel me .xlsx format me save karke dobara try karein.');
    }
    rows = parseCsvText(text);
  } else {
    throw new Error('Unsupported file. CSV ya Excel (.xlsx) file use karein.');
  }

  if (rows.length === 0) throw new Error('File khali hai ya padhi nahi ja saki.');

  const warnings: string[] = [];
  const { headerRow, mapping: headerMapping } = detectHeader(rows);
  let mapping: ColumnMapping;
  let startRow = 0;

  if (headerRow >= 0) {
    mapping = {
      name: headerMapping.name ?? 0,
      qty: headerMapping.qty ?? -1,
      unit: headerMapping.unit ?? null,
      rate: headerMapping.rate ?? null,
      value: headerMapping.value ?? null,
      group: headerMapping.group ?? null,
      hsn: headerMapping.hsn ?? null,
      secondary: headerMapping.secondary ?? null,
    };
    if (mapping.qty === -1) {
      warnings.push('Header me quantity column nahi mila - pehla numeric column quantity maan liya gaya hai.');
      mapping.qty = mapping.name + 1;
    }
    startRow = headerRow + 1;
  } else {
    mapping = heuristicColumns(rows);
    warnings.push('Header row nahi mili - columns auto-detect kiye gaye hain. Preview zaroor check karein.');
  }

  // The secondary (batch/godown) column only counts when it really holds text
  if (mapping.secondary == null) {
    const cand = mapping.name + 1;
    if (cand !== mapping.qty && cand !== mapping.rate && cand !== mapping.value && columnIsText(rows, cand, startRow)) {
      mapping.secondary = cand;
    }
  } else if (!columnIsText(rows, mapping.secondary, startRow)) {
    mapping.secondary = null;
  }

  // ------------------------------------------------------------
  // Detect the Tally "name duplicated in A:B" layout
  // ------------------------------------------------------------
  const nameCol = mapping.name;
  const secCol = mapping.secondary;
  let dupCount = 0, distinctCount = 0, stockLikeRows = 0;
  if (mapping.qty >= 0) {
    for (let r = startRow; r < rows.length; r++) {
      const a = cellText(rows[r], nameCol);
      const b = cellText(rows[r], secCol);
      const q = parseQtyWithUnit(cellText(rows[r], mapping.qty)).qty;
      if (q == null) continue;
      if (!a) { stockLikeRows++; continue; }
      if (!b) continue;
      if (a.toLowerCase() === b.toLowerCase()) dupCount++; else { distinctCount++; stockLikeRows++; }
    }
  }
  // A real Tally export duplicates the item name in A:B for *many* rows.
  // A handful of such rows (merged cells / stray labels) must not fool us.
  const qtyRowCount = dupCount + distinctCount;
  const dupShare = qtyRowCount > 0 ? dupCount / qtyRowCount : 0;
  const dupPlausible = dupCount >= 3 && distinctCount >= 1 && dupShare >= 0.02;

  // ------------------------------------------------------------
  // Build the flat line list (used by the stock-summary layout)
  // ------------------------------------------------------------
  interface FlatRow { label: string; secondary: string; qty: number | null; rate: number | null; value: number | null; unit?: string; group?: string }
  const flat: FlatRow[] = [];
  let groupHeader: string | undefined;
  let skipped = 0;

  if (mapping.qty >= 0) {
    for (let r = startRow; r < rows.length; r++) {
      const row = rows[r];
      const label = cellText(row, nameCol);
      const secondary = cellText(row, secCol);
      if (!label && !secondary) continue;
      if (isLikelyTotalRow(label)) { skipped++; continue; }

      const { qty, unit } = parseQtyWithUnit(cellText(row, mapping.qty));
      const rate = mapping.rate != null ? parseNumber(cellText(row, mapping.rate)) : null;
      const value = mapping.value != null ? parseNumber(cellText(row, mapping.value)) : null;

      if (qty == null && rate == null && value == null) {
        // pure text row -> stock group header (only when it has no location)
        if (label && !secondary && label.length > 2 && !parseNumber(label)) {
          groupHeader = label;
          continue;
        }
        skipped++;
        continue;
      }
      flat.push({ label, secondary, qty, rate, value, unit, group: groupHeader });
    }
  }

  const summaryLines: SummaryLine[] = flat
    .filter(f => f.qty != null)
    .map(f => ({ label: f.label, secondary: f.secondary, qty: f.qty as number, rate: f.rate, value: f.value, unit: f.unit, group: f.group }));

  // Group the rows the "stock summary" way: an item total row followed by its
  // batch / location lines, where those lines add up to the item quantity.
  let segments: Segment[] | null = null;
  let coverage = 0;
  if (summaryLines.length > 0) {
    // Prefer a segmentation where batch/location lines look like batch codes or
    // empty particulars (that is what the Tally stock summary export produces);
    // fall back to a free segmentation for exotic files.
    segments = segmentSummaryLines(summaryLines, isBatchCodeLike) ?? segmentSummaryLines(summaryLines);
    if (!segments) {
      segments = segmentSummaryLinesGreedy(summaryLines);
      warnings.push('File ka subtotal pattern thoda different hai - grouping best-effort ki gayi hai. Preview check karein.');
    }
    const explained = segments
      .filter(seg => seg.children.length > 0)
      .reduce((acc, seg) => acc + 1 + seg.children.length, 0);
    coverage = summaryLines.length > 0 ? explained / summaryLines.length : 0;
  }

  const withChildren = segments ? segments.filter(seg => seg.children.length > 0).length : 0;
  const childTotal = segments ? segments.reduce((acc, seg) => acc + seg.children.length, 0) : 0;
  // A batch/godown column plus real sub-rows is what makes it a stock summary.
  // (A plain flat list never has a text column right after the item name.)
  const hasLocationOnlyRows = flat.some(f => !f.label && !!f.secondary);
  const summaryOk =
    segments != null &&
    secCol != null &&
    summaryLines.length >= 3 &&
    childTotal >= 1 &&
    (withChildren >= 2 || (hasLocationOnlyRows && withChildren >= 1)) &&
    (coverage >= 0.5 || (coverage >= 0.3 && withChildren >= 10));

  // Prefer the subtotal layout whenever it can explain the sheet. The
  // duplicated-name layout is only a fallback for exports it cannot explain.
  let format: ParsedFormat = 'flat';
  if (summaryOk) {
    format = 'stock-summary';
  } else if (dupPlausible) {
    format = 'tally-dup';
  }
  if (format === 'stock-summary' && coverage < 0.8) {
    warnings.push(
      `${Math.round((1 - coverage) * 100)}% rows ka batch/location breakdown match nahi hua - preview check karein.`
    );
  }

  const items: ParsedTallyItem[] = [];
  let batchRows = 0;
  let itemsWithoutBatches = 0;
  const locations = new Set<string>();
  const batchCodeNames = new Set<string>();

  if (format === 'stock-summary' && segments) {
    // Godown / location codes seen anywhere in the sheet. In the real xlsx some
    // location rows are merged A:B, which moves the godown code into the label
    // column - those must stay "location only" rows, not batch codes.
    const knownLocations = new Set<string>();
    for (const seg of segments) {
      for (const ci of seg.children) {
        const loc = summaryLines[ci]?.secondary.trim();
        if (loc) knownLocations.add(loc.toLowerCase());
      }
    }
    const isLocationLabel = (value: string) =>
      knownLocations.has(value.toLowerCase()) || /^(w\d|wh[-\s]?|putway)/i.test(value);

    for (const seg of segments) {
      const line = summaryLines[seg.head];
      if (!line) continue;
      const batches: ParsedBatch[] = [];
      for (const ci of seg.children) {
        const child = summaryLines[ci];
        if (!child) continue;
        let batch = child.label.trim();
        let location = child.secondary.trim();
        if (batch && !location && isLocationLabel(batch)) { location = batch; batch = ''; }
        if (!batch && !location) continue;
        batches.push({
          batch,
          location,
          qty: child.qty,
          rate: child.rate ?? undefined,
          value: child.value ?? undefined,
        });
        if (batch) batchCodeNames.add(batch.toLowerCase());
        if (location) locations.add(location);
      }
      const qty = line.qty;
      const rate = line.rate ?? (qty !== 0 && line.value != null ? line.value / qty : null);
      items.push({
        name: line.label.trim(),
        qty,
        unit: line.unit,
        rate: rate != null ? Number(rate.toFixed(4)) : undefined,
        group: line.group,
        batches: batches.length > 0 ? batches : undefined,
      });
      if (batches.length === 0) itemsWithoutBatches++;
      batchRows += batches.length;
    }

    // Safety net: a batch code must never be imported as an item of its own
    const cleaned = items.filter(it => {
      if (it.batches && it.batches.length > 0) return true;
      const key = it.name.toLowerCase();
      if (batchCodeNames.has(key)) { skipped++; return false; }
      return true;
    });
    if (cleaned.length !== items.length) {
      warnings.push(`${items.length - cleaned.length} row batch code thi (item nahi) - skip kar di gayi.`);
      items.length = 0;
      items.push(...cleaned);
    }

    // Data sanity: compare each item total with its batch lines
    let mismatched = 0;
    for (const it of items) {
      if (!it.batches || it.batches.length === 0) continue;
      const sum = it.batches.reduce((s, b) => s + b.qty, 0);
      if (!qtyClose(sum, it.qty)) mismatched++;
    }
    if (mismatched > 0) {
      warnings.push(`${mismatched} items me batch total aur item total match nahi hue - item total hi final maana gaya hai.`);
    }
    if (itemsWithoutBatches > 0) {
      warnings.push(`${itemsWithoutBatches} items ka batch/location breakdown file me nahi hai (sirf total mila).`);
    }
  } else if (format === 'tally-dup') {
    // ---- Tally export: item row has the name in A:B, batch sub-rows in A:B ----
    let lastItem: ParsedTallyItem | null = null;
    let currentGroup: string | undefined;

    for (let r = startRow; r < rows.length; r++) {
      const row = rows[r];
      const nameCell = cellText(row, nameCol);
      const dupCell = cellText(row, secCol);
      if (isLikelyTotalRow(nameCell)) { skipped++; continue; }

      const isItemRow = !!nameCell && nameCell.toLowerCase() === dupCell.toLowerCase();
      if (!isItemRow) {
        // batch/godown sub-row: batch (A) + location (B) + qty
        const subQty = parseQtyWithUnit(cellText(row, mapping.qty)).qty;
        const loc = dupCell || nameCell;
        if (subQty == null || !lastItem || !loc) { skipped++; continue; }
        const rateVal = mapping.rate != null ? parseNumber(cellText(row, mapping.rate)) : null;
        const valueVal = mapping.value != null ? parseNumber(cellText(row, mapping.value)) : null;
        if (!lastItem.batches) lastItem.batches = [];
        if (lastItem.batches.length >= 500) { skipped++; continue; } // runaway guard
        lastItem.batches.push({
          batch: nameCell && nameCell.toLowerCase() !== dupCell.toLowerCase() ? nameCell : '',
          location: loc,
          qty: subQty,
          rate: rateVal ?? undefined,
          value: valueVal ?? undefined,
        });
        if (lastItem.batches[lastItem.batches.length - 1].batch) batchCodeNames.add(nameCell.toLowerCase());
        locations.add(loc);
        batchRows++;
        continue;
      }

      const { qty: parsedQty, unit: inlineUnit } = parseQtyWithUnit(cellText(row, mapping.qty));
      const hasAnyNumber = row.some((cell, c) => c !== nameCol && parseNumber(cell) != null);
      if (parsedQty == null && !hasAnyNumber && nameCell.length > 2) { currentGroup = nameCell; continue; }

      let qty = parsedQty;
      if (qty == null) {
        const valueNum = mapping.value != null ? parseNumber(cellText(row, mapping.value)) : null;
        if (valueNum != null) qty = 0;
        else { skipped++; continue; }
      }
      const rateVal = mapping.rate != null ? parseNumber(cellText(row, mapping.rate)) : null;
      const item: ParsedTallyItem = {
        name: nameCell,
        qty,
        unit: inlineUnit || (mapping.unit != null ? cellText(row, mapping.unit) || undefined : undefined),
        rate: rateVal != null ? rateVal : undefined,
        hsn: mapping.hsn != null ? cellText(row, mapping.hsn) || undefined : undefined,
        group: mapping.group != null ? (cellText(row, mapping.group) || currentGroup) : currentGroup,
        batches: [],
      };
      items.push(item);
      lastItem = item;
      itemsWithoutBatches++;
    }
    // recount properly
    itemsWithoutBatches = items.filter(i => !i.batches || i.batches.length === 0).length;
  } else {
    // ---- plain flat list ----
    format = 'flat';
    for (const f of flat) {
      if (f.qty == null || !f.label) continue;
      const rate = f.rate ?? (f.qty !== 0 && f.value != null ? f.value / f.qty : null);
      items.push({
        name: f.label,
        qty: f.qty,
        unit: f.unit,
        rate: rate != null ? Number(rate.toFixed(4)) : undefined,
        group: f.group,
      });
    }
    itemsWithoutBatches = items.length;
  }

  if (skipped > 0) warnings.push(`${skipped} rows skip hui (khali / total / unparseable).`);
  if (items.length === 0) {
    throw new Error('Koi stock item parse nahi hua. File check karein (Stock Summary export ya item + quantity columns).');
  }

  return {
    items,
    warnings,
    columnMapping: mapping,
    headerRow,
    totalRows: rows.length,
    skippedSubRows: batchRows,
    batchRows,
    locationCount: locations.size,
    itemsWithoutBatches,
    format,
    sheetName,
  };
}
