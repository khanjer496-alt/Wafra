// The worldwide alert reader's small parts, one by one: how money, days, letters and names are written in each
// country, whose account digits a message prints, which apps are a bank, and how a sender shared by two countries is
// read. Whole messages through the app's own import paths are in world-alert-library and world-alert-cases.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { foldText, foldWithMap, asciiDigits } = require('./build/world-fold.js');
const { scanWorldMoney, mayHoldWorldMoney } = require('./build/world-money.js');
const { readWorldAlert } = require('./build/world-alert-reader.js');
const { readWorldDay, worldCountry, worldKind, worldMovement, worldNamesOwnTail, worldRefusal } = require('./build/world-alert-event.js');
const { worldOwnDigits } = require('./build/world-own-digits.js');
const { isReceiptLayout } = require('./build/receipt-layout.js');
const { financeAppSender } = require('./build/finance-app-identity.js');
const { businessPayee, upiPayee } = require('./build/business-payee.js');
const { detectLaunchMarketFromSender, setActiveMarket, setLedgerCurrency } = require('./build/markets.js');

let pass = 0;
let fail = 0;
function ok(name, condition, detail) {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail)); }
}
/** One check for a table of [what goes in, what must come out]. */
function table(name, rows, run) {
  const wrong = rows.map(([input, expected]) => ({ input, expected, got: run(input) })).filter(({ expected, got }) => JSON.stringify(expected) !== JSON.stringify(got));
  ok(`${name} (${rows.length})`, wrong.length === 0, wrong);
}

// ── letters and digits ──────────────────────────────────────────────────────────────────────────────────────────
table('letters fold to one plain form in every script', [
  ['İŞLEM Tutarı', 'islem tutari'], ['Płatność kartą', 'platnosc karta'], ['Überweisung', 'uberweisung'], ['ĐÃ THANH TOÁN', 'da thanh toan'],
  ['ОПЛАТА', 'оплата'], ['مَدْفُوع ١٢٣', 'مدفوع 123'], ['１２３４円', '1234円'], ['पेमेंट ₹१,२३४', 'पेमेंट ₹1,234'], ['two   spaces', 'two spaces'],
], foldText);
{
  const source = 'ﬁn  €5';
  const { text, at } = foldWithMap(source);
  ok('every folded letter knows where it came from', text === 'fin €5' && at.length === text.length + 1 && at[text.indexOf('€')] === source.indexOf('€') && at.at(-1) === source.length, { text, at });
}
ok('digits of any script become 0-9 without moving a character', asciiDigits('١٢٣ ۴۵۶ १२३ ๑๒๓') === '123 456 123 123' && asciiDigits('No. ５').length === 'No. ５'.length);

// ── money ───────────────────────────────────────────────────────────────────────────────────────────────────────
const money = ([country, ledgerCurrency, text]) => scanWorldMoney(text, { country, ledgerCurrency }).map(({ value }) => (value ? `${value.minorUnits} ${value.currency}` : 'unread'));
table('amounts are read the way each country writes them', [
  [['DE', 'EUR', 'Betrag 1.234,56 €'], ['123456 EUR']], [['CH', 'CHF', "CHF 12'500.00"], ['1250000 CHF']], [['SE', 'SEK', '1 234,50 kr'], ['123450 SEK']],
  [['PL', 'PLN', '1 234,56 zł'], ['123456 PLN']], [['CZ', 'CZK', '1 234,56 Kč'], ['123456 CZK']], [['HU', 'HUF', '12 345 Ft'], ['1234500 HUF']],
  [['GB', 'GBP', '£12'], ['1200 GBP']], [['TR', 'TRY', '1.234,56 TL'], ['123456 TRY']], [['IS', 'ISK', '12.345 kr.'], ['12345 ISK']],
  [['IN', 'INR', 'debited Rs. 1,23,456.00 on'], ['12345600 INR']], [['BD', 'BDT', 'BDT 10,00,000.00'], ['100000000 BDT']],
  [['JP', 'JPY', 'ご利用金額 ¥1,200'], ['1200 JPY']], [['CN', 'CNY', '支付人民币1,200.00元'], ['120000 CNY']], [['TW', 'TWD', 'NT$1,234'], ['123400 TWD']], [['KR', 'KRW', '12,500원'], ['12500 KRW']],
  [['TH', 'THB', '1,234.50 บาท'], ['123450 THB']], [['VN', 'VND', 'GD: -2,500,000VND'], ['2500000 VND']], [['ID', 'IDR', 'Rp150.000'], ['15000000 IDR']], [['PH', 'PHP', 'PHP3,200.00'], ['320000 PHP']],
  [['AE', 'AED', '١٬٢٣٤٫٥٦ د.إ'], ['123456 AED']], [['KW', 'KWD', 'KD 12.345'], ['12345 KWD']], [['OM', 'OMR', 'OMR 1.250'], ['1250 OMR']], [['TN', 'TND', '12,500 DT'], ['12500 TND']], [['MA', 'MAD', '1 234,56 DH'], ['123456 MAD']],
  [['IL', 'ILS', '₪ 123.40'], ['12340 ILS']], [['IR', 'IRR', 'مبلغ ۱٬۲۵۰٬۰۰۰ ریال'], ['125000000 IRR']], [['UZ', 'UZS', "5 000 so'm"], ['500000 UZS']],
  [['BR', 'BRL', 'R$ 1.234,56'], ['123456 BRL']], [['CO', 'COP', 'compra por $1.234.567'], ['123456700 COP']], [['CL', 'CLP', 'compra por $45.990'], ['45990 CLP']],
  [['NG', 'NGN', '₦5,000.00'], ['500000 NGN']], [['KE', 'KES', 'Ksh1,250.00'], ['125000 KES']], [['SN', 'XOF', '35 000 FCFA'], ['35000 XOF']],
], money);
table('one dollar sign is the money of the country it is read in', [
  [['US', 'USD', '$1,234.56'], ['123456 USD']], [['CA', 'CAD', '$1,234.56'], ['123456 CAD']], [['AU', 'AUD', '$1,234.56'], ['123456 AUD']], [['MX', 'MXN', '$1,234.56'], ['123456 MXN']],
], money);
table('account digits, telephone numbers and bare letters are not money', [
  [['AE', 'AED', 'A/C 1234 AED 7,500.00'], ['750000 AED']], [['PH', 'PHP', 'P3200'], []], [['GB', 'GBP', 'call 0800 123 4567'], []],
], money);
table('what a currency is worth is not money that moved', [
  [['GB', 'GBP', '£1 = €1.15'], []], [['IN', 'INR', '1 USD = 83.12 INR. Send money now'], []], [['RU', 'RUB', '1 USD = 92,50 RUB'], []], [['JP', 'JPY', '100 JPY = 0.61 EUR'], []],
  [['EG', 'EGP', 'USD 20.00, EGP 970.00. Rate: 1 USD = 48.50 EGP'], ['2000 USD', '97000 EGP']], [['GB', 'GBP', 'Paid €12.00 (£1 = €1.15)'], ['1200 EUR']], [['JP', 'JPY', 'paid ¥5,000 = $32.10'], ['5000 JPY', '3210 USD']],
], money);
ok('a text without a figure is not scanned for money', !mayHoldWorldMoney('Your card is ready to use', 'US') && mayHoldWorldMoney('You spent $5', 'US'));

// ── days ────────────────────────────────────────────────────────────────────────────────────────────────────────
table('the printed day is read in each order, only close to the day the message came', [
  ['am 12.10.2026 um 14:05', '2026-10-12'], ['10/12/2026 2:05 PM', '2026-10-12'], ['12/10/2026', '2026-10-12'], ['10/09/2026', '2026-10-09'], ['12-Oct-26', '2026-10-12'], ['12 oct 2026', '2026-10-12'],
  ['10月12日14時', '2026-10-12'], ['2026年10月12日', '2026-10-12'], ['12/10/2569', '2026-10-12'], ['12 أكتوبر 2026', '2026-10-12'], ['12 октября', '2026-10-12'], ['12 Ekim', '2026-10-12'], ['le 12/10', '2026-10-12'],
  ['on 25 Dec 2026', null], ['01/02/2027', null], ['1234/567', null], ['today', null],
], (text) => readWorldDay(text, '2026-10-12')?.value ?? null);

