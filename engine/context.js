// Turns a parsed chat into a timeline with the context each message needs.
//
// A sentence is not a message: "ماشي" after "وحشتني" is agreement, and the same
// "ماشي" after three ignored messages is punishment. Every message therefore
// carries a window of up to 10 messages before and 10 after, plus the timing
// facts the classifier uses.

import { normalizeMessage } from './normalize.js';

export const WINDOW = 10;

function hoursBetween(a, b) {
  if (!a || !b) return null;
  const t1 = Date.parse(a);
  const t2 = Date.parse(b);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
  return Math.abs(t2 - t1) / 3600000;
}

export function buildTimeline(rawMessages) {
  const messages = rawMessages
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .map((m, i) => ({
      index: i,
      author: String(m.author || 'غير معروف'),
      text: m.text,
      time: m.time || null,
      norm: normalizeMessage(m.text),
    }));

  const parties = [];
  for (const m of messages) if (!parties.includes(m.author)) parties.push(m.author);

  const lastTimeByAuthor = new Map();
  const streak = { author: null, count: 0 };

  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const before = messages.slice(Math.max(0, i - WINDOW), i);
    const after = messages.slice(i + 1, i + 1 + WINDOW);

    const prevFromOther = [...before].reverse().find((x) => x.author !== m.author);
    const hoursSinceOtherMessage = prevFromOther ? hoursBetween(prevFromOther.time, m.time) : null;
    const hoursSinceSameAuthor = lastTimeByAuthor.has(m.author)
      ? hoursBetween(lastTimeByAuthor.get(m.author), m.time)
      : null;

    // how long the other party has been quiet before this message
    const otherPartySilentHours = prevFromOther ? hoursBetween(prevFromOther.time, m.time) : 0;

    // consecutive messages by this author with no reply in between
    let unansweredOwnMessages = 0;
    for (let j = i - 1; j >= 0; j--) {
      if (messages[j].author === m.author) unansweredOwnMessages++;
      else break;
    }

    const previousWasQuestion = Boolean(prevFromOther && prevFromOther.norm.isQuestion);
    const repliesToQuestion = prevFromOther
      ? !/^(ماشي|تمام|اوك|اوكيه|اه|ايوه|لأ|لا|هههه+)$/.test(m.norm.text)
      : null;

    m.ctx = {
      hoursSinceOtherMessage,
      hoursSinceSameAuthor,
      otherPartySilentHours,
      unansweredOwnMessages,
      previousWasQuestion,
      repliesToQuestion,
      inConflictEpisode: false,
      afterConflict: false,
      before: before.map((x) => ({ author: x.author, text: x.text, time: x.time })),
      after: after.map((x) => ({ author: x.author, text: x.text, time: x.time })),
      parties,
    };

    lastTimeByAuthor.set(m.author, m.time);
    if (streak.author === m.author) streak.count++;
    else {
      streak.author = m.author;
      streak.count = 1;
    }
    m.streak = streak.count;
  }

  return { messages, parties };
}

// Marks the stretches where conflict is open, so the classifier can tell a
// bitter remark inside a fight from the same words in a calm chat.
export function markEpisodes(messages, isConflict) {
  for (let i = 0; i < messages.length; i++) {
    const windowStart = Math.max(0, i - 6);
    const openConflict = messages.slice(windowStart, i).some((m) => isConflict(m));
    const repaired = messages
      .slice(windowStart, i)
      .some((m) => m.result && m.result.labels.some((l) => l.id.startsWith('repair.')));
    messages[i].ctx.inConflictEpisode = openConflict && !repaired;
    messages[i].ctx.afterConflict = repaired;
  }
  return messages;
}
