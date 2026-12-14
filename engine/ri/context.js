// 10. Context Analysis — is the message read as part of a conversation.
//
// Every message is placed in its turn: does it answer the previous message, how
// fast, does it pick up the same words, does it end the thread. The output is
// about the shape of the dialogue, not the content of any one line.

import { mean, median, round, share } from './stats.js';

const CONTENT_STOP = new Set(['في', 'من', 'على', 'عن', 'انا', 'انت', 'هو', 'هي', 'ده', 'دي', 'مش', 'بس', 'كل', 'لو', 'كان', 'ايه', 'ليه', 'فين', 'امتى', 'ازاي', 'عشان', 'يعني', 'ماشي', 'تمام', 'خلاص']);

function contentTokens(m) {
  return m.tokens.filter((t) => t.length > 2 && !CONTENT_STOP.has(t));
}

export function run(ctx) {
  const { messages } = ctx;
  let directReplies = 0;
  let questionAnswers = 0;
  let questionsAsked = 0;
  let backchannels = 0;
  const overlaps = [];
  const turns = [];
  let turnLength = 1;

  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.isBackchannel) backchannels++;
    if (m.isQuestion) questionsAsked++;
    if (i === 0) continue;
    const prev = messages[i - 1];
    if (m.gapFromPrev !== null && m.gapFromPrev <= 5 / 60) directReplies++;
    if (prev.isQuestion && prev.author !== m.author) questionAnswers++;
    const a = new Set(contentTokens(prev));
    const b = contentTokens(m);
    if (a.size && b.length) {
      const hit = b.filter((t) => a.has(t)).length;
      overlaps.push(hit / Math.max(a.size, b.length));
    }
    if (m.sameAuthorAsPrev) turnLength++;
    else {
      turns.push(turnLength);
      turnLength = 1;
    }
  }
  turns.push(turnLength);

  const findings = [];
  findings.push({
    text: `${Math.round(share(directReplies, messages.length - 1) * 100)}٪ من الرسايل بترد خلال ٥ دقايق، و${Math.round(share(questionAnswers, Math.max(1, questionsAsked)) * 100)}٪ من الأسئلة اتجاوبت.`,
    confidence: 0.7,
  });
  const unanswered = questionsAsked - questionAnswers;
  if (unanswered > 3) {
    findings.push({ text: `${unanswered} سؤال من غير إجابة في المحادثة.`, confidence: 0.6 });
  }

  return {
    key: 'context',
    name: 'فهم الرسالة في سياقها',
    metrics: {
      directReplyShare: share(directReplies, Math.max(1, messages.length - 1)),
      questionAnswerRate: share(questionAnswers, Math.max(1, questionsAsked)),
      questionsAsked,
      questionsUnanswered: Math.max(0, unanswered),
      backchannelShare: share(backchannels, messages.length),
      topicOverlapMedian: round(median(overlaps), 3),
      messagesPerTurn: round(mean(turns), 2),
      longestTurn: Math.max(...turns),
    },
    findings,
  };
}
