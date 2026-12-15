# Wafra merchant and bank artwork policy (1.0.2)

No third-party merchant or bank artwork ships inside Wafra, on iOS, Android,
web or widgets. This keeps the 1.0 trademark position: Wafra does not
redistribute brand marks it has no documented right to bundle.

Merchant and bank logos are on by default on iPhone and Android, with no
prompt, opt-in or Settings switch. Only a saved local-only preference turns
them off. This replaces the Home choice and Settings switch in Android 435
and iOS 201.

Every merchant and bank gets a logo attempt. A name that matches the
reviewed catalogue on the phone uses its reviewed artwork with no search.
For eligible unmatched card purchases, business bills, subscriptions and
banks, a cleaned merchant or bank name (never an amount, card or account
number, or message text) goes to Brandfetch Search, then, for a merchant
with no confident match, to Apple's App Store search. Images come from
Brandfetch, Google's site-icon service or Apple's image CDN. These services
can see the name or brand requested and the network address. Search results
stay in session memory only.

Images use normal expo-image caching. A failed or stalled primary with
a reviewed alternate switches to that alternate. An unknown brand or
unavailable image shows initials. Widgets use initials only.

Removed in 1.0 and not restored: the 112 bundled PNGs, the Metro require map
and the widget copies. `sources.json` remains as historical provenance only;
it is not imported into the shipped app and does not establish
redistribution rights.

Retained app artwork: Wafra's own logo/mark in `src/components/wafra-logo.tsx`,
`assets/wafra.icon/`, `assets/images/icon.png` and the splash/adaptive app icon
assets. Generic UI/category/calendar symbols remain; these are not merchant marks.

Regression checks: `node scripts/test/merchant-logos.test.js`,
`node --test scripts/test/repair/store-artwork.test.cjs
scripts/test/repair/logo-avatar-privacy.test.cjs
scripts/test/repair/logo-erase.test.cjs`, the resolver suites
(`merchant-logo-resolver`, `bank-logo-resolver`) and
`scripts/e2e/e2e-merchant-logos.mjs` (production web export, Brandfetch stubbed).
