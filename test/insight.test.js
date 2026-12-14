// Tests for the WhatsApp insight engine.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWhatsApp } from '../parse.js';
import { analyzeChat } from '../engine/insight.js';
import { scoreMessageIntent } from '../engine/intent.js';
import { TOPIC_LEXICON } from '../engine/topics.js';
import { COUNTS, validate } from '../engine/taxonomy/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const sample = `‎[14/12/2026, 10:19:05 AM] أحمد: صباح الخير، عايز أستفسر عن المكنسة
‎[14/12/2026, 10:19:40 AM] خدمة العملاء: صباح النور يا فندم
‎[14/12/2026, 10:20:10 AM] أحمد: بكام؟
وصلت قبل كده من شهر
‎[14/12/2026, 10:21:00 AM] خدمة العملاء: <Media omitted>
‎[14/12/2026, 10:22:15 AM] أحمد: تمام، عايز أطلب واحدة`;
const parsed = parseWhatsApp(sample);
assert.equal(parsed.messages.length, 4, 'media line dropped, 4 messages kept');
assert.equal(parsed.messages[0].author, 'أحمد');
assert.ok(parsed.messages[2].text.includes('وصلت قبل كده'), 'a wrapped line stays with its message');
assert.ok(/^2026-12-14T10:19/.test(parsed.messages[0].time), 'bracket timestamp parsed: ' + parsed.messages[0].time);

assert.equal(scoreMessageIntent('بكام؟ وفيه خصم؟').intent, 'شراء');
assert.equal(scoreMessageIntent('مش راضي عن الخدمة وعايز استرجاع').intent, 'شكوى');
assert.equal(scoreMessageIntent('فين الفرع؟').intent, 'استفسار');

assert.ok(TOPIC_LEXICON.length >= 20, 'topic lexicon is a real draft, not a stub');
for (const t of TOPIC_LEXICON) assert.ok(t.id && t.name && t.cues.length >= 3, `topic ${t.id} needs cues`);

const demo = fs.readFileSync(path.join(HERE, '..', 'demo', 'sample-export.txt'), 'utf8');
const { messages } = parseWhatsApp(demo);
const report = analyzeChat(messages);

assert.equal(report.meta.messageCount, messages.length);
assert.ok(report.topics.length >= 3, 'topics are found');
assert.ok(['شراء', 'شكوى', 'استفسار', 'أخرى'].includes(report.intent.primary));
assert.ok(report.intent.counts['شراء'] > 0 && report.intent.counts['شكوى'] > 0, 'a chat that turns from buying into a complaint shows both');
assert.equal(report.tones.length, report.meta.parties.length, 'a tone per party');
assert.ok(report.problem.found, 'the complaint is found as the problem');
assert.ok(report.problem.text.includes('مش محترم'), 'the problem quotes the actual message');
assert.ok(report.summary.quotes.length > 0 && report.summary.quotes.length <= 5);

const texts = new Set(messages.map((m) => m.text));
for (const q of report.summary.quotes) assert.ok(texts.has(q.text), 'summary quote is a real message');

assert.equal(validate().ok, true);
assert.ok(COUNTS.l3 >= 500);

const dist = path.join(HERE, '..', 'dist', 'wa-insight.html');
assert.ok(fs.existsSync(dist), 'run python3 build.py first');
const html = fs.readFileSync(dist, 'utf8');
assert.ok(html.length > 100000, 'the single file carries the engine');
assert.ok(!/^\s*import\s+/m.test(html), 'no module import statements left: the file must open from disk');
assert.ok(html.includes('analyzeChat'), 'the engine is inlined');

console.log('parsed:', parsed.messages.length, 'messages');
console.log('topics:', report.topics.slice(0, 4).map((t) => t.name).join(' · '));
console.log('intent:', report.intent.primary, JSON.stringify(report.intent.counts));
console.log('problem:', report.problem.text.slice(0, 70));
console.log('tones:', report.tones.map((t) => `${t.party}=${t.tone}`).join(' | '));
console.log('all insight tests passed');
