// Honest evaluation harness.
//
//   node engine/evaluate.js [path-to-labelled-set.json]
//
// A labelled set is a list of conversations, each with messages that carry the
// labels a careful reader gave them. Splits are always by conversation, so a
// message is never scored by a model that saw its own conversation.
//
// Reports: top-1, top-3, top-5, per-label precision/recall/F1, micro and macro
// F1, and slices for sarcasm, negation, Franco, emoji, context-dependent and
// ambiguous messages. Nothing is estimated or smoothed; what is not measured is
// reported as null.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeConversation } from './conversation.js';
import { LABELS, COUNTS } from './taxonomy/index.js';
import { CUE_COUNT, COVERED_LABELS } from './lexicon.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export function loadSet(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const conversations = [];
  const unknown = new Set();
  for (const conv of data.conversations) {
    const messages = conv.messages.map((m) => {
      for (const id of m.labels || []) if (!LABELS.has(id)) unknown.add(id);
      return { author: m.author, text: m.text, time: m.time, truth: m.labels || [], tags: m.tags || [] };
    });
    conversations.push({ id: conv.id, topic: conv.topic, messages });
  }
  return { conversations, unknown: [...unknown], note: data.note, authored: data.authored };
}

function runConversation(conv) {
  const analysis = analyzeConversation(conv.messages.map((m) => ({ author: m.author, text: m.text, time: m.time })));
  return conv.messages.map((m, i) => {
    const predicted = analysis.messages[i].labels;
    return {
      text: m.text,
      truth: m.truth,
      tags: m.tags,
      predicted: predicted.map((l) => ({ id: l.id, confidence: l.confidence })),
    };
  });
}

const THRESHOLD = 0.5;

function metrics(rows) {
  const perLabel = new Map();
  let top1 = 0;
  let top3 = 0;
  let top5 = 0;
  let anyTruth = 0;
  let predTotal = 0;
  let truthTotal = 0;
  let hits = 0;

  for (const row of rows) {
    const predIds = row.predicted.map((p) => p.id);
    const strong = row.predicted.filter((p) => p.confidence >= THRESHOLD).map((p) => p.id);
    if (row.truth.length) anyTruth++;
    if (row.truth.length && predIds.length && row.truth.includes(predIds[0])) top1++;
    if (row.truth.some((t) => predIds.slice(0, 3).includes(t))) top3++;
    if (row.truth.some((t) => predIds.slice(0, 5).includes(t))) top5++;

    predTotal += strong.length;
    truthTotal += row.truth.length;
    for (const t of row.truth) {
      const rec = perLabel.get(t) || { tp: 0, fp: 0, fn: 0, support: 0 };
      rec.support++;
      if (strong.includes(t)) {
        rec.tp++;
        hits++;
      } else rec.fn++;
      perLabel.set(t, rec);
    }
    for (const p of strong) {
      if (row.truth.includes(p)) continue;
      const rec = perLabel.get(p) || { tp: 0, fp: 0, fn: 0, support: 0 };
      rec.fp++;
      perLabel.set(p, rec);
    }
  }

  const perLabelOut = {};
  for (const [id, rec] of perLabel) {
    const precision = rec.tp + rec.fp ? rec.tp / (rec.tp + rec.fp) : null;
    const recall = rec.tp + rec.fn ? rec.tp / (rec.tp + rec.fn) : null;
    const f1 = precision !== null && recall !== null && precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    perLabelOut[id] = {
      name: LABELS.get(id)?.name || id,
      support: rec.support,
      precision: precision === null ? null : Number(precision.toFixed(3)),
      recall: recall === null ? null : Number(recall.toFixed(3)),
      f1: Number(f1.toFixed(3)),
    };
  }

  const microPrecision = predTotal ? hits / predTotal : null;
  const microRecall = truthTotal ? hits / truthTotal : null;
  const microF1 =
    microPrecision && microRecall ? (2 * microPrecision * microRecall) / (microPrecision + microRecall) : 0;
  const withSupport = Object.values(perLabelOut).filter((l) => l.support > 0);
  const macroF1 = withSupport.length
    ? withSupport.reduce((a, l) => a + l.f1, 0) / withSupport.length
    : 0;

  return {
    messages: rows.length,
    top1: anyTruth ? Number((top1 / rows.length).toFixed(3)) : null,
    top3: Number((top3 / rows.length).toFixed(3)),
    top5: Number((top5 / rows.length).toFixed(3)),
    micro: {
      precision: microPrecision === null ? null : Number(microPrecision.toFixed(3)),
      recall: microRecall === null ? null : Number(microRecall.toFixed(3)),
      f1: Number(microF1.toFixed(3)),
    },
    macroF1: Number(macroF1.toFixed(3)),
    labelsWithSupport: withSupport.length,
    perLabel: perLabelOut,
  };
}

