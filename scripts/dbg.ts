import { parseTallyFile } from '../src/utils/tallyParser';
async function run() {
  const lines: string[] = [',,Quantity,Rate,Value'];
  for (let i = 0; i < 4; i++) {
    const nB = 1 + (i % 9);
    const batches: number[] = [];
    for (let b = 0; b < nB; b++) batches.push(((i * 7 + b * 13) % 97) + 1);
    const total = batches.reduce((a, b) => a + b, 0);
    lines.push(`ITEM ${i} Product Name Long, LOC-HEAD-${i}, ${total}, 10, ${total * 10}`);
    batches.forEach((q, b) => lines.push(`B-${i}-${b},W1-D${(b % 30) + 1}-0${(b % 9) + 1},${q},10,${q * 10}`));
  }
  console.log(lines.join('\n'));
  const res = await parseTallyFile(new File([lines.join('\n')], 'big.csv', { type: 'text/csv' }));
  console.log('---');
  for (const it of res.items) console.log(it.name, '|', it.qty, '|', JSON.stringify(it.batches));
}
run();
