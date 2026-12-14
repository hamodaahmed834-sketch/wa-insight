// Builds one taxonomy tree out of the domain modules, validates it, and exposes
// the lookups the rest of the engine needs.
//
// Every label has a full id like `emotion.joy.relief`. Levels:
//   L1 domain -> L2 sub-category -> L3 fine label
// Sensitivity and the composite flag are inherited downward.

import { EMOTION_DOMAINS } from './emotions.js';
import { CONFLICT_DOMAINS } from './conflict.js';
import { RELATION_DOMAINS } from './relations.js';
import { INTERACTION_DOMAINS } from './interaction.js';
import { SENSITIVE_DOMAINS } from './sensitive.js';
import { COMPOSITE_DOMAINS } from './composites.js';

export const DOMAIN_MODULES = [
  EMOTION_DOMAINS,
  CONFLICT_DOMAINS,
  RELATION_DOMAINS,
  INTERACTION_DOMAINS,
  SENSITIVE_DOMAINS,
  COMPOSITE_DOMAINS,
];

function build() {
  const domains = [];
  const labels = new Map(); // full id -> label record
  const byLevel = { 1: 0, 2: 0, 3: 0 };

  for (const mod of DOMAIN_MODULES) {
    for (const domain of mod) {
      const domainId = domain.id;
      const domainRec = {
        id: domainId,
        level: 1,
        name: domain.name,
        en: domain.en || domainId,
        def: domain.def,
        parent: null,
        sensitive: Boolean(domain.sensitive),
        composite: Boolean(domain.composite),
        path: [domainId],
      };
      labels.set(domainId, domainRec);
      domains.push(domainRec);
      byLevel[1]++;

      for (const l2 of domain.l2) {
        const l2Id = `${domainId}.${l2.id}`;
        if (labels.has(l2Id)) throw new Error(`duplicate label id: ${l2Id}`);
        const l2Rec = {
          id: l2Id,
          level: 2,
          name: l2.name,
          def: l2.def,
          parent: domainId,
          sensitive: domainRec.sensitive || Boolean(l2.sensitive),
          composite: domainRec.composite,
          path: [domainId, l2.id],
        };
        labels.set(l2Id, l2Rec);
        byLevel[2]++;

        const seenNames = new Set();
        const seenDefs = new Set();
        for (const [localId, name, def] of l2.labels) {
          const fullId = `${l2Id}.${localId}`;
          if (labels.has(fullId)) throw new Error(`duplicate label id: ${fullId}`);
          if (seenNames.has(name)) throw new Error(`duplicate name under ${l2Id}: ${name}`);
          if (seenDefs.has(def)) throw new Error(`duplicate definition under ${l2Id}: ${def}`);
          seenNames.add(name);
          seenDefs.add(def);
          const rec = {
            id: fullId,
            level: 3,
            name,
            def,
            parent: l2Id,
            domain: domainId,
            l2: l2.id,
            sensitive: l2Rec.sensitive,
            composite: l2Rec.composite,
            path: [domainId, l2.id, localId],
          };
          labels.set(fullId, rec);
          byLevel[3]++;
        }
      }
    }
  }

  return { domains, labels, byLevel };
}

const tree = build();

export const DOMAINS = tree.domains;
export const LABELS = tree.labels;
export const COUNTS = {
  total: tree.labels.size,
  l1: tree.byLevel[1],
  l2: tree.byLevel[2],
  l3: tree.byLevel[3],
};

export function getLabel(id) {
  return LABELS.get(id) || null;
}

export function ancestors(id) {
  const out = [];
  let rec = LABELS.get(id);
  while (rec && rec.parent) {
    out.push(rec.parent);
    rec = LABELS.get(rec.parent);
  }
  return out;
}

export function children(id) {
  const out = [];
  for (const rec of LABELS.values()) if (rec.parent === id) out.push(rec);
  return out;
}

// Flat list of leaf labels: what the classifier scores.
export const LEAVES = [...LABELS.values()].filter((r) => r.level === 3);

export function domainOf(id) {
  return (LABELS.get(id) || {}).domain || (LABELS.get(id) || {}).id || null;
}

// A short tree for the site: domains with their counts, no definitions.
export function summary() {
  return DOMAINS.map((d) => {
    const l2 = children(d.id);
    return {
      id: d.id,
      name: d.name,
      en: d.en,
      sensitive: d.sensitive,
      l2Count: l2.length,
      l3Count: l2.reduce((a, c) => a + children(c.id).length, 0),
      l2: l2.map((c) => ({
        id: c.id,
        name: c.name,
        l3Count: children(c.id).length,
      })),
    };
  });
}

export function validate() {
  const problems = [];
  for (const rec of LABELS.values()) {
    if (rec.level === 1) continue;
    if (!LABELS.has(rec.parent)) problems.push(`missing parent: ${rec.id}`);
  }
  const names = new Map();
  for (const rec of LABELS.values()) {
    const key = rec.name;
    names.set(key, (names.get(key) || 0) + 1);
  }
  const reused = [...names.entries()].filter(([, n]) => n > 3);
  return {
    ok: problems.length === 0,
    problems,
    counts: COUNTS,
    reusedNames: reused.map(([n, c]) => `${n} x${c}`),
  };
}
