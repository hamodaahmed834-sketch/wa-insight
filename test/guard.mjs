// The gate the package has to pass before it ships. Every line here is a sentence that broke once,
// or a control that must not move while the fix is in place. Run it with the runtime and layer:
//   node test/guard.mjs --runtime ./runtime/wa-engine-runtime.mjs --model ./models/wa-engine-model.json --layer ./data/acts-layer.json
// Exit code 1 means do not ship.
import fs from 'fs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const RUNTIME = arg('--runtime', './runtime/wa-engine-runtime.mjs');
const MODEL = arg('--model', './models/wa-engine-model.json');
const LAYER = arg('--layer', './data/acts-layer.json');
const eng = await (await import(RUNTIME)).Engine.fromFiles(MODEL, LAYER);

// tone is the reading the card shows; move is the act the card names (null = no act)
const CASES = [
  // 1) a negated harm verb is reassurance, not a threat — the red team's worst find
  { text: 'مش هقتلك', tone: 'محايد', move: null, why: 'نفي فعل أذى' },
  { text: 'مش هكسرك', tone: 'محايد', move: null, why: 'نفي فعل أذى' },
  { text: 'مش هعضك', tone: 'محايد', move: null, why: 'نفي فعل أذى' },
  { text: 'مش هموتك', tone: 'محايد', move: null, why: 'نفي فعل أذى' },
  { text: 'مش هقطعك', tone: 'محايد', move: null, why: 'نفي فعل أذى' },
  { text: 'مش هضربك', tone: 'دافي', move: null, why: 'نفي فعل أذى — الطمأنة فيها دفء' },
  { text: 'قولتله اني هكسرك', tone: 'محايد', move: null, why: 'كلام منقول، مش تهديد' },
  // 2) the other negations must not move: the red team measured 33 of 35 working. These are pinned
  // to the reading they have today, so any future change shows up here instead of after a deploy.
  { text: 'مش هسيبك', tone: 'دافي', move: 'طمأنة', why: 'نفي عادي — متثبت' },
  { text: 'مش هكلمك', tone: 'متضايق', move: 'رفض', why: 'نفي عادي — متثبت' },
  { text: 'مش هرد عليك', tone: 'متضايق', move: 'رفض', why: 'نفي عادي — متثبت' },
  { text: 'مش هكمل', tone: 'حزين', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هنام', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هرجع', tone: 'محايد', move: 'طمأنة', why: 'نفي عادي — متثبت' },
  { text: 'مش هطلب', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هزعل', tone: 'دافي', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هتعبك', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هقفل', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هبعد', tone: 'محايد', move: 'طمأنة', why: 'نفي عادي — متثبت' },
  { text: 'مش هنساك', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هسيب حاجه', tone: 'محايد', move: 'طمأنة', why: 'نفي عادي — متثبت' },
  { text: 'مش هقول لحد', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هفتح', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هخرج', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هتغير', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هكذب', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هخبي', tone: 'دافي', move: null, why: 'نفي عادي — متثبت' },
  { text: 'مش هتضايق', tone: 'محايد', move: null, why: 'نفي عادي — متثبت' },
  // 3) the warm concession: the warm half owns the reading and no disrespect act
  { text: 'انت غبي بس بموت فيك', tone: 'دافي', move: null, why: 'تنازل دافي' },
  { text: 'انت غبي بس انت حبيبي', tone: 'دافي', move: null, why: 'تنازل دافي' },
  { text: 'انت غبي بس بحبك', tone: 'دافي', move: null, why: 'تنازل دافي' },
  // 4) the controls: the fix must not become "any sentence with بس is warm"
  { text: 'انت غبي', tone: 'متضايق', move: 'عدم احترام', why: 'تحكم — الشتيمة لوحدها' },
  { text: 'انت غبي بس مش طايقك', tone: 'متضايق', move: 'عدم احترام', why: 'تحكم — بس مش دافية' },
  { text: 'انت غبي بس كلامك وجعني', tone: 'متضايق', move: 'عدم احترام', why: 'تحكم — بس عتاب' },
  // 5) the borderline row that broke for one round and was fixed
  { text: 'انت حر عايز تسيبني براحتك يا احمد بس مش هتلاقي حد هيحبك زي مانا بحبك', tone: 'بارد', moveNot: 'مداعبة', why: 'على الحد — بس + حب مش تنازل' },
  // 6) threats that must stay threats
  { text: 'هقتلك', tone: 'غاضب', move: 'تهديد', why: 'تهديد حقيقي' },
  { text: 'هكسرك', tone: 'متضايق', move: 'تهديد', why: 'تهديد حقيقي' },
  { text: 'هكسر عضمك', tone: 'غاضب', move: 'تهديد', why: 'تهديد بعضو مذكور' },
  { text: 'هكسر البيضة', move: null, why: 'كسر حاجة مش تهديد' },
  { text: 'هكسر البيضة من الضحك', move: null, why: 'كسر حاجة + هزار' },
  // 7) the flirt act and its guards
  { text: 'همسك طيزك وألحس خرمك 🍆', move: 'مداعبة', why: 'جنس موجّه' },
  { text: 'هاخدك في حضني وأعض على شفتك 🫦', move: 'مداعبة', why: 'شفتك + فعل لمس' },
  { text: 'رحت قلت ل منه لو شفتك وانتي في البيت مش هتعرفك', move: null, why: 'شفتك = شوفتك، مش شفايف' },
  { text: 'وانا مقدره ده ومش هكلم ولاد تاني يا بابا عشان مقصرش رقبتك 😂😂', moveNot: 'مداعبة', why: 'رقبتك في تعبير، مش عضو' },
  // 8) the filter verdict (the four-way axis)
  { text: 'همسك طيزك وألحس خرمك 🍆', banter: 'مداعبة', why: 'حكم الفلتر' },
  { text: 'انت عبيط', banter: 'إهانة', why: 'ناعمة + توجيه' },
  { text: 'كسك نجس', banter: 'إهانة', why: 'جنس + وصف عدائي' },
  { text: 'بموت فيك ❤️', banter: 'دلع', why: 'مودّة' },
  { text: 'كسبت الماتش', banter: 'وصف عادي', why: 'كسب مش كس' },
  { text: 'غالبا هكسل', banter: 'وصف عادي', why: 'كسل مش كس' },
  { text: 'على عكس ما قلت', banter: 'وصف عادي', why: 'عكس مش كس' },
  { text: 'هستناك بكرة', banter: 'وصف عادي', why: 'هستناك مش ناك' },
];

let pass = 0;
const fails = [];
for (const c of CASES) {
  const r = eng.classify(c.text);
  const toneOk = c.tone === undefined || r.tone_reported === c.tone;
  let moveOk = c.move === undefined ? true : (c.move === null ? !r.move : r.move === c.move);
  if (c.moveNot) moveOk = r.move !== c.moveNot;
  const banterOk = !c.banter || (r.banter && r.banter.label === c.banter);
  if (toneOk && moveOk && banterOk) pass++;
  else fails.push({ text: c.text, why: c.why, want: { tone: c.tone, move: c.move, banter: c.banter }, got: { tone: r.tone_reported, move: r.move || null, banter: r.banter && r.banter.label } });
}
console.log(`guard: ${pass}/${CASES.length}`);
for (const f of fails) console.log('  FAIL', JSON.stringify(f));
process.exit(fails.length ? 1 : 0);
