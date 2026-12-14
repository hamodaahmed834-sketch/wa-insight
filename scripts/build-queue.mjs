// Every distinct message text in the corpus, deduplicated exactly, ordered so the
// most frequent and the longest come first. One id per text; the count rides along
// so a label covers every message that repeats it.
//   node scripts/build-queue.mjs --dir /downloads --out /tmp/label_queue.jsonl
import fs from 'node:fs';
import crypto from 'node:crypto';
import { parseWhatsApp } from '../parse.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const DIR = arg('dir', '/downloads');
const OUT = arg('out', '/tmp/label_queue.jsonl');
const SKIP = new Set(['chat_nada_ayman-34275e43.txt']);

const files = fs.readdirSync(DIR).filter((f) => /^chat_.*\.txt$/.test(f) && !SKIP.has(f)).sort();
const counts = new Map();
const seen = new Set();
let messages = 0;
for (const f of files) {
  const { messages: msgs } = parseWhatsApp(fs.readFileSync(DIR + '/' + f, 'utf8'));
  for (const m of msgs) {
    const k = `${m.author}|${m.time}|${m.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const text = String(m.text || '').trim();
    if (!text) continue;
    messages++;
    counts.set(text, (counts.get(text) || 0) + 1);
  }
}
const rows = [...counts.entries()]
  .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || (a[0] < b[0] ? -1 : 1))
  .map(([text, count]) => ({
    id: 'q' + crypto.createHash('sha1').update(text).digest('hex').slice(0, 12),
    count,
    len: text.length,
    text,
  }));
fs.writeFileSync(OUT, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
const meta = { format: 'wa-insight/queue/1', distinct: rows.length, messages, chats: files.length, updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') };
fs.writeFileSync('data/queue-meta.json', JSON.stringify(meta));
console.log('distinct texts', rows.length, '· messages covered', messages, '· file', (fs.statSync(OUT).size / 1048576).toFixed(1) + 'MB');
