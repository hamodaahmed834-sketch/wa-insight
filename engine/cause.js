// The cause of the problem, as distinct from the signals around it.
//
// "انتظار طويل" is a signal: it says someone waited. It is not a cause. When a
// person complains that a box arrived open and the courier was rude, the cause
// is the product/courier, and the waiting is just how it felt. This module
// classifies the cause from what the problem messages actually talk about, and
// the caller keeps the signals separate.

import { tokenize, containsPhrase, preparePhrase } from './words.js';

export const CAUSES = [
  {
    id: 'product',
    name: 'المنتج أو الطلبية',
    cues: ['المنتج', 'العلبة', 'الطلب', 'الطلبية', 'البضاعة', 'القطعة', 'مكسور', 'مفتوحة', 'عيب', 'مش زي', 'بايظ', 'خربان', 'اللون', 'المقاس', 'وصلت غلط'],
  },
  {
    id: 'courier',
    name: 'المندوب أو التوصيل',
    cues: ['المندوب', 'التوصيل', 'الشحن', 'الشحنة', 'المندوب مش محترم', 'مش بيرد', 'الاوردر', 'التغليف'],
  },
  {
    id: 'delay',
    name: 'التأخير والانتظار',
    cues: ['اتأخر', 'متأخر', 'استنيت', 'بقالي', 'لسه مجاش', 'مفيش رد', 'مردش', 'مستني'],
  },
  {
    id: 'money',
    name: 'الفلوس والحساب',
    cues: ['السعر', 'غالي', 'الحساب', 'الفاتورة', 'زودت', 'فلوس', 'المبلغ', 'دفعت', 'استرجاع', 'ترجع'],
  },
  {
    id: 'service',
    name: 'التعامل والخدمة',
    cues: ['التعامل', 'مش محترم', 'قلة احترام', 'الاسلوب', 'الخدمة', 'مش بيردوا', 'اهانة', 'بيتجاهل'],
  },
  {
    id: 'quality',
    name: 'الجودة',
    cues: ['الجودة', 'الخامة', 'اصلي', 'تقليد', 'وحش', 'مش مفيد'],
  },
  {
    id: 'behavior',
    name: 'السلوك بين الطرفين',
    cues: ['بتكلم مين', 'بتكدب', 'بتخوني', 'بتتجاهلني', 'مش بتحترمني', 'مش مهتم', 'بتزعلني', 'بتوجعني', 'خلاص زهقت'],
  },
];

const PREPARED = CAUSES.map((c) => ({ ...c, cues: c.cues.map((phrase) => ({ phrase, tokens: preparePhrase(phrase) })) }));

// messages: the problem evidence messages (already selected by problem.js)
export function classifyCause(messages) {
  if (!messages.length) return { id: null, name: 'مش محدد', confidence: 0, evidence: [] };
  const scores = new Map();
  for (const m of messages) {
    const tokens = tokenize(m.text);
    for (const cause of PREPARED) {
      for (const cue of cause.cues) {
        if (!containsPhrase(tokens, cue.tokens)) continue;
        const rec = scores.get(cause.id) || { cause, hits: 0, phrases: new Set(), messages: 0 };
        rec.hits += 1;
        rec.phrases.add(cue.phrase);
        scores.set(cause.id, rec);
      }
    }
    const seen = new Set();
    for (const [id, rec] of scores) {
      if (!seen.has(id) && rec.phrases.size) {
        // count each message once per cause
        if (!rec.countedFor || rec.countedFor !== m.index) {
          rec.messages += 1;
          rec.countedFor = m.index;
        }
      }
    }
  }
  if (!scores.size) return { id: null, name: 'مش محدد', confidence: 0, evidence: [] };

  const ranked = [...scores.values()].sort((a, b) => b.hits - a.hits);
  const top = ranked[0];
  const total = ranked.reduce((a, r) => a + r.hits, 0);
  const share = top.hits / total;
  return {
    id: top.cause.id,
    name: top.cause.name,
    confidence: Number(Math.min(0.9, 0.35 + share * 0.5 + Math.min(0.2, top.hits * 0.05)).toFixed(2)),
    evidence: [...top.phrases].slice(0, 4),
    alternatives: ranked.slice(1, 3).map((r) => ({ name: r.cause.name, hits: r.hits })),
    hits: top.hits,
  };
}
