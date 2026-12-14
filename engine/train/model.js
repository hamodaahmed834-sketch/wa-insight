// A small, inspectable learner: multi-label logistic regression over hashed
// word and character-ngram features.
//
// Why this shape:
//   - it trains in seconds on a phone, so training can run in the browser while
//     the person watches;
//   - the artifact is a flat list of numbers, so it can be read, diffed and
//     re-implemented in Kotlin without a framework;
//   - it is deterministic given the same rows and seed, so "trained on your
//     chats" can be reproduced.
//
// It is not an LLM and it is not pretending to be: it learns which words and
// letter sequences in *his* messages go with each of six message functions.

import { tokenize } from '../words.js';

export const LABELS = ['question', 'reproach', 'conflict', 'apology', 'warmth', 'laugh'];
export const BUCKETS = 8192;
export const FORMAT = 'wa-insight/model/1';

function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Hashed features: the word itself plus its 3-gram letters, so a word the model
// never saw still lands near words that look like it.
export function featurize(text) {
  const tokens = tokenize(text);
  const acc = new Map();
  for (const w of tokens) {
    const b = hash('w:' + w) % BUCKETS;
    acc.set(b, (acc.get(b) || 0) + 1);
    const padded = '#' + w + '#';
    for (let i = 0; i + 3 <= padded.length; i++) {
      const g = hash('c:' + padded.slice(i, i + 3)) % BUCKETS;
      acc.set(g, (acc.get(g) || 0) + 0.5);
    }
  }
  let norm = 0;
  for (const v of acc.values()) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  const out = [];
  for (const [b, v] of acc) out.push([b, v / norm]);
  return out;
}

export function createModel() {
  return {
    format: FORMAT,
    buckets: BUCKETS,
    labels: LABELS.slice(),
    weights: LABELS.map(() => new Float64Array(BUCKETS)),
    bias: LABELS.map(() => 0),
  };
}

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

export function predictRaw(model, feats) {
  const out = model.labels.map((_, li) => {
    let z = model.bias[li];
    const w = model.weights[li];
    for (const [b, v] of feats) z += w[b] * v;
    return sigmoid(z);
  });
  return out;
}

// One pass over the rows, returning the mean loss so the page can draw a real
// learning curve instead of a fake spinner.
// Rare labels need a heavier gradient or the model simply never predicts them:
// in this corpus reproach is 0.4% of messages, laugh 0.1%. The weight is
// sqrt(negatives/positives), capped, and it is stored in the artifact so the
// training stays reproducible.
export function classWeights(rows) {
  return LABELS.map((_, li) => {
    let pos = 0;
    for (const r of rows) pos += r.labels[li];
    const neg = rows.length - pos;
    if (!pos) return 1;
    return Number(Math.min(20, Math.sqrt(neg / pos)).toFixed(3));
  });
}

export function trainEpoch(model, rows, lr = 0.15, posWeights = null) {
  let loss = 0;
  for (const row of rows) {
    const probs = predictRaw(model, row.feats);
    for (let li = 0; li < model.labels.length; li++) {
      const y = row.labels[li];
      const p = probs[li];
      const wgt = y && posWeights ? posWeights[li] : 1;
      const err = (p - y) * wgt;
      loss += -(y * Math.log(p + 1e-9) + (1 - y) * Math.log(1 - p + 1e-9));
      model.bias[li] -= lr * err;
      const w = model.weights[li];
      for (const [b, v] of row.feats) w[b] -= lr * err * v;
    }
  }
  return loss / Math.max(1, rows.length);
}

export { LABELS as MODEL_LABELS };

export function evaluate(model, rows) {
  const per = LABELS.map(() => ({ tp: 0, fp: 0, fn: 0, tn: 0 }));
  for (const row of rows) {
    const probs = predictRaw(model, row.feats);
    for (let li = 0; li < LABELS.length; li++) {
      const pred = probs[li] >= 0.5 ? 1 : 0;
      const y = row.labels[li];
      if (pred && y) per[li].tp++;
      else if (pred && !y) per[li].fp++;
      else if (!pred && y) per[li].fn++;
      else per[li].tn++;
    }
  }
  const metrics = LABELS.map((label, i) => {
    const { tp, fp, fn } = per[i];
    const precision = tp + fp ? tp / (tp + fp) : null;
    const recall = tp + fn ? tp / (tp + fn) : null;
    const f1 = precision !== null && recall !== null && precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      label,
      support: tp + fn,
      precision: precision === null ? null : Number(precision.toFixed(3)),
      recall: recall === null ? null : Number(recall.toFixed(3)),
      f1: Number(f1.toFixed(3)),
    };
  });
  const micro = (() => {
    const tp = per.reduce((a, p) => a + p.tp, 0);
    const fp = per.reduce((a, p) => a + p.fp, 0);
    const fn = per.reduce((a, p) => a + p.fn, 0);
    const precision = tp + fp ? tp / (tp + fp) : null;
    const recall = tp + fn ? tp / (tp + fn) : null;
    return {
      precision: precision === null ? null : Number(precision.toFixed(3)),
      recall: recall === null ? null : Number(recall.toFixed(3)),
      f1: precision && recall ? Number(((2 * precision * recall) / (precision + recall)).toFixed(3)) : 0,
    };
  })();
  return { perLabel: metrics, micro };
}

// The artifact: quantized int8 weights plus a scale per label, so the file stays
// small and the runtime does one multiply and one add per feature.
export function serialize(model, meta = {}) {
  const scales = model.weights.map((w) => {
    let max = 0;
    for (const v of w) max = Math.max(max, Math.abs(v));
    return max ? max / 127 : 1;
  });
  const rows = [];
  for (let b = 0; b < model.buckets; b++) {
    const row = [];
    let any = false;
    for (let li = 0; li < model.labels.length; li++) {
      const q = Math.round(model.weights[li][b] / scales[li]);
      row.push(q);
      if (q !== 0) any = true;
    }
    if (any) rows.push([b, ...row]);
  }
  return {
    format: FORMAT,
    buckets: model.buckets,
    labels: model.labels,
    scales: scales.map((s) => Number(s.toExponential(6))),
    bias: model.bias.map((b, i) => Number((b / scales[i]).toFixed(3))),
    weights: rows,
    meta: { ...meta, exportedAt: new Date().toISOString(), quantization: 'int8 per label' },
  };
}

export function deserialize(artifact) {
  const model = createModel();
  model.buckets = artifact.buckets;
  model.labels = artifact.labels.slice();
  model.weights = artifact.labels.map(() => new Float64Array(artifact.buckets));
  artifact.weights.forEach((row) => {
    const [b, ...qs] = row;
    qs.forEach((q, li) => {
      model.weights[li][b] = q * artifact.scales[li];
    });
  });
  model.bias = artifact.bias.map((b, i) => b * artifact.scales[i]);
  return model;
}
