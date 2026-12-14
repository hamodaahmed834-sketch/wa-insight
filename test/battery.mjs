// Scores the sentence engine on a fixed battery of ordinary Egyptian sentences.
//   node test/battery.mjs [--json]
// Every category gets its own number, so a change has to be judged per category
// rather than by a feeling.
import fs from 'node:fs';
import { tokenize } from '../engine/words.js';
import { loadSemantic, semanticScore, expandSeeds, scoreExpanded } from '../engine/semantic.js';

const MAP = { warm: 'warmth', playful: 'laugh', annoyed: 'reproach', angry: 'conflict', sad: 'sadness', anxious: 'anxiety', neutral: 'neutral', question: 'question', complaint: 'reproach', sarcasm: 'reproach', negation: 'reproach' };
const model = loadSemantic(JSON.parse(fs.readFileSync(new URL('../data/semantic.json', import.meta.url))));
const battery = JSON.parse(fs.readFileSync(new URL('./battery.json', import.meta.url)));

const MODE = process.argv.includes('--expanded') ? 'expanded' : 'seeds';
const expanded = MODE === 'expanded' ? expandSeeds(model) : null;
const perCat = {};
let right = 0;
for (const it of battery.items) {
  const toks = tokenize(it.text);
  const scores = expanded ? scoreExpanded(model, toks, expanded) : semanticScore(model, toks);
  const top = Object.entries(scores).sort((a, b) => b[1].score - a[1].score)[0];
  const want = MAP[it.cat];
  const ok = top && top[0] === want && top[1].score >= 0.45;
  if (ok) right++;
  const c = perCat[it.cat] || (perCat[it.cat] = { n: 0, ok: 0 });
  c.n++;
  if (ok) c.ok++;
}
const pct = (x) => (x * 100).toFixed(1) + '%';
console.log('mode', MODE);
console.log('battery', battery.items.length, 'sentences · correct', right, pct(right / battery.items.length));
for (const [cat, c] of Object.entries(perCat)) console.log(' ', cat.padEnd(10), c.ok + '/' + c.n, pct(c.ok / c.n));
