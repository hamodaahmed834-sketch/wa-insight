// Meaning from his own messages.
//
// The rule engine matches words, so it only knows the vocabulary it was given:
// «جملة دافي · بلا فعل» fires, «جملة محايد · بلا فعل» does not, though they mean the same thing. This layer
// scores a message by how close its words sit to seed words in a vector space
// learned from 88,364 messages of his corpus (PPMI + truncated SVD, 64 dims).
//
// It is still not a language model: no weights are learned end to end, nothing
// is generated, and every score comes with the word that produced it and the
// seed it was compared to, so the page can show exactly why a synonym fired.
//
// A word the corpus barely contains still gets a vector: it borrows from the
// words that share its first letters (Arabic carries the root at the front), and
// the borrowed word is named in the explanation.

export const SEEDS = {
  reproach: ['زعلان', 'زعلانه', 'وجعني', 'عاتب', 'زعلت', 'وجع'],
  warmth: ['وحشتني', 'حبيبي', 'بحبك', 'وحشني', 'حبك'],
  apology: ['اسف', 'اسفه', 'معلش', 'حقك'],
  conflict: ['خناقه', 'مشاكل', 'زعيق', 'خلاف'],
  question: ['ليه', 'ازاي', 'امتى', 'فين', 'كام'],
  laugh: ['ههههه', 'ههه', '😂'],
};

const NEGATORS = new Set(['مش', 'ما', 'لا', 'مفيش', 'بلاش']);

export function loadSemantic(json) {
  const raw = atob(json.vectors);
  const bytes = new Int8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = (raw.charCodeAt(i) << 24) >> 24;
  const index = new Map();
  json.vocab.forEach((w, i) => index.set(w, i));
  return { dims: json.dims, scale: json.scale, vocab: json.vocab, counts: json.counts, index, vecs: bytes };
}

function vectorAt(model, i) {
  const d = model.dims;
  const out = new Float32Array(d);
  for (let k = 0; k < d; k++) out[k] = model.vecs[i * d + k] * model.scale / 127;
  return out;
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const norm = (a) => { const n = Math.sqrt(dot(a, a)) || 1; for (let i = 0; i < a.length; i++) a[i] /= n; return a; };

// an unseen or near-unseen word borrows from the words that start the same way
export function vectorOf(model, word) {
  const i = model.index.get(word);
  const count = i === undefined ? 0 : model.counts[i];
  if (i !== undefined && count >= 5) return { vec: norm(vectorAt(model, i)), via: null, direct: true, count };
  let best = null;
  if (word.length >= 3) {
    const stem = word.slice(0, 3);
    for (let j = 0; j < model.vocab.length; j++) {
      const w = model.vocab[j];
      if (w === word || w.length < 3 || !w.startsWith(stem)) continue;
      let shared = 0;
      while (shared < w.length && shared < word.length && w[shared] === word[shared]) shared++;
      if (!best || shared > best.shared || (shared === best.shared && model.counts[j] > best.count)) {
        best = { w, j, shared, count: model.counts[j] };
      }
    }
  }
  if (i !== undefined && count >= 2) {
    // rare but present: blend its own weak vector with the borrowed one
    const own = norm(vectorAt(model, i));
    if (!best) return { vec: own, via: null, direct: true, count };
    const other = norm(vectorAt(model, best.j));
    const mixed = own.map((v, k) => 0.5 * v + 0.5 * other[k]);
    return { vec: norm(mixed), via: best.w, direct: true, count };
  }
  if (best) return { vec: norm(vectorAt(model, best.j)), via: best.w, direct: false, count: 0 };
  return null;
}

export function similarity(model, a, b) {
  const va = vectorOf(model, a);
  const vb = vectorOf(model, b);
  if (!va || !vb) return 0;
  return dot(va.vec, vb.vec);
}

export function semanticScore(model, tokens) {
  const out = {};
  for (const [label, seeds] of Object.entries(SEEDS)) {
    let best = { score: 0, word: null, seed: null, via: null };
    for (const token of tokens) {
      const v = vectorOf(model, token);
      if (!v) continue;
      for (const seed of seeds) {
        const sv = vectorOf(model, seed);
        if (!sv) continue;
        const s = dot(v.vec, sv.vec);
        if (s > best.score) best = { score: s, word: token, seed, via: v.via };
      }
    }
    out[label] = best;
  }
  return out;
}

// A negated reproach ("مش زعلانه") is still a reproach sentence: the words carry
// the feeling even when the sentence denies it, which is exactly how his own
// example reads.
export function negated(tokens) {
  return tokens.some((t) => NEGATORS.has(t));
}

export function explain(entry) {
  if (!entry || !entry.word || entry.score < 0.45) return null;
  const chain = entry.via ? `${entry.word} ← ${entry.via}` : entry.word;
  return `${chain} ≈ ${entry.seed} (${entry.score.toFixed(2)})`;
}

// ---- labels that come from a model, not from a list I wrote
//
// When a model has labelled sentences (data/labels.json), the layer stops
// guessing from hand-written seeds: each label becomes the centroid of the
// sentences a model gave it, in the same vector space. A new sentence is scored
// by its closeness to those centroids, so the vocabulary is whatever the model
// used, and it grows every time new labels land.

export function learnCentroids(model, labelled) {
  const groups = new Map();
  for (const item of labelled) {
    const label = item.label || item.tone || item.intent;
    if (!label) continue;
    const tokens = item.tokens || String(item.text || '').split(/\s+/).filter(Boolean);
    const acc = groups.get(label) || { n: 0, v: new Float32Array(model.dims), words: new Map() };
    for (const t of tokens) {
      const v = vectorOf(model, t);
      if (!v) continue;
      for (let k = 0; k < model.dims; k++) acc.v[k] += v.vec[k];
      acc.words.set(t, (acc.words.get(t) || 0) + 1);
    }
    acc.n++;
    groups.set(label, acc);
  }
  const out = {};
  for (const [label, acc] of groups) {
    const v = acc.v;
    const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
    out[label] = {
      centroid: v.map((x) => x / n),
      support: acc.n,
      topWords: [...acc.words.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w, c]) => `${w}×${c}`),
    };
  }
  return out;
}

