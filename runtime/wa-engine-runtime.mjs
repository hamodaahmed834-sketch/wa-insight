/**
 * WA relationship-intelligence runtime (JavaScript, zero dependencies).
 * Runs in Node 18+ and in the browser. Loads wa-engine-model.json and does
 * parsing, featurising, scoring and the full relationship report.
 *
 *   import { Engine } from "./wa-engine-runtime.mjs";
 *   const eng = await Engine.fromFile("./wa-engine-model.json"); // or Engine.fromModel(json)
 *   eng.classify("مش عايز اتكلم");
 *   eng.analyzeText(text, { mode: "window" });
 *
 * Node CLI: node wa-engine-runtime.mjs wa-engine-model.json chat.txt [--mode window]
 */
export const VERSION = "1.0.0";



const AR_DIGITS_MAP = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };
const MARKS_RE = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\u00a0\ufeff\u061c\u0640]/g;
const DIAC_RE = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g;
const LETTER_MAP = { "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي", "گ": "ك", "ڤ": "ف", "پ": "ب", "چ": "ج" };
const FRANCO = { "2": "ء", "3": "ع", "4": "ث", "5": "خ", "6": "ط", "7": "ح", "8": "ق", "9": "ص" };
const TOKEN_RE = /[A-Za-z\u0600-\u06FF0-9]+/g;
const LATIN_RE = /[A-Za-z]/;
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{FE0F}\u{2764}\u{2665}\u{2666}]/gu;
const STRETCH_RE = /(.)\1{1,}/g;
const STRETCHED_RE = /(.)\1{2,}/;
const LETTER_TEST = /\p{L}/u;
const WS_RE = /[ \t]+/g;
import { loadLayer, composeTextFull, supports, isGreeting, ACT_AR, arDigits } from "./acts_runtime.mjs";
// The acts that make the headline: what the message is doing, which the composer knows structurally.
// The order the headline is chosen in: the specific doing first, the sentence properties last.
// A headline has to be a meaning, not a grammatical feature: «نفي» and «توكيد» are properties of a
// sentence, «خيانة» and «رفض» are what it is doing. The move reports the doing; the syntax comes back
// separately for the details panel, so a third of his messages never headline as grammar.
const MEANINGFUL_ACTS = new Set(["betrayal", "disrespect", "neglect", "provocation", "threat", "reassurance",
  "refusal", "request", "question", "closing", "surrender"]);
const SYNTACTIC_ACTS = new Set(["negation", "emphasis", "addendum", "continuation", "reason",
  "softener", "surprise", "vocative"]);
const MOVE_ORDER = ["betrayal", "disrespect", "neglect", "provocation", "threat", "reassurance", "refusal", "question",
  "closing", "surrender", "request", "negation", "emphasis", "softener", "surprise", "reason",
  "continuation", "addendum", "vocative"];
const DECISIVE_ACTS = new Set(["betrayal", "disrespect", "neglect", "provocation", "threat", "reassurance", "question", "negation", "closing", "refusal"]);
// Tones a decisive act's own rows can support. تهديد excludes the warm tones by the owner's reading.
// Measured on the 120 accusation rows, not on anybody's judgement: only 10 of 120 read warm, 7 of those
// carry laughing emoji, and none of the direct accusations without emoji read warm. محايد is legitimate —
// half of the betrayal accusations are flat or hurt rather than angry — so the guard excludes the warm
// tones only, and a laughter marker removes the act before the guard is ever consulted.
// بارد is in the batch (7 of 120) but it describes the accused going flat, not what the sentence is
// doing, and it won the ranking on «هروح أرتبط بواحدة أحسن منك» — a betrayal reading as cold rather
// than hurt. Left out of the set so an accusation lands on a feeling; re-fit when the rows are split
// by who is speaking.
const NOT_WARM = ["محايد", "متضايق", "قلق", "غاضب", "حزين"];
// From the 87 rare-act rows, each measured rather than judged:
//   طمأنة 25 rows: 20 دافي، 4 مرح، 1 محايد — no negative row at all, the cleanest signature we have.
//   تهديد 7 rows: متضايق 3، حزين 2، قلق 1، غاضب 1 — never warm and usually hurt rather than furious,
//     so محايد is out and غاضب must not be the default.
//   رفض 20 rows: محايد 11، متضايق 4 — flat, not hostile. A refusal read as غاضب is wrong more often
//     than right, the opposite of what a keyword rule would produce.
const THREAT_TONES = ["متضايق", "حزين", "قلق", "غاضب"];
const REFUSAL_TONES = ["محايد", "متضايق"];
// عدم احترام is a draft, but a flat reading on «قلة أدب» is the worst single outcome in the set, so its
// tones are the ones disrespect actually carries and محايد is out until the labels say otherwise.
const DISRESPECT_TONES = ["متضايق", "غاضب", "بارد"];
const WARM_TONES = ["دافي", "مرح", "محايد"];
// What counts as evidence of humour: a laughing emoji, laughter in the words, or an explicit joke marker.
// The withdrawal and boundary family: these are never warm. Kept separate from the humour guard so the
// two can be measured apart.
const WITHDRAWAL_FAMILY_RE = /(سيبني\s*في\s*حالي|سييبيني\s*في\s*حالي|سيبني\s*لوحدي|ابعد\s*عني|ابعدني\s*عنك|متكلمنيش|متكلمني|ملكش\s*دعوة\s*بيا|ملكش\s*دعوه\s*بيا|اخرج\s*من\s*حياتي|خلصت\s*الكلام\s*معاك|مش\s*عايز\s*اتكلم)/;
// The other half of the humour guard. The layer never produces مرح from laughter: «😂😂» alone came back
// محايد 23% and «ههههههه» alone is not a joke it recognises. So a marker has to force the reading, not
// merely be allowed to keep it. Narrow on purpose: only laughter that cannot be a complaint, only when no
// act says the message is hostile, and never on a negated joke word («مش بهزر» is a serious statement).
const LAUGH_FORCE_RE = /(😂|🤣|😹|ههه|هههه)/;
const JOKE_WORD_RE = /(هزار|بهزر|بهرز|بمزح|بمزاح)/;
const NEG_JOKE_RE = /(مش|ما|مب)\s*(بهزر|بهرز|بمزح|بمزاح|هزار)/;
const HUMOUR_MARK_RE = /(😂|🤣|😹|😆|😄|😅|😁|ههه|هزار|بهزر|بهرز|بمزح|بمزاح|ضحك)/;
// A promise to be in touch later: «هكلمك بعدين»، «هكلمك بالليل»، «نتكلم بعدين»، «هبعتلك».
const DEFER_RE = /(هكلمك|هكلمك|هكلمكوا|نتكلم|هبعتلك|هرد عليك|هرجعلك)/;
// Exported so the page can read the act-to-tones table and refuse a model tone the act cannot carry.
// It lives in the source rather than being added at deploy time: a file edited on the way to the page
// is a file whose hash nobody can verify.
export const TONE_GUARD = { provocation: THREAT_TONES, betrayal: NOT_WARM, threat: THREAT_TONES, disrespect: DISRESPECT_TONES,
                     neglect: NOT_WARM, reassurance: WARM_TONES, refusal: REFUSAL_TONES };

