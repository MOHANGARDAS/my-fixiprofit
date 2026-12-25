// Temp test harness for the stock summary parser (not part of the app build)
import { parseTallyFile } from '../src/utils/tallyParser';
import ExcelJS from 'exceljs';
import { writeFileSync } from 'node:fs';

const csv = [
  ',,Quantity,Rate,Value',
  '11MM MDF EXTERIOR (8x2),,-4,562.6,-2250.4',
  ',Pi,-4,562.6,-2250.4',
  '11MM MDF EXTERIOR (8x4),W1-D12-12,543,1099.93,597261.7',
  ',WH-01 Bhiwandi,543,1099.93,597261.7',
  '147 Mirror Acrylic Sheet 8x4x1.5 Acrosheen,W1-E2-08,71,1255.59,89146.89',
  'MR-032,W1-A14-07,1,1255.59,1255.59',
  'MR-048,W1-A14-07,1,1255.59,1255.59',
  'MR-061,W1-A27-04,59,1255.59,74079.81',
  'MR-061,W1-A27-05,10,1255.59,12555.9',
  '48 Plastic Sheets 2440x600x4mm Carbon,W1-D14-04,52,900.53,46827.3',
  'A-264802,W1-D9-27,30,797.47,23924.18',
  'No Batch-D,W1-D14-04,17,935.48,15903.12',
  'Primary Batch,W1-D17-02,5,1400,7000',
  '49 Plastic Sheets 2440x600x4mm Carbon,W1-D17-02,73,779.28,56887.44',
  '240411,W1-D9-22,16,779.28,12468.48',
  '240411-D,W1-D9-22,2,779.28,1558.56',
  '254909,W1-D16-01,48,779.28,37405.44',
  '254909,W1-D20-03,7,779.28,5454.96',
  'MN-605 Acrilic Resin Panel (8\'X4\') 6mm Alabaster,W2-A28-05,1,11153.14,11153.14',
  'A-246058-D,W1-D10-31,1,5201.48,5201.48',
  'A-256057-D,W1-D10-31,1,5201.48,5201.48',
  'A256059-D,W1-D10-29,1,5201.48,5201.48',
  'A266056,Putway Pending,-4,4956.19,-19824.75',
  'A266057,W1-D10-04,1,4970.49,4970.49',
  'No Batch-D,W1-D10-31,2,5201.48,10402.96',
  'Primary,Pi,-1,,',
  'MN-611 ASA Deco Sheet Axion Solid GLOSSY,W2-C25-05,282,624.43,176089.73',
  'AL-00019,W1-B9-07,2,749.99,1499.98',
  'AL-00096,W1-A18-02,-30,647.74,-19432.2',
  'AL-00153,W1-A17-07,1,653.88,653.88',
  'AL-00153,W1-A25-07,2,653.88,1307.76',
  'AL-00153,W1-A25-09,1,653.88,653.88',
  'AL-00219,W1-A33-02,3,650.2,1950.6',
  'AL-00219,W1-B13-06,1,650.2,650.2',
  'AL-00249,W1-A33-02,20,625,12500',
  'AL-00279,W1-A17-09,82,612,50184',
  'AL-00330,W1-A25-02,200,630.61,126121.63',
  'Stone Mosaic Tiles (300*300mm) MN-420,,89.00 pcs,568.28,50576.80',
  ',WH-01 Bhiwandi,89.00 pcs,568.28,50576.80',
  'Grand Total,,364325.00 pcs,,136860570.44',
].join('\n');

// extra: a huristic-format csv where qty has unit and no header
const flatCsv = ['Item,Qty,Rate,Value','Alpha,10,2,20','Bravo,20,3,60','Charlie,5,1,5','Delta,5,1,5'].join('\n');

