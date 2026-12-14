// Building the training set from real chats.
//
// There are no human labels here, and pretending otherwise would be dishonest.
// The labels come from the rule engine's own flags (question, reproach,
// conflict, apology, warmth, laugh). So the model learns to *generalise* the
// hand-written lists: it is scored on chats it never saw, which measures whether
// it recognises the same functions through words the lists do not contain.

import { featuresOf } from '../ri/features.js';
import { featurize, LABELS } from './model.js';

export function buildRows(messages) {
  const rows = [];
  for (const m of messages) {
    const text = String(m.text || '');
    if (!text.trim()) continue;
    const f = featuresOf(text);
    rows.push({
      text,
      author: m.author,
      time: m.time,
      feats: featurize(text),
      // "warmth" covers affection words too: "وحشتني" is warmth even though the
      // rule flag lives under affection
      labels: LABELS.map((l) => ((l === 'warmth' ? f.warmth || f.affection : f[l]) ? 1 : 0)),
    });
  }
  return rows;
}

// Conversation-level split: no chat contributes to both sides.
export function splitByChat(chats, trainShare = 0.8) {
  const rows = [];
  const cut = Math.max(1, Math.round(chats.length * trainShare));
  const train = [];
  const test = [];
  chats.forEach((chat, i) => {
    const built = buildRows(chat.messages);
    (i < cut ? train : test).push(...built);
  });
  rows.push(...train, ...test);
  return { train, test, rows };
}

export function positiveRates(rows) {
  const counts = LABELS.map(() => 0);
  for (const r of rows) r.labels.forEach((y, i) => (counts[i] += y));
  return Object.fromEntries(LABELS.map((l, i) => [l, Number((counts[i] / Math.max(1, rows.length)).toFixed(3))]));
}
