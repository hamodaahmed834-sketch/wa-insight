// 12. Relationship Dynamics — how the two of them actually run together.
//
// This engine reads the eleven before it and turns them into a small number of
// patterns plus one index. The index is not a verdict on the relationship: it is
// a weighted summary of measured components, each of which is printed next to it
// so the total can be argued with.

import { clamp, mean, round } from './stats.js';

export function run(ctx) {
  const { parties } = ctx;
  const [a, b] = parties;
  const init = ctx.initiation.metrics;
  const rec = ctx.reciprocity.metrics;
  const resp = ctx.response.metrics;
  const emo = ctx.emotional.metrics;
  const conf = ctx.conflict.metrics;
  const recon = ctx.reconciliation.metrics;
  const eng = ctx.engagement.metrics;
  const cons = ctx.consistency.metrics;

  // components, each 0-100
  const components = {
    reciprocity: rec.index,
    response: responseComponent(resp, a, b),
    warmth: warmthComponent(emo),
    conflict: conflictComponent(conf, recon),
    stability: cons.score,
    engagement: engagementComponent(eng),
  };
  const weights = { reciprocity: 0.25, response: 0.15, warmth: 0.2, conflict: 0.2, stability: 0.1, engagement: 0.1 };
  let total = 0;
  let used = 0;
  for (const [k, v] of Object.entries(components)) {
    if (v === null || v === undefined) continue;
    total += v * weights[k];
    used += weights[k];
  }
  const index = used ? round(total / used, 1) : null;

  // pursuit / withdrawal: who keeps starting while the other answers slowly
  const starts = init.starts || {};
  const pursuit = b
    ? {
        starter: (starts[a] || 0) >= (starts[b] || 0) ? a : b,
        startShare: Math.max(init.share?.[a] || 0, init.share?.[b] || 0),
        slowReplier: (resp[a]?.medianHours ?? 0) >= (resp[b]?.medianHours ?? 0) ? a : b,
        slowMedian: Math.max(resp[a]?.medianHours ?? 0, resp[b]?.medianHours ?? 0),
      }
    : null;

  const patterns = [];
  if (pursuit && pursuit.startShare >= 0.65) {
    patterns.push(`${pursuit.starter} هو اللي بيبدأ في ${Math.round(pursuit.startShare * 100)}٪ من المرات — نمط مطاردة من طرف واحد.`);
  }
  if (conf.episodes >= 3 && recon.resolutionRate !== null && recon.resolutionRate < 0.5) {
    patterns.push(`${conf.episodes} خلاف منهم ${recon.resolved} بس اتحلوا باعتذار — دورة خلاف مفتوحة.`);
  }
  if (conf.episodes >= 2 && recon.resolutionRate >= 0.7) {
    patterns.push(`دورة خلاف ← اعتذار ← رجوع: ${recon.resolved} من ${conf.episodes} خلاف اتحلوا.`);
  }
  if (eng.burstiness !== null && eng.burstiness > 1.2) {
    patterns.push(`الكلام متكتل: أيام كلام كتير وأيام سكوت (تشتت ${eng.burstiness}).`);
  }
  if (rec.alternationRate !== null && rec.alternationRate < 0.35) {
    patterns.push(`الردود مش متبادلة بسرعة: التبديل بين الطرفين ${Math.round(rec.alternationRate * 100)}٪ بس.`);
  }
  if (emo.perParty && b) {
    const warmA = emo.perParty[a].positiveShare;
    const warmB = emo.perParty[b].positiveShare;
    if (Math.abs(warmA - warmB) > 0.15) {
      patterns.push(`فرق واضح في التعبير العاطفي: ${warmA > warmB ? a : b} أعلى.`);
    }
  }

  return {
    key: 'dynamics',
    name: 'طبيعة التفاعل بين الطرفين',
    metrics: { index, components, weights, pursuit, patterns: patterns.slice(0, 6) },
    findings: patterns.slice(0, 3).map((p) => ({ text: p, confidence: 0.6 })),
  };
}

function responseComponent(resp, a, b) {
  const values = [resp[a]?.answerRate, resp[b]?.answerRate].filter((x) => x !== null && x !== undefined);
  if (!values.length) return null;
  const speed = [resp[a]?.within1h, resp[b]?.within1h].filter((x) => x !== null && x !== undefined);
  const rate = mean(values) * 100;
  const fast = speed.length ? mean(speed) * 100 : 50;
  return round(clamp(rate * 0.6 + fast * 0.4), 1);
}

function warmthComponent(emo) {
  const shares = Object.values(emo.perParty || {}).map((p) => p.positiveShare);
  if (!shares.length) return null;
  return round(clamp(mean(shares) * 100 * 2.5), 1);
}

function conflictComponent(conf, recon) {
  const per100 = conf.per100 ?? 0;
  const base = clamp(100 - per100 * 12);
  const resolution = recon.resolutionRate === null || recon.resolutionRate === undefined ? 0.5 : recon.resolutionRate;
  return round(clamp(base * 0.6 + resolution * 100 * 0.4), 1);
}

function engagementComponent(eng) {
  if (eng.activeShare === null || eng.activeShare === undefined) return null;
  const activity = eng.activeShare * 100;
  const realtime = (eng.realtimeShare || 0) * 100;
  return round(clamp(activity * 0.6 + realtime * 0.4), 1);
}
