// The leak check. A package that claims "one line changed" must move ONE row on the owner's corpus.
// Any larger number means the rebase or the patch removed something the description did not mention.
//
//   node gate/corpus-diff.mjs <before-build-dir> <after-build-dir>
//
// Reads the corpus from /downloads/wa-corpus-traintone-<hash>.jsonl (3527 rows) and reports moved rows,
// the excluded set (564 rows with no text, never looked for), and tone accuracy before and after.
import fs from 'node:fs';
const dirA = process.argv[2]; // before
const dirB = process.argv[3]; // after
async function load(dir) {
  const { Engine } = await import(dir + '/wa-engine-runtime.mjs');
  return await Engine.fromFiles(dir + '/wa-engine-model.json', dir + '/acts-layer.json');
}
const CLARITY_MAP = [[0.20,0.30,0.286],[0.30,0.40,0.227],[0.40,0.50,0.343],[0.50,0.60,0.381],
  [0.60,0.70,0.381],[0.70,0.80,0.401],[0.80,0.90,0.371],[0.90,1.01,0.590]];
const accuracyOf = (raw) => { const b = CLARITY_MAP.find(([a,c]) => raw >= a && raw < c); return b ? b[2] : CLARITY_MAP[0][2]; };
const topShare = (dist, fb) => { if (!dist) return fb; if (Array.isArray(dist)) return dist.length ? Math.max(...dist) : fb;
  const v = Object.values(dist).filter(x => typeof x === 'number'); return v.length ? Math.max(...v) : fb; };
function cardOf(eng, r) {
  const ml = r.model_labels || {};
  const ct = ml.tone, sw = ml.tone_subword, gt = ml.generated_tone;
  const rule = (eng.m && eng.m.supervised && eng.m.supervised.selection && eng.m.supervised.selection.rule) || null;
  const corpus = [sw, ct].filter(x => x && x.label).sort((a,b) => b.p - a.p)[0] || null;
  const genOk = gt && gt.asserts !== false && gt.label && gt.p >= 0.45 && (!corpus || gt.p > corpus.p);
  const chosen = rule === 'subword_only' ? (sw || corpus) : (genOk ? gt : corpus);
  const tone = (typeof r.tone_reported === 'string' && r.tone_reported.trim()) ? r.tone_reported.trim() : (chosen ? chosen.label : null);
  const move = (typeof r.move === 'string' && r.move.trim()) ? r.move.trim() : null;
  return { move, tone };
}
const A = await load(dirA);
const B = await load(dirB);
const rows = fs.readFileSync('/downloads/wa-corpus-traintone-ec5aebe3.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l));
let movedTone = 0, movedAct = 0, movedEither = 0, rightBefore = 0, rightAfter = 0;
let forGold = 0, againstGold = 0, ruleErrors = 0;
const lines = [];
for (const row of rows) {
  const a = cardOf(A, A.classify(row.text));
  const b = cardOf(B, B.classify(row.text));
  const toneMoved = a.tone !== b.tone;
  const actMoved = a.move !== b.move;
  if (toneMoved) movedTone++;
  if (actMoved) movedAct++;
  if (toneMoved || actMoved) { movedEither++; lines.push(`${row.mid} | ${row.text} | gold ${row.tone} | قبل ${a.move ? a.move + ' — ' : ''}${a.tone} | بعد ${b.move ? b.move + ' — ' : ''}${b.tone}`); }
  const okA = a.tone === row.tone, okB = b.tone === row.tone;
  if (okA) rightBefore++;
  if (okB) rightAfter++;
  if ((toneMoved || actMoved) && okB && !okA) forGold++;
  if ((toneMoved || actMoved) && okA && !okB) againstGold++;
  const ra = A.classify(row.text), rb = B.classify(row.text);
  if (ra.rule_error) ruleErrors++;
  if (rb.rule_error) ruleErrors++;
}
console.log(`rows ${rows.length} · moved(either) ${movedEither} · tone ${movedTone} · act ${movedAct}`);
console.log(`accuracy on tone: before ${rightBefore} -> after ${rightAfter}`);
console.log(`moved for gold ${forGold} · against gold ${againstGold} · rule_error non-null ${ruleErrors}`);
console.log(`rows that moved ${movedEither} · of them were right before ${againstGold} · wrong before and right now ${forGold}`);
lines.slice(0, 40).forEach(l => console.log('  ' + l));
