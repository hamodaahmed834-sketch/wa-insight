// Meaning from his own messages.
//
// The rule engine matches words, so it only knows the vocabulary it was given:
// «وجعني» fires, «تعبني» does not, though they mean the same thing. This layer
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
