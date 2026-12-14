// Builds the private corpus (real text, real names) for sealing.
// The output is written OUTSIDE the repo by default and never committed.
//
//   node scripts/bake-plain.mjs --dir /downloads --out /tmp/wa-corpus-plain.json

import fs from 'node:fs';
import path from 'node:path';
import { parseWhatsApp } from '../parse.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const DIR = arg('dir', '/downloads');
const OUT = arg('out', '/tmp/wa-corpus-plain.json');
const SKIP = new Set(['chat_nada_ayman-34275e43.txt']);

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
  if (uniq.length >= 20) {
    // chat ids are ordinal, not filenames: a filename carries the contact's name
    chats.push({ id: `chat-${String(chats.length + 1).padStart(2, '0')}`, messages: uniq.map((m) => [m.author, m.time, m.text]) });
  }
}
fs.writeFileSync(OUT, JSON.stringify({ format: 'wa-insight/private/1', chats }));
const total = chats.reduce((s, c) => s + c.messages.length, 0);
console.log('chats', chats.length, 'messages', total, '|', (fs.statSync(OUT).size / 1048576).toFixed(1) + 'MB plain');
