// How sure the engine is allowed to be.
//
// A label that fired from one weak cue on one message is not the same as a
// finding built from forty messages. Confidence here is deliberately
// conservative: rule-only labels cap below 1, and small samples cap harder.

export const CAP_RULES = 0.93;
export const CAP_SMALL_SAMPLE = 0.6;

// samples: how many messages support the finding
// strength: 0..1 how strong the pattern is (balance gap, rate difference, ...)
export function confidenceFromEvidence(samples, strength = 0.5) {
  const s = Math.max(0, Math.min(1, Number(strength) || 0));
  const saturate = 1 - Math.exp(-Math.max(0, samples) / 6);
  let conf = 0.35 * s + 0.65 * saturate * (0.5 + 0.5 * s);
  if (samples < 3) conf = Math.min(conf, CAP_SMALL_SAMPLE);
  return Number(Math.min(CAP_RULES, Math.max(0.05, conf)).toFixed(3));
}

export function bucket(conf) {
  if (conf >= 0.75) return { key: 'high', ar: 'قوي' };
  if (conf >= 0.5) return { key: 'medium', ar: 'متوسط' };
  return { key: 'low', ar: 'ضعيف' };
}

// Merge the rule engine's labels with a model's suggestions. Agreement raises
// confidence; disagreement keeps both, because a mixed message is a real thing.
export function mergeModelLabels(ruleLabels, modelLabels) {
  const byId = new Map();
  for (const l of ruleLabels) {
    byId.set(l.id, { ...l, sources: ['rules'], confidence: l.confidence });
  }
  for (const l of modelLabels) {
    const existing = byId.get(l.id);
    if (existing) {
      existing.sources.push('model');
      existing.modelConfidence = l.confidence;
      // agreement: two independent signals, take the higher one up a notch
      existing.confidence = Number(Math.min(CAP_RULES, existing.confidence + 0.12).toFixed(3));
      existing.evidence = existing.evidence.concat(l.why ? [{ reason: l.why, weight: l.confidence, source: 'model' }] : []);
    } else {
      byId.set(l.id, {
        id: l.id,
        name: l.name || l.id,
        confidence: Number(Math.min(0.85, l.confidence).toFixed(3)),
        evidence: l.why ? [{ reason: l.why, weight: l.confidence, source: 'model' }] : [],
        sources: ['model'],
      });
    }
  }
  return [...byId.values()].sort((a, b) => b.confidence - a.confidence);
}
