// Scores the artifact's tone layers on the same 220-sentence battery, with the
// precedence the trainer recommends: the probe answers when the corpus model is
// unsure (<0.4) and the probe is at least 0.45; otherwise the corpus model does.
import fs from 'node:fs';
import { Engine } from '../runtime/wa-engine-runtime.mjs';

const CAT = { warm: 'دافي', playful: 'مرح', annoyed: 'متضايق', angry: 'غاضب', sad: 'حزين', anxious: 'قلق', neutral: 'محايد' };
const battery = JSON.parse(fs.readFileSync(new URL('./battery.json', import.meta.url)));
const eng = await Engine.fromFile(new URL('../models/wa-engine-model.json', import.meta.url).pathname);

function read(text) {
  const r = eng.classify(text);
  const tone = r.model_labels && r.model_labels.tone;
  const probe = r.model_labels && r.model_labels.probe_tone;
  let layer = 'corpus', chosen = tone;
  if (tone && probe && tone.p < 0.4 && probe.p >= 0.45) { layer = 'probe'; chosen = probe; }
  return { label: chosen ? chosen.label : null, p: chosen ? chosen.p : 0, layer, words: (chosen && chosen.top_words) || [] };
}

const per = {};
let ok = 0, n = 0;
for (const it of battery.items) {
  const want = CAT[it.cat];
  if (!want) continue;
  const got = read(it.text);
  const hit = got.label === want;
  n++; if (hit) ok++;
  const c = per[it.cat] || (per[it.cat] = { n: 0, ok: 0, probe: 0 });
  c.n++; if (hit) c.ok++; if (got.layer === 'probe') c.probe++;
}
const pct = (x) => (x * 100).toFixed(1) + '%';
console.log('tone-covered sentences', n, '· correct', ok, pct(ok / n));
for (const [cat, c] of Object.entries(per)) console.log(' ', cat.padEnd(9), `${c.ok}/${c.n}`, pct(c.ok / c.n), c.probe ? `(probe ${c.probe})` : '');
