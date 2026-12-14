// Trains the portable model on the real corpus and writes the artifact.
//
//   node scripts/train-node.mjs [--max 40000] [--epochs 6]
//
// Output: public/models/wa-insight-model.json  + a metrics summary on stdout.

import fs from 'node:fs';
import path from 'node:path';
import { parseWhatsApp } from '../parse.js';
import { buildRows } from '../engine/train/dataset.js';
import { createModel, trainEpoch, evaluate, serialize, classWeights, LABELS } from '../engine/train/model.js';

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? fallback : Number(args[i + 1]);
};
const MAX_ROWS = getArg('max', 40000);
const EPOCHS = getArg('epochs', 6);
const DIR = '/downloads';
const SKIP = new Set(['chat_nada_ayman-34275e43.txt']); // same contact exported twice

const files = fs
  .readdirSync(DIR)
  .filter((f) => /^chat_.*\.txt$/.test(f) && !SKIP.has(f))
  .sort();

const chats = [];
const seen = new Set();
for (const f of files) {
  const { messages } = parseWhatsApp(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const uniq = [];
  for (const m of messages) {
    const k = `${m.author}|${m.time}|${m.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(m);
  }
  if (uniq.length >= 20) chats.push({ file: f, messages: uniq });
}

// conversation-level split: 80% of the chats train, 20% test
const cut = Math.max(1, Math.round(chats.length * 0.8));
const trainChats = chats.slice(0, cut);
const testChats = chats.slice(cut);

const take = (list, cap) => {
  const perChat = Math.max(50, Math.floor(cap / Math.max(1, list.length)));
  const out = [];
  for (const c of list) {
    const rows = buildRows(c.messages);
    const step = Math.max(1, Math.floor(rows.length / perChat));
    for (let i = 0; i < rows.length && out.length < cap; i += step) out.push(rows[i]);
  }
  return out;
};

const trainRows = take(trainChats, MAX_ROWS);
const testRows = take(testChats, Math.floor(MAX_ROWS / 4));

const positive = LABELS.map((l, i) => `${l}:${(trainRows.filter((r) => r.labels[i]).length / trainRows.length).toFixed(3)}`).join(' ');

const model = createModel();
const posWeights = classWeights(trainRows);
console.log('class weights:', LABELS.map((l, i) => `${l}:${posWeights[i]}`).join(' '));
const started = Date.now();
const curve = [];
for (let e = 0; e < EPOCHS; e++) {
  const loss = trainEpoch(model, trainRows, 0.12, posWeights);
  const trainMetrics = evaluate(model, trainRows.slice(0, Math.min(4000, trainRows.length)));
  const testMetrics = evaluate(model, testRows);
  curve.push({ epoch: e + 1, loss: Number(loss.toFixed(4)), trainF1: trainMetrics.micro.f1, testF1: testMetrics.micro.f1 });
  console.log(`epoch ${e + 1}/${EPOCHS} loss ${loss.toFixed(4)} trainF1 ${trainMetrics.micro.f1} testF1 ${testMetrics.micro.f1}`);
}

const test = evaluate(model, testRows);
const artifact = serialize(model, {
  trainedOn: 'his WhatsApp exports',
  chats: chats.length,
  trainChats: trainChats.length,
  testChats: testChats.length,
  trainMessages: trainRows.length,
  testMessages: testRows.length,
  epochs: EPOCHS,
  positiveRates: positive,
  classWeights: posWeights,
  metrics: test,
  curve,
  trainSeconds: Number(((Date.now() - started) / 1000).toFixed(1)),
});

const outDir = path.join(process.cwd(), 'public', 'models');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'wa-insight-model.json');
fs.writeFileSync(outFile, JSON.stringify(artifact));

console.log('');
console.log('chats', chats.length, '| train msgs', trainRows.length, '| test msgs', testRows.length, '| seconds', artifact.meta.trainSeconds);
console.log('artifact', outFile, (fs.statSync(outFile).size / 1024).toFixed(0) + ' KB');
console.log('positive rates:', positive);
console.log('held-out per label:');
for (const l of test.perLabel) console.log(`  ${l.label.padEnd(10)} support ${String(l.support).padStart(6)}  P ${l.precision}  R ${l.recall}  F1 ${l.f1}`);
console.log('micro:', JSON.stringify(test.micro));
