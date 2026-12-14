// The engine's public entry point.
//
//   import { analyze } from './engine/index.js'
//   analyze([{ author, text, time }])  ->  one report
//
// Everything is local: no network, no keys, runs in the browser and in Node.

import { analyzeConversation } from './conversation.js';
import { partyProfiles } from './parties.js';
import { relationshipFindings } from './relationship.js';
import { classifyMessage } from './classify.js';
import { COUNTS, summary, validate } from './taxonomy/index.js';
import { CUE_COUNT, COVERED_LABELS } from './lexicon.js';

export { analyzeConversation } from './conversation.js';
export { partyProfiles } from './parties.js';
export { relationshipFindings } from './relationship.js';
export { classifyMessage, explainLabel } from './classify.js';
export { normalizeMessage, normalizeText } from './normalize.js';
export { COUNTS, summary, validate } from './taxonomy/index.js';
export { CUE_COUNT, COVERED_LABELS } from './lexicon.js';

export function engineInfo() {
  return {
    taxonomy: COUNTS,
    cues: CUE_COUNT,
    labelsWithCues: COVERED_LABELS.size,
    validation: validate(),
  };
}

export function analyze(messages) {
  const conversation = analyzeConversation(messages);
  const parties = partyProfiles(conversation);
  const relationship = relationshipFindings(conversation, parties);
  return {
    taxonomy: COUNTS,
    conversation,
    parties,
    relationship,
    summary: {
      messages: conversation.meta.messageCount,
      parties: conversation.meta.parties,
      days: conversation.meta.days,
      labeledShare: conversation.meta.labeledShare,
      topFindings: relationship.slice(0, 5).map((f) => ({ title: f.title, detail: f.detail, confidence: f.confidence })),
    },
  };
}

export { classifyMessage as classify };
