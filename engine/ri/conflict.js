// 5. Conflict Detection — where the fights are, how long, and what starts them.
//
// A conflict episode is a run of messages in which conflict or reproach signals
// appear with no gap longer than 8 messages between them. Episodes are counted,
// timed, and attributed; the words that opened them are kept as triggers.

import { round, share } from './stats.js';

const EPISODE_GAP = 8;

export function run(ctx) {
  const { messages, parties } = ctx;
  const episodes = [];
  let current = null;

  for (const m of messages) {
    const hot = m.conflict || m.reproach;
    if (hot) {
      if (!current) {
        current = { from: m.index, to: m.index, startTs: m.ts, endTs: m.ts, messages: 1, intensity: 0, authors: new Set([m.author]), openerWords: String(m.text || '').trim().split(/\s+/).filter(Boolean).length, trigger: triggerOf(m) };
      } else {
        current.to = m.index;
        current.endTs = m.ts;
        current.messages++;
        current.authors.add(m.author);
      }
      if (m.conflict) current.intensity += 2;
      else current.intensity += 1;
    } else if (current && m.index - current.to > EPISODE_GAP) {
      episodes.push(current);
      current = null;
    }
  }
  if (current) episodes.push(current);

  const perParty = Object.fromEntries(parties.map((p) => [p, 0]));
  for (const e of episodes) for (const a of e.authors) perParty[a] = (perParty[a] || 0) + 1;

  const durations = episodes
    .filter((e) => e.startTs !== null && e.endTs !== null)
    .map((e) => (e.endTs - e.startTs) / 3600000);

  const findings = [];
  if (episodes.length) {
    const worst = [...episodes].sort((x, y) => y.intensity - x.intensity)[0];
    findings.push({
      text: `${episodes.length} موقف خلاف في ${messages.length} رسالة (${round((episodes.length / messages.length) * 100, 2)} لكل ١٠٠ رسالة). أشدها عند الرسالة ${worst.from + 1}${worst.trigger ? ` وبدأ بـ«${worst.trigger}»` : ' من غير كلمة مفتاحية واضحة'}.`,
      confidence: round(Math.min(0.9, 0.45 + episodes.length / 30), 2),
    });
    const topTrigger = mostCommon(episodes.map((e) => e.trigger).filter(Boolean));
    if (topTrigger) findings.push({ text: `أكتر حاجة بتفتح خلاف: ${topTrigger.name} (${topTrigger.count} مرات).`, confidence: 0.55 });
  } else {
    findings.push({ text: 'مفيش مواقف خلاف واضحة في المحادثة دي.', confidence: 0.5 });
  }

  return {
    key: 'conflict',
    name: 'اكتشاف الخلافات',
    metrics: {
      episodes: episodes.length,
      per100: round((episodes.length / Math.max(1, messages.length)) * 100, 2),
      medianHours: durations.length ? round(durations.sort((a, b) => a - b)[Math.floor(durations.length / 2)], 2) : null,
      byParty: perParty,
      list: episodes.slice(0, 20).map((e) => ({
        from: e.from,
        to: e.to,
        messages: e.messages,
        intensity: e.intensity,
        hours: e.startTs !== null && e.endTs !== null ? round((e.endTs - e.startTs) / 3600000, 2) : null,
        trigger: e.trigger,
        parties: [...e.authors],
      })),
    },
    findings,
    episodes,
  };
}

const TRIGGERS = [
  { id: 'ignoring', name: 'التجاهل وقلة الرد', cues: ['مفيش رد', 'بتتجاهلني', 'مردش', 'مستني'] },
  { id: 'promise', name: 'وعود ما اتحققتش', cues: ['وعدتني', 'قلت هتعمل'] },
  { id: 'repeat', name: 'تكرار نفس الموقف', cues: ['كل مرة', 'نفس الحكاية'] },
  { id: 'respect', name: 'قلة احترام', cues: ['مش محترم', 'قلة احترام', 'اسكت'] },
  { id: 'trust', name: 'شك وثقة', cues: ['بتكدب', 'كداب', 'بتخوني', 'بشك فيك'] },
  { id: 'jealousy', name: 'غيرة', cues: ['بتكلم مين', 'مين دي', 'غيران'] },
  { id: 'hurt', name: 'كلام جرح', cues: ['وجعني', 'بتزعلني', 'جرحتني'] },
  { id: 'pressure', name: 'ضغط وإلحاح', cues: ['عشان خاطري', 'لو بتحبني', 'لازم'] },
];

export function triggerOf(message) {
  const text = String(message.text || '');
  const hit = TRIGGERS.find((t) => t.cues.some((c) => text.includes(c)));
  return hit ? hit.name : null;
}

function mostCommon(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? { name: top[0], count: top[1] } : null;
}
