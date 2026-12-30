'use strict';
/**
 * Which headings of a bank's notice tell of no payment.
 *
 * "Budget exceeded", "Neuer Empfänger", "Faturanızı ödeyin": whatever sum and shop stand below, nobody has paid. The list
 * behind `tellsNoPayment` knows some sixty languages and is read without accents, so its words can fall on those of a
 * payment: "payée" is paid and no payee, "prêt" is a loan and no price, "vita" is a dispute in Hungary and "done" in
 * Madagascar. Each of these once held a finished payment back. So the list is held here against everything it must not
 * take: the phrases the reader itself knows for money that has moved, and the names of the shops and apps it carries.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const built = (name) => require(path.join(__dirname, '../build', `${name}.js`));
const { tellsNoPayment } = built('notice-heading');
const { WORLD_WORDS } = built('world-alert-data.generated');
const { LOCAL_BRANDS } = built('local-brands');
const { APPS_AT_HOME } = built('finance-apps-at-home');

const none = (titles) => assert.deepEqual(titles.filter((title) => !tellsNoPayment(title)), [], 'these tell of no payment');
const some = (titles) => assert.deepEqual(titles.filter((title) => tellsNoPayment(title)), [], 'these are no such heading');

test('a budget, a limit, a request, an offer, a new payee: no payment, in many languages', () => {
  none(['Budget exceeded', 'Your card limit', 'New payee added', 'Payment request', 'Loan offer', 'Dispute opened', 'Price change', 'Scheduled maintenance', 'Card frozen', 'Suspicious activity',
    'Budget überschritten', 'Kreditangebot', 'Neuer Empfänger', 'Preisänderung', 'Budget dépassé', 'Nouveau bénéficiaire', 'Paiement programmé', 'Presupuesto superado', 'Nuevo beneficiario',
    'Orçamento ultrapassado', 'Novo beneficiário', 'Budget superato', 'Nuovo beneficiario', 'Budget overschreden', 'Nieuwe begunstigde', 'Budgeten överskriden', 'Mål nått', 'Ny pris',
    'Budjetti ylittyi', 'Luottoraja ylitetty', 'Budżet przekroczony', 'Zgłoszony spór', 'Rozpočet překročen', 'Vita megnyitva', 'Vitatott tranzakció', 'Buget depășit', 'Бюджет превышен',
    'Новый получатель', 'Бюджет перевищено', 'Bütçe aşıldı', 'Yeni alıcı', 'Yedek kart yolda', 'Υπέρβαση προϋπολογισμού', 'الميزانية', 'طلب دفع', 'سقف البطاقة', 'בקשת תשלום',
    'बजट', 'নতুন প্রাপক', 'งบประมาณ', 'คำขอเงิน', 'Ngân sách', 'Yêu cầu thanh toán', 'Anggaran', 'Penerima baru', 'Kumbusho la malipo', 'Deni la mkopo', '予算', '送金リクエスト', '예산 초과', '송금 요청', '预算', '新增收款人']);
});

test('what is only expected, still owed or to be done', () => {
  none(['Estimated payment', 'Expected payment', 'Loyer dû', 'Pay your bill', 'Confirm this purchase', 'Complete your payment', 'Cancel your subscription', 'Paga tu recibo', 'Payez votre facture',
    'Betaal je rekening', 'Bezahlen Sie Ihre Rechnung', 'Maksa lasku', 'Opłać rachunek', 'Faturanızı ödeyin', 'Оплатите счёт', 'Tu factura vence mañana', 'Vence hoy', '请支付账单', 'ادفع فاتورتك']);
});

test('the rate of a foreign currency is no payment of its own', () => {
  none(['Exchange rate alert', 'Wechselkurs', 'Tipo de cambio', 'Taux de change', 'Курс валют', 'سعر الصرف', '汇率提醒', '為替レート']);
});

test('done, paid, received: the words that look like one of the list', () => {
  some(['Payment made', 'Card payment', 'Purchase', 'Facture payée', 'Remboursement de prêt', 'Prêt remboursé', 'Pris de votre compte', 'Virement reçu', 'Վճարումը կատարված է', 'Փոխանցումը կատարված է',
    'Vita ny fandoavana', 'Efa vita ny fandoavana', 'Penerimaan dana', 'Dana ditambahkan ke rekening', 'Lisätty tilille', 'Pievienots kontam', 'Купонный доход', 'Nakarating na ang pera',
    'Хуудас', 'הכסף הגיע ליעדו', 'إيداع مستحقات', 'Card maintenance fee', 'Account maintenance fee', 'Maksa par elektrību', '등록금 납부', '연체료 출금', '請求書支払い', '請求書払い完了', '逾期费用', 'คืนวงเงิน',
    'You had a refund', 'Cukai Taksiran', 'Državni proračun RH', 'Meta', 'Loyer du mois', 'Conferma di pagamento', 'Paga extra', 'Bill payment', 'Rent payment', 'Track record', 'Set Menu', 'MakeMyTrip']);
});

test('a shop, a company or a person that is called so', () => {
  some(['Virgin Active', 'Dolce Vita', 'Pret A Manger', 'Leader Price', 'MR PRICE HILLSIDE', 'Mercado Livre', 'Carrefour des Livres', 'Koray Spor', 'Frozen Yogurt Bar', 'Quiz Clothing', 'Minimarket Sol',
    'Blue Door Books Limited', 'NORTHSHOP LIMITED', 'Oto Yedek Parça', 'Hotel Vence', 'Raja Kumar', 'Alok Kumar', 'Deni Setiawan', 'Hind', 'Meta Ads', 'Budget Thuis', 'طلبات', 'السكة الحديد', 'Centraal Beheer', 'Adobe Creative Cloud']);
});

/** Phrases of the vocabulary that the list does take, and may: papers, limits and late fees, and words whose accent is lost in the folded data. */
const TAKEN = new Set([
  // Written with its accent, "payée", it is not: see above.
  'a ete payee', 'facture payee', 'payee avec ta', 'payee avec votre', 'payee par carte',
  // An order in Serbian and Croatian, "paid" in Bulgarian and Macedonian (in its own letters it is told apart by what follows).
  'plati',
  // A voucher, a debt, a limit, a claim, a statement or a minimum: the notice below has to say that money moved.
  'ваучер', 'зареждане на ваучер', 'vocha', 'umenunua vocha', 'reklamace uznana', 'outstanding amount', 'погашена задолженность', 'погашення кредитного ліміту', 'pagamento do extrato', 'charge over set limit',
  'cargo por pago atrasado', 'paminnelseavgift', 'valutakurstillaeg', 'न्यूनतम शेष शुल्क', '最低結存費', '先月分の特典', '特典ポイント', 'beregnet',
]);

