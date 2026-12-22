'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { extractUniversalFields } = load('@/lib/universal-fields');
const { inspectGenericBankEventForReview: review } = load('@/lib/launch-alert-parser');

// Synthetic SMS and push samples. No sender or country is required.
for (const [source, kind, last4, minorUnits] of [
  ['Betaling van € 14,25 aan ALBERT HEIJN 1234 met pas ****9902.', 'card', '9902', '1425'],
  ['Geldopname € 50,00 met pas ****9902 bij geldautomaat Utrecht.', 'card', '9902', '5000'],
  ['ABN AMRO: Betaling van € 32,15 aan JUMBO UTRECHT met pas ****4410.', 'card', '4410', '3215'],
  ['Geldopname € 70,00 bij geldautomaat met pas ****4410 op 07-10-2026.', 'card', '4410', '7000'],
  ['Πίστωση λογαριασμού ***3302 με 950,00 EUR από ΕΤΑΙΡΕΙΑ ΑΕ.', 'account', '3302', '95000'],
  ["Kartınızla MIGROS'ta 312,40 TL tutarında alışveriş yaptınız. Kart no: ****1177", 'card', '1177', '31240'],
  ['****1177 nolu kartınızdan 250,00 TL nakit çekilmiştir.', 'card', '1177', '25000'],
  ['Levantamento de 60,00 EUR no Multibanco com cartão terminado em 6605. Saldo disponível: 842,10 EUR', 'card', '6605', '6000'],
]) test(`senderless Review keeps ${kind} ending ${last4} and amount ${minorUnits}`, () => {
  const event = review(source);
  assert.deepEqual(event?.instrument.value, { kind, last4 });
  assert.equal(event.amount.value?.minorUnits, minorUnits);
  const [{ start, end }] = event.instrument.spans;
  assert.equal(source.slice(start, end), last4);
});

test('local labels alone, IDs, dates and prices cannot supply a tail', () => {
  for (const text of [
    'met pas 9902', 'pas ****9902', 'λογαριασμού 3302', 'Kart no: 1177', '1177 nolu kartınızdan',
    'Platnosc karta 2210 na kwote 36,99 PLN', '200,00 PLN kartą 2210 dnia 07.10.2026',
    'met pas ****12345', 'met pas ****1234 5678', 'Kart no: ****1177.55', 'λογαριασμού ***3302,40 EUR',
    'com cartão terminado em 2026/11/04', 'com cartão terminado em 2026-11-04', 'com cartão terminado em 1234A',
    'idX1177 nolu kart', '****1177 nolu karton', '****1177 nolu hesap', '****1177 nolu fatura',
  ]) {
    assert.equal(extractUniversalFields(text).instrument.value, null, text);
  }
});

test('mask and digit continuations never supply a partial ending', () => {
  for (const text of [
    'met pas ****1234****5678', 'met pas ****1234\u20605678', 'Kart no: ****1177\u200b55',
    'met pas ****1234 - \u200b••••5678', 'Kart no: ****1177\u2060–\u206055',
    'λογαριασμού ***3302-XX', 'com cartão terminado em 6605\u200b-\u2060𝟞𝟞',
    'met pas ****1234\t·-5678', 'Kart no: ****1177\u2060.55',
  ]) {
    assert.equal(extractUniversalFields(text).instrument.evidence, 'missing', text);
  }
  assert.equal(extractUniversalFields('met pas ****1234\n−125,50 EUR').instrument.value?.last4, '1234');
});

test('money spans and conflicting labels prevent assigning the wrong instrument', () => {
  const source = 'com cartão terminado em 1234 EUR';
  const start = source.indexOf('1234');
  assert.equal(extractUniversalFields(source, {}, [{ start, end: source.length }]).instrument.value, null);
  const conflict = extractUniversalFields('met bankpas ****8844. λογαριασμού ****8844').instrument;
  assert.equal(conflict.evidence, 'ambiguous');
  assert.equal(conflict.value, null);
});