export const NEGATORS = new Set(["مش", "ما", "لا", "بلاش", "مفيش", "ابدا", "ولا", "مب", "غير"]);

export function clean(t) {
  let s = t.replace(MARKS_RE, "").replace(/[٠-٩۰-۹]/g, (c) => AR_DIGITS_MAP[c] || c);
  return s.replace(DIAC_RE, "");
}
export function lightClean(t) {
  return t.replace(MARKS_RE, "").replace(/[٠-٩۰-۹]/g, (c) => AR_DIGITS_MAP[c] || c);
}
export function normToken(t) {
  let s = t.toLowerCase();
  let out = "";
  for (const ch of s) out += LETTER_MAP[ch] || ch;
  return out;
}
export function collapse(t) { return t.replace(STRETCH_RE, "$1"); }
export function franco(t) {
  if (!LATIN_RE.test(t)) return null;
  let hit = false, out = "";
  for (const ch of t) { if (FRANCO[ch]) { out += FRANCO[ch]; hit = true; } else out += ch; }
  return hit ? out : null;
}
export function tokenize(text) {
  const t = clean(text);
  const raw = t.match(TOKEN_RE) || [];
  const match = [];
  for (const tok of raw) {
    const b = normToken(tok);
    match.push(b);
    const c = collapse(b);
    if (c !== b) match.push(c);
    const f = franco(b);
    if (f) { match.push(f); const fc = collapse(f); if (fc !== f) match.push(fc); }
  }
  return { raw, match, emoji: t.match(EMOJI_RE) || [] };
}
const SUB_MIN_N = 3, SUB_MAX_N = 6;
export function subwordNgrams(word) {
  const w = "<" + word + ">";
  const out = new Set();
  for (let n = SUB_MIN_N; n <= SUB_MAX_N; n++) {
    for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n));
  }
  return out;
}
export function subwordTokens(tokens) {
  const out = [];
  for (const t of tokens) out.push(...Array.from(subwordNgrams(t)).sort());
  return out;
}

function laughter(t) {
  const s = clean(t).toLowerCase();
  return s.includes("ههه") || s.includes("هاها") || ["lol", "lmao", "😂", "🤣", "hahaha", "hehe"].some((k) => s.includes(k));
}
const pad = (n) => String(n).padStart(2, "0");
const cpLen = (s) => [...s].length;
function fmt(ts) {
  const d = new Date(ts * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
export function isoWeekKey(ts) {
  const d = new Date(ts * 1000);
  const day = (d.getUTCDay() + 6) % 7;
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const year = thu.getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week = Math.floor((thu.getTime() - jan1) / (7 * 86400000)) + 1;
  return `${year}-W${pad(week)}`;
}
export function monthKey(ts) {
  const d = new Date(ts * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

// ------------------------------------------------------------------ parser
const RE_AR = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})،\s*(\d{1,2}):(\d{2})\s*([صم])\s*-\s?(.*)$/;
const RE_EN = /^\[(\d{1,2})\/(\d{1,2})\/(\d{2,4}),\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])\]\s?(.*)$/;
const SYSTEM = ["مشفرة تمامًا", "ضمن جهات الاتصال", "ذاتية الاختفاء", "المؤقِّت التلقائي", "المؤقت التلقائي",
  "رفعت الحظر", "قامت بإضافتك", "قام بإضافتك", "أضافك", "أنشأ هذا الكروب",
  "end-to-end encrypted", "messages and calls are end-to-end", "you blocked this person",
  "you unblocked this person", "created group", "added you", "changed the subject",
  "changed this group's icon", "joined using this group's invite link", "معرفة المزيد", "تعرّف على المزيد"];
const PLACEHOLDER = ["تم استبعاد الوسائط", "تم استبعاد الوساي", "sticker omitted", "image omitted", "video omitted",
  "gif omitted", "audio omitted", "document omitted", "contact card omitted", "media omitted",
  "تم حذف هذه الرسالة", "this message was deleted", "لقد حذفت أنت هذه الرسالة",
  "you deleted this message", "فيديو تم استبعاده", "صورة تم استبعادها"];
const EDIT_RE = /<?\s*(?:‎)?\s*(?:تم تعديل هذه الرسالة|This message was edited)\s*>?/gi;

function mkTs(y, mo, d, h, mi, se, ampm) {
  let year = parseInt(y, 10); if (year < 100) year += 2000;
  let hh = parseInt(h, 10) % 12;
  if (ampm && (ampm.toLowerCase() === "pm" || ampm === "م")) hh += 12;
  const ts = Date.UTC(year, parseInt(mo, 10) - 1, parseInt(d, 10), hh, parseInt(mi, 10), parseInt(se || 0, 10)) / 1000;
  if (Number.isNaN(ts)) throw new Error("bad date");
  return ts;
}

export function parseExport(text) {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  let order = "dmy";
  for (const ln of lines.slice(0, 4000)) {
    const c = clean(ln);
    const m = RE_AR.exec(c) || RE_EN.exec(c);
    if (m) {
      const a = parseInt(m[1], 10), b = parseInt(m[2], 10);
      if (a > 12) { order = "dmy"; break; }
      if (b > 12) { order = "mdy"; break; }
    }
  }
  const out = [];
  const stats = { system: 0, media: 0, messages: 0 };
  let cur = null;
  for (const rawLine of lines) {
    const line = rawLine.replace(MARKS_RE, "");
    if (!line.trim()) continue;
    const conv = lightClean(line);
    let m = RE_AR.exec(conv);
    let d, mo, y, h, mi, se, ampm, rest;
    if (m) { d = m[1]; mo = m[2]; y = m[3]; h = m[4]; mi = m[5]; se = null; ampm = m[6]; rest = m[7]; }
    else {
      m = RE_EN.exec(conv);
      if (m) { d = m[1]; mo = m[2]; y = m[3]; h = m[4]; mi = m[5]; se = m[6]; ampm = m[7]; rest = m[8]; }
      else { if (cur) cur.text += " " + line; continue; }
    }
    const a = parseInt(d, 10), b = parseInt(mo, 10);
    const dd = order === "dmy" ? a : b, mm = order === "dmy" ? b : a;
    let ts;
    try { ts = mkTs(y, mm, dd, h, mi, se, ampm); }
    catch { try { ts = mkTs(y, dd, mm, h, mi, se, ampm); } catch { stats.system++; cur = null; continue; } }
    cur = null;
    rest = rest.trim();
    const low = rest.toLowerCase();
    if (!rest.includes(":") || SYSTEM.some((p) => low.includes(p))) { stats.system++; continue; }
    const idx = rest.indexOf(":");
    const name = rest.slice(0, idx).trim();
    if (!name || name.length > 64) { stats.system++; continue; }
    const body = rest.slice(idx + 1).replace(EDIT_RE, "").trim();
    const lowb = body.toLowerCase().trim().replace(/^[<>= ]+|[<>= ]+$/g, "");
    if (!lowb || PLACEHOLDER.some((p) => lowb === p || (lowb.startsWith(p) && lowb.length <= p.length + 3))) { stats.media++; continue; }
    cur = { side: name, ts, dt: fmt(ts), text: body.replace(WS_RE, " ").trim() };
    out.push(cur);
    stats.messages++;
  }
  return { messages: out, stats };
}