test('no phrase the reader knows for money that moved is on the list', () => {
  const found = new Set();
  // done and received, their nouns, purchase, cash, fee, refund, bill, cashback, top-up, deposit, card payment, "completed"
  for (const words of Object.values(WORLD_WORDS)) for (const group of words.split('~')) {
    if ('dcnhptafrbkuqyK'.includes(group[0])) for (const phrase of group.slice(2).split('|')) if (tellsNoPayment(phrase)) found.add(phrase);
  }
  assert.deepEqual([...found].filter((phrase) => !TAKEN.has(phrase)), []);
});

/** Shops whose whole name is such a word: the reader knows them as brands before it asks. */
const CALLED_SO = new Set(['TIME TO EAT', 'MR PRECIO', 'MAKE A WISH AUSTRALIA', 'MAKE A WISH', 'MAKE A WISH MEXICO', 'MAKE A WISH SINGAPORE', 'ARCHAEOLOGICAL SURVEY', 'PRIJSVRIJ', 'BUDGETAIR', 'CHALLENGE', 'SKIN RENEWAL', 'LICENCE RENEWAL', 'budgetly']);

test('of some twenty thousand shops and apps hardly one is taken for such a heading', () => {
  const names = new Set();
  for (const lines of Object.values(LOCAL_BRANDS)) for (const line of lines.split('\n')) for (const name of line.replace(/^[a-z]+: /, '').split('; ')) {
    // Only names that are written as they are printed: a pattern with a choice in it is read elsewhere.
    if (/^[=^]?[\p{L}\d][\p{L}\p{M}\d &.'’-]{2,}$/u.test(name)) names.add(name.replace(/^[=^]/, ''));
  }
  for (const apps of Object.values(APPS_AT_HOME)) for (const name of apps.split(' ')) if (/\p{L}{3}/u.test(name)) names.add(name);
  assert.ok(names.size > 15000, `${names.size} names`);
  assert.deepEqual([...names].filter((name) => tellsNoPayment(name) && !CALLED_SO.has(name)), []);
});
