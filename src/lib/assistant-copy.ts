/**
 * Ask Wafra's words. The local tools read English questions, so the
 * `…Question` entries stay the English query in both packs (they are what is
 * asked); what the screen SHOWS for a question goes through
 * `assistantQuestionLabel`, and an Arabic label typed back is turned into its
 * query by `assistantQuestionFromLabel`. English and Arabic keep identical keys.
 */
import { CATEGORIES } from '@/lib/categories';
import { regionalCivilDate, regionalMonth } from '@/lib/date-time-locale';

export const assistantCopy = {
  title: 'Ask Wafra',
  back: 'Back',
  heading: 'Understand your transactions',
  privacy: 'Answers are calculated on your device from the transactions you have recorded.',
  placeholder: 'Ask about your transactions',
  send: 'Send question',
  understanding: 'Understanding your question…',
  newChat: 'New chat',
  explain: 'Explain this',
  explainCategory: 'Explain this category',
  askMerchant: 'Ask about this merchant',
  askIncome: 'Ask about this income',
  spendingChangedQuestion: 'Why did my spending change?',
  categoryChangedQuestion: (category: string) => `Why did my ${category} spending change?`,
  merchantChangedQuestion: (merchant: string) => `Why did spending at ${JSON.stringify(merchant)} change?`,
  incomeQuestion: (source: string) => `How much income did I receive from ${JSON.stringify(source)}?`,
  recentQuestions: (count: number) => `Showing your last ${count} questions.`,
  includedPortion: (amount: string) => `Included portion of a ${amount} transaction`,
  originalCashRecord: (record: string) => `Cash funding shown above. Original record: ${record}.`,
  reviewFinding: 'Review transactions',
  exploreFinding: 'Explore this',
  dataUsed: 'Coverage',
  coverageCount: (records: number, accounts: number, totalAccounts: number) =>
    `${records} recorded transaction${records === 1 ? '' : 's'} · ${accounts} account${accounts === 1 ? '' : 's'} represented${totalAccounts ? ` · ${totalAccounts} available` : ''}`,
  observedDates: (first: string, last: string) => `Recorded activity: ${first} to ${last}.`,
  period: 'Change reporting period',
  local: 'Calculated on this device',
  localShort: 'On-device',
  onDeviceAiReadyApple: 'Apple Intelligence can help interpret questions on this device. Wafra calculates every amount.',
  onDeviceAiReadyGemini: 'Gemini Nano can help interpret questions on this device. Wafra calculates every amount.',
  onDeviceAiNotEnabled: 'Turn on Apple Intelligence in Settings to let on-device AI interpret more questions. Recorded-data questions still work.',
  onDeviceAiPreparing: 'The on-device model is not ready yet. Recorded-data questions still work.',
  onDeviceAiUnavailable: 'On-device AI is not available on this device. Recorded-data questions still work.',
  onDeviceAiPrepare: 'Download on-device model',
  onDeviceAiDownloading: 'Downloading…',
  onDeviceAiInterpreted: 'Question interpreted by on-device AI. Check the period and filters shown.',
  viewTransactions: 'View transactions',
  viewPayments: 'Review payments',
  evidenceTitle: 'Transactions behind this answer',
  recorded: 'Based on recorded transactions. Missing imports can affect totals and comparisons.',
  stale: 'Your ledger has changed since this answer.',
  refresh: 'Refresh answer',
  failed: 'This answer could not be calculated. Try a shorter question or review your transactions.',
  loading: 'Loading your transactions…',
  emptyTitle: 'Start with your transactions',
  emptyBody: 'Import your history or add a transaction, then ask about spending, income and changes.',
  import: 'Import transactions',
  add: 'Add a transaction',
  noRecords: 'No recorded transactions matched this answer.',
  previous: 'Previous page',
  next: 'Next page',
} as const;

type AssistantCopy = { [K in keyof typeof assistantCopy]: (typeof assistantCopy)[K] extends (...args: infer A) => string
  ? (...args: A) => string : string };

/** A stored YYYY-MM-DD reads backwards inside an Arabic line, so it is written out. */
export const arabicDate = (iso: string): string => regionalCivilDate(iso, 'ar', { day: 'numeric', month: 'long', year: 'numeric' });

