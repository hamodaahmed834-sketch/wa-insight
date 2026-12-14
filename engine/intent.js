// Intent: why the person wrote. Buy / complaint / question, plus what's left.
//
// This is the question a shop owner or a support agent actually asks of a chat,
// so it is scored separately from emotion: a polite message can be a complaint,
// and a blunt one can be a buying question.

export const INTENTS = ['شراء', 'شكوى', 'استفسار', 'أخرى'];

const CUES = {
  'شراء': [
    ['عايز اشتري', 1], ['عاوز اشتري', 1], ['ناوي اشتري', 0.9], ['هشتري', 0.9],
    ['بكام', 1], ['السعر كام', 1], ['سعره كام', 1], ['كام واحد', 0.7], ['اخر سعر', 1],
    ['متوفر', 0.9], ['موجود عندكم', 0.9], ['عندكم', 0.6], ['فيه منه', 0.7],
    ['عايز اطلب', 1], ['اطلب', 0.6], ['اوردر', 0.8], ['احجز', 0.8], ['هاخد', 0.7],
    ['الكمية', 0.7], ['خصم', 0.8], ['عرض', 0.5], ['ابعتلي', 0.5], ['هاته', 0.6],
    ['محتاج منه', 0.8], ['عايز منه', 0.9], ['الشحن كام', 0.9], ['التوصيل بكام', 0.9],
  ],
  'شكوى': [
    ['مش راضي', 1], ['مش راضية', 1], ['زعلان', 0.7], ['اتأخر', 0.8], ['اتأخرت', 0.8],
    ['غلط', 0.8], ['عيب', 0.9], ['مش زي', 0.9], ['مش زي ما', 1], ['استرجاع', 1],
    ['ارجع الحاجة', 1], ['فلوسي', 0.9], ['رجعولي', 0.9], ['شكوى', 1], ['هشتكي', 1],
    ['مش شغال', 1], ['بايظ', 1], ['خربان', 1], ['وحش', 0.7], ['نصب', 1],
    ['مش محترم', 0.9], ['مضايق', 0.7], ['تعبان من', 0.6], ['مش عاجبني', 0.9],
    ['مش مفيد', 0.7], ['كدب', 0.8], ['مش امين', 0.9], ['مش دقيق', 0.7],
  ],
  'استفسار': [
    ['هل', 0.7], ['ايه', 0.5], ['إيه', 0.5], ['فين', 0.8], ['امتى', 0.8], ['إمتى', 0.8],
    ['ازاي', 0.8], ['إزاي', 0.8], ['كام', 0.6], ['ممكن', 0.5], ['ينفع', 0.7],
    ['ليه', 0.7], ['مين', 0.7], ['بتشتغلوا امتى', 0.9], ['مواعيد العمل', 0.9],
    ['فيه فرع', 0.9], ['العنوان فين', 0.9], ['بتوصلوا لفين', 0.9], ['الضمان', 0.7],
  ],
};

function normalizeWords(text) {
  return String(text || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .toLowerCase();
}

export function scoreMessageIntent(text) {
  const t = normalizeWords(text);
  const scores = { 'شراء': 0, 'شكوى': 0, 'استفسار': 0 };
  const evidence = { 'شراء': [], 'شكوى': [], 'استفسار': [] };
  for (const [intent, cues] of Object.entries(CUES)) {
    for (const [phrase, weight] of cues) {
      if (t.includes(normalizeWords(phrase))) {
        scores[intent] += weight;
        evidence[intent].push(phrase);
      }
    }
  }
  if (/[?؟]/.test(String(text || ''))) {
    scores['استفسار'] += 0.5;
    evidence['استفسار'].push('علامة سؤال');
  }
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  return {
    intent: total === 0 ? 'أخرى' : best[0],
    score: Number(best[1].toFixed(2)),
    share: total === 0 ? 0 : Number((best[1] / total).toFixed(2)),
    scores,
    evidence: evidence[best[0]].slice(0, 3),
  };
}

// Conversation-level intent: the dominant one, with the counts behind it so a
// mixed chat (a question that turns into a complaint) is visible, not flattened.
export function conversationIntent(messages) {
  const counts = { 'شراء': 0, 'شكوى': 0, 'استفسار': 0, 'أخرى': 0 };
  const examples = { 'شراء': [], 'شكوى': [], 'استفسار': [], 'أخرى': [] };
  for (const m of messages) {
    const r = scoreMessageIntent(m.text);
    counts[r.intent]++;
    if (examples[r.intent].length < 3) examples[r.intent].push({ index: m.index, text: m.text });
  }
  const total = messages.length || 1;
  const ordered = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const [primary, primaryCount] = ordered[0];
  const share = Number((primaryCount / total).toFixed(2));
  return {
    primary,
    share,
    counts,
    distribution: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number((v / total).toFixed(2))])),
    examples: examples[primary],
    confidence: Number(Math.min(0.9, 0.35 + share * 0.6).toFixed(2)),
  };
}
