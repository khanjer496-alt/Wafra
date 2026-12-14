/**
 * Whether a title names a person, a family member, a personal pot or a money
 * transfer rather than a business. Such a name is never searched online. The
 * merchant and bank logo resolvers and the logo scope rule all ask this one
 * question, so it is kept free of imports.
 */

/** Lowercase letters and digits only, with Arabic, Persian and Urdu spellings folded together. */
function personKey(value: string): string {
  return value.normalize('NFKD').toLowerCase()
    .replace(/\p{M}+/gu, '')
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىی]/g, 'ي').replace(/ک/g, 'ك')
    .replace(/[ہەھۀ]/g, 'ه').replace(/ۃ/g, 'ة')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

const keyed = (words: readonly string[]): Set<string> => new Set(words.map(word => personKey(word)));

// A transfer to or from someone, money sent or received, or a gift names a
// person, not a merchant.
const PERSON_ROW = /^(?:(?:incoming|outgoing|bank|internal|instant|local|international)\s+)?(?:transfer|trf|tfr|remittance|payment|money|salary|refund)\s+(?:to|from|by|for)\b|^(?:sent|send|sending|received|receive|receiving|sender|receiver|beneficiary|recipient|payee|gift(?:ed)?\s+(?:to|for|from)|(?:money|cash|funds)\s+(?:sent|received)|venmo|zelle|p2p|paid\s+to\s+(?:mr|mrs|ms|miss|dr)|to|from)(?:\s|$)/iu;
// The same in Arabic, Persian and Urdu, read on the folded key ("حوالة إلى أحمد",
// "تحويل من خالد", "حوالہ احمد").
const ARABIC_PERSON_ROW = /^(?:حوال[ةه]|تحويل|ارسال|ارسلت|مرسل[ةه]?|استلام|استلمت|مستلم[ةه]?|هدي[ةه]|[اإ]لي|من)(?:\s|$)/u;
// An email address, a web address or a UPI handle names an account, not a shop.
const CONTACT = /@|www\.|:\/\//iu;
// Words that, before a name, say it was paid, sent or referenced ("Paid 75 Sara", "Ref 123 Ahmed").
const PAYEE_LEAD = /^(?:(?:paid|pay|payment|sent|send|ref|reference)\s+)+/iu;
// Remittance and person-to-person services and rails written as more than one word.
const TRANSFER_PHRASE = /(?:^| )(?:western union|stc pay|apple cash|cash app|pay now|money gram|fund transfer|funds transfer)(?: |$)/u;

