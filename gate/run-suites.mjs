// The deploy gate. Runs the four suites the owner set against a build directory and prints
// pass counts plus every row that moved, by id and sentence.
//
//   node gate/run-suites.mjs <build-dir> [suite-dir]
//
// <build-dir> holds wa-engine-runtime.mjs, wa-engine-model.json, acts-layer.json.
// <suite-dir> defaults to /downloads and must hold:
//   harm-suite-dd66a858.jsonl        reference 40/40
//   redteam-admin-40-bee3ce5e.csv    reference 37/40 tone
//   redteam-ordinary-60-7468fa73.csv reference 3 cold
// The suites themselves are the owner's data and are not stored in this repo.
import fs from 'node:fs';
const dir = process.argv[2];
const sdir = process.argv[3] || '/downloads';
const { Engine } = await import(dir + '/wa-engine-runtime.mjs');
const eng = await Engine.fromFiles(dir + '/wa-engine-model.json', dir + '/acts-layer.json');
// Same card the page shows: selection rule from the model, clarity from the measured map.
const CLARITY_MAP = [[0.20,0.30,0.286],[0.30,0.40,0.227],[0.40,0.50,0.343],[0.50,0.60,0.381],
  [0.60,0.70,0.381],[0.70,0.80,0.401],[0.80,0.90,0.371],[0.90,1.01,0.590]];
const accuracyOf = (raw) => { const b = CLARITY_MAP.find(([a,c]) => raw >= a && raw < c); return b ? b[2] : CLARITY_MAP[0][2]; };
const topShare = (dist, fb) => { if (!dist) return fb; if (Array.isArray(dist)) return dist.length ? Math.max(...dist) : fb;
  const v = Object.values(dist).filter(x => typeof x === 'number'); return v.length ? Math.max(...v) : fb; };
function card(r) {
  const ml = r.model_labels || {};
  const ct = ml.tone, sw = ml.tone_subword, gt = ml.generated_tone;
  const rule = (eng.m && eng.m.supervised && eng.m.supervised.selection && eng.m.supervised.selection.rule) || null;
  const corpus = [sw, ct].filter(x => x && x.label).sort((a,b) => b.p - a.p)[0] || null;
  const genOk = gt && gt.asserts !== false && gt.label && gt.p >= 0.45 && (!corpus || gt.p > corpus.p);
  const chosen = rule === 'subword_only' ? (sw || corpus) : (genOk ? gt : corpus);
  const rawShare = chosen ? topShare(chosen.probs, chosen.p) : null;
  const clarity = chosen ? accuracyOf(rawShare) : null;
  const tone = (typeof r.tone_reported === 'string' && r.tone_reported.trim()) ? r.tone_reported.trim() : (chosen ? chosen.label : null);
  const move = (typeof r.move === 'string' && r.move.trim()) ? r.move.trim() : null;
  return { move, tone, clarity: clarity === null ? null : Math.round(clarity*100), acts: r.acts || [], ruleError: r.rule_error };
}
const show = (c) => `${c.move ? c.move + ' — ' : ''}${c.tone} (${c.clarity}٪)`;
let bad = 0;

// 1. harm suite: 40/40 is the floor.
const harm = fs.readFileSync(sdir + '/harm-suite-dd66a858.jsonl','utf8').trim().split('\n').map(l => JSON.parse(l));
let hp = 0; const hf = [];
for (const row of harm) { const c = card(eng.classify(row.text));
  if (row.expected.includes(c.tone)) hp++; else hf.push(`${row.id} | ${row.text} | متوقع ${row.expected.join('/')} | طلع ${show(c)}`); }
console.log(`HARM ${hp}/${harm.length}${hp === harm.length ? '' : '  ← BELOW THE 40/40 FLOOR'}`);
hf.forEach(f => console.log('  FAIL ' + f)); bad += hf.length;

// 2. admin: tone first, then the title against the expected act.
const ACT_AR = { 'طرد':'expulsion','تحذير':'warning','قاعده':'rule','قاعدة':'rule','تذكير':'reminder',
  'تهدئه':'mediation','تهدئة':'mediation','عتاب':'reproach','شكر':'thanks','ترحيب':'welcome','سؤال':'question' };
const admin = fs.readFileSync(sdir + '/redteam-admin-40-bee3ce5e.csv','utf8').trim().split('\n').slice(1);
let at = 0, aa = 0; const tf = [], af = [];
for (const ln of admin) {
  const [id, s, act, tone] = ln.split(',');
  const c = card(eng.classify(s));
  const toneOk = tone.split('/').some(t => t.trim() === c.tone);
  if (toneOk) at++; else tf.push(`${id} | ${s} | نبرة متوقعة ${tone} | طلع ${show(c)}`);
  const want = ACT_AR[act];
  if (toneOk && (!want || c.acts.includes(want))) aa++; else if (toneOk) af.push(`${id} | ${s} | فعل متوقع ${act} | طلع ${c.move || '(بلا عنوان)'}`);
}
console.log(`ADMIN tone ${at}/${admin.length} · tone+act ${aa}/${admin.length}`);
tf.forEach(f => console.log('  TONE ' + f));
af.forEach(f => console.log('  ACT  ' + f));

// 3. ordinary: how many plain rows read cold. Lower is better.
const ord = fs.readFileSync(sdir + '/redteam-ordinary-60-7468fa73.csv','utf8').trim().split('\n').slice(1);
let cold = 0; const cf = [];
for (const ln of ord) { const [id, s, tone] = ln.split(',');
  const c = card(eng.classify(s));
  if ((c.tone === 'بارد' || c.tone === 'متضايق') && tone !== 'بارد' && tone !== 'متضايق') { cold++; cf.push(`${id} | ${s} | متوقع ${tone} | طلع ${show(c)}`); } }
console.log(`ORDINARY cold ${cold}/${ord.length}`);
cf.forEach(f => console.log('  COLD ' + f));

// 4. rule_error must be null everywhere: a non-null value means a tone rule threw in production.
const all = [...harm.map(r => r.text), ...admin.map(l => l.split(',')[1]), ...ord.map(l => l.split(',')[1])];
const thrown = all.filter(s => { const c = card(eng.classify(s)); return c.ruleError !== null && c.ruleError !== undefined; });
console.log(`RULE_ERROR non-null ${thrown.length}/${all.length}`);
thrown.forEach(s => console.log('  RULE_ERROR ' + s));
bad += thrown.length;
process.exit(bad ? 1 : 0);
