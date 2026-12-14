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
  const relationship = relationshipFindings(conversation, parties);

  return {
    meta: {
      ...conversation.meta,
      taxonomyLabels: COUNTS.l3,
      generatedAt: new Date().toISOString(),
    },
    summary,
    topics,
    tones,
    problem,
    intent,
    relationship,
    messages: conversation.messages,
    conversation,
  };
}
