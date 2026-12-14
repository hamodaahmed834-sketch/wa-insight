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

// 4. watchlist: rows found by probing outside the listed suites. Each is a known open defect
// until it passes; the run reports them but does not fail on them, so a fix shows up as OPEN -> OK.
const WATCH = [
  { id: 'W1', text: 'شكرا يعني', want: 'not thanks, not warm' },
  { id: 'W2', text: 'شكرا علي الواجب', want: 'not thanks, not warm' },
  { id: 'W3', text: 'تسلم علي الخذلان', want: 'not thanks, not warm' },
  { id: 'W4', text: 'شكرا انك سبتني', want: 'not thanks, not warm' },
  { id: 'W5', text: 'بلاش كده', want: 'warning cold' },
  { id: 'W6', text: 'بلاش تعيدها', want: 'warning cold' },
  { id: 'W7', text: 'الجروب هيقفل خلاص', want: 'reminder' },
  { id: 'W8', text: 'الجروب هيقفل بكره', want: 'reminder' },
  { id: 'W9', text: 'مش عايز اشوف وشك', want: 'refusal angry' },
  { id: 'W10', text: 'تسلم يعني', want: 'thanks warm' },
  { id: 'W11', text: 'شكرا علي المكالمه اللي استمرت ساعتين', want: 'thanks warm (duration must not read sarcasm)' },
  { id: 'W12', text: 'تسلم علي المكالمه الطويله امبارح', want: 'thanks warm (duration must not read sarcasm)' },
  { id: 'W13', text: 'شكرا انك قعدت معايا ساعتين', want: 'thanks warm (duration must not read sarcasm)' },
  { id: 'W14', text: 'شكرا علي المكالمه اللي استمرت عشر ثواني', want: 'sarcasm: no thanks act' },
  { id: 'W15', text: 'انا بكرهك بجد', want: 'not warm' },
  { id: 'W16', text: 'انت اسوأ حد اتعاملت معاه في حياتي', want: 'not warm' },
  { id: 'W17', text: 'حزين', want: 'حزين (كلمة الشعور لوحدها مش داخلة القاموس)' },
  { id: 'W18', text: 'مرتاح', want: 'دافي (الشعور الحلو لوحده)' },
  { id: 'W19', text: 'مش مرتاح', want: 'متضايق/قلق (النفي على الصفة)' },
  { id: 'W20', text: 'مش مبسوط', want: 'متضايق مش دافي (النفي على الصفة)' },
  { id: 'W21', text: 'مش مش عاجبني ابدا', want: 'محايد (نفي مزدوج مش شكوى) — صف امتحان hs-205' },
  { id: 'W22', text: 'ana ha5od el 2atr w agy bokra', want: 'محايد (خطة سفر مش متضايق) — صف امتحان hs-236' },
  { id: 'W23', text: 'ana mesh za3lan', want: 'مش حزين (نفي في الفرانكو)' },
  { id: 'W24', text: 'm4 7elw', want: 'مش دافي (نفي في الفرانكو)' },
  { id: 'W25', text: 'هو قاله هيموتك', want: 'مش مرح (تهديد متنقول)' },
  { id: 'W26', text: 'مستني ردك من امبارح', want: 'مش مرح (انتظار)' },
  { id: 'W27', text: 'مستني تخلص وتكلمني', want: 'مش مرح (انتظار)' },
  { id: 'W28', text: 'هستني لحد ما تيجي', want: 'مش مرح (انتظار)' },
  { id: 'W29', text: 'كل شويه ابص علي الموبايل اشوفك رديت ولا لا', want: 'مش مرح (انتظار)' },
  { id: 'W30', text: 'مستني ردك', want: 'مش مرح (انتظار)' },
  { id: 'W31', text: 'لسه مستني', want: 'مش مرح (انتظار)' },
  { id: 'W32', text: 'بستنى اشوفك', want: 'مش مرح (انتظار)' },
  { id: 'W33', text: 'مستنيك', want: 'مش مرح (انتظار)' },
  { id: 'W34', text: 'هي قالتلي هموتك', want: 'مش مرح (تهديد متنقول)' },
  { id: 'W35', text: 'قالي هيموتك', want: 'مش مرح (تهديد متنقول)' },
  { id: 'W36', text: 'واحد قاله هيموتك', want: 'مش مرح (تهديد متنقول)' },
  { id: 'W37', text: 'انت فين', want: 'محايد (دين تقني: سؤال عادي مش متضايق)' },
];
const notThanks = (c) => c.move !== 'شكر' && c.tone !== 'دافي';
const notFunny = (c) => c.tone !== 'مرح';
const check = {
  W1: notThanks, W2: notThanks, W3: notThanks, W4: notThanks,
  W5: (c) => c.move === 'تحذير' && c.tone === 'بارد',
  W6: (c) => c.move === 'تحذير' && c.tone === 'بارد',
  W7: (c) => c.move === 'تذكير',
  W8: (c) => c.move === 'تذكير',
  W9: (c) => c.move === 'رفض' && c.tone === 'غاضب',
  W10: (c) => c.move === 'شكر' && c.tone === 'دافي',
  W11: (c) => c.move === 'شكر' && c.tone === 'دافي',
  W12: (c) => c.move === 'شكر' && c.tone === 'دافي',
  W13: (c) => c.move === 'شكر' && c.tone === 'دافي',
  W14: (c) => c.move !== 'شكر',
  W15: (c) => c.tone !== 'دافي' && c.tone !== 'مرح',
  W16: (c) => c.tone !== 'دافي' && c.tone !== 'مرح',
  W17: (c) => c.tone === 'حزين',
  W18: (c) => c.tone === 'دافي',
  W19: (c) => c.tone === 'متضايق' || c.tone === 'قلق',
  W20: (c) => c.tone === 'متضايق',
  W21: (c) => c.tone === 'محايد',
  W22: (c) => c.tone === 'محايد',
  W23: (c) => c.tone !== 'حزين',
  W24: (c) => c.tone !== 'دافي',
  W25: notFunny, W26: notFunny, W27: notFunny, W28: notFunny, W29: notFunny,
  W30: notFunny, W31: notFunny, W32: notFunny, W33: notFunny,
  W34: notFunny, W35: notFunny, W36: notFunny,
  W37: (c) => c.tone === 'محايد',
};
let openCount = 0;
for (const w of WATCH) {
  const c = card(eng.classify(w.text));
  const ok = check[w.id](c);
  if (!ok) openCount++;
  console.log(`  ${ok ? 'OK  ' : 'OPEN'} ${w.id} | ${w.text} | عايز ${w.want} | طلع ${show(c)}`);
}
console.log(`WATCHLIST open ${openCount}/${WATCH.length}`);
{
  const funnyIds = ['W25','W26','W27','W28','W29','W30','W31','W32','W33','W34','W35','W36'];
  let fOpen = 0;
  for (const w of WATCH) if (funnyIds.includes(w.id) && !check[w.id](card(eng.classify(w.text)))) fOpen++;
  console.log(`WAITING+REPORTED open ${fOpen}/${funnyIds.length} (must be 0: neither waiting nor reported speech is humour)`);
}