// "To", "from", "for" and "by" anywhere say who the money went to or came from
// ("Western Union to JOHN SMITH", "واریز به علی"). "ل" is Arabic "for" once
// its connecting stroke is folded away ("لـ أحمد").
const DIRECTION_WORDS = keyed(['to', 'from', 'for', 'by', 'الي', 'الى', 'إلى', 'من', 'به', 'ل']);
// Transfers, remittances and person-to-person rails anywhere in the title.
const TRANSFER_WORDS = keyed([
  'transfer', 'transfers', 'transferred', 'trf', 'tfr', 'ft', 'ipp', 'aani', 'remittance', 'remit', 'remitted',
  'wise', 'paynow', 'venmo', 'zelle', 'upi', 'imps', 'neft', 'rtgs', 'p2p', 'cashapp', 'moneygram', 'stcpay',
  'salary', 'wages', 'payroll',
  'حواله', 'حوالة', 'تحويل', 'واريز', 'انتقال', 'ارسال', 'راتب',
]);
// A form of address before a name.
const HONORIFICS = keyed([
  'mr', 'mrs', 'ms', 'miss', 'md', 'syed', 'sayed', 'sayyid', 'sheikh', 'shaikh', 'haji', 'hajji', 'shri', 'smt',
  'السيد', 'سيد', 'حاجي', 'الحاج',
]);
// Common given names. A name made only of these, the family names below and
// Arabic particles ("bin", "Al ...") is a person. Names that also front a
// well-known brand on their own (Zain, Lulu, Noor, Huda, Reem, Max) are left
// out; reviewed brands are matched before this is asked. Western given names
// are not listed: "John Lewis" and "Paul Smith" are shops.
const GIVEN_NAMES = keyed([
  'ahmed', 'ahmad', 'mohammed', 'mohammad', 'mohamed', 'muhammad', 'mohd', 'ali', 'khalid', 'khaled', 'omar', 'umar',
  'yousef', 'yousif', 'youssef', 'yusuf', 'hassan', 'hasan', 'hussain', 'hussein', 'husain', 'ibrahim', 'abdullah',
  'abdulla', 'abdulrahman', 'abdulaziz', 'saeed', 'sultan', 'rashid', 'rashed', 'hamdan', 'mansoor', 'mansour',
  'nasser', 'naser', 'faisal', 'majid', 'majed', 'salem', 'saleh', 'saud', 'fahad', 'fahd', 'tariq', 'tarek',
  'waleed', 'walid', 'hamad', 'hamed', 'mustafa', 'mostafa', 'mahmoud', 'ziad', 'zaid', 'zayed', 'sara', 'sarah',
  'fatima', 'fatma', 'aisha', 'ayesha', 'maryam', 'mariam', 'noura', 'nora', 'layla', 'laila', 'leila', 'hind',
  'amna', 'asma', 'hessa', 'shaikha', 'mona', 'latifa',
  // South Asian and Persian given names common among the Gulf's residents.
  'raju', 'ravi', 'priya', 'suresh', 'ramesh', 'rajesh', 'mahesh', 'ganesh', 'anil', 'sunil', 'vijay', 'sanjay',
  'deepak', 'amit', 'arun', 'ajay', 'rahul', 'rohit', 'pooja', 'anita', 'sunita', 'lakshmi', 'krishna', 'gopal',
  'babu', 'raza', 'reza', 'hossein', 'mehdi', 'mahdi', 'zahra', 'fatemeh', 'amir', 'hamid', 'javad', 'mohsen',
  'احمد', 'محمد', 'علي', 'خالد', 'عمر', 'يوسف', 'حسن', 'حسين', 'ابراهيم', 'عبدالله', 'عبدالرحمن', 'عبدالعزيز',
  'سعيد', 'سلطان', 'راشد', 'حمدان', 'منصور', 'ناصر', 'فيصل', 'ماجد', 'سالم', 'صالح', 'فهد', 'طارق', 'وليد', 'حمد',
  'مصطفي', 'محمود', 'زياد', 'زايد', 'ساره', 'سارة', 'فاطمه', 'فاطمة', 'عائشه', 'عائشة', 'مريم', 'نوره', 'نورة',
  'ليلي', 'هند', 'امنه', 'امنة', 'اسماء', 'حصه', 'حصة', 'شيخه', 'شيخة', 'مني', 'لطيفه', 'لطيفة',
  'رضا', 'مهدي', 'زهرا', 'امير', 'حميد', 'جواد', 'محسن',
]);
// Family names and name parts that, beside a given name, finish a person's name ("Raju Kumar", "علی رضایی").
const FAMILY_NAMES = keyed([
  'khan', 'kumar', 'kumari', 'singh', 'kaur', 'sharma', 'verma', 'gupta', 'reddy', 'nair', 'pillai', 'iyer', 'menon',
  'yadav', 'mishra', 'rao', 'devi', 'begum', 'bibi', 'akhtar', 'iqbal', 'qureshi', 'siddiqui', 'chaudhry', 'chaudhary',
  'mirza', 'rahman', 'rehman', 'hosseini', 'rezaei', 'mohammadi', 'ahmadi', 'karimi', 'rahimi', 'moradi', 'jafari',
  'abbasi', 'sadeghi', 'shah',
  'خان', 'رضایی', 'حسینی', 'محمدی', 'احمدی', 'کریمی', 'رحیمی', 'عباسی',
]);
const NAME_PARTICLES = keyed(['al', 'el', 'bin', 'bint', 'ibn', 'abu', 'abdul', 'abdel', 'بن', 'بنت', 'ابن', 'ابو', 'عبد']);
// A family member, or a personal or private pot: "Loan from dad", "Savings for family", "Ahmed personal".
const RELATION_WORDS = keyed([
  'dad', 'daddy', 'mom', 'mommy', 'mum', 'mummy', 'mother', 'father', 'brother', 'sister', 'wife', 'husband', 'son',
  'daughter', 'uncle', 'aunt', 'auntie', 'cousin', 'grandma', 'grandpa', 'grandmother', 'grandfather', 'friend', 'family',
  'ابي', 'امي', 'اخي', 'اختي', 'زوجي', 'زوجتي', 'ابني', 'بنتي', 'ابنتي', 'والدي', 'والدتي', 'الوالد', 'الوالده', 'الوالدة',
  'صديقي', 'خالي', 'عمي', 'خالتي', 'عمتي', 'اهلي', 'لاهلي', 'للاهل', 'الاهل', 'عائلتي', 'لعائلتي', 'عائله', 'عائلة',
  'العائله', 'العائلة', 'للعائله', 'للعائلة',
]);
const PRIVATE_WORDS = keyed(['personal', 'private', 'شخصي', 'خاص']);
// Help at home is paid to a person: "Maid Priya", "Driver Raju", "Nanny".
const HOUSEHOLD_WORDS = keyed([
  'maid', 'housemaid', 'nanny', 'driver', 'cleaner', 'cook', 'gardener', 'babysitter', 'tutor', 'helper', 'servant',
  'خادمه', 'خادمة', 'شغاله', 'شغالة', 'سائق', 'مربيه', 'مربية', 'طباخ', 'مدرس',
]);
const POT_WORDS = keyed([
  'my', 'our', 'own', 'of', 'the', 'and', 'account', 'acct', 'savings', 'saving', 'loan', 'gift', 'money',
  'allowance', 'support', 'expenses', 'fund', 'pocket', 'حساب', 'توفير', 'مصروف', 'هديه', 'هدية', 'قرض',
]);

