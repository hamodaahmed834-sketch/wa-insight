// Word-level matching shared by topics, intent and causes.
//
// Substring matching is the single most expensive mistake in Arabic keyword
// work: "نت" lives inside "انت", "كام" inside "كلام", "لا" inside "زعلان".
// Everything here matches whole words, in sequence, and tolerates only the
// prefixes Arabic glues on (و، ف، ب، ل، ال).

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const INVISIBLE = /[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

const LETTER_MAP = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي', 'ة': 'ه' };

export function normalizeWords(text) {
  return String(text || '')
    .replace(AR_DIGITS, (d) => String(d.charCodeAt(0) & 0x0f))
    .replace(INVISIBLE, '')
    .replace(DIACRITICS, '')
    .replace(/[أإآٱىؤئة]/g, (c) => LETTER_MAP[c] || c)
    .toLowerCase();
}

export function tokenize(text) {
  const out = [];
  const re = /[\p{L}\p{N}]+/gu;
  let m;
  const t = normalizeWords(text);
  while ((m = re.exec(t))) out.push(m[0]);
  return out;
}

const GLUED = ['وال', 'بال', 'فال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك'];

function stripPrefix(word) {
  for (const p of GLUED) {
    if (word.length > p.length + 2 && word.startsWith(p)) return word.slice(p.length);
  }
  return word;
}

export function wordEquals(token, cue) {
  if (token === cue) return true;
  return stripPrefix(token) === cue || stripPrefix(cue) === token;
}

// Does the text contain this phrase as whole words?
export function containsPhrase(tokens, phraseTokens) {
  if (!phraseTokens.length) return false;
  for (let i = 0; i + phraseTokens.length <= tokens.length; i++) {
    let ok = true;
    for (let k = 0; k < phraseTokens.length; k++) {
      if (!wordEquals(tokens[i + k], phraseTokens[k])) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

export function preparePhrase(phrase) {
  return tokenize(phrase);
}
