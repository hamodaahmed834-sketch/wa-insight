// Bakes the analysis of the real exports into the site WITHOUT the exports.
//
//   node scripts/bake-corpus.mjs --dir /downloads --out data
//
// What leaves this script, and what never does:
//   data/corpus.json  per-chat numbers from the twelve engines, with both parties
//                     renamed طرف أ / طرف ب, absolute dates and message text
//                     removed, and any quoted phrase stripped.
//   data/matrix.json  the training set as hashed feature buckets + label bits,
//                     rows shuffled, no text, no author, no timestamp.
// The .txt exports are read from --dir and are never written into the repo.

import fs from 'node:fs';
import path from 'node:path';
import { parseWhatsApp } from '../parse.js';
import { analyzeRelationship } from '../engine/ri/index.js';
import { buildRows } from '../engine/train/dataset.js';
import { LABELS, BUCKETS } from '../engine/train/model.js';
import { tokenize } from '../engine/words.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const DIR = arg('dir', '/downloads');
const OUT = arg('out', 'data');
const SKIP = new Set(['chat_nada_ayman-34275e43.txt']); // same contact exported twice

const PARTY = ['طرف أ', 'طرف ب'];

// deterministic shuffle so the published matrix is stable between builds
function mulberry(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sanitize(value, names, monthMap) {
  if (typeof value === 'string') {
    let s = value;
    for (let i = 0; i < names.length; i++) s = s.split(names[i]).join(PARTY[i]);
    // quoted phrases come from his messages: keep the shape, drop the words
    s = s.replace(/«[^»]*»/g, '«…»');
    if (monthMap && monthMap[s]) s = monthMap[s];
    return s;
  }
  if (Array.isArray(value)) return value.map((v) => sanitize(v, names, monthMap));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      let key = k;
      for (let i = 0; i < names.length; i++) if (k === names[i]) key = PARTY[i];
      if (monthMap && monthMap[key]) key = monthMap[key];
      out[key] = sanitize(v, names, monthMap);
    }
    return out;
  }
  return value;
}

const files = fs.readdirSync(DIR).filter((f) => /^chat_.*\.txt$/.test(f) && !SKIP.has(f)).sort();
const chats = [];
const seen = new Set();
for (const f of files) {
  const { messages } = parseWhatsApp(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const uniq = [];
  for (const m of messages) {
    const k = `${m.author}|${m.time}|${m.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(m);
  }
  if (uniq.length >= 20) chats.push({ file: f, messages: uniq });
}

const corpus = [];
const matrixRows = [];
const monthCounter = new Map();

chats.forEach((chat, i) => {
  const report = analyzeRelationship(chat.messages);
  const names = (report.meta && report.meta.parties) || [];
  // months become ordinal labels: an absolute month next to a chat id is a date
  const monthMap = {};
  const months = [...new Set((report.meta && report.meta.months) || [])].sort();
  months.forEach((m, idx) => { monthMap[m] = `شهر ${idx + 1}`; });

  const safe = sanitize(
    {
      messages: report.meta.messages,
      spanDays: report.meta.spanDays,
      index: report.index,
      components: report.components,
      engines: report.engines,
      findings: report.findings,
      months: months.length,
    },
    names,
    monthMap,
  );

  corpus.push({ id: `chat-${String(i + 1).padStart(2, '0')}`, messages: chat.messages.length, ...safe });

  for (const row of buildRows(chat.messages)) {
    // word features only in the published matrix: it keeps the file near 1 MB
    // while still covering every message of every chat
    const tokens = tokenize(row.text);
    const buckets = [...new Set(tokens.map((w) => {
      let h = 0x811c9dc5;
      const s = 'w:' + w;
      for (let j = 0; j < s.length; j++) { h ^= s.charCodeAt(j); h = Math.imul(h, 0x01000193) >>> 0; }
      return (h >>> 0) % BUCKETS;
    }))].sort((a, b) => a - b);
    if (!buckets.length) continue;
    matrixRows.push({ labels: row.labels, buckets });
  }
});

const rand = mulberry(20261214);
for (let i = matrixRows.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [matrixRows[i], matrixRows[j]] = [matrixRows[j], matrixRows[i]];
}

const b36 = (n) => n.toString(36);
const labelChar = (labels) => labels.reduce((acc, y, i) => acc + (y ? (1 << i) : 0), 0).toString(36);
const packed = matrixRows.map((r) => labelChar(r.labels) + ':' + r.buckets.map(b36).join('.'));

// privacy: published data carries numbers only - episodes keep a word count, never the message text
for (const c of corpus) for (const e of c.engines || []) for (const ep of e.episodes || []) {
  const op = ep.opener;
  if (typeof op === 'string') { ep.openerWords = op.trim().split(/\s+/).filter(Boolean).length; delete ep.opener; }
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'corpus.json'), JSON.stringify({ format: 'wa-insight/corpus/1', parties: PARTY, chats: corpus }));
fs.writeFileSync(path.join(OUT, 'matrix.json'), JSON.stringify({
  format: 'wa-insight/matrix/1', buckets: BUCKETS, labels: LABELS,
  rows: packed.length, encoding: 'labelBitsBase36:bucketBase36DotSeparated', data: packed.join('|'),
}));

const size = (f) => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + 'KB';
console.log('chats', corpus.length, 'messages', corpus.reduce((s, c) => s + c.messages, 0));
console.log('matrix rows', matrixRows.length, '| corpus.json', size('corpus.json'), '| matrix.json', size('matrix.json'));
