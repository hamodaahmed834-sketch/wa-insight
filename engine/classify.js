// Scores one message against the taxonomy: multi-label, with independent
// confidence per label and the evidence that produced it.
//
// Layers, in order:
//   1. lexical cues (lexicon.js), negation-aware
//   2. structural signals from the text itself (emoji, laughter, Franco, question)
//   3. conversation context passed in from context.js
//   4. composite rules: labels that only exist when two layers fire together
//   5. hierarchy roll-up: L3 scores become L2 and L1 scores

import { normalizeMessage } from './normalize.js';
import { CUES, INTENSIFIERS, SOFTENERS } from './lexicon.js';
import { LABELS, getLabel } from './taxonomy/index.js';

const MAX_LABELS = 14;
const MIN_SCORE = 0.45;

function add(acc, id, weight, reason, extra = {}) {
  if (!LABELS.has(id)) throw new Error(`cue points at unknown label: ${id}`);
  const cur = acc.get(id) || { id, score: 0, evidence: [] };
  cur.score += weight;
  cur.evidence.push({ reason, weight: Number(weight.toFixed(2)), ...extra });
  acc.set(id, cur);
}

function softness(norm) {
  let factor = 1;
  for (const w of norm.words) {
    if (INTENSIFIERS.includes(w)) factor += 0.08;
    if (SOFTENERS.includes(w)) factor -= 0.12;
  }
  return Math.max(0.6, Math.min(1.25, factor));
}

// Cues match whole words, in sequence, and tolerate the prefixes Arabic glues
// onto words (و، ف، ب، ل، ال). Substring matching is a trap: "لا" lives inside
// "زعلان", and a cue that fires on a fragment invents meanings that are not there.
function normalizePhrase(phrase) {
  return normalizeMessage(phrase).words;
}

const GLUED = ['وال', 'بال', 'فال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك'];

function stripPrefix(word) {
  for (const p of GLUED) {
    if (word.length > p.length + 2 && word.startsWith(p)) return word.slice(p.length);
  }
  return word;
}

function wordEquals(token, cue) {
  if (token === cue) return true;
  return stripPrefix(token) === cue || stripPrefix(cue) === token;
}

function wordMatches(norm, phrase) {
  const words = normalizePhrase(phrase);
  if (!words.length) return [];
  const hits = [];
  for (let i = 0; i + words.length <= norm.words.length; i++) {
    let ok = true;
    for (let k = 0; k < words.length; k++) {
      if (!wordEquals(norm.words[i + k], words[k])) { ok = false; break; }
    }
    if (ok) hits.push({ from: i, to: i + words.length - 1 });
  }
  return hits;
}

function lexical(norm, acc) {
  const factor = softness(norm);
  const perLabel = new Map();

  for (const [phrase, id, weight] of CUES) {
    if (/^\p{Extended_Pictographic}+$/u.test(phrase)) {
      if (norm.raw.includes(phrase)) add(acc, id, weight, `«${phrase}»`);
      continue;
    }
    const hits = wordMatches(norm, phrase);
    if (!hits.length) continue;
    const firstWord = normalizePhrase(phrase)[0] || '';
    const startsWithNegator = norm.negation.some((s) => s.from === hits[0].from && firstWord === s.word);
    const negated = !startsWithNegator && norm.negation.some((s) => hits[0].from >= s.from && hits[0].from <= s.to);
    const list = perLabel.get(id) || [];
    list.push({ phrase, weight, hit: hits[0], negated });
    perLabel.set(id, list);
  }

  for (const [id, matches] of perLabel) {
    // drop a match that sits inside a longer match for the same label, so
    // "كلامك وجعني" does not also count as a separate "وجعني"
    const kept = matches.filter((m) =>
      !matches.some(
        (o) =>
          o !== m &&
          !o.negated &&
          o.hit.from <= m.hit.from &&
          o.hit.to >= m.hit.to &&
          o.hit.to - o.hit.from > m.hit.to - m.hit.from,
      ),
    );
    for (const m of kept) {
      if (m.negated) add(acc, id, 0.02, `«${m.phrase}» منفي`, { negated: true });
      else add(acc, id, m.weight * factor, `«${m.phrase}»`);
    }
  }
}