const isName = (word: string): boolean => GIVEN_NAMES.has(word) || FAMILY_NAMES.has(word);

// Asked again for every row and every render of the same title: remember the
// answer for the titles on screen, and start over rather than grow without bound.
const MAX_REMEMBERED = 512;
const remembered = new Map<string, boolean>();

/**
 * "حوالة إلى أحمد", "Received Ahmed Ali", "Gift to Sara", "Paid 75 Sara",
 * "Mohammed Al Mansouri", "Raju Kumar", "Mr John Smith", "FT JOHN SMITH",
 * "UPI raju@okaxis", "واریز به علی", "Maid Priya", "Private Family Shop",
 * "Savings for family", "Dad account": each names a person or a transfer, so it
 * is never searched.
 * A reviewed brand is matched before this is asked.
 */
export function namesAPerson(title: string): boolean {
  const known = remembered.get(title);
  if (known !== undefined) return known;
  const answer = decide(title);
  if (remembered.size >= MAX_REMEMBERED) remembered.clear();
  remembered.set(title, answer);
  return answer;
}

function decide(title: string): boolean {
  const raw = title.normalize('NFKC').trim();
  if (!raw) return false;
  if (CONTACT.test(raw) || PERSON_ROW.test(raw)) return true;
  const key = personKey(raw);
  if (ARABIC_PERSON_ROW.test(key) || TRANSFER_PHRASE.test(key)) return true;
  const words = key.split(' ').filter(word => word && !/\p{N}/u.test(word));
  if (words.length === 0) return false;
  // Who the money went to or came from, a transfer rail, or a form of address,
  // anywhere in the title; or "لأحمد" ("for Ahmed") written as one word.
  if (words.some(word => DIRECTION_WORDS.has(word) || TRANSFER_WORDS.has(word) || HONORIFICS.has(word)
    || (word.startsWith('ل') && isName(word.slice(1))))) return true;
  // A relative, help at home or a private pot: every word says so ("Dad account",
  // "Maid Priya"), or a private or personal word sits beside a relative or a name
  // ("Private Family Shop").
  const personal = words.some(word => RELATION_WORDS.has(word) || PRIVATE_WORDS.has(word) || HOUSEHOLD_WORDS.has(word));
  if (personal && words.every(word => RELATION_WORDS.has(word) || PRIVATE_WORDS.has(word) || HOUSEHOLD_WORDS.has(word)
    || POT_WORDS.has(word) || isName(word))) return true;
  if (words.some(word => PRIVATE_WORDS.has(word)) && words.some(word => RELATION_WORDS.has(word) || isName(word))) return true;
  return personNameOnly(personKey(raw.replace(PAYEE_LEAD, '')).split(' ').filter(word => word && !/\p{N}/u.test(word)));
}

/**
 * A given or family name, then only names and Arabic family names ("Ahmed Ali",
 * "Raju Kumar", "Sara bin Rashid", "Mohammed Al Mansouri", "احمد المنصوري").
 * A Western surname is not guessed: "John Lewis" and "Paul Smith" are shops.
 */
function personNameOnly(words: readonly string[]): boolean {
  if (words.length === 0 || words.length > 5 || !isName(words[0])) return false;
  return words.every((word, index) => index === 0 || isName(word) || NAME_PARTICLES.has(word)
    || NAME_PARTICLES.has(words[index - 1]) || /^ال\p{Script=Arabic}{2,}$/u.test(word));
}
