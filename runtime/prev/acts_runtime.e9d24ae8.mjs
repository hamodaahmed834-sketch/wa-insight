const ARGV = (typeof process !== "undefined" && process.argv) || [];
const OUT = (s) => { if (typeof process !== "undefined" && process.stdout) process.stdout.write(s); };
// The act composer, in the phone runtime.
//
// A line-for-line port of wa_engine/lexicon_meanings.compose with the phrase layer and the clitic
// splitter it reads: same branches, same order, same acts out. Parity with the trainer is tested on
// a fixed sentence set (acts_parity.py), because a composer that drifts by one act is worse than no
// composer: the trace would explain a reading the engine never made.
//
// Data comes from data/acts-layer.json, which is exported from the same lexicon the trainer reads.
// No import from the runtime here, on purpose: the runtime imports this module to put acts into
// classify(), and a two-way import would be a cycle. The tokeniser is passed in instead.

const NEG = "نفي", CONT = "استمرار", REQ = "طلب", CLOSE = "إقفال", SURR = "استسلام", EXPULSE = "طرد", RULE = "قاعده", REMIND = "تذكير", MEDIATE = "تهدئه", REPROACH = "عتاب", COMPLAIN = "شكوى", WARN = "تحذير", WAIT = "انتظار",
  QUEST = "استفهام", THREAT = "تهديد", REFUSE = "رفض", BYE = "وداع", RECIP = "متقابل";
const VERB_FUNCTIONS = new Set(["طلب", "استمرار", "إقفال", "استسلام", "تهديد", "تحذير"]);
const NOTHING = new Set(["مش وظيفي", "غير معروف", null, undefined, ""]);

export function loadLayer(layer) {
  const stems = layer.stems || {};
  return {
    lex: layer.lex || {},
    phrases: layer.phrases || {},
    maxPhraseTokens: layer.max_phrase_tokens || 3,
    actOfFunction: layer.act_of_function || {},
    handled: new Set(layer.handled || []),
    condKeywords: layer.cond_keywords || {},
    functionWords: new Set(layer.function_words || []),
    suffixes: layer.suffixes || {},
    suffixOrder: layer.suffix_order || Object.keys(layer.suffixes || {}),
    stems,
    exclusions: layer.exclusions || {},
    actTone: layer.act_tone || {},
    actToneBase: layer.act_tone_base || {},
  };
}

export function mergePhrases(tokens, L, norm = (x) => x) {
  const out = [], spans = [];
  let i = 0;
  while (i < tokens.length) {
    let hit = null;
    for (let n = L.maxPhraseTokens; n > 1; n--) {
      if (i + n <= tokens.length) {
        const cand = tokens.slice(i, i + n).map(norm).join(" ");
        if (L.phrases[cand]) { hit = [cand, n]; break; }
      }
    }
    if (hit) {
      const [cand, n] = hit;
      out.push(cand);
      spans.push({ phrase: cand, tokens: tokens.slice(i, i + n), at: out.length - 1,
                   function: L.phrases[cand].f, gloss_ar: L.phrases[cand].g });
      i += n;
    } else {
      out.push(tokens[i]);
      i += 1;
    }
  }
  return [out, spans];
}

export function candidates(token, raw, L, tokenCount = 0, minSurfaces = 4) {
  if (L.exclusions && Object.prototype.hasOwnProperty.call(L.exclusions, token)) return [];
  if (raw && raw.endsWith("ة")) return [];
  const out = [];
  for (const affix of L.suffixOrder) {
    if (!token.endsWith(affix)) continue;
    let stem = token.slice(0, token.length - affix.length);
    if (stem.length < 2) continue;
    let info = L.stems[stem];
    if (stem.endsWith("ت") && (!info || (!info.a && !info.f))) {
      const alt = stem.slice(0, -1) + "ه";
      if (L.stems[alt] && (L.stems[alt].a || L.stems[alt].f)) { stem = alt; info = L.stems[alt]; }
    }
    if (!info) continue;
    if (affix === "لك" && !(stem.endsWith("ت") || VERB_FUNCTIONS.has(info.f))) continue;
    if (!info.a) {
      if (!info.f) continue;
      if ((info.s || 0) < minSurfaces) continue;
    }
    out.push([info.s || 0, info.c || 0, stem, affix]);
  }
  // Python sorts tuples descending: surfaces, then count, then stem, then affix.
  out.sort((x, y) => (y[0] - x[0]) || (y[1] - x[1]) ||
    (x[2] < y[2] ? 1 : x[2] > y[2] ? -1 : 0) || (x[3] < y[3] ? 1 : x[3] > y[3] ? -1 : 0));
  return out;
}

function functionOf(word, L) {
  const r = L.lex[word];
  return r ? (r.f || null) : null;
}

