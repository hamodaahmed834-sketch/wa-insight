// Topics: what the conversation is about.
//
// Retuned on 17 real exports / 110k messages. What changed and why:
//   - kept the topics that actually fire on his chats;
//   - added «جملة محايد · بلا فعل», «جملة مرح · بلا فعل» and «جملة محايد · بلا فعل», which recur heavily
//     and were missing from the first draft;
//   - narrowed «جملة محايد · بلا فعل» to real quality words: «جملة محايد · تحذير» was matching «جملة محايد · تحذير»;
//   - disabled the business-only topics that never fired on personal chats
//     (السفر، الضمان، السكن، الاتفاق، فلوس ودين) — kept here, marked off, so a
//     business corpus can turn them back on instead of me deleting the work.
//
// Matching is whole-word (see words.js): "نت" must not match "انت".

export const TOPIC_LEXICON = [
  { id: 'love', name: 'حب ومودة', scope: 'both', enabled: true, cues: ['بحبك', 'بحب', 'قلبي', 'روحي', 'حبيبي', 'حبيبتي', 'عشق', 'غرام', 'حبيبة'] },
  { id: 'family', name: 'العيلة والبيت', scope: 'both', enabled: true, cues: ['ماما', 'بابا', 'اخويا', 'اختي', 'البيت', 'العيلة', 'خالتي', 'عمي', 'ابن', 'بنت', 'جوز'] },
  { id: 'followup', name: 'المتابعة والتأكيد', scope: 'both', enabled: true, cues: ['متأكد', 'تأكيد', 'متابعة', 'فكرتني', 'لسه', 'وصلت', 'رد عليا', 'شوف'] },
  { id: 'time', name: 'الموعد والوقت', scope: 'both', enabled: true, cues: ['امتى', 'الساعة', 'بكرة', 'النهاردة', 'معاد', 'موعد', 'اتأخر', 'هتأخر', 'استنى'] },
  { id: 'greeting', name: 'مجاملة وتحية', scope: 'both', enabled: true, cues: ['ازيك', 'عامل ايه', 'صباح', 'مسا', 'سلام', 'شكرا', 'تسلم'] },
  { id: 'apology', name: 'اعتذار وصلح', scope: 'both', enabled: true, cues: ['اسف', 'اسفة', 'معلش', 'حقك عليا', 'سامحني', 'خلينا نتصالح', 'متزعلش'] },
  { id: 'location', name: 'العنوان واللوكيشن', scope: 'both', enabled: true, cues: ['العنوان', 'لوكيشن', 'فين', 'مكان', 'شارع', 'منطقة', 'فرع'] },
  { id: 'feelings', name: 'مشاعر وزعل', scope: 'both', enabled: true, cues: ['زعلان', 'مضايق', 'وجعني', 'تعبان منك', 'مش قادر', 'حزين', 'زعلانة'] },
  { id: 'laughter', name: 'ضحك وهزار', scope: 'both', enabled: true, cues: ['هههه', 'بتهزر', 'ضحك', 'ميت من الضحك', 'كوميدي', 'بتضحكني'] },
  { id: 'calls', name: 'مكالمات وصوتيات', scope: 'both', enabled: true, cues: ['مكالمة', 'اتصل', 'كلمني', 'رن', 'فيديو', 'صوتية', 'تسجيل', 'بصوتك'] },
  { id: 'study', name: 'الدراسة والكورس', scope: 'both', enabled: true, cues: ['كورس', 'دراسة', 'جامعة', 'امتحان', 'محاضرة', 'مذاكرة', 'مشروع تخرج'] },
  { id: 'food', name: 'الأكل والمطعم', scope: 'both', enabled: true, cues: ['اكل', 'مطعم', 'كافيه', 'قهوة', 'عشاء', 'فطار', 'غدا'] },
  { id: 'price', name: 'السعر والتفاوض', scope: 'business', enabled: true, cues: ['بكام', 'السعر', 'سعره', 'خصم', 'غالي', 'رخيص', 'اخر سعر'] },
  { id: 'health', name: 'الصحة', scope: 'both', enabled: true, cues: ['دكتور', 'مرض', 'تعبان', 'دوا', 'مستشفى', 'تحليل', 'صحية'] },
  { id: 'service', name: 'التعامل والخدمة', scope: 'both', enabled: true, cues: ['خدمة', 'تعامل', 'موظف', 'بيردوا', 'محترم', 'مش محترم', 'قلة احترام'] },
  { id: 'job', name: 'الشغل والوظيفة', scope: 'both', enabled: true, cues: ['شغل', 'وظيفة', 'شركة', 'مرتب', 'مقابلة', 'سي في', 'مدير'] },
  { id: 'clothes', name: 'اللبس', scope: 'both', enabled: true, cues: ['هدوم', 'مقاس', 'قماش', 'جزمة', 'لبس', 'شوز'] },
  { id: 'socialmedia', name: 'السوشيال ميديا', scope: 'both', enabled: true, cues: ['فيسبوك', 'انستجرام', 'تيك توك', 'بوست', 'جروب', 'لايك', 'ستوري'] },
  { id: 'order', name: 'الطلب والكمية', scope: 'business', enabled: true, cues: ['عايز اطلب', 'الكمية', 'عدد', 'قطعة', 'كرتونة', 'هاخد'] },
  { id: 'jealousy', name: 'غيرة وشك', scope: 'both', enabled: true, cues: ['بتكلم مين', 'مين دي', 'مين ده', 'غيران', 'بتخوني', 'بشك فيك'] },
  { id: 'complaint', name: 'الشكوى والاسترجاع', scope: 'business', enabled: true, cues: ['شكوى', 'مش راضي', 'استرجاع', 'رجعولي', 'تعويض', 'مش عاجبني'] },
  { id: 'tech', name: 'الموبايل والتقنية', scope: 'both', enabled: true, cues: ['موبايل', 'لابتوب', 'تطبيق', 'واي فاي', 'شاحن', 'بطارية', 'نت'] },
  { id: 'money', name: 'الفلوس والحساب', scope: 'both', enabled: true, cues: ['فلوس', 'دفع', 'تحويل', 'فودافون كاش', 'انستاباي', 'مبلغ', 'حساب'] },
  { id: 'transport', name: 'العربية والمواصلات', scope: 'both', enabled: true, cues: ['عربية', 'تاكسي', 'اوبر', 'بنزين', 'مشوار', 'طريق'] },
  { id: 'invoice', name: 'الفاتورة والايصال', scope: 'business', enabled: true, cues: ['فاتورة', 'ايصال', 'اجمالي', 'باقي'] },
  { id: 'quality', name: 'الجودة والخامة', scope: 'business', enabled: true, cues: ['جودة', 'خامة', 'اصلي', 'تقليد'] },
  { id: 'delivery', name: 'التوصيل والشحن', scope: 'business', enabled: true, cues: ['التوصيل', 'الشحن', 'مندوب', 'شحنة', 'استلم', 'وصل'] },

  // Never fired on personal chats (counts from the 110k corpus in the comment).
  { id: 'warranty', name: 'الضمان والصيانة', scope: 'business', enabled: false, cues: ['ضمان', 'صيانة', 'تصليح', 'قطع غيار', 'باظ'] }, // 13
  { id: 'travel', name: 'السفر', scope: 'both', enabled: false, cues: ['سفر', 'تذكرة', 'مطار', 'فيزا', 'رحله', 'فندق', 'باسبور'] }, // 19
  { id: 'rent', name: 'السكن والإيجار', scope: 'both', enabled: false, cues: ['ايجار', 'شقة', 'سكن', 'غرفة', 'عقد', 'مقدم'] }, // 22
  { id: 'loan', name: 'فلوس ودين', scope: 'both', enabled: false, cues: ['سلفني', 'دين', 'فلوسي', 'هسدد', 'قرض'] }, // 28
  { id: 'deal', name: 'الاتفاق والعقد', scope: 'business', enabled: false, cues: ['اتفقنا', 'اتفاق', 'عقد', 'شروط', 'مكتوب', 'توقيع'] }, // 43
];

