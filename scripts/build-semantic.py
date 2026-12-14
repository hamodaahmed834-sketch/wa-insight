"""Learns word meaning from his own messages and exports compact vectors.

    node scripts/dump-tokens.mjs            # -> /tmp/tokens.json (uses the page's tokenizer)
    python3 scripts/build-semantic.py       # -> data/semantic.json

PPMI over a +/-5 window, truncated SVD to 64 dimensions, rows L2-normalised,
then quantised to int8 so 12k words fit in ~700 KB. Nothing but word forms and
numbers leaves this script: no message text, no names.
"""
import json, math, collections
import numpy as np
from scipy.sparse import lil_matrix, csr_matrix
from scipy.sparse.linalg import svds

DIMS = 64
MIN_COUNT = 2
MAX_VOCAB = 12000
WINDOW = 5

docs = json.load(open('/tmp/tokens.json'))
cnt = collections.Counter(w for d in docs for w in d)
vocab = [w for w, c in cnt.most_common(MAX_VOCAB * 2) if c >= MIN_COUNT][:MAX_VOCAB]
idx = {w: i for i, w in enumerate(vocab)}
V = len(vocab)
print('vocab', V, 'docs', len(docs))

C = lil_matrix((V, V), dtype=np.float32)
for d in docs:
    ids = [idx[w] for w in d if w in idx]
    for i, a in enumerate(ids):
        for j in range(max(0, i - WINDOW), min(len(ids), i + WINDOW + 1)):
            if j != i:
                C[a, ids[j]] += 1.0 / math.sqrt(abs(j - i))
C = C.tocsr()
tot = C.sum()
row = np.asarray(C.sum(1)).ravel()
col = np.asarray(C.sum(0)).ravel()
C = C.tocoo()
val = np.log((C.data * tot) / np.maximum(row[C.row] * col[C.col], 1e-9))
mask = val > 0
P = csr_matrix((val[mask], (C.row[mask], C.col[mask])), shape=(V, V))
u, s, _ = svds(P.astype(np.float32), k=DIMS)
emb = u * np.sqrt(s)
norms = np.linalg.norm(emb, axis=1, keepdims=True)
emb = emb / np.maximum(norms, 1e-9)
scale = float(np.abs(emb).max()) or 1.0
q = np.clip(np.round(emb / scale * 127.0), -127, 127).astype(np.int8)

out = {
    'format': 'wa-insight/semantic/1',
    'dims': DIMS,
    'window': WINDOW,
    'minCount': MIN_COUNT,
    'scale': scale,
    'vocab': vocab,
    'counts': [int(cnt[w]) for w in vocab],
    'vectors': __import__('base64').b64encode(q.tobytes()).decode('ascii'),
}
json.dump(out, open('data/semantic.json', 'w'), ensure_ascii=False, separators=(',', ':'))
import os
print('semantic.json', round(os.path.getsize('data/semantic.json') / 1024), 'KB')