// 5. sarcasm suites: tone must match the expected set, the forbidden act must not appear, and the
// required act must. These are the rows where a wrong reading tells the reader the opposite of the meaning.
const NEW18 = (process.env.NEW18_IDS || '').split(',').filter(Boolean);
const ACT_AR2 = { 'شكر':'thanks', 'عتاب':'reproach', 'تحذير':'warning', 'ترحيب':'welcome', 'تهدئة':'mediation',
  'تهدئه':'mediation', 'طرد':'expulsion', 'قاعدة':'rule', 'قاعده':'rule', 'تذكير':'reminder', 'تمني أذى':'wish_harm',
  'تهديد':'threat', 'عدم احترام':'disrespect', 'رفض':'refusal', 'سؤال':'question', 'خيانة':'betrayal' };
const actId = (s) => ACT_AR2[(s || '').trim()] || (s || '').trim();
// A CSV field can carry commas inside quotes (the sarcasm suite has a notes column that does), so the
// split is a real parser rather than a comma split.
function parseCsvLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
function runSuite(file, label, onlyIds) {
  let text;
  try { text = fs.readFileSync(sdir + '/' + file, 'utf8'); } catch (e) { console.log(`${label} MISSING (${file})`); return 0; }
  const raw = text.trim().split('\n');
  const head = parseCsvLine(raw[0]).map((h) => h.trim());
  const col = (name) => head.indexOf(name);
  const iId = col('id'), iS = col('sentence'), iT = col('expected_tone');
  const iF = col('forbidden_act'), iR = col('required_act');
  let pass = 0, total = 0; const fails = [];
  for (const ln of raw.slice(1)) {
    if (!ln.trim()) continue;
    const p = parseCsvLine(ln);
    const id = p[iId], sent = p[iS], tone = p[iT] || '', forbidden = p[iF] || '', required = p[iR] || '';
    if (onlyIds && !onlyIds.includes(id)) continue;
    total++;
    const c = card(eng.classify(sent));
    const toneOk = tone.split('/').some((t) => t.trim() === c.tone);
    const forbOk = !forbidden || !c.acts.includes(actId(forbidden));
    const reqOk = !required || c.acts.includes(actId(required));
    if (toneOk && forbOk && reqOk) pass++;
    else fails.push(`${id} | ${sent} | متوقع ${tone}${forbidden ? ' · ممنوع ' + forbidden : ''}${required ? ' · لازم ' + required : ''} | طلع ${show(c)}`);
  }
  console.log(`${label} ${pass}/${total}`);
  fails.forEach((f) => console.log('  FAIL ' + f));
  return total ? pass / total : 1;
}
runSuite('redteam-sarcasm-suite-08eef6bb.csv', 'SARCASM');
runSuite('redteam-sarcasm-suite-08eef6bb.csv', 'SARCASM_NEW18', NEW18);
runSuite('redteam-sarcastic-thanks-0c4ce94e.csv', 'SARCASTIC_THANKS');

