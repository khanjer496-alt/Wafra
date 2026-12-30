'use strict';
// What the widgets may and may not load a logo from, in one list for both
// platforms (WafraLogoAddress in Swift, WidgetLogoRules in Kotlin), so the two
// can't drift apart. Written to a file as "<verdict> <base64 of the value>",
// which main.swift and WidgetLogosCheck.kt read.
const fs = require('node:fs');

/** Every logo address the app can write into a snapshot: the whole reviewed catalogue and bank table. */
function writableLogoAddresses() {
  const real = require('../../universal-test/load-ts.cjs').createLoader();
  const { widgetBillLogo } = real('@/lib/widget-logo');
  const { setActiveCountry } = real('@/lib/country');
  const logos = [
    ...real('@/lib/verified-logo-identities').verifiedMerchantIdentities().map(({ aliases, countries }) => {
      setActiveCountry(countries?.[0] ?? 'AE');
      return widgetBillLogo({ title: aliases[0] });
    }),
    ...real('@/lib/markets').MARKETS.flatMap((market) => market.banks).map((bank) => widgetBillLogo({ title: 'Card', bankName: bank.name })),
  ];
  setActiveCountry(null);
  return [...new Set(logos.flatMap((logo) => [logo?.url, logo?.fallbackUrl]).filter(Boolean))];
}

const LOGO = 'https://cdn.brandfetch.io/domain/netflix.com/w/192/h/192/fallback/404?c=fixture';
const HOST = 'https://cdn.brandfetch.io/';

const CASES = {
  /** In the snapshot: taken exactly as written. */
  keep: [
    LOGO,
    'https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https%3A%2F%2Fnetflix.com&size=128',
    'https://is1-ssl.mzstatic.com/image/thumb/a/b.png/256x256bb.jpg',
    HOST + 'a'.repeat(512 - HOST.length),
  ],
  /** In the snapshot: no logo, so a letter. */
  refuse: [
    'http://cdn.brandfetch.io/domain/netflix.com',
    // Look-alike and neighbouring hosts.
    'https://cdn.brandfetch.io.evil.test/x', 'https://evil-cdn.brandfetch.io/x', 'https://brandfetch.io/x', 'https://api.brandfetch.io/x',
    'https://cdn.brandfetch.\u0456o/x', 'https://cdn.brandfetch.io./x', 'https://CDN.brandfetch.io/x',
    // The allowed host as a user name, a password, a port, a path or a query.
    'https://cdn.brandfetch.io@evil.test/x', 'https://cdn.brandfetch.io:x@evil.test/x', 'https://user:pw@cdn.brandfetch.io/x',
    'https://cdn.brandfetch.io:8443/x', 'https://cdn.brandfetch.io:443/x', 'https://cdn.brandfetch.io\\@evil.test/x',
    'https://cdn.brandfetch.io', 'https://cdn.brandfetch.io?x=/', 'https://evil.test/https://cdn.brandfetch.io/x',
    // Not a whole https address.
    '//cdn.brandfetch.io/x', 'https:cdn.brandfetch.io/x', 'https:///cdn.brandfetch.io/x', 'HTTPS://cdn.brandfetch.io/x',
    'file:///etc/hosts', 'data:image/png;base64,AAAA', 'netflix', '',
    // Spaces, line breaks and marks that reorder text.
    ` ${LOGO}`, `${LOGO}\nHost: evil.test`, 'https://cdn.brandfetch.io/a b', 'https://cdn.brandfetch.io/\u202Ex',
    HOST + 'a'.repeat(513 - HOST.length),
  ],
  /** A redirect here is followed. */
  follow: [LOGO, 'https://cdn.brandfetch.io/id/x/w/192/h/192/icon.webp', 'https://is1-ssl.mzstatic.com/image/b.jpg'],
  /** A redirect here is not. */
  stop: [
    'http://cdn.brandfetch.io/x', 'https://evil.test/x', 'https://cdn.brandfetch.io@evil.test/x', 'https://user@cdn.brandfetch.io/x',
    'https://cdn.brandfetch.io:8443/x', 'https://docs.brandfetch.com/logo-api/guidelines',
  ],
  /** The Referer: an https site and nothing more, so it can't carry a path or another header. */
  site: ['https://site.test/'],
  notSite: [
    'http://site.test/', 'https://site.test', 'https://site.test/privacy', 'https://site.test/?a=1', 'https://user@site.test/',
    'https://site.test:8443/', 'https://site.test/\r\nX-Evil: 1', 'https:///', 'site.test', '', `https://${'a'.repeat(200)}.test/`,
  ],
};

/** Writes every case, and every address the app can write as one to keep. */
function writeLogoAddresses(file) {
  const cases = { ...CASES, keep: [...writableLogoAddresses(), ...CASES.keep] };
  fs.writeFileSync(file, Object.entries(cases)
    .flatMap(([verdict, values]) => values.map((value) => `${verdict} ${Buffer.from(value, 'utf8').toString('base64')}`)).join('\n'));
}

module.exports = { writeLogoAddresses };