function structural(norm, acc) {
  if (norm.laughter.laughs > 0) {
    const weight = norm.laughter.longest >= 5 ? 0.95 : 0.75;
    add(acc, 'humor.playful.laughing', weight, 'ضحك مكتوب');
  }
  if (norm.onlyEmoji) add(acc, 'texting.emoji.emoji-only', 0.9, 'الرسالة إيموجي بس');
  else if (norm.emojis.length >= 2) add(acc, 'texting.emoji.emoji-emphasis', 0.6, 'إيموجي كتير');
  if (norm.franco) add(acc, 'texting.franco.franco-word', 0.9, 'فرانكو');
  if (norm.elongation) add(acc, 'texting.shortcuts.letter-repeat', 0.7, 'حروف ممدودة');
  if (norm.isQuestion) add(acc, 'initiative.question.direct-question', 0.6, 'سؤال');
  const ACK = ['تمام', 'ماشي', 'اوك', 'اوكيه', 'اه', 'ايوه', 'لأ', 'لا', 'خلاص', 'تسلم', 'شكرا', 'هههه'];
  if (norm.wordCount === 1 && ACK.includes(norm.words[0])) add(acc, 'coldness.short.one-word', 0.45, 'رد بكلمة');
  if (norm.letters > 180) add(acc, 'texting.rhythm.long-message', 0.6, 'رسالة طويلة');

  const emojiTo = {
    warmth: 'warmth.affection.sweet-talk',
    flirt: 'flirt.playful.emoji-flirt',
    humor: 'humor.playful.laughing',
    sadness: 'emotion.sadness.core',
    anger: 'emotion.anger.core',
    coldness: 'coldness.short.dry-ok',
    sarcasm: 'humor.sarcasm.irony',
    approval: 'logistics.confirm.ok-confirm',
    request: 'request.insist.please-please',
    embarrassment: 'emotion.fear.embarrassment',
    confusion: 'emotion.surprise.confusion',
    shock: 'emotion.surprise.shock',
    fear: 'emotion.fear.worry',
    anxiety: 'emotion.fear.anxiety',
    excitement: 'emotion.joy.excitement',
    support: 'support.encourage.confidence-boost',
    calm: 'support.comfort.soothing',
  };
  const seen = new Set();
  for (const f of norm.emojiFeelings) {
    const id = emojiTo[f];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    add(acc, id, 0.5, `إيموجي (${f})`);
  }
}

// Conversation-level signals change what a sentence means. A one-word reply is
// cold; the same word after three unanswered messages is punishment.
function contextual(norm, ctx, acc) {
  if (!ctx) return;
  const gap = Number(ctx.hoursSinceOtherMessage);
  if (Number.isFinite(gap) && gap >= 6) {
    add(acc, 'reproach.waiting.long-wait', Math.min(0.85, 0.35 + gap / 40), `فاصل ${Math.round(gap)} ساعة قبل الرسالة`);
  }
  if (ctx.otherPartySilentHours >= 24) {
    add(acc, 'coldness.silence.ignoring', 0.7, `الطرف التاني ساكت ${Math.round(ctx.otherPartySilentHours)} ساعة`);
  }
  if (ctx.unansweredOwnMessages >= 2) {
    add(acc, 'reproach.waiting.ignored', 0.75, `${ctx.unansweredOwnMessages} رسايل من غير رد`);
    add(acc, 'reproach.waiting.chasing', 0.6, 'متابعة من غير رد');
  }
  if (ctx.repliesToQuestion === false && ctx.previousWasQuestion) {
    add(acc, 'initiative.reply-quality.off-topic', 0.55, 'رد من غير إجابة على السؤال');
  }
  if (ctx.previousWasQuestion && ctx.repliesToQuestion === true) {
    add(acc, 'initiative.reply-quality.answering-question', 0.55, 'رد على سؤال');
  }
  if (ctx.inConflictEpisode) {
    add(acc, 'conflict.contempt.bitter-tone', 0.4, 'جو خلاف مفتوح');
  }
  if (ctx.afterConflict) {
    add(acc, 'repair.calm.reassure', 0.35, 'بعد خلاف قريب');
  }
}

