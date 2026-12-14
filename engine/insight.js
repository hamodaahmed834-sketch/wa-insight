// The public API for this project.
//
//   import { analyzeChat } from './engine/insight.js'
//   analyzeChat([{ author, text, time }])
//   -> { summary, topics, tones, problem, intent, messages, meta }
//
// Everything runs locally: no server, no keys, no network.

import { analyzeConversation } from './conversation.js';
import { partyProfiles } from './parties.js';
import { relationshipFindings } from './relationship.js';
import { detectTopics } from './topics.js';
import { conversationIntent } from './intent.js';
import { findProblem } from './problem.js';
import { toneFor } from './tone.js';
import { summarize } from './summary.js';
import { COUNTS } from './taxonomy/index.js';
import { tokenize, containsPhrase, preparePhrase } from './words.js';

const BUSINESS_CUES = ['سعر', 'فاتورة', 'شحن', 'التوصيل', 'طلبية', 'الطلب', 'استرجاع', 'ضمان', 'خصم', 'المنتج', 'البضاعة', 'عميل', 'اوردر', 'الكمية', 'متوفر'].map((p) => ({ phrase: p, tokens: preparePhrase(p) }));
const PERSONAL_CUES = ['وحشتني', 'بحبك', 'زعلان', 'مشتاق', 'خطوبة', 'جواز', 'صحاب', 'بابا', 'ماما', 'خروجة', 'مشاعر', 'قلبي', 'حبيبي'].map((p) => ({ phrase: p, tokens: preparePhrase(p) }));

function chatType(messages) {
  let business = 0;
  let personal = 0;
  for (const m of messages) {
    const tokens = tokenize(m.text);
    if (BUSINESS_CUES.some((c) => containsPhrase(tokens, c.tokens))) business++;
    if (PERSONAL_CUES.some((c) => containsPhrase(tokens, c.tokens))) personal++;
  }
  const total = business + personal;
  const type = total === 0 ? 'غير واضح' : business > personal * 1.5 ? 'عمل' : personal > business * 1.5 ? 'شخصي' : 'مختلط';
  return { type, business, personal, confidence: total === 0 ? 0 : Number(Math.min(0.9, 0.4 + (Math.abs(business - personal) / total) * 0.5).toFixed(2)) };
}

export { detectTopics } from './topics.js';
export { conversationIntent, scoreMessageIntent } from './intent.js';
export { findProblem } from './problem.js';
export { toneFor } from './tone.js';
export { summarize } from './summary.js';
export { analyzeConversation } from './conversation.js';
export { partyProfiles } from './parties.js';

export function analyzeChat(messages) {
  const conversation = analyzeConversation(messages);
  const parties = partyProfiles(conversation);
  const topics = detectTopics(conversation.messages);
  const intent = conversationIntent(conversation.messages);
  const problem = findProblem(conversation.messages, topics);
  const tones = parties.map((p) => toneFor(p));
  const summary = summarize(conversation.messages, topics, problem, intent);
  const kind = chatType(conversation.messages);
  const relationship = relationshipFindings(conversation, parties);

  return {
    meta: {
      ...conversation.meta,
      taxonomyLabels: COUNTS.l3,
      generatedAt: new Date().toISOString(),
    },
    summary,
    chatType: kind,
    topics,
    tones,
    problem,
    intent,
    relationship,
    messages: conversation.messages,
    conversation,
  };
}
