// Deepens each chat's report with six computed sections, from the messages only.
//   node scripts/deepen.mjs --dir /downloads --corpus data/corpus.json
// Writes only numbers and plain sentences into corpus.json: no text, no names.
import fs from 'node:fs';
import { parseWhatsApp } from '../parse.js';
import { tokenize } from '../engine/words.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const DIR = arg('dir', '/downloads');
const CORPUS = arg('corpus', 'data/corpus.json');
const SKIP = new Set(['chat_nada_ayman-34275e43.txt']);
const SESSION_GAP = 3 * 3600;

const files = fs.readdirSync(DIR).filter((f) => /^chat_.*\.txt$/.test(f) && !SKIP.has(f)).sort();
const seen = new Set();
const chats = [];
for (const f of files) {
  const { messages } = parseWhatsApp(fs.readFileSync(DIR + '/' + f, 'utf8'));
  const uniq = [];
  for (const m of messages) {
    const k = `${m.author}|${m.time}|${m.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push({ author: m.author, ts: Date.parse(m.time.replace(' ', 'T')), text: m.text || '' });
  }
  if (uniq.length >= 20) chats.push(uniq.filter((m) => Number.isFinite(m.ts)));
}

const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
const p90 = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * 0.9))] : 0);
const monthOf = (ts) => new Date(ts).toISOString().slice(0, 7);

function deep(messages) {
  const sides = [...new Set(messages.map((m) => m.author))].slice(0, 2);
  const [A, B] = sides;
  const byMonth = new Map();
  for (const m of messages) {
    const k = monthOf(m.ts);
    if (!byMonth.has(k)) byMonth.set(k, []);
    byMonth.get(k).push(m);
  }
  const months = [...byMonth.keys()].sort();
  // 1. timeline
  const timeline = months.map((mo) => {
    const ms = byMonth.get(mo);
    const gaps = ms.slice(1).map((m, i) => (m.ts - ms[i].ts) / 60000);
    return { month: mo, messages: ms.length, medianGapMinutes: Math.round(median(gaps)) };
  });
  const busiest = timeline.slice().sort((a, b) => b.messages - a.messages)[0];
  const quietest = timeline.slice().sort((a, b) => a.messages - b.messages)[0];

  // 2. who drives
  const sessions = [];
  let cur = null;
  for (const m of messages) {
    if (!cur || (m.ts - cur.last) / 3600 >= SESSION_GAP) { cur = { opener: m.author, closer: m.author, count: 1, last: m.ts, month: monthOf(m.ts) }; sessions.push(cur); }
    else { cur.closer = m.author; cur.count++; cur.last = m.ts; }
  }
  const opens = { [A]: 0, [B]: 0 };
  const closes = { [A]: 0, [B]: 0 };
  for (const s of sessions) { opens[s.opener] = (opens[s.opener] || 0) + 1; closes[s.closer] = (closes[s.closer] || 0) + 1; }
  const half = Math.floor(sessions.length / 2);
  const openShare = (list) => { const o = { [A]: 0, [B]: 0 }; for (const s of list) o[s.opener] = (o[s.opener] || 0) + 1; return list.length ? Math.round(((Math.max(o[A], o[B]) / list.length) * 100)) : 0; };
  const drivers = { sessions: sessions.length, opens, closes, leadShareFirstHalf: openShare(sessions.slice(0, half)), leadShareSecondHalf: openShare(sessions.slice(half)) };

  // 3. reply behaviour
  const reply = {};
  for (const side of sides) {
    const gaps = [];
    for (let i = 1; i < messages.length; i++) if (messages[i].author === side && messages[i - 1].author !== side) gaps.push((messages[i].ts - messages[i - 1].ts) / 60);
    reply[side] = { n: gaps.length, medianMinutes: Math.round(median(gaps)), p90Minutes: Math.round(p90(gaps)), under1m: Math.round((gaps.filter((g) => g <= 1).length / Math.max(1, gaps.length)) * 100), over60m: Math.round((gaps.filter((g) => g > 60).length / Math.max(1, gaps.length)) * 100) };
  }

  // 4. conflict and repair as events
  const CONFLICT = ['مش', 'زعلان', 'زعلانه', 'غلط', 'سيبني', 'كفاية', 'مش عاجبني', 'استفز'];
  const REPAIR = ['اسف', 'اسفه', 'معلش', 'حقك', 'معلش يا'];
  const events = [];
  for (let i = 0; i < messages.length; i++) {
    const t = messages[i].text;
    if (!CONFLICT.some((c) => t.includes(c))) continue;
    const start = i;
    let repairAt = null;
    for (let j = i; j < Math.min(messages.length, i + 40); j++) {
      if (REPAIR.some((c) => messages[j].text.includes(c))) { repairAt = j; break; }
    }
    events.push({ month: monthOf(messages[i].ts), index: i, repaired: repairAt !== null, repairLagMessages: repairAt === null ? null : repairAt - start });
    i += 20;
  }
  const conflict = { events: events.length, repaired: events.filter((e) => e.repaired).length, medianRepairLagMessages: median(events.filter((e) => e.repaired).map((e) => e.repairLagMessages)), byMonth: Object.entries(events.reduce((acc, e) => { acc[e.month] = (acc[e.month] || 0) + 1; return acc; }, {})) };

  // 5. topic words per side, and words only one side uses
  const STOP = new Set(['انا', 'انت', 'انتي', 'مش', 'في', 'من', 'على', 'اللي', 'ده', 'دي', 'ايه', 'هو', 'هي', 'و', 'بس', 'لا', 'يعني', 'كده', 'عشان', 'لو', 'كان', 'كانت', 'مفيش', 'فيه', 'ايوة', 'اه', 'طب', 'بقى', 'كل', 'حاجة']);
  const words = {};
  for (const side of sides) words[side] = new Map();
  for (const m of messages) {
    const bag = words[m.author] || words[sides[0]];
    for (const w of tokenize(m.text)) {
      if (w.length < 3 || STOP.has(w)) continue;
      bag.set(w, (bag.get(w) || 0) + 1);
    }
  }
  const top = (map, n = 8) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w, c]) => ({ w, c }));
  const exclusive = sides.map((side) => {
    const other = sides.find((s) => s !== side);
    const mine = words[side] || new Map();
    const theirs = words[other] || new Map();
    return { side, words: [...mine.entries()].filter(([w, c]) => c >= 5 && !(theirs.get(w) >= c * 0.3)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w, c]) => ({ w, c })) };
  });
  const topics = { perSide: sides.map((s) => ({ side: s, top: top(words[s] || new Map()) })), exclusive };

  // 6. drift: the month where each side's length or initiation moved most
  const drift = [];
  for (const side of sides) {
    const perMonth = months.map((mo) => {
      const ms = byMonth.get(mo).filter((m) => m.author === side);
      return { month: mo, avgWords: ms.length ? Math.round(ms.reduce((s, m) => s + tokenize(m.text).length, 0) / ms.length) : 0, messages: ms.length };
    });
    const avg = perMonth.reduce((s, x) => s + x.avgWords, 0) / Math.max(1, perMonth.length);
    const worst = perMonth.slice().sort((a, b) => Math.abs(b.avgWords - avg) - Math.abs(a.avgWords - avg))[0];
    drift.push({ side, baselineAvgWords: Math.round(avg), month: worst ? worst.month : null, monthAvgWords: worst ? worst.avgWords : null, delta: worst ? Math.round(worst.avgWords - avg) : 0 });
  }

  return { timeline, busiest, quietest, drivers, reply, conflict, topics, drift };
}

const corpus = JSON.parse(fs.readFileSync(CORPUS, 'utf8'));
chats.forEach((messages, i) => {
  const target = corpus.chats[i];
  if (!target) return;
  const d = deep(messages);
  // party names become طرف أ / طرف ب, exactly like the rest of the file
  const names = [...new Set(messages.map((m) => m.author))].slice(0, 2);
  const map = (x) => (x === names[0] ? 'طرف أ' : x === names[1] ? 'طرف ب' : x);
  const fix = (o) => JSON.parse(JSON.stringify(o).replace(/"[^"]*"/g, (q) => q)); // keep structure
  target.deep = {
    timeline: d.timeline,
    busiest: d.busiest,
    quietest: d.quietest,
    drivers: { sessions: d.drivers.sessions, opens: Object.fromEntries(Object.entries(d.drivers.opens).map(([k, v]) => [map(k), v])), closes: Object.fromEntries(Object.entries(d.drivers.closes).map(([k, v]) => [map(k), v])), leadShareFirstHalf: d.drivers.leadShareFirstHalf, leadShareSecondHalf: d.drivers.leadShareSecondHalf },
    reply: Object.fromEntries(Object.entries(d.reply).map(([k, v]) => [map(k), v])),
    conflict: d.conflict,
    topics: { perSide: d.topics.perSide.map((x) => ({ side: map(x.side), top: x.top })), exclusive: d.topics.exclusive.map((x) => ({ side: map(x.side), words: x.words })) },
    drift: d.drift.map((x) => ({ ...x, side: map(x.side) })),
  };
});
fs.writeFileSync(CORPUS, JSON.stringify(corpus));
console.log('deepened', chats.length, 'chats · corpus', (fs.statSync(CORPUS).size / 1024).toFixed(0) + 'KB');
