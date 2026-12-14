// 7. Engagement Analysis — how alive the conversation is.
//
// Active days, sessions, burstiness and how much of the chat happens in real
// time. Burstiness matters: a chat can have many messages in a few days and
// still be dead the rest of the year.

import { cv, mean, median, round, share } from './stats.js';

export function run(ctx) {
  const { messages, sessions } = ctx;
  const withTs = messages.filter((m) => m.ts !== null);
  const days = new Map();
  for (const m of withTs) {
    const k = new Date(m.ts).toISOString().slice(0, 10);
    days.set(k, (days.get(k) || 0) + 1);
  }
  const dayCounts = [...days.values()];
  // span counted in calendar days, so a chat across 4 dates is 4 days even when
  // the first and last message are only 60 hours apart
  const spanDays = withTs.length
    ? Math.max(1, Math.round((Date.UTC(new Date(withTs[withTs.length - 1].ts).getUTCFullYear(), new Date(withTs[withTs.length - 1].ts).getUTCMonth(), new Date(withTs[withTs.length - 1].ts).getUTCDate()) - Date.UTC(new Date(withTs[0].ts).getUTCFullYear(), new Date(withTs[0].ts).getUTCMonth(), new Date(withTs[0].ts).getUTCDate())) / 86400000) + 1)
    : 1;

  const gaps = messages.map((m) => m.gapFromPrev).filter((x) => x !== null && x > 0);
  const sortedGaps = [...gaps].sort((a, b) => b - a);
  const realtime = messages.filter((m) => m.gapFromPrev !== null && m.gapFromPrev <= 5 / 60).length;

  const findings = [];
  const activeShare = share(days.size, spanDays);
  findings.push({
    text: `${days.size} يوم فيه كلام من ${spanDays} يوم (${Math.round(activeShare * 100)}٪)، بمتوسط ${round(mean(dayCounts), 1)} رسالة في اليوم النشط.`,
    confidence: 0.7,
  });
  if (sortedGaps.length && sortedGaps[0] > 24 * 7) {
    findings.push({ text: `أطول سكوت ${round(sortedGaps[0] / 24, 1)} يوم.`, confidence: 0.6 });
  }

  return {
    key: 'engagement',
    name: 'مستوى المشاركة',
    metrics: {
      activeDays: days.size,
      spanDays,
      activeShare,
      messagesPerActiveDay: round(mean(dayCounts), 1),
      messagesPerDay: round(messages.length / spanDays, 1),
      sessions: sessions.length,
      messagesPerSession: round(mean(sessions.map((s) => s.count)), 1),
      medianSessionMessages: median(sessions.map((s) => s.count)),
      longestSilenceHours: sortedGaps.length ? round(sortedGaps[0], 1) : null,
      realtimeShare: share(realtime, messages.length),
      burstiness: round(cv(dayCounts), 2),
    },
    findings,
  };
}