// ── what a message says ─────────────────────────────────────────────────────────────────────────────────────────
const event = ([country, ledgerCurrency, text]) => {
  const found = worldMovement(text, { country, ledgerCurrency, referenceDay: '2026-10-12' });
  return found && [found.family, found.direction, `${found.amount.value.minorUnits} ${found.amount.value.currency}`, found.merchant.value];
};
table('a finished payment gives its kind, side, amount and shop', [
  [['DE', 'EUR', 'Kartenzahlung 23,40 € bei REWE Markt am 12.10.2026'], ['purchase', 'debit', '2340 EUR', 'REWE Markt']],
  [['FR', 'EUR', 'Paiement de 12,90 € chez Monoprix par carte *1234 le 12/10/2026'], ['purchase', 'debit', '1290 EUR', 'Monoprix']],
  [['ES', 'EUR', 'Has pagado 8,75 € en Mercadona con tu tarjeta *1234'], ['purchase', 'debit', '875 EUR', 'Mercadona']],
  [['JP', 'JPY', 'ファミリーマートで550円のご利用がありました。'], ['purchase', 'debit', '550 JPY', 'ファミリーマート']],
  [['PL', 'PLN', 'Przelew przychodzący 1 200,00 zł od Jan Nowak'], ['transfer', 'credit', '120000 PLN', 'Jan Nowak']],
  [['US', 'USD', 'Your scheduled payment of $45.00 to City Power will be made tomorrow'], null],
], event);
table('a message that is no payment says why', [
  [['US', 'USD', 'Your one-time code is 123456 for $45.00'], 'code'], [['US', 'USD', 'Payment of $45.00 was declined at Target'], 'failed'],
  [['DE', 'EUR', 'Ihre Zahlung über 45,00 € wurde abgelehnt'], 'failed'], [['FR', 'EUR', 'Obtenez 10 € de remise sur votre prochain achat'], 'promo'],
  [['DE', 'EUR', 'Kartenzahlung 23,40 € bei REWE Markt'], null],
], ([country, ledgerCurrency, text]) => worldRefusal(text, { country, ledgerCurrency }));
const told = ([country, ledgerCurrency, text]) => {
  const reading = readWorldAlert(text, { country, ledgerCurrency, app: true });
  return reading && (reading.why.includes('aside') ? 'told before' : reading.unread ? 'unread' : reading.status);
};
table('a bank app that only talks about a payment is told apart from one that reports it', [
  [['US', 'USD', 'You spent $45.00 at Nike'], 'posted'], [['US', 'USD', '$45.00 at Nike'], 'posted'], [['US', 'USD', 'Your $45.00 purchase at Nike earned 90 points'], 'unread'],
  [['US', 'USD', 'Rate your $45.00 purchase at Nike'], 'told before'], [['US', 'USD', 'Your Nike order of $45.00 has shipped'], 'told before'], [['DE', 'EUR', 'Deine Bestellung über 45,00 € wurde versandt'], 'told before'],
  [['US', 'USD', 'Split your purchase of $45.00 at Nike into 4 payments'], 'told before'], [['KR', 'KRW', '나이키 45,000원 결제 건을 3개월 할부로 전환하세요'], 'told before'], [['PL', 'PLN', 'Rozłóż płatność 450,00 zł w ZARA na raty'], 'told before'],
  [['PL', 'PLN', 'Płatność kartą 450,00 zł w ZARA. Możesz ją rozłożyć na raty'], 'posted'], [['CO', 'COP', 'Compra por $45.000 en Zara con tu tarjeta *8855 en 3 cuotas'], 'posted'], [['DE', 'EUR', 'Zahlung in 30 Tagen: 45,00 € an Zalando'], 'unread'],
  [['GB', 'GBP', 'You topped up £100.00 with your card'], 'posted'], [['GB', 'GBP', "You've spent £45.00 at Nike this month"], 'informational'],
], told);
table('an order to the reader is an offer', [
  [['US', 'USD', 'Get $50.00 at Nike'], 'promo'], [['ES', 'EUR', 'Ahorra 5,00 € en Zara'], 'promo'], [['DE', 'EUR', 'Sichere dir 10,00 € bei Zalando'], 'promo'], [['ID', 'IDR', 'Dapatkan Rp50.000 di Tokopedia'], 'promo'],
], ([country, ledgerCurrency, text]) => readWorldAlert(text, { country, ledgerCurrency, app: true })?.status ?? null);
table('"$5.00" is no time of day, and a printed time is', [
  [['US', 'USD', 'Your purchase of $5.00 at Nike'], false], [['US', 'USD', 'Your purchase of $5.00 at Nike at 5:00 PM'], true], [['IT', 'EUR', 'Pagamento di 12.30 EUR presso BAR ROMA alle 12.30'], true],
], ([country, ledgerCurrency, text]) => readWorldAlert(text, { country, ledgerCurrency })?.dated ?? null);
table('money sent and money taken from a machine are not called a purchase', [
  [['IN', 'INR', 'You have sent Rs.500.00 to Ravi Kumar from a/c XX1234'], 'transfer'], [['GB', 'GBP', 'You withdrew £40.00 from a cash machine with your card ending 1234'], 'cash-withdrawal'],
  [['GB', 'GBP', 'You spent £4.00 at Greggs'], null],
], ([country, ledgerCurrency, text]) => worldKind(text, { country, ledgerCurrency }));
table('the country comes from the bank or the person, and only a currency one country uses stands in for it', [
  [['GB', 'EUR'], 'GB'], [[null, 'JPY'], 'JP'], [[null, 'USD'], 'US'], [[null, 'EUR'], null], [[undefined, null], null],
], ([country, ledgerCurrency]) => worldCountry(country, ledgerCurrency));

// ── whose digits ────────────────────────────────────────────────────────────────────────────────────────────────
const own = ([country, ledgerCurrency, text]) => {
  const reading = readWorldAlert(text, { country, ledgerCurrency });
  return reading && (worldOwnDigits(text, reading).own?.digits ?? null);
};
table('only the reader\'s own card or account gives the row its digits', [
  [['GB', 'GBP', 'You spent £4.00 at Greggs with your card ending 1234'], '1234'],
  [['ZA', 'ZAR', 'You paid R500.00 to account ending 9012 from account ending 1234'], '1234'],
  [['ZA', 'ZAR', 'You paid R500.00 to account ending 9012'], null],
  [['CN', 'CNY', '您尾号1234的账户向尾号9012的账户转账500.00元'], '1234'],
], own);

// ── the receipt layout, app names and shared senders ────────────────────────────────────────────────────────────
table('a receipt is a heading, labelled fields and the minute it was booked', [
  ['شراء انترنت\nبطاقة:4417;مدى\nمبلغ:SAR 61.25\nلدى:Desert Books\nفي:26-10-10 16:03', true],
  ['Online Purchase\nAmount: SAR 115.00\nCard: *0150 - mada\nAt: Desert Books\nOn: 2026-10-10 12:07', true],
  ['You spent AED 45.00 at Carrefour', false],
  ['Transfer scheduled\nAmount: SAR 115.00\nTo: Desert Books\nOn: 2026-10-10 12:07', false],
], isReceiptLayout);
table('an app is a bank by its own name, not because the name holds the letters', [
  ['Chase Mobile', true], ['KakaoBank', true], ['三井住友銀行', true], ['Orange Money', true], ['مصرف الراجحي', true], ['WhatsApp', false], ['Blood Bank', false], ['Money Heist', false], ['Riverbank Cafe', false], ['Barcelona', false],
], (label) => financeAppSender(label) !== null);
{
  const read = (sender) => ['Purchase of AED 45.00 at Carrefour', 'Purchase of SAR 45.00 at Panda', 'Card activated'].map((text) => detectLaunchMarketFromSender(sender, text)).join(' ');
  setActiveMarket('SA'); setLedgerCurrency(null);
  ok('Emirates NBD texts Saudi customers too: before a ledger is chosen, the money in the text decides', read('ENBD') === 'AE SA SA', read('ENBD'));
  setLedgerCurrency('SAR', 2);
  ok('a Saudi ledger keeps its bank\'s texts Saudi, whatever money a purchase was in', read('ENBD') === 'SA SA SA', read('ENBD'));
  setActiveMarket('AE'); setLedgerCurrency(null);
  ok('in the UAE the same name is the UAE bank', read('ENBD') === 'AE AE AE', read('ENBD'));
}

