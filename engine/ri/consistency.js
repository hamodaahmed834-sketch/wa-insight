// 8. Consistency Analysis — is the behaviour stable over time.
//
// For each party and each month: warmth rate, conflict rate, initiation count
// and median reply time. A person whose warmth swings wildly month to month is
// not "inconsistent" morally; the number just says the behaviour is not stable,
// and the months are listed so it can be checked.

import { cv, median, monthKey, round, clamp } from './stats.js';

export function run(ctx) {
  const { messages, parties } = ctx;
  const months = new Map();

  for (const m of messages) {
    if (m.ts === null) continue;
    const k = monthKey(m.ts);
    const rec = months.get(k) || { month: k, n: 0, warm: 0, conflict: 0, starts: 0, replyHours: [] };
    rec.n++;
    if (m.warmth || m.affection) rec.warm++;
    if (m.conflict || m.reproach) rec.conflict++;
    if (m.gapFromPrev !== null && m.gapFromPrev <= 24 && !m.sameAuthorAsPrev) rec.replyHours.push(m.gapFromPrev);
    months.set(k, rec);
  }
  for (const s of ctx.sessions) {
    if (s.startTs === null) continue;
    const rec = months.get(monthKey(s.startTs));
    if (rec) rec.starts++;
  }

  const list = [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  const warmRates = list.map((m) => (m.n ? m.warm / m.n : 0));
  const conflictRates = list.map((m) => (m.n ? m.conflict / m.n : 0));
  const replyMedians = list.map((m) => median(m.replyHours)).filter((x) => x !== null);

  const warmCv = cv(warmRates);
  const conflictCv = cv(conflictRates);
  const replyCv = cv(replyMedians);
  const parts = [warmCv, conflictCv, replyCv].filter((x) => x !== null);
  const instability = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
  const score = instability === null ? null : round(clamp(100 - instability * 55), 1);

  const findings = [];
  if (list.length < 2) {
    findings.push({ text: `المحادثة كلها في ${list.length} شهر — مفيش مدى زمني كافي لقياس الاتساق.`, confidence: 0.5 });
  }
  if (score !== null) {
    findings.push({
      text: `ثبات السلوك ${score}/١٠٠ عبر ${list.length} شهر (تقلب الدفء ${round(warmCv, 2)}، الخلاف ${round(conflictCv, 2)}، وقت الرد ${round(replyCv, 2)}).`,
      confidence: round(Math.min(0.85, 0.4 + list.length / 24), 2),
    });
    const worst = list
      .map((m, i) => ({ month: m.month, rate: conflictRates[i] }))
      .sort((a, b) => b.rate - a.rate)[0];
    if (worst && worst.rate > 0.08) findings.push({ text: `أكتر شهر فيه خلاف: ${worst.month} (${Math.round(worst.rate * 100)}٪ من رسايله).`, confidence: 0.55 });
  }

  return {
    key: 'consistency',
    name: 'اتساق السلوك عبر الزمن',
    metrics: {
      months: list.length,
      score,
      warmCv: round(warmCv, 2),
      conflictCv: round(conflictCv, 2),
      replyCv: round(replyCv, 2),
      byMonth: list.map((m, i) => ({ month: m.month, messages: m.n, warm: round(warmRates[i], 2), conflict: round(conflictRates[i], 2), starts: m.starts })),
    },
    findings,
  };
}
