// Per-message linguistic features, computed once and shared by every engine.
//
// These are counts and flags, not opinions: how long the message is, whether it
// asks something, how many emoji it carries, whether it contains an affection
// word, a conflict word, an apology, a command. Every number in the report can
// be traced back to these flags and to the message that set them.

import { tokenize, containsPhrase, preparePhrase } from '../words.js';

const LEX = {
  affection: ['بحبك', 'بحب', 'حبيبي', 'حبيبتي', 'قلبي', 'روحي', 'وحشتني', 'مشتاق', 'عشق', 'حبيبة', 'يا قلبي'],
  apology: ['اسف', 'اسفة', 'معلش', 'حقك عليا', 'سامحني', 'متزعلش', 'اعتذر', 'مكانش قصدي', 'مكنش قصدي'],
  conflict: ['مش محترم', 'قلة احترام', 'كفاية', 'اسكت', 'بتكدب', 'كداب', 'مش هكلمك', 'هعمل بلوك', 'خلاص زهقت', 'بتستفزني', 'غلط', 'بتزعلني'],
  reproach: ['زعلان', 'مضايق', 'وجعني', 'كل مرة', 'مفيش رد', 'بتتجاهلني', 'وعدتني', 'مستني', 'تعبت منك'],
  warmth: ['شكرا', 'تسلم', 'ربنا يخليك', 'صباح الخير', 'عامل ايه', 'ازيك', 'خلي بالك من نفسك', 'متنساش تاكل', 'ربنا يكرمك'],
  question: ['هل', 'ايه', 'إيه', 'فين', 'امتى', 'إمتى', 'ازاي', 'إزاي', 'كام', 'ليه', 'مين', 'ممكن', 'ينفع'],
  command: ['ابعت', 'ابعتها', 'كلمني', 'تعالى', 'استنى', 'متنساش', 'اعمل', 'روح', 'هات', 'سيبك', 'بطل', 'قوم'],
  laugh: ['هههه', 'ههههه', 'بضحك', 'ضحك', 'ميت من الضحك', 'بتهزر', 'كوميدي'],
};

const PREPARED = Object.fromEntries(
  Object.entries(LEX).map(([k, list]) => [k, list.map((p) => ({ phrase: p, tokens: preparePhrase(p) }))]),
);

const EMOJI = /[\p{Extended_Pictographic}\u2764\u2665]/gu;

export function featuresOf(text) {
  const tokens = tokenize(text);
  const flags = {};
  for (const [key, cues] of Object.entries(PREPARED)) {
    flags[key] = cues.some((c) => containsPhrase(tokens, c.tokens));
  }
  const raw = String(text || '');
  const emojis = (raw.match(EMOJI) || []).length;
  const words = tokens.length;
  return {
    tokens,
    words,
    chars: raw.length,
    emojis,
    isQuestion: /[?؟]/.test(raw) || flags.question,
    isLaugh: flags.laugh || /ه{3,}/.test(raw),
    isCommand: flags.command,
    elongation: /(.)\1{2,}/.test(raw),
    exclamations: (raw.match(/!/g) || []).length,
    ...flags,
    // a short acknowledgement carries no content: "تمام", "ماشي", "اه"
    isBackchannel: words <= 2 && /^(تمام|ماشي|اوك|اوكيه|اه|ايوه|لأ|لا|خلاص|تسلم|شكرا|هههه|ههه)$/.test(tokens.join(' ')),
  };
}

// Build the enriched timeline every engine reads.
export function enrich(messages) {
  const out = [];
  let prev = null;
  for (const m of messages) {
    const t = Date.parse(m.time);
    const f = featuresOf(m.text);
    const rec = {
      index: out.length,
      author: m.author,
      text: m.text,
      time: m.time,
      ts: Number.isFinite(t) ? t : null,
      ...f,
    };
    rec.gapFromPrev = prev && rec.ts !== null && prev.ts !== null ? (rec.ts - prev.ts) / 3600000 : null;
    rec.sameAuthorAsPrev = prev ? prev.author === rec.author : false;
    out.push(rec);
    prev = rec;
  }
  return out;
}

export function partiesOf(messages) {
  const parties = [];
  for (const m of messages) if (!parties.includes(m.author)) parties.push(m.author);
  return parties;
}