// ── paid by transfer: a business or a person ────────────────────────────────────────────────────────
const { tradeCategory } = require('./build/trade-words');
const payee = ([market, name, paid]) => { const found = businessPayee(name, { overrides: {}, market }, paid); return found && `${found.merchant} · ${found.category}`; };
table('only what no person is called is a business', [
  [['IN', 'SHARMA TEA STALL'], 'Sharma Tea Stall · dining'], [['BR', 'PADARIA SOL NASCENTE LTDA'], 'Padaria Sol Nascente · dining'], [['DE', 'Stadtwerke München GmbH'], 'Stadtwerke München · utilities'], [['US', 'Comcast'], 'Comcast · telecom'],
  [['SE', 'ICA KVANTUM'], 'ICA Kvantum · groceries'], [['TH', 'ร้านกาแฟดี'], 'ร้านกาแฟดี · dining'], [['CA', 'BELL CANADA'], 'Bell Canada · telecom'], [['KE', 'NAIVAS SUPERMARKET'], 'Naivas Supermarket · groceries'],
  [['US', 'Alex Brown'], null], [['US', 'James Cooper'], null], [['US', 'Paris Hilton'], null], [['US', 'Penny'], null], [['BR', 'MARIA COSTA'], null], [['PE', 'CARLOS WONG'], null], [['PE', 'WONG CARLOS'], null], [['PL', 'Douglas Kowalski'], null],
  [['KW', 'ZAIN AHMED'], null], [['HK', '陳美心'], null], [['UA', 'Єва Коваль'], null], [['AT', 'HOFER MARIA'], null], [['GB', 'Revolut'], null], [['US', 'Coinbase'], null],
], payee);
table('a word that is a shop and a first name is the shop only when the alert says "paid"', [[['GB', 'Zara'], null], [['GB', 'Zara', true], 'Zara · shopping']], payee);
table('a shop called what people are called needs "paid" too, and nothing behind the name', [
  [['GB', 'JOHN LEWIS'], null], [['GB', 'JOHN LEWIS', true], 'John Lewis · shopping'], [['GB', 'JOHN LEWIS PLC'], 'John Lewis · shopping'], [['VN', 'NGUYEN KIM NGAN', true], null],
  [['GB', 'FENWICK J'], null], [['BR', 'ARAUJO MARIA'], null], [['BR', 'DROGARIA ARAUJO'], 'Drogaria Araujo · health'], [['IN', 'NANDINI'], null], [['IN', 'TATA POWER'], 'Tata Power · utilities'], [['IN', 'RATAN TATA'], null],
], payee);
table('a shop says what it sells in its own language', [
  ['PARTURI-KAMPAAMO HELMI', 'personal-care'], ['ФИТНЕС КЛУБ ЭНЕРГИЯ', 'health'], ['PRODUKTY PUSHKINA 2A', 'groceries'], ['STOMATOLOGIYA 32', 'health'], ['UNIVERSITAETSKLINIK KOELN', 'health'], ['أسواق المهاري', 'groceries'], ['주유소', 'transport'], ['ร้านกาแฟดี', 'dining'],
  ['Lucia Flores', null], ['Vo Van Tai', null], ['이주유', null], ['Andrea Posada', null], ['Mehmet Kasap', null],
], tradeCategory);
table('India\'s UPI says itself whether a shop\'s code or an account was paid', [
  ['UPI/P2M/628412345678/ZOMATO/Paid via', { names: ['ZOMATO'], address: null, shop: true }],
  ['UPI/P2A/628412345678/RAMESH K/Sent', { names: ['RAMESH K'], address: null, shop: false }],
  ['UPI-SHARMA TEA STALL-paytmqr28100@paytm-Ref 1', { names: ['SHARMA TEA STALL'], address: 'paytmqr28100', shop: true }],
  ['Sent Rs.250.00 to swiggy.stores@axb', { names: ['swiggy'], address: 'swiggy.stores', shop: false }],
  ['Sent Rs.250.00 to 9876543210@ybl', { names: [], address: '9876543210', shop: false }],
  ['Write to care@bank.com', null], ['Sent Rs.250.00 to Ramesh', null],
], upiPayee);

// ── announced, refused, or only talked about ─────────────────────────────────────────────────────
const { isToldElsewhere } = require('./build/launch-alert-parser.js');
const { setActiveCountry } = require('./build/country.js');
const noon = new Date(2026, 9, 12, 12).getTime();
const silent = ([country, ledger, text]) => { setActiveCountry(country); setActiveMarket('ZZ'); setLedgerCurrency(ledger, 2); return isToldElsewhere(text, '', noon); };
table('a payment announced for a later day needs no question; without that day it may be the only word of it', [
  [['FR', 'EUR', 'Votre prélèvement de 85,00 EUR pour EDF sera débité de votre compte *1234 le 05/12/2026.'], true],
  [['FR', 'EUR', 'Votre prélèvement de 85,00 EUR pour EDF sera débité de votre compte *1234 le 12/10/2026.'], false],
  [['US', 'USD', 'Your $85.00 payment to Con Edison will be withdrawn from account *1234 on 12/05/2026.'], true],
  [['US', 'USD', 'Your $85.00 payment to Con Edison will be withdrawn from account *1234 on 10/12/2026.'], false],
  [['IN', 'INR', 'Rs 850.00 will be debited from A/c *1234 on 05-12-26 towards Netflix.'], true],
  [['HR', 'EUR', 'Dana 05.12.2026. s racuna *1234 bit ce naplaceno 85,00 EUR za HEP.'], true],
  [['NL', 'EUR', 'Uw incasso van € 45,20 door Ziggo wordt morgen van rekening *1234 afgeschreven.'], true],
  [['DE', 'EUR', '85,00 EUR werden von Ihrem Konto *1234 an Stadtwerke abgebucht.'], false],
], silent);
table('a refused payment needs no question, unless the same breath tells it as done', [
  [['US', 'USD', 'Your $42.17 payment to Safeway couldn\'t be completed.'], true],
  [['BR', 'BRL', 'Compra aprovada no cartão final 2290 valor R$ 46,30 no ARMAZEM DO PORTO inválida'], false],
  [['BR', 'BRL', 'Compra aprovada no cartão final 2290 valor R$ 46,30 no ARMAZEM DO PORTO'], false],
], silent);
setActiveCountry('AE'); setActiveMarket('AE'); setLedgerCurrency(null);

