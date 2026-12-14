// The problem: the one thing this conversation is actually stuck on.
//
// It is chosen from messages that carry complaint/reproach/conflict signals and
// land on a real topic, so the answer is a quote with a reason, not a guess.

import { classifyCause } from './cause.js';

const COMPLAINT_PREFIXES = ['conflict.', 'reproach.', 'pressure.', 'boundaries.', 'emotion.disappointment', 'emotion.anger'];

function isComplaint(label) {
  return COMPLAINT_PREFIXES.some((p) => label.id.startsWith(p));
}

export function findProblem(messages, topics) {
  const topicWords = new Set(topics.slice(0, 4).flatMap((t) => t.cues || []));
  const candidates = [];
  for (const m of messages) {
    const complaint = m.labels.filter(isComplaint);
    if (!complaint.length) continue;
    const strength = complaint.reduce((a, l) => a + l.confidence, 0) / complaint.length;
    const topicHit = [...topicWords].some((cue) => String(m.text).includes(cue)) ? 0.15 : 0;
    candidates.push({
      index: m.index,
      author: m.author,
      text: m.text,
      score: strength + topicHit,
      labels: complaint.slice(0, 3).map((l) => l.name),
    });
  }
  if (!candidates.length) {
    return {
      found: false,
      text: 'مفيش مشكلة واضحة في المحادثة دي.',
      confidence: 0,
      cause: { id: null, name: 'مش محدد', confidence: 0, evidence: [] },
      evidence: [],
    };
  }
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  const repeated = candidates.filter((c) => c.labels.some((l) => top.labels.includes(l)));
  const cause = classifyCause(candidates.slice(0, 5).map((c) => ({ index: c.index, text: c.text })));
  const confidence = Number(Math.min(0.9, 0.4 + Math.min(0.35, repeated.length * 0.08) + top.score * 0.2).toFixed(2));
  return {
    found: true,
    text: `المشكلة الأساسية: «${top.text}» — ${top.author}.`,
    cause,
    signals: top.labels,
    summary: cause.id ? `السبب: ${cause.name} — الإشارات: ${top.labels.join(' + ')}` : `الإشارات: ${top.labels.join(' + ')}`,
    confidence,
    evidence: candidates.slice(0, 4).map((c) => ({ index: c.index, author: c.author, text: c.text, labels: c.labels })),
    repeated: repeated.length,
  };
}
