'use strict';
/**
 * Who sent a text: a bank, or somebody (src/lib/text-sender.ts).
 *
 * An iPhone hands Wafra every message under the name the person saved. A text
 * from a bank is added by itself, one from anybody else waits in Review.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const built = (name) => require(path.join(process.env.WAFRA_TEST_BUILD_DIR || path.resolve(__dirname, '../build'), `${name}.js`));
const { isFinanceTextSender, couldBeAPerson } = built('text-sender');
built('country').setActiveCountry('GB');
built('markets').setLedgerCurrency('GBP', 2);

const PAID = 'You paid 12.50 at TESCO with card ending 1234.';
const trusted = (senders, text = PAID) => senders.filter((sender) => isFinanceTextSender(sender, text));

test('banks and wallets are known by the names they text under, in every country', () => {
  const banks = ['Barclays', 'HSBC', '#HSBC', 'Monzo', 'Revolut', 'AIB', 'Sparkasse', 'Volksbank', 'BBVA', 'CaixaBank', 'Santander', 'BNPPARIBAS', 'ING', 'Swedbank', 'PKO BP', 'Garanti BBVA',
    'M-PESA', 'MPESA', 'EquityBank', 'GTBank', 'ZENITHBANK', 'Capitec', 'FNB', 'VM-HDFCBK', 'AX-ICICIT-S', 'JD-SBIUPI-T', 'HBL', 'bKash', 'ENBD', 'ADCB', 'AlRajhiBank', 'QNB',
    'KASPI', 'Vietcombank', 'BCA', 'GCash', 'KBank', 'Maybank', 'Itau', 'Bancolombia', 'BancoEstado', 'Commonwealth Bank', 'ANZ', 'Scotiabank', '24273', '729725', '1588-0000'];
  assert.deepEqual(trusted(banks), banks);
});

test('nobody a person knows is taken for a bank', () => {
  const people = ['Mom', 'Mum ❤️', 'John Smith', 'Papa', 'Anna Bank', 'My Bank', 'The Bank', 'Bank', 'Cash', 'Money', 'Dr. Card', '+44 7700 900123', '+12025550190', '07700 900123', 'john@icloud.com', '',
    'Aba', 'Albert', 'Ali', 'Amina', 'Amit', 'Ana', 'Bea', 'Chip', 'Cleo', 'Dana', 'Dave', 'Demir', 'Elo', 'Emma', 'Fatima', 'George', 'Jana', 'Kumar', 'Kumari', 'Laxmi', 'Liv', 'Lydia', 'Mae',
    'Marcus', 'Max', 'Maya', 'Mia', 'Mohammed', 'Nabil', 'Olga', 'Priya', 'Rico', 'Saman', 'Sterling', 'Stone', 'Tala', 'Tamara', 'Timo', 'Wendi', 'Yusuf'];
  assert.deepEqual(trusted(people), []);
});

test('a bank that shares its name with people has to say its name', () => {
  for (const [sender, text] of [['Dave', 'Dave: you spent $12.50 at TARGET.'], ['Maya', 'You sent PHP 250.00 using your Maya wallet.']]) {
    assert.equal(isFinanceTextSender(sender, text), true, sender);
    assert.equal(isFinanceTextSender(sender, PAID), false, sender);
  }
  assert.equal(isFinanceTextSender('Dave', 'I sent $40 to Davenport'), false, 'part of another word is not the name');
});

test('a bank with a person\'s name is known at home, once the text shows the reader\'s own card', () => {
  const at = (country, sender, text) => { built('country').setActiveCountry(country); try { return isFinanceTextSender(sender, text); } finally { built('country').setActiveCountry('GB'); } };
  // Chase is a bank in Britain, and a first name everywhere else it does not text under.
  assert.equal(at('GB', 'Chase', PAID), true);
  assert.equal(at('GB', 'Chase', 'Paid you back £20 for dinner, thanks'), false, 'a friend called Chase');
  for (const country of ['NZ', 'ZA', 'IE']) assert.equal(at(country, 'CHASE', PAID), false, country);
  assert.equal(at('NZ', 'CHASE', 'Your Chase card ending 1234 was charged $12.50 at TARGET.'), true, 'it says its name');
});

test('the name a person saved the bank\'s number under counts as well', () => {
  const saved = ['Chase Alerts', 'Wells Fargo Alerts', 'Citi Credit Card Alerts', 'Amex Fraud', 'Bank of America', 'State Bank of India', 'HSBC UK', 'BBVA México', 'Santander UK',
    'Sparkasse KölnBonn', 'Berliner Volksbank', 'Caisse d’Épargne Île-de-France', 'SpareBank 1 Nord-Norge', 'Česká spořitelna', 'İş Bankası'];
  assert.deepEqual(trusted(saved), saved);
  const others = ['Mom Alerts', 'Bank Manager', 'Raj Bank', 'Banco Ana', 'Tom Sparkasse', 'Dave UK', 'Maya India', 'Kumar UK', 'Uncle Fraud', 'Alerts', 'Notifications', 'Cash Alerts'];
  assert.deepEqual(trusted(others), []);
});

test('a header on no list counts when the text opens or closes with it', () => {
  for (const text of [`BNKX: ${PAID}`, `[BNKX] ${PAID}`, `${PAID} -BNKX`]) assert.equal(isFinanceTextSender('BNKX', text), true, text);
  // Nobody but the bank knows the reader's own card, and no contact is saved in four capitals.
  assert.equal(isFinanceTextSender('BNKX', PAID), true);
  assert.equal(isFinanceTextSender('BNKX', 'You paid £24.99 at Tesco'), false, 'neither the text nor the name says who wrote');
  assert.equal(isFinanceTextSender('Bnkx', `Bnkx: ${PAID}`), false, 'a name written as people write names');
});

test('a friend who paid with a card of their own is not a bank', () => {
  for (const text of ['Maya: I paid £12.50 at TESCO with my Visa card ending 4821', 'Paid 12.50 at LIDL with my card ending 4821. Maya', 'Maya: ich habe 12,50 € mit meiner Karte 4821 bezahlt',
    'Maya: payé 12,50 € avec ma carte 4821', 'Maya: pagué 12,50 € con mi tarjeta 4821']) assert.equal(isFinanceTextSender('Maya', text), false, text);
});

test('a name with a hyphen or a sign in it is only a name', () => {
  // Such a name once broke the pattern made of it, and the whole text was thrown away.
  for (const sender of ['UNLISTED-BANK', 'North-Star Bank', 'A+B Bank', 'Card (new) Bank', 'M&T-Bank.', 'Pay/Go Bank', 'Bank $ave', '[Bank]']) {
    assert.doesNotThrow(() => isFinanceTextSender(sender, PAID), sender);
    assert.doesNotThrow(() => couldBeAPerson(sender, PAID), sender);
  }
  assert.equal(isFinanceTextSender('North-Star Bank', 'Your North-Star Bank card ending 1234 was charged £12.50 at TESCO.'), true);
});

test('in the UAE and Saudi Arabia a bank whose name people have must show an account of the reader\'s', () => {
  for (const sender of ['Ruya', 'Zand']) {
    assert.equal(couldBeAPerson(sender, 'Hi, I paid AED 50 at the cafe for you, send it back when you can'), true, sender);
    assert.equal(couldBeAPerson(sender, `${sender}: AED 50.00 was spent at BLUE HARBOR on your card ending 1234.`), false, sender);
  }
  assert.equal(couldBeAPerson('ADCB', 'Hi, I paid AED 50 at the cafe for you'), false, 'nobody is called ADCB');
});

test('an Indian advertising header is no bank alert', () => {
  assert.deepEqual(trusted(['VM-HDFCBK-S', 'VM-HDFCBK-T', 'VM-HDFCBK-P']), ['VM-HDFCBK-S', 'VM-HDFCBK-T']);
});
