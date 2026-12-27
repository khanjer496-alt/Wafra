'use strict';
/**
 * Sentences with a sum in them that tell of no payment, and money that the reader gives back.
 *
 * Banks and budget apps send both in the words of a payment ("You've spent £12.40 …", "You refunded £12.40 …"), so each rule is held
 * here to what it must catch and to the real payment that lies nearest to it. ¤ stands where the reader found the sum.
 * Whole messages, through the whole app: world-alert-cases.test.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const built = (name) => require(path.join(__dirname, '../build', `${name}.js`));
const tallies = built('world-tallies');
const back = built('world-given-back');

const holds = (rule, yes, no) => {
  assert.deepEqual(yes.filter((told) => !rule(told)), [], 'missed');
  assert.deepEqual(no.filter((told) => rule(told)), [], 'taken for it');
};

test('what is spent on average', () => holds(tallies.tellsAnAverage,
  ['You spend ¤ on average at Harbour Gym', 'Your average basket is ¤', 'Im Schnitt gibst du ¤ aus', 'En moyenne vous dépensez ¤', 'Gastas en promedio ¤', 'Gasto médio ¤', 'In media spendi ¤', 'Gemiddeld geef je ¤ uit',
    'Średnio wydajesz ¤', 'В среднем вы тратите ¤', 'Ortalama harcamanız ¤', 'متوسط إنفاقك في الشهر ¤', 'औसत खर्च ¤', '平均¤'],
  // MEDIA MARKT, MEDIA WORLD and the Mediterranean are shops.
  ['You spent ¤ at MEDIA MARKT', 'Pagamento de ¤ em MEDIA WORLD', 'تم خصم ¤ لدى مطعم البحر المتوسط', 'You spent ¤ at AVERAGE JOE COFFEE']));

test('what was spent on a kind of thing', () => holds(tallies.spentOnAKind,
  ["You've spent ¤ on groceries this month", 'You have already spent ¤ on eating out', 'Du hast ¤ für Lebensmittel ausgegeben', 'Vous avez dépensé ¤ en restaurants', 'Has gastado ¤ en supermercado', 'Você gastou ¤ com transporte',
    'Hai speso ¤ per trasporti', 'Wydano ¤ na zakupy', 'Потрачено ¤ на продукты'],
  // Shops of these names go on behind the word.
  ["You've spent ¤ at Groceries Direct", 'Has gastado ¤ en Restaurante El Puerto', 'Você gastou ¤ em Casa do Porto', 'You spent ¤ on Transport For London']));

test('a sum out of a sum', () => holds(tallies.outOfASum,
  ["You've spent ¤ of ¤", 'Du hast ¤ von ¤ ausgegeben', 'Vous avez dépensé ¤ sur ¤', 'Has gastado ¤ de tus ¤', 'Wydano ¤ z ¤'],
  ['You spent ¤ at Harbour Gym. Balance ¤', 'Paid ¤, fee ¤']));

test('what was paid over a week, a month, or in a month with no day beside it', () => holds(tallies.addsUpAPeriod,
  ['Last month you paid ¤ to Harbour Gym', 'In September you paid ¤ to Harbour Gym', 'You paid Harbour Gym ¤ in September.', 'Im September hast du ¤ an Hafen Fitness bezahlt', 'Sie haben im August ¤ bei Buchladen am Kai ausgegeben',
    'En septembre, vous avez payé ¤ à Salle du Port', 'El mes pasado has gastado ¤ en Librería del Puerto', 'Nel mese di agosto hai pagato ¤ a Palestra del Porto', 'A settembre hai speso ¤ da Palestra del Porto',
    'Syyskuussa käytit ¤ paikassa Sataman Kirjakauppa', 'В сентябре вы потратили ¤', 'Tháng 9 bạn đã chi ¤', '9月您在海港书店消费了¤', '9월에 항구서점에서 ¤ 쓰셨어요', 'في سبتمبر دفعت ¤ إلى نادي الميناء'],
  // A day beside the month, what the rent was for, and names that are months too.
  ['On 3 September you paid ¤ to Harbour Gym', 'You paid ¤ rent for September', 'You paid ¤ to April Cosmetics', 'Hi April, you spent ¤ at Blue Door Books', 'Hola Julio, pagaste ¤ a Librería del Puerto', 'Has enviado ¤ a Julio',
    'Hai inviato ¤ a Augusto', 'Hai pagato ¤ per settembre', 'August, du hast ¤ an Hafen Fitness bezahlt', '9月3日您在海港书店消费了¤', 'Ви витратили ¤ у Книгарня, 3 вересня', 'Your card was charged ¤ in September']));

test('what came in or was put aside, counted', () => holds(tallies.youCounted,
  ["You've put aside ¤ this week", 'You earned ¤ this month', "You've saved ¤ so far"], ['You received ¤ from Dana Reed', 'You paid ¤ at Harbour Gym']));

test('a goal that was reached', () => holds(tallies.reachedAGoal,
  ['You hit your goal of ¤', 'You reached your ¤ savings goal', 'Goal reached: ¤', 'Dein Sparziel von ¤ ist erreicht', 'Vous avez atteint votre objectif de ¤', 'Has alcanzado tu meta de ¤', 'Hai raggiunto il tuo obiettivo di ¤',
    'Вы достигли цели ¤', 'حققت هدفك البالغ ¤', '目標¤を達成'],
  ['You paid ¤ at Goal Sports', 'Paid ¤ to TARGET 0412', 'Zahlung ¤ an Reiseziel GmbH']));

test('a bill that has yet to be paid', () => holds(tallies.mustBePaid,
  ['The rent of ¤ has to be paid by Friday', 'Le loyer de ¤ doit être réglé', 'Die Miete von ¤ muss bis Freitag bezahlt werden', 'La factura de ¤ debe pagarse antes del viernes', 'A fatura de ¤ deve ser paga', 'Tagihan ¤ harus dibayar',
    'Необходимо оплатить ¤', 'حان وقت دفع الإيجار ¤'],
  ['The rent of ¤ was paid', 'Le loyer de ¤ a été réglé', 'Die Miete von ¤ wurde bezahlt', 'Tagihan ¤ telah dibayar', 'تم دفع الإيجار ¤']));

test('the terms of an offer', () => {
  holds(tallies.tellsTerms,
    ['¤ back on your next order', '¤ cashback for new customers', '¤ offerts dès ¤ de courses', '¤ auf deinen nächsten Einkauf', '¤ de descuento en tu próxima compra', '¤ zwrotu na kolejne zakupy', '¤ عند شرائك القادم', '次回のお買い物で¤'],
    ['¤ cashback credited to your account', '¤ zurück auf dein Konto', '¤ abonados en tu cuenta', '¤ paid at NEXT RETAIL']);
  holds(tallies.mayBeHad, ['¤ de vuelta en Librería del Puerto con tu tarjeta', '¤ zurück mit deiner Karte'], ['¤ de vuelta', '¤ cashback credited']);
  holds(tallies.leftToSpend, ['Spend ¤ more to earn your bonus', '¤ left to spend before your reward', 'Te faltan ¤', 'Il vous reste ¤ à dépenser', 'Noch ¤ ausgeben, um zu sparen'],
    ['You spent ¤ at Harbour Gym', 'You have ¤ left', 'Restant dû ¤']);
});

test('what the reader could earn or get, in capitals too', () => holds(tallies.couldHave,
  ['You Can Earn ¤ Cashback On Your Card', 'you could get up to ¤', 'Sie können ¤ Cashback erhalten', 'Puedes ganar ¤', 'Você pode ganhar ¤', 'Vous pouvez recevoir ¤', 'Puoi ottenere ¤', 'Możesz zyskać ¤', 'Anda bisa mendapatkan ¤',
    'يمكنك الحصول على ¤', '最高¤を獲得できます'],
  // What was done stands in a sentence with what can still be done to it.
  ['¤ ödediniz, taksitlendirebilirsiniz', 'You earned ¤ cashback', 'You received ¤. You can use it now', 'Sie haben ¤ erhalten', 'You paid ¤ at CAN EARN CAFE']));

test('a bundle, a split, a cheque on its way, money that is only promised back', () => {
  holds(tallies.soldABundle, ['You got 200MB for ¤', '2GB data at ¤'], ['You paid ¤ for 2 coffees', 'Paid ¤ to 5GB CAFE']);
  holds(tallies.mayBeSplit, ['The ¤ you paid at Blue Door Books qualifies for instalments', 'Your purchase of ¤ is eligible for EMI', 'شراؤك بمبلغ ¤ قابل للتقسيط'], ['Instalment ¤ paid', 'You paid ¤ at SPLIT BANANA']);
  holds(tallies.awaitsClearing, ['Cheque 000123 of ¤ was sent for clearing'], ['Cheque 000123 of ¤ has cleared']);
  holds(tallies.notBackYet, ['Your refund of ¤ has been initiated', '¤ will be refunded within 5 days', 'Rimborso in corso: ¤', 'Reembolso en proceso: ¤'], ['Your refund of ¤ has been credited', '¤ refunded to your card', '¤ reembolsado']);
  holds(tallies.backToSender, ['¤ was returned to the sender', 'Zwrócono ¤ do nadawcy', '¤ remis à l’expéditeur'], ['Sender: Dana Reed ¤', 'Expéditeur: Dana Reed ¤', '付款人：¤', '¤ returned to your account']);
});

test('money the reader gave back', () => {
  holds(back.youGaveBack,
    ['You refunded ¤ to Ana Reed', 'You sent Ana Reed ¤ back', 'Du hast Ana Reed ¤ zurückgezahlt', 'Je hebt Ana Reed ¤ terugbetaald', 'Vous avez remboursé ¤ à Ana Reed', 'Has devuelto ¤ a Ana Reed', 'Devolveu ¤ a Rita Alves', 'Você estornou ¤',
      'Hai rimborsato ¤ ad Ana Reed', 'Вы вернули ¤', 'Geri ödediniz ¤', 'قمت بإعادة ¤ إلى آنا'],
    // The reader has it back: from a shop, for a thing that was returned, for a debit that was objected to.
    ['You received a refund of ¤', 'Blue Door Books refunded you ¤', 'You returned an item. ¤ is back on your card', 'Du hast ¤ zurückerstattet bekommen', 'Sie haben die Lastschrift zurückgegeben: ¤', 'Has devuelto un artículo: ¤', 'Rita Alves devolveu ¤ a você']);
  holds(back.gaveSomebody, ['Refund sent: ¤ to Ana Reed', 'Rimborso inviato: ¤ ad Ana Reed'], ['Refund sent to your card: ¤', 'Rimborso inviato sul tuo conto: ¤']);
});

test('what had come in was taken back', () => {
  holds(back.takesBack, ['Credit reversed ¤', 'Interest of ¤ was reversed', 'Gutschrift ¤ wurde zurückgebucht', 'Abono de ¤ anulado', 'Accredito di ¤ stornato', 'عكس إيداع ¤', '入金取消 ¤'],
    ['Purchase reversed ¤', 'Refund ¤ credited', 'Fee of ¤ was reversed', 'Lastschrift ¤ zurückgebucht']);
  holds(back.wasCalledOff, ['. The transaction has been cancelled.', '. This credit was reversed.', '\nتم إلغاء العملية'], ['. The transaction was completed.', ' for the cancelled order 123']);
  holds(back.creditCalledOff, ['. This credit was since reversed.', '. The salary has been recalled.'],
    // Why it came: "Refund credited. The transaction was reversed."
    ['. The transaction was reversed.', '. The purchase was cancelled.']);
});

test('somebody is named beside the verb', () => holds(back.namesSomebody, ['returned ¤ to Ana Reed', '返金 山田太郎'], ['¤ returned', 'You returned ¤', '¤ returned. Thank you']));
