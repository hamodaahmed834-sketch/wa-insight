// Topics: what the conversation is about.
//
// The lexicon below is a DRAFT. It is here so the engine produces something on
// the first export, and it is meant to be reshaped by the real chats: whatever
// topics the exports actually contain should replace these, and the ones that
// never fire should be deleted rather than kept for completeness.

export const TOPIC_LEXICON = [
  { id: 'price', name: 'السعر والتفاوض', cues: ['بكام', 'السعر', 'سعره', 'كام', 'خصم', 'اخر سعر', 'غالي', 'رخيص', 'تخفيض', 'عرض'] },
  { id: 'delivery', name: 'التوصيل والشحن', cues: ['التوصيل', 'الشحن', 'بيوصل', 'مندوب', 'شحنة', 'اوردر', 'وصل', 'استلم'] },
  { id: 'time', name: 'الموعد والوقت', cues: ['امتى', 'الساعة', 'بكرة', 'النهاردة', 'معاد', 'موعد', 'اتأخر', 'هتأخر', 'استنى'] },
  { id: 'quality', name: 'جودة المنتج', cues: ['جودة', 'اصلي', 'تقليد', 'خامة', 'عيب', 'مش زي', 'بايظ', 'استخدام'] },
  { id: 'payment', name: 'الدفع والفلوس', cues: ['فلوس', 'دفع', 'تحويل', 'فودافون كاش', 'انستاباي', 'فيزا', 'متبقي', 'حساب', 'مبلغ'] },
  { id: 'complaint', name: 'الشكوى والاسترجاع', cues: ['شكوى', 'مش راضي', 'استرجاع', 'ارجع', 'رجعولي', 'تعويض', 'مش عاجبني'] },
  { id: 'warranty', name: 'الضمان والصيانة', cues: ['ضمان', 'صيانة', 'تصليح', 'قطع غيار', 'باظ'] },
  { id: 'order', name: 'الطلب والكمية', cues: ['عايز اطلب', 'اطلب', 'الكمية', 'عدد', 'قطعة', 'كرتونة', 'هاخد'] },
  { id: 'address', name: 'العنوان واللوكيشن', cues: ['العنوان', 'لوكيشن', 'فين', 'مكان', 'شارع', 'منطقة', 'فرع'] },
  { id: 'invoice', name: 'الفاتورة والحساب', cues: ['فاتورة', 'ايصال', 'حساب', 'اجمالي', 'باقي'] },
  { id: 'service', name: 'التعامل والخدمة', cues: ['خدمة', 'تعامل', 'موظف', 'رد', 'بيردوا', 'محترم', 'مش محترم'] },
  { id: 'job', name: 'الشغل والوظيفة', cues: ['شغل', 'وظيفة', 'شركة', 'مرتب', 'مقابلة', 'سي في', 'انترفيو', 'مدير'] },
  { id: 'study', name: 'الدراسة والكورس', cues: ['كورس', 'دراسة', 'جامعة', 'امتحان', 'محاضرة', 'مذاكرة', 'مشروع تخرج'] },
  { id: 'family', name: 'العيلة والبيت', cues: ['ماما', 'بابا', 'اخويا', 'اختي', 'البيت', 'العيلة', 'خالتي', 'عمي'] },
  { id: 'health', name: 'الصحة', cues: ['دكتور', 'مرض', 'تعبان', 'دوا', 'مستشفى', 'تحليل', 'صحية'] },
  { id: 'travel', name: 'السفر', cues: ['سفر', 'تذكرة', 'مطار', 'فيزا', 'رحله', 'فندق', 'باسبور'] },
  { id: 'rent', name: 'السكن والإيجار', cues: ['ايجار', 'شقة', 'سكن', 'غرفة', 'عقد', 'مقدم'] },
  { id: 'deal', name: 'الاتفاق والعقد', cues: ['اتفقنا', 'اتفاق', 'عقد', 'شروط', 'مكتوب', 'توقيع'] },
  { id: 'followup', name: 'المتابعة والتأكيد', cues: ['متأكد', 'تأكيد', 'متابعة', 'فكرتني', 'لسه', 'وصلت'] },
  { id: 'social', name: 'مجاملة وتحية', cues: ['ازيك', 'عامل ايه', 'صباح', 'مسا', 'وحشتني', 'سلام', 'شكرا'] },
  { id: 'apology', name: 'اعتذار وصلح', cues: ['اسف', 'اسفة', 'معلش', 'حقك عليا', 'سامحني', 'خلينا نتصالح'] },
  { id: 'jealousy', name: 'غيرة وشك', cues: ['بتكلم مين', 'مين دي', 'مين ده', 'غيران', 'بتخوني', 'بشك فيك'] },
  { id: 'feelings', name: 'مشاعر وزعل', cues: ['زعلان', 'مضايق', 'وجعني', 'تعبان منك', 'مش قادر'] },
  { id: 'money', name: 'فلوس ودين', cues: ['سلفني', 'دين', 'فلوسي', 'هسدد', 'مبلغ', 'قرض'] },
  { id: 'transport', name: 'العربية والمواصلات', cues: ['عربية', 'تاكسي', 'اوبر', 'بنزين', 'مشوار', 'طريق'] },
  { id: 'tech', name: 'الموبايل والتقنية', cues: ['موبايل', 'لابتوب', 'تطبيق', 'نت', 'واي فاي', 'شاحن', 'بطارية'] },
  { id: 'food', name: 'الأكل والمطعم', cues: ['اكل', 'مطعم', 'اوردر اكل', 'كافيه', 'قهوة', 'عشاء', 'فطار'] },
  { id: 'clothes', name: 'اللبس', cues: ['هدوم', 'مقاس', 'قماش', 'جزمة', 'لبس', 'شوز'] },
  { id: 'socialmedia', name: 'السوشيال ميديا', cues: ['فيسبوك', 'انستجرام', 'تيك توك', 'بوست', 'جروب', 'لايك'] },
];

const NORMALIZE = (t) =>
  String(t || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .toLowerCase();

export function detectTopics(messages) {
  const hits = new Map();
  for (const topic of TOPIC_LEXICON) {
    const cues = topic.cues.map(NORMALIZE);
    const matched = [];
    for (const m of messages) {
      const t = NORMALIZE(m.text);
      const found = cues.filter((c) => t.includes(c));
      if (found.length) matched.push({ index: m.index, text: m.text, cues: found.slice(0, 3) });
    }
    if (matched.length) hits.set(topic.id, { topic, matched });
  }
  const total = messages.length || 1;
  return [...hits.values()]
    .map(({ topic, matched }) => ({
      id: topic.id,
      name: topic.name,
      messages: matched.length,
      share: Number((matched.length / total).toFixed(2)),
      cues: [...new Set(matched.flatMap((m) => m.cues))].slice(0, 6),
      examples: matched.slice(0, 2),
    }))
    .sort((a, b) => b.messages - a.messages);
}
