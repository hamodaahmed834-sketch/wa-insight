// Orders the frozen v1 windows so the first hours of labelling cover the widest
// slice of his actual language. Greedy novelty: each step picks the window that
// brings the most texts never seen in an earlier window, ties broken by how many
// distinct tokens it adds. Every window appears exactly once.
//   node scripts/window-order.mjs --queue /tmp/context_queue.jsonl --out /downloads/window_order_v1.txt
import fs from 'node:fs';
import { tokenize } from '../engine/words.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const QUEUE = arg('queue', '/tmp/context_queue.jsonl');
const OUT = arg('out', '/downloads/window_order_v1.txt');

const rows = fs.readFileSync(QUEUE, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const windows = new Map();
const vocab = new Set();
for (const r of rows) {
  if (!windows.has(r.window)) windows.set(r.window, { id: r.window, texts: [], toks: new Set() });
  const w = windows.get(r.window);
  const t = (r.text || '').trim();
  if (t) w.texts.push(t);
  for (const tok of tokenize(t)) { w.toks.add(tok); vocab.add(tok); }
}

const seenTexts = new Set();
const seenToks = new Set();
const order = [];
const pool = [...windows.values()];
while (pool.length) {
  let bestIdx = 0, bestNew = -1, bestTok = -1;
  for (let i = 0; i < pool.length; i++) {
    const w = pool[i];
    let fresh = 0;
    for (const t of w.texts) if (!seenTexts.has(t)) fresh++;
    let tokFresh = 0;
    for (const tok of w.toks) if (!seenToks.has(tok)) tokFresh++;
    if (fresh > bestNew || (fresh === bestNew && tokFresh > bestTok)) { bestIdx = i; bestNew = fresh; bestTok = tokFresh; }
  }
  const w = pool.splice(bestIdx, 1)[0];
  for (const t of w.texts) seenTexts.add(t);
  for (const tok of w.toks) seenToks.add(tok);
  order.push(w.id);
}
fs.writeFileSync(OUT, order.join('\n') + '\n');
fs.writeFileSync('data/word-stats.json', JSON.stringify({ format: 'wa-insight/word-stats/1', distinctWords: vocab.size, messages: rows.length, updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') }));
console.log('windows ordered', order.length, '· distinct words', vocab.size, '· first 5', order.slice(0, 5).join(', '));