const assistantCopyAr: AssistantCopy = {
  title: 'اسأل وفرة',
  back: 'رجوع',
  heading: 'افهم عملياتك',
  privacy: 'تُحسب الإجابات على جهازك من العمليات التي سجّلتها.',
  placeholder: 'اسأل عن عملياتك',
  send: 'إرسال السؤال',
  understanding: 'جارٍ فهم سؤالك…',
  newChat: 'محادثة جديدة',
  explain: 'اشرح هذا',
  explainCategory: 'اشرح هذه الفئة',
  askMerchant: 'اسأل عن هذا التاجر',
  askIncome: 'اسأل عن هذا الدخل',
  // Queries for the local tools: the same English question in both packs.
  spendingChangedQuestion: assistantCopy.spendingChangedQuestion,
  categoryChangedQuestion: assistantCopy.categoryChangedQuestion,
  merchantChangedQuestion: assistantCopy.merchantChangedQuestion,
  incomeQuestion: assistantCopy.incomeQuestion,
  recentQuestions: (count: number) => `تظهر آخر ${count} من أسئلتك.`,
  includedPortion: (amount: string) => `الجزء المحتسب من عملية بقيمة ${amount}`,
  originalCashRecord: (record: string) => `تمويل النقد ظاهر أعلاه. السجل الأصلي: ${record}.`,
  reviewFinding: 'مراجعة العمليات',
  exploreFinding: 'تعمّق في هذا',
  dataUsed: 'التغطية',
  coverageCount: (records: number, accounts: number, totalAccounts: number) =>
    `عمليات مسجّلة: ${records} · حسابات ممثّلة: ${accounts}${totalAccounts ? ` · المتاح: ${totalAccounts}` : ''}`,
  observedDates: (first: string, last: string) => `النشاط المسجّل: من ${arabicDate(first)} إلى ${arabicDate(last)}.`,
  period: 'تغيير الفترة',
  local: 'محسوب على هذا الجهاز',
  localShort: 'على الجهاز',
  onDeviceAiReadyApple: 'يمكن لـ Apple Intelligence المساعدة في فهم الأسئلة على هذا الجهاز. وفرة تحسب كل المبالغ.',
  onDeviceAiReadyGemini: 'يمكن لـ Gemini Nano المساعدة في فهم الأسئلة على هذا الجهاز. وفرة تحسب كل المبالغ.',
  onDeviceAiNotEnabled: 'فعّل Apple Intelligence من الإعدادات ليفهم الذكاء الاصطناعي على الجهاز مزيداً من الأسئلة. أسئلة البيانات المسجّلة تعمل كما هي.',
  onDeviceAiPreparing: 'نموذج الجهاز ليس جاهزاً بعد. أسئلة البيانات المسجّلة تعمل كما هي.',
  onDeviceAiUnavailable: 'الذكاء الاصطناعي على الجهاز غير متاح على هذا الجهاز. أسئلة البيانات المسجّلة تعمل كما هي.',
  onDeviceAiPrepare: 'تنزيل نموذج الجهاز',
  onDeviceAiDownloading: 'جارٍ التنزيل…',
  onDeviceAiInterpreted: 'فسّر الذكاء الاصطناعي على الجهاز السؤال. راجع الفترة وعوامل التصفية الظاهرة.',
  viewTransactions: 'عرض العمليات',
  viewPayments: 'مراجعة الدفعات',
  evidenceTitle: 'العمليات وراء هذه الإجابة',
  recorded: 'مبنية على العمليات المسجّلة. قد تؤثر العمليات غير المستوردة في المجاميع والمقارنات.',
  stale: 'تغيّر سجلك منذ هذه الإجابة.',
  refresh: 'تحديث الإجابة',
  failed: 'تعذّر حساب هذه الإجابة. جرّب سؤالاً أقصر أو راجع عملياتك.',
  loading: 'جارٍ تحميل عملياتك…',
  emptyTitle: 'ابدأ بعملياتك',
  emptyBody: 'استورد سجلك أو أضف عملية، ثم اسأل عن الإنفاق والدخل والتغيّرات.',
  import: 'استيراد العمليات',
  add: 'إضافة عملية',
  noRecords: 'لا توجد عمليات مسجّلة تطابق هذه الإجابة.',
  previous: 'الصفحة السابقة',
  next: 'الصفحة التالية',
};

export function assistantCopyFor(language: string | null | undefined): AssistantCopy {
  return language === 'ar' ? assistantCopyAr : assistantCopy;
}

/** The follow-up that opens an answer's transactions — the same as its "See N transactions" button. */
export const assistantShowTransactionsQuery = 'Show those transactions';