// ── one word, several meanings ────────────────────────────────────────────────────────────────────
const said = ([country, ledgerCurrency, text, app = true]) => { const read = readWorldAlert(text, { country, ledgerCurrency, app }); return `${read?.status} ${read?.direction}`; };
table('approved, completed and accepted mean what they are said of, and "not" or "will be" turns them round', [
  [['HR', 'EUR', 'Plaćanje 45,60 EUR odobreno'], 'posted debit'], [['HR', 'EUR', 'Kredit 4.560,00 EUR odobren'], 'promo credit'],
  [['RU', 'RUB', 'Платёж 456 ₽ принят'], 'posted debit'], [['BR', 'BRL', 'Compra aprovada: R$ 45,60 CARREFOUR'], 'posted debit'],
  [['IT', 'EUR', 'Il pagamento di 45,60 € non è stato completato'], 'failed debit'], [['IT', 'EUR', 'Il pagamento di 45,60 € verrà eseguito il 05/12/2026'], 'future debit'],
], said);
table('a card that was used, money that came, a fee that stands alone', [
  [['GB', 'GBP', 'Your card was used at TESCO for £45.60'], 'posted debit'], [['EE', 'EUR', 'Sinu kaarti kasutati kohas RIMI summas 45,60 €'], 'posted debit'],
  [['FR', 'EUR', 'Un virement de 45,60 € de Anne Martin est arrivé'], 'posted credit'], [['IS', 'ISK', 'Laun 4.560 kr. hafa borist'], 'posted credit'],
  [['SG', 'SGD', 'Service charge S$45.60'], 'posted debit'], [['AU', 'AUD', 'International transaction fee $45.60'], 'posted debit'],
  [['KE', 'KES', 'Transaction cost KES 456.00'], 'informational unknown'],
], said);
table('money sent to the reader came in, whoever stands between', [
  [['AZ', 'AZN', 'Sizə Aysel Məmmədova tərəfindən 45.60 AZN göndərildi'], 'posted credit'], [['AZ', 'AZN', 'Siz Aysel Məmmədova hesabına 45.60 AZN göndərdiniz'], 'posted debit'],
  [['GB', 'GBP', '£45.60 was sent to you by Alex Brown'], 'posted credit'], [['CO', 'COP', 'Te llegaron $45.600 de Ana Gómez'], 'posted credit'],
], said);
const shop = ([country, ledgerCurrency, text]) => worldMovement(text, { country, ledgerCurrency, app: true })?.merchant.value ?? null;
table('whom a message speaks to is never the shop', [
  [['KZ', 'KZT', 'Сіз 4 560 ₸ төледіңіз. MAGNUM'], 'MAGNUM'], [['UZ', 'UZS', "Siz 45 600 so'm to'ladingiz: KORZINKA"], 'KORZINKA'],
  [['BD', 'BDT', 'আপনি SHWAPNO-এ ৳4,560.00 খরচ করেছেন'], 'SHWAPNO'], [['ZA', 'ZAR', 'Jy het R456.00 by CHECKERS betaal'], 'CHECKERS'],
  [['PK', 'PKR', 'آپ نے Rs. 4,560.00 ادا کیے: IMTIAZ'], 'IMTIAZ'], [['PL', 'PLN', 'Twoja płatność 45,00 PLN została zrealizowana'], null],
  [['DE', 'EUR', 'Du hast gerade 7,80 € bei Bäckerei Schmidt ausgegeben.'], 'Bäckerei Schmidt'], [['AE', 'AED', 'Your Takaful contribution of AED 450.00 has been debited'], null],
], shop);
table('the ending a language hangs on a name is not part of it', [
  [['KZ', 'KZT', 'MAGNUM-да 4 560 ₸ төледіңіз'], 'MAGNUM'], [['UZ', 'UZS', "KORZINKA-da 45 600 so'm to'lov amalga oshirildi"], 'KORZINKA'], [['HU', 'HUF', 'Fizetés: 4 560 Ft SPAR-ban'], 'SPAR'],
  [['KR', 'KRW', '45,600원 결제 K-market'], 'K-market'], [['US', 'USD', 'You spent $4.50 at Coca-Cola'], 'Coca-Cola'],
], shop);
table('names that look like something else: Bónus, A101, Vi, a shop before the word for card, "tel" inside a word', [
  [['FO', 'DKK', 'Kortkøb 456,00 kr. BÓNUS'], 'BÓNUS'], [['TR', 'TRY', '456,00 TL ödemen başarıyla tamamlandı. A101'], 'A101'], [['IN', 'INR', 'You paid Rs 456.00 to Vi'], 'Vi'],
  [['FR', 'EUR', 'Paiement par carte de 45,60 EUR chez CARREFOUR carte *1234'], 'CARREFOUR'], [['LT', 'EUR', 'Naujas mokėjimas kortele: 45,60 € MAXIMA'], 'MAXIMA'],
], shop);
table('territories write their own money too', [
  [['KY', 'KYD', '$45.60'], ['4560 KYD']], [['BM', 'BMD', '$45.60'], ['4560 BMD']], [['JE', 'GBP', '£45.60'], ['4560 GBP']], [['NC', 'XPF', '4 560 F'], ['4560 XPF']],
  [['FO', 'DKK', '456,00 kr.'], ['45600 DKK']], [['XK', 'EUR', '45,60 €'], ['4560 EUR']], [['TV', 'AUD', '$45.60'], ['4560 AUD']], [['AL', 'ALL', '4 560 L'], ['456000 ALL']],
], money);

// ── the reader's own pots, sums of several payments, shops without a word ───────────────────────────
const move = ([country, ledgerCurrency, text]) => { const event = worldMovement(text, { country, ledgerCurrency, app: true, known: (name) => /^(?:Tesco|REWE)$/.test(name) }); return event ? `${event.status} ${event.family} ${event.direction}${event.issues.includes('own-accounts') ? ' own' : ''}` : null; };
table('money put aside in a pot of one\'s own, or taken out of it', [
  [['GB', 'GBP', '£50.00 moved to your Holiday Pot'], 'posted transfer debit own'], [['GB', 'GBP', '£50.00 withdrawn from your Holiday Pot'], 'posted transfer credit own'],
  [['DE', 'EUR', 'Du hast 50,00 € in deinen Space Urlaub verschoben'], 'posted transfer debit own'], [['MX', 'MXN', 'Retiraste $500.00 de tu Cajita Viaje'], 'posted transfer credit own'],
  [['BR', 'BRL', 'Você guardou R$ 50,00 na Caixinha Viagem'], 'posted transfer debit own'], [['KR', 'KRW', '세이프박스로 50,000원 이동'], 'posted transfer debit own'],
  [['SA', 'SAR', 'تم تحويل 500.00 ر.س إلى حصالتك'], 'posted transfer debit own'], [['ID', 'IDR', 'Rp50.000 dipindahkan ke Kantong Liburan'], 'posted transfer debit own'],
], move);
ok('interest, a friend\'s share, an offer and a business that is called a pot are not', !/own/.test(move(['GB', 'GBP', '£1.20 interest has been added to your Savings Pot']) ?? '') &&
  !/own/.test(move(['GB', 'GBP', 'Anna added £50.00 to your Holiday Pot']) ?? '') && !/own/.test(move(['GB', 'GBP', 'You could have saved £5.00 in your Savings Pot this week']) ?? '') &&
  !/own/.test(move(['GB', 'GBP', 'You paid £4.50 at The Honey Pot']) ?? ''));
table('"5 transactions worth …" is no payment, "3 payments of …" and "en 3 pagos" are one', [
  [['IN', 'INR', 'You made 5 UPI transactions worth Rs 2,350 yesterday'], 'informational debit'], [['BR', 'BRL', 'Você fez 5 compras totalizando R$ 450,00 hoje'], 'informational debit'],
  [['MX', 'MXN', 'Compra por $450.00 en ZARA en 3 pagos con tu tarjeta *1234'], 'posted debit'],
], said);
table('a shop the country knows over a bare amount, in the bank\'s own app only', [
  [['GB', 'GBP', 'Tesco £2.80'], 'posted purchase debit'], [['DE', 'EUR', 'REWE 2,80 €'], 'posted purchase debit'], [['GB', 'GBP', 'Alex Brown £50.00'], null], [['GB', 'GBP', 'Tesco £2.80 off'], null], [['GB', 'GBP', 'Tesco +£2.80'], 'posted transfer credit'],
], move);
ok('… and never in a text message', worldMovement('Tesco £2.80', { country: 'GB', ledgerCurrency: 'GBP', known: () => true }) === null);

// ── one bank name, several countries ──────────────────────────────────────────────────────────────
const { routeAlertMarket } = require('./build/alert-market-detection.js');
const { homeBanking } = require('./build/world-alert-event.js');
table('a bank that also serves the reader\'s own country is read there; a bank from abroad keeps its country', [
  [['ANZ', 'NZ', 'NZD'], 'home'], [['ANZ', 'AU', 'AUD'], 'AU'], [['ANZ', 'NZ', 'AUD'], 'AU'], [['ANZ', 'US', 'USD'], 'AU'],
  [['DBS', 'HK', 'HKD'], 'home'], [['CITIBANK', 'SG', 'SGD'], 'home'], [['CITIBANK', 'DE', 'EUR'], 'US'], [['CHASE', 'MX', 'MXN'], 'US'],
  [['RBC', 'TT', 'TTD'], 'home'], [['SBI', 'LK', 'LKR'], 'home'], [['SBI', 'IN', 'INR'], 'IN'], [['DAVIVIENDA', 'CR', 'USD'], 'home'], [['ANZ', 'ZZ', 'EUR'], 'AU'],
], ([sender, country, ledger]) => { const { market, reasons } = routeAlertMarket({ source: `${sender}: Card purchase of $45.60 at SHOP`, sender, ...homeBanking(country, ledger) }); return market ?? (reasons.includes('bank-of-home-country') ? 'home' : 'none'); });

