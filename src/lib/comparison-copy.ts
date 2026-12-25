export const refundCopy = {
  en: {
    full: 'Possible full refund', partial: 'Possible partial refund', check: 'Check this refund',
    'missing-merchant': 'Keep “Refund” in the description and add the store name to compare purchases.',
    unmatched: 'No clear purchase at this store on this account in the previous 30 days. Check the receipt and account.',
    ambiguous: 'Several entries could belong together. Check the amounts and dates against the store receipt.',
    converted: 'Exchange rates can change the amount. Compare the original currency on your receipts.',
    purchase: 'Purchase', credited: 'Credits', difference: 'Difference', edit: 'Edit entry',
    show: 'Compare dates and amounts', hide: 'Hide details',
    hint: 'Same store and account within 30 days. This comparison leaves your totals unchanged.',
  },
  ar: {
    full: 'استرداد كامل محتمل', partial: 'استرداد جزئي محتمل', check: 'راجع هذا الاسترداد',
    'missing-merchant': 'أبقِ كلمة «استرداد» في الوصف وأضف اسم المتجر لمقارنة المشتريات.',
    unmatched: 'لم نجد عملية شراء مطابقة من هذا المتجر على هذا الحساب خلال الثلاثين يومًا السابقة. راجع الإيصال والحساب.',
    ambiguous: 'قد ترتبط عدة عمليات بهذا الاسترداد. قارن المبالغ والتواريخ بإيصال المتجر.',
    converted: 'قد يتغيّر المبلغ بسبب سعر الصرف. قارن المبالغ بالعملة الأصلية في الإيصالات.',
    purchase: 'الشراء', credited: 'المبالغ الواردة', difference: 'الفرق', edit: 'تعديل العملية',
    show: 'مقارنة التواريخ والمبالغ', hide: 'إخفاء التفاصيل',
    hint: 'المتجر والحساب متطابقان خلال 30 يومًا. تبقى إجمالياتك كما هي بعد المقارنة.',
  },
};

const en = {
  title: 'Compare saved entries',
  scope: 'All statements in Wafra. These checks cannot tell you whether a statement is complete.',
  review: 'Open Review',
  check: 'Needs a closer look', matched: 'Matching details', imported: 'From statements',
  matchedHint: 'The linked statement and saved entry agree on the amount, direction and date.',
  importedHint: 'These entries came from a statement. There is no separate statement row saved for comparison.',
  account: 'Choose an account in the entry details.',
  shared: 'One payment in the statement is linked to more than one saved entry. Check the original file.',
  money: 'The amount or direction differs.',
  incomplete: 'There are not enough details to compare this one. Check the original file.',
  date: 'The posting date differs from the saved date.',
  saved: 'Saved', file: 'Statement', incoming: 'Money in', outgoing: 'Money out',
  previous: 'Previous', next: 'Next', open: 'Open entry details',
};
const ar: typeof en = {
  title: 'مقارنة العمليات المحفوظة',
  scope: 'تشمل المقارنة كل الكشوف في وفرة ولا تؤكد اكتمال الكشف.',
  review: 'فتح المراجعة',
  check: 'تحتاج إلى تدقيق', matched: 'تفاصيل متطابقة', imported: 'من الكشوف',
  matchedHint: 'يتطابق المبلغ والاتجاه (وارد أو صادر) والتاريخ في الكشف المرتبط والعملية المحفوظة.',
  importedHint: 'استُوردت هذه العمليات من كشف ولا يوجد سجل آخر محفوظ من كشف للمقارنة.',
  account: 'اختر حساباً من تفاصيل العملية.',
  shared: 'إحدى دفعات الكشف مرتبطة بأكثر من عملية محفوظة. راجع الكشف الأصلي.',
  money: 'يختلف المبلغ أو الاتجاه (وارد أو صادر).',
  incomplete: 'التفاصيل غير كافية للمقارنة. راجع الكشف الأصلي.',
  date: 'يختلف تاريخ التسجيل في الكشف عن التاريخ المحفوظ.',
  saved: 'المحفوظ', file: 'الكشف', incoming: 'وارد', outgoing: 'صادر',
  previous: 'السابق', next: 'التالي', open: 'فتح تفاصيل العملية',
};

export const statementComparisonCopy = { en, ar };