/** The suggestions the local tools offer, as an Arabic reader sees them. */
const AR_QUESTIONS: Record<string, string> = {
  'How much did I spend?': 'كم أنفقت؟',
  'Why did my spending change?': 'لماذا تغيّر إنفاقي؟',
  'What payments are due soon?': 'ما الدفعات المستحقة قريباً؟',
  'Anything unusual?': 'هل هناك شيء غير معتاد؟',
  'What are my largest purchases?': 'ما أكبر مشترياتي؟',
  'What is my recorded history?': 'ما الفترة التي يغطيها سجلي؟',
  'Which recurring charges changed?': 'أي الخصومات المتكررة تغيّرت؟',
  'What subscriptions do I have?': 'ما اشتراكاتي؟',
  'Which account did I use most?': 'أي حساب استخدمته أكثر؟',
  'What is due in the next 7 days?': 'ما المستحق خلال الأيام السبعة القادمة؟',
  'Show those transactions': 'اعرض تلك العمليات',
  'Compare the same dates': 'قارن التواريخ نفسها',
  'What about last month?': 'وماذا عن الشهر الماضي؟',
  'Why did it change?': 'لماذا تغيّر؟',
  'What is my highest month?': 'ما أعلى شهر لدي؟',
  'When did I last spend this much?': 'متى أنفقت هذا المبلغ آخر مرة؟',
  'Exclude rent': 'استبعد الإيجار',
  'How much did I spend excluding rent?': 'كم أنفقت دون الإيجار؟',
  'How much income did I receive?': 'كم بلغ دخلي؟',
  'Which card did I use most?': 'أي بطاقة استخدمتها أكثر؟',
  'Did I settle my credit card?': 'هل سدّدت بطاقتي الائتمانية؟',
  'Show me my credit cards': 'اعرض بطاقاتي الائتمانية',
  'How much is left?': 'كم المتبقي؟',
  'When did I pay it?': 'متى دفعتها؟',
  'When did I last pay it?': 'متى كانت آخر دفعة؟',
  'Show the payments': 'اعرض الدفعات',
  'What about the previous period?': 'وماذا عن الفترة السابقة؟',
  'Show my largest purchases': 'اعرض أكبر مشترياتي',
  'Show possible duplicate charges': 'اعرض الخصومات التي قد تكون مكرّرة',
  'Show unusual charges': 'اعرض الخصومات غير المعتادة',
  'What is my data coverage?': 'ماذا يشمل سجلي؟',
  'What are my top merchants?': 'لدى أي التجار أنفقت أكثر؟',
  'What are my top categories?': 'ما أعلى فئات إنفاقي؟',
  'What is my daily average spending?': 'ما متوسط إنفاقي اليومي؟',
  'What are my active subscriptions?': 'ما اشتراكاتي النشطة؟',
  'Review my spending': 'راجع إنفاقي',
  'What payments are due within the next 30 days?': 'ما الدفعات المستحقة خلال 30 يوماً؟',
  'What is my spending forecast this month?': 'ما توقّع إنفاقي لهذا الشهر؟',
  'Choose one transaction': 'اختر عملية واحدة',
};

/**
 * Questions with one name in them: the English query, and what an Arabic
 * reader sees. {builtin} is one of Wafra's own categories, {category} is any
 * category, {quoted} is a name the query keeps in quotes.
 */
const AR_TEMPLATES: readonly (readonly [query: string, label: string])[] = [
  ['What about {month}?', 'وماذا عن {month}؟'],
  ['What about {quoted}?', 'وماذا عن {quoted}؟'],
  ['Why did my {builtin} spending change?', 'لماذا تغيّر إنفاقي على {builtin}؟'],
  ['Why did my spending on {category} change?', 'لماذا تغيّر إنفاقي على {category}؟'],
  ['Why did my {category} spending change?', 'لماذا تغيّر إنفاقي على {category}؟'],
  ['Why did spending at {quoted} change?', 'لماذا تغيّر إنفاقي لدى {quoted}؟'],
  ['How much did I spend on {builtin}?', 'كم أنفقت على {builtin}؟'],
  ['How much did I spend excluding {builtin}?', 'كم أنفقت دون {builtin}؟'],
  ['How much did I spend at {quoted}?', 'كم أنفقت لدى {quoted}؟'],
  ['How much did I spend from {name} account?', 'كم أنفقت من حساب {name}؟'],
  ['How much did I spend from {name}?', 'كم أنفقت من {name}؟'],
  ['How much income did I receive from {quoted}?', 'كم دخلاً تلقيت من {quoted}؟'],
  ['Is {name} settled?', 'هل سُدّدت بطاقة {name}؟'],
  ['Did I pay {name}?', 'هل دفعت فاتورة {name}؟'],
  ['{name} is not a subscription', '{name} ليس اشتراكاً'],
  ['Set all matching transactions to {category}', 'غيّر فئة كل العمليات المطابقة إلى {category}'],
];

