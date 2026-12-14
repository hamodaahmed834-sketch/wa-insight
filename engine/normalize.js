// Egyptian-Arabic text normalisation for the analysis engine.
//
// Real WhatsApp text is messy: diacritics, tatweel, Arabic-Indic digits,
// Franco (3araby / 7abiby), stretched letters (حبييييبي), emoji carrying half
// the meaning, spelling that follows speech rather than rules, and negation
// that flips everything ("مش زعلان" is not "زعلان").
//
// normalizeMessage() returns one object with the normalised text plus every
// signal the rest of the engine needs, so no module re-parses the raw string.

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const INVISIBLE = /[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

const LETTER_MAP = {
  'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي', 'ة': 'ه',
  'گ': 'ك', 'ڤ': 'ف', 'پ': 'ب', 'چ': 'ج',
};

// Franco letters, the way Egyptian keyboards map them.
const FRANCO = { '2': 'ء', '3': 'ع', '4': 'ذ', '5': 'خ', '6': 'ط', '7': 'ح', '8': 'ق', '9': 'ص', '0': 'و' };

const EMOJI_RE = /[\p{Extended_Pictographic}\u2764\u2665\u2661\uFE0F\u200D]/gu;

const EMOJI_FEELING = {
  '😍': 'warmth', '🥰': 'warmth', '❤️': 'warmth', '❤': 'warmth', '💕': 'warmth', '💗': 'warmth',
  '😘': 'flirt', '😉': 'flirt', '💋': 'flirt', '😏': 'flirt',
  '😂': 'humor', '🤣': 'humor', '😹': 'humor', '😆': 'humor',
  '🙂': 'warmth', '😊': 'warmth', '😌': 'calm', '🥲': 'sadness', '😢': 'sadness',
  '😭': 'sadness', '😔': 'sadness', '💔': 'sadness', '😞': 'sadness',
  '😡': 'anger', '🤬': 'anger', '😤': 'anger', '😠': 'anger',
  '😒': 'coldness', '🙄': 'sarcasm', '😑': 'coldness', '😐': 'coldness',
  '👍': 'approval', '🙏': 'request', '🤲': 'request', '👏': 'approval',
  '😅': 'embarrassment', '😬': 'embarrassment', '🤔': 'confusion', '😕': 'confusion',
  '😱': 'shock', '😨': 'fear', '😰': 'anxiety', '🤍': 'warmth',
  '🔥': 'excitement', '✨': 'excitement', '💪': 'support', '🌹': 'flirt',
};

const NEGATORS = new Set([
  'مش', 'مفيش', 'مفيش', 'لا', 'بلاش', 'مش', 'مهما', 'عمرك', 'ابدا', 'غير',
  'مب', 'مافيش', 'مش', 'مش', 'ما', 'ولا', 'متزعلش', 'مش',
]);

const NEG_SUFFIX = /^م[بته]?.+ش$/; // مبسوطش، معجبش، قلتلكش
const NEG_PREFIX = /^مش/;

function unifyDigits(s) {
  return s.replace(AR_DIGITS, (d) => String(d.charCodeAt(0) & 0x0f));
}

function isFrancoToken(token) {
  if (!/[a-zA-Z]/.test(token)) return false;
  return /[0-9]/.test(token) && /[2-9]/.test(token);
}

// "7abiby" -> "حءببب" style skeleton is not reliable, so Franco tokens keep a
// letter-only form for lexicon matching and a digit-mapped form for display.
function francoForms(token) {
  const lower = token.toLowerCase();
  const mapped = lower.replace(/[0-9]/g, (d) => FRANCO[d] || d);
  return { latin: lower.replace(/[0-9]/g, ''), mapped };
}

function collapseElongation(word) {
  // حبييييبي -> حبيبي, هههههه stays laughter and is detected separately
  return word.replace(/(.)\1{2,}/g, '$1$1');
}

function detectLaughter(text) {
  const runs = text.match(/ه{3,}|ههه+|😂|🤣|lol|lmao|haha+/gi);
  if (!runs) return { laughs: 0, longest: 0 };
  const longest = runs.reduce((a, r) => Math.max(a, r.replace(/[^هhаa]/gi, '').length || r.length), 0);
  return { laughs: runs.length, longest };
}

function tokenize(text) {
  const out = [];
  const re = /[\p{L}\p{N}]+/gu;
  let m;
  while ((m = re.exec(text))) out.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

// Negation scope: a negator flips what follows it, but only until the sentence
// turns ("بس", "لكن") and never more than two words. "مش زعلان بس كلامك وجعني"
// denies the first half and keeps the second.
const NEG_STOP = new Set(['بس', 'لكن', 'لاكن', 'بعدين', 'عشان', 'علشان', 'لان', 'ولا', 'و', 'ثم', 'بعد']);

function negationSpans(tokens) {
  const spans = [];
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i].word;
    const isNeg = NEGATORS.has(w) || NEG_PREFIX.test(w) || NEG_SUFFIX.test(w);
    if (!isNeg) continue;
    let to = i;
    for (let j = i + 1; j < tokens.length && j <= i + 2; j++) {
      if (NEG_STOP.has(tokens[j].word)) break;
      to = j;
    }
    spans.push({ from: i, to, word: w });
  }
  return spans;
}

