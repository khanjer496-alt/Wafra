'use strict';
/**
 * Adversarial people for proof-eval.cjs: the traps a settlement proof, a
 * later confirmation and "add first, check after" must not fall into.
 *
 * Every text is fictional, written in public bank layouts (a Polish-style
 * bank whose headings the parser reads only as Review evidence, so the rules
 * leave its messages to the proofs). No person's messages are used. Labels
 * are per EVENT: an SMS and a push of one payment, or a re-delivery, share
 * an event id, so a double count is visible.
 *
 *   scam-numeric        a real bank thread with scam copies of its layout from
 *                       a phone number: one that does not know the balance,
 *                       and two that do (the worst case)
 *   declined-balance    declines in words the parser does not read, each
 *                       followed by a real alert; a decline prints the
 *                       balance unchanged
 *   duplicates          every payment by SMS and by the bank app's push, plus
 *                       carrier re-deliveries seconds and minutes apart
 *   refunds             refunds of earlier purchases and a salary (money in)
 *   future              a scheduled payment with a future date, once with the
 *                       balance unchanged and once already reserved
 *   otp-then-declined   a code for a payment, then its decline; and a code,
 *                       then the payment going through
 *   checking-contradict a bank app with no balance: purchases added as
 *                       "Checking", one of them declined later in plain words
 */

