// The report: twelve engines, one pass over the messages, in seconds.
//
// Everything is deterministic. The same export always produces the same report,
// and every number carries the messages behind it so it can be checked.

import { enrich, partiesOf } from './features.js';
import { run as initiation } from './initiation.js';
import { run as response } from './response.js';
import { run as reciprocity } from './reciprocity.js';
import { run as emotional } from './emotional.js';
import { run as conflict } from './conflict.js';
import { run as reconciliation } from './reconciliation.js';
import { run as engagement } from './engagement.js';
import { run as consistency } from './consistency.js';
import { run as changes } from './changes.js';
import { run as context } from './context.js';
import { run as personality } from './personality.js';
import { run as dynamics } from './dynamics.js';
import { SESSION_GAP_HOURS } from './initiation.js';

export function analyzeRelationship(rawMessages) {
  const started = Date.now();
  const messages = enrich(rawMessages);
  const parties = partiesOf(messages);

  const ctx = { messages, parties, sessions: [], initiation: null, conflict: null };

  // sessions are needed by three engines, so they are built once
  let current = null;
  for (const m of messages) {
    const isStart = current === null || (m.gapFromPrev !== null && m.gapFromPrev >= SESSION_GAP_HOURS);
    if (isStart) {
      current = { startedBy: m.author, startIndex: m.index, endIndex: m.index, startTs: m.ts, count: 0 };
      ctx.sessions.push(current);
    }
    current.endIndex = m.index;
    current.count++;
  }

  const engines = [];
  const push = (result) => {
    engines.push(result);
    ctx[result.key] = result;
  };

  push(initiation(ctx));
  push(response(ctx));
  push(reciprocity(ctx));
  push(emotional(ctx));
  push(conflict(ctx));
  push(reconciliation(ctx));
  push(engagement(ctx));
  push(consistency(ctx));
  push(changes(ctx));
  push(context(ctx));
  push(personality(ctx));
  push(dynamics(ctx));

  const findings = engines
    .flatMap((e) => e.findings.map((f) => ({ engine: e.name, key: e.key, ...f })))
    .sort((a, b) => (b.confidence || 0) - (a.confidence || 0));

  return {
    meta: {
      messages: messages.length,
      parties,
      first: messages[0]?.time || null,
      last: messages[messages.length - 1]?.time || null,
      spanDays: messages.length
        ? Math.max(1, Math.round((messages[messages.length - 1].ts - messages[0].ts) / 86400000) + 1)
        : 0,
      engines: engines.length,
      computedInMs: Date.now() - started,
      method: 'إحصاء ولغويات على الرسايل — مفيش نموذج لغوي في المسار',
    },
    index: ctx.dynamics.metrics.index,
    components: ctx.dynamics.metrics.components,
    engines,
    findings,
    messages: messages.map((m) => ({
      index: m.index,
      author: m.author,
      text: m.text,
      time: m.time,
      flags: {
        question: m.isQuestion,
        conflict: m.conflict,
        reproach: m.reproach,
        apology: m.apology,
        warmth: m.warmth || m.affection,
        laugh: m.isLaugh,
      },
    })),
  };
}