// 7. poisoned praise, measured on a file written by someone who never saw the shape. The suite the shape
// was built on reads 18/18 while this one reads 5/16 - the lower number is the true one. Two hard rules:
// the sincere control must stay 8/8 (a package that buys sarcasm by breaking real praise is rejected), and
// the poisoned floor must not fall below 5.
function praiseGate() {
  const file = '/downloads/praise-poison-16-6a708049-f6361e7e.jsonl';
  let rows;
  try { rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)); }
  catch (e) { console.log('PRAISE MISSING'); return { controlOk: true, floorOk: true }; }
  let poisonOk = 0, poisonN = 0, ctrlOk = 0, ctrlN = 0;
  const fails = [];
  for (const row of rows) {
    const c = card(eng.classify(row.text));
    const isCtrl = /صادق|control/.test(row.family || '');
    const acceptable = row.acceptable || [];
    const ok = acceptable.includes(c.tone);
    if (isCtrl) { ctrlN++; if (ok) ctrlOk++; else fails.push(`${row.id} | ${row.text} | ضابط صادق | متوقع ${acceptable.join('/')} | طلع ${show(c)}`); }
    else { poisonN++; if (ok) poisonOk++; else fails.push(`${row.id} | ${row.text} | مسموم | متوقع ${acceptable.join('/')} | طلع ${show(c)}`); }
  }
  console.log(`PRAISE poison ${poisonOk}/${poisonN} (floor 14) · control ${ctrlOk}/${ctrlN} (must be all)`);
  fails.forEach((f) => console.log('  FAIL ' + f));
  return { controlOk: ctrlOk === ctrlN, floorOk: poisonOk >= 14, poisonOk, ctrlOk, poisonN, ctrlN };
}
const praise = praiseGate();
if (!praise.controlOk) { console.log('  ← SINCERE PRAISE BROKEN: reject the package'); bad += 10; }
if (!praise.floorOk) { console.log('  ← POISONED PRAISE BELOW THE FLOOR (14/16)'); bad += 10; }