async function main() {
  const f = new File([csv], 'new stock.csv', { type: 'text/csv' });
  const res = await parseTallyFile(f);
  console.log('format:', res.format, '| sheet:', res.sheetName, '| headerRow:', res.headerRow);
  console.log('items:', res.items.length, '| batchRows:', res.batchRows, '| locations:', res.locationCount, '| noBatch:', res.itemsWithoutBatches);
  console.log('warnings:', res.warnings);
  for (const it of res.items) {
    console.log(`- ${it.name} | qty ${it.qty} | rate ${it.rate} | unit ${it.unit ?? ''} | batches ${it.batches?.length ?? 0}`);
    for (const b of it.batches ?? []) console.log(`    ${b.batch || '(no batch)'} @ ${b.location} = ${b.qty}`);
  }

  // ---- same data as a real .xlsx (pivot-ish, with an empty first row) ----
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Stock Summary');
  ws.addRow([]);
  for (const line of csv.split('\n')) ws.addRow(line.split(',').map(c => {
    const n = Number(c);
    return c !== '' && Number.isFinite(n) ? n : c;
  }));
  const buf = await wb.xlsx.writeBuffer();
  writeFileSync('/tmp/stock-fixture.xlsx', Buffer.from(buf));
  const f2 = new File([buf as ArrayBuffer], 'new stock.xlsx');
  const res2 = await parseTallyFile(f2);
  console.log('\nXLSX ->', res2.format, 'items:', res2.items.length, 'batches:', res2.batchRows, 'qty total:', res2.items.reduce((s, i) => s + i.qty, 0));
  const mirror = res.items.map(i => `${i.name}|${i.qty}|${(i.batches ?? []).map(b => `${b.batch}@${b.location}:${b.qty}`).join(',')}`);
  const mirror2 = res2.items.map(i => `${i.name}|${i.qty}|${(i.batches ?? []).map(b => `${b.batch}@${b.location}:${b.qty}`).join(',')}`);
  console.log('csv vs xlsx identical:', JSON.stringify(mirror) === JSON.stringify(mirror2));

  // ---- flat file must stay flat ----
  const f3 = new File([flatCsv], 'flat.csv', { type: 'text/csv' });
  const res3 = await parseTallyFile(f3);
  console.log('\nflat ->', res3.format, res3.items.map(i => `${i.name}:${i.qty}`).join(' '));

  // ---- tally dup format ----
  const dup = [
    'Particulars,Particulars,Quantity,Rate,Value',
    'ITEM A,ITEM A,10,5,50',
    'B-1,W1-A1-01,4,5,20',
    'B-2,W1-A1-02,6,5,30',
    'ITEM B,ITEM B,7,2,14',
    'B-3,W1-B1-01,7,2,14',
  ].join('\n');
  const res4 = await parseTallyFile(new File([dup], 'tally.csv', { type: 'text/csv' }));
  console.log('\ntally-dup ->', res4.format, res4.items.map(i => `${i.name}:${i.qty}[${(i.batches ?? []).map(b => `${b.batch}@${b.location}:${b.qty}`).join(',')}]`).join(' '));
}

main().catch(e => { console.error('FAILED', e); process.exit(1); });

// ---- perf + correctness on a large synthetic sheet ----
async function perfTest() {
  const lines: string[] = [',,Quantity,Rate,Value'];
  let expectedItems = 0, expectedBatches = 0, expectedQty = 0;
  for (let i = 0; i < 700; i++) {
    const nB = 1 + (i % 9);
    const batches: number[] = [];
    for (let b = 0; b < nB; b++) batches.push(((i * 7 + b * 13) % 97) + 1);
    const total = batches.reduce((a, b) => a + b, 0);
    lines.push(`ITEM ${i} Product Name Long, LOC-HEAD-${i}, ${total}, 10, ${total * 10}`);
    batches.forEach((q, b) => lines.push(`B-${i}-${b},W1-D${(b % 30) + 1}-0${(b % 9) + 1},${q},10,${q * 10}`));
    expectedItems++; expectedBatches += nB; expectedQty += total;
  }
  lines.push('Grand Total,,999,,,');
  const t0 = Date.now();
  const res = await parseTallyFile(new File([lines.join('\n')], 'big.csv', { type: 'text/csv' }));
  const ms = Date.now() - t0;
  const qty = res.items.reduce((s, i) => s + i.qty, 0);
  console.log(`\nBIG -> format ${res.format} items ${res.items.length}/${expectedItems} batches ${res.batchRows}/${expectedBatches} qtyMatch ${qty === expectedQty} in ${ms}ms`);

  // tally dup with 4 items => old dup path
  const dup = ['Particulars,Particulars,Quantity,Rate,Value'];
  for (let i = 0; i < 4; i++) {
    dup.push(`ITEM ${i},ITEM ${i},10,5,50`);
    dup.push(`B-${i},W1-A1-0${i},4,5,20`);
    dup.push(`B-${i}-D,W1-A1-0${i},6,5,30`);
  }
  const res5 = await parseTallyFile(new File([dup.join('\n')], 'tally.csv', { type: 'text/csv' }));
  console.log('DUP ->', res5.format, res5.items.length, 'items,', res5.batchRows, 'batches', JSON.stringify(res5.items[0]));
}
perfTest().catch(e => { console.error('PERF FAILED', e); process.exit(1); });

