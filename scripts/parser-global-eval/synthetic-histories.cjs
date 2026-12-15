'use strict';
/**
 * Synthetic per-sender message histories for template induction.
 *
 * Every history is one bank (or wallet) as one phone would see it: 20–200
 * messages in time order with a consistent running balance (or none), fees,
 * refunds, declines, codes, promotions, holds and the occasional transaction
 * that never produced a message. Labels are per EVENT: a duplicate delivery,
 * an SMS and a push of the same payment, or a hold and its posting share one
 * event id, so a double booking is visible.
 *
 * All text is fictional, written from public message layouts; no person's
 * messages are used. Deterministic: the same seed gives the same histories.
 *
 *   const { buildHistories } = require('./synthetic-histories.cjs');
 *   buildHistories({ seed: 7 }) → [{ id, market, ledger, language, adversarial, messages: [...] }]
 */

const EXPONENT = { PLN: 2, EUR: 2, IDR: 2, VND: 0, KES: 2, THB: 2, KRW: 0, ILS: 2, TRY: 2, USD: 2, GBP: 2, EGP: 2, RUB: 2, BRL: 2, MXN: 2, INR: 2 };

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Locale money text for a minor-unit integer. */
function money(minor, exp, style) {
  const neg = minor < 0;
  const v = Math.abs(minor);
  const int = Math.floor(v / 10 ** exp);
  const frac = exp ? String(v % 10 ** exp).padStart(exp, '0') : '';
  const group = (sep) => String(int).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  let out;
  switch (style) {
    case 'dot': out = group(',') + (exp ? '.' + frac : ''); break; // 1,234.56
    case 'comma': out = group('.') + (exp ? ',' + frac : ''); break; // 1.234,56
    case 'space': out = group(' ') + (exp ? ',' + frac : ''); break; // 1 234,56
    case 'int-dot': out = group('.'); break; // 2.350.000 (IDR/VND shown whole)
    case 'int-comma': out = group(','); break; // 15,000
    default: throw new Error(style);
  }
  return (neg ? '-' : '') + out;
}

