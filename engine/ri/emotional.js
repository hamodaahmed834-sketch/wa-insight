// 4. Emotional Pattern — how feeling is expressed, per party and over time.
//
// Counts of affection, warmth, reproach and conflict words per hundred
// messages, plus emoji and laughter density. No sentiment model: these are
// words a person can point at in the chat.

import { cv, mean, monthKey, round, share, stdev } from './stats.js';

export function run(ctx) {
  const { messages, parties } = ctx;
  const per = Object.fromEntries(
    parties.map((p) => [p, { n: 0, affection: 0, warmth: 0, reproach: 0, conflict: 0, laugh: 0, emojis: 0, exclamations: 0 }]),
  );
  const months = new Map();

  for (const m of messages) {
    const rec = per[m.author];
    if (!rec) continue;
    rec.n++;
    if (m.affection) rec.affection++;
    if (m.warmth) rec.warmth++;
    if (m.reproach) rec.reproach++;
    if (m.conflict) rec.conflict++;
    if (m.isLaugh) rec.laugh++;
    rec.emojis += m.emojis;
    rec.exclamations += m.exclamations;

    if (m.ts !== null) {
      const k = monthKey(m.ts);
      const mo = months.get(k) || { month: k, n: 0, warm: 0, negative: 0 };
      mo.n++;
      if (m.affection || m.warmth) mo.warm++;
      if (m.reproach || m.conflict) mo.negative++;
      months.set(k, mo);
    }
  }

  const rate = (n, d) => (d ? round((n / d) * 100, 1) : 0);
  const out = {};
  for (const p of parties) {
    const r = per[p];
    out[p] = {
      messages: r.n,
      affectionPer100: rate(r.affection, r.n),
      warmthPer100: rate(r.warmth, r.n),
      reproachPer100: rate(r.reproach, r.n),
      conflictPer100: rate(r.conflict, r.n),
      laughPer100: rate(r.laugh, r.n),
      emojiPerMessage: r.n ? round(r.emojis / r.n, 2) : 0,
      positiveShare: share(r.affection + r.warmth, r.n),
      negativeShare: share(r.reproach + r.conflict, r.n),
    };
  }

  const trend = [...months.values()]
    .sort((x, y) => x.month.localeCompare(y.month))
    .map((m) => ({ month: m.month, messages: m.n, positive: share(m.warm, m.n), negative: share(m.negative, m.n) }));

  const findings = [];
  const [a, b] = parties;
  if (b) {
    const warmer = out[a].positiveShare >= out[b].positiveShare ? a : b;
    findings.push({
      text: `${warmer} بيعبّر عن المشاعر أكتر: ${Math.round(out[warmer].positiveShare * 100)}٪ من رسايله فيها كلام دافي مقابل ${Math.round(out[warmer === a ? b : a].positiveShare * 100)}٪.`,
      confidence: round(Math.min(0.85, 0.4 + (per[a].n + per[b].n) / 600), 2),
    });
  }
  const negatives = trend.map((t) => t.negative);
  const volatility = cv(negatives);
  if (volatility !== null && volatility > 0.8) {
    findings.push({ text: `المشاعر السلبية بتتقلب من شهر لشهر (معامل التغير ${round(volatility, 2)}).`, confidence: 0.6 });
  }

  return {
    key: 'emotional',
    name: 'أنماط التعبير العاطفي',
    metrics: { perParty: out, trend, negativeVolatility: round(volatility, 2), avgEmojiPerMessage: round(mean(messages.map((m) => m.emojis)), 2) },
    findings,
  };
}
