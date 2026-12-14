// Summary: what happened in this chat, in a few lines a person can read.
//
// Extractive on purpose. Every sentence in the summary is a message from the
// chat, so nothing is invented; the model layer can rewrite it later, and if it
// does, the original line stays attached.

function scoreMessage(m, topics) {
  const labelStrength = m.labels.reduce((a, l) => a + l.confidence, 0) / Math.max(1, m.labels.length);
  const topicHit = topics.some((t) => (t.cues || []).some((c) => String(m.text).includes(c))) ? 0.2 : 0;
  const lengthFit = Math.min(1, String(m.text).length / 60);
  const intentBonus = /[?؟]/.test(String(m.text)) ? 0.05 : 0;
  return 0.45 * labelStrength + topicHit + 0.2 * lengthFit + intentBonus;
}

export function summarize(messages, topics, problem, intent) {
  const scored = messages
    .map((m) => ({ m, score: scoreMessage(m, topics) }))
    .sort((a, b) => b.score - a.score);

  const picked = [];
  const seen = new Set();
  for (const { m } of scored) {
    if (picked.length >= 5) break;
    const key = String(m.text).slice(0, 40);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(m);
  }
  picked.sort((a, b) => a.index - b.index);

  const lines = [];
  const topTopics = topics.slice(0, 3).map((t) => t.name);
  if (topTopics.length) lines.push(`الموضوع: ${topTopics.join(' · ')}.`);
  if (problem && problem.found) lines.push(problem.text);
  lines.push(`النية الغالبة: ${intent.primary} (${Math.round(intent.share * 100)}٪ من الرسايل).`);

  return {
    headline: lines[0] || 'محادثة قصيرة من غير موضوع واضح.',
    lines,
    quotes: picked.map((m) => ({ index: m.index, author: m.author, text: m.text })),
    method: 'extractive: الرسايل اللي في الملخص موجودة بنصها في المحادثة',
  };
}
