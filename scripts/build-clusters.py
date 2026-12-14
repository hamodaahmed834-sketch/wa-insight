"""Word groups learned from his corpus, with no list of mine involved.

k-means over the word vectors from build-semantic.py. Each cluster is named only
by the words that ended up in it, so nothing here is a label I typed: the page
shows the group and its words, and the reader sees what the corpus decided.
"""
import json, base64
import numpy as np

sem = json.load(open('data/semantic.json'))
dims = sem['dims']
raw = np.frombuffer(base64.b64decode(sem['vectors']), dtype=np.int8).reshape(-1, dims).astype(np.float32) * sem['scale'] / 127
norms = np.linalg.norm(raw, axis=1, keepdims=True)
X = raw / np.maximum(norms, 1e-9)
vocab, counts = sem['vocab'], sem['counts']

K = 16
rng = np.random.default_rng(7)
cent = X[rng.choice(len(X), K, replace=False)]
for _ in range(25):
    d = ((X[:, None, :] - cent[None, :, :]) ** 2).sum(-1) if len(X) < 4000 else None
    if d is None:
        # chunked assignment keeps memory flat on 12k vectors
        assign = np.empty(len(X), dtype=np.int32)
        for s in range(0, len(X), 2000):
            chunk = X[s:s + 2000]
            dist = ((chunk[:, None, :] - cent[None, :, :]) ** 2).sum(-1)
            assign[s:s + 2000] = dist.argmin(1)
    else:
        assign = d.argmin(1)
    for k in range(K):
        m = assign == k
        if m.any():
            cent[k] = X[m].mean(0)

clusters = []
for k in range(K):
    members = np.where(assign == k)[0]
    if not len(members):
        continue
    # a word earns its place by frequency inside the group
    order = members[np.argsort(-np.array([counts[i] for i in members]))][:12]
    clusters.append({
        'id': int(k),
        'words': int(len(members)),
        'top': [{'w': vocab[i], 'n': int(counts[i])} for i in order],
        'centroid': base64.b64encode((cent[k] / (np.linalg.norm(cent[k]) or 1) * 127).astype(np.int8).tobytes()).decode(),
    })
clusters.sort(key=lambda c: -c['words'])
json.dump({'format': 'wa-insight/clusters/1', 'dims': dims, 'k': len(clusters), 'clusters': clusters},
          open('data/clusters.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('clusters', len(clusters), '| top words:', [c['top'][0]['w'] for c in clusters[:6]])