export function scoreCentroids(model, tokens, centroids) {
  const out = {};
  for (const [label, c] of Object.entries(centroids)) {
    let best = { score: 0, word: null };
    for (const t of tokens) {
      const v = vectorOf(model, t);
      if (!v) continue;
      const s = dot(v.vec, c.centroid);
      if (s > best.score) best = { score: s, word: t, via: v.via };
    }
    out[label] = { ...best, support: c.support, topWords: c.topWords };
  }
  return out;
}

// The seed list is a starting point, not the vocabulary: every seed pulls in the
// words that sit closest to it in the corpus, so a word I never typed scores
// through the company it keeps. Weights are the measured similarity, and the
// expansion is recomputed from data on load, not edited by hand.
export function expandSeeds(model, seeds = SEEDS, k = 8, minSim = 0.45) {
  const out = {};
  for (const [label, list] of Object.entries(seeds)) {
    const entries = [];
    const seen = new Set();
    for (const seed of list) {
      const sv = vectorOf(model, seed);
      if (!sv) continue;
      if (!seen.has(seed)) { seen.add(seed); entries.push({ word: seed, weight: 1, via: null }); }
      const scores = [];
      for (let i = 0; i < model.vocab.length; i++) {
        const w = model.vocab[i];
        if (w === seed || seen.has(w)) continue;
        const v = norm(vectorAt(model, i));
        const sim = dot(v, sv.vec);
        if (sim >= minSim) scores.push({ word: w, sim });
      }
      scores.sort((a, b) => b.sim - a.sim);
      for (const { word, sim } of scores.slice(0, k)) {
        if (seen.has(word)) continue;
        seen.add(word);
        entries.push({ word, weight: sim * 0.9, via: seed });
      }
    }
    out[label] = entries;
  }
  return out;
}

export function scoreExpanded(model, tokens, expanded) {
  const out = {};
  for (const [label, entries] of Object.entries(expanded)) {
    let best = { score: 0, word: null, seed: null, via: null };
    for (const t of tokens) {
      const tv = vectorOf(model, t);
      if (!tv) continue;
      for (const e of entries) {
        const ev = vectorOf(model, e.word);
        if (!ev) continue;
        const s = dot(tv.vec, ev.vec) * e.weight;
        if (s > best.score) best = { score: s, word: t, seed: e.word, via: e.via };
      }
    }
    out[label] = best;
  }
  return out;
}
