// Tests for the relationship-intelligence engine.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWhatsApp } from '../parse.js';
import { analyzeRelationship } from '../engine/ri/index.js';
import { featuresOf } from '../engine/ri/features.js';
import { median } from '../engine/ri/stats.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---- parser: both WhatsApp locales
const arabicLocale = `‎[14/12/2026, 10:19:05 AM] أحمد: صباح الخير
‎[14/12/2026, 10:19:40 AM] سارة: صباح النور
تم تعديل هذه الرسالة
‎[14/12/2026, 10:20:10 AM] أحمد: بكام؟
وصلت قبل كده
‎[14/12/2026, 10:21:00 AM] سارة: <Media omitted>
‎[14/12/2026, 10:22:15 AM] أحمد: تمام`;
const a = parseWhatsApp(arabicLocale);
assert.equal(a.messages.length, 4, 'media dropped, 4 kept');
assert.equal(a.messages[0].author, 'أحمد');
assert.ok(a.messages[2].text.includes('وصلت قبل كده'), 'wrapped line stays with its message');
assert.ok(!a.messages.some((m) => m.text.includes('تم تعديل')), 'edit markers never become messages');

const englishLocale = `[08/01/2026, 7:47:49 PM] Little Queen: اني استوري
[08/01/2026, 7:49:47 PM] زعلان: لا`;
const b = parseWhatsApp(englishLocale);
assert.equal(b.messages.length, 2);
assert.equal(b.messages[0].time, '2026-01-08T19:47:49');

// a phone number as the contact name is masked, never treated as a person's name
const withNumber = parseWhatsApp('[08/01/2026, 7:47:49 PM] +201000000000: أهلا');
assert.equal(withNumber.messages[0].author, '[رقم]');

// ---- features
const f = featuresOf('مش زعلان بس كلامك وجعني؟ 😞');
assert.equal(f.isQuestion, true);
assert.equal(f.reproach, true);
assert.equal(f.emojis, 1);

// ---- the twelve engines on a controlled chat
const chat = [
  { author: 'أ', text: 'صباح الخير، عاملة ايه', time: '2026-01-01T09:00:00' },
  { author: 'ب', text: 'تمام', time: '2026-01-01T15:00:00' },
  { author: 'أ', text: 'انا مستني من امبارح ومفيش رد', time: '2026-01-01T15:05:00' },
  { author: 'ب', text: 'معلش كنت مشغولة', time: '2026-01-01T15:10:00' },
  { author: 'أ', text: 'كل مرة نفس الحكاية', time: '2026-01-01T15:12:00' },
  { author: 'ب', text: 'انا اسفة والله', time: '2026-01-01T15:20:00' },
  { author: 'أ', text: 'ماشي', time: '2026-01-01T15:25:00' },
  { author: 'ب', text: 'وحشتني والله', time: '2026-01-02T10:00:00' },
];
const r = analyzeRelationship(chat);
assert.equal(r.meta.engines, 12, 'all twelve engines run');
assert.equal(r.meta.parties.length, 2);
assert.ok(r.index >= 0 && r.index <= 100);
assert.ok(r.engines.every((e) => e.metrics && Array.isArray(e.findings)), 'every engine returns metrics and findings');

const byKey = Object.fromEntries(r.engines.map((e) => [e.key, e]));
assert.equal(byKey.initiation.metrics.starts['أ'] >= 1, true, 'initiation attributes starts');
assert.ok(byKey.conflict.metrics.episodes >= 1, 'the fight is detected');
assert.ok(byKey.reconciliation.metrics.resolved >= 1, 'the apology is found');
assert.ok(byKey.response.metrics['ب'].medianHours > byKey.response.metrics['أ'].medianHours, 'slow replier is measured');
assert.ok(byKey.personality.metrics.perParty['أ'].traits.volatility > 0);

// determinism: same messages, same report
const r2 = analyzeRelationship(chat);
assert.deepEqual(r.engines.map((e) => e.metrics), r2.engines.map((e) => e.metrics), 'the report is deterministic');

// ---- the offline build carries the whole engine
const dist = path.join(HERE, '..', 'dist', 'wa-insight.html');
assert.ok(fs.existsSync(dist), 'run python3 build.py first');
const html = fs.readFileSync(dist, 'utf8');
assert.ok(html.length > 120000);
assert.ok(!/^\s*import\s+/m.test(html), 'no module imports left: the file must open from disk');
for (const key of ['initiation', 'response', 'reciprocity', 'emotional', 'conflict', 'reconciliation', 'engagement', 'consistency', 'changes', 'context', 'personality', 'dynamics']) {
  assert.ok(html.includes(key), `bundle carries the ${key} engine`);
}
assert.ok(html.includes('اختبر جملة'), 'the sentence tester ships with the page');

console.log('parsed:', a.messages.length, '| engines:', r.meta.engines, '| index:', r.index, '| computed in', r.meta.computedInMs, 'ms');
console.log('conflict episodes:', byKey.conflict.metrics.episodes, '| resolved:', byKey.reconciliation.metrics.resolved);
console.log('all engine tests passed');