/** Understood when typed, though no chip offers them: a clarification's own example, and the person's own category. */
const AR_TYPED_ONLY: typeof AR_TEMPLATES = [
  ['How much did I spend in {month}?', 'كم أنفقت في {month}؟'],
  ['How much did I spend on {category}?', 'كم أنفقت على {category}؟'],
  ['How much did I spend excluding {category}?', 'كم أنفقت دون {category}؟'],
];

/** Left-to-right isolate: English inside an Arabic line keeps its own order ("How much?", not "?How much"). */
const ltrIsolate = (text: string): string => `\u2066${text}\u2069`;

/** A recorded name inside an Arabic sentence, laid out in its own direction whichever script it is in. */
export const isolateName = (name: string): string => `\u2068${name}\u2069`;

const ARABIC_LETTER = /[\u0600-\u06FF]/;

const builtinNamed = (name: string) => CATEGORIES.find((category) => category.label.toLowerCase() === name.trim().toLowerCase());

/** A category as an Arabic sentence needs it: "على البقالة", but "على فئة «أخرى»" and "على السحب النقدي". */
export function arabicCategoryWord(id: string, label: string): string {
  if (id === 'cash-withdrawal') return 'السحب النقدي';
  if (id === 'other') return `فئة «${label}»`;
  return CATEGORIES.some((category) => category.id === id) ? label : `فئة «${isolateName(label)}»`;
}

/** The Arabic name behind the English one a query carries. A name Wafra does not have is the person's own category. */
export const arabicCategoryName = (name: string): string => builtinNamed(name)?.labelAr ?? isolateName(name);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const arabicMonth = (month: number, year: string): string => regionalMonth(`${year}-${String(month + 1).padStart(2, '0')}`, 'ar', false);

/** "2026-10-01 to 2026-10-31", "1 October until 12 October", "May to July": days where a template expects an account or a shop. */
const DAY = `(?:\\S*\\d\\S*|(?:sept|${MONTHS.map((month) => `${month.slice(0, 3)}(?:${month.slice(3)})?`).join('|')})\\.?)`;
const DAYS = new RegExp(`(?:^|\\s)${DAY}\\s+(?:to|until|till|through|and|-|–)\\s+(?:the\\s+)?${DAY}(?=\\s|$)`, 'i');

/** The name in a query, as its Arabic label shows it; null when the template does not fit. */
function slotLabel(slot: string, text: string): string | null {
  switch (slot) {
    case 'builtin':
    case 'category': {
      const builtin = builtinNamed(text);
      return builtin ? arabicCategoryWord(builtin.id, builtin.labelAr) : slot === 'category' ? arabicCategoryWord('', text) : null;
    }
    case 'month': {
      const [, name, year] = /^([A-Z][a-z]+) (\d{4})$/.exec(text) ?? [];
      const month = name ? MONTHS.indexOf(name) : -1;
      return year && month >= 0 ? arabicMonth(month, year) : null;
    }
    case 'quoted': try { return isolateName(String(JSON.parse(text))); } catch { return null; }
    default: return DAYS.test(text) ? null : isolateName(text);
  }
}

const SLOT = /\{(\w+)\}/;
const slotOf = (query: string): string => SLOT.exec(query)?.[1] ?? '';
const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A template as a pattern whose one group is the name. */
const templatePattern = (text: string, fixed: (part: string) => string): RegExp =>
  new RegExp(`^${text.split(SLOT).map((part, index) => (index % 2 ? '(.+)' : fixed(part))).join('')}$`);

let shownLabels: readonly { pattern: RegExp; slot: string; label: string }[] | null = null;

/**
 * What a question (or any English line from the local tools) looks like on
 * screen: the Arabic wording when Wafra has one, otherwise the English kept
 * in its own left-to-right run so its punctuation stays at its end.
 */
export function assistantQuestionLabel(question: string, language: string | null | undefined): string {
  if (language !== 'ar') return question;
  const text = question.trim();
  if (AR_QUESTIONS[text]) return AR_QUESTIONS[text];
  shownLabels ??= AR_TEMPLATES.map(([query, label]) => ({ pattern: templatePattern(query, literal), slot: slotOf(query), label }));
  for (const { pattern, slot, label } of shownLabels) {
    const name = pattern.exec(text)?.[1];
    const shown = name && slotLabel(slot, name);
    // A bill named "فاتورة الكهرباء" does not say the word twice.
    if (shown) return label.replace(SLOT, () => shown).replace(/(بطاقة|فاتورة|حساب) \u2068\1 /, '$1 \u2068');
  }
  return ARABIC_LETTER.test(question) ? question : ltrIsolate(question);
}

