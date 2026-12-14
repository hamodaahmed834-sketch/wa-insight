// 6. Reconciliation — what happens after a fight.
//
// For every conflict episode the engine looks ahead for an apology and measures
// how far it came, in messages and in hours, and who said it first. A fight
// that ends without an apology is counted as unresolved rather than assumed
// repaired by time.

import { median, round, share } from './stats.js';

const LOOKAHEAD = 40;

export function run(ctx) {
  const { messages } = ctx;
  const episodes = ctx.conflict.episodes || [];
  const repairs = [];

  for (const ep of episodes) {
    let apology = null;
    for (let i = ep.to + 1; i < Math.min(messages.length, ep.to + LOOKAHEAD); i++) {
      if (messages[i].apology) {
        apology = messages[i];
        break;
      }
    }
    repairs.push({
      from: ep.from,
      to: ep.to,
      resolved: Boolean(apology),
      latencyMessages: apology ? apology.index - ep.to : null,
      latencyHours:
        apology && apology.ts !== null && ep.endTs !== null ? round((apology.ts - ep.endTs) / 3600000, 2) : null,
      by: apology ? apology.author : null,
    });
  }

  const resolved = repairs.filter((r) => r.resolved);
  const byParty = {};
  for (const r of resolved) byParty[r.by] = (byParty[r.by] || 0) + 1;

  const findings = [];
  if (episodes.length) {
    findings.push({
      text: `${resolved.length} من ${episodes.length} خلاف اتحل باعتذار (${Math.round((resolved.length / episodes.length) * 100)}٪).`,
      confidence: round(Math.min(0.85, 0.4 + episodes.length / 20), 2),
    });
    if (resolved.length) {
      const top = Object.entries(byParty).sort((a, b) => b[1] - a[1])[0];
      const med = median(resolved.map((r) => r.latencyMessages).filter((x) => x !== null));
      findings.push({
        text: `${top[0]} بيعتذر الأول في ${top[1]} من ${resolved.length} مواقف، والاعتذار بييجي بعد ${med} رسالة في المتوسط.`,
        confidence: 0.65,
      });
    } else {
      findings.push({ text: 'مفيش اعتذار صريح بعد أي خلاف — الخلافات بتعدي بالسكوت.', confidence: 0.6 });
    }
  } else {
    findings.push({ text: 'مفيش خلافات تحتاج مصالحة.', confidence: 0.5 });
  }

  return {
    key: 'reconciliation',
    name: 'محاولات المصالحة',
    metrics: {
      episodes: episodes.length,
      resolved: resolved.length,
      resolutionRate: share(resolved.length, episodes.length),
      medianLatencyMessages: median(resolved.map((r) => r.latencyMessages).filter((x) => x !== null)),
      medianLatencyHours: median(resolved.map((r) => r.latencyHours).filter((x) => x !== null)),
      apologiesBy: byParty,
      list: repairs.slice(0, 20),
    },
    findings,
  };
}