// ── a text that names its bank, and a reader whose country nobody knows ───────────────────────────
const { inspectGenericBankEventForReview } = require('./build/launch-alert-parser.js');
const { inspectUniversalBankEvent } = require('./build/universal-parser.js');
const asked = ([country, ledger, text, sender = '']) => {
  setActiveCountry(country); setActiveMarket('ZZ'); setLedgerCurrency(ledger, 2);
  const event = inspectGenericBankEventForReview(text, sender, undefined, undefined, false, noon);
  return event && `${event.family} ${event.amount.value ? `${event.amount.value.minorUnits} ${event.amount.value.currency}` : 'money open'}`;
};
table('the name before the colon stands in for a sender: a Chase dollar is a US dollar in Canada too', [
  [['CA', 'CAD', 'Chase: You received $24.86 from ALEX BROWN.'], 'transfer 2486 USD'], [['CA', 'CAD', 'Chase Bank alert: You received $24.86 from ALEX BROWN.'], 'transfer 2486 USD'],
  [['CA', 'CAD', 'You received $24.86 from ALEX BROWN to your account ending 4421.'], 'transfer 2486 CAD'], [['US', 'USD', 'Chase: You received $24.86 from ALEX BROWN.'], 'transfer 2486 USD'],
], asked);
table('… and it is routed like that sender, unless the bank is at home here as well', [
  [['Chase: You made a $24.86 transaction', 'CA', 'CAD'], 'US'], [['Citi Alert: You made a $24.86 transaction', 'CA', 'CAD'], 'US'], [['ANZ: Card purchase of $45.60', 'NZ', 'NZD'], 'none'],
  [['Hi Sam: I paid $24.86 to Chase', 'CA', 'CAD'], 'none'], [['ENBD: Purchase of AED 45.60', 'CA', 'CAD'], 'none'],
], ([source, country, ledger]) => routeAlertMarket({ source, sender: '', ...homeBanking(country, ledger) }).market ?? 'none');
table('with no country known, the ledger does not say whose dollar "$" is; a code and a sign of one country do', [
  [[null, 'USD', 'Your card ending 4421 was charged $24.86 at NORTH STAR MARKET.'], 'purchase money open'], [[null, 'CAD', 'Your card ending 4421 was charged $24.86 at NORTH STAR MARKET.'], 'purchase money open'],
  [[null, 'CAD', 'Your card ending 4421 was charged CAD 24.86 at NORTH STAR MARKET.'], 'purchase 2486 CAD'], [[null, 'PLN', 'Zapłacono 24,86 zł kartą *4421 w ŻABKA'], 'purchase 2486 PLN'],
], asked);
table('a payment towards a credit card is a card payment without "your" too; paying with one is not', [
  [['IN', 'INR', 'Payment towards Credit Card from Account XXXXX0135 Amount: INR 500.00 Date: 12/10/2026 Available Balance: INR 6,854.30'], 'card-payment 50000 INR'],
  [['IN', 'INR', 'Paid INR 500.00 to CARREFOUR with credit card ending 1234'], 'purchase 50000 INR'],
], asked);
table('"09/21/2026" is one day in every country; "10/09/2026" is the country\'s own', [
  [['DMY', '09/21/2026'], '2026-09-21'], [['MDY', '21/09/2026'], '2026-09-21'], [['DMY', '10/09/2026'], '2026-09-10'], [['MDY', '10/09/2026'], '2026-10-09'], [['DMY', '31/02/2026'], null],
], ([dateOrder, day]) => inspectUniversalBankEvent(`Your card ending 9912 was charged USD 12.10 at BLUE BOTTLE on ${day}.`, { dateOrder }).transactionDate.value);
// ── what the older safety suites found in the worldwide reader (scripts/universal-test) ─────────────
const { createLaunchAlertSession } = require('./build/launch-alert-parser.js');
const { currencyMinorUnits } = require('./build/currency-metadata.js');
/** What an Android text message becomes: "expense 5250 KWD", or null when it is not added. */
const added = ([country, ledger, sender, body]) => {
  setActiveCountry(country); setActiveMarket('ZZ'); setLedgerCurrency(ledger, currencyMinorUnits(ledger));
  const session = createLaunchAlertSession({ overrides: {}, pinnedCurrency: ledger, fxLookup: () => null, bestEffort: { enabled: true, country }, regionHint: country });
  const row = session.parse(body, sender, session.inspect(body, sender), undefined, noon);
  return row && `${row.type} ${row.amountFils} ${row.currency}`;
};
const DINAR = 'تم خصم 5.250 دينار من حسابك رقم XXXX1234 لدى SAMPLE SHOP';
table('a bare "دينار" or "$" is the reader\'s own country\'s, unless a bank that serves only other countries wrote it', [
  [['KW', 'KWD', 'NBK', DINAR], 'expense 5250 KWD'], [['KW', 'KWD', '', DINAR], 'expense 5250 KWD'], [['BH', 'BHD', 'BBK', DINAR], 'expense 5250 BHD'], [['KW', 'KWD', 'BBK', DINAR], 'expense 5250 KWD'],
  [['JO', 'JOD', 'ArabBank', DINAR], 'expense 5250 JOD'], [['JO', 'JOD', 'NBK', DINAR], null], [['JO', 'JOD', '', `NBK: ${DINAR}`], null], [['KW', 'KWD', 'ArabBank', DINAR], null],
  [['EG', 'EGP', 'NBK', 'تم خصم 525.00 جنيه من حسابك رقم XXXX1234 لدى SAMPLE SHOP'], 'expense 52500 EGP'],
  [['CA', 'CAD', 'CHASE', 'Your card ending 1234 was charged $12.34 at ANZ on 10/10/2026.'], null], [['CA', 'CAD', 'CHASE', 'Your card ending 1234 was charged CAD 12.34 at ANZ on 10/10/2026.'], 'expense 1234 CAD'],
], added);
table('a bank name used in several countries is the one at home when the reader\'s own money is printed', [
  [['CV', 'CVE', 'CAIXA', 'Caixa: a sua conta ***7710 foi creditada em CVE 68.500,00 em 09/10/2026. Descricao: VENCIMENTO SET. Saldo: CVE 71.944,00'], 'income 6850000 CVE'],
  [['MA', 'MAD', 'BCP', 'BCP: Paiement de 250,00 MAD chez MARJANE CASABLANCA par carte *1234 le 11/10/2026. Solde: 4 000,00 MAD'], 'expense 25000 MAD'],
  [['HU', 'HUF', 'CIB', 'CIB: Vasarlas 5 000 HUF, SPAR BUDAPEST, kartya: *1234, 2026.10.11 12:20. Egyenleg: 120 000 HUF'], 'expense 500000 HUF'],
  [['BR', 'BRL', 'CAIXA', 'CAIXA: Compra aprovada no cartao final 1234 em PADARIA REAL valor R$ 45,60 em 11/10/2026.'], 'expense 4560 BRL'],
], added);
table('… and Review asks for it with the currency left open', [
  [['JO', 'JOD', `NBK: ${DINAR}`], 'purchase money open'], [['JO', 'JOD', DINAR, 'NBK'], 'purchase money open'],
], asked);
table('"$61.000" is no dollar beside a peso ledger, "$61.00" may be one: a cent and a half in pesos', [
  [[null, 'COP', '', 'Compraste $61.000 en VIVERO LAS ACACIAS con tu tarjeta'], 'expense 6100000 COP'], [[null, 'EUR', '', 'Compraste $61.000 en VIVERO LAS ACACIAS con tu tarjeta'], null],
  [['CO', 'COP', 'Bancolombia', 'Bancolombia: Compraste $61.00 en TIENDA D1 con tu T.Deb *1234, el 10/10/2026 a las 14:05'], null],
  [['CO', 'COP', 'Bancolombia', 'Bancolombia: Compraste $950,00 en TIENDA D1 con tu T.Deb *1234, el 10/10/2026 a las 14:05'], 'expense 95000 COP'],
], added);
const text = ([country, ledgerCurrency, body]) => said([country, ledgerCurrency, body, false]);
table('that money came in, told of another payment or of the same one, does not decide a transfer to somebody', [
  [['GB', 'GBP', 'Your salary has been paid into your account. Your transfer of £25.00 to PAUL MARTIN was paid on 10/10/2026.'], 'likely unknown'],
  [['DE', 'EUR', 'Ihr Gehalt wurde Ihrem Konto gutgeschrieben. Ihre Überweisung von 25,00 € an PAUL MARTIN wurde ausgeführt.'], 'likely unknown'],
  [['CA', 'CAD', 'Your e-Transfer of $80.00 to PAUL MARTIN was deposited and credited into your account.'], 'likely unknown'],
  [['CA', 'CAD', 'Your e-Transfer of $80.00 to PAUL MARTIN was deposited.'], 'posted debit'],
  [['PL', 'PLN', 'Your transfer of 198.36 PLN to Bank Pekao S.A. has been refunded to your account'], 'posted credit'],
  [['LY', 'LYD', '[حوالة واردة] استلمت 300.000 د.ل من سالم الورفلي في حسابك المنتهي بـ 6588'], 'posted credit'], // the "ل" of "د.ل" is no "to"
], text);
table('money paid into somebody else\'s account went out, and into the reader\'s came in', [
  [['GB', 'GBP', '£25.00 has been paid into their account ending 4821.'], 'posted debit'], [['GB', 'GBP', '£25.00 has been paid into your account ending 4821.'], 'posted credit'],
  [['FR', 'EUR', 'Virement de 25,00 € crédité sur son compte *4821.'], 'posted debit'], [['FR', 'EUR', 'Virement de 25,00 € crédité sur votre compte *4821.'], 'posted credit'],
  [['DE', 'EUR', '25,00 € wurden auf sein Konto *4821 gutgeschrieben.'], 'posted debit'], [['DE', 'EUR', '25,00 € wurden auf Ihr Konto *4821 gutgeschrieben.'], 'posted credit'],
  [['RU', 'RUB', '25,00 ₽ зачислены на его счёт *4821.'], 'posted debit'], [['RU', 'RUB', '25,00 ₽ зачислены на ваш счёт *4821.'], 'posted credit'],
  [['EG', 'EGP', 'تم إيداع 25.00 جنيه إلى حسابه رقم *4821'], 'posted debit'], [['EG', 'EGP', 'تم إيداع 25.00 جنيه إلى حسابك رقم *4821'], 'posted credit'],
], text);
table('an amount that is only near is a question; "approx." before the converted figure is not', [
  [['KW', 'KWD', 'You have Purchased approx KD 1.919 in UNITED STATES on KNET Card - xx103 - For query pls call 1803333'], 'posted debit'],
  [['US', 'USD', 'Purchase of $50.00 (approx.) at NOON with card 1234.'], 'likely debit'], [['US', 'USD', 'You spent about $50.00 at NOON with card 1234'], 'likely debit'], [['DE', 'EUR', 'Kartenzahlung ca. 45,60 € bei REWE mit Karte *1234'], 'likely debit'],
  [['IT', 'EUR', 'Pagamento di circa 45,60 € presso CONAD con carta *1234'], 'likely debit'], [['CN', 'CNY', '您尾号1234的卡消费约58.00元'], 'likely debit'],
  [['US', 'USD', 'You spent $50.00 (approx. £39.50) at NOON with card 1234'], 'posted debit'], [['IT', 'EUR', 'Pagamento di 45,60 € presso CIRCA con carta *1234'], 'posted debit'], [['JP', 'JPY', 'ご予約 5,000円 カード *1234 でお支払いが完了しました'], 'posted debit'],
], text);
table('a sentence that opens with "Example" shows how an alert would read; a shop of that name is a shop', [
  [['ZA', 'ZAR', 'Account maths lesson R25.00. Example a/c..123456 paid balance.'], 'promo debit'], [['ES', 'EUR', 'Ejemplo: Compra de 25,00 € en ZARA con tu tarjeta *1234'], 'promo debit'],
  [['DE', 'EUR', 'Zum Beispiel Kartenzahlung 25,00 € bei REWE mit Karte *1234'], 'promo debit'], [['EG', 'EGP', 'مثال: تم خصم 25.00 جنيه من حسابك رقم *1234 لدى كارفور'], 'promo debit'], [['CN', 'CNY', '例如：您尾号1234的卡消费58.00元'], 'promo debit'],
  [['US', 'USD', 'Purchase of $25.00 at Example Cafe with card 1234'], 'posted debit'],
], text);
table('one account told both ways is a question; two accounts of the reader\'s own are a move', [
  [['GB', 'GBP', '£25.00 has been paid into your account ending 4821 and debited from your account.'], 'unknown unknown'],
  [['GB', 'GBP', '£25.00 has been debited from your current account and credited to your savings account.'], 'posted debit own'],
  [['IN', 'INR', 'Rs 500.00 debited from your a/c XX1234 and credited to your a/c XX5678 on 10-10-26'], 'posted debit own'],
], ([country, ledgerCurrency, body]) => { const event = worldMovement(body, { country, ledgerCurrency }); return event && `${event.status} ${event.direction}${event.issues.includes('own-accounts') ? ' own' : ''}`; });
table('letters, stars or a reference before a Chinese amount are the number of something; letters behind 元 are the next word', [
  [['CN', 'CNY', '您尾号1234的卡消费成功,金额58.00元。'], ['5800 CNY']], [['CN', 'CNY', '您尾号1234的卡消费成功,金额AB58.00元。'], ['unread']], [['CN', 'CNY', '您尾号1234的卡消费成功,金额****58.00元。'], []],
  [['CN', 'CNY', '您尾号1234的卡消费RMB58.00元'], ['5800 CNY']], [['CN', 'CNY', '您尾号1234的卡消费成功,金额58.00元ABC。'], ['5800 CNY']],
], money);

