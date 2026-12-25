import { getLanguage } from '@/lib/i18n';

/**
 * Transfers lines join an account name, a date and a figure ("QA current ·4111
 * · 5 Oct"), so one line holds runs of both directions. Unisolated, an Arabic
 * line reordered them: "5" left its month, the account's digits joined the
 * date. Each part is wrapped in a Unicode first-strong isolate (FSI … PDI), so
 * it is laid out on its own, in its own direction, whatever sits beside it.
 * The marks are invisible and are not spoken.
 */
export const isolateText = (part: string): string => `\u2068${part}\u2069`;

/**
 * A short part that must not break across lines ("27 Sep", "AED 525.00"): its
 * spaces become no-break spaces, so a wrapped Arabic line never leaves "27" at
 * one line's end and its month at the next one's start.
 */
export const unbroken = (part: string): string => part.replace(/ /g, '\u00A0');

/** An account label with its masked digits bound to the name ("ADCB Credit Card ·7720" never wraps before "·7720"). */
const boundDigits = (account: string): string => account.replace(/\s+(?=[·•*]+\s?\d{2,4}$)/u, '\u00A0');

/**
 * A run made of isolated pieces and neutral punctuation ("27 Sep, 00:01") has
 * no strong letter of its own, so a first-strong isolate around it would fall
 * back to left-to-right and put an Arabic clock before its date. These pin the
 * run to the language's direction (LRI or RLI … PDI).
 */
const ltrRun = (run: string): string => `\u2066${run}\u2069`;
const rtlRun = (run: string): string => `\u2067${run}\u2069`;

/** A meta line of isolated parts, "A · B · C"; empty parts are left out. */
export function transferMetaLine(parts: readonly (string | false | null | undefined)[]): string {
  return parts.filter((part): part is string => !!part).map(isolateText).join(' · ');
}

