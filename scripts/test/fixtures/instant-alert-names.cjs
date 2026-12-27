'use strict';
// Whom the charge banner names, for amounts written with a code ("AED 240.00").
// The shop's name ends where the day, the card or the next sentence begins:
// banners used to read "NORTHSHOP DUBAI on 27/12/202" and "NORTH CAFE with
// Debit Card". Invented sentences in the forms UAE and Saudi banks use.
// instant-alert.test.js reads them with the Kotlin's patterns, and
// export-instant-alert-fixture.cjs hands them to the iPhone's reader.

/** [text, the name on the banner] */
const NAMED = [
  // The day and the time.
  ['AED 240.00 was spent on your Credit Card XXX5678 at NOORDWINKEL DUBAI AE on 27/12/2026. Available limit AED 8,760.00.', 'NOORDWINKEL DUBAI AE'],
  ['Thank you for using your card ending 1234 for AED 120.00 at NORTH CAFE on 21-SEP-2026. Avl.Limit: AED 56,458.26', 'NORTH CAFE'],
  ['Your card ending 1234 was used for AED 64.25 at NORTH CAFE at 14:22 on 27/12/2026.', 'NORTH CAFE'],
  // The card it was paid with.
  ['Purchase of AED 48.00 at NORTHSHOP with Debit Card ending 1234. Avl Bal AED 900.00.', 'NORTHSHOP'],
  ['AED 45.50 spent at NORTH CAFE with your Wio Card ending 1234. Balance: AED 3,120.00', 'NORTH CAFE'],
  ['A purchase of SAR 75.00 at NORTHSHOP using Mada Card ending 1234. Available balance SAR 2,500.00.', 'NORTHSHOP'],
  ['Dear Customer, AED 89.50 was spent at NORTHSHOP on your Debit Card ending 1234. If this was not authorised by you, please call 600 00 0000.', 'NORTHSHOP'],
  ['AED 64.25 was spent at NORTH CAFE on your Wio Everyday Platinum Credit Card ending 1234.', 'NORTH CAFE'],
  ['AED 64.25 was spent at NORTH CAFE using Apple Pay with card ending 1234.', 'NORTH CAFE'],
  ['SAR 64.00 refunded from NORTHSHOP to your card ending 1234 on 27/12/2026', 'NORTHSHOP'],
  // What a bank adds beneath a real payment: whom to call "if", and what the reader could do with it.
  ['Purchase of AED 48.00 at NORTHSHOP with Debit Card ending 1234. If this payment was not authorised, call us on 600 00 0000.', 'NORTHSHOP'],
  ['Purchase of AED 48.00 at NORTHSHOP with Debit Card ending 1234. If the transaction is not approved by the card holder please call 600 00 0000.', 'NORTHSHOP'],
  ['Purchase of AED 1,480.00 at NORTHSHOP with Credit Card ending 1234. Larger purchases can be converted to EMI in our app.', 'NORTHSHOP'],
  // The verb behind it.
  ['A purchase of AED 250.00 at NORTHSHOP was made using your Credit Card 1234. If you did not authorise this, call us.', 'NORTHSHOP'],
  ['Refund of SAR 64.00 from NORTHSHOP has been credited to your card ending 1234.', 'NORTHSHOP'],
  // The next sentence.
  ['Your card ending 1234 was used for AED 64.25 at NORTH CAFE. Available balance is AED 100.00', 'NORTH CAFE'],
  ['Your card ending 1234 was used for AED 64.25 at ST. NORTH CLINIC. Your available limit is AED 100.00', 'ST. NORTH CLINIC'],
  // Arabic.
  ['تم خصم مبلغ 85.25 درهم من بطاقتك المنتهية بـ 1234 لدى متجر الشمال بتاريخ 27/12/2026. الرصيد المتاح 17,551.65 درهم', 'متجر الشمال'],
  ['شراء بمبلغ 85.25 ريال لدى متجر الشمال من بطاقتك المنتهية 1234', 'متجر الشمال'],
  ['شراء بمبلغ 85.25 ريال لدى متجر الشمال بالبطاقة المنتهية 1234', 'متجر الشمال'],
  ['شراء بمبلغ 85.25 ريال لدى متجر الشمال ببطاقتك المنتهية بـ 1234', 'متجر الشمال'],
  ['شراء بمبلغ 85.25 ريال لدى متجر الشمال عن طريق بطاقتك *1234', 'متجر الشمال'],
  ['شراء بمبلغ 85.25 ريال لدى متجر الشمال بتاريخ 27/12/2026. إذا لم تتم العملية من قبلك فاتصل بنا', 'متجر الشمال'],
  // The same footer with "and", "then" or "in case" joined to it: the payment was made all the same.
  ['شراء بمبلغ 85.25 ريال لدى متجر الشمال. وإذا لم تتم العملية من قبلكم فاتصلوا بنا', 'متجر الشمال'],
  ['شراء بمبلغ 85.25 ريال لدى متجر الشمال. فإذا لم تتم العملية من قبلك فاتصل بنا', 'متجر الشمال'],
  ['شراء بمبلغ 85.25 ريال لدى متجر الشمال. في حالة لم تتم العملية من قبلك فاتصل بنا', 'متجر الشمال'],
  ['تم خصم 85.25 درهم من بطاقتك المنتهية بـ 1234 لدى متجر الشمال. إذا لم تقم بهذه العملية فاتصل بنا على 600000000', 'متجر الشمال'],
  // A number inside the name is the shop's, and a name without such an end is the run itself.
  ['Purchase of AED 48.00 with card ending 1234 at NORTH 24 CAFE. Avl Bal AED 900.00.', 'NORTH 24 CAFE'],
  ['Purchase of AED 48.00 with card ending 1234 at NORTHSHOP ON THE CREEK, DUBAI.', 'NORTHSHOP ON THE CREEK'],
];

/** No money moved: no banner. */
const SILENT = [
  'Your purchase of AED 500.00 at NORTHSHOP was denied.',
  'Your purchase of AED 500.00 at NORTHSHOP was refused by the bank.',
  'Your purchase of AED 500.00 at NORTHSHOP could not be authorised.',
  'Your Card ending 1234 was used for AED 500.00 at NORTHSHOP. Transaction was rejected due to card limit.',
  'Your Card ending 1234 was used for AED 500.00 at NORTHSHOP. Transaction was not approved.',
  'Your purchase of AED 2,400.00 at NORTHSHOP has been converted to EMI for 12 months.',
  'A purchase of AED 500.00 at NORTHSHOP has been earmarked on your Card 1234.',
  'Your card ending 1234 was used for AED 500.00 at NORTHSHOP. The payment did not go through.',
  'لم تكتمل عملية الشراء بمبلغ 120 ريال لدى متجر الشمال ببطاقتك *1234',
  'تعذر إتمام الشراء من متجر الشمال بمبلغ 120 ريال',
  'شراء بمبلغ 120 ريال لدى متجر الشمال. لم تتم الموافقة على العملية: الرصيد غير كاف',
  'تعذرت عملية الشراء بمبلغ 120 ريال لدى متجر الشمال ببطاقتك *1234',
  'تعذّر إتمام عملية شراء بمبلغ 120 ريال لدى متجر الشمال',
  'لم يتم خصم مبلغ 120 ريال من بطاقتك *1234 لدى متجر الشمال',
  'عملية شراء بمبلغ 120 ريال لدى متجر الشمال غير مكتملة',
];

module.exports = { NAMED, SILENT };
