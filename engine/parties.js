// One profile per party, built only from what the messages show.

import { COUNTS } from './taxonomy/index.js';

function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

const GROUPS = {
  warm: ['warmth.', 'support.', 'longing.', 'flirt.'],
  conflict: ['conflict.', 'pressure.'],
  reproach: ['reproach.'],
  repair: ['repair.'],
  cold: ['coldness.'],
  humor: ['humor.'],
  logistics: ['logistics.', 'request.', 'initiative.'],
};

export function partyProfiles(analysis) {
  const out = [];
  for (const party of analysis.meta.parties) {
    const mine = analysis.messages.filter((m) => m.author === party);
    if (!mine.length) continue;

    const labelCounts = new Map();
    for (const m of mine) for (const l of m.labels) labelCounts.set(l.id, (labelCounts.get(l.id) || 0) + 1);
    const top = [...labelCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

    const share = (prefixes) =>
      Number(
        (
          mine.filter((m) => m.labels.some((l) => prefixes.some((p) => l.id.startsWith(p)))).length /
          mine.length
        ).toFixed(3),
      );

    const lengths = mine.map((m) => (m.text || '').trim().length);
    const gaps = mine.map((m) => m.ctxHoursSinceOtherMessage ?? null).filter((x) => x !== null);
    const questions = mine.filter((m) => /[?؟]/.test(m.text || '')).length;

    out.push({
      name: party,
      messages: mine.length,
      share: Number((mine.length / analysis.meta.messageCount).toFixed(3)),
      avgLength: Math.round(lengths.reduce((a, b) => a + b, 0) / mine.length),
      medianReplyHours: median(gaps),
      questionShare: Number((questions / mine.length).toFixed(3)),
      starts: analysis.initiative.starts[party] || 0,
      rates: {
        warm: share(GROUPS.warm),
        conflict: share(GROUPS.conflict),
        reproach: share(GROUPS.reproach),
        repair: share(GROUPS.repair),
        cold: share(GROUPS.cold),
        humor: share(GROUPS.humor),
        logistics: share(GROUPS.logistics),
      },
      topLabels: top.map(([id, n]) => ({ id, n })),
    });
  }
  return out;
}

export { COUNTS };
