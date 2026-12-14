// Two honest scores on the same 220-sentence battery.
//   polarity: what a three-way answer can express (positive / negative / neutral)
//   fine:     the eight tone classes the corpus model actually produces
// Handover: the probe answers when the corpus model is unsure. The threshold is a
// parameter so a change can be judged by the numbers instead of by opinion.
import fs from 'node:fs';
import { Engine } from '../runtime/wa-engine-runtime.mjs';

const HANDOVER = Number(process.argv.find((a) => a.startsWith('--handover='))?.split('=')[1] || 0.4);
const BAR = Number(process.argv.find((a) => a.startsWith('--bar='))?.split('=')[1] || 0.45);
const MARGIN = Number(process.argv.find((a) => a.startsWith('--margin='))?.split('=')[1] || 0.10);
const FINE = { warm: 'دافي', playful: 'مرح', annoyed: 'متضايق', angry: 'غاضب', sad: 'حزين', anxious: 'قلق', neutral: 'محايد', cold: 'بارد' };
const POL = { warm: 'positive', playful: 'positive', annoyed: 'negative', angry: 'negative', sad: 'negative', anxious: 'negative', neutral: 'neutral' };
const battery = JSON.parse(fs.readFileSync(new URL('./battery.json', import.meta.url)));
const eng = await Engine.fromFile(new URL('../models/wa-engine-model.json', import.meta.url).pathname);

function read(text) {
  const r = eng.classify(text);
  const ml = r.model_labels || {};
  const tone = ml.tone, probe = ml.probe_tone, gen = ml.generated_tone;
  // polarity: corpus model, handing over to the probe when it is unsure
  let layer = 'corpus', pol = tone;
  if (tone && probe && tone.p < HANDOVER && probe.p >= 0.45) { layer = 'probe'; pol = probe; }
  // fine classes: the generated layer is the only one that predicts angry/sad/anxious,
  // so it answers the fine question whenever it is confident enough
  const genSorted = gen ? Object.entries(gen.probs).sort((a, b) => b[1] - a[1]) : null;
  const genClear = genSorted && genSorted.length > 1 ? genSorted[0][1] - genSorted[1][1] : 0;
  const fineLabel = gen && gen.p >= BAR && genClear >= MARGIN ? gen.label : (tone ? tone.label : null);
  return { pol: pol ? pol.label : null, polLayer: layer, fine: fineLabel, gen: gen ? gen.label : null };
}

const fine = {}, pol = {};
let fineOk = 0, polOk = 0, n = 0, probeUsed = 0;
for (const it of battery.items) {
  if (!FINE[it.cat]) continue;
  const got = read(it.text);
  n++;
  if (got.polLayer === 'probe') probeUsed++;
  const f = fine[it.cat] || (fine[it.cat] = { n: 0, ok: 0 });
  f.n++; if (got.fine === FINE[it.cat]) { f.ok++; fineOk++; }
  const p = pol[it.cat] || (pol[it.cat] = { n: 0, ok: 0 });
  p.n++;
  const asPol = got.pol === 'positive' || got.pol === 'negative' || got.pol === 'neutral' ? got.pol : (got.pol === 'دافي' || got.pol === 'مرح' ? 'positive' : got.pol === 'محايد' ? 'neutral' : got.pol ? 'negative' : null);
  if (asPol === POL[it.cat]) { p.ok++; polOk++; }
}
const pct = (x) => (x * 100).toFixed(1) + '%';
console.log(`handover p<${HANDOVER} · generated bar p>=${BAR} margin>=${MARGIN} · sentences ${n}`);
console.log('POLARITY total', `${polOk}/${n}`, pct(polOk / n));
for (const [c, v] of Object.entries(pol)) console.log('  ', c.padEnd(9), `${v.ok}/${v.n}`, pct(v.ok / v.n));
console.log('FINE total', `${fineOk}/${n}`, pct(fineOk / n));
for (const [c, v] of Object.entries(fine)) console.log('  ', c.padEnd(9), `${v.ok}/${v.n}`, pct(v.ok / v.n));