// ------------------------------------------------------------------ engine
const MAX_GAP = 6 * 3600, EXCHANGE_GAP = 1800, WINDOW_SIZE = 10;
const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-60, Math.min(60, z))));

export class Engine {
  constructor(model) {
    this.m = model;
    this.actsLayer = null;
    this.lex = model.lexicons || {};
    this.pol = { pos: new Set((model.polarity || {}).pos || []), neg: new Set((model.polarity || {}).neg || []) };
    this.index = new Map();
    for (const [name, words] of Object.entries(this.lex)) for (const w of words) {
      if (!this.index.has(w)) this.index.set(w, []);
      this.index.get(w).push(name);
    }
    this.topicIndex = new Map();
    for (const [topic, words] of Object.entries(model.topics || {})) for (const w of words) {
      if (!this.topicIndex.has(w)) this.topicIndex.set(w, []);
      this.topicIndex.get(w).push(topic);
    }
    this.fast = new Map();
    const fold = (mod) => {
      const w = mod.weights.map((wi, i) => wi / (mod.std[i] || 1));
      let c = mod.bias;
      for (let i = 0; i < mod.weights.length; i++) c -= mod.weights[i] * mod.mean[i] / (mod.std[i] || 1);
      return { w, c };
    };
    for (const [task, spec] of Object.entries(model.tasks || {})) {
      for (const [mode, mod] of Object.entries(spec.modes)) this.fast.set(`${task}|${mode}`, fold(mod));
    }
    if (model.conversation_model) this.fast.set("conversation_model|chat", fold(model.conversation_model));
  }
  static fromModel(json) { return new Engine(json); }

  // The acts layer is its own file (data/acts-layer.json), never inside the model artifact: the
  // artifact carries the weights the benchmark measures, the composer reads this. Without it
  // classify() returns no acts and no trace, which is what the page was seeing.
  loadActs(layerJson) { this.actsLayer = loadLayer(layerJson); return this; }

