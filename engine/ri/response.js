// 2. Response Analysis — how fast, and how often, each party answers.
//
// Latency is measured only when a reply follows the other party within 24 hours.
// A message that never gets an answer counts as unanswered, not as a slow reply:
// mixing the two would hide ignoring behind an average.

import { median, percentile, round, share } from './stats.js';

const REPLY_WINDOW_HOURS = 24;

export function run(ctx) {
  const { messages, parties } = ctx;
  const stats = Object.fromEntries(
    parties.map((p) => [p, { replies: [], received: 0, answered: 0, answersAfterQuestion: 0, questionsReceived: 0, replyWords: [], startWords: [] }]),
  );

  for (let i = 1; i < messages.length; i++) {
    const m = messages[i];
    const prev = messages[i - 1];
    if (prev.author === m.author) continue;
    const s = stats[m.author];
    if (!s) continue;
    if (m.gapFromPrev !== null && m.gapFromPrev <= REPLY_WINDOW_HOURS) {
      s.replies.push(m.gapFromPrev);
      s.answered++;
      s.replyWords.push(m.words);
      if (prev.isQuestion) {
        s.questionsReceived++;
        if (!m.isBackchannel) s.answersAfterQuestion++;
      }
    }
  }

  // messages received that never got a reply inside the window
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const next = messages[i + 1];
    const answered = next && next.author !== m.author && next.gapFromPrev !== null && next.gapFromPrev <= REPLY_WINDOW_HOURS;
    if (!answered && stats[m.author]) stats[m.author].received++;
  }

  const out = {};
  const findings = [];
  for (const p of parties) {
    const s = stats[p];
    out[p] = {
      medianHours: round(median(s.replies), 2),
      p90Hours: round(percentile(s.replies, 90), 2),
      within5min: share(s.replies.filter((x) => x <= 5 / 60).length, s.replies.length),
      within1h: share(s.replies.filter((x) => x <= 1).length, s.replies.length),
      answerRate: share(s.answered, s.answered + s.received),
      questionAnswerRate: share(s.answersAfterQuestion, s.questionsReceived),
      avgReplyWords: round(median(s.replyWords), 1),
      replies: s.replies.length,
    };
  }

  const [a, b] = parties;
  const dur = (h) => (h === null ? '—' : h < 1 ? `${Math.round(h * 60)} دقيقة` : `${h} ساعة`);
  if (b && out[a].medianHours !== null && out[b].medianHours !== null) {
    const faster = out[a].medianHours <= out[b].medianHours ? a : b;
    const slower = faster === a ? b : a;
    findings.push({
      text: `${faster} بيرد أسرع: الوسيط ${dur(out[faster].medianHours)} مقابل ${dur(out[slower].medianHours)} لـ${slower}.`,
      confidence: round(Math.min(0.9, 0.45 + (out[faster].replies + out[slower].replies) / 400), 2),
    });
    if (out[slower].answerRate !== null && out[slower].answerRate < 0.6) {
      findings.push({
        text: `${slower} بيسيب ${Math.round((1 - out[slower].answerRate) * 100)}٪ من الرسايل من غير رد خلال ٢٤ ساعة.`,
        confidence: round(Math.min(0.85, 0.4 + out[slower].received / 100), 2),
      });
    }
  }

  return { key: 'response', name: 'سرعة وطبيعة الردود', metrics: out, findings };
}