const en = {
  title: 'Transfers',
  search: 'Search transfers',
  searchPlaceholder: 'Description or account',
  own: 'Between your accounts',
  incoming: 'Received',
  outgoing: 'Sent',
  empty: 'No transfers in this view',
  emptyBody: 'Try another period or search. Transfers appear here instead of the regular transaction list.',
  emptyTile: 'No transfers match this tile',
  emptyTileBody: 'Nothing in this view fits the tile you selected.',
  clearTile: 'Show all transfers',
  accountUnknown: 'Account not identified',
  viewAll: 'View all transfers',
  activityCountsNote: 'Transfers with other people still count toward spending totals.',
  walletDetail: 'Browse transfers and answer open ones',
  net: 'Net',
  strip: {
    /** The Transactions summary: these rows are listed on Transfers instead of here. */
    listed: (count: number) => `${count} transfer${count === 1 ? '' : 's'} listed in Transfers`,
    sentInNet: (amount: string) => `${amount} sent to others is in the net`,
    receivedInNet: (amount: string) => `${amount} received from others is in the net`,
    needsAnswer: (count: number) => `${count} need${count === 1 ? 's' : ''} an answer`,
    open: 'Open',
  },
  headline: (period: string) => `${period} · moved between your accounts`,
  /** One entry's date and clock ("27 Sep, 00:01"); the date alone when the row has no clock. */
  dateTime: (date: string, clock: string) => clock ? ltrRun(`${isolateText(unbroken(date))}, ${isolateText(clock)}`) : unbroken(date),
  /** A group's first and last dates ("18 Sep – 3 Oct"). */
  dateRange: (from: string, to: string) => ltrRun(`${isolateText(unbroken(from))} – ${isolateText(unbroken(to))}`),
  notCounted: 'Not counted as spending or income',
  tiles: { own: 'Your accounts', sent: 'Sent to others', received: 'Received', counted: 'counted' },
  /** One term for a transfer whose ownership is not settled, wherever it is shown: "Needs an answer". */
  tags: { own: 'Your accounts', external: 'Someone else · counted', needsAnswer: 'Needs an answer' },
  // An unknown end once answered: the person said where the money went or came from.
  route: { unknown: 'Unknown', linked: (account: string) => `Linked to ${account}`, to: 'to',
    yourAccount: 'Your account', someoneElse: 'Someone else' },
  listTitle: 'This month',
  answers: {
    question: 'What is this?',
    out: { own: 'Moved to my own account', external: 'Paid someone else', none: 'Not a transfer' },
    in: { own: 'Came from my own account', external: 'Received from someone', none: 'Not a transfer' },
    effect: { own: (incoming: boolean) => `Not counted as ${incoming ? 'income' : 'spending'}`,
      external: (incoming: boolean) => `Counted as ${incoming ? 'income' : 'spending'}`,
      none: 'A normal purchase, bill or income' },
    whichAccount: 'Which account?',
    noLink: 'None of these',
    saved: 'Saved',
    undo: 'Undo',
    undone: 'Answer removed',
    changed: 'This transfer changed. Open it again.',
    failed: 'Couldn’t save. Try again.',
    unsaved: 'Answer kept on this device but not saved yet. Wafra will retry.',
    done: 'Done',
    /** Several transfers in and out at once: the answer named for both directions. */
    mixed: { own: 'Between my own accounts', external: 'With someone else', none: 'Not transfers' },
    mixedEffect: { own: 'Not counted as spending or income', external: 'Counted as spending or income' },
    /** Takes an answer back off one entry, as the toast's Undo does. */
    clear: 'Clear my answer',
    /**
     * A likely other side Wafra matched (same amount, close in time) and the person has not confirmed.
     * "Linked to …" (route.linked) is only ever said of a confirmed link.
     */
    looksLike: (account: string) => `Looks like your ${isolateText(boundDigits(account))}`,
    /** Under the own answer when the entries answered together look like different accounts. */
    looksLikeEach: 'Each entry below shows the account it looks like.',
    /** Under a likely other side ("Looks like your …"): Wafra matched it; the person has not confirmed it. */
    suggestedOnly: 'Same amount, close in time: a suggestion, not confirmed until you answer.',
  },
  /** Several entries with the same account and other side, answered together. */
  group: {
    entries: (n: number) => `${n} entr${n === 1 ? 'y' : 'ies'}`,
    section: 'Waiting for your answer',
    /** To answer: everyone and everything waiting after the card's own question. */
    alsoWaiting: 'Also waiting',
    entriesTitle: 'Entries',
    openEntry: 'Open this entry on its own',
    more: (shown: number, total: number) => `Show more · ${shown} of ${total}`,
    /** A catch-all group ("Account → ?"): not one answer for all of them. */
    oneByOne: 'These are not all the same, so each needs its own answer. Open an entry below to answer it.',
    /** Select mode: a catch-all group opens to show its entries, each ticked on its own. */
    showEntries: 'Show entries to tick one by one',
    hideEntries: 'Hide entries',
    /** Entries whose id is stored twice: shown, never answered here. */
    duplicate: 'Stored twice under one ID, so it can’t be answered here.',
  },
  /**
   * Every waiting transfer with one person, answered together: is this person
   * you (an account of yours) or someone else? Names arrive as the bank wrote them.
   */
  person: {
    question: (name: string) => `${isolateText(name)}: your own account or someone else?`,
    /** The question card's prompt under the person's name. */
    who: 'Is this you, or someone else?',
    transfers: (n: number) => `${n} transfer${n === 1 ? '' : 's'}`,
    sent: (amount: string) => `Sent ${isolateText(amount)}`,
    received: (amount: string) => `Received ${isolateText(amount)}`,
    oneAnswer: (name: string) => `One answer for every waiting transfer with ${isolateText(name)}. Pick your own account only if this name is you.`,
    people: (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`,
    showAll: (n: number) => `Show all ${n} people`,
    showFewer: 'Show fewer people',
  },
  select: {
    action: 'Select',
    actionHint: 'Answer several transfers at once',
    hint: 'Tick transfers, then pick one answer for all of them.',
    all: (n: number) => `Select all (${n})`,
    clear: 'Clear',
    cancel: 'Cancel',
    selected: (n: number) => `${n} selected`,
    none: 'Nothing selected yet',
    item: 'Select',
  },
  batch: {
    selected: (n: number) => `${n} selected`,
    save: (n: number) => n === 1 ? 'Save answer' : `Save answer for ${n} entries`,
    saving: 'Saving…',
    retry: 'Retry saving',
    cancel: 'Cancel',
    saved: (n: number) => `Saved for ${n} entr${n === 1 ? 'y' : 'ies'}`,
    choose: 'Pick the answer for all of these',
    changed: 'These transfers changed while this was open. Close it and pick them again.',
    failed: 'Couldn’t save. Close this and try again.',
    durability: 'Your answer is applied here but not safely saved yet. Retry saving before you leave.',
  },
  /** A link to one entry (an old Review transfers link, a notification). */
  link: {
    missing: 'This transfer is no longer available.',
    notTransfer: 'This entry is not a transfer.',
  },
  card: {
    title: (n: number) => `${n} transfer${n === 1 ? ' needs' : 's need'} an answer`,
    step: (i: number, n: number) => `Question ${i} of ${n}`,
    whereOut: 'Where did this go?',
    whereIn: 'Where did this come from?',
    looksLike: (account: string) => `looks like your ${isolateText(boundDigits(account))}`,
    /** "See all" when the card's title already gives the count. */
    seeAllPlain: 'See all',
    /** Waiting transfers that name nobody: not asked one by one on the card, answered in select mode. */
    moreUnnamed: (n: number) => `${n} more without a name — select to answer`,
    unnamedTitle: (n: number) => `${n} transfer${n === 1 ? '' : 's'} without a name`,
    unnamedBody: 'Tick the ones you know and answer them together',
    allDone: 'Nothing to answer',
    allDoneBody: 'Every transfer has an answer. Your transfers are under History.',
  },
  /** The page's two views: what waits for an answer, and the period's transfers. */
  views: {
    answer: 'To answer',
    history: 'History',
  },
};

/** Arabic counted noun: one, two, 3–10, 11 and up. */
const arEntries = (n: number) => n === 1 ? 'عملية واحدة' : n === 2 ? 'عمليتان' : n <= 10 ? `${n} عمليات` : `${n} عملية`;
const arTransfers = (n: number) => n === 1 ? 'تحويل واحد' : n === 2 ? 'تحويلان' : n <= 10 ? `${n} تحويلات` : `${n} تحويلاً`;
const arPeople = (n: number) => n === 1 ? 'شخص واحد' : n === 2 ? 'شخصان' : n <= 10 ? `${n} أشخاص` : `${n} شخصاً`;

const ar: typeof en = {
  title: 'التحويلات',
  search: 'البحث في التحويلات',
  searchPlaceholder: 'الوصف أو الحساب',
  own: 'بين حساباتك',
  incoming: 'مستلم',
  outgoing: 'مرسل',
  empty: 'لا توجد تحويلات في هذا العرض',
  emptyBody: 'جرّب فترة أو بحثاً آخر. تظهر التحويلات هنا بدلاً من قائمة العمليات العادية.',
  emptyTile: 'لا توجد تحويلات تطابق هذا المربع',
  emptyTileBody: 'لا شيء في هذا العرض يطابق المربع الذي اخترته.',
  clearTile: 'عرض كل التحويلات',
  accountUnknown: 'الحساب غير محدد',
  viewAll: 'عرض كل التحويلات',
  activityCountsNote: 'تبقى التحويلات مع الآخرين ضمن إجمالي المصروفات.',
  walletDetail: 'تصفح التحويلات وأجب عن المعلّقة منها',
  net: 'الصافي',
  strip: {
    listed: (count) => `${arTransfers(count)} في صفحة التحويلات`,
    sentInNet: (amount) => `${amount} أُرسلت لآخرين ضمن الصافي`,
    receivedInNet: (amount) => `${amount} استُلمت من آخرين ضمن الصافي`,
    needsAnswer: (count) => `${count} بانتظار إجابتك`,
    open: 'فتح',
  },
  headline: (period) => `${period} · نُقلت بين حساباتك`,
  // The Arabic comma between the date and the clock.
  dateTime: (date, clock) => clock ? rtlRun(`${isolateText(unbroken(date))}، ${isolateText(clock)}`) : unbroken(date),
  dateRange: (from, to) => rtlRun(`${isolateText(unbroken(from))} – ${isolateText(unbroken(to))}`),
  notCounted: 'لا تُحتسب ضمن المصروفات أو الدخل',
  tiles: { own: 'حساباتك', sent: 'أُرسلت لآخرين', received: 'مستلمة', counted: 'محتسبة' },
  tags: { own: 'حساباتك', external: 'شخص آخر · محتسبة', needsAnswer: 'بانتظار إجابتك' },
  route: { unknown: 'غير معروف', linked: (account) => `مرتبط بـ ${account}`, to: 'إلى',
    yourAccount: 'حسابك', someoneElse: 'شخص آخر' },
  listTitle: 'هذا الشهر',
  answers: {
    question: 'ما هذه العملية؟',
    out: { own: 'نُقلت إلى حسابي', external: 'دفعت لشخص آخر', none: 'ليست تحويلاً' },
    in: { own: 'جاءت من حسابي', external: 'استلمتها من شخص', none: 'ليست تحويلاً' },
    effect: { own: (incoming) => `لا تُحتسب ضمن ${incoming ? 'الدخل' : 'المصروفات'}`,
      external: (incoming) => `تُحتسب ضمن ${incoming ? 'الدخل' : 'المصروفات'}`,
      none: 'شراء أو فاتورة أو دخل عادي' },
    whichAccount: 'أي حساب؟',
    noLink: 'لا شيء مما سبق',
    saved: 'تم الحفظ',
    undo: 'تراجع',
    undone: 'تمت إزالة الإجابة',
    changed: 'تغيّر هذا التحويل. افتحه مرة أخرى.',
    failed: 'تعذّر الحفظ. حاول مرة أخرى.',
    unsaved: 'تم الاحتفاظ بالإجابة على هذا الجهاز ولم تُحفظ بعد. سيعيد وفرة المحاولة.',
    done: 'تم',
    mixed: { own: 'بين حساباتي', external: 'مع شخص آخر', none: 'ليست تحويلات' },
    mixedEffect: { own: 'لا تُحتسب ضمن المصروفات أو الدخل', external: 'تُحتسب ضمن المصروفات أو الدخل' },
    clear: 'إلغاء إجابتي',
    looksLike: (account) => `يبدو أنها حسابك ${isolateText(boundDigits(account))}`,
    looksLikeEach: 'يظهر تحت كل عملية أدناه الحساب الذي يبدو أنها له.',
    suggestedOnly: 'المبلغ نفسه وفي وقت متقارب: اقتراح غير مؤكد حتى تجيب.',
  },
  group: {
    entries: arEntries,
    section: 'بانتظار إجابتك',
    alsoWaiting: 'بانتظار إجابتك أيضاً',
    entriesTitle: 'العمليات',
    openEntry: 'افتح هذه العملية وحدها',
    more: (shown, total) => `عرض المزيد · ${shown} من ${total}`,
    oneByOne: 'هذه العمليات ليست متشابهة كلها، لذا تحتاج كل منها إلى إجابتها. افتح عملية أدناه للإجابة عنها.',
    showEntries: 'اعرض العمليات لتحديدها واحدة تلو الأخرى',
    hideEntries: 'إخفاء العمليات',
    duplicate: 'محفوظ مرتين بالمعرّف نفسه، لذا لا يمكن الإجابة عنه هنا.',
  },
  person: {
    question: (name) => `${isolateText(name)}: حسابك أم شخص آخر؟`,
    who: 'هل هذا أنت أم شخص آخر؟',
    transfers: arTransfers,
    sent: (amount) => `أُرسل ${isolateText(amount)}`,
    received: (amount) => `استُلم ${isolateText(amount)}`,
    oneAnswer: (name) => `إجابة واحدة لكل التحويلات المنتظرة مع ${isolateText(name)}. اختر حسابك فقط إن كان هذا الاسم هو أنت.`,
    people: arPeople,
    showAll: (n) => `عرض كل الأشخاص (${n})`,
    showFewer: 'عرض أشخاص أقل',
  },
  select: {
    action: 'تحديد',
    actionHint: 'أجب عن عدة تحويلات معاً',
    hint: 'حدّد التحويلات، ثم اختر إجابة واحدة لها كلها.',
    all: (n) => `تحديد الكل (${n})`,
    clear: 'مسح',
    cancel: 'إلغاء',
    selected: (n) => `${n} محدد`,
    none: 'لم يُحدَّد شيء بعد',
    item: 'تحديد',
  },
  batch: {
    selected: (n) => `${n} محدد`,
    save: (n) => n === 1 ? 'حفظ الإجابة' : `حفظ الإجابة لـ ${arEntries(n)}`,
    saving: 'جارٍ الحفظ…',
    retry: 'أعد محاولة الحفظ',
    cancel: 'إلغاء',
    saved: (n) => `تم الحفظ لـ ${arEntries(n)}`,
    choose: 'اختر الإجابة لها كلها',
    changed: 'تغيّرت هذه التحويلات أثناء فتح هذه النافذة. أغلقها وحدّدها مرة أخرى.',
    failed: 'تعذّر الحفظ. أغلق هذه النافذة وحاول مرة أخرى.',
    durability: 'طُبّقت إجابتك هنا لكنها لم تُحفظ بأمان بعد. أعد محاولة الحفظ قبل المغادرة.',
  },
  link: {
    missing: 'لم يعد هذا التحويل متاحاً.',
    notTransfer: 'هذه العملية ليست تحويلاً.',
  },
  card: {
    title: (n) => `${n} من التحويلات بانتظار إجابتك`,
    step: (i, n) => `السؤال ${i} من ${n}`,
    whereOut: 'إلى أين ذهبت؟',
    whereIn: 'من أين جاءت؟',
    looksLike: (account) => `يبدو أنها حسابك ${isolateText(boundDigits(account))}`,
    seeAllPlain: 'عرض الكل',
    moreUnnamed: (n) => `بلا اسم: ${arTransfers(n)} أيضاً — استخدم التحديد للإجابة`,
    unnamedTitle: (n) => `${arTransfers(n)} بلا اسم`,
    unnamedBody: 'حدّد ما تعرفه منها وأجب عنها معاً',
    allDone: 'لا شيء بانتظار إجابتك',
    allDoneBody: 'لكل التحويلات إجابة. تجد تحويلاتك في السجل.',
  },
  views: {
    answer: 'بانتظار الإجابة',
    history: 'السجل',
  },
};

export function transferActivityCopy(language = getLanguage()) {
  return language === 'ar' ? ar : en;
}