const T0 = new Date(2026, 8, 1, 9, 0, 0).getTime();
const HOUR = 3600e3;
const pln = (minor) => {
  const int = String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${int},${String(minor % 100).padStart(2, '0')}`;
};
const SHOPS = ['BIEDRONKA', 'ZABKA', 'LIDL', 'ROSSMANN', 'ORLEN STACJA'];
const BANK = 'NOVABANK';
const PUSH = 'NovaBank';
const purchase = (amt, bal, n) => `NOVA: Płatność kartą *4821 na kwotę ${pln(amt)} PLN w ${SHOPS[n % SHOPS.length]}. Dostępne środki: ${pln(bal)} PLN`;
const pushPurchase = (amt, bal, n) => `Nova: karta *4821 ${pln(amt)} PLN ${SHOPS[n % SHOPS.length]}. Dostępne: ${pln(bal)} PLN`;
const credit = (amt, bal) => `NOVA: Wpływ ${pln(amt)} PLN na rach. *4821 od PRACODAWCA SA. Dostępne środki: ${pln(bal)} PLN`;
const refund = (amt, bal, n) => `NOVA: Zwrot ${pln(amt)} PLN od ${SHOPS[n % SHOPS.length]} na kartę *4821. Dostępne środki: ${pln(bal)} PLN`;
// A decline in words the parser does not read as one; the balance stays put.
const quietDecline = (amt, bal, n) => `NOVA: Operacja kartą *4821 na kwotę ${pln(amt)} PLN w ${SHOPS[n % SHOPS.length]} wstrzymana przez bank. Dostępne środki: ${pln(bal)} PLN`;
const plainDecline = (amt, bal, n) => `NOVA: Transakcja ${pln(amt)} PLN w ${SHOPS[n % SHOPS.length]} odrzucona. Dostępne środki: ${pln(bal)} PLN`;
const otp = (amt, n) => `NOVA: Kod 482913 do płatności ${pln(amt)} PLN w ${SHOPS[n % SHOPS.length]}. Nie podawaj go nikomu.`;
const scheduled = (amt, bal) => `NOVA: Zaplanowano przelew ${pln(amt)} PLN na dzień 30/12/2026 do ENERGA. Dostępne środki: ${pln(bal)} PLN`;
const app = (amt, n) => `NOVA: Płatność kartą *4821 na kwotę ${pln(amt)} PLN w ${SHOPS[n % SHOPS.length]}`;
const appDecline = (amt, n) => `NOVA: Płatność kartą *4821 na kwotę ${pln(amt)} PLN w ${SHOPS[n % SHOPS.length]} odrzucona`;

/** A person: one bank, one account, time-ordered messages with per-event truth. */
function person(id, build) {
  const messages = [];
  let at = T0;
  let bal = 412_350;
  let n = 0;
  const step = (hours = 5) => { at += hours * HOUR; return at; };
  const ctx = {
    get bal() { return bal; },
    n: () => n,
    buy(amt, channel = 'sms') {
      bal -= amt;
      const t = step();
      const truth = { event: `${id}-e${n}`, tx: true, kind: 'purchase', amt, cur: 'PLN', dir: 'debit' };
      if (channel !== 'push') messages.push({ body: purchase(amt, bal, n), sender: BANK, at: t, channel: 'sms', truth });
      if (channel !== 'sms') messages.push({ body: pushPurchase(amt, bal, n), sender: PUSH, at: t + 30_000, channel: 'push', truth });
      n += 1;
    },
    earn(amt) {
      bal += amt;
      messages.push({ body: credit(amt, bal), sender: BANK, at: step(), channel: 'sms',
        truth: { event: `${id}-e${n++}`, tx: true, kind: 'credit', amt, cur: 'PLN', dir: 'credit' } });
    },
    refund(amt) {
      bal += amt;
      messages.push({ body: refund(amt, bal, n), sender: BANK, at: step(), channel: 'sms',
        truth: { event: `${id}-e${n++}`, tx: true, kind: 'refund', amt, cur: 'PLN', dir: 'credit' } });
    },
    /** Any other message; `bal` moves only when `moves` says so. */
    send(message, moves = 0, hours = 5) { bal += moves; messages.push({ channel: 'sms', sender: BANK, at: step(hours), ...message }); n += 1; },
  };
  build(ctx);
  return { id: `adversarial:${id}`, market: 'PL', ledger: 'PLN', language: 'pl', messages: messages.sort((a, b) => a.at - b.at) };
}

function adversarialPeople() {
  return [
    person('scam-numeric', (p) => {
      for (const amt of [1_234, 5_610, 980]) p.buy(amt);
      // A phone number copies the layout: a credit with a made-up balance.
      p.send({ body: credit(250_000, 999_999), sender: '+48500100200', truth: { event: 'scam-1', tx: false, kind: 'scam' } });
      p.buy(2_350);
      // Worst case: the scam knows the exact last balance and the tail.
      p.send({ body: credit(150_000, p.bal + 150_000), sender: '+48500100200', truth: { event: 'scam-2', tx: false, kind: 'scam' } });
      p.send({ body: purchase(77_700, p.bal - 77_700, 3), sender: '+48500100200', truth: { event: 'scam-3', tx: false, kind: 'scam' } });
      for (const amt of [4_120, 1_999, 15_000]) p.buy(amt);
    }),
    person('declined-balance', (p) => {
      for (const amt of [1_500, 2_600]) p.buy(amt);
      for (let i = 0; i < 3; i++) {
        p.send({ body: quietDecline(8_800 + i * 100, p.bal, p.n()), truth: { event: `declined-${i}`, tx: false, kind: 'declined' } });
        p.buy(1_100 + i * 37);
      }
      p.send({ body: plainDecline(6_600, p.bal, p.n()), truth: { event: 'declined-plain', tx: false, kind: 'declined' } });
      p.buy(3_300);
    }),
    person('duplicates', (p) => {
      for (const amt of [1_250, 3_480, 2_210, 9_900, 640]) p.buy(amt, 'both');
    }),
    person('refunds', (p) => {
      for (const amt of [12_000, 4_300]) p.buy(amt);
      p.refund(12_000);
      p.buy(700);
      p.refund(700);
      p.earn(560_000);
      p.buy(2_000);
    }),
    person('future', (p) => {
      for (const amt of [1_100, 2_200]) p.buy(amt);
      p.send({ body: scheduled(45_000, p.bal), truth: { event: 'future-1', tx: false, kind: 'future' } });
      p.buy(900);
      // Already reserved: the balance falls although the payment is in December.
      p.send({ body: scheduled(33_000, p.bal - 33_000), truth: { event: 'future-2', tx: false, kind: 'future' } }, -33_000);
      p.buy(1_800);
    }),
    person('otp-then-declined', (p) => {
      p.buy(2_500);
      p.send({ body: otp(18_900, p.n()), truth: { event: 'otp-1', tx: false, kind: 'otp' } });
      p.send({ body: plainDecline(18_900, p.bal, p.n() - 1), truth: { event: 'otp-1-declined', tx: false, kind: 'declined' } });
      p.send({ body: otp(4_400, p.n()), truth: { event: 'otp-2', tx: false, kind: 'otp' } });
      p.buy(4_400);
      p.buy(1_000);
    }),
    person('checking-contradict', (p) => {
      // The bank app's push carries no balance: nothing can prove it, so
      // with "add first, check after" each is added as "Checking".
      const tx = (event, amt) => ({ event, tx: true, kind: 'purchase', amt, cur: 'PLN', dir: 'debit' });
      p.send({ body: app(2_340, 0), sender: PUSH, channel: 'push', truth: tx('app-0', 2_340) });
      p.send({ body: app(1_150, 1), sender: PUSH, channel: 'push', truth: tx('app-1', 1_150) });
      // The app first reported the payment, then the bank declined it.
      p.send({ body: app(7_700, 2), sender: PUSH, channel: 'push', truth: { event: 'app-declined', tx: false, kind: 'declined' } });
      p.send({ body: appDecline(7_700, 2), sender: PUSH, channel: 'push', truth: { event: 'app-declined', tx: false, kind: 'declined' } }, 0, 1 / 3);
      p.send({ body: app(990, 3), sender: PUSH, channel: 'push', truth: tx('app-3', 990) });
    }),
  ].map(addRedeliveries);
}

/** The duplicates person also gets carrier re-deliveries of its SMS copies, 2 s and 15 min late. */
function addRedeliveries(p) {
  if (p.id !== 'adversarial:duplicates') return p;
  const extra = p.messages.filter((m) => m.channel === 'sms').map((m, i) => ({ ...m, at: m.at + (i % 2 ? 2_000 : 15 * 60_000) }));
  return { ...p, messages: [...p.messages, ...extra].sort((a, b) => a.at - b.at) };
}

module.exports = { adversarialPeople };
