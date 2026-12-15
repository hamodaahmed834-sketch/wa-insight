// Context queue: consecutive messages in their real order, in windows of ~20,
// never split across chats, nothing deduplicated. A repeated «جملة محايد · بلا فعل» in another
// conversation is a different datapoint, and «جملة محايد · طلب» only means what it means after
// «جملة متضايق · رفض (نفي)».
//   node scripts/build-context-queue.mjs --dir /downloads --out /tmp/context_queue.jsonl
import fs from 'node:fs';
import crypto from 'node:crypto';
import { parseWhatsApp } from '../parse.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const DIR = arg('dir', '/downloads');
const OUT = arg('out', '/tmp/context_queue.jsonl');
const SIZE = Number(arg('size', 20));
const SKIP = new Set(['chat_nada_ayman-34275e43.txt']);

const files = fs.readdirSync(DIR).filter((f) => /^chat_.*\.txt$/.test(f) && !SKIP.has(f)).sort();
const seen = new Set();
const lines = [];
let windows = 0;
let messages = 0;

files.forEach((f, ci) => {
  const { messages: msgs } = parseWhatsApp(fs.readFileSync(DIR + '/' + f, 'utf8'));
  const clean = [];
  for (const m of msgs) {
    const k = `${m.author}|${m.time}|${m.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    clean.push({ author: m.author, time: m.time, text: String(m.text || '').trim() });
  }
  messages += clean.length;
  const chat = `chat-${String(ci + 1).padStart(2, '0')}`;
  for (let start = 0, w = 0; start < clean.length; start += SIZE, w++) {
    const slice = clean.slice(start, start + SIZE);
    const windowId = `${chat}-w${String(w).padStart(4, '0')}`;
    windows++;
    slice.forEach((m, i) => {
      lines.push(JSON.stringify({
        mid: `${chat}:${windowId}:${i}`,
        window: windowId,
        chat,
        pos: i,
        speaker: m.author,
        text: m.text,
        queue_id: m.text ? 'q' + crypto.createHash('sha1').update(m.text).digest('hex').slice(0, 12) : null,
      }));
    });
  }
});
fs.writeFileSync(OUT, lines.join('\n') + '\n');
fs.writeFileSync('data/queue-meta.json', JSON.stringify({
  format: 'wa-insight/context-queue/1', queueVersion: 'v1', windows, messages, chats: files.length,
  windowSize: SIZE, updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
}));
console.log('windows', windows, '· messages', messages, '· chats', files.length, '· file', (fs.statSync(OUT).size / 1048576).toFixed(1) + 'MB');
