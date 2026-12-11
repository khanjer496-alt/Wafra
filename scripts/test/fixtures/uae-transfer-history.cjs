'use strict';

/**
 * Four years of UAE bank alerts shaped like a real phone's history: a monthly
 * FAB salary, ENBD card purchases, ATM withdrawals, an ADCB credit card
 * repayment, an own-account move between two known FAB accounts, and many
 * unnamed instant transfers in and out (ENBD, FAB credits, HSBC TT payments,
 * FAB outward remittances). Grammar follows the synthetic bank formats the
 * other transfer suites use; every amount, account and date is invented.
 *
 * Returns parser input ([sender, body, receivedAtMs]) newest last, so a test
 * runs it through the shipping parser and importer exactly as a first history
 * import does.
 */
const DAY = 86_400_000;

function lcg(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const pad = (n) => String(n).padStart(2, '0');
const money = (fils) => (fils / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (fils) => (fils / 100).toFixed(2);
const dmy = (at, sep = '/') => { const d = new Date(at); return `${pad(d.getUTCDate())}${sep}${pad(d.getUTCMonth() + 1)}${sep}${d.getUTCFullYear()}`; };
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const hsbcDate = (at) => { const d = new Date(at); return `${pad(d.getUTCDate())}${MONTHS[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}`; };

/**
 * @param {number} newestAt the newest alert's clock (the day the history was imported)
 * @param {{ months?: number, transfersPerMonth?: number, seed?: number }} [options]
 */
function uaeTransferHistory(newestAt, { months = 48, transfersPerMonth = 50, seed = 11 } = {}) {
  const random = lcg(seed);
  const messages = [];
  const amount = (low, high, round = false) => {
    const fils = low + Math.floor(random() * (high - low));
    return round ? Math.round(fils / 10_000) * 10_000 || 10_000 : fils;
  };
  const start = newestAt - months * 30 * DAY;
  let balance = 2_500_000;
  for (let month = 0; month < months; month += 1) {
    const monthAt = start + month * 30 * DAY;
    const at = (day, minute = 0) => Math.min(newestAt, monthAt + day * DAY + 9 * 3_600_000 + minute * 60_000);
    const salary = 2_850_000;
    balance += salary;
    messages.push(['FAB', `Salary Credit\nAccount XXXX0002\nAED ${plain(salary)}\n${dmy(at(26))}\nBalance AED ${plain(balance)}`, at(26)]);
    const repayment = amount(150_000, 600_000);
    messages.push(['ADCB', `AED ${money(repayment)} debited from Acc XXX1122 towards Credit Card XXX2518 payment on ${dmy(at(5), '-')}. Avl.Bal is AED ${money(balance)}`, at(5)]);
    const own = amount(50_000, 300_000, true);
    messages.push(['FAB', `Dear Customer, your funds transfer request of AED ${plain(own)} from account XXXX1111 to account XXXX2222 has been processed on ${dmy(at(12))} 16:00. For more information please call 600525500.`, at(12, 1)]);
    messages.push(['FAB', `An amount of AED ${plain(own)} has been credited to your FAB account XXXX2222 on ${dmy(at(12))}. Your balance is AED ${plain(balance)}`, at(12, 2)]);
    for (let i = 0; i < 30; i += 1) {
      const fils = amount(1_500, 60_000);
      messages.push(['ENBD', `Purchase of AED ${money(fils)} with Credit Card ending 4844 at CARREFOUR, DUBAI. Avl Cr. Limit AED 14,671.30`, at(Math.floor(random() * 29), i)]);
    }
    for (let i = 0; i < 2; i += 1) {
      messages.push(['ENBD', `Cash withdrawal of AED ${plain(amount(1, 10, true) * 10)} was completed at ATM using card ending 6666.`, at(3 + i * 14, 30)]);
    }
    for (let i = 0; i < transfersPerMonth; i += 1) {
      const when = at(Math.floor(random() * 29), 100 + i);
      const fils = amount(5_000, 800_000, random() < 0.4);
      const roll = random();
      if (roll < 0.35) {
        balance += fils;
        messages.push(['ENBD', `Dear Customer, AED ${money(fils)} has been credited to your account 202XXX55XXX02 towards instant transfer. The available balance is AED ${money(balance)}.`, when]);
      } else if (roll < 0.55) {
        balance += fils;
        messages.push(['FAB', `An amount of AED ${plain(fils)} has been credited to your FAB account XXXX2222 on ${dmy(when)}. Your balance is AED ${plain(balance)}`, when]);
      } else if (roll < 0.8) {
        balance -= fils;
        messages.push(['ENBD', `Dear Customer, AED ${money(fils)} has been debited from your account 095XXX11XXX01 towards instant transfer. The available balance is AED ${money(balance)}.`, when]);
      } else if (roll < 0.92) {
        balance -= fils;
        messages.push(['HSBC', `From HSBC: ${hsbcDate(when)} TT Payment to XXXXXX7788 for AED ${money(fils)} has been processed.`, when]);
      } else {
        balance -= fils;
        messages.push(['FAB', `Outward Remittance\nDebit\nAccount XXXX1111\nAED ${plain(fils)}\nDate ${dmy(when)}\nBalance AED ${plain(balance)}`, when]);
      }
    }
  }
  return messages.sort((a, b) => a[2] - b[2]);
}

module.exports = { uaeTransferHistory, DAY };
