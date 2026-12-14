// 9. Behavioral Changes — the weeks where something shifted.
//
// Weekly buckets of median reply time, message volume and warmth rate. A shift
// is reported when a week differs from the corpus baseline by more than two
// standard deviations, and only the largest few are kept, so the output is a
// short list of moments rather than noise.

import { mean, median, monthKey, round, stdev, weekKey } from './stats.js';

export function run(ctx) {
  const { messages } = ctx;
  const weeks = new Map();
  for (const m of messages) {
    if (m.ts === null) continue;
    const k = weekKey(m.ts);
    const rec = weeks.get(k) || { week: k, n: 0, warm: 0, conflict: 0, replyHours: [] };
    rec.n++;
    if (m.warmth || m.affection) rec.warm++;
    if (m.conflict || m.reproach) rec.conflict++;
    if (m.gapFromPrev !== null && m.gapFromPrev <= 24 && !m.sameAuthorAsPrev) rec.replyHours.push(m.gapFromPrev);
    weeks.set(k, rec);
  }

  const list = [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)).filter((w) => w.n >= 20);
  const metrics = list.map((w) => ({
    week: w.week,
    messages: w.n,
    replyHours: median(w.replyHours),
    warmRate: w.n ? w.warm / w.n : 0,
    conflictRate: w.n ? w.conflict / w.n : 0,
  }));

  const shifts = [];
  const check = (key, label, higherIsBetter = true) => {
    const values = metrics.map((m) => m[key]).filter((x) => x !== null && Number.isFinite(x));
    if (values.length < 4) return;
    const base = mean(values);
    const sd = stdev(values);
    if (!sd) return;
    for (let i = 1; i < metrics.length; i++) {
      const prev = metrics[i - 1][key];
      const cur = metrics[i][key];
      if (prev === null || cur === null) continue;
      const z = (cur - base) / sd;
      if (Math.abs(z) < 2) continue;
      shifts.push({
        week: metrics[i].week,
        metric: label,
        from: round(prev, 2),
        to: round(cur, 2),
        direction: cur > prev ? 'زيادة' : 'نقص',
        z: round(z, 2),
        better: higherIsBetter ? cur > prev : cur < prev,
      });
    }
  };
  check('replyHours', 'وقت الرد (ساعة)', false);
  check('warmRate', 'نسبة الكلام الدافي');
  check('conflictRate', 'نسبة الخلاف', false);
  check('messages', 'عدد الرسايل');

  shifts.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  const top = shifts.slice(0, 5);

  const findings = [];
  if (top.length) {
    for (const s of top.slice(0, 2)) {
      findings.push({
        text: `تغير واضح في أسبوع ${s.week}: ${s.metric} من ${s.from} لـ${s.to} (${s.direction}).`,
        confidence: round(Math.min(0.85, 0.45 + Math.abs(s.z) / 10), 2),
      });
    }
  } else {
    findings.push({ text: 'مفيش تغيرات حادة في أسبوع واحد — السلوك ثابت على مستوى الأسابيع.', confidence: 0.6 });
  }

  return {
    key: 'changes',
    name: 'اكتشاف التغيرات المفاجئة',
    metrics: { weeks: metrics.length, shifts: top, series: metrics.slice(-40) },
    findings,
  };
}
