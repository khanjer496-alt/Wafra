/**
 * Saudi and UAE banks print most alerts as a receipt, not a sentence:
 *
 *   Online Purchase / Amount: SAR 115.00 / Card: *0150 - mada / At: STC Channel / On: 2025-02-09 12:07
 *   حوالة داخلية واردة / بـ:55 رس / من:NAME / في:08/08/26 02:13
 *
 * The bank grammar (sms-parser.ts) reads the layouts it was taught and refuses the rest, and that refusal stands
 * for sentences: letting a broader reader reopen them once brought in holds and offers. This recognises the shape
 * itself, which neither of those has: a movement named in the heading, its amount and parties under labels, and the
 * minute it was booked.
 */
import { asciiDigits } from '@/lib/world-fold';

/** A label with its colon, or the bare words the same receipts print ("Amount 93.10 From: … Date 19/02/2026"). */
const FIELD = /(?<![\p{L}\d])(?:from|to|at|on|by|of|via|cards?|(?:credit|debit|mada) card|iban(?:\/alias)?|account(?: number)?|acc|a\/c|bank|fees?|country|amount|date|time|ref(?:erence)?|merchant|sender(?: name| account no\.?)?|balance|channel|instal?lment|remaining amount|available balance(?: is)?|من(?: حساب| بطاقة)?|الى|إلى|ﻣن|اﻟﻰ|لدى|ﻟدى|في|فى|ﻓﻲ|بطاق[ةه](?: (?:مدى|ائتمانية))?|ﺑطﺎﻗة|البطاقة|مبلغ|ﻣﺑﻟﻎ|المبلغ|القيمة|بمبلغ|بـ|ب|رسوم(?: وضريبة)?|الرسوم|حساب|رقم الحساب|التاجر|ال?مفوتر|ال?خدمة|رقم (?:الفاتورة|العملية|المرجع)|عبر|الجهة|ال?رصيد|الدولة|الصرف المتبقي|حد الصرف المتبقي|إجمالي المبلغ المستحق|مرجع)\s?[:：]/giu;
const PLAIN_FIELD = /(?<![\p{L}\d])(?:amount(?: of)?\s(?=[A-Z]{0,3}\s?\d)|(?:to|from) account\s|card ending in\s|(?:credit|mada|debit) card\s(?=\*)|remaining limit\s|date\s(?=\d)|مبلغ\s(?=[\d\p{L}]{0,5}\s?\d)|من حساب\s|الى بطاق[ةه]\s|في\s(?=\d))/giu;
const DAY = String.raw`(?:\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}|\d{1,2}[ -]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ -]?\d{2,4})`;
/** The day and the minute, together: an offer or a reminder ends on a day, a booking on a minute. */
const MOMENT = new RegExp(String.raw`${DAY}[\s,،]{0,3}(?:at\s|الساعة\s)?\s?\d{1,2}:\d{2}|\d{1,2}:\d{2}(?::\d{2})?\s?(?:[ap]m\s)?${DAY}|\d{1,2}[/-]\d{1,2}\sat\s\d{1,2}:\d{2}`, 'iu');
/** Notices laid out the same way about something that has not moved money. */
const NO_MOVEMENT = /(?<!\p{L})(?:created|scheduled|set\s?up|registered|activat(?:ed|ion)|updated|added\s+(?:beneficiary|card)|beneficiary\s+(?:added|activated)|request(?:ed)?|limit\s+(?:change|update|increase)|statement|due\s+date|minimum|reminder|offer|(?:إضافة|اضافة|تفعيل|تعديل|حذف)\s+(?:ال)?(?:مستفيد|بطاقة|حد|أمر|امر|خدمة)\p{L}*|جدولة|مجدول\p{L}*|كشف\s+حساب|تاريخ\s+الاستحقاق|الحد\s+الأدنى|تذكير|عرض\s+خاص)(?!\p{L})/iu;

/** Whether the message is laid out as a bank's receipt for one booked movement. It says nothing about which. */
export const isReceiptLayout = (source: string): boolean => {
  if (source.length > 600 || NO_MOVEMENT.test(source)) return false;
  const text = asciiDigits(source);
  const fields = new Set([...text.matchAll(FIELD), ...text.matchAll(PLAIN_FIELD)].map((match) => match[0].replace(/[\s:：]+/gu, ' ').trim().toLowerCase()));
  return fields.size >= 2 && MOMENT.test(text);
};