// ---- regression: real file has A:B merged cells (location rows) ----
async function mergedCellTest() {
  const dataRows = [
    ['Item', '', 'Quantity', 'Rate', 'Value'],
    ['11MM MDF EXTERIOR (8x2)', '', -4, 562.6, -2250.4],
    ['Pi', '', -4, 562.6, -2250.4],                          // merged A:B (godown in master cell)
    ['147 Mirror Acrylic Sheet 8x4x1.5 Acrosheen', 'W1-E2-08', 71, 1255.59, 89146.89],
    ['MR-032', 'W1-A14-07', 1, 1255.59, 1255.59],
    ['MR-048', 'W1-A14-07', 1, 1255.59, 1255.59],
    ['MR-061', 'W1-A27-04', 59, 1255.59, 74079.81],
    ['MR-061', 'W1-A27-05', 10, 1255.59, 12555.9],
    ['MN-555 ASA Deco Sheet Axion metallic TEXTURE', 'Pi', 183, 856.04, 156654.69],
    ['2026.06', 'W1-E7-05', 14, 905.42, 12675.86],
    ['2026.09', 'W1-B6-01', 169, 851.63, 143978.83],
    ['4.6mm Flexi Plywood 8x4', 'W1-D9-14', 165, 795, 131175],
    ['WH-01 Bhiwandi', '', 165, 795, 131175],                // merged A:B
    ['Grand Total', '', 585, '', 519112.32],
  ];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Stock Summary');
  ws.addRow([]);
  const mergeTargets: string[] = [];
  dataRows.forEach((r, i) => {
    ws.addRow([r[0], r[1], r[2], r[3], r[4]]);
    if (r[0] === '' && r[1] !== '') mergeTargets.push(`A${i + 2}:B${i + 2}`); // sheet row = i+2
  });
  mergeTargets.forEach(m => ws.mergeCells(m));
  const buf = await wb.xlsx.writeBuffer();
  const res = await parseTallyFile(new File([buf as ArrayBuffer], 'new stock.xlsx'));
  console.log('\nMERGED XLSX ->', res.format, '| items', res.items.length, '| batches', res.batchRows, '| locations', res.locationCount);
  const mn555 = res.items.find(i => i.name.startsWith('MN-555'));
  console.log('MN-555 found:', !!mn555, mn555 ? `${mn555.name} qty=${mn555.qty} batches=${mn555.batches?.length}` : '');
  console.log('items:', res.items.map(i => `${i.name}(${i.batches?.length ?? 0})`).join(' | '));
  const ok = res.format === 'stock-summary' && res.items.length === 4 && !!mn555 && res.items.every(i => (i.batches?.length ?? 0) > 0);
  console.log('MERGED TEST:', ok ? 'PASS' : 'FAIL');
}
mergedCellTest().catch(e => { console.error('MERGED FAILED', e); process.exit(1); });

/**
 * Large "real sheet" shape: item total row followed by batch rows whose sum is
 * the total, plus godown rows. A subtotal that accidentally equals a
 * neighbouring line must never merge two items into one.
 */
async function neighbourMergeTest() {
  const godowns = ['Pi', 'WH-01 Bhiwandi', 'W1-D27-03', 'W2-A3-02', 'Putway Pending'];
  const batches = ['MR-032', 'MR-061', '240411', 'No Batch-D', 'Primary Batch', 'A-264104', '2026.06', 'PRIMARY', 'A-26590203'];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Stock Summary');
  ws.addRow(['Particulars', '', 'Quantity', 'Rate', 'Value']);
  let expected = 0;
  const items = 300;
  for (let i = 0; i < items; i++) {
    const name = `ITEM-${i} Sheet ${i % 7}mm ${i % 3 === 0 ? 'Axion metallic TEXTURE' : 'Acrosheen'}`;
    const n = 1 + (i % 4);
    const qs: number[] = [];
    for (let b = 0; b < n; b++) qs.push(((i * 7 + b * 13) % 97) - 20);
    const total = qs.reduce((s, q) => s + q, 0);
    expected += total;
    ws.addRow([name, i % 2 === 0 ? godowns[i % godowns.length] : '', total, 1000 + i, null]);
    if (i % 4 === 0) {
      ws.addRow(['', godowns[i % godowns.length], total, 1000 + i, null]); // whole qty in one godown
      continue;
    }
    for (let b = 0; b < n; b++) {
      ws.addRow([batches[(i + b) % batches.length], godowns[(i + b) % godowns.length], qs[b], 100 + b, qs[b] * (100 + b)]);
    }
  }
  ws.addRow(['Grand Total', '', expected, null, null]);

  const buf = await wb.xlsx.writeBuffer();
  const res = await parseTallyFile(new File([buf as ArrayBuffer], 'real-shape.xlsx'));
  const totalQty = res.items.reduce((s, it) => s + it.qty, 0);
  const bogus = res.items.filter(it => !/^ITEM-/.test(it.name));
  const maxBatches = res.items.reduce((m, it) => Math.max(m, it.batches?.length ?? 0), 0);
  console.log('\nREAL SHAPE ->', res.format, '| items', res.items.length, '/', items, '| max batches/item', maxBatches, '| qty', totalQty, 'vs', expected);
  const ok =
    res.format === 'stock-summary' &&
    res.items.length === items &&
    Math.abs(totalQty - expected) < 0.01 &&
    bogus.length === 0 &&
    maxBatches <= 4 &&
    res.items.every(it => (it.batches?.length ?? 0) > 0);
  if (!ok) console.log('bogus names:', bogus.map(b => b.name).slice(0, 5));
  console.log('REAL SHAPE TEST:', ok ? 'PASS' : 'FAIL');
}
neighbourMergeTest().catch(e => { console.error('REAL SHAPE FAILED', e); process.exit(1); });
