// Two honest scores on the same 220-sentence battery.
//   polarity: what a three-way answer can express (positive / negative / neutral)
//   fine:     the eight tone classes the corpus model actually produces
// Handover: the probe answers when the corpus model is unsure. The threshold is a
// parameter so a change can be judged by the numbers instead of by opinion.
import fs from 'node:fs';
import { Engine } from '../runtime/wa-engine-runtime.mjs';

const HANDOVER = Number(process.argv.find((a) => a.startsWith('--handover='))?.split('=')[1] || 0.4);
const FINE = { warm: 'دافي', playful: 'مرح', annoyed: 'متضايق', angry: 'غاضب', sad: 'حزين', anxious: 'قلق', neutral: 'محايد', cold: 'بارد' };
const POL = { warm: 'positive', playful: 'positive', annoyed: 'negative', angry: 'negative', sad: 'negative', anxious: 'negative', neutral: 'neutral' };
const battery = JSON.parse(fs.readFileSync(new URL('./battery.json', import.meta.url)));
const eng = await Engine.fromFile(new URL('../models/wa-engine-model.json', import.meta.url).pathname);

function read(text) {
  const r = eng.classify(text);
  const tone = r.model_labels && r.model_labels.tone;
  const probe = r.model_labels && r.model_labels.probe_tone;
  let layer = 'corpus', chosen = tone;
  if (tone && probe && tone.p < HANDOVER && probe.p >= 0.45) { layer = 'probe'; chosen = probe; }
  return { label: chosen ? chosen.label : null, layer };
}

const fine = {}, pol = {};
let fineOk = 0, polOk = 0, n = 0, probeUsed = 0;
for (const it of battery.items) {
  if (!FINE[it.cat]) continue;
  const got = read(it.text);
  n++;
  if (got.layer === 'probe') probeUsed++;
  const f = fine[it.cat] || (fine[it.cat] = { n: 0, ok: 0 });
  f.n++; if (got.label === FINE[it.cat]) { f.ok++; fineOk++; }
  const p = pol[it.cat] || (pol[it.cat] = { n: 0, ok: 0 });
  p.n++;
  const asPol = got.layer === 'probe' ? got.label : (got.label === 'دافي' || got.label === 'مرح' ? 'positive' : got.label === 'محايد' ? 'neutral' : got.label ? 'negative' : null);
  if (asPol === POL[it.cat]) { p.ok++; polOk++; }
}
const pct = (x) => (x * 100).toFixed(1) + '%';
console.log(`handover p<${HANDOVER} · sentences ${n} · probe answered ${probeUsed}`);
console.log('POLARITY total', `${polOk}/${n}`, pct(polOk / n));
for (const [c, v] of Object.entries(pol)) console.log('  ', c.padEnd(9), `${v.ok}/${v.n}`, pct(v.ok / v.n));
console.log('FINE total', `${fineOk}/${n}`, pct(fineOk / n));
for (const [c, v] of Object.entries(fine)) console.log('  ', c.padEnd(9), `${v.ok}/${v.n}`, pct(v.ok / v.n));