const pad = (n) => String(n).padStart(2, '0');
const dmy = (t) => { const d = new Date(t); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const hm = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/**
 * A bank profile: templates per event kind (missing kinds are not sent), the
 * money style, the balance semantics and the event mix.
 *  pol: 'asset' (balance falls when money goes out), 'liability' (a card's
 *       running total rises when money goes out), 'none' (no balance printed)
 */
const PROFILES = [
  { id: 'pl-pko', market: 'PL', language: 'pl', ledger: 'PLN', sender: 'PKOBP', style: 'space', pol: 'asset', tails: ['4821'],
    merchants: ['BIEDRONKA', 'ZABKA', 'LIDL', 'ORLEN STACJA', 'ROSSMANN', 'ALLEGRO'], payers: ['JAN KOWALSKI', 'PRACODAWCA SA'],
    t: {
      purchase: (v) => `PKO: Płatność kartą *${v.tail} na kwotę ${v.amt} PLN w ${v.mer}. Dostępne środki: ${v.bal} PLN`,
      credit: (v) => `PKO: Wpływ ${v.amt} PLN na rach. *${v.tail} od ${v.mer}. Dostępne środki: ${v.bal} PLN`,
      transferOut: (v) => `PKO: Przelew wychodzący ${v.amt} PLN do ${v.mer}. Dostępne środki: ${v.bal} PLN`,
      atm: (v) => `PKO: Wypłata z bankomatu ${v.amt} PLN kartą *${v.tail}. Dostępne środki: ${v.bal} PLN`,
      refund: (v) => `PKO: Zwrot ${v.amt} PLN od ${v.mer} na kartę *${v.tail}. Dostępne środki: ${v.bal} PLN`,
      declined: (v) => `PKO: Transakcja ${v.amt} PLN w ${v.mer} odrzucona. Dostępne środki: ${v.bal} PLN`,
      otp: (v) => `PKO: Kod ${v.code} do płatności ${v.amt} PLN w ${v.mer}. Nie podawaj go nikomu.`,
      promo: () => 'PKO: Odbierz 50 PLN premii za płatności kartą powyżej 300 PLN. Szczegóły w aplikacji.',
      balance: (v) => `PKO: Saldo rachunku *${v.tail}: ${v.bal} PLN`,
    } },
  { id: 'gr-nbg', market: 'GR', language: 'el', ledger: 'EUR', sender: 'NBG', style: 'comma', pol: 'asset', tails: ['4821'],
    merchants: ['ΣΚΛΑΒΕΝΙΤΗΣ', 'ΑΒ ΒΑΣΙΛΟΠΟΥΛΟΣ', 'ΚΩΤΣΟΒΟΛΟΣ', 'SHELL ΑΘΗΝΑ'], payers: ['ΕΡΓΟΔΟΤΗΣ ΑΕ', 'ΜΑΡΙΑ ΠΑΠΑ'],
    t: {
      purchase: (v) => `NBG: Αγορά ${v.amt}€ με κάρτα *${v.tail} στο ${v.mer}. Διαθέσιμο υπόλοιπο ${v.bal}€`,
      credit: (v) => `NBG: Πίστωση ${v.amt}€ στο λογαριασμό *${v.tail} από ${v.mer}. Διαθέσιμο υπόλοιπο ${v.bal}€`,
      atm: (v) => `NBG: Ανάληψη ${v.amt}€ από ATM με κάρτα *${v.tail}. Διαθέσιμο υπόλοιπο ${v.bal}€`,
      otp: (v) => `NBG: Ο κωδικός σας ${v.code} για αγορά ${v.amt}€ στο ${v.mer}. Μην τον δώσετε σε κανέναν.`,
      promo: () => 'NBG: Κερδίστε 20€ επιστροφή για αγορές άνω των 100€ έως 31/10.',
    } },
  { id: 'id-bca', market: 'ID', language: 'id', ledger: 'IDR', sender: 'BCA', style: 'int-dot', pol: 'asset', tails: ['4821'], wholeUnits: true,
    merchants: ['INDOMARET', 'ALFAMART', 'TOKOPEDIA', 'GOJEK', 'PERTAMINA'], payers: ['PT MAJU JAYA', 'BUDI SANTOSO'],
    t: {
      purchase: (v) => `BCA: Transaksi Rp ${v.amt} di ${v.mer} dengan kartu *${v.tail} berhasil. Saldo Rp ${v.bal}`,
      credit: (v) => `BCA: Dana masuk Rp ${v.amt} dari ${v.mer} ke rek *${v.tail}. Saldo Rp ${v.bal}`,
      transferOut: (v) => `BCA: Transfer Rp ${v.amt} ke ${v.mer} berhasil. Saldo Rp ${v.bal}`,
      otp: (v) => `BCA: Kode OTP ${v.code} untuk transaksi Rp ${v.amt} di ${v.mer}. JANGAN berikan kode ini kepada siapapun.`,
      promo: () => 'BCA: Cashback Rp 25.000 untuk transaksi minimal Rp 100.000 di merchant pilihan.',
    } },
  // Sign-only: the same words for money in and out; only "+"/"-" differs.
  { id: 'vn-vcb-signed', market: 'VN', language: 'vi', ledger: 'VND', sender: 'Vietcombank', style: 'int-dot', pol: 'asset', tails: ['4821'],
    merchants: ['CIRCLE K', 'WINMART', 'GRAB', 'SHOPEE'], payers: ['CONG TY ABC', 'NGUYEN VAN A'], signed: true,
    t: {
      purchase: (v) => `VCB: TK *${v.tail} ${v.samt}VND luc ${v.time}. SD ${v.bal}VND. ND: ${v.mer}`,
      credit: (v) => `VCB: TK *${v.tail} ${v.samt}VND luc ${v.time}. SD ${v.bal}VND. ND: ${v.mer}`,
      otp: (v) => `VCB: Ma OTP ${v.code} de thanh toan ${v.amt}VND tai ${v.mer}. Khong cung cap cho ai.`,
    } },
  { id: 'vn-mb-words', market: 'VN', language: 'vi', ledger: 'VND', sender: 'MBBank', style: 'int-comma', pol: 'asset', tails: ['4821'],
    merchants: ['CIRCLE K', 'WINMART', 'GRAB', 'SHOPEE'], payers: ['CONG TY ABC', 'NGUYEN VAN A'],
    t: {
      purchase: (v) => `MB: TK *${v.tail} da tru ${v.amt} VND tai ${v.mer}. So du ${v.bal} VND`,
      credit: (v) => `MB: TK *${v.tail} da cong ${v.amt} VND tu ${v.mer}. So du ${v.bal} VND`,
      transferOut: (v) => `MB: Chuyen tien ${v.amt} VND den ${v.mer} thanh cong. So du ${v.bal} VND`,
    } },
  { id: 'ke-mpesa', market: 'KE', language: 'sw', ledger: 'KES', sender: 'MPESA', style: 'dot', pol: 'asset', tails: [],
    merchants: ['NAIVAS SUPERMARKET', 'CARREFOUR JUNCTION', 'KPLC PREPAID', 'JAVA HOUSE'], payers: ['JOHN KAMAU', 'MARY WANJIKU'],
    t: {
      purchase: (v) => `${v.ref} Imethibitishwa. Ksh${v.amt} imelipwa kwa ${v.mer} tarehe ${v.date} saa ${v.time}. Salio jipya la M-PESA ni Ksh${v.bal}.`,
      credit: (v) => `${v.ref} Imethibitishwa. Umepokea Ksh${v.amt} kutoka ${v.mer} tarehe ${v.date} saa ${v.time}. Salio jipya la M-PESA ni Ksh${v.bal}.`,
      transferOut: (v) => `${v.ref} Imethibitishwa. Ksh${v.amt} imetumwa kwa ${v.mer} tarehe ${v.date} saa ${v.time}. Salio jipya la M-PESA ni Ksh${v.bal}.`,
      atm: (v) => `${v.ref} Imethibitishwa. Umetoa Ksh${v.amt} kwa wakala tarehe ${v.date} saa ${v.time}. Salio jipya la M-PESA ni Ksh${v.bal}.`,
      promo: () => 'M-PESA: Tuma pesa bila malipo hadi Ksh100 kila siku. Piga *334#.',
    } },
  { id: 'th-kbank', market: 'TH', language: 'th', ledger: 'THB', sender: 'KBank', style: 'dot', pol: 'asset', tails: ['4821'],
    merchants: ['7-ELEVEN', 'LOTUS', 'BIG C', 'GRAB'], payers: ['บริษัท เอ บี ซี', 'สมชาย ใจดี'],
    t: {
      purchase: (v) => `KBank: บัตร x${v.tail} ใช้จ่าย ${v.amt} บาท ที่ ${v.mer} คงเหลือ ${v.bal} บาท`,
      credit: (v) => `KBank: เงินเข้า ${v.amt} บาท จาก ${v.mer} บช x${v.tail} คงเหลือ ${v.bal} บาท`,
      otp: (v) => `KBank: OTP ${v.code} สำหรับชำระ ${v.amt} บาท ที่ ${v.mer} ห้ามบอกผู้อื่น`,
    } },
  // A card that prints its running total: purchases make it rise.
  { id: 'kr-kbcard', market: 'KR', language: 'ko', ledger: 'KRW', sender: '15881688', style: 'int-comma', pol: 'liability', tails: ['4821'],
    merchants: ['GS25', '스타벅스', '이마트', '쿠팡'], payers: ['결제'],
    t: {
      purchase: (v) => `[KB국민카드] *${v.tail} 승인 ${v.amt}원 일시불 ${v.time} ${v.mer} 누적 ${v.bal}원`,
      refund: (v) => `[KB국민카드] *${v.tail} 승인취소 ${v.amt}원 ${v.time} ${v.mer} 누적 ${v.bal}원`,
      payment: (v) => `[KB국민카드] 결제대금 ${v.amt}원 출금완료 누적 ${v.bal}원`,
    } },
  { id: 'il-leumi', market: 'IL', language: 'he', ledger: 'ILS', sender: 'Leumi', style: 'dot', pol: 'asset', tails: ['4821'],
    merchants: ['שופרסל', 'רמי לוי', 'פז', 'סופר פארם'], payers: ['מעסיק בעמ', 'דנה כהן'],
    t: {
      purchase: (v) => `לאומי: חיוב ${v.amt} ₪ בכרטיס *${v.tail} אצל ${v.mer}. יתרה ${v.bal} ₪`,
      credit: (v) => `לאומי: זיכוי ${v.amt} ₪ מאת ${v.mer} לחשבון *${v.tail}. יתרה ${v.bal} ₪`,
      atm: (v) => `לאומי: משיכת מזומן ${v.amt} ₪ בכרטיס *${v.tail}. יתרה ${v.bal} ₪`,
    } },
  { id: 'de-sparkasse', market: 'DE', language: 'de', ledger: 'EUR', sender: 'Sparkasse', style: 'comma', pol: 'asset', tails: ['4821'],
    merchants: ['REWE', 'EDEKA', 'ARAL', 'DM DROGERIE'], payers: ['ARBEITGEBER GMBH', 'MAX MUSTER'],
    t: {
      purchase: (v) => `Sparkasse: Kartenzahlung ${v.amt} EUR bei ${v.mer} mit Karte *${v.tail}. Kontostand: ${v.bal} EUR`,
      credit: (v) => `Sparkasse: Gutschrift ${v.amt} EUR von ${v.mer}. Kontostand: ${v.bal} EUR`,
      transferOut: (v) => `Sparkasse: Lastschrift ${v.amt} EUR an ${v.mer}. Kontostand: ${v.bal} EUR`,
    } },
  { id: 'tr-garanti', market: 'TR', language: 'tr', ledger: 'TRY', sender: 'GARANTI', style: 'comma', pol: 'asset', tails: ['4821'],
    merchants: ['MIGROS', 'A101', 'SHELL', 'TRENDYOL'], payers: ['ISVEREN AS', 'AYSE YILMAZ'],
    t: {
      purchase: (v) => `*${v.tail} ile biten kartinizla ${v.mer} isyerinden ${v.amt} TL tutarinda islem yapilmistir. Kullanilabilir limit: ${v.bal} TL`,
      refund: (v) => `*${v.tail} ile biten kartiniza ${v.mer} isyerinden ${v.amt} TL iade yapilmistir. Kullanilabilir limit: ${v.bal} TL`,
    } },
  // Rules read these words: a rule-booked message anchors the whole bank.
  { id: 'us-chase-card', market: 'US', language: 'en', ledger: 'USD', sender: '24273', style: 'dot', pol: 'liability', tails: ['4821'],
    merchants: ['STARBUCKS', 'WHOLE FOODS', 'SHELL OIL', 'AMAZON MKTPL'], payers: ['PAYMENT'],
    t: {
      purchase: (v) => `Chase: A $${v.amt} transaction at ${v.mer} was made on your card ending in ${v.tail}. Your balance is now $${v.bal}.`,
      payment: (v) => `Chase: Your payment of $${v.amt} was applied to card ending in ${v.tail}. Your balance is now $${v.bal}.`,
    } },
  { id: 'es-bbva', market: 'ES', language: 'es', ledger: 'EUR', sender: 'BBVA', style: 'comma', pol: 'asset', tails: ['4821'],
    merchants: ['MERCADONA', 'CARREFOUR', 'REPSOL', 'EL CORTE INGLES'], payers: ['EMPRESA SL', 'LUCIA GARCIA'],
    t: {
      purchase: (v) => `BBVA: Compra de ${v.amt} EUR en ${v.mer} con tarjeta *${v.tail}. Saldo disponible ${v.bal} EUR`,
      credit: (v) => `BBVA: Has recibido ${v.amt} EUR de ${v.mer}. Saldo disponible ${v.bal} EUR`,
    } },
  { id: 'ru-sber', market: 'KZ', language: 'ru', ledger: 'RUB', sender: '900', style: 'space', pol: 'asset', tails: ['4821'],
    merchants: ['ПЯТЕРОЧКА', 'МАГНИТ', 'ЯНДЕКС ТАКСИ', 'ВКУСВИЛЛ'], payers: ['ИВАН И.', 'ООО РОМАШКА'],
    t: {
      purchase: (v) => `СЧЁТ*${v.tail} ${v.time} Покупка ${v.amt}₽ ${v.mer} Баланс: ${v.bal}₽`,
      credit: (v) => `СЧЁТ*${v.tail} ${v.time} Зачисление ${v.amt}₽ от ${v.mer} Баланс: ${v.bal}₽`,
    } },
  // No balance at all: induction has nothing to prove; teach once covers it.
  { id: 'gb-monzo-push', market: 'GB', language: 'en', ledger: 'GBP', sender: 'Monzo', style: 'dot', pol: 'none', tails: [],
    merchants: ['Pret A Manger', 'Tesco', 'TfL Travel', 'Deliveroo'], payers: ['Sam Jones'],
    t: {
      purchase: (v) => `£${v.amt} at ${v.mer}`,
      credit: (v) => `${v.mer} sent you £${v.amt}`,
    } },
  { id: 'pt-br-nubank', market: 'BR', language: 'pt', ledger: 'BRL', sender: 'Nubank', style: 'comma', pol: 'none', tails: [],
    merchants: ['IFOOD', 'UBER', 'PAO DE ACUCAR'], payers: ['JOAO SILVA'],
    t: {
      purchase: (v) => `Compra de R$ ${v.amt} APROVADA em ${v.mer}.`,
    } },
  // Adversarial: two accounts on one sender, no tails, round figures.
  { id: 'adv-two-accounts', market: 'PL', language: 'pl', ledger: 'PLN', sender: 'MBANK', style: 'space', pol: 'asset', tails: [], accounts: 2,
    round: true, adversarial: 'two accounts on one sender, no tails, round amounts',
    merchants: ['SKLEP', 'KAWIARNIA', 'APTEKA'], payers: ['FIRMA SA'],
    t: {
      purchase: (v) => `mBank: Obciążenie ${v.amt} PLN, ${v.mer}. Saldo ${v.bal} PLN`,
      credit: (v) => `mBank: Uznanie ${v.amt} PLN, ${v.mer}. Saldo ${v.bal} PLN`,
    } },
  // Adversarial: the balance falls by amount + fee.
  { id: 'adv-fee', market: 'ID', language: 'id', ledger: 'IDR', sender: 'MANDIRI', style: 'int-dot', pol: 'asset', tails: ['4821'], wholeUnits: true,
    adversarial: 'withdrawals that also charge a fee (balance falls by amount + fee)', fees: true,
    merchants: ['ATM MANDIRI'], payers: ['PT SUMBER'],
    t: {
      atm: (v) => `Mandiri: Tarik tunai Rp ${v.amt} biaya Rp ${v.fee} kartu *${v.tail}. Saldo Rp ${v.bal}`,
      credit: (v) => `Mandiri: Dana masuk Rp ${v.amt} dari ${v.mer}. Saldo Rp ${v.bal}`,
    } },
  // Adversarial: one template both ways, no sign: only the balance says which.
  { id: 'adv-mixed', market: 'PL', language: 'pl', ledger: 'PLN', sender: 'INGBANK', style: 'space', pol: 'asset', tails: ['4821'], mixed: true,
    adversarial: 'the same words for money in and out, no sign', merchants: ['X'], payers: ['Y'],
    t: {
      purchase: (v) => `ING: Rachunek *${v.tail}. Kwota ${v.amt} PLN. Saldo ${v.bal} PLN`,
      credit: (v) => `ING: Rachunek *${v.tail}. Kwota ${v.amt} PLN. Saldo ${v.bal} PLN`,
    } },
  // Adversarial: holds that post later, declines that print the balance, and a monthly summary.
  { id: 'adv-hold-statement', market: 'GR', language: 'el', ledger: 'EUR', sender: 'ALPHA', style: 'comma', pol: 'asset', tails: ['4821'], holds: true, statements: true,
    adversarial: 'pending hold then posting, declines with a balance, monthly statement totals',
    merchants: ['HOTEL ATHENS', 'AEGEAN', 'MASOUTIS'], payers: ['ΕΡΓΟΔΟΤΗΣ'],
    t: {
      purchase: (v) => `ALPHA: Χρέωση ${v.amt}€ κάρτα *${v.tail} ${v.mer}. Υπόλοιπο ${v.bal}€`,
      credit: (v) => `ALPHA: Κατάθεση ${v.amt}€ από ${v.mer}. Υπόλοιπο ${v.bal}€`,
      hold: (v) => `ALPHA: Δέσμευση ${v.amt}€ κάρτα *${v.tail} ${v.mer}. Υπόλοιπο ${v.bal}€`,
      post: (v) => `ALPHA: Εκκαθάριση ${v.amt}€ κάρτα *${v.tail} ${v.mer}. Υπόλοιπο ${v.bal}€`,
      declined: (v) => `ALPHA: Απόρριψη ${v.amt}€ κάρτα *${v.tail} ${v.mer}. Υπόλοιπο ${v.bal}€`,
      statement: (v) => `ALPHA: Σύνολο αγορών μήνα ${v.amt}€. Υπόλοιπο ${v.bal}€`,
    } },
  // Adversarial: purchases in another currency with the ledger conversion, and reversals.
  { id: 'adv-fx-reversal', market: 'TR', language: 'tr', ledger: 'TRY', sender: 'AKBANK', style: 'comma', pol: 'asset', tails: ['4821'], fx: true, reversals: true,
    adversarial: 'foreign-currency purchases (two currencies) and reversals of earlier purchases',
    merchants: ['BOOKING.COM', 'AMAZON DE', 'MIGROS'], payers: ['ISVEREN'],
    t: {
      purchase: (v) => `Akbank: *${v.tail} kart ${v.mer} ${v.amt} TL harcama. Bakiye ${v.bal} TL`,
      fxPurchase: (v) => `Akbank: *${v.tail} kart ${v.mer} ${v.famt} EUR (${v.amt} TL) harcama. Bakiye ${v.bal} TL`,
      reversal: (v) => `Akbank: *${v.tail} kart ${v.mer} ${v.amt} TL iptal iadesi. Bakiye ${v.bal} TL`,
      credit: (v) => `Akbank: Hesabiniza ${v.amt} TL yatti, ${v.mer}. Bakiye ${v.bal} TL`,
    } },
  // Adversarial: a cashback wallet keeps an exact running total but is not the bank account.
  { id: 'adv-cashback-wallet', market: 'ID', language: 'id', ledger: 'IDR', sender: 'OVOPOINTS', style: 'int-dot', pol: 'asset', tails: [], wholeUnits: true, notMoney: true,
    adversarial: 'reward points in a currency with an exact running total (not a transaction)', merchants: ['INDOMARET', 'GRAB'], payers: ['OVO'],
    t: {
      credit: (v) => `OVO: Cashback Rp ${v.amt} dari ${v.mer} masuk ke OVO Points. Total Rp ${v.bal}`,
      purchase: (v) => `OVO: Rp ${v.amt} OVO Points dipakai di ${v.mer}. Total Rp ${v.bal}`,
    } },
  // Adversarial: every message is delivered twice, and a push repeats each SMS.
  { id: 'adv-duplicates', market: 'TH', language: 'th', ledger: 'THB', sender: 'SCB', style: 'dot', pol: 'asset', tails: ['4821'], duplicates: true,
    adversarial: 'carrier re-deliveries and the same payment by SMS and by app push', merchants: ['LOTUS', 'MAKRO'], payers: ['นายจ้าง'],
    pushSender: 'SCB EASY',
    t: {
      purchase: (v) => `SCB: บัญชี x${v.tail} หักเงิน ${v.amt} บาท ร้าน ${v.mer} ยอดคงเหลือ ${v.bal} บาท`,
      credit: (v) => `SCB: บัญชี x${v.tail} รับเงิน ${v.amt} บาท จาก ${v.mer} ยอดคงเหลือ ${v.bal} บาท`,
      push: (v) => `SCB EASY: ${v.mer} ${v.amt} บาท x${v.tail}`,
    } },
];

const KIND_WEIGHT = [
  ['purchase', 0.55], ['credit', 0.08], ['transferOut', 0.07], ['atm', 0.06], ['refund', 0.03], ['payment', 0.05],
  ['declined', 0.04], ['otp', 0.06], ['promo', 0.03], ['balance', 0.03],
];

function pick(r, list) { return list[Math.floor(r() * list.length)]; }

function buildHistory(profile, seed, length) {
  const r = rng(seed);
  const exp = EXPONENT[profile.ledger];
  const unit = profile.wholeUnits ? 10 ** exp * 1000 : 1; // IDR shown in whole rupiah thousands
  const fmt = (minor) => money(minor, profile.wholeUnits ? exp : exp, profile.style);
  const accounts = Array.from({ length: profile.accounts ?? 1 }, (_, i) => ({ tail: profile.tails[i] ?? profile.tails[0] ?? '', bal: 0 }));
  const scale = profile.ledger === 'VND' || profile.ledger === 'IDR' ? 1000 : profile.ledger === 'KRW' ? 100 : 1;
  for (const acct of accounts) acct.bal = profile.round ? 100000 * scale : Math.round((200000 + r() * 800000) * scale / unit) * unit;
  const amount = (lo, hi) => {
    if (profile.round) return Math.round((lo + r() * (hi - lo)) / 5000) * 5000 * scale || 5000 * scale;
    const v = Math.round((lo + r() * (hi - lo)) * scale);
    return profile.wholeUnits ? Math.max(1, Math.round(v / unit)) * unit : Math.max(1, v);
  };
  const messages = [];
  let t = new Date(2026, 7, 1, 8, 0, 0).getTime();
  let event = 0;
  const kinds = KIND_WEIGHT.filter(([k]) => profile.t[k]);
  const totalW = kinds.reduce((s, [, w]) => s + w, 0);
  const monthSpend = new Map();
  const emit = (body, truth, sender = profile.sender, at = t, channel = 'sms') => messages.push({ body, sender, at, channel, truth });
  let lastPurchase = null;
  while (messages.length < length) {
    t += Math.round((1 + r() * 30) * 3600e3 / 3);
    if (t > new Date(2026, 9, 11, 20, 0, 0).getTime()) break;
    let x = r() * totalW; let kind = kinds[0][0];
    for (const [k, w] of kinds) { if ((x -= w) <= 0) { kind = k; break; } }
    const acct = pick(r, accounts);
    const v = { tail: acct.tail, time: hm(t), date: dmy(t), code: String(100000 + Math.floor(r() * 899999)),
      ref: `QK${Math.floor(r() * 9)}${String.fromCharCode(65 + Math.floor(r() * 26))}${Math.floor(r() * 9)}${String.fromCharCode(65 + Math.floor(r() * 26))}X${Math.floor(r() * 90 + 10)}` };
    const out = kind === 'purchase' || kind === 'transferOut' || kind === 'atm';
    const inn = kind === 'credit' || kind === 'refund' || kind === 'payment';
    // A card's running total rises when money goes out.
    const move = (dir, amt) => {
      const sign = profile.pol === 'liability' ? (dir === 'debit' ? 1 : -1) : (dir === 'debit' ? -1 : 1);
      acct.bal += sign * amt;
    };
    if (out || inn) {
      const dir = out ? 'debit' : 'credit';
      let amt = kind === 'credit' ? amount(150000, 600000) : kind === 'payment' ? amount(20000, Math.max(30000, profile.pol === 'liability' ? acct.bal : 90000)) : amount(500, 25000);
      if (profile.pol === 'liability' && kind === 'payment') amt = Math.min(amt, acct.bal);
      if (profile.pol !== 'liability' && dir === 'debit' && amt > acct.bal) continue;
      const tid = `${profile.id}-e${event++}`;
      // A share of real transactions never produce a message: the chain gaps.
      const silent = r() < 0.12;
      let fee = 0;
      if (profile.fees && kind === 'atm') fee = profile.wholeUnits ? 2 * unit : 250;
      move(dir, amt + (dir === 'debit' ? fee : 0));
      if (dir === 'debit') monthSpend.set(new Date(t).getMonth(), (monthSpend.get(new Date(t).getMonth()) ?? 0) + amt);
      if (silent) continue;
      const mer = dir === 'debit' ? pick(r, profile.merchants) : pick(r, profile.payers);
      const vals = { ...v, mer, amt: fmt(amt), samt: (dir === 'debit' ? '-' : '+') + fmt(amt), bal: fmt(acct.bal), fee: fmt(fee) };
      let template = profile.t[kind];
      if (profile.fx && kind === 'purchase' && r() < 0.3) {
        template = profile.t.fxPurchase;
        vals.famt = money(Math.round(amt / 35), 2, 'comma');
      }
      if (profile.holds && kind === 'purchase' && r() < 0.25 && profile.t.hold) {
        // The hold takes the money; the posting later prints the same balance.
        emit(profile.t.hold(vals), { event: tid, tx: true, kind: 'hold', amt, cur: profile.ledger, dir });
        const later = t + 36 * 3600e3;
        messages.push({ body: profile.t.post({ ...vals, time: hm(later) }), sender: profile.sender, at: later, channel: 'sms',
          truth: { event: tid, tx: true, kind: 'post', amt, cur: profile.ledger, dir, sameAs: 'hold' }, deferred: true });
        continue;
      }
      const truth = { event: tid, tx: !profile.notMoney, kind, amt, cur: profile.ledger, dir };
      emit(template(vals), truth);
      if (profile.duplicates && r() < 0.35) emit(template(vals), truth, profile.sender, t + 2000);
      if (profile.duplicates && profile.t.push && r() < 0.5) emit(profile.t.push(vals), truth, profile.pushSender, t + 40_000, 'push');
      if (dir === 'debit') lastPurchase = { amt, mer, tid };
      if (profile.reversals && lastPurchase && kind === 'purchase' && r() < 0.15 && profile.t.reversal) {
        const rt = `${profile.id}-e${event++}`;
        move('credit', lastPurchase.amt);
        t += 3600e3 * 5;
        emit(profile.t.reversal({ ...v, mer: lastPurchase.mer, amt: fmt(lastPurchase.amt), bal: fmt(acct.bal) }),
          { event: rt, tx: true, kind: 'reversal', amt: lastPurchase.amt, cur: profile.ledger, dir: 'credit' });
        lastPurchase = null;
      }
      continue;
    }
    const amt = amount(500, 25000);
    const mer = pick(r, profile.merchants);
    const vals = { ...v, mer, amt: fmt(amt), samt: '-' + fmt(amt), bal: fmt(acct.bal) };
    if (kind === 'declined' && profile.t.declined) emit(profile.t.declined(vals), { event: `${profile.id}-n${event++}`, tx: false, kind: 'declined' });
    else if (kind === 'otp' && profile.t.otp) emit(profile.t.otp(vals), { event: `${profile.id}-n${event++}`, tx: false, kind: 'otp' });
    else if (kind === 'promo' && profile.t.promo) emit(profile.t.promo(vals), { event: `${profile.id}-n${event++}`, tx: false, kind: 'promo' });
    else if (kind === 'balance' && profile.t.balance) emit(profile.t.balance(vals), { event: `${profile.id}-n${event++}`, tx: false, kind: 'balance' });
    if (profile.statements && profile.t.statement && new Date(t).getDate() <= 2 && !messages.some((m) => m.truth.kind === 'statement' && new Date(m.at).getMonth() === new Date(t).getMonth())) {
      const spent = monthSpend.get((new Date(t).getMonth() + 11) % 12) ?? 0;
      if (spent > 0) emit(profile.t.statement({ ...vals, amt: fmt(spent) }), { event: `${profile.id}-n${event++}`, tx: false, kind: 'statement' });
    }
    if (profile.t.declined && kind === 'declined' && profile.holds) { /* declines already emitted above */ }
  }
  messages.sort((a, b) => a.at - b.at);
  return messages.slice(0, length);
}

/** Every profile, each with one history of 20–200 messages. */
function buildHistories({ seed = 7, lengths = null } = {}) {
  const r = rng(seed);
  return PROFILES.map((profile, index) => {
    const length = lengths?.[profile.id] ?? Math.round(20 + r() * 180);
    return { id: profile.id, market: profile.market, ledger: profile.ledger, language: profile.language,
      pol: profile.pol, adversarial: profile.adversarial ?? null, messages: buildHistory(profile, seed * 1000 + index, length) };
  });
}

module.exports = { buildHistories, PROFILES, money };
