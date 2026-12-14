// Content that needs care: it is real in Egyptian chats, but it must never leak
// into a report without a deliberate decision. Every label here is marked
// sensitive by the taxonomy index, and the site never shows it by default.

export const SENSITIVE_DOMAINS = [
  {
    id: 'sensitive',
    name: 'محتوى حساس',
    en: 'sensitive',
    def: 'كلام جريء أو مؤذي بيتعامل بحرص',
    sensitive: true,
    l2: [
      {
        id: 'intimate',
        name: 'كلام جريء',
        def: 'كلام جنسي أو قريب منه',
        sensitive: true,
        labels: [
          ['explicit', 'كلام صريح', 'وصف جنسي مباشر'],
          ['innuendo', 'تلميح جنسي', 'تلميح مش صريح'],
          ['body-talk', 'كلام في الجسد', 'وصف جسدي'],
          ['invitation', 'دعوة جريئة', 'دعوة للقاء بغرض جنسي'],
          ['fantasy', 'تخيل جريء', 'كلام عن تخيل'],
        ],
      },
      {
        id: 'harassment',
        name: 'تحرش',
        def: 'كلام غير مرحب به',
        sensitive: true,
        labels: [
          ['unwanted', 'كلام مش مرحب', 'الطرف التاني رفض'],
          ['persistent', 'إصرار بعد رفض', 'بيكرر بعد ما اترفض'],
          ['objectifying', 'تشييء', 'بيتكلم عنه كجسد'],
          ['explicit-request', 'طلب صريح', 'طلب جريء مباشر'],
        ],
      },
      {
        id: 'profanity',
        name: 'شتيمة',
        def: 'ألفاظ نابية',
        sensitive: true,
        labels: [
          ['swear', 'سبة صريحة', 'شتيمة واضحة'],
          ['family-insult', 'سبة أهل', 'شتيمة في الأهل'],
          ['religious-insult', 'سبة دين', 'شتيمة في الدين'],
          ['mild-swear', 'سبة خفيفة', 'كلمة نابية مخففة'],
        ],
      },
      {
        id: 'threat-real',
        name: 'تهديد حقيقي',
        def: 'تهديد خارج نطاق الخلاف العادي',
        sensitive: true,
        labels: [
          ['violence', 'تهديد بالعنف', 'كلام عن إيذاء جسدي'],
          ['legal', 'تهديد قانوني', 'كلام عن محكمة أو شرطة'],
          ['blackmail', 'ابتزاز', 'تهديد بفضح حاجة'],
          ['self-harm', 'إيذاء النفس', 'كلام عن إيذاء نفسه'],
        ],
      },
      {
        id: 'privacy',
        name: 'خصوصية',
        def: 'معلومات شخصية',
        sensitive: true,
        labels: [
          ['address', 'عنوان', 'مكان سكن'],
          ['money-detail', 'تفاصيل مالية', 'أرقام أو حسابات'],
          ['health-detail', 'تفاصيل صحية', 'مرض أو دواء'],
        ],
      },
    ],
  },
];