const VOWEL_MARK = '[\\u064B-\\u0652\\u0670]';
const VOWEL_MARKS = new RegExp(VOWEL_MARK, 'g');
/** Spellings people type for one another: أ إ آ ا, ي ى, ة ه. */
const LETTER_VARIANTS = ['اأإآ', 'يى', 'هة'];

/** One spelling for comparing two Arabic names. */
const plainArabic = (text: string): string => LETTER_VARIANTS
  .reduce((value, set) => value.replace(new RegExp(`[${set}]`, 'g'), set[0]!), text.replace(VOWEL_MARKS, ''))
  .replace(/\s+/g, ' ').trim().toLowerCase();

/** Fixed words of a label that still match in another spelling or without the vowel marks. */
const anySpelling = (text: string): string => [...text.replace(VOWEL_MARKS, '')].map((letter) => {
  const variants = LETTER_VARIANTS.find((set) => set.includes(letter));
  return `${variants ? `[${variants}]` : letter === ' ' ? '\\s+' : literal(letter)}${VOWEL_MARK}*`;
}).join('');

/** The name someone typed, as the query needs it; null when it is not a name the question can be about. */
function slotQuery(slot: string, typed: string, before: string, isRecorded: (name: string) => boolean): string | null {
  const name = typed.replace(/^فئة\s+(?=[«"“])/, '').replace(/^[«"“]|[»"”]$/g, '').trim();
  if (slot === 'month') {
    const year = /\d{4}$/.exec(name)?.[0];
    const month = year ? MONTHS.findIndex((_, index) => plainArabic(arabicMonth(index, year)) === plainArabic(name)) : -1;
    return month >= 0 ? `${MONTHS[month]} ${year}` : null;
  }
  if (slot === 'builtin' || slot === 'category') {
    const bare = (label: string): string => plainArabic(label).replace(/^ال/, '');
    const builtin = CATEGORIES.find((category) => bare(category.labelAr) === bare(name)
      || bare(arabicCategoryWord(category.id, category.labelAr)) === bare(name));
    if (builtin) return builtin.label.toLowerCase();
    if (slot === 'builtin') return null;
  }
  // The label dropped a noun the name itself starts with; put it back when that is the recorded name.
  const recorded = [`${before} ${name}`.trim(), name].find(isRecorded);
  return !recorded ? null : slot === 'quoted' ? JSON.stringify(recorded) : recorded;
}

let typedLabels: readonly { pattern: RegExp; query: string; before: string }[] | null = null;

/**
 * The query behind an Arabic question Wafra offers, for someone who types it
 * instead of tapping it. A question about a name is matched only when
 * `isRecorded` knows that name. Anything else comes back exactly as written,
 * so an unfamiliar question still reaches the clarification or the on-device model.
 */
export function assistantQuestionFromLabel(question: string, isRecorded: (name: string) => boolean = () => false): string {
  if (!ARABIC_LETTER.test(question)) return question;
  typedLabels ??= [...Object.entries(AR_QUESTIONS), ...AR_TEMPLATES, ...AR_TYPED_ONLY].map(([query, label]) => ({
    // "وماذا عن" is also typed "ماذا عن".
    query, pattern: templatePattern(label.replace(/؟$/, ''), (part) => anySpelling(part).replace(/^و/, 'و?')),
    before: label.split(SLOT)[0]!.trim().split(' ').at(-1)!,
  }));
  const typed = question.replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    // An Arabic keyboard writes its own digits; the labels use the app's.
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[؟?!.،\s]+$/, '').trim();
  for (const { query, pattern, before } of typedLabels) {
    const found = pattern.exec(typed);
    if (!found) continue;
    if (!slotOf(query)) return query;
    const name = slotQuery(slotOf(query), found[1]!, before, isRecorded);
    if (name) return query.replace(SLOT, () => name);
  }
  return question;
}

/** An English answer line inside the Arabic screen, kept left-to-right. */
export function assistantText(text: string, language: string | null | undefined): string {
  return language === 'ar' && text && !ARABIC_LETTER.test(text) ? ltrIsolate(text) : text;
}
