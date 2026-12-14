// Composite labels: a meaning that only exists because two things happen at once.
// "عتاب في شكل هزار" is not "عتاب" plus "هزار"; it is its own thing, and a
// single-label classifier can never say it. These labels are produced by the
// combiner in classify.js, never by a single cue.

export const COMPOSITE_DOMAINS = [
  {
    id: 'composite',
    name: 'معاني مركبة',
    en: 'composite',
    def: 'معنى ناتج عن اجتماع إشارتين أو أكتر',
    l2: [
      {
        id: 'reproach-humor',
        name: 'عتاب في هزار',
        def: 'زعل بيلبس شكل ضحك',
        labels: [
          ['sarcastic-reproach', 'عتاب ساخر', 'زعل متغطي بسخرية'],
          ['joking-blame', 'لوم هزار', 'بيلومه وهو بيضحك'],
          ['laughing-complaint', 'شكوى مضحكة', 'بيشتكي بأسلوب كوميدي'],
          ['passive-joke', 'تريقة زعلانة', 'تريقة فيها وجع'],
          ['fake-anger', 'زعل تمثيلي', 'زعل مش حقيقي'],
        ],
      },
      {
        id: 'apology-justify',
        name: 'اعتذار مع تبرير',
        def: 'بعتذر وفي نفس الوقت بيشرح',
        labels: [
          ['sorry-but', 'أسف بس', 'اعتذار مع تحفظ'],
          ['explain-apology', 'اعتذار مع شرح', 'بعتذر ويشرح السبب'],
          ['half-apology', 'اعتذار نصفي', 'بعتذر عن جزء'],
          ['apology-blame', 'اعتذار بلوم', 'بعتذر وبيلومه'],
        ],
      },
      {
        id: 'care-reproach',
        name: 'اهتمام مع عتاب',
        def: 'زعلان لأنه مهتم',
        labels: [
          ['worried-blame', 'خوف بلوم', 'زعلان لأنه خايف عليه'],
          ['caring-complaint', 'شكوى محبة', 'بيشتكي لأنه بيهتم'],
          ['protective-anger', 'غضب حماية', 'زعله من باب الخوف'],
          ['jealous-care', 'غيرة اهتمام', 'غيرة في سياق محبة'],
        ],
      },
      {
        id: 'distance-invite',
        name: 'بعد مع دعوة',
        def: 'بيبعد وبيسيب باب',
        labels: [
          ['cold-hint', 'برود بتلميح', 'بارد بس بيفتح باب'],
          ['push-pull', 'جذب وطرد', 'قريب وبعيد'],
          ['test-distance', 'بعد للاختبار', 'بيبعد عشان يشوف رد فعله'],
          ['reluctant-yes', 'موافقة مترددة', 'قال أيوه ومش مقتنع'],
        ],
      },
      {
        id: 'flirt-boundary',
        name: 'مغازلة مع حد',
        def: 'بيقرّب وبيحط خط',
        labels: [
          ['flirt-refuse', 'غزل ورفض', 'بيغازل ويرفض في نفس الوقت'],
          ['boundary-flirt', 'حد مغازل', 'بيحدد حد بأسلوب دافي'],
          ['shy-interest', 'إعجاب متكسف', 'معجب ومش قادر يقول'],
          ['mixed-invite', 'دعوة ملتبسة', 'دعوة مش واضحة النية'],
        ],
      },
      {
        id: 'trust-doubt',
        name: 'ثقة مع شك',
        def: 'واثق ومش متأكد',
        labels: [
          ['trust-but-check', 'بثق بس بتأكد', 'بيسأل تأكيد'],
          ['doubt-hope', 'شك مع أمل', 'بيشك وعايز يتطمن'],
          ['reassure-doubt', 'طمأنة مش مقنعة', 'كلامه مش مطمن'],
          ['old-wound', 'جرح قديم', 'بيفتح ملف قديم'],
        ],
      },
      {
        id: 'support-pressure',
        name: 'دعم مع ضغط',
        def: 'بيساعده وبيدفعه غصب',
        labels: [
          ['pushy-help', 'مساعدة بإلحاح', 'بيساعد بس بيفرض'],
          ['advice-demand', 'نصيحة أمر', 'نصيحة في شكل أمر'],
          ['tough-love', 'قسوة محبة', 'قاسي عشان مصلحته'],
          ['disappointed-support', 'دعم مخذول', 'بيدعم وهو زعلان'],
        ],
      },
      {
        id: 'initiative-absence',
        name: 'مبادرة مع غياب',
        def: 'بيبدأ وبعدين يغيب',
        labels: [
          ['start-vanish', 'بدأ وغاب', 'بدأ كلام واختفى'],
          ['chase-then-stop', 'لحق وبطل', 'لاحق فترة وبعدين سكت'],
          ['return-excuse', 'رجوع بعذر', 'رجع وعذره مش مقنع'],
          ['last-word', 'كلمة أخيرة', 'بيسيب آخر كلمة ومش بيرد'],
        ],
      },
      {
        id: 'humor-hurt',
        name: 'هزار مع أذى',
        def: 'ضحك ومحدش مبسوط',
        labels: [
          ['joke-crossed', 'هزار تعدى', 'هزار دخل منطقة حساسة'],
          ['laugh-hide', 'ضحك بيخبي', 'بيضحك عشان ميظهرش وجعه'],
          ['awkward-funny', 'ضحك محرج', 'ضحك في موقف مش مضحك'],
          ['sorry-joke', 'اعتذار عن هزار', 'اعتذار بعد نكتة'],
        ],
      },
      {
        id: 'logistics-feeling',
        name: 'ترتيب مع مشاعر',
        def: 'كلام عملي فيه شعور',
        labels: [
          ['cancelled-hurt', 'إلغاء بيوجع', 'إلغاء حصل ومعاه زعل'],
          ['late-apology', 'تأخير مع اعتذار', 'اتأخر واعتذر'],
          ['meeting-excitement', 'لقاء بحماس', 'ترتيب لقاء بحماس'],
          ['no-time-avoid', 'مشغول للتهريب', 'الانشغال وسيلة بعد'],
        ],
      },
      {
        id: 'info-emotion',
        name: 'معلومة مع انفعال',
        def: 'خبر ومعاه رد فعل',
        labels: [
          ['news-joy', 'خبر مفرح', 'خبر حلو برد فعل'],
          ['news-shock', 'خبر صادم', 'خبر وحش بصدمة'],
          ['news-worry', 'خبر مقلق', 'خبر ومعاه قلق'],
          ['news-anger', 'خبر مغضب', 'خبر ومعاه غضب'],
        ],
      },
      {
        id: 'self-mixed',
        name: 'مشاعر داخلية متضاربة',
        def: 'شخص مش متأكد من إحساسه',
        labels: [
          ['want-not-want', 'عايز ومش عايز', 'تردد في الرغبة'],
          ['love-anger', 'حب وزعل', 'زعلان لأنه مهتم'],
          ['regret-relief', 'ندم مع ارتياح', 'حصل حاجة صعبة بس ارتاح'],
          ['hope-fear', 'أمل وخوف', 'متفائل وخايف'],
        ],
      },
    ],
  },
];
