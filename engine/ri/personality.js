// 11. Personality Patterns — repeated behavioural tendencies in the writing.
//
// These are linguistic indicators, not a psychological assessment: how much a
// person uses emoji, asks questions, gives orders, says warm things, flares up,
// jokes. Each one is a rate per hundred messages with a band, and the message
// count is printed next to it so a small sample is visible as a small sample.

import { round, share } from './stats.js';

const BANDS = [
  { max: 3, ar: 'قليل' },
  { max: 8, ar: 'متوسط' },
  { max: 100, ar: 'كثير' },
];

const band = (per100) => BANDS.find((b) => per100 <= b.max).ar;

export function run(ctx) {
  const { messages, parties } = ctx;
  const per = Object.fromEntries(
    parties.map((p) => [p, { n: 0, emojis: 0, exclam: 0, elong: 0, questions: 0, commands: 0, warm: 0, conflict: 0, laugh: 0, words: 0 }]),
  );
  for (const m of messages) {
    const r = per[m.author];
    if (!r) continue;
    r.n++;
    r.emojis += m.emojis;
    r.exclam += m.exclamations;
    if (m.elongation) r.elong++;
    if (m.isQuestion) r.questions++;
    if (m.isCommand) r.commands++;
    if (m.warmth || m.affection) r.warm++;
    if (m.conflict || m.reproach) r.conflict++;
    if (m.isLaugh) r.laugh++;
    r.words += m.words;
  }

  const out = {};
  const findings = [];
  for (const p of parties) {
    const r = per[p];
    const per100 = (n) => (r.n ? round((n / r.n) * 100, 1) : 0);
    const traits = {
      expressiveness: per100(r.emojis + r.exclam + r.elong),
      curiosity: per100(r.questions),
      dominance: per100(r.commands),
      warmth: per100(r.warm),
      volatility: per100(r.conflict),
      humor: per100(r.laugh),
    };
    out[p] = {
      messages: r.n,
      avgWords: r.n ? round(r.words / r.n, 1) : 0,
      traits,
      bands: Object.fromEntries(Object.entries(traits).map(([k, v]) => [k, band(v)])),
    };
  }

  const [a, b] = parties;
  if (b) {
    const dims = ['expressiveness', 'curiosity', 'dominance', 'warmth', 'volatility', 'humor'];
    const labels = { expressiveness: 'التعبير', curiosity: 'السؤال', dominance: 'الأوامر', warmth: 'الدفء', volatility: 'الانفعال', humor: 'الهزار' };
    const biggest = dims
      .map((d) => ({ d, gap: Math.abs(out[a].traits[d] - out[b].traits[d]) }))
      .sort((x, y) => y.gap - x.gap)[0];
    if (biggest && biggest.gap > 2) {
      const lead = out[a].traits[biggest.d] > out[b].traits[biggest.d] ? a : b;
      findings.push({
        text: `أكبر فرق بين الطرفين في ${labels[biggest.d]}: ${lead} أعلى بـ${round(biggest.gap, 1)} لكل ١٠٠ رسالة.`,
        confidence: round(Math.min(0.8, 0.35 + (per[a].n + per[b].n) / 800), 2),
      });
    }
  }

  return {
    key: 'personality',
    name: 'أنماط سلوكية متكررة',
    metrics: { perParty: out },
    findings,
    note: 'مؤشرات لغوية محسوبة من الرسايل، مش تشخيص نفسي.',
  };
}
