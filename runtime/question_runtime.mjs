// Learned question detector: separate output, never a mood.
// Trained on subword features over the corpus; threshold 0.95 chosen on an internal slice.
// A question is not a feeling, so this returns its own tag and never feeds the tone reading.
import { tokenize, subwordTokens } from "./wa-engine-runtime.mjs";

export const DEFAULT_THRESHOLD = 0.95;

export function questionProbability(model, text) {
  const toks = subwordTokens(tokenize(text).match);
  const scores = model.prior.slice();
  const seen = new Set();
  for (const t of toks) {
    if (seen.has(t)) continue;
    const row = model.tokens[t];
    if (!row) continue;
    seen.add(t);
    for (let i = 0; i < scores.length; i++) scores[i] += row[i];
  }
  const m = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - m));
  const z = exps.reduce((a, b) => a + b, 0) || 1;
  const qi = model.classes.indexOf("q");
  return exps[qi] / z;
}

export function isQuestion(model, text, threshold = DEFAULT_THRESHOLD) {
  return questionProbability(model, text) >= threshold;
}