// ── what 519 unseen alerts from 150 countries showed (scripts/parser-global-eval/holdout-world) ─────
table('a balance with its own CR column, and a limit that was changed, moved nothing', [
  [['GB', 'GBP', 'Alert: The balance on your a/c ~2201 at close of business 09/10/26 was GBP 87.40CR. Log in to see recent transactions.'], true],
  [['IE', 'EUR', 'The balance of your account ending 2201 is EUR 87.40 DR.'], true],
  [['DE', 'EUR', 'Das Tageslimit Ihrer Karte *7711 wurde am 11.10.2026 von EUR 500,00 auf EUR 900,00 geändert.'], true],
  [['FR', 'EUR', 'Le plafond de votre carte *7711 a été modifié de 500,00 EUR à 900,00 EUR.'], true],
  [['NG', 'NGN', 'Acct:***2201 Amt:NGN87.40CR Desc:TRF FROM ADA Bal:NGN900.00CR'], false],
], silent);
table('a reward beside a payment is not the payment, and a reward alone is money received', [
  [['DE', 'EUR', '[Rewe] Kartenzahlung über 32,10 €. Du hast 0,32 € Saveback erhalten.'], 'posted debit 3210'], [['IT', 'EUR', '[Coop] Hai pagato 12,00 € e ricevuto 0,60 € di Cashback'], 'posted debit 1200'],
  [['FR', 'EUR', "[Franprix] Vous avez payé 18,20 € et reçu 0,18 € de cashback"], 'posted debit 1820'], [['TR', 'TRY', '[Cashback kazandın!] A101 alışverişinden 9,75 ₺ cashback kazandın. Tutar bakiyene eklendi.'], 'posted credit 975'],
], ([country, ledgerCurrency, body]) => { const event = worldMovement(body, { country, ledgerCurrency, app: true }); return event && `${event.status} ${event.direction} ${event.amount.value?.minorUnits}`; });
table('a card line that ends in "Approved", a question of its own, and words other languages use for "paid with"', [
  [['BB', 'BBD', 'CIBC Caribbean Alert: Card ***1177 - SUPER CENTRE WARRENS - BBD 41.10 - Oct 11, 2026 07:12 PM - Approved'], 'posted debit'], [['DO', 'DOP', 'BHD: Tarjeta 5520 RD$890.00 JUMBO LUPERON 11/10/2026 07:12 PM Aprobada'], 'posted debit'],
  [['HN', 'HNL', 'FICOHSA: Transaccion de compra, tarjeta *5520, monto L 310.00, comercio PRICESMART, fecha 11/10/2026 07:12 PM. No la reconoce? 2280-1000'], 'posted debit'],
  [['OM', 'OMR', 'Your Debit card number 4837**5520 has been utilised as follows: Description : LULU HYPERMARKET Amount : OMR 4.200'], 'posted debit'], [['LT', 'EUR', '2026-10-11 09:36 kortele *5520 atsiskaityta 8,15 EUR, MAXIMA. Likutis 101,20 EUR'], 'posted debit'],
  [['JP', 'JPY', '支払いが完了しました。 店舗名：セイコーマート 金額: 680円 支払日: 2026年10月11日'], 'posted debit'], [['ES', 'EUR', 'Kutxabank: Reintegro de 60,00 EUR en cajero DONOSTIA CENTRO 12 con tarjeta terminada en 5520, 11/10 09:36.'], 'posted debit'],
  [['AM', 'AMD', 'DEBIT ACCOUNT\n3,150.00 AMD\n4083***5520,\nSAS SUPERMARKET, AM\n11.10.2026 09:36\nBALANCE: 99,000.00 AMD'], 'posted debit'], [['AM', 'AMD', 'CREDIT ACCOUNT\n3,150.00 AMD\n4083***5520,\n11.10.2026 09:36\nBALANCE: 99,000.00 AMD'], 'posted credit'],
  [['MX', 'MXN', 'Banorte: Recibiste SPEI por $950.00 de RAUL OCHOA (BANCOPPEL) en tu cuenta *5520. 11/Oct/2026 09:36:08 Clave rastreo 058712AZ00350'], 'posted credit'], [['IL', 'ILS', '[קיבלת 80 ₪ מדנה כהן] עבור: פיצה. הכסף כבר בחשבון שלך'], 'posted credit'],
  [['TH', 'THB', '11/10@09:36 900.00 จากKBNK/x445566เข้าx552010 ใช้ได้1,418.20บ'], 'posted credit'],
], text);
table('an amount under its label needs no currency in any of these languages; a balance under its label stays one', [
  [['CZ', 'CZK', 'Prijem na konte: 2900417752 Castka: 12 480,00 Zprava prijemci: MZDA Aktualni zustatek: 20 100,30'], 'posted credit 1248000'], [['SK', 'EUR', 'Prijem na ucet Suma: 480,00 Zostatok: 900,10'], 'posted credit 48000'],
], ([country, ledgerCurrency, body]) => { const event = worldMovement(body, { country, ledgerCurrency }); return event && `${event.status} ${event.direction} ${event.amount.value?.minorUnits}`; });
table('the reader\'s own account behind money that came in, although the text has no sender', [
  [['PK', 'PKR', 'PKR 700.00 received from SANA TARIQ in your Meezan Bank A/C ***5520 via Raast on 11-Oct-2026 09:37.'], true], [['PK', 'PKR', 'PKR 700.00 received from SANA TARIQ A/C ***5520 via Raast on 11-Oct-2026 09:37.'], false],
  [['KR', 'KRW', '[Web발신]\n우리 10/11 09:41\n*552010\n입금 90,000원\n김*수\n잔액 118,220원'], true], [['TW', 'TWD', '臺灣銀行通知:您帳號後5碼55201於115/10/11 09:03 薪資轉帳 存入新臺幣12,380元'], true],
  [['TH', 'THB', '11/10@09:36 900.00 จากKBNK/x445566เข้าx552010 ใช้ได้1,418.20บ'], true],
], ([country, ledgerCurrency, body]) => worldNamesOwnTail(body, { country, ledgerCurrency }));
table('the place a bank keeps for the shop\'s name', [
  [['TR', 'TRY', "3841 ile biten kartinizla 11.10.2026 19:08'de SOK MARKETLER T.A.S. isyerinden 74,35 TL'lik alisveris yapilmistir."], 'SOK MARKETLER T.A.S.'], [['TR', 'TRY', 'Kartınız GRATIS işyerinde 74,35 TL için kullanıldı'], 'GRATIS'],
  [['JP', 'JPY', 'ご利用日時：2026/10/11 08:14\nセブンイレブン（買物） 420円'], 'セブンイレブン'], [['CN', 'CNY', '11日11:20账户*3391*网联付款支出56.00元，余额270.19元。对方户名:北京三快在线科技有限公司[中国银行]'], '北京三快在线科技有限公司'],
  [['KR', 'KRW', '[Web발신]\n농협 출금4,400원\n10/11 08:57 352-****-9046-13 스타벅스 잔액107,118원'], '스타벅스'], [['FR', 'EUR', 'Alerte LCL: votre compte *5519 a ete debite de 9,99 EUR le 09/10/2026 (PRLV SEPA DEEZER SA).'], 'DEEZER SA'],
  [['NP', 'NPR', 'Dear Customer, your A/C ###4821 has been debited by NPR 150.00 on 11/10/2026 18:33 (FPQR-HIMALAYAN JAVA). Available Balance NPR 7,904.18'], 'HIMALAYAN JAVA'], [['LY', 'LYD', 'تم خصم مبلغ 15.000 د.ل من حسابكم ****8352\nشراء نقاط بيع: مخبز النخيل\nالرصيد: 380.500 د.ل'], 'مخبز النخيل'],
  [['AZ', 'AZN', '[Mobil ödəniş uğurludur ✅] Nar nömrəsinə 5.00 ₼ yükləndi. Balans: 41.30 ₼'], 'Nar'], [['IN', 'INR', '[Recharge Successful!] ₹199 recharge for Airtel 98******12 is done. Paid using UPI from HDFC Bank - 4406'], 'Airtel'],
  [['PK', 'PKR', 'You paid daraz Rs. 495.00 from your Visa card. Remaining balance: Rs. 320.66'], 'daraz'], [['PK', 'PKR', 'You paid back Rs. 495.00 from your Visa card.'], null],
  [['TH', 'THB', 'KTC: ใช้บัตร x6634 ยอด 590.00บ. ที่ BIG C 11/10/69 21:07น. วงเงินคงเหลือ 8,410.00บ.'], 'BIG C'], [['TH', 'THB', '[ชำระเงินสำเร็จ] คุณได้ชำระเงิน 78.00 บาท ให้กับ Cafe Amazon ยอดเงินคงเหลือ 212.50 บาท'], 'Cafe Amazon'],
  [['ID', 'IDR', '[Token listrik berhasil dibeli ⚡] PLN Prabayar Rp50.000 untuk 5321xxxx077.'], 'PLN Prabayar'], [['ZA', 'ZAR', 'Absa: CHEQ7706, Sch t, 05/10/26 ACB DEBIT:EXTERNAL, SETTLEMENT, OUTSURANCE   4471820771, R-204.50, Total Avail Bal R1,276.16.'], 'OUTSURANCE'],
  [['SN', 'XOF', 'Achat Senelec de 5 000 FCFA reussi. Nouveau solde: 3 120 FCFA.'], 'Senelec'], [['BY', 'BYN', 'Priorbank. Oplata mts 297714402 summa 20.00 BYN 11.10.2026 so scheta dk4418'], 'mts'],
  [['ES', 'EUR', 'CaixaBank: COMPRA 6,75 EUR MERCADONA 10/10/26 19:22 TARJETA *5512. Si no la reconoce, bloqueela en CaixaBankNow.'], 'MERCADONA'], [['PK', 'PKR', 'Dear Client, USD 4.50 (PKR 1,236.90 incl. taxes) was spent on your SC Credit Card ending 5519 at NAMECHEAP.COM on 06-Oct-2026.'], 'NAMECHEAP.COM'],
], shop);
ok('a phone\'s own wallet titles a tap with the shop, even one whose name has a word of its own meaning',
  worldMovement('TfL Travel Charge £2.80 with Visa •••• 0417', { country: 'GB', ledgerCurrency: 'GBP', wallet: true, title: 'TfL Travel Charge' })?.merchant.value === 'TfL Travel Charge' &&
  worldMovement('Payment sent £2.80 with Visa •••• 0417', { country: 'GB', ledgerCurrency: 'GBP', wallet: true, title: 'Payment sent' })?.merchant.value == null);
