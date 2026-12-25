import { getLanguage } from '@/lib/i18n';

/**
 * Transfer words still used outside the Transfers page: Home's notice, the
 * entry sheet's explainer and the transaction row's tag. The retired review
 * screen's sheet ("Check a transfer", "Save classification", "Leave as
 * recorded", ...) is gone; the Transfers page speaks transfer-activity-copy.ts.
 */
const en = {
  noticeBody: 'Wafra can’t tell whether these moved between your own accounts or to and from someone else. Until you answer, they are not counted as spending, income or Net.',
  /** The one term for an unanswered transfer ("Needs an answer"), with what it means for the totals. */
  ownershipUnknown: 'Needs an answer · not counted yet',
  confirmedOwn: 'Between your accounts · not spending',
  ownBody: 'Not spending or income. Wafra excludes these amounts from Spending, Income and Net; they stay recorded as movements between your accounts.',
  // The lead of a waiting transfer's question, after its status ("Needs an answer · not counted yet."): kept to two lines.
  pendingBody: 'Wafra keeps it out of Spending, Income and Net until you answer.',
  // An unanswered transfer whose 30 days passed (transferAnswerLapsed; TRANSFER_ANSWER_WINDOW_MS in
  // transfer-reconciliation.ts): no longer asked about, still not counted, still answerable here.
  lapsedBody: 'Not answered within 30 days, so Wafra stopped asking. It isn’t counted in spending or income until you answer.',
  knownAccountEvidence: 'Recognised automatically: other bank messages show that this account is yours. Wafra does not need to see the other side of the transfer.',
  knownCardEvidence: 'Recognised automatically: other bank messages show that this credit card is yours. The payment from your bank is recorded. No message from the card has confirmed it yet.',
};

const ar: typeof en = {
  noticeBody: 'لا تستطيع وفرة أن تعرف هل انتقلت هذه بين حساباتك أم مع شخص آخر. حتى تجيب، لا تُحتسب ضمن المصروفات أو الدخل أو الصافي.',
  ownershipUnknown: 'بانتظار إجابتك · غير محتسب حالياً',
  confirmedOwn: 'بين حساباتك · ليس مصروفاً',
  ownBody: 'ليست مصروفاً ولا دخلاً. تستبعد وفرة هذه المبالغ من المصروفات والدخل والصافي، مع إبقائها مسجلة كتحويل بين حساباتك.',
  pendingBody: 'تستبعده وفرة من المصروفات والدخل والصافي حتى تجيب.',
  lapsedBody: 'لم تتم الإجابة خلال 30 يوماً، لذا توقفت وفرة عن السؤال. لا يُحتسب ضمن المصروفات أو الدخل حتى تجيب.',
  knownAccountEvidence: 'تم التعرّف عليه تلقائياً: رسائل بنكية أخرى تثبت أن هذا الحساب لك. لا يحتاج وفرة إلى رؤية الطرف الآخر من التحويل.',
  knownCardEvidence: 'تم التعرّف عليه تلقائياً: رسائل بنكية أخرى تثبت أن بطاقة الائتمان المستلمة لك. الدفعة البنكية مسجلة، ولم يُربط بها إشعار استلام من البطاقة.',
};

export const transferReviewCopy = (language: string = getLanguage()): typeof en =>
  language === 'ar' ? ar : en;