  static async fromFiles(modelPath, actsPath) {
    const eng = await Engine.fromFile(modelPath);
    if (typeof process !== "undefined" && process.versions && process.versions.node) {
      const fs = await import("node:fs/promises");
      return eng.loadActs(JSON.parse(await fs.readFile(actsPath, "utf8")));
    }
    const res = await fetch(actsPath);
    return eng.loadActs(await res.json());
  }
  static async fromFile(path) {
    if (typeof process !== "undefined" && process.versions && process.versions.node) {
      const fs = await import("node:fs/promises");
      return new Engine(JSON.parse(await fs.readFile(path, "utf8")));
    }
    const res = await fetch(path);
    return new Engine(await res.json());
  }
  score(key, x) {
    const { w, c } = this.fast.get(key);
    let z = c;
    for (let i = 0; i < w.length; i++) z += w[i] * x[i];
    return sigmoid(z);
  }
  scan(tokens) {
    const lex = {}; for (const k of Object.keys(this.lex)) lex[k] = [];
    const topics = {};
    const n = tokens.length;
    const push = (g) => {
      const h = this.index.get(g);
      if (h) for (const name of h) lex[name].push(g);
      const th = this.topicIndex.get(g);
      if (th) for (const tp of th) (topics[tp] = topics[tp] || []).push(g);
    };
    for (let i = 0; i < n; i++) {
      push(tokens[i]);
      if (i + 1 < n) push(tokens[i] + " " + tokens[i + 1]);
      if (i + 2 < n) push(tokens[i] + " " + tokens[i + 1] + " " + tokens[i + 2]);
    }
    return { lex, topics };
  }
  polarity(tokens) {
    let score = 0; const hits = []; const n = tokens.length; let i = 0;
    while (i < n) {
      const two = i + 1 < n ? tokens[i] + " " + tokens[i + 1] : null;
      if (two && (this.pol.pos.has(two) || this.pol.neg.has(two))) {
        let w = this.pol.pos.has(two) ? 1 : -1;
        if (i > 0 && NEGATORS.has(tokens[i - 1])) w = -w;
        score += w; hits.push({ word: two, weight: w }); i += 2; continue;
      }
      const t = tokens[i];
      let w = this.pol.pos.has(t) ? 1 : (this.pol.neg.has(t) ? -1 : 0);
      if (w) {
        if (i > 0 && NEGATORS.has(tokens[i - 1])) w = -w;
        score += w; hits.push({ word: t, weight: w });
      }
      i += 1;
    }
    return { score, hits };
  }
  _base(m, gap, streak, repeatPrev, prevLen) {
    const t = m.text;
    const { raw, match, emoji } = tokenize(t);
    const { lex, topics } = this.scan(match);
    let arabic = 0, letters = 0;
    for (const ch of t) { const c = ch.codePointAt(0); if (c >= 0x0600 && c <= 0x06ff) arabic++; if (LETTER_TEST.test(ch)) letters++; }
    const nt = raw.length;
    const dtu = new Date(m.ts * 1000);
    const ang = 2 * Math.PI * dtu.getUTCHours() / 24;
    const stretched = raw.some((x) => x.length >= 3 && new Set(x).size === 1);
    const isQ = t.includes("؟") || t.includes("?");
    const vec = [
      Math.log1p(cpLen(t)), Math.log1p(nt),
      isQ ? 1 : 0,
      t.includes("!") ? 1 : 0,
      (t.includes("...") || t.includes("…")) ? 1 : 0,
      laughter(t) ? 1 : 0,
      Math.min(emoji.length, 5) / 5,
      match.some((x) => NEGATORS.has(x)) ? 1 : 0,
      raw.some((x) => franco(x)) ? 1 : 0,
      stretched ? 1 : 0,
      letters ? arabic / letters : 0,
      lex.greeting.length ? 1 : 0,
      lex.goodbye.length ? 1 : 0,
      lex.question_words.length ? 1 : 0,
      lex.affection.length ? 1 : 0,
      lex.repair.length ? 1 : 0,
      lex.gratitude.length ? 1 : 0,
      lex.refusal.length ? 1 : 0,
      lex.vocative.length ? 1 : 0,
      nt <= 3 ? 1 : 0,
      repeatPrev ? 1 : 0,
      Math.sin(ang), Math.cos(ang),
      (dtu.getUTCDay() + 6) % 7 >= 4 ? 1 : 0,
      Math.log1p(Math.min(gap, MAX_GAP)),
      Math.min(streak, 5) / 5,
      Math.log1p(prevLen),
    ];
    const meta = { tokens: match, raw, emoji, lex, topics, nt, conflict: lex.conflict.length > 0,
      affection: lex.affection.length > 0, question: isQ ? 1 : 0, gap, side: m.side, repeat: repeatPrev };
    return { vec, meta };
  }
  extract(messages) {
    const recs = [], hist = [];
    let n = 0, gapSum = 0, gapN = 0, confN = 0, affN = 0, qN = 0, firstTs = null, prev = null, streak = 0;
    const sideCounts = {}, initCounts = {};
    for (const m of messages) {
      const gap = prev === null ? MAX_GAP : Math.max(0, m.ts - prev.ts);
      if (gap >= EXCHANGE_GAP) initCounts[m.side] = (initCounts[m.side] || 0) + 1;
      streak = (prev !== null && prev.side === m.side) ? streak + 1 : 1;
      const rep = prev !== null && clean(m.text).trim() === clean(prev.text).trim();
      const { vec, meta } = this._base(m, gap, streak, rep, prev === null ? 0 : cpLen(prev.text));
      const wp = hist.slice(-WINDOW_SIZE).concat([meta]);
      const wn = wp.length;
      const sum = (f) => wp.reduce((a, x) => a + f(x), 0);
      const window = [
        Math.log1p(sum((x) => x.nt) / wn),
        sum((x) => x.question) / wn,
        wp.filter((x) => x.conflict).length / wn,
        wp.filter((x) => x.affection).length / wn,
        Math.log1p(sum((x) => x.gap) / wn),
        wp.filter((x) => x.side === m.side).length / wn,
        wp.filter((x) => x.repeat).length / wn,
        wp.filter((x) => x.nt <= 3).length / wn,
      ];
      n += 1;
      sideCounts[m.side] = (sideCounts[m.side] || 0) + 1;
      if (firstTs === null) firstTs = m.ts;
      if (prev !== null) { gapSum += Math.log1p(gap); gapN += 1; }
      if (meta.conflict) confN++;
      if (meta.affection) affN++;
      if (meta.question) qN++;
      const span = Math.max((m.ts - firstTs) / 86400, 1 / 24);
      const totInit = Math.max(Object.values(initCounts).reduce((a, b) => a + b, 0), 1);
      const convo = [
        Math.log1p(span), Math.log1p(n / span),
        gapN ? gapSum / gapN : Math.log1p(MAX_GAP),
        ((initCounts[m.side] || 0) + 0.5) / (totInit + 1),
        confN / n, affN / n, qN / n, sideCounts[m.side] / n,
      ];
      recs.push({ m, base: vec, window, convo, meta, gapBefore: gap, tokens: match2(meta), lex: meta.lex, topics: meta.topics });
      hist.push(meta);
      prev = m;
    }
    return recs;
  }
  vector(rec, mode) {
    const nw = this.m.feature_families.window.length, nc = this.m.feature_families.convo.length;
    let ctx;
    if (mode === "message") ctx = new Array(nw + nc).fill(0);
    else if (mode === "window") ctx = rec.window.concat(new Array(nc).fill(0));
    else ctx = rec.window.concat(rec.convo);
    return rec.base.concat(ctx);
  }
  nbMulti(model, toks, topK = 5) {
    const classes = model.classes;
    const scores = model.prior.slice();
    const table = model.tokens;
    const seen = new Set();
    for (const t of toks) {
      if (table[t] && !seen.has(t)) {
        seen.add(t);
        const row = table[t];
        for (let i = 0; i < classes.length; i++) scores[i] += row[i];
      }
    }
    const mx = Math.max(...scores);
    const exps = scores.map((s) => Math.exp(s - mx));
    const z = exps.reduce((a, b) => a + b, 0) || 1;
    const probs = exps.map((e) => e / z);
    let best = 0;
    for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
    const contrib = [...seen].map((t) => [t, table[t][best] - Math.max(...table[t])])
      .sort((a, b) => a[1] - b[1]).slice(0, topK)
      .map(([w, c]) => ({ word: w, contribution: Math.round(c * 1e3) / 1e3 }));
    const out = {}; classes.forEach((c, i) => { out[c] = Math.round(probs[i] * 1e4) / 1e4; });
    return [classes[best], probs[best], out, contrib];
  }
  calibrate(probs, temperature) {
    const T = Number(temperature || 1) || 1;
    if (T === 1) { const vals = Object.values(probs); return [probs, vals.length ? Math.max(...vals) : 0]; }
    const z = {}; let m = -Infinity;
    for (const k of Object.keys(probs)) { z[k] = Math.log(Math.max(probs[k], 1e-12)) / T; if (z[k] > m) m = z[k]; }
    let s = 0; const e = {};
    for (const k of Object.keys(z)) { e[k] = Math.exp(z[k] - m); s += e[k]; }
    const out = {}; let mx = 0;
    for (const k of Object.keys(e)) { out[k] = Math.round((e[k] / (s || 1)) * 1e4) / 1e4; if (out[k] > mx) mx = out[k]; }
    return [out, mx];
  }
  modelLabels(toks) {
    const sup = this.m.supervised || {};
    const models = sup.models || {};
    const out = {};
    if (models.tone) { const [l, p, probs, top] = this.nbMulti(models.tone, toks); const [tcal, tpcal] = this.calibrate(probs, models.tone.temperature); out.tone = { label: l, p: Math.round(p * 1e4) / 1e4, probs, top_words: top, p_calibrated: tpcal, calibrated_probs: tcal, temperature: models.tone.temperature, asserts: tpcal >= 0.5, note: "p_calibrated is fitted on labelled rows and does NOT fix unfamiliar phrasing: measured on a 150-sentence idiom probe, a correct greeting calibrates to 0.24 while a wrong breakup sentence stays at 0.94. Treat the label as a reading, not a calibrated claim" }; }
    if (models.tone_subword) { const [l, p, probs, top] = this.nbMulti(models.tone_subword, subwordTokens(toks)); const [scal, spcal] = this.calibrate(probs, models.tone_subword.temperature); out.tone_subword = { label: l, p: Math.round(p * 1e4) / 1e4, probs, top_words: top, p_calibrated: spcal, calibrated_probs: scal, temperature: models.tone_subword.temperature, asserts: spcal >= 0.5, confident: spcal >= 0.5, note: "same training rows read as character n-grams, so an unseen word form still contributes the parts it is built from" }; }
    if (models.topic) { const [l, p, probs, top] = this.nbMulti(models.topic, toks); out.topic = { label: l, p: Math.round(p * 1e4) / 1e4, probs, top_words: top }; }
    if (models.probe_tone) { const [l, p, probs, top] = this.nbMulti(models.probe_tone, toks); out.probe_tone = { label: l, p: Math.round(p * 1e4) / 1e4, probs, top_words: top, note: "learned from generated probe sentences, for words his chats never use" }; }
    if (models.tone_generated) { const [l, p, probs, top] = this.nbMulti(models.tone_generated, toks); out.generated_tone = { label: l, p: Math.round(p * 1e4) / 1e4, probs, top_words: top, note: "trained on generated sentences; use only for fine categories the corpus layers cannot score" }; }
    if (models.probe_tone_fine) { const [l, p, probs, top] = this.nbMulti(models.probe_tone_fine, toks); out.probe_tone_fine = { label: l, p: Math.round(p * 1e4) / 1e4, probs, top_words: top, note: "same layer, the labeller's eight fine tones" }; }
    if (models.question) { const [, , probs, top] = this.nbMulti(models.question, toks); const q = probs.y || 0; out.question = { p: Math.round(q * 1e4) / 1e4, is_question: q >= 0.35, threshold: 0.35, top_words: top, note: "learned question detector, not a word list: threshold 0.35 measured on the labelled rows at precision 0.91 and recall 0.70" }; }
    const flags = {};
    for (const f of ["complaint", "question", "purchase_signal", "problem"]) {
      if (models[f]) { const [, , probs] = this.nbMulti(models[f], toks); flags[f] = Math.round((probs.y || 0) * 1e4) / 1e4; }
    }
    if (Object.keys(flags).length) out.flags = flags;
    if (out.tone && out.tone_subword) out.layer_agreement = { word_vs_subword: out.tone.label === out.tone_subword.label, note: "when the two corpus layers disagree the reading is less reliable: on the idiom probe that happens for 39% of the confidently-wrong rows against 21% of correct benchmark rows, so use it to soften the wording, not to hide the answer" };
    return Object.keys(out).length ? out : null;
  }
  // `prev` is the message being answered. It is accepted and unused: nothing may change until a rule
  // earns it (the tone-copy rule measured 0.431 against a 0.646 constant). Absent or present, the
  // output is byte-identical to before.
  classify(text, prev) {
    const { raw, match, emoji } = tokenize(text);
    let acts = [], trace = [];
    if (this.actsLayer) {
      try {
        const c = composeTextFull(text, this.actsLayer, tokenize, normToken);
        acts = c.acts; trace = c.trace;
        if (/(من الضحك|هزار|بهزر|بهرز|بمزح|بمزاح|هضحك|😂|🤣|😹|😆)/.test(text || "")) {
          acts = acts.filter((a) => a !== "threat" && a !== "betrayal" && a !== "provocation");
        }
      } catch (exc) {
        trace = [{ word: null, function: null, is_act: false, gloss: "",
                   effect: "composer failed: " + String(exc) }];
      }
    }
    const { lex, topics } = this.scan(match);
    const { score, hits } = this.polarity(match);
    const tone = this.m.tone;
    let s = tone.prior_log_odds; const seen = new Set(); const thits = [];
    for (const t of match) {
      if (tone.tokens[t] !== undefined && !seen.has(t)) { seen.add(t); s += tone.tokens[t]; thits.push({ word: t, log_odds: tone.tokens[t] }); }
    }
    thits.sort((a, b) => Math.abs(b.log_odds) - Math.abs(a.log_odds));
    const pPos = sigmoid(s);
    // The label comes from the lexicon only; the learned tone model is reported beside it.
    const label = score > 0 ? "positive" : (score < 0 ? "negative" : "neutral");
    const flags = ["conflict", "repair", "affection", "greeting", "goodbye", "gratitude", "refusal", "question_words"].filter((k) => lex[k].length);
    const flagWords = {}; for (const k of flags) flagWords[k] = lex[k].slice(0, 6);
    // The reading the panel shows is the subword layer's, so the withholding test runs on that one.
    // The reading has two lines now, and the tone is never missing. He rejected «مش واضحة» as a
    // displayed outcome: a panel that says it does not know on a sentence whose meaning is obvious
    // reads as having given up. So: the move first (the act the composer actually knows), the tone
    // under it, always present, with its measured accuracy from the clarity map.
    let toneReported = null, toneRaw = null, toneProbs = null;
    let unresolvedReason = null, unresolved = null, move = null, moveAct = null, moveSyntactic = null, toneGuarded = false, humourRefused = false, boundaryGuarded = false, humourForced = false, phraseGuarded = false, pm = null;
    if (this.actsLayer && this.m.supervised && this.m.supervised.models
        && this.m.supervised.models.tone_subword) {
      try {
        const toks2 = tokenize(text).match;
        const [lab2, p2, probs2] = this.nbMulti(this.m.supervised.models.tone_subword, subwordTokens(toks2));
        toneProbs = probs2; toneRaw = Math.round(p2 * 1e4) / 1e4;
        const greeting = isGreeting(clean(text));
        const hostile = acts.some((a) => a === "threat" || a === "refusal" || a === "negation");
        // Specific beats generic. نفي is a property of the sentence; طمأنة is what it is doing, and the
        // headline must be the doing — otherwise the panel contradicts itself with two act names.
        moveAct = MOVE_ORDER.find((a) => MEANINGFUL_ACTS.has(a) && acts.includes(a)) || null;
        const synAct = MOVE_ORDER.find((a) => SYNTACTIC_ACTS.has(a) && acts.includes(a)) || null;
        moveSyntactic = synAct ? (ACT_AR[synAct] || synAct) : null;
        // The guard follows the headline, not the first act in the list: «ومش هسيبك» carries reason,
        // negation and reassurance, and the reading must be constrained by طمأنة, not by نفي.
        let decisive = (moveAct && DECISIVE_ACTS.has(moveAct)) ? moveAct : acts.find((a) => DECISIVE_ACTS.has(a));
        move = moveAct ? (ACT_AR[moveAct] || moveAct) : null;
        let choice = lab2;
        // A decisive act narrows the tones its own rows can support. This is the product owner's own
        // reading of his language, not a measured result: he has said three times that a threat is not
        // warm. For تهديد the warm tones are out, and the model chooses among the rest. The betrayal
        // batch re-fits the set when it lands.
        // The phrase layer. A phrase that names an act overrides the per-word act list, inside its own
        // clause, with its negation window checked: «ملكش دعوه بيا» was دافي 34% on per-word evidence and
        // is a boundary. A phrase that carries only a tone is evidence with a heavier weight, not a veto.
        pm = (typeof matchPhrase === "function") ? matchPhrase(text || "") : null;
        if (pm && pm.act && !pm.negated && DECISIVE_ACTS.has(pm.act)) {
          decisive = pm.act; moveAct = pm.act; move = ACT_AR[pm.act] || pm.act;
        }
        if (decisive && TONE_GUARD[decisive]) {
          const allowed = TONE_GUARD[decisive];
          choice = allowed.reduce((best, t) => ((probs2[t] || 0) > (probs2[best] || 0) ? t : best), allowed[0]);
          toneGuarded = choice !== lab2;
        }
        // مرح has to be evidenced. Measured on the short bench: 73 rows read مرح with no laughter marker
        // and 60 of those are wrong — 12% of the set told it was a joke when it was not. The guard fixes
        // 60 wrong rows and breaks 13 right ones; on the frozen 300, 23 for 12. The price is dry humour
        // («أبرزهم هكلم بنت غيرك»), recorded as a trade rather than a straight improvement.
        if (choice === "مرح" && !HUMOUR_MARK_RE.test(text || "")) {
          // The next non-warm candidate: a refused joke must not become warmth either.
          const ranked = Object.entries(probs2 || {}).filter(([k]) => k !== "مرح" && k !== "دافي")
            .sort((a, b) => b[1] - a[1]);
          choice = ranked.length ? ranked[0][0] : "محايد";
          toneGuarded = true; humourRefused = true;
        }
        // The withdrawal and boundary family cannot be warm. «اخرج من حياتي» read دافي 59% on the build
        // before this, which is a worse failure than a joke on an insult: warmth there is the reading
        // that makes him stop trusting the page. Narrow on purpose — دافي is the commonest positive
        // tone and a general warm guard would break more than it fixes.
        if (WITHDRAWAL_FAMILY_RE.test(text || "") && (choice === "دافي" || choice === "مرح")) {
          const cold = Object.entries(probs2 || {})
            .filter(([k]) => ["متضايق", "بارد", "حزين", "محايد"].includes(k))
            .sort((a, b) => b[1] - a[1]);
          choice = cold.length ? cold[0][0] : "متضايق";
          toneGuarded = true; boundaryGuarded = true;
        }
        if (greeting && !hostile) { choice = "دافي"; toneGuarded = true; }
        // Laughter forces the reading. Measured on the shipped build: the layer produced مرح on 2 of the
        // frozen 300 and 7 of the short bench, which is the guard doing its job on false jokes and then
        // leaving real ones flat. This half only fires on evidence the guard would already accept.
        {
          const marker = LAUGH_FORCE_RE.test(text || "") || (JOKE_WORD_RE.test(text || "") && !NEG_JOKE_RE.test(text || ""));
          const strong = /(مش\s*ممكن|مش\s*هقدر|مستحيل|مش\s*اقدر)\s+(اقول|أقول)/.test(text || "")
            && /(مش\s*بحبك)/.test(text || "");
          if (marker && !hostile && !strong && !WITHDRAWAL_FAMILY_RE.test(text || "") && choice !== "مرح") {
            choice = "مرح"; toneGuarded = true; humourForced = true;
          }
        }
        // A promise to reply later is not a feeling. «انا مشغول شويه هكلمك بالليل» came back حزين from the
        // tone layer with nothing in the acts to correct it; the deferral is the whole message.
        if (!moveAct && DEFER_RE.test(text || "")) { choice = "محايد"; toneGuarded = true; }
        // «مش ممكن اقول اني مش بحبك» is a declaration of love with two negations in front of it. The
        // refusal act read it as a refusal, which is the opposite of what it says.
        // Two negations in front of a declaration affirm it, so the refusal act has no clause to fire
        // on and stands down: the headline is the line he reads first, and «رفض» on «مش ممكن اقول اني مش
        // بحبك» agrees with the words and disagrees with the meaning.
        // A flat denial is not a refusal. Measured on the labelled pool: of 60 rows where a denial
        // headlines رفض, 47% are flat or warm and only 14 of 60 are hostile, and رفض claims a request
        // was turned down when there is no request in a denial. It stands down there.
        if (/(مش\s*ممكن|مش\s*هقدر|مستحيل|مش\s*اقدر)\s+(اقول|أقول)/.test(text || "")
            && /(مش\s*بحبك)/.test(text || "")) {
          acts = acts.filter((a) => a !== "refusal");
          moveAct = null; move = null;
        }
        if (/(مش\s*ممكن|مش\s*هقدر|مستحيل|مش\s*اقدر)\s+(اقول|أقول)/.test(text || "")
            && /(مش\s*بحبك|مش\s*بحبك)/.test(text || "")) { choice = "دافي"; toneGuarded = true; }
        // A reproach after the reassurance keeps the reproach: «انا معاك ومش هسيبك … بس لما بتحتاجك مش
        // بتلاقيني وده اللي مضايقني». The act wins and the turn must not disappear with it.
        if (decisive === "reassurance" && /(^|\s)بس(\s|$)/.test(text || "")
            && /(مضايقني|بتضايقني|زعلان|زعلانة|وجعني|مش بتلاقيني|مش بترد)/.test(text || "")) {
          choice = "متضايق"; toneGuarded = true;
        }
        // A greeting that opens a message and then draws a boundary is cool, not flat: «صباح الخير يا
        // حبيبي … انا مش عايز اتكلم في موضوع امبارح». The refusal guard flattened it to محايد.
        if (decisive === "refusal" && greeting) { choice = "بارد"; toneGuarded = true; }
        if (pm && pm.tone && !pm.act && !pm.negated) { choice = pm.tone; toneGuarded = true; phraseGuarded = true; }
        toneReported = choice;
        // The three support signals stay behind the scenes: they decide when the number should be low,
        // never whether to show a reading.
        const v = supports(lab2, acts, this.actsLayer.actTone, this.actsLayer.actToneBase);
        unresolved = v.supported ? null : v.evidence;
        unresolvedReason = null;
      } catch (exc) { if (process.env.WA_DEBUG) console.error("READER THROW:", exc && exc.message, exc && exc.stack && exc.stack.split("\n")[1]); }
    }
    if (!toneReported && this.m.supervised && this.m.supervised.models
        && this.m.supervised.models.tone) {
      try {
        const [lab3, p3, probs3] = this.nbMulti(this.m.supervised.models.tone, tokenize(text).match);
        toneReported = lab3; toneRaw = Math.round(p3 * 1e4) / 1e4; toneProbs = probs3;
      } catch (exc) { /* nothing to add */ }
    }
    return { label, acts, trace, move, move_act: moveAct, move_syntactic: moveSyntactic, tone_reported: toneReported,
      phrase: pm ? pm.phrase : null, phrase_guarded: phraseGuarded,
      humour_refused: humourRefused, humour_forced: humourForced, boundary_guarded: boundaryGuarded,
      humour_note: humourRefused ? "القراءة كانت هتكون هزار، بس مفيش في الكلام حاجة تقول هزار — فمفيش مرح" : null,
      tone_raw: toneRaw, tone_probs: toneProbs, tone_guarded: toneGuarded,
      unresolved_reason: unresolvedReason, unresolved, polarity_score: score, polarity_words: hits, lexicon_flags: flags, flag_words: flagWords,
      learned_tone: { p_positive: Math.round(pPos * 1e4) / 1e4, log_odds: Math.round(s * 1e3) / 1e3, top_words: thits.slice(0, 6), note: "trained on emoji distant labels; weak on its own" },
      topics, emoji, tokens: raw.length, model_labels: this.modelLabels(match) };
  }
  predict(recs, mode) {
    const out = { instant_reply: [], slow_reply: [] };
    for (const r of recs) {
      const x = this.vector(r, mode);
      for (const task of Object.keys(out)) out[task].push(this.score(`${task}|${mode}`, x));
    }
    return out;
  }
  conversationForecast(recs) {
    if (recs.length < 10) return null;
    const cut = recs[recs.length - 1].m.ts;
    let win = recs.filter((r) => r.m.ts >= cut - 30 * 86400);
    if (win.length < 10) win = recs.slice(-10);
    const span = Math.max((cut - win[0].m.ts) / 86400, 1);
    const sides = {}; let conflict = 0, aff = 0, quest = 0;
    for (const r of win) {
      sides[r.m.side] = (sides[r.m.side] || 0) + 1;
      if (r.lex.conflict.length) conflict++;
      if (r.lex.affection.length) aff++;
      if (r.m.text.includes("؟") || r.m.text.includes("?")) quest++;
    }
    const lags = [];
    for (let i = Math.max(0, recs.length - 200); i < recs.length - 1; i++) lags.push(recs[i + 1].m.ts - recs[i].m.ts);
    lags.sort((a, b) => a - b);
    const med = lags.length ? lags[Math.floor(lags.length / 2)] : 3600;
    const activeDays = new Set(win.map((r) => Math.floor(r.m.ts / 86400))).size;
    const last7 = win.filter((r) => r.m.ts >= cut - 7 * 86400).length;
    const prev7 = win.filter((r) => r.m.ts >= cut - 14 * 86400 && r.m.ts < cut - 7 * 86400).length;
    const x = [Math.log1p(win.length / span), Math.log1p(activeDays), Math.log1p(med),
      Math.max(...Object.values(sides)) / win.length, conflict / win.length, aff / win.length,
      quest / win.length, Math.log1p(win.length), (last7 + 1) / (prev7 + 1),
      Math.log1p((cut - win[win.length - 1].m.ts) / 3600), Math.log1p(span), Object.keys(sides).length / 2];
    return { p_active_next_7d: Math.round(this.score("conversation_model|chat", x) * 1e4) / 1e4,
      messages_last_30d: win.length, active_days_last_30d: activeDays };
  }
  analyze(messages, mode = "conversation") {
    const recs = this.extract(messages);
    if (!recs.length) return { error: "no messages" };
    const r4 = (v) => (v === null || v === undefined ? null : Math.round(v * 1e4) / 1e4);
    const r3 = (v) => (v === null || v === undefined ? null : Math.round(v * 1e3) / 1e3);
    const sides = {};
    for (const r of recs) sides[r.m.side] = (sides[r.m.side] || 0) + 1;
    const top = Object.keys(sides).sort((a, b) => sides[b] - sides[a]).slice(0, 2);
    const names = { [top[0]]: "طرف أ" };
    if (top.length > 1) names[top[1]] = "طرف ب";
    for (const s of Object.keys(sides)) if (!names[s]) names[s] = "طرف آخر";
    const perSide = {};
    for (const s of top) perSide[names[s]] = { messages: sides[s], share: r4(sides[s] / recs.length) };

    const opens = {}; for (const s of top) opens[s] = 0;
    for (const r of recs) if (r.gapBefore >= EXCHANGE_GAP && opens[r.m.side] !== undefined) opens[r.m.side]++;
    const totOpens = Object.values(opens).reduce((a, b) => a + b, 0) || 1;
    const initiation = { by_side: {}, exchanges: totOpens };
    for (const s of top) initiation.by_side[names[s]] = { opens: opens[s], share: r4(opens[s] / totOpens) };

    const lat = {}; for (const s of top) lat[s] = [];
    for (let i = 0; i < recs.length; i++) {
      for (let j = i + 1; j < recs.length; j++) {
        if (recs[j].m.side !== recs[i].m.side) { if (lat[recs[i].m.side]) lat[recs[i].m.side].push(recs[j].m.ts - recs[i].m.ts); break; }
      }
    }
    const pct = (v, p) => { if (!v.length) return null; const s = v.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
    const response = { by_side: {}, fast_seconds: 30, slow_seconds: 900 };
    for (const s of top) {
      const v = lat[s];
      response.by_side[names[s]] = { replies: v.length, median_s: v.length ? Math.trunc(pct(v, 0.5)) : null,
        p90_s: v.length ? Math.trunc(pct(v, 0.9)) : null,
        instant_share: v.length ? r4(v.filter((x) => x <= 30).length / v.length) : null,
        slow_share: v.length ? r4(v.filter((x) => x > 900).length / v.length) : null };
    }
    const msgRatio = top.length > 1 ? sides[top[0]] / sides[top[1]] : 1;
    const initRatio = (top.length > 1 && opens[top[1]]) ? opens[top[0]] / opens[top[1]] : 1;
    const m0 = response.by_side[names[top[0]]].median_s;
    const m1 = top.length > 1 ? response.by_side[names[top[1]]].median_s : null;
    const latRatio = (m0 && m1) ? m1 / m0 : 1;
    const balance = 1 / (1 + Math.abs(Math.log(Math.max(msgRatio, 1e-6))) + Math.abs(Math.log(Math.max(initRatio, 1e-6))) * 0.5 + Math.abs(Math.log(Math.max(latRatio, 1e-6))) * 0.5);
    const reciprocity = { message_ratio: r3(msgRatio), initiation_ratio: r3(initRatio), latency_ratio: r3(latRatio), balance: r3(balance) };

    const emotion = {};
    for (const s of top) {
      const mine = recs.filter((r) => r.m.side === s);
      let pos = 0, neg = 0, aff = 0, em = 0;
      for (const r of mine) {
        const sc = this.polarity(r.tokens).score;
        if (sc > 0) pos++; if (sc < 0) neg++;
        if (r.lex.affection.length) aff++;
        em += r.meta.emoji.length;
      }
      emotion[names[s]] = { positive_share: r3(pos / mine.length), negative_share: r3(neg / mine.length),
        affection_rate: r3(aff / mine.length), emoji_per_message: r3(em / mine.length) };
    }
    const conflictIdx = [];
    recs.forEach((r, i) => { if (r.lex.conflict.length) conflictIdx.push(i); });
    const episodes = []; let curE = [];
    for (const i of conflictIdx) {
      if (curE.length && recs[i].m.ts - recs[curE[curE.length - 1]].m.ts > 6 * 3600) { episodes.push(curE); curE = []; }
      curE.push(i);
    }
    if (curE.length) episodes.push(curE);
    const conflict = { marker_messages: conflictIdx.length, share: r4(conflictIdx.length / recs.length),
      episodes: episodes.length, longest_episode_messages: episodes.reduce((a, e) => Math.max(a, e.length), 0) };
    const repairIdx = [];
    recs.forEach((r, i) => { if (r.lex.repair.length) repairIdx.push(i); });
    let repaired = 0;
    for (const e of episodes) {
      const after = e[e.length - 1];
      if (repairIdx.some((i) => i > after && i <= after + 10)) repaired++;
    }
    const repair = { marker_messages: repairIdx.length, episodes: episodes.length, episodes_with_repair: repaired,
      repair_rate: episodes.length ? r3(repaired / episodes.length) : null };

    const weeks = {};
    for (const r of recs) { const k = isoWeekKey(r.m.ts); weeks[k] = (weeks[k] || 0) + 1; }
    const wk = Object.keys(weeks).sort().map((k) => [k, weeks[k]]);
    let slope = null;
    if (wk.length >= 4) {
      const ys = wk.map((x) => x[1]), xs = ys.map((_, i) => i);
      const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
      const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1;
      slope = r3(xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / den);
    }
    const engagement = { messages: recs.length, weeks: wk.length, per_week: Math.round(recs.length / Math.max(wk.length, 1) * 10) / 10,
      weekly_series: wk.slice(-12), trend_per_week: slope };

    const months = {};
    for (const r of recs) { const k = monthKey(r.m.ts); months[k] = (months[k] || 0) + 1; }
    const counts = Object.values(months);
    const meanC = counts.reduce((a, b) => a + b, 0) / counts.length;
    const sdC = Math.sqrt(counts.reduce((a, c) => a + (c - meanC) ** 2, 0) / counts.length);
    const consistency = { months: counts.length, monthly_messages_mean: Math.round(meanC * 10) / 10,
      monthly_messages_cv: meanC ? r3(sdC / meanC) : null, stability: r3(1 / (1 + (meanC ? sdC / meanC : 0))) };
    const changes = [];
    if (counts.length >= 4) {
      for (const [k, c] of Object.entries(months)) {
        const z = (c - meanC) / (sdC || 1);
        if (Math.abs(z) >= 1.5) changes.push({ month: k, z: Math.round(z * 100) / 100, messages: c });
      }
      changes.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    }
    const topicCounts = {};
    for (const r of recs) for (const t of Object.keys(r.topics)) topicCounts[t] = (topicCounts[t] || 0) + 1;
    const topicsSorted = Object.entries(topicCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const context = { topics: topicsSorted.map(([t, n]) => ({ topic: t, messages: n, share: r3(n / recs.length) })) };

    const personality = {};
    for (const s of top) {
      const mine = recs.filter((r) => r.m.side === s);
      const n = mine.length || 1;
      personality[names[s]] = {
        avg_words: Math.round(mine.reduce((a, r) => a + r.meta.raw.length, 0) / n * 100) / 100,
        question_rate: r3(mine.filter((r) => r.m.text.includes("؟") || r.m.text.includes("?")).length / n),
        emoji_rate: r3(mine.reduce((a, r) => a + r.meta.emoji.length, 0) / n),
        affection_rate: r3(mine.filter((r) => r.lex.affection.length).length / n),
        conflict_rate: r3(mine.filter((r) => r.lex.conflict.length).length / n),
        opens_share: r3((opens[s] || 0) / (totOpens || 1)),
      };
    }
    const affRate = Object.values(emotion).reduce((a, v) => a + v.affection_rate, 0) / Math.max(Object.keys(emotion).length, 1);
    const drivers = { message_balance: r3(msgRatio), initiation_balance: r3(initRatio), latency_balance: r3(latRatio),
      conflict_share: conflict.share, affection_rate: r3(affRate), trend_per_week: slope };
    let state = "متوازنة";
    if (balance < 0.55) state = "غير متوازنة";
    if (conflict.share > 0.05 && (repair.repair_rate || 0) < 0.5) state = "متوترة";
    else if (conflict.share > 0.05) state = "فيها خلافات بتتصالح";
    if ((slope || 0) < -1 && wk.length >= 6) state = "بتبعد";
    else if ((slope || 0) > 1 && wk.length >= 6) state = "بتزيد";
    const dynamics = { state, balance: r3(balance), drivers };

    const preds = this.predict(recs, mode);
    const mean = (a) => r3(a.reduce((x, y) => x + y, 0) / a.length);
    const predictions = { mode, instant_reply_mean: mean(preds.instant_reply), slow_reply_mean: mean(preds.slow_reply),
      forecast: this.conversationForecast(recs) };

    return {
      engine_version: this.m.engine_version, model_format: this.m.format, mode,
      chat: { messages: recs.length, sides: perSide, first: recs[0].m.dt, last: recs[recs.length - 1].m.dt,
        span_days: Math.round((recs[recs.length - 1].m.ts - recs[0].m.ts) / 86400 * 10) / 10 },
      initiation, response, reciprocity, emotion, conflict, repair, engagement, consistency,
      behavioral_changes: { change_points: changes.slice(0, 5) }, context, personality, dynamics, predictions,
    };
  }
  analyzeText(text, opts = {}) {
    const { messages, stats } = parseExport(text);
    const rep = this.analyze(messages, opts.mode || "conversation");
    rep.parse = stats;
    return rep;
  }
}
function match2(meta) { return meta.tokens; }

// ------------------------------------------------------------------ CLI
if (typeof process !== "undefined" && process.argv && process.argv[1] && process.argv[1].endsWith("wa-engine-runtime.mjs")) {
  const [, , modelPath, chatPath, ...rest] = process.argv;
  const mode = rest.includes("--mode") ? rest[rest.indexOf("--mode") + 1] : "conversation";
  const fs = await import("node:fs/promises");
  const eng = await Engine.fromFile(modelPath);
  const text = await fs.readFile(chatPath, "utf8");
  console.log(JSON.stringify(eng.analyzeText(text, { mode }), null, 1));
}
