// Runs the twelve analysers over every export and writes data/analysis-results.json.
//
//   node scripts/analysis-results.mjs --dir /downloads --out data
//
// What leaves this script: numbers, rates, Arabic sentences the engines compose, and a word
// count where a message used to be quoted. What never leaves it: message text, author names.

import fs from 'node:fs';
import path from 'node:path';
import { parseWhatsApp } from '../parse.js';
import { analyzeRelationship } from '../engine/ri/index.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const DIR = arg('dir', '/downloads');
const OUT = arg('out', 'data');
const SKIP = new Set(['chat_nada_ayman-34275e43.txt']);
const PARTY = ['طرف أ', 'طرف ب'];

function sanitize(value, names, monthMap) {
  if (typeof value === 'string') {
    let s = value;
    for (let i = 0; i < names.length; i++) s = s.split(names[i]).join(PARTY[i]);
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

// the published file keeps a word count where the engine kept the message that opened an episode
function stripOpeners(node) {
  if (Array.isArray(node)) return node.map(stripOpeners);
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === 'opener') {
        if (typeof v === 'string') out.openerWords = v.trim().split(/\s+/).filter(Boolean).length;
        continue;
      }
      out[k] = stripOpeners(v);
    }
    return out;
  }
  return node;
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

const out = {};
let totalMessages = 0;
chats.forEach((chat, i) => {
  const report = analyzeRelationship(chat.messages);
  const names = (report.meta && report.meta.parties) || [];
  const months = [...new Set((report.meta && report.meta.months) || [])].sort();
  const monthMap = {};
  months.forEach((m, idx) => { monthMap[m] = `شهر ${idx + 1}`; });
  const safe = stripOpeners(sanitize({
    messages: report.meta.messages,
    spanDays: report.meta.spanDays,
    index: report.index,
    components: report.components,
    engines: report.engines,
    findings: report.findings,
  }, names, monthMap));
  totalMessages += chat.messages.length;
  out[`chat-${String(i + 1).padStart(2, '0')}`] = {
    segments: [{
      messageStart: 0,
      messageEnd: chat.messages.length - 1,
      messages: chat.messages.length,
      computedAt: new Date().toISOString(),
      results: safe,
    }],
  };
});

const now = new Date();
const payload = {
  format: 'wa-insight/analysis-results/1',
  corpus: { chats: chats.length, messages: totalMessages },
  chats: out,
  updatedAt: now.toISOString(),
  lastBatch: { messageStart: 0, messageEnd: totalMessages - 1, messages: totalMessages, ms: 0 },
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'analysis-results.json'), JSON.stringify(payload));
console.log('chats', chats.length, 'messages', totalMessages, 'bytes', fs.statSync(path.join(OUT, 'analysis-results.json')).size);