table('card digits behind a holder\'s masked name, between two stars, behind a dash; and never the number money was sent to', [
  [['KR', 'KRW', '[Web발신]\n신한체크승인 이*훈(5520) 10/11 11:32\n(금액)8,900원 본죽'], '5520'], [['CN', 'CNY', '11日11:20账户*5520*网联付款支出56.00元，余额270.19元。'], '5520'], [['IN', 'INR', '₹199 recharge for Airtel 98******12 is done. Paid using UPI from ICICI Bank - 5520'], '5520'],
  [['PT', 'EUR', 'COMPRA 5520 WORTEN\n-9,99 EUR'], '5520'], [['EG', 'EGP', 'تم تحويل 90 جنيه لرقم 010****5520 المسجل باسم Mona A*** بنجاح. رصيد محفظتك الحالي 742.25 جنيه.'], null],
], own);
table('days of Iran\'s calendar, a day without separators, and the day the bank labels', [
  [['مانده: 251,310,000 ریال\n1405/07/16 09:40', '2026-10-12'], '2026-10-08'], [['خرید:1,850,000-\n0719-19:36', '2026-10-12'], '2026-10-11'], [['برداشت 12/29 19:36', '2027-03-20'], '2027-03-20'], [['1404/12/29 خرید', '2026-03-20'], '2026-03-20'],
  [['Date: 1448/04/30', '2026-10-12'], null], [['بتاريخ 09102026  19:41:08', '2026-10-12'], '2026-10-09'], [['AvlBal:Rs78.90(2026:10:09 13:05:48)', '2026-10-12'], '2026-10-09'],
  [['Desc: RVSL FAILED POS TXN 08OCT. Date: 10-Oct-26 08:02', '2026-10-12'], '2026-10-10'], [['Paid 09/10/2026. Due date: 11/10/2026', '2026-10-12'], '2026-10-09'],
], ([body, day]) => readWorldDay(body, day)?.value ?? null);
setActiveCountry('US'); setLedgerCurrency('USD', 2);

