// rates.cjs : give a build realistic exchange rates, as a phone that has been online would hold (measuring only).
const PER_USD = { USD: 1, AED: 3.6725, SAR: 3.75, QAR: 3.64, KWD: 0.307, BHD: 0.376, OMR: 0.385, JOD: 0.709, EGP: 48, LBP: 89500, ILS: 3.5, TRY: 42, EUR: 0.86, GBP: 0.75, CHF: 0.8, SEK: 9.5, NOK: 10, DKK: 6.4, ISK: 122, PLN: 3.65, CZK: 21, HUF: 335, RON: 4.35, RSD: 100, UAH: 41.5, RUB: 80, KZT: 520, GEL: 2.7, AMD: 383, AZN: 1.7, UZS: 12100, BYN: 3.3, MDL: 17, ALL: 83, MKD: 53, BAM: 1.68, CAD: 1.39, AUD: 1.52, NZD: 1.73, FJD: 2.25, PGK: 4.2, JPY: 150, CNY: 7.12, HKD: 7.78, MOP: 8, TWD: 30.5, KRW: 1400, SGD: 1.29, MYR: 4.2, THB: 32.4, IDR: 16500, PHP: 58, VND: 26300, INR: 88, PKR: 281, BDT: 121.7, LKR: 302, NPR: 141, MMK: 2100, KHR: 4010, LAK: 21700, MNT: 3590, MVR: 15.4, BRL: 5.35, MXN: 18.4, ARS: 1400, CLP: 950, COP: 3900, PEN: 3.4, UYU: 40, PYG: 7100, BOB: 6.9, CRC: 505, DOP: 63, GTQ: 7.66, HNL: 26.2, NIO: 36.8, PAB: 1, JMD: 160, TTD: 6.78, BBD: 2, ZAR: 17.3, NGN: 1460, KES: 129, GHS: 11, TZS: 2450, UGX: 3480, RWF: 1450, ETB: 145, ZMW: 23, MAD: 9.1, TND: 2.92, DZD: 130, XOF: 565, XAF: 565, MUR: 45.5, BWP: 13.4, NAD: 17.3, MZN: 63.9, AOA: 917, IQD: 1310, YER: 1600, LYD: 5.4, SDG: 600, MWK: 1735, SZL: 17.3, LSL: 17.3 };
const quote = (base, target, date) => (PER_USD[base] && PER_USD[target] && base !== target ? { base, quote: target, rate: PER_USD[target] / PER_USD[base], date } : null);
const lookup = (base, target, date) => quote(String(base).toUpperCase(), String(target).toUpperCase(), date);
// Call before evaluate.cjs is loaded: it names its own lookup, which always answers null.
module.exports = (req) => {
  req('fx-rates').cachedReferenceQuote = lookup;
  const lap = req('launch-alert-parser'); const make = lap.createLaunchAlertSession;
  lap.createLaunchAlertSession = (options) => make({ ...options, fxLookup: lookup });
};
module.exports.quote = lookup;
// Whether a converted ledger amount is what the foreign amount is worth (a bank's own figure may differ by its margin).
const DIGITS = { BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0, RWF: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0, BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3 };
module.exports.worth = (got, gotCurrency, want, wantCurrency) => {
  const q = quote(wantCurrency, gotCurrency, '2026-10-12'); if (!q || !got || !want) return false;
  const value = (minor, currency) => minor / 10 ** (DIGITS[currency] ?? 2);
  const ratio = value(got, gotCurrency) / (value(want, wantCurrency) * q.rate);
  return ratio > 0.85 && ratio < 1.18;
};