import { tokenize, containsPhrase, preparePhrase } from './words.js';

const PREPARED_TOPICS = TOPIC_LEXICON.filter((t) => t.enabled).map((t) => ({
  ...t,
  prepared: t.cues.map((phrase) => ({ phrase, tokens: preparePhrase(phrase) })),
}));

export function detectTopics(messages) {
  const tokensByIndex = messages.map((m) => m.tokens || tokenize(m.text));
  const hits = [];
  const total = messages.length || 1;

  for (const topic of PREPARED_TOPICS) {
    const matched = [];
    for (let i = 0; i < messages.length; i++) {
      const tokens = tokensByIndex[i];
      const found = topic.prepared.filter((c) => containsPhrase(tokens, c.tokens)).map((c) => c.phrase);
      if (found.length) matched.push({ index: messages[i].index, text: messages[i].text, cues: found.slice(0, 3) });
    }
    if (!matched.length) continue;
    hits.push({
      id: topic.id,
      name: topic.name,
      scope: topic.scope,
      messages: matched.length,
      share: Number((matched.length / total).toFixed(3)),
      cues: [...new Set(matched.flatMap((m) => m.cues))].slice(0, 6),
      examples: matched.slice(0, 2),
    });
  }
  return hits.sort((a, b) => b.messages - a.messages);
}
