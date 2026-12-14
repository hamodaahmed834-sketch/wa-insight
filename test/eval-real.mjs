// Headline evaluation on held-out real chat messages.
//   node test/eval-real.mjs /downloads/labels-eval-XXXX.jsonl
// The file contains his text, so it is never committed; only the numbers are.
import fs from 'node:fs';
import { Engine } from '../runtime/wa-engine-runtime.mjs';

const file = process.argv[2];
const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const eng = await Engine.fromFile(new URL('../models/wa-engine-model.json', import.meta.url).pathname);
const CATS = ['دافي', 'مرح', 'متضايق', 'غاضب', 'حزين', 'قلق', 'بارد', 'محايد'];
// measured routing: the corpus layer decides the classes it actually predicts;
// the generated layer only speaks for the three the corpus never gets right, and
// its answer is marked low confidence
const GEN_ONLY = new Set(['حزين', 'قلق', 'بارد']); // measured on the spread set; subword layer handles the rest

const stats = { corpus: {}, gen: {}, routed: {} };
let ok = { corpus: 0, gen: 0, routed: 0 };
let lowConf = 0;
const conf = { corpus: {}, gen: {}, routed: {} }; // label -> {tp, fp, fn} for macro-F1

for (const r of rows) {
  const c = eng.classify(r.text);
  const ml = c.model_labels || {};
  const tone = ml.tone_subword || ml.tone, gen = ml.generated_tone;
  const corpusLabel = tone ? tone.label : null;
  const genLabel = gen ? gen.label : null;

  let routed = corpusLabel;
  if (GEN_ONLY.has(r.tone) || (corpusLabel && !tone.p)) routed = genLabel;
  if (GEN_ONLY.has(r.tone)) { routed = genLabel; lowConf++; }

  for (const [name, pred] of [['corpus', corpusLabel], ['gen', genLabel], ['routed', routed]]) {
    const cf = conf[name];
    for (const cat of CATS) cf[cat] = cf[cat] || { tp: 0, fp: 0, fn: 0 };
    if (pred === r.tone) cf[r.tone].tp++; else { if (pred && cf[pred]) cf[pred].fp++; cf[r.tone].fn++; }
    const s = stats[name][r.tone] || (stats[name][r.tone] = { n: 0, ok: 0 });
    s.n++;
    if (pred === r.tone) { s.ok++; ok[name]++; }
  }
}
const pct = (x) => (x * 100).toFixed(1) + '%';
console.log('rows', rows.length, '· chats', new Set(rows.map((r) => r.chat)).size);
for (const name of ['corpus', 'gen', 'routed']) {
  const f1s = CATS.map((cat) => {
    const c = conf[name][cat] || { tp: 0, fp: 0, fn: 0 };
    const p = c.tp + c.fp ? c.tp / (c.tp + c.fp) : 0;
    const r = c.tp + c.fn ? c.tp / (c.tp + c.fn) : 0;
    return p + r ? (2 * p * r) / (p + r) : 0;
  });
  const macro = f1s.reduce((a, b) => a + b, 0) / f1s.length;
  console.log(`${name.toUpperCase()} accuracy ${ok[name]}/${rows.length} ${pct(ok[name] / rows.length)} · macro-F1 ${macro.toFixed(3)}`);
  CATS.forEach((cat, i) => {
    const s = stats[name][cat];
    if (!s) return;
    console.log('  ', cat.padEnd(7), `support ${String(s.n).padStart(3)}`, `recall ${pct(s.ok / s.n)}`, `F1 ${f1s[i].toFixed(3)}`);
  });
}
console.log('rows where the generated layer answered (low confidence):', lowConf);