export function conditionMatches(cond, tokens, i, L) {
  if (!cond) return false;
  const c = String(cond).trim();
  const low = c.toLowerCase();
  let j, direction;
  if (c.includes("قبلها") || c.includes("قبله") || low.includes("before")) { j = i - 1; direction = "before"; }
  else if (c.includes("بعدها") || c.includes("بعده") || low.includes("after")) { j = i + 1; direction = "after"; }
  else if (c.includes("أول") || c.includes("اول") || low.includes("first")) { j = 0; direction = "first"; }
  else if (c.includes("آخر") || c.includes("اخر") || low.includes("last")) { j = tokens.length - 1; direction = "last"; }
  else if (c.includes("في الجملة") || c.includes("سابق") || low.includes("anywhere")) { j = null; direction = "anywhere"; }
  else { j = i + 1; direction = "after"; }

  let named = null;
  const m = c.match(/«([^»]+)»/);
  if (m) named = m[1].trim();
  else if (c.includes("كلمة")) named = c.split("كلمة").slice(1).join("كلمة").trim().replace(/^[«»"'. ]+|[«»"'. ]+$/g, "");
  else {
    let rest = c;
    for (const w of ["قبلها", "قبله", "بعدها", "بعده", "أول", "اول", "آخر", "اخر", "في الجملة", "سابق"]) rest = rest.split(w).join(" ");
    rest = rest.trim().replace(/^[«»"'. ]+|[«»"'. ]+$/g, "");
    if (rest && !(rest in L.condKeywords) && !L.functionWords.has(rest)) named = rest;
  }

  if (named) {
    if (direction === "anywhere") return tokens.some((t) => t === named);
    if (direction === "first") return tokens.length > 0 && tokens[0] === named;
    if (direction === "last") return tokens.length > 0 && tokens[tokens.length - 1] === named;
    return j >= 0 && j < tokens.length && tokens[j] === named;
  }

  let want = null;
  for (const k of Object.keys(L.condKeywords)) {
    if (c.includes(k)) { want = L.condKeywords[k]; break; }
  }
  if (want === null) return false;
  if (direction === "anywhere") { for (let k = 0; k < i; k++) if (functionOf(tokens[k], L) === want) return true; return false; }
  if (direction === "first") return tokens.length > 0 && functionOf(tokens[0], L) === want;
  if (direction === "last") return tokens.length > 0 && functionOf(tokens[tokens.length - 1], L) === want;
  return j >= 0 && j < tokens.length && functionOf(tokens[j], L) === want;
}

function splitterFor(L) {
  return (token) => {
    const cands = candidates(token, null, L, 0);
    if (!cands.length) return null;
    const [, , stem, affix] = cands[0];
    return [stem, affix, L.suffixes[affix]];
  };
}

export function composeActs(tokens, L, splitter = null) {
  const split = splitter || splitterFor(L);
  const acts = [], trace = [];
  let pendingNegation = false;

  const addAct = (a) => { if (!acts.includes(a)) acts.push(a); };

  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    let r = L.phrases[w] ? { f: L.phrases[w].f, g: L.phrases[w].g } : L.lex[w];
    if (r && L.phrases[w]) r = { function: L.phrases[w].f, gloss_ar: L.phrases[w].g };
    else if (r) r = { function: r.f, polarity: r.p, flips_next: r.n, contexts: r.c, gloss_ar: r.g };
    let splitNote = null;
    const saysNothing = r && !r.function && !r.gloss_ar;
    if ((!r || saysNothing) && split) {
      const hit = split(w);
      if (hit) {
        const [stem, affix, affixMeaning] = hit;
        const pr = L.phrases[stem] ? { function: L.phrases[stem].f, gloss_ar: L.phrases[stem].g } : null;
        const lx = L.lex[stem];
        r = pr || (lx ? { function: lx.f, polarity: lx.p, flips_next: lx.n, contexts: lx.c, gloss_ar: lx.g } : null);
        splitNote = `«${w}» = «${stem}» + «${affix}» (${affixMeaning})`;
      }
    }
    let chosen = null;
    if (r) {
      for (const ctx of r.contexts || []) {
        if (conditionMatches(ctx.w, tokens, i, L)) { chosen = ctx; break; }
      }
    }
    const known = !!r && (!NOTHING.has(r.function) || !!r.gloss_ar);
    const fn = chosen ? chosen.f : (r ? r.function : null);
    const effect = [];
    if (fn === NEG) {
      pendingNegation = true;
      effect.push("negation");
      addAct("negation");
      if (r && r.flips_next) effect.push("flips the next word");
    } else if (fn === CONT) {
      addAct("continuation");
      effect.push("continuation");
      if (pendingNegation) { addAct("refusal"); effect.push("with the negation before it -> refusal"); pendingNegation = false; }
    } else if (fn === REQ) {
      addAct("request");
      effect.push("request");
      if (pendingNegation) { addAct("refusal"); effect.push("negated request -> refusal"); pendingNegation = false; }
    } else if (fn === CLOSE) { addAct("closing"); effect.push("closing"); }
    else if (fn === SURR) { addAct("surrender"); effect.push("surrender"); }
    else if (fn === QUEST) { addAct("question"); effect.push("question"); }
    else if (fn === THREAT) { addAct("threat"); effect.push("threat"); }
    else if (fn === EXPULSE) { addAct("expulsion"); effect.push("طرد من الجروب"); }
    else if (fn === WARN) { addAct("warning"); effect.push("تحذير"); }
    else if (fn === WAIT) { addAct("waiting"); effect.push("انتظار"); }
    else if (fn === RULE) { addAct("rule"); effect.push("قاعدة"); }
    else if (fn === REMIND) { addAct("reminder"); effect.push("تذكير"); }
    else if (fn === MEDIATE) { addAct("mediation"); effect.push("تهدئة"); }
    else if (fn === REPROACH) { addAct("reproach"); effect.push("عتاب"); }
    else if (fn === COMPLAIN) { addAct("complaint"); effect.push("شكوى"); }
    else if (fn === REFUSE) { addAct("refusal"); effect.push("رفض"); }
    else if (fn === BYE) { addAct("departure"); effect.push("وداع: انتهاء أو مغادرة"); }
    else if (fn === RECIP) {
      if (trace.length) {
        trace[trace.length - 1].effect = (trace[trace.length - 1].effect ? trace[trace.length - 1].effect + "; " : "") +
          "متقابل: الفعل واقع من كل واحد على التاني";
        trace[trace.length - 1].reciprocal = true;
      } else effect.push("متقابل بلا فعل قبله");
    } else if (L.actOfFunction[fn]) {
      // «نداء» needs an actual address. The lexicon tags «صاحبي» as نداء because it is a word for a
      // person, which put a vocative act on plain storytelling — «صاحبي قالي…»، «اخت صاحبي اتجوزت…».
      // A vocative is real when it opens the message, follows «يا», or is the only thing said.
      const mapped = L.actOfFunction[fn];
      const prev = i > 0 ? (tokens[i - 1] || "") : "";
      const addressed = mapped !== "vocative" || ["يا", "ي"].includes(prev)
        || tokens.length === 1 || isGreeting(tokens.join(" "));
      if (addressed) { addAct(mapped); effect.push(`${fn}`); }
      else effect.push(`${fn} (مش نداء: مش في أول الكلام ولا بعد «يا»)`);
    }
    if (fn && !L.handled.has(fn) && !NOTHING.has(fn) && !chosen) effect.push(`${fn}: وظيفة مسجّلة ولسه مفيش فرع ليها`);
    if (splitNote) effect.push(splitNote);
    if (chosen) effect.push(`sense from condition «${chosen.w}»`);
    if (!known) {
      if (pendingNegation) effect.push("unknown word, inferred inside the negation");
      else if (i + 1 < tokens.length && functionOf(tokens[i + 1], L) === CONT) effect.push("unknown word, inferred as part of what follows");
      else if (i > 0 && functionOf(tokens[i - 1], L) === REQ) effect.push("unknown word, inferred inside a request");
      else effect.push("unknown word, no role inferred");
    }
    // A polarity word consumes the pending negation: «مش عارف» is not a refusal, the negation
    // already landed on the word it flips. Without this the composer kept the negation pending and
    // turned the next continuation into a refusal the trainer never produced.
    const pol = (r && r.polarity) || 0;
    if (pol) {
      if (pendingNegation) { effect.push(`polarity ${pol > 0 ? "+" + pol : pol} flipped by the negation`); pendingNegation = false; }
      else effect.push(`polarity ${pol > 0 ? "+" + pol : pol}`);
    }
    if (effect.length) {
      trace.push({ word: w, function: fn || "—", polarity: pol,
                   effect: effect.join("; "), known, ...(chosen ? { sense: chosen.w } : {}) });
    }
  }
  return { acts, trace };
}

// A flat denial is not a refusal: measured on the labelled pool, of 60 rows where a denial headlines
// رفض, 47% are flat or warm and only 14 of 60 are hostile, and رفض claims a request was turned down
// when there is no request in a denial. Applied in the composer so the trainer and the package agree.
const DENIAL_ONLY_RE = /(^|\s)(مش|ما|مب)\s+\S+/;
const REQUEST_CONTEXT_RE = /(عايز|عاوز|هقدر|هينفع|ممكن|هسمح|مش عارف|مش فاضي)/;
// A withdrawal is not a flat denial: a corpus sentence is a threat of silence and must keep its headline.
const WITHDRAWAL_RE = /(هكلمك|هتكلم|هرد\s*عليك|هرجع|هسيب|هبعتلك|همشي|هختفي|هغيب)/;
// A hedged need inside a request is not a refusal: «مش محتاج» in a polite loan request is the request
// being softened, and «محتاج» alone marks the sentence as a request.
const NEED_CONTEXT_RE = /(محتاج|محتاجه|محتاجة|ممكن|لو\s*سمحت|ياريت)/;
function dropRefusalOnDenial(acts, text) {
  const t = text || "";
  if (WITHDRAWAL_RE.test(t)) {
    // A negated withdrawal is a threat of silence and keeps (or gains) the refusal headline.
    if (/(^|\s)(مش|ما|مب)\s/.test(t) && !acts.includes("refusal")) acts = acts.concat(["refusal"]);
    return acts;
  }
  if (NEED_CONTEXT_RE.test(t)) return acts.filter((a) => a !== "refusal");
  if (DENIAL_ONLY_RE.test(t) && !REQUEST_CONTEXT_RE.test(t)) {
    return acts.filter((a) => a !== "refusal");
  }
  return acts;
}

export function composeText(text, L, tok, norm) {
  const toks = tok(text);
  const [merged, spans] = mergePhrases(toks.match, L, norm || ((x) => x));
  const { acts, trace } = composeActs(merged, L);
  return { acts: dropRefusalOnDenial(acts, text), trace, spans, merged };
}

// ---- the provocation family, mirrored from wa_engine/acts_future.py -------------------------
// First-person future aimed at the second person, with a replacement, a comparison or a leaving
// verb. No mood is named here: the tone comes from the learned act table.
const FUTURE_RE = /^ه[\u0621-\u064a]{2,}$/;
const NOT_FUTURE = new Set(["هو", "هي", "هما", "هنا", "هناك", "هكذا", "هل", "هيه", "هوة", "هيا",
  "هذا", "هذه", "هز", "هيبة", "هزار", "هزارك", "هبل", "هبلة", "هروب", "هجوم", "هدوء"]);
const SECOND_PERSON = new Set(["منك", "عليك", "عليكي", "ليك", "ليكي", "بيك", "بيكي", "معاك",
  "معاكي", "عنك", "فيك", "انك", "انتي", "انت", "لك", "لكي", "عندك", "عندكي", "بعدك", "قبلك",
  "وراك", "غيرك", "بدالك", "لوحدك", "جنبك", "حدك"]);
const COMPARATIVE = new Set(["احسن", "أحسن", "افضل", "أفضل", "اجمل", "أجمل", "ارخص", "اكتر", "أكتر"]);
const REPLACE_NOUN = new Set(["واحده", "واحدة", "واحد", "حد", "بنت", "ست", "جوز", "عريس", "شخص", "ناس", "غير"]);
const ALTERNATIVE = new Set(["غير", "غيرك", "بدالك", "بدال", "جديد", "جديدة"]);
// «تاني» on its own means "again" («لو كلمتيه تاني هسيبك» is a threat, not a betrayal); it is an
// alternative only when it qualifies a person noun: «واحدة تانية»، «حد تاني».
const PERSON_NOUNS = new Set(["واحده", "واحدة", "واحد", "حد", "بنت", "ست", "جوز", "عريس", "شخص"]);
const RIVAL_WORDS = new Set(["غيرك", "بدالك", "بدال"]);
const KNOWN_NOUNS = new Set([...PERSON_NOUNS, ...RIVAL_WORDS, ...COMPARATIVE, ...REPLACE_NOUN, ...ALTERNATIVE]);
// A blind prefix strip eats the word itself («واحدة» starts with و), so a prefix comes off only when
// what is left is a word the tests know. This is the bug that broke the first attempt at this fix.
function nounBare(tok) {
  if (KNOWN_NOUNS.has(tok)) return tok;
  if (tok.length > 3 && "وفبل".includes(tok[0]) && KNOWN_NOUNS.has(tok.slice(1))) return tok.slice(1);
  return tok;
}
const AGAIN = new Set(["تاني", "تانيه", "تانية", "تانيين"]);
const LEAVING = ["سيب", "مشي", "رجع", "بعد", "طلق", "انهي", "خلص", "سافر", "اتجوز"];
const OBJECT_SUFFIX = ["ك", "لك", "كي", "لكي"];
const NEGATORS = new Set(["مش", "ما", "لا", "مب", "بلاش", "مفيش"]);
const LEAD = new Set(["و", "ف"]);
const stripEdge = (t) => t.replace(/^[؟!?.,،؛:…\u200f\u200e]+|[؟!?.,،؛:…\u200f\u200e]+$/g, "");

function futureForm(tok) {
  let probe = tok;
  while (probe.length > 3 && LEAD.has(probe[0]) && probe[1] === "ه") probe = probe.slice(1);
  if (NOT_FUTURE.has(probe) || !FUTURE_RE.test(probe)) return null;
  return probe;
}

// «انا هقتلك من الضحك يا وله 😂» is not a threat. A laughing marker in the words or an emoji in the
// message suppresses the threat and betrayal acts outright — the cheapest correct rule in the system.
// Present-tense accusation: a betrayal said to someone's face has no future verb and no rival noun.
// «بتخوني»، «بتكلمي حد تاني»، «بتكدبي في الكلام»، «انت مع مين»، «شفتك مع حد». The labeller's 120 rows are
// full of these and most are present tense, so the future-only detector missed the commonest form.
const ACCUSE_RE = /(بتخون|بتكذب|بتكدب|بتكلمي?\s+(?:حد|واحد|بنت)|بتكلم\s+حد|مع\s+مين|شفتك\s+مع|بتضحكي?\s+عليا|خنتيني)/;
// إهمال: neglect, the quiet grievance. Measured on the labeller's 120 accusation rows — 23 of 28 caught
// with zero false positives across the other 92 — and the two rows it deliberately skips are a corpus sentence,
// where the speaker is describing their own flatness rather than the other person's neglect.
const NEGLECT_RE = /(مش\s*مهتم|مو\s*مهتم|مبتهتم|بتطنش|سايبني|سيباني|مش\s*بترد|مش\s*بتسال|مش\s*بتسأل|مش\s*فاضي\s*ليا|مش\s*حاسس\s*بيا|مش\s*حاسه\s*بيا|مكبره\s*دماغك|مش\s*بتسأل\s*عني|نسيتني|نسيتيني)/;
const SELF_FLAT_RE = /(^|\s)انا\s*(مش|مو|مب)\s*مهتم/;

// Betrayal in the past or present, which the future-only detector missed and which is the sentence class
// he cares most about: «انا عجبتني وحده تاني غيرك» is attraction with a rival named, and it needs no
// future verb. Same structural test as the future path, tense changed.
const ATTRACT_VERB_RE = /(عجبتني|عجبنى|عجبنى|عاجبني|عاجبنى|عاجباني|حبيت|كلمت|كلمتها|شوفت|شفت|قابلت|اتكلمت|بتكلم|بشوف|بكلم)/;
const RIVAL_RE = /(غيرك|غيرى|غيري|حد\s*تاني|حد\s*تانى|واحده\s*تاني|واحدة\s*تانية|واحد\s*تاني|وحده\s*تاني|بنت\s*تانية|شخص\s*تاني)/;
// A question is not an accusation: «كلمت حد غيرك؟»، «بتكلم حد تاني؟». A wrong خيانة on a plain question
// is worse for him than a missed one, so the past/present path stands down on interrogatives.
const INTERROGATIVE_RE = /[؟?]|(^|\s)(هل|مين|فين|امتى|إمتى|ليه|كام|ايه|إيه|ازاي|إزاي|مش\s*سامع)(\s|$)/;
const NEG_BEFORE_RE = /(مش|ما|مب|عمري|عمرى)\s*(عجبتني|عاجبني|حبيت|كلمت|شوفت|شفت|قابلت|بتكلم|بكلم|بتشوف|بشوف|بتقابل|بكلم)/;

// «عدم احترام» — he named it separately from betrayal: «خيانة وعدم احترام». A draft to be corrected by
// labels; it should fire a little wide on the obvious cases rather than miss «بتتكلم معايا كده».
const DISRESPECT_RE = /(قلة\s*أدب|قلة\s*ادب|قليل\s*الأدب|قليل\s*الادب|مش\s*محترم|مش\s*محترمة|بتتكلم\s*معايا\s*كده|بتتكلمي\s*معايا\s*كده|قدام\s*الناس|مش\s*هسمحلك|تتهزق|اتكلم\s*عدل|اتكلمي\s*عدل|مش\s*متربي|مش\s*متربى|قليل\s*التربية|مش\s*متعلم\s*أصول|مش\s*متعلم\s*اصول|مش\s*اسلوب|مش\s*أسلوب|بالطريقة\s*دي|بالطريقة\s*دى|متتكلمش\s*معايا|متتكلميش\s*معايا)/;
const JOKE_RE = /(من الضحك|هزار|بهزر|بهرز|بمزح|بمزاح|هضحك|😂|🤣|😹|😆)/;

export function detectProvocation(text) {
  const toks = (text || "").trim().split(/\s+/).filter(Boolean).map(stripEdge);
  if (JOKE_RE.test(text || "")) return [null, null];
  if (NEGLECT_RE.test(text || "") && !SELF_FLAT_RE.test(text || "")) {
    return ["neglect", { word: "إهمال", function: "إهمال", is_act: true,
      effect: "إهمال: شكوى من عدم الاهتمام — مش غضب، زعل هادي",
      gloss: "شكوى إن الطرف التاني مش مهتم أو سايبه أو ناسيه" }];
  }
  if (DISRESPECT_RE.test(text || "")) {
    const m = (text || "").match(DISRESPECT_RE);
    return ["disrespect", { word: m[0], function: "عدم احترام", is_act: true,
      effect: `عدم احترام: «${m[0]}»`,
      gloss: "كلام فيه قلة احترام أو تهديد بالحدود، مش خيانة" }];
  }
  if (ATTRACT_VERB_RE.test(text || "") && RIVAL_RE.test(text || "") && !NEG_BEFORE_RE.test(text || "")
      && !INTERROGATIVE_RE.test(text || "")) {
    const v = (text || "").match(ATTRACT_VERB_RE), r = (text || "").match(RIVAL_RE);
    return ["betrayal", { word: v[0], function: "خيانة", is_act: true,
      effect: `خيانة: إعجاب أو تواصل مع حد تاني — «${v[0]}» + «${r[0]}»`,
      gloss: "فعل إعجاب أو تواصل في الماضي أو الحاضر ومعاه بديل صريح" }];
  }
  // The same guard on the present-tense accusation path: «بتكلم حد تاني؟» is a question, and
  // «مش بتكلم حد تاني» is a denial — neither is a betrayal.
  const DENIED_RE = /(مش|ما|مب|عمري|عمرى)\s*(بتكلم|بكلم|بتخون|بخون|كلمت|بتشوف|بشوف|شوفت|شفت)/;
  const acc = (INTERROGATIVE_RE.test(text || "") || DENIED_RE.test(text || ""))
    ? null : (text || "").match(ACCUSE_RE);
  if (acc) {
    return ["betrayal", { word: acc[0], function: "خيانة", is_act: true,
      effect: `خيانة: اتهام في الحاضر — «${acc[0]}»`,
      gloss: "اتهام مباشر بالخيانة أو بحد تاني، من غير فعل مستقبل" }];
  }
  if (!toks.length) return [null, null];
  const futures = [];
  toks.forEach((t, i) => { const f = futureForm(t); if (f) futures.push([i, f]); });

  const second = toks.filter((t) => SECOND_PERSON.has(t));
  const comparison = toks.filter((t) => COMPARATIVE.has(t));
  const altPerson = toks.some((t, i) => REPLACE_NOUN.has(t) && AGAIN.has(toks[i + 1] || ""));
  const replace = toks.filter((t) => REPLACE_NOUN.has(t) || ALTERNATIVE.has(t))
    .concat(altPerson ? ["تانية"] : []);

  // A betrayal with no future verb at all: a comparison plus a replacement, aimed at him.
  // «فيه حد أحسن منك»، «انا شفت واحدة أحسن منك». Guarded against the compliment form
  // «انت أحسن من غيرك», where he is the subject of the comparison rather than the one it is
  // being made against.
  if (!futures.length) {
    const compliment = toks.some((t, i) => (t === "انت" || t === "انتي") && comparison.includes(toks[i + 1]));
    const compSecond = toks.some((t, i) => COMPARATIVE.has(t) && SECOND_PERSON.has(toks[i + 1] || ""));
    const personReplace = toks.some((t) => PERSON_NOUNS.has(nounBare(t)));
    const negBefore = toks.slice(0, 4).some((t) => NEGATORS.has(t) || t === "عمري" || t === "عمرى");
    if (comparison.length && personReplace && compSecond && !compliment && !negBefore) {
      return ["betrayal", { word: comparison[0], function: "خيانة", is_act: true,
        effect: "خيانة: مقارنة بحد تاني — " + [`مقارنة «${comparison[0]}»`, `بديل «${replace[0]}»`].join(" + "),
        gloss: "مقارنة صريحة بحد تاني، من غير فعل ترك" }];
    }
    return [null, null];
  }

  const objectSuffix = futures.filter(([, t]) => t.length > 4 && OBJECT_SUFFIX.some((s) => t.endsWith(s)));
  const leaving = futures.filter(([, t]) => LEAVING.some((lv) => t.includes(lv)));
  const bareNeg = (t) => { let x = t; while (x.length > 2 && "وفب".includes(x[0]) && "مالب".includes(x[1])) x = x.slice(1); return x; };
  // Only the first leaving verb decides: «هسيبك وامشي ومش هرجع» is a threat whose second clause is
  // negated, not a promise. The negation has to sit on the leaving verb the sentence leads with.
  let negatedLeaving = false;
  if (leaving.length) {
    const i = leaving[0][0];
    const prev = i > 0 ? (toks[i - 1] || "") : "";
    negatedLeaving = NEGATORS.has(prev) || NEGATORS.has(bareNeg(prev))
      || ["عمري", "عمرى", "ابدا", "أبدا"].includes(prev)
      || (i > 1 && ["عمري", "عمرى"].includes(toks[i - 2]));
  }

  const hasSecond = second.length > 0 || objectSuffix.length > 0;
  if (!hasSecond && !negatedLeaving) return [null, null];
  const replacement = comparison.length > 0 || (replace.length > 0 && toks.some((t) => ALTERNATIVE.has(t)));
  if (!replacement && !leaving.length) return [null, null];

  // Three moves, not two. A negated leaving verb is reassurance. A positive leaving with no
  // alternative named is a threat («هسيبك»: a leaving intention and nothing else). A positive leaving
  // with a replacement or a comparison is a betrayal («هروح أرتبط بواحدة أحسن منك»: the alternative
  // exists and is being weighed against him). The owner drew that line himself — «ممكن خيانه مش تهديد»
  // — and it is structural, not a judgement call: the trace already carries whether a replacement or
  // comparison is present. The strings are Arabic on purpose: the panel prints them verbatim.
  // Negation scope before the rival: a corpus sentence، a corpus sentence are promises, not betrayals.
  const bareToks = toks.map(nounBare);
  const negAt = toks.findIndex((t) => NEGATORS.has(t) || ["عمري", "عمرى", "ابدا", "أبدا"].includes(t));
  const rivalAt = bareToks.findIndex((t) => COMPARATIVE.has(t) || REPLACE_NOUN.has(t) || ALTERNATIVE.has(t));
  const negatedRival = negAt >= 0 && rivalAt >= 0 && negAt < rivalAt;
  const rival = bareToks.some((t) => PERSON_NOUNS.has(t) || RIVAL_WORDS.has(t));
  let act = (negatedLeaving && !replacement) ? "reassurance"
    : (negatedRival ? "reassurance" : ((replacement && rival) ? "betrayal" : "provocation"));
  // «هسيبك وامشي ومش هرجع تاني» states a leaving and then refuses to come back: that is a farewell,
  // not a threat of harm. A bare «هسيبك» with nothing after it keeps the threat the owner drew.
  const NEG_RETURN = /(?:^|[\s،.:؛!؟\n])(?:و?مش|و?ما|ومب)\s*(?:ه|هـ|ح)?(?:رجع|ارجع|أرجع)(?:لك|لكي|لكوا|تاني|تانى)?(?![\u0621-\u064A])/;
  if (act === "provocation" && NEG_RETURN.test(text || "")) act = "closing";
  const parts = [`«${futures[0][1]}»`];
  if (second.length) parts.push(`مخاطب «${second[0]}»`);
  if (objectSuffix.length) parts.push(`الفعل واقع على «${objectSuffix[0][1]}»`);
  if (comparison.length) parts.push(`مقارنة «${comparison[0]}»`);
  if (replace.length) parts.push(`بديل «${replace[0]}»`);
  if (leaving.length) parts.push(`فعل ترك «${leaving[0][1]}»`);
  // The card prints this line under the act, so a farewell must not describe itself as a threat:
  // «هسيبك وامشي ومش هرجع تاني» read إقفال while the trace still said «تهديد: نية ترك».
  const effect = act === "reassurance"
    ? "طمأنة: نفي الترك — " + parts.join(" + ") + " (مش تهديد)"
    : (act === "betrayal"
      ? "خيانة: بديل أو مقارنة — " + parts.join(" + ")
      : (act === "closing"
        ? "إقفال: ترك مع نفي الرجوع — " + parts.join(" + ")
        : "تهديد: نية ترك — " + parts.join(" + ")));
  const gloss = act === "reassurance"
    ? "نية مستقبلية منفية عن الترك: تطمين إنه مش هيسيب، مش تهديد"
    : (act === "betrayal"
      ? "نية مستقبلية موجّهة للمخاطب ومعاها بديل أو مقارنة بحد تاني"
      : (act === "closing"
        ? "نية ترك مع نفي الرجوع في نفس الجملة: وداع، مش تهديد"
        : "نية مستقبلية موجّهة للمخاطب بترك، من غير بديل ولا مقارنة"));
  return [act, { word: futures[0][1], function: act === "closing" ? "إقفال" : "تهديد", is_act: true, effect, gloss }];
}

// A laughing marker removes the threat family wherever the act came from — the future detector or the
// lexicon. «انا هقتلك من الضحك يا وله 😂» is a joke and the panel must not call it a threat.
const JOKE_FILTER = /(من الضحك|هزار|بهزر|بهرز|بمزح|بمزاح|هضحك|😂|🤣|😹|😆)/;
const THREAT_FAMILY = new Set(["threat", "betrayal", "provocation"]);

export function composeTextFull(text, L, tok, norm) {
  const r = composeText(text, L, tok, norm);
  for (const e of detectNegationScope(text)) r.trace.push(e);
  const [act, entry] = detectProvocation(text);
  // A farewell owns the line: the refusal that a negated return raises is the same move said twice,
  // and «هسيبك وامشي ومش هرجع تاني» is إقفال, not رفض stacked on it.
  if (act === "closing") r.acts = r.acts.filter((x) => x !== "refusal" && x !== "provocation" && x !== "threat");
  if (act && !r.acts.includes(act)) r.acts.push(act);
  if (entry) r.trace.push(entry);
  if (!r.acts.length) r.trace.push({ word: null, function: null, is_act: false, gloss: "",
    effect: "مفيش حركة في الجملة دي: القراءة جاية من كلمات بس" });
  return r;
}

// ---- negation scope over an evaluative adjective, mirrored from negation_scope.py --------------
// «مش وحش» is a compliment. Narrow on purpose: a negator, then within two tokens an evaluative
// adjective, and only that adjective's polarity flips. The tone model cannot see polarity, so this
// fixes what the engine says about the message, not the reading.
const NS_NEGATORS = new Set(["مش", "ما", "مفيش", "مب", "بلاش", "ملوش", "مافيش"]);
const NS_EVALUATIVES = new Set(["وحش", "وحشه", "وحشة", "بطال", "بطاله", "بطالة", "قليل", "قليله",
  "قليلة", "ضعيف", "ضعيفه", "ضعيفة", "بايخ", "بايخه", "بايخة", "سىء", "سيء", "سيئه", "سيئة", "زفت",
  "مقبول", "عادي", "رخيص", "رخيصه", "رخيصة", "تعبان", "تعبانه", "تعبانة"]);
const NS_INTENSIFIERS = new Set(["خالص", "اوي", "أوي", "بجد", "فعلا", "فعلاً", "الصراحه", "بصراحه",
  "بصراحة", "النهارده", "النهاردة", "اليومين", "دلوقتي", "عموما", "عموماً"]);
const NS_STRIP = /^[؟!?.,،؛:…\u200f\u200e]+|[؟!?.,،؛:…\u200f\u200e]+$/g;

export function detectNegationScope(text) {
  const toks = (text || "").trim().split(/\s+/).filter(Boolean).map((t) => t.replace(NS_STRIP, ""));
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    if (!NS_NEGATORS.has(toks[i])) continue;
    for (let j = i + 1; j <= i + 3 && j < toks.length; j++) {
      const w = toks[j];
      if (NS_INTENSIFIERS.has(w)) continue;
      if (NS_EVALUATIVES.has(w)) {
        out.push({ word: w, function: "نفي", is_act: true, polarity_flip: -1,
          effect: `النفي بيقلب «${w}»: «${toks[i]} … ${w}» معناها مدح مش ذم`,
          gloss: `«${toks[i]}» + صفة تقييمية «${w}» = عكس المعنى` });
        break;
      }
    }
  }
  return out;
}

// ---- does the move carry the reading? (mirror of wa_engine/act_tone.supports) -------------------
// Two independent tests. Decisive acts (provocation, reassurance) must produce the reading at least
// as often as the pool does; every other act uses the looser bar that was measured on the frozen 300.
const DECISIVE = new Set(["provocation", "betrayal", "reassurance"]);
// Arabic act names for the panel: the page must print one line of Arabic, never a Latin act key.
export const ACT_AR = {
  request: "طلب", vocative: "نداء", negation: "نفي", refusal: "رفض", emphasis: "توكيد",
  reason: "سبب", softener: "تلطيف", continuation: "استكمال", addendum: "إضافة", question: "سؤال",
  surrender: "استسلام", threat: "تهديد", closing: "إقفال", provocation: "تهديد", betrayal: "خيانة", neglect: "إهمال", disrespect: "عدم احترام",
  surprise: "مفاجأة", reassurance: "طمأنة",
  expulsion: "طرد", warning: "تحذير", rule: "قاعدة", reminder: "تذكير", wish_harm: "تمني أذى",
  mediation: "تهدئة", reproach: "عتاب", complaint: "شكوى", waiting: "انتظار", thanks: "شكر", welcome: "ترحيب",
  flirt: "مداعبة",
};
export function arDigits(n) {
  return String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
}
// A greeting or vocative carries its warmth in the words themselves. «ازيك عامل ايه» has nothing
// after it to decide anything, so no act table may withhold its reading.
const GREET_RE = /(ازيك|إزيك|ايزك|اهلا|أهلا|اهلاً|هلا|هاي|هالو|صباح الخير|صباح الفل|صباح النور|صباحو|مساء الخير|مساء الفل|مساء النور|السلام عليكم|سلام عليكم|وحشتني|وحشني|وحشتنى|عامل ايه|عامله ايه|عاملة ايه|اخبارك|أخبارك|ازاي حالك|إزاي حالك|نورت|منور)/;
export function isGreeting(text) { return GREET_RE.test(String(text || "")); }


export function supports(reading, acts, table, base, maxLift = 0.95, minTopShare = 30, minN = 20) {
  const evidence = [];
  for (const a of acts || []) {
    const rec = (table || {})[a];
    if (!rec) continue;
    const counts = rec.tones || {};
    const n = rec.n || 0;
    const b = (base || {})[reading];
    if (n < minN || !Object.keys(counts).length || !b) continue;
    const top = Object.keys(counts).reduce((x, y) => (counts[y] > counts[x] ? y : x));
    const ev = { act: a, lift: Math.round(((counts[reading] || 0) / n) / b * 100) / 100, n,
                 top_tone: top, top_share: Math.round(100 * counts[top] / n),
                 reading_share: Math.round(100 * (counts[reading] || 0) / n) };
    evidence.push(ev);
    if (DECISIVE.has(a) && ev.lift < 1.0) return { supported: false, evidence: ev };
  }
  let worst = null;
  for (const ev of evidence) {
    if (DECISIVE.has(ev.act)) continue;
    if (ev.lift < maxLift && ev.top_share >= minTopShare) {
      if (!worst || ev.lift < worst.lift) worst = ev;
    }
  }
  if (worst) return { supported: false, evidence: worst };
  const best = evidence.length ? evidence.reduce((x, y) => (y.lift > x.lift ? y : x)) : null;
  return { supported: true, evidence: best };
}