// ── what two independent reviews of December 2026 found (their messages: scripts/parser-global-eval/world/review) ──
const { withoutSideStories, isStillToCome } = require('./build/world-side-stories.js');
const { isPrivateNumber } = require('./build/world-alert-doubt.js');
const { leadsAstray } = require('./build/world-alert-wording.js');
const rest = ([body, fromApp = true]) => withoutSideStories(body, fromApp).trim();
table('a sentence behind the payment that tells another story is left out: rewards, the next bill, another payment, an offer, the way on', [
  [['You paid Rs 450 to Swiggy. You won a scratch card!'], 'You paid Rs 450 to Swiggy.'], [['Kamu bayar Rp45.600 ke Indomaret. Cashback akan masuk besok.'], 'Kamu bayar Rp45.600 ke Indomaret.'],
  [['Zahlung 45,60 € an REWE. Eine zweite Zahlung wurde abgelehnt.'], 'Zahlung 45,60 € an REWE.'], [['£45.60 at Tesco. Your next bill is due on 15/10.'], '£45.60 at Tesco.'],
  [['Zapłacono 45,60 zł w Biedronka. Kolejna płatność została odrzucona.'], 'Zapłacono 45,60 zł w Biedronka.'], [['You paid £45.60 at Currys. Want to spread the cost with Flex?'], 'You paid £45.60 at Currys.'],
  [['You sent £45.60 to Tom. It will be credited within minutes.'], 'You sent £45.60 to Tom.'], [['Compra de 45,60 € en ZARA. ¿Quieres aplazarla?'], 'Compra de 45,60 € en ZARA.'],
  [['您尾号1234的卡消费58.00元。下次还款日为10月25日。'], '您尾号1234的卡消费58.00元。'], [['Fee of £5.00 charged because a payment was declined'], 'Fee of £5.00 charged'],
], rest);
table('… and one about the payment itself stays, as does everything before an amount and a line that is no sentence', [
  [['£45.60 at Tesco. It was declined.'], '£45.60 at Tesco. It was declined.'], [['£45.60 at Tesco. This payment is pending.'], '£45.60 at Tesco. This payment is pending.'],
  [['Оплата 4 560 ₸ Magnum. Платеж не выполнен.'], 'Оплата 4 560 ₸ Magnum. Платеж не выполнен.'], [['£45.60\nBONUS'], '£45.60\nBONUS'],
  [['Cashback is on its way! £0.45 for Tesco'], 'Cashback is on its way! £0.45 for Tesco'], [['£45.60 at Tesco. Would you like to approve this payment?'], '£45.60 at Tesco. Would you like to approve this payment?'],
], rest);
table('"If this was not you …" is the bank\'s own advice in its app; in a text it is what a fake one says', [
  [['£45.60 at Tesco. If this was not you, decline it and call us.', true], '£45.60 at Tesco.'],
  [['£45.60 at Tesco. If this was not you, decline it and call us.', false], '£45.60 at Tesco. If this was not you, decline it and call us.'],
], rest);
{
  const body = 'You paid Rs 450 to Swiggy. You won a scratch card!\nCard *1234';
  ok('what is left keeps its place, letter for letter', withoutSideStories(body, true).length === body.length && withoutSideStories(body, true).indexOf('Card *1234') === body.indexOf('Card *1234'));
}
table('money on its way to somebody has left; money on its way to the reader has not arrived', [
  ['You received a transfer of £45.60 from Tom. It will be credited within minutes.', true], ['You received £45.60 from Tom.', false],
], isStillToCome);
table('a private person\'s number, by country; a bank\'s short code, name or service number is none', [
  ['+447700900123', true], ['9812345678', true], ['+919812345678', true], ['+5511987654321', true], ['60123', false], ['HDFCBK', false], ['+18885550123', false], ['', false],
], isPrivateNumber);
table('a friend writes "I", a bank never does; a link that is not the bank\'s own beside "Not you?" leads astray', [
  [['You paid £45.00 at Tesco for the shopping, I\'ll pay you back', '', 'GB'], true], [['Paid $45.00 for the pizza mate', 'Jack', 'AU'], true], [['Pagaste 45,00 € en Zara, te debo la mitad', '', 'ES'], true],
  [['HSBC: Payment of £489.99 to AMAZON from card *1234. Not you? https://hsbc-help.com/stop', 'HSBC', 'GB'], true], [['HSBC: Payment of £489.99 to AMAZON from card *1234. Not you? https://www.hsbc.co.uk/help', 'HSBC', 'GB'], false],
  [['You paid £45.00 at YERBA MATE BAR with card *1234', 'HSBC', 'GB'], false], [['Køb i HAVE & HUS 45,00 kr med kort *1234', 'Nordea', 'DK'], false], [['Paid £45.00 at I\'M DONUT', 'HSBC', 'GB'], false],
], ([body, sender, country]) => leadsAstray(body, sender, country));
table('a bank\'s app named with its country; a shop, a phone company or a holiday office of a similar name is none', [
  ['CIB Egypt', true], ['UBA Cameroun', true], ['KFH Bahrain', true], ['PosteItaliane', true], ['Boost Mobile', false], ['Discover Qatar', false], ['Rush Hour', false],
], (label) => financeAppSender(label) !== null);
table('whose digits: Turkish says "from" and "to" at the end of the word', [
  [['TR', 'TRY', '*9876 nolu hesaptan *1234 nolu hesabınıza 450,00 TL havale geldi'], '1234'],
], own);
table('a day the bank writes with a month\'s or a weekday\'s name, with points, behind a comma, or in Thai, Chinese and Japanese', [
  [['You paid £45.60 at Tesco on 10 October 2026', '2026-10-12'], '2026-10-10'], [['Compra de 45,60€,10/10/2026 en ZARA', '2026-10-12'], '2026-10-10'], [['Kartenzahlung 45,60 € am 10.10.2026', '2026-10-12'], '2026-10-10'],
  [['ใช้จ่าย 450.00 บาท วันที่ 10 ต.ค. 69', '2026-10-12'], '2026-10-10'], [['您尾号1234的卡10月10日消费58.00元', '2026-10-12'], '2026-10-10'], [['2026年10月10日 ご利用 1,200円', '2026-10-12'], '2026-10-10'],
], ([body, day]) => readWorldDay(body, day)?.value ?? null);
table('added once and right: "K" of a shop\'s name is no thousand, a store\'s number is no amount, a brand\'s digit is no money', [
  [['FI', 'EUR', 'Nordea', 'Korttiosto 45,60 € K-Market. Kortti *1234'], 'expense 4560 EUR'], [['US', 'USD', 'Chase', 'Chase: You made a $45.60 transaction with SHELL 5743 on Oct 12, 2026. Card ending in 1234'], 'expense 4560 USD'],
  [['FR', 'EUR', 'BNP', 'BNP Paribas: Paiement de 45,60 € chez MONOP 45 avec la carte *1234 le 11/10/2026'], 'expense 4560 EUR'],
], added);
table('not added: it came back, it is still to come, it was refused in other words, or the text is a paper about a payment', [
  [['FR', 'EUR', 'BNP', "BNP Paribas: Votre carte *1234 a été utilisée chez Carrefour pour 45,60 €. Le paiement n'a pas été effectué."], null],
  [['IN', 'INR', 'HDFCBK', 'Rs 450.00 will be debited from your A/c XX1234 in 2 days towards NETFLIX'], null],
  [['GB', 'GBP', 'Barclays', 'Barclays: Direct Debit of £45.60 to EE was returned unpaid. Account ending 1234'], null],
  [['US', 'USD', 'Chase', 'Chase: You asked for a refund of $45.60 from TARGET on card 1234'], null],
], added);
{
  // A text built to keep the reader busy must not hold up the phone. The limit is generous: these take well under a second here.
  const long = { figures: '1 234,56 € '.repeat(400), letters: 'оплата перевод '.repeat(300), marks: 'xxxx ....1234 '.repeat(300), lines: 'You paid £1.00 at A.\n'.repeat(300) };
  for (const [name, body] of Object.entries(long)) {
    const start = Date.now(); added(['GB', 'GBP', 'HSBC', body.slice(0, 4000)]);
    const took = Date.now() - start;
    ok(`a long text of ${name} is read in time`, took < 4000, took);
  }
}
setActiveCountry('US'); setLedgerCurrency('USD', 2);

// ── generated files ─────────────────────────────────────────────────────────────────────────────────────────────
for (const script of ['generate-world-alert-data.cjs', 'generate-android-capture-names.cjs']) {
  let detail = '';
  try { execFileSync(process.execPath, [path.join(__dirname, '..', script), '--check'], { cwd: path.join(__dirname, '..', '..'), stdio: 'pipe' }); } catch (error) { detail = String(error.stderr || error.stdout || error.message).slice(0, 400); }
  ok(`${script} has been run since its lists last changed`, detail === '', detail);
}

console.log(`\nworld-alert-units: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