// Composites: two layers firing at once produces a meaning neither has alone.
const COMPOSITES = [
  { id: 'composite.reproach-humor.sarcastic-reproach', when: [['reproach.direct', 0.5], ['humor', 0.4]], w: 0.8 },
  { id: 'composite.reproach-humor.laughing-complaint', when: [['reproach', 0.5], ['humor.playful.laughing', 0.5]], w: 0.75 },
  { id: 'composite.reproach-humor.fake-anger', when: [['conflict.attack', 0.6], ['humor', 0.5]], w: 0.6 },
  { id: 'composite.apology-justify.sorry-but', when: [['repair.apology', 0.6], ['repair.justify', 0.4]], w: 0.8 },
  { id: 'composite.apology-justify.half-apology', when: [['repair.apology', 0.5], ['conflict.argument', 0.4]], w: 0.6 },
  { id: 'composite.care-reproach.worried-blame', when: [['reproach', 0.5], ['warmth.care', 0.5]], w: 0.8 },
  { id: 'composite.care-reproach.jealous-care', when: [['trust.jealousy', 0.5], ['longing', 0.4]], w: 0.75 },
  { id: 'composite.distance-invite.push-pull', when: [['coldness', 0.5], ['flirt', 0.4]], w: 0.6 },
  { id: 'composite.distance-invite.reluctant-yes', when: [['refusal.hesitation', 0.5], ['logistics.confirm', 0.4]], w: 0.7 },
  { id: 'composite.flirt-boundary.shy-interest', when: [['flirt', 0.5], ['emotion.fear.embarrassment', 0.4]], w: 0.7 },
  { id: 'composite.flirt-boundary.flirt-refuse', when: [['flirt', 0.5], ['refusal', 0.5]], w: 0.65 },
  { id: 'composite.trust-doubt.trust-but-check', when: [['trust.confidence', 0.5], ['trust.verify', 0.4]], w: 0.7 },
  { id: 'composite.trust-doubt.old-wound', when: [['trust.suspicion', 0.5], ['emotion.sadness', 0.4]], w: 0.6 },
  { id: 'composite.support-pressure.pushy-help', when: [['support.help', 0.5], ['pressure.control', 0.4]], w: 0.6 },
  { id: 'composite.support-pressure.tough-love', when: [['support.advice', 0.5], ['boundaries', 0.4]], w: 0.55 },
  { id: 'composite.initiative-absence.start-vanish', when: [['initiative.start', 0.5], ['coldness.delay', 0.4]], w: 0.6 },
  { id: 'composite.initiative-absence.chase-then-stop', when: [['reproach.waiting', 0.5], ['coldness', 0.5]], w: 0.6 },
  { id: 'composite.humor-hurt.hurtful-joke', when: [['humor.mock', 0.5], ['reproach.direct', 0.5]], w: 0.7 },
  { id: 'composite.humor-hurt.joke-apology', when: [['humor.heavy', 0.4], ['repair.apology', 0.5]], w: 0.7 },
  { id: 'composite.logistics-feeling.cancelled-hurt', when: [['logistics.cancel', 0.5], ['emotion.disappointment', 0.4]], w: 0.7 },
  { id: 'composite.logistics-feeling.meeting-excitement', when: [['logistics.time', 0.5], ['emotion.joy.excitement', 0.4]], w: 0.6 },
  { id: 'composite.info-emotion.news-joy', when: [['warmth.goodwill', 0.5], ['emotion.joy', 0.4]], w: 0.6 },
  { id: 'composite.info-emotion.news-shock', when: [['emotion.surprise', 0.5], ['emotion.fear', 0.4]], w: 0.6 },
  { id: 'composite.self-mixed.want-not-want', when: [['refusal.hesitation', 0.5], ['longing', 0.4]], w: 0.65 },
  { id: 'composite.self-mixed.love-anger', when: [['emotion.anger', 0.5], ['longing.attachment', 0.4]], w: 0.7 },
];

