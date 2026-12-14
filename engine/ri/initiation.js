// 1. Initiation Analysis — who starts conversations.
//
// A conversation is a session: the first message after at least three hours of
// silence. Every start is attributed to whoever wrote it, so the share is a
// count, not an impression.

import { balanceScore, monthKey, round, share } from './stats.js';

export const SESSION_GAP_HOURS = 3;

export function run(ctx) {
  const { messages, parties } = ctx;
  const starts = Object.fromEntries(parties.map((p) => [p, 0]));
  const sessions = [];
  let current = null;

  for (const m of messages) {
    const isStart = current === null || (m.gapFromPrev !== null && m.gapFromPrev >= SESSION_GAP_HOURS);
    if (isStart) {
      current = { startedBy: m.author, startIndex: m.index, endIndex: m.index, startTs: m.ts, count: 0 };
      sessions.push(current);
      if (starts[m.author] !== undefined) starts[m.author]++;
    }
    current.endIndex = m.index;
    current.count++;
  }

  const byMonth = new Map();
  for (const s of sessions) {
    if (s.startTs === null) continue;
    const k = monthKey(s.startTs);
    const rec = byMonth.get(k) || { month: k, total: 0, by: Object.fromEntries(parties.map((p) => [p, 0])) };
    rec.total++;
    rec.by[s.startedBy] = (rec.by[s.startedBy] || 0) + 1;
    byMonth.set(k, rec);
  }

  const total = sessions.length;
  const [a, b] = parties;
  const findings = [];
  if (b && total >= 4) {
    const aStarts = starts[a];
    const bStarts = starts[b];
    const lead = aStarts >= bStarts ? a : b;
    findings.push({
      text: `${lead} بيبدأ ${Math.round((Math.max(aStarts, bStarts) / total) * 100)}٪ من المحادثات (${Math.max(aStarts, bStarts)} من ${total}).`,
      confidence: round(Math.min(0.9, 0.45 + total / 200), 2),
    });
  }

  return {
    key: 'initiation',
    name: 'مين بيبدأ المحادثات',
    metrics: {
      sessions: total,
      starts,
      share: Object.fromEntries(parties.map((p) => [p, share(starts[p], total)])),
      balance: b ? balanceScore(starts[a] || 0, starts[b] || 0) : null,
      sessionsPerMonth: round(total / Math.max(1, byMonth.size), 1),
      byMonth: [...byMonth.values()].sort((x, y) => x.month.localeCompare(y.month)),
    },
    findings,
  };
}