function slice(rows, tag) {
  const subset = rows.filter((r) => r.tags.includes(tag));
  if (!subset.length) return null;
  const m = metrics(subset);
  return { messages: subset.length, top1: m.top1, top3: m.top3, microF1: m.micro.f1 };
}

function folds(conversations, k) {
  const buckets = Array.from({ length: k }, () => []);
  conversations.forEach((c, i) => buckets[i % k].push(c));
  return buckets;
}

export function evaluate(set) {
  const allRows = [];
  const perConversation = [];
  for (const conv of set.conversations) {
    const rows = runConversation(conv);
    allRows.push(...rows);
    const m = metrics(rows);
    perConversation.push({ id: conv.id, topic: conv.topic, messages: rows.length, top1: m.top1, top3: m.top3, microF1: m.micro.f1 });
  }

  const k = Math.min(4, set.conversations.length);
  const foldResults = [];
  if (k >= 2) {
    for (const bucket of folds(set.conversations, k)) {
      const rows = bucket.flatMap((c) => runConversation(c));
      if (!rows.length) continue;
      const m = metrics(rows);
      foldResults.push({ conversations: bucket.map((c) => c.id), top1: m.top1, microF1: m.micro.f1 });
    }
  }
  const foldTop1 = foldResults.map((f) => f.top1).filter((x) => x !== null);
  const mean = foldTop1.length ? foldTop1.reduce((a, b) => a + b, 0) / foldTop1.length : null;
  const spread = foldTop1.length
    ? Math.sqrt(foldTop1.reduce((a, b) => a + (b - mean) ** 2, 0) / foldTop1.length)
    : null;

  const overall = metrics(allRows);
  const missed = [];
  for (const row of allRows) {
    for (const t of row.truth) {
      const strong = row.predicted.filter((p) => p.confidence >= THRESHOLD).map((p) => p.id);
      if (!strong.includes(t)) missed.push({ text: row.text, truth: t, predicted: row.predicted.slice(0, 3).map((p) => p.id) });
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    set: { conversations: set.conversations.length, messages: allRows.length, authored: set.authored, note: set.note, unknownLabels: set.unknown },
    taxonomy: COUNTS,
    coverage: { cues: CUE_COUNT, labelsWithCues: COVERED_LABELS.size, share: Number((COVERED_LABELS.size / COUNTS.l3).toFixed(3)) },
    overall,
    conversationLevel: { folds: foldResults, meanTop1: mean === null ? null : Number(mean.toFixed(3)), stdTop1: spread === null ? null : Number(spread.toFixed(3)) },
    perConversation,
    slices: {
      sarcasm: slice(allRows, 'sarcasm'),
      negation: slice(allRows, 'negation'),
      franco: slice(allRows, 'franco'),
      emoji: slice(allRows, 'emoji'),
      context: slice(allRows, 'context'),
      ambiguity: slice(allRows, 'ambiguity'),
    },
    missed: missed.slice(0, 40),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const file = process.argv[2] || path.join(HERE, 'data', 'dev-set.json');
  const set = loadSet(file);
  const report = evaluate(set);
  const out = path.join(HERE, 'data', 'eval-report.json');
  fs.writeFileSync(out, JSON.stringify(report, null, 1));
  const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
  console.log('set:', report.set.conversations, 'conversations,', report.set.messages, 'messages');
  if (report.set.unknownLabels.length) console.log('UNKNOWN LABELS:', report.set.unknownLabels.join(', '));
  console.log('taxonomy:', JSON.stringify(report.taxonomy), '| labels with cues:', report.coverage.labelsWithCues, `(${pct(report.coverage.share)})`);
  console.log('top1:', pct(report.overall.top1), '| top3:', pct(report.overall.top3), '| top5:', pct(report.overall.top5));
  console.log('micro P/R/F1:', pct(report.overall.micro.precision), pct(report.overall.micro.recall), pct(report.overall.micro.f1), '| macro F1:', pct(report.overall.macroF1));
  console.log('conversation folds top1 mean:', pct(report.conversationLevel.meanTop1), 'std:', report.conversationLevel.stdTop1);
  console.log('slices:', JSON.stringify(report.slices));
  console.log('per conversation:');
  for (const c of report.perConversation) console.log(`  ${c.id} (${c.topic}): top1 ${pct(c.top1)} top3 ${pct(c.top3)} microF1 ${pct(c.microF1)}`);
  console.log('missed (first 10):');
  for (const m of report.missed.slice(0, 10)) console.log(`  «${m.text.slice(0, 60)}» truth=${m.truth} got=${m.predicted.join(',') || '-'}`);
  console.log('report written:', out);
}