function prefixScore(acc, prefix) {
  let best = 0;
  for (const [id, rec] of acc) if (id.startsWith(prefix)) best = Math.max(best, rec.score);
  return best;
}

function composites(acc) {
  for (const rule of COMPOSITES) {
    if (!rule.when.every(([prefix, min]) => prefixScore(acc, prefix) >= min)) continue;
    add(acc, rule.id, rule.w, `مركب: ${rule.when.map(([p]) => p).join(' + ')}`);
  }
}

function confidence(score, evidence) {
  const real = evidence.filter((e) => !e.negated);
  const strongest = real.reduce((a, e) => Math.max(a, e.weight), 0);
  let conf = 1 - Math.exp(-score / 0.55);
  if (strongest < 0.55) conf = Math.min(conf, 0.5);
  if (real.length === 0) conf = 0;
  return Math.min(0.93, Number(conf.toFixed(3)));
}

export function classifyMessage(rawOrNorm, ctx = null) {
  const norm = typeof rawOrNorm === 'string' ? normalizeMessage(rawOrNorm) : rawOrNorm;
  const acc = new Map();
  lexical(norm, acc);
  structural(norm, acc);
  contextual(norm, ctx, acc);
  composites(acc);

  const leaves = [];
  for (const [id, rec] of acc) {
    const label = getLabel(id);
    if (!label) continue;
    if (label.level !== 3) continue;
    const conf = confidence(rec.score, rec.evidence);
    if (conf <= 0 || rec.score < MIN_SCORE) continue;
    leaves.push({
      id,
      name: label.name,
      domain: label.domain,
      l2: label.l2,
      score: Number(rec.score.toFixed(3)),
      confidence: conf,
      sensitive: label.sensitive,
      composite: label.composite,
      evidence: rec.evidence.sort((a, b) => b.weight - a.weight).slice(0, 4),
    });
  }
  leaves.sort((a, b) => b.confidence - a.confidence);

  // Hierarchy roll-up: an L3 score lifts its parents, damped so a parent never
  // looks more certain than its strongest child.
  const rolled = new Map();
  for (const leaf of leaves) {
    const l2Id = `${leaf.domain}.${leaf.l2}`;
    const l2 = rolled.get(l2Id) || { id: l2Id, level: 2, score: 0, children: 0 };
    l2.score = Math.max(l2.score, leaf.confidence * 0.95);
    l2.children += 1;
    rolled.set(l2Id, l2);
    const d1 = rolled.get(leaf.domain) || { id: leaf.domain, level: 1, score: 0, children: 0 };
    d1.score = Math.max(d1.score, leaf.confidence * 0.9);
    d1.children += 1;
    rolled.set(leaf.domain, d1);
  }
  const hierarchy = [...rolled.values()]
    .map((r) => {
      const label = getLabel(r.id);
      return {
        id: r.id,
        name: label ? label.name : r.id,
        level: r.level,
        confidence: Number(Math.min(0.93, r.score + Math.min(0.06, r.children * 0.015)).toFixed(3)),
        children: r.children,
      };
    })
    .sort((a, b) => b.confidence - a.confidence);

  const top = leaves.slice(0, MAX_LABELS);
  return {
    labels: top,
    hierarchy: hierarchy.slice(0, 8),
    sensitive: leaves.filter((l) => l.sensitive),
    negated: norm.negation.length > 0,
    empty: top.length === 0,
  };
}

// Arabic explanation of why a label fired, for the site's "ليه؟" panel.
export function explainLabel(result, labelId) {
  const leaf = result.labels.find((l) => l.id === labelId);
  if (!leaf) return null;
  const parts = leaf.evidence.map((e) => e.reason);
  return {
    label: leaf.name,
    id: leaf.id,
    confidence: leaf.confidence,
    why: parts,
  };
}

export { MAX_LABELS, MIN_SCORE };
