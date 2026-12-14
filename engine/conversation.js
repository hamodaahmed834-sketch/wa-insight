// Whole-conversation analysis: the parts a per-message classifier cannot see.
//
// Everything here is evidence-backed and probabilistic. Nothing claims to know
// what someone really feels; each finding names the messages that produced it.

import { buildTimeline, markEpisodes } from './context.js';
import { classifyMessage } from './classify.js';

const CONFLICT_PREFIXES = ['conflict.', 'reproach.', 'pressure.'];
const WARM_PREFIXES = ['warmth.', 'support.', 'longing.', 'flirt.'];

function hasPrefix(label, prefixes) {
  return prefixes.some((p) => label.id.startsWith(p));
}

function dayKey(time) {
  if (!time) return 'غير محدد';
  const t = Date.parse(time);
  if (!Number.isFinite(t)) return 'غير محدد';
  return new Date(t).toISOString().slice(0, 10);
}

export function analyzeConversation(rawMessages) {
  const { messages, parties } = buildTimeline(rawMessages);

  // pass 1: classify with timing context only
  for (const m of messages) m.result = classifyMessage(m.norm, m.ctx);

  // pass 2: episodes, then re-classify with episode knowledge
  markEpisodes(messages, (m) => m.result.labels.some((l) => hasPrefix(l, ['conflict.', 'reproach.'])));
  for (const m of messages) m.result = classifyMessage(m.norm, m.ctx);

  const perDay = new Map();
  for (const m of messages) {
    const key = dayKey(m.time);
    const day = perDay.get(key) || { day: key, count: 0, warm: 0, conflict: 0, reproach: 0, repair: 0, neutral: 0 };
    day.count++;
    if (m.result.labels.some((l) => hasPrefix(l, WARM_PREFIXES))) day.warm++;
    if (m.result.labels.some((l) => hasPrefix(l, CONFLICT_PREFIXES))) day.conflict++;
    if (m.result.labels.some((l) => l.id.startsWith('reproach.'))) day.reproach++;
    if (m.result.labels.some((l) => l.id.startsWith('repair.'))) day.repair++;
    if (m.result.empty) day.neutral++;
    perDay.set(key, day);
  }
  const timeline = [...perDay.values()].sort((a, b) => a.day.localeCompare(b.day));

  const episodes = [];
  let current = null;
  for (const m of messages) {
    const conflict = m.result.labels.some((l) => l.id.startsWith('conflict.') || l.id.startsWith('reproach.'));
    const repair = m.result.labels.some((l) => l.id.startsWith('repair.'));
    if (conflict && !current) current = { type: 'conflict', from: m.index, to: m.index, parties: new Set([m.author]) };
    else if (conflict && current) current.to = m.index;
    if (repair && current) {
      current.repairedAt = m.index;
      current.type = 'conflict-repaired';
      episodes.push(current);
      current = null;
    }
    if (current && m.index - current.from > 40) {
      episodes.push(current);
      current = null;
    }
  }
  if (current) episodes.push(current);

  const totalMessages = messages.length || 1;
  const labeled = messages.filter((m) => m.result.labels.length > 0);
  const sensitiveCount = messages.filter((m) => m.result.sensitive.length > 0).length;

  // initiative: who starts a stretch of conversation (first message after 3h+)
  const starts = new Map(parties.map((p) => [p, 0]));
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const gap = m.ctx.hoursSinceOtherMessage;
    if (i === 0 || (Number.isFinite(gap) && gap >= 3)) starts.set(m.author, (starts.get(m.author) || 0) + 1);
  }

  const counts = new Map(parties.map((p) => [p, 0]));
  for (const m of messages) counts.set(m.author, (counts.get(m.author) || 0) + 1);

  const toneShifts = [];
  for (let i = 1; i < timeline.length; i++) {
    const prev = timeline[i - 1];
    const cur = timeline[i];
    const warmDelta = (cur.warm / Math.max(1, cur.count)) - (prev.warm / Math.max(1, prev.count));
    const conflictDelta = (cur.conflict / Math.max(1, cur.count)) - (prev.conflict / Math.max(1, prev.count));
    if (Math.abs(warmDelta) > 0.35 || Math.abs(conflictDelta) > 0.35) {
      toneShifts.push({
        day: cur.day,
        direction: warmDelta > 0 ? 'أدفأ' : conflictDelta > 0 ? 'أشد' : 'أبرد',
        warmDelta: Number(warmDelta.toFixed(2)),
        conflictDelta: Number(conflictDelta.toFixed(2)),
      });
    }
  }

  return {
    meta: {
      messageCount: messages.length,
      parties,
      first: messages[0] ? messages[0].time : null,
      last: messages[messages.length - 1] ? messages[messages.length - 1].time : null,
      days: timeline.length,
      labeledShare: Number((labeled.length / totalMessages).toFixed(3)),
    },
    messages: messages.map((m) => ({
      index: m.index,
      author: m.author,
      text: m.text,
      time: m.time,
      labels: m.result.labels,
      hierarchy: m.result.hierarchy,
      sensitive: m.result.sensitive.map((l) => l.id),
      ctxHoursSinceOtherMessage: m.ctx.hoursSinceOtherMessage,
      ctxUnansweredOwn: m.ctx.unansweredOwnMessages,
    })),
    timeline,
    episodes: episodes.map((e) => ({
      type: e.type,
      from: e.from,
      to: e.to,
      repairedAt: e.repairedAt ?? null,
      parties: [...e.parties],
    })),
    initiative: {
      starts: Object.fromEntries(starts),
      counts: Object.fromEntries(counts),
    },
    toneShifts: toneShifts.slice(0, 8),
    sensitiveCount,
    counts: { totalMessages, labeled: labeled.length, sensitive: sensitiveCount },
  };
}