function emojiList(text) {
  const found = text.match(EMOJI_RE) || [];
  const clean = found.filter((e) => !/[\uFE0F\u200D]/.test(e));
  const feelings = clean.map((e) => EMOJI_FEELING[e] || null).filter(Boolean);
  return { emojis: clean, feelings };
}

export function normalizeText(text) {
  return String(text || '')
    .replace(INVISIBLE, '')
    .replace(DIACRITICS, '')
    .replace(/[أإآٱىؤئةگڤپچ]/g, (c) => LETTER_MAP[c] || c)
    .toLowerCase();
}

export function normalizeMessage(raw) {
  const original = String(raw == null ? '' : raw);
  const digits = unifyDigits(original);
  const base = normalizeText(digits);
  const { emojis, feelings } = emojiList(digits);
  const laughter = detectLaughter(base);

  const rawTokens = tokenize(base);
  const tokens = [];
  const francoTokens = [];
  for (const t of rawTokens) {
    const word = t.word;
    if (isFrancoToken(word)) {
      const f = francoForms(word);
      francoTokens.push(word);
      tokens.push({ word: f.mapped, original: word, franco: true, start: t.start, end: t.end });
      tokens.push({ word: f.latin, original: word, franco: true, latin: true, start: t.start, end: t.end });
    } else {
      tokens.push({ word: collapseElongation(word), original: word, start: t.start, end: t.end });
    }
  }

  const words = tokens.filter((t) => !t.latin).map((t) => t.word);
  const negation = negationSpans(tokens);
  const text = words.join(' ');
  const noSpace = text.replace(/\s+/g, '');

  return {
    raw: original,
    text,
    noSpace,
    words,
    tokens,
    emojis,
    emojiFeelings: feelings,
    laughter,
    franco: francoTokens.length > 0,
    francoTokens,
    negation,
    isQuestion: /[?؟]/.test(original) || /^(هل|ايه|إيه|ليه|فين|امتى|إمتى|مين|ازاي|إزاي|كام|ينفع|ممكن|عايز تسأل)/.test(text),
    onlyEmoji: words.length === 0 && emojis.length > 0,
    letters: noSpace.length,
    wordCount: words.length,
    exclamations: (original.match(/[!]/g) || []).length,
    elongation: /(.)\1{2,}/.test(base),
  };
}

// Is the cue at this token position inside a negation span?
export function isNegated(norm, tokenIndex) {
  return norm.negation.some((s) => tokenIndex >= s.from && tokenIndex <= s.to);
}

// Which token contains this character offset? Falls back to the last token
// that starts before it, so a phrase starting mid-word is still located.
export function tokenIndexAt(norm, charAt) {
  for (let i = 0; i < norm.tokens.length; i++) {
    const t = norm.tokens[i];
    if (charAt >= t.start && charAt < t.end) return i;
  }
  let best = -1;
  for (let i = 0; i < norm.tokens.length; i++) {
    if (norm.tokens[i].start <= charAt) best = i;
  }
  return best === -1 ? 0 : best;
}

export function findPhrase(norm, phrase) {
  const needle = normalizeText(phrase);
  const hits = [];
  let from = 0;
  while (from <= norm.text.length) {
    const at = norm.text.indexOf(needle, from);
    if (at === -1) break;
    // map character offset back to a token index
    let idx = -1;
    for (let i = 0; i < norm.tokens.length; i++) {
      if (norm.tokens[i].start >= at) { idx = i; break; }
    }
    if (idx === -1) idx = norm.tokens.length - 1;
    hits.push({ at, index: idx });
    from = at + needle.length;
  }
  return hits;
}
