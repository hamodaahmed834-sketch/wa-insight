// 3. Reciprocity Analysis — is the interest mutual.
//
// Five separate balances (messages, questions, initiations, warmth, length),
// because "mutual" is not one number: a chat can be even in volume and still
// lopsided in who carries it.

import { balanceScore, mean, round, share } from './stats.js';

export function run(ctx) {
  const { messages, parties } = ctx;
  const [a, b] = parties;
  if (!b) {
    return { key: 'reciprocity', name: 'هل الاهتمام متبادل', metrics: { parties: parties.length }, findings: [] };
  }

  const per = Object.fromEntries(
    parties.map((p) => [p, { messages: 0, questions: 0, warm: 0, words: 0, doubleTexts: 0 }]),
  );
  let alternations = 0;
  let transitions = 0;

  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const rec = per[m.author];
    if (!rec) continue;
    rec.messages++;
    rec.words += m.words;
    if (m.isQuestion) rec.questions++;
    if (m.warmth || m.affection) rec.warm++;
    if (i > 0 && messages[i - 1].author === m.author) rec.doubleTexts++;
    if (i > 0 && messages[i - 1].author !== m.author) alternations++;
    if (i > 0) transitions++;
  }

  const init = ctx.initiation.metrics.starts;
  const balances = {
    messages: balanceScore(per[a].messages, per[b].messages),
    questions: balanceScore(per[a].questions, per[b].questions),
    initiations: balanceScore(init[a] || 0, init[b] || 0),
    warmth: balanceScore(per[a].warm, per[b].warm),
    length: balanceScore(Math.round(per[a].words / Math.max(1, per[a].messages)), Math.round(per[b].words / Math.max(1, per[b].messages))),
  };
  const parts = Object.values(balances).filter((x) => x !== null);
  const index = parts.length ? round(mean(parts), 1) : null;

  const findings = [];
  const weakest = Object.entries(balances).filter(([, v]) => v !== null).sort((x, y) => x[1] - y[1])[0];
  const label = { messages: 'عدد الرسايل', questions: 'الأسئلة', initiations: 'المبادرة', warmth: 'الكلام الدافي', length: 'طول الرسايل' };
  if (weakest && weakest[1] < 35) {
    const lead = per[a].messages >= per[b].messages ? a : b;
    findings.push({
      text: `أضعف توازن في ${label[weakest[0]]} (${weakest[1]}/١٠٠) — ${lead} بيحمل الجزء الأكبر.`,
      confidence: round(Math.min(0.85, 0.45 + transitions / 800), 2),
    });
  } else if (index !== null) {
    findings.push({ text: `التوازن العام ${index}/١٠٠ — ${index >= 65 ? 'قريب من التكافؤ' : 'فيه ميل واضح لطرف'}.`, confidence: 0.6 });
  }

  return {
    key: 'reciprocity',
    name: 'هل الاهتمام متبادل',
    metrics: {
      index,
      balances,
      perParty: Object.fromEntries(
        parties.map((p) => [p, { messages: per[p].messages, questions: per[p].questions, warm: per[p].warm, doubleTexts: per[p].doubleTexts, share: share(per[p].messages, messages.length) }]),
      ),
      alternationRate: share(alternations, transitions),
    },
    findings,
  };
}
