// Relationship-level findings: balanced or not, warm or cold, does it repair.
//
// Every finding is a probability statement with the messages behind it. Nothing
// here asserts what someone "really" feels or intends.

import { confidenceFromEvidence } from './confidence.js';

function rate(list, prefixes) {
  if (!list.length) return 0;
  return list.filter((m) => m.labels.some((l) => prefixes.some((p) => l.id.startsWith(p)))).length / list.length;
}

export function relationshipFindings(analysis, parties) {
  const findings = [];
  const msgs = analysis.messages;
  const n = msgs.length;
  if (!n || parties.length < 1) return findings;

  const a = parties[0];
  const b = parties[1] || null;

  // 1. who starts
  const starts = analysis.initiative.starts;
  const totalStarts = Object.values(starts).reduce((x, y) => x + y, 0);
  if (b && totalStarts >= 4) {
    const aShare = (starts[a.name] || 0) / totalStarts;
    const gap = Math.abs(aShare - 0.5);
    findings.push({
      id: 'initiative-balance',
      title: gap > 0.2 ? 'المبادرة غير متكافئة' : 'المبادرة متقاربة',
      detail:
        gap > 0.2
          ? `${aShare > 0.5 ? a.name : b.name} بيبدأ ${Math.round(Math.max(aShare, 1 - aShare) * 100)}٪ من المحادثات.`
          : `البداية متقسمة: ${a.name} ${Math.round(aShare * 100)}٪ و${b.name} ${Math.round((1 - aShare) * 100)}٪.`,
      confidence: confidenceFromEvidence(totalStarts, gap * 2),
      evidence: { totalStarts, aShare: Number(aShare.toFixed(2)) },
    });
  }

  // 2. warmth balance
  if (b) {
    const warmA = rate(msgs.filter((m) => m.author === a.name), ['warmth.', 'support.', 'longing.', 'flirt.']);
    const warmB = rate(msgs.filter((m) => m.author === b.name), ['warmth.', 'support.', 'longing.', 'flirt.']);
    const diff = Math.abs(warmA - warmB);
    findings.push({
      id: 'warmth-balance',
      title: diff > 0.15 ? 'الاهتمام مش متبادل بالدرجة نفسها' : 'الاهتمام متبادل',
      detail:
        diff > 0.15
          ? `${warmA > warmB ? a.name : b.name} بيرسل كلام دافي أكتر (${Math.round(Math.max(warmA, warmB) * 100)}٪ مقابل ${Math.round(Math.min(warmA, warmB) * 100)}٪).`
          : `نسبة الكلام الدافي متقاربة: ${Math.round(warmA * 100)}٪ و${Math.round(warmB * 100)}٪.`,
      confidence: confidenceFromEvidence(msgs.length, diff * 1.5),
      evidence: { warmA: Number(warmA.toFixed(2)), warmB: Number(warmB.toFixed(2)) },
    });
  }

  // 3. conflict and repair
  const conflictMsgs = msgs.filter((m) => m.labels.some((l) => l.id.startsWith('conflict.')));
  const repaired = analysis.episodes.filter((e) => e.type === 'conflict-repaired').length;
  const open = analysis.episodes.filter((e) => e.type === 'conflict').length;
  const reproachMsgs = msgs.filter((m) => m.labels.some((l) => l.id.startsWith('reproach.')));
  const conflictTitle =
    conflictMsgs.length === 0
      ? reproachMsgs.length
        ? 'فيه عتاب من غير خلاف مفتوح'
        : 'مفيش خلافات واضحة'
      : repaired
        ? 'فيه خلافات وبتتعالج'
        : 'فيه خلافات مفتوحة';
  findings.push({
    id: 'conflict-repair',
    title: conflictTitle,
    detail:
      conflictMsgs.length === 0
        ? reproachMsgs.length
          ? `${reproachMsgs.length} رسالة عتاب من غير مواجهة صريحة.`
          : 'مفيش رسايل خلاف في المحادثة دي.'
        : `${conflictMsgs.length} رسالة خلاف، و${repaired} موقف اتعالج و${open} لسه مفتوح.`,
    confidence: confidenceFromEvidence(conflictMsgs.length + reproachMsgs.length + repaired, 0.6),
    evidence: { conflictMsgs: conflictMsgs.length, repaired, open },
  });

  // 4. repeated pattern: the same reproach label three times or more
  const reproach = new Map();
  for (const m of msgs) for (const l of m.labels) if (l.id.startsWith('reproach.')) reproach.set(l.id, (reproach.get(l.id) || 0) + 1);
  const repeated = [...reproach.entries()].filter(([, c]) => c >= 3).sort((x, y) => y[1] - x[1])[0];
  if (repeated) {
    findings.push({
      id: 'repeated-pattern',
      title: 'نمط متكرر',
      detail: `«${repeated[0].split('.').pop()}» اتكرر ${repeated[1]} مرة، يعني نفس المشكلة بترجع.`,
      confidence: confidenceFromEvidence(repeated[1], 0.5),
      evidence: { label: repeated[0], count: repeated[1] },
    });
  }

  // 5. reply gap
  const gaps = msgs.map((m) => m.ctxHoursSinceOtherMessage).filter((x) => Number.isFinite(x));
  if (gaps.length >= 5) {
    const sorted = [...gaps].sort((x, y) => x - y);
    const med = sorted[Math.floor(sorted.length / 2)];
    findings.push({
      id: 'response-speed',
      title: med > 6 ? 'الردود بطيئة' : 'الردود سريعة',
      detail: `الوسيط بين الرسالة والرد ${med.toFixed(1)} ساعة.`,
      confidence: confidenceFromEvidence(gaps.length, 0.4),
      evidence: { medianHours: Number(med.toFixed(2)), samples: gaps.length },
    });
  }

  // 6. cold stretches
  const cold = msgs.filter((m) => m.labels.some((l) => l.id.startsWith('coldness.')));
  if (cold.length / n > 0.15) {
    findings.push({
      id: 'cold-share',
      title: 'برود ملحوظ',
      detail: `${Math.round((cold.length / n) * 100)}٪ من الرسايل فيها برود أو انسحاب.`,
      confidence: confidenceFromEvidence(cold.length, 0.5),
      evidence: { coldMessages: cold.length },
    });
  }

  // 7. sensitive content, counted, never quoted
  if (analysis.sensitiveCount > 0) {
    findings.push({
      id: 'sensitive-content',
      title: 'محتوى حساس موجود',
      detail: `${analysis.sensitiveCount} رسالة فيها محتوى حساس. مش بتتعرض في التقرير.`,
      confidence: confidenceFromEvidence(analysis.sensitiveCount, 0.3),
      evidence: { count: analysis.sensitiveCount },
    });
  }

  return findings.sort((x, y) => y.confidence - x.confidence);
}
