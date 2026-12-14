// wa-insight runtime — loads the trained artifact and classifies a sentence.
// No dependencies, runs in a browser, in Node, or in an Android WebView.
//
//   import { loadModel, classify } from './wa-insight-runtime.js'
//   const model = loadModel(artifactJson)          // parsed JSON or a string
//   classify(model, 'مش زعلان بس كلامك وجعني')
//   -> { question: 0.01, reproach: 0.94, conflict: 0.31, apology: 0.02, warmth: 0.05, laugh: 0.0 }

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const INVISIBLE = /[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;
const LETTERS = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي', 'ة': 'ه' };

export function normalize(text) {
  return String(text || '')
    .replace(AR_DIGITS, (d) => String(d.charCodeAt(0) & 0x0f))
    .replace(INVISIBLE, '')
    .replace(DIACRITICS, '')
    .replace(/[أإآٱىؤئة]/g, (c) => LETTERS[c] || c)
    .toLowerCase();
}

function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function featurize(text, buckets) {
  const tokens = normalize(text).match(/[\p{L}\p{N}]+/gu) || [];
  const acc = new Map();
  for (const w of tokens) {
    const b = hash('w:' + w) % buckets;
    acc.set(b, (acc.get(b) || 0) + 1);
    const padded = '#' + w + '#';
    for (let i = 0; i + 3 <= padded.length; i++) {
      const g = hash('c:' + padded.slice(i, i + 3)) % buckets;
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

export function loadModel(input) {
  const a = typeof input === 'string' ? JSON.parse(input) : input;
  if (!a || !a.labels || !a.weights) throw new Error('not a wa-insight model');
  const byBucket = new Map();
  for (const row of a.weights) byBucket.set(row[0], row.slice(1));
  return { ...a, byBucket };
}

export function classify(model, text) {
  const feats = featurize(text, model.buckets);
  const out = {};
  model.labels.forEach((label, li) => {
    let z = model.bias[li] * model.scales[li];
    for (const [b, v] of feats) {
      const row = model.byBucket.get(b);
      if (!row) continue;
      z += row[li] * model.scales[li] * v;
    }
    out[label] = Number((1 / (1 + Math.exp(-z))).toFixed(4));
  });
  return out;
}

export function topLabels(model, text, min = 0.5) {
  const scores = classify(model, text);
  return Object.entries(scores)
    .filter(([, v]) => v >= min)
    .sort((a, b) => b[1] - a[1])
    .map(([label, score]) => ({ label, score }));
}