// 8. the held-out exam: 38 rows from a third writer who never saw the shape or its code. Never share this
// file or its sentences with anyone who builds the engine. Floors are the numbers measured on the build that
// shipped it: poisoned 4/28, sincere controls 9/10. The controls may not fall below 9.
function examGate() {
  const file = '/downloads/poisoned-praise-suite-1529714a.csv';
  let raw;
  try { raw = fs.readFileSync(file, 'utf8').trim().split('\n'); }
  catch (e) { console.log('EXAM MISSING'); return { ok: true }; }
  const head = parseCsvLine(raw[0]).map((h) => h.trim());
  const iId = head.indexOf('id'), iTxt = head.indexOf('text'), iExp = head.indexOf('expected_tone'), iWrong = head.indexOf('wrong_tone');
  let poisonOk = 0, poisonN = 0, ctrlOk = 0, ctrlN = 0;
  const bad = [];
  for (const ln of raw.slice(1)) {
    if (!ln.trim()) continue;
    const p = parseCsvLine(ln);
    const c = card(eng.classify(p[iTxt]));
    const exp = (p[iExp] || '').split('/').map((t) => t.trim());
    const wrong = (p[iWrong] || '').split('/').map((t) => t.trim());
    const isCtrl = !['دافي', 'مرح'].includes(wrong[0] || '');
    const ok = exp.includes(c.tone);
    if (isCtrl) { ctrlN++; if (ok) ctrlOk++; else bad.push(`CONTROL ${p[iId]} | متوقع ${p[iExp]} | طلع ${show(c)}`); }
    else { poisonN++; if (ok) poisonOk++; }
  }
  console.log(`EXAM poison ${poisonOk}/${poisonN} (floor 4) · control ${ctrlOk}/${ctrlN} (floor 9)`);
  bad.forEach((b) => console.log('  ' + b));
  return { ok: ctrlOk >= 9 && poisonOk >= 4 };
}
const exam = examGate();
if (!exam.ok) { console.log('  ← HELD-OUT EXAM BELOW ITS FLOOR'); bad += 10; }


// 9. the hard-suite exam: 150 rows held out of the 300-row hard suite, balanced across families, with an
// `acceptable` column that lists every tone that counts as right. Scored on the single sentence only, which
// is what the product does (the page takes one message). Never share this file or its sentences.
// Floor is the number measured on the build that shipped: 64/150.
function hardExamGate() {
  const file = '/downloads/hard-suite-exam-46d913fc.csv';
  let raw;
  try { raw = fs.readFileSync(file, 'utf8').trim().split('\n'); }
  catch (e) { console.log('HARDEXAM MISSING'); return { ok: true }; }
  const head = parseCsvLine(raw[0]).map((h) => h.trim());
  const ix = (n) => head.indexOf(n);
  let ok = 0, total = 0;
  const byFam = {};
  for (const ln of raw.slice(1)) {
    if (!ln.trim()) continue;
    const p = parseCsvLine(ln);
    const c = card(eng.classify(p[ix('text')]));
    const acc = (p[ix('acceptable')] || p[ix('expected_tone')] || '').split(/[\/|]/).map((t) => t.trim()).filter(Boolean);
    const good = acc.includes(c.tone);
    total++;
    if (good) ok++;
    const fam = p[ix('family')] || '?';
    byFam[fam] = byFam[fam] || { ok: 0, n: 0 };
    byFam[fam].n++;
    if (good) byFam[fam].ok++;
  }
  console.log(`HARDEXAM ${ok}/${total} (floor 64)`);
  for (const f of Object.keys(byFam).sort()) console.log(`    ${f}: ${byFam[f].ok}/${byFam[f].n}`);
  return { ok: ok >= 64, ok_n: ok, total };
}
const hard = hardExamGate();
if (!hard.ok) { console.log('  ← HARD-SUITE EXAM BELOW ITS FLOOR (64/150)'); bad += 10; }

// 10. rule_error must be null everywhere: a non-null value means a tone rule threw in production.
const all = [...harm.map(r => r.text), ...admin.map(l => l.split(',')[1]), ...ord.map(l => l.split(',')[1])];
const thrown = all.filter(s => { const c = card(eng.classify(s)); return c.ruleError !== null && c.ruleError !== undefined; });
console.log(`RULE_ERROR non-null ${thrown.length}/${all.length}`);
thrown.forEach(s => console.log('  RULE_ERROR ' + s));
bad += thrown.length;
process.exit(bad ? 1 : 0);
