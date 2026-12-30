/**
 * Definitions that live in two places and must agree.
 *
 * The bug that keeps shipping in this app has one shape: two things that have
 * to match, with nothing checking that they do. A route name and a route
 * file. A healing rule in the store and the same rule in heal.ts. Three
 * capture channels and one fingerprint. Each was in sync when it was written
 * and each drifted silently, because the compiler cannot see across the gap
 * between a string and the thing it names.
 *
 * Every pair below is IN SYNC right now. That is exactly why they belong
 * here: this is the file that notices the day one of them stops being.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) {
    pass += 1;
    console.log(`✓ ${name}`);
  } else {
    fail += 1;
    console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const ROOT = path.join(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
// Settings is two screens since the redesign: the main list and Data and help
// (exports, backup, erase). Every Settings contract reads both together.
const settingsSurface = () => read('src/app/settings.tsx') + '\n' + read('src/app/settings-data.tsx');
// Pro is one checkout surface since design language E: the screen, the
// checkout it shares verbatim with the in-context Pro sheet, and the shared
// plan radios. Every Pro contract reads the three together.
const proSurface = () => ['src/app/pro.tsx', 'src/hooks/use-pro-checkout.ts', 'src/components/pro/pro-plan-options.tsx']
  .map(read).join('\n');
/**
 * Source with its comments removed.
 *
 * For the assertions below that mean "this identifier is not USED here". A
 * regex over raw source cannot tell a call from the sentence explaining why
 * there is no call, so an accurate comment turns those assertions red — which
 * has already happened once in this file, and the fix that suggests itself is
 * to delete the comment.
 */
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
const quoted = (s) => [...s.matchAll(/'([^']+)'/g)].map((m) => m[1]);

/* ── Icons: every name has a native symbol and a portable shape ─── */
{
  const src = read('src/components/ui/icon.tsx');
  const declared = quoted(read('src/components/ui/icon.types.ts').match(/export type IconName =([\s\S]*?);/)[1]);
  const drawn = new Set([...src.matchAll(/name === '([^']+)'/g)].map((m) => m[1]));
  const mappingBody = src.match(
    /const SF_SYMBOLS: Record<IconName, SFSymbol> = \{([\s\S]*?)\n\};/,
  )?.[1] ?? '';
  const mapped = new Set(
    [...mappingBody.matchAll(/(?:^|,)\s*(?:'([^']+)'|([A-Za-z][\w]*))\s*:/gm)]
      .map((m) => m[1] ?? m[2]),
  );
  const undrawn = declared.filter((name) => !drawn.has(name));
  const unmapped = declared.filter((name) => !mapped.has(name));
  const undeclared = [...drawn].filter((name) => !declared.includes(name));
  ok('every icon name has an SVG fallback', undrawn.length === 0, undrawn.join(' | '));
  ok('every icon name has an iOS symbol', unmapped.length === 0, unmapped.join(' | '));
  ok('every icon shape has a name', undeclared.length === 0, undeclared.join(' | '));
  ok('the native symbol keeps the portable SVG fallback',
    /const fallback = <SvgIcon/.test(src) && /fallback=\{fallback\}/.test(src));
  ok('the phone icon uses the minimum-iOS-safe iphone symbol',
    /(?:^|,)\s*phone\s*:\s*'iphone'/m.test(mappingBody));
  ok('the receipt icon uses the minimum-iOS-safe doc.text symbol',
    /(?:^|,)\s*receipt\s*:\s*'doc\.text'/m.test(mappingBody));
}

/* ── Categories: the type, the table, and the glyph each one asks for ── */
{
  const declared = quoted(read('src/lib/types.ts').match(/export type CategoryId =([\s\S]*?);/)[1]);
  const table = read('src/lib/categories.ts');
  const rows = [...table.matchAll(/\{ id: '([^']+)'[^}]*icon: '([^']+)'/g)];
  const listed = rows.map((r) => r[1]);
  const missing = declared.filter((c) => !listed.includes(c));
  const extra = listed.filter((c) => !declared.includes(c));
  ok('every category has a label and an icon', missing.length === 0, missing.join(' | '));
  ok('every category row is a real category', extra.length === 0, extra.join(' | '));

  const iconSrc = read('src/components/ui/icon.types.ts');
  const icons = new Set(quoted(iconSrc.match(/export type IconName =([\s\S]*?);/)[1]));
  const noGlyph = rows.filter((r) => !icons.has(r[2])).map((r) => `${r[0].slice(0, 20)}→${r[2]}`);
  ok('every category icon exists', noGlyph.length === 0, noGlyph.join(' | '));
}

/* ── Translations: both languages, and nothing looked up that is absent ─ */
{
  const i18n = read('src/lib/i18n.ts');
  const entries = [...i18n.matchAll(/^ {2}([a-zA-Z0-9_]+): \{([\s\S]*?)\},?$/gm)];
  ok('the string table was read', entries.length > 50, `${entries.length}`);

  const noAr = entries.filter((e) => !/\bar:/.test(e[2])).map((e) => e[1]);
  const noEn = entries.filter((e) => !/\ben:/.test(e[2])).map((e) => e[1]);
  ok('every string has Arabic', noAr.length === 0, noAr.slice(0, 5).join(' | '));
  ok('every string has English', noEn.length === 0, noEn.slice(0, 5).join(' | '));

  // t('x') resolves at runtime — a typo is a blank label, not a build error.
  //
  // tf() is checked by the same rule and for the same reason. It was left out
  // of the first version of this scan, which meant the sentences carrying a
  // NUMBER — the ones assembled from fragments, the exact case tf() exists to
  // fix — were the only ones a typo could slip through.
  const defined = new Set(entries.map((e) => e[1]));
  const used = new Set();
  for (const file of sources('src')) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bt\('([a-zA-Z0-9_]+)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/\btf\('([a-zA-Z0-9_]+)'/g)) used.add(m[1]);
  }
  const missing = [...used].filter((k) => !defined.has(k));
  ok('every string the app asks for exists', missing.length === 0, missing.join(' | '));
}

/* ── The Kotlin banner's strings ──────────────────────────────────────── */
//
// These cannot come from the app's own table: the code that needs them runs
// in a broadcast receiver with no JavaScript engine. So they are a second
// string table, kept in step by hand — which is precisely the situation this
// file exists for. A missing key is a build failure on Android and a missing
// Arabic key is an English banner for an Arabic user.
{
  const names = (p) => [...read(p).matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
  const base = 'modules/sms-reader/android/src/main/res';
  const en = names(`${base}/values/strings.xml`);
  const ar = names(`${base}/values-ar/strings.xml`);
  ok('the banner has strings', en.length > 0);
  ok('every banner string is translated', en.every((k) => ar.includes(k)),
    en.filter((k) => !ar.includes(k)).join(' | '));
  ok('no orphan Arabic banner string', ar.every((k) => en.includes(k)),
    ar.filter((k) => !en.includes(k)).join(' | '));

  const kt = read('modules/sms-reader/android/src/main/java/expo/modules/smsreader/InstantAlert.kt');
  const used = [...new Set([...kt.matchAll(/R\.string\.([a-z_]+)/g)].map((m) => m[1]))];
  const missing = used.filter((k) => !en.includes(k));
  ok('every string the banner asks for is defined', missing.length === 0, missing.join(' | '));
}

/* ── The native modules: what Kotlin exposes vs what TypeScript expects ─ */
//
// requireOptionalNativeModule returns undefined rather than throwing, and the
// interface is a promise TypeScript takes on trust. A renamed Kotlin function
// is a silently missing feature, not a crash — which is how the SMS capture
// buffer could have quietly stopped draining with nothing to show for it.
{
  for (const [dir, moduleName] of [['sms-reader', 'SmsReader'], ['notification-reader', 'NotificationReader']]) {
    const kt = ktSources(`modules/${dir}/android/src/main/java`);
    const declaredName = kt.match(/Name\("([^"]+)"\)/)?.[1];
    const exposed = new Set([...kt.matchAll(/(?:Async)?Function\("([a-zA-Z]+)"/g)].map((m) => m[1]));
    // Expo NativeModule supplies addListener for explicitly declared events;
    // it is not a hand-written Function in the module's Kotlin definition.
    if (/Events\(/.test(kt)) exposed.add('addListener');
    const ts = read(`modules/${dir}/index.ts`);
    const jsName = ts.match(/requireOptionalNativeModule<[^>]+>\('([^']+)'\)/)?.[1];
    const expects = [...ts.matchAll(/^ {2}([a-zA-Z]+)\??\(/gm)].map((m) => m[1]);
    const absent = expects.filter((f) => !exposed.has(f));
    ok(`${dir}: the module name matches`, declaredName === moduleName && jsName === moduleName,
      `kotlin=${declaredName} js=${jsName}`);
    ok(`${dir}: every function TypeScript calls exists in Kotlin`, absent.length === 0, absent.join(' | '));
  }
}

/* ── SMS delivery privacy: no second raw-message archive ─────────────── */
{
  const receiver = code(read(
    'modules/sms-reader/android/src/main/java/expo/modules/smsreader/SmsDeliveryReceiver.kt',
  ));
  const nativeModule = code(read(
    'modules/sms-reader/android/src/main/java/expo/modules/smsreader/SmsReaderModule.kt',
  ));
  const scanner = code(read('src/lib/auto-import.ts'));
  const settings = code(settingsSurface());
  ok('SMS delivery never writes a second raw-message buffer',
    !receiver.includes('putString(') && !receiver.includes('JSONObject(') &&
      receiver.includes('SensitiveMessageFilter.shouldReject(body)') &&
      receiver.includes('InstantAlert.post(context, address, body)'));
  ok('upgrades and erase synchronously purge the retired plaintext SMS buffer',
    nativeModule.includes('OnCreate {') &&
      nativeModule.includes('AsyncFunction("clearCaptured")') &&
      nativeModule.includes('.edit().clear().commit()') &&
      nativeModule.includes('InstantAlert.clear(context)') &&
      read('modules/sms-reader/android/src/main/java/expo/modules/smsreader/InstantAlert.kt')
        .includes('cancelAll()'));
  const smsOnCreate = nativeModule.slice(nativeModule.indexOf('OnCreate {'),
    nativeModule.indexOf('Function("getStartupCleanupDiagnostics")'));
  ok('a failed legacy SMS cleanup never crashes startup and is recorded for diagnostics',
    smsOnCreate.length > 0 && !smsOnCreate.includes('throw') &&
      smsOnCreate.includes('legacyDeliveryBufferCleanupPending = try') &&
      smsOnCreate.includes('staleCorpusCleanupPending = try') &&
      smsOnCreate.includes('return@OnCreate') &&
      /AsyncFunction\("getReceived"\)[\s\S]*?if \(!clearLegacyDeliveryBuffer\(context\)\) \{\s*throw/.test(nativeModule));
  ok('history and optional live SMS have separate permission requests',
    /requestSmsPermission\([\s\S]*PermissionsAndroid\.request\(PermissionsAndroid\.PERMISSIONS\.READ_SMS\)/
      .test(scanner) &&
      /requestSmsDeliveryPermission\([\s\S]*PermissionsAndroid\.PERMISSIONS\.RECEIVE_SMS/
        .test(scanner) &&
      /toggleInstantAlerts[\s\S]*requestSmsDeliveryPermission\(t, smsSelected\)/.test(settings));
  ok('restricted SMS access is an error, never a successful empty inbox',
    nativeModule.includes('checkSelfPermission(Manifest.permission.READ_SMS)') &&
      nativeModule.includes('SMS inbox query returned no cursor') &&
      nativeModule.includes('catch (error: SecurityException)') &&
      !/catch \([^)]*SecurityException[^)]*\) \{\s*\}/.test(nativeModule));
}

/* ── Bank-app notifications: encrypted queue and durable acknowledgement ─ */
{
  const store = code(read(
    'modules/notification-reader/android/src/main/java/expo/modules/notificationreader/NotificationCaptureStore.kt',
  ));
  const service = code(read(
    'modules/notification-reader/android/src/main/java/expo/modules/notificationreader/BankNotificationListenerService.kt',
  ));
  const nativeModule = code(read(
    'modules/notification-reader/android/src/main/java/expo/modules/notificationreader/NotificationReaderModule.kt',
  ));
  const nativePackages = read(
    'modules/notification-reader/android/src/main/java/expo/modules/notificationreader/TrustedBankNotificationPackages.kt',
  );
  const jsPackages = read('src/lib/trusted-bank-notification-packages.ts');
  const scanner = code(read('src/lib/auto-import.ts'));
  ok('a moneyRejected verdict records whether a currency word, a digit, and a text field were present',
    service.includes('recordAdmission("moneyRejected"') &&
      service.includes('private val MONEY_CURRENCY_WORD_RE') &&
      service.includes('recordAdmission("mrCurrencyWord"') &&
      service.includes('recordAdmission("mrDigit"') &&
      service.includes('recordAdmission("mrNoTextField"'));
  ok('notification bodies are sealed with AndroidKeyStore AES-GCM before persistence',
    store.includes('AndroidKeyStore') && store.includes('AES/GCM/NoPadding') &&
      store.includes('.put("ct"') && !service.includes('getSharedPreferences('));
  ok('notification candidates are bounded and expire from the encrypted queue',
    store.includes('MAX_ROWS = 500') && store.includes('RETENTION_MS = 7L * 24 * 60 * 60 * 1000') &&
      service.includes('MAX_TITLE_CHARS = 512') && service.includes('MAX_TEXT_CHARS = 4096'));
  const kotlinPackageIds = [...nativePackages.matchAll(/"([A-Za-z0-9_.]+)" to "[A-Z]{2}"/g)]
    .map((match) => match[1]).sort();
  const jsPackageIds = [...jsPackages.matchAll(/'([A-Za-z0-9_.]+)': '[A-Z]{2}'/g)]
    .map((match) => match[1]).sort();
  ok('notification intake requires Play provenance while curated packages remain strongest issuer evidence',
    kotlinPackageIds.length >= 10 && JSON.stringify(kotlinPackageIds) === JSON.stringify(jsPackageIds) &&
      nativePackages.includes('installingPackageName') && nativePackages.includes('com.android.vending') &&
      !nativePackages.includes('ApplicationInfo.CATEGORY_FINANCE') &&
      nativePackages.includes('SOURCE_FINANCIAL_CANDIDATE') &&
      service.includes('TrustedBankNotificationPackages.sourceClass(this, sbn.packageName, body)') &&
      service.includes('SensitiveNotificationFilter.shouldReject(body)') &&
      scanner.includes('trustedBankNotificationMarket(n.pkg)'));
  const notificationGradle = read('modules/notification-reader/android/build.gradle');
  ok('normal Android builds expose bank capture while local consent and OS access still gate collection',
    nativePackages.includes('CAPTURE_ENABLED = BuildConfig.WAFRA_ANDROID_NOTIFICATION_CAPTURE_ENABLED') &&
      notificationGradle.includes("buildConfigField 'boolean', 'WAFRA_ANDROID_NOTIFICATION_CAPTURE_ENABLED', 'true'") &&
      jsPackages.includes('nativeAvailable === true') &&
      !jsPackages.includes('EXPO_PUBLIC_WAFRA_ANDROID_NOTIFICATION_CAPTURE_BETA') &&
      service.includes('NotificationCapturePolicy.isEnabled(this)') &&
      service.indexOf('NotificationCapturePolicy.isEnabled(this)') < service.indexOf('NotificationCaptureStore.append(') &&
      nativeModule.includes('AsyncFunction("setCaptureEnabled")') &&
      scanner.includes('isBankNotificationCaptureAvailable(notificationReader?.isAvailable?.() === true)') &&
      nativeModule.includes('Function("isAvailable")'));
  const promotion = code(read('src/lib/review-promotion.ts'));
  const stateTypes = code(read('src/lib/types.ts'));
  ok('strong installed bank identity can auto-import on first sight while ambiguous apps still require review',
    scanner.includes("sourceClass === 'financial-candidate' && learnedPackages.has(n.pkg)") &&
      scanner.includes("financeAppSender(n.appLabel ?? '')") &&
      scanner.includes("sourceClass === 'trusted-bank' || sourceClass === 'play-finance' || learned") &&
      scanner.includes("const launchRead = confirmed ? null : trustedMarket === 'AE' || trustedMarket === 'SA'") &&
      scanner.includes("shouldReviewParsedIncome(p) || !autoAuthorized") &&
      scanner.includes("p && autoAuthorized && !reviewed") &&
      scanner.includes("sender = trustedBankNotificationSender(n.pkg) ?? walletTap ?? verifiedSender") &&
      nativeModule.includes('"appLabel" to TrustedBankNotificationPackages.applicationLabel(context, row.pkg)') &&
      promotion.includes("item.sourceClass === 'financial-candidate'") &&
      promotion.includes('learnedNotificationPackage') &&
      stateTypes.includes('trustedNotificationPackages: string[]'));
  ok('notification erase prevents old shade rows from being swept back in',
    store.includes('CLEARED_THROUGH') && store.includes('.putLong(CLEARED_THROUGH, clearedThrough)') &&
      store.includes('if (ts <= prefs.getLong(CLEARED_THROUGH, 0L)) return'));
  ok('a transient KeyStore failure never compacts the ciphertext queue',
    store.indexOf('val secretKey = key()') < store.indexOf('for (index in 0 until envelopes.length())') &&
      store.includes('catch (_: AEADBadTagException)') &&
      !/private fun decrypt[\s\S]*?catch \(_: Exception\)/.test(store));
  const notificationOnCreate = nativeModule.slice(nativeModule.indexOf('OnCreate {'),
    nativeModule.indexOf('OnDestroy {'));
  ok('a failed legacy notification erase never crashes startup but still gates the queue',
    !notificationOnCreate.includes('throw') &&
      notificationOnCreate.includes('NotificationCaptureStore.purgeLegacyPlaintextAtStartup(context)') &&
      /fun purgeLegacyPlaintextAtStartup[\s\S]*?catch \(_: Exception\)[\s\S]*?legacyCleanupPending = true/.test(store) &&
      nativeModule.includes('"legacyCleanupPending" to NotificationCaptureStore.legacyCleanupPending') &&
      (store.match(/^    purgeLegacyPlaintext\(context\)$/gm) || []).length >= 5);
  ok('the old plaintext notification preference is erased instead of migrated',
    store.includes('LEGACY_PREFS') && store.includes('legacy.edit().clear().commit()') &&
      store.includes('Legacy notification queue could not be erased') &&
      nativeModule.includes('OnCreate {') &&
      nativeModule.includes('NotificationCaptureStore.purgeLegacyPlaintextAtStartup(context)'));
  ok('notification capture exposes separate read, acknowledge and erase operations',
    nativeModule.includes('AsyncFunction("getCaptured")') &&
      nativeModule.includes('AsyncFunction("ackCaptured")') &&
      nativeModule.includes('AsyncFunction("clearCaptured")'));
  // ACK ordering, partial admission and failed durability execute against the
  // shipping scanner/executor in repair/capture-review-admission.test.cjs.
}

/* ── One definition of spending ───────────────────────────────────────── */
//
// This was written at least four ways across six files, and one of them left
// out the type check entirely. They agreed by luck. Now they agree because
// there is only one of them, and this is what says so.
{
  const offenders = [];
  for (const file of sources('src')) {
    const rel = path.relative(ROOT, file);
    if (rel.includes('lib/ledger.ts') || rel.includes('lib/heal.ts')) continue;
    // The importer builds rows rather than totalling them, and the card
    // sheets deliberately look for the inbound leg of a transfer.
    if (rel.includes('auto-import.ts') || rel.includes('lib/cards.ts')) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/type !== 'expense' \|\| \w+\.isTransfer/g)) {
      offenders.push(`${rel}: ${m[0]}`);
    }
  }
  ok('nothing re-defines spending by hand', offenders.length === 0, offenders.join(' | '));

  const ledger = read('src/lib/ledger.ts');
  for (const fn of ['isSpending', 'isIncome', 'liveAccountIds', 'isInboundTransfer']) {
    ok(`ledger exports ${fn}`, ledger.includes(`export function ${fn}`));
  }

  // Running totals of money are the other half of the same rule.
  //
  // Two of them added income by hand — net worth over time, and net worth on
  // a date — and both skipped only the FLAGGED side of a transfer. The bank
  // words the arriving side like ordinary income, so it carries no flag, and
  // moving your own money between your own accounts raised your net worth by
  // the amount you moved. Any new running total has to consult
  // internalTransferIds too, or it will make the same money out of nothing.
  const totalling = [];
  for (const file of sources('src')) {
    const rel = path.relative(ROOT, file);
    if (rel.includes('lib/ledger.ts')) continue;
    // An account BALANCE is the one place both legs genuinely belong: money
    // really did leave one account and arrive in the other.
    if (rel.includes('lib/balances.ts')) continue;
    const text = fs.readFileSync(file, 'utf8');
    // Two shapes, because only the first was being looked for and the
    // Transactions screen used the second — so its header, its day headings
    // and its "transfers not counted" line all added up an own-account move
    // as income while a test said every total was safe.
    const shapes = [
      // A bare `=` is also how code chooses an opposite direction, e.g.
      // `const opposite = row.type === 'income' ? ...`, which is not a money
      // accumulator. This guard is specifically about running totals.
      /[+-]=\s*\w+\.type === 'income' \?/g,
      /\w+\.type === 'expense' \? -\w+\.amountFils : \w+\.amountFils/g,
    ];
    for (const m of shapes.flatMap((re) => [...text.matchAll(re)])) {
      const near = text.slice(Math.max(0, text.indexOf(m[0]) - 600), text.indexOf(m[0]));
      if (!/internalTransferIds|internal\.has/.test(near)) totalling.push(`${rel}: ${m[0].trim()}`);
    }
  }
  ok('every running money total knows about internal transfers',
    totalling.length === 0, totalling.join(' | '));
}

function sources(dir) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const full = path.join(ROOT, dir, entry.name);
    if (entry.isDirectory()) out.push(...sources(path.join(dir, entry.name)));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function ktSources(dir) {
  let text = '';
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (entry.isDirectory()) text += ktSources(path.join(dir, entry.name));
    else if (entry.name.endsWith('.kt')) text += fs.readFileSync(path.join(ROOT, dir, entry.name), 'utf8');
  }
  return text;
}


/* ── the paywall ──────────────────────────────────────────────────────
 *
 * The screen that sells the product, so its mistakes are the expensive kind.
 * All three of these were live: a sentence assembled from English fragments
 * that stayed English in Arabic, a discount claim that disagreed with the
 * prices beside it. Founder access is isolated to explicitly enabled native
 * test builds and never changes the store receipt. */
{
  const pro = proSurface();

  ok('the paywall gives away no free unlock',
    !/onLongPress/.test(pro) && !/setPro\(next\)/.test(pro));

  const settings = settingsSurface();
  ok('Settings founder access cannot forge a store entitlement or reach production',
    !/\bsetPro\b/.test(settings) &&
      /isFounderUnlockBuild\(\)/.test(settings) &&
      /await unlockFounderPro\(\)/.test(settings));

  const storeMetadata = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'docs/store-metadata.json'), 'utf8'),
  );
  const googleBenefits = Object.values(storeMetadata.googlePlay.subscriptionLocalizations)
    .flatMap((product) => Object.values(product))
    .flatMap((localization) => localization.benefits);
  const subscriptionCopy = [
    ...Object.values(storeMetadata.apple.subscriptionLocalizations)
      .flatMap((product) => Object.values(product))
      .map((localization) => localization.description),
    ...Object.values(storeMetadata.googlePlay.subscriptionLocalizations)
      .flatMap((product) => Object.values(product))
      .flatMap((localization) => [localization.description, ...localization.benefits]),
  ].join('\n');
  const releaseGuide = fs.readFileSync(path.join(ROOT, 'docs/play-release.md'), 'utf8');
  const listingCopy = [
    ...Object.values(storeMetadata.apple.locales).map((locale) => locale.description),
    ...Object.values(storeMetadata.googlePlay.listings).map((listing) => listing.fullDescription),
  ].join('\n');
  ok('free recovery and salary-day months are not sold as Pro benefits',
    !/feat(?:Backup|SalaryMonths)/.test(pro) &&
      googleBenefits.length > 0 &&
      googleBenefits.every((benefit) =>
        benefit === 'Automatic capture' || benefit === 'الالتقاط التلقائي') &&
      !/backup|salary-day|نسخ احتياطي|الراتب/i.test(subscriptionCopy) &&
      /backup\/restore remain free/.test(listingCopy) &&
      /backup\/restore keep working without Pro/.test(releaseGuide));

  ok('the native Pro screen owns checkout and never presents the remote paywall',
    /billing\.purchasePro\(/.test(pro) &&
      /fetchProOffers\(\)/.test(pro) &&
      /useWafraBilling/.test(pro) &&
      /subscriptionManagementUrl/.test(pro) &&
      !/presentProPaywall/.test(pro) &&
      !/loadStorePrices|PRO_REFERENCE_PRICE_STRINGS|PRO_PRICES/.test(pro));
  ok('every price on the native screen is the string the storefront returned',
    /offer\.priceString/.test(pro) &&
      /t\('priceUnavailable'\)/.test(pro) &&
      !/PRO_PRICES|formatAED|\bfils\b/.test(pro) &&
      /localizedPrice/.test(read('src/lib/purchases.ts')) &&
      !/localizedPrice\s*\?\?\s*['"`]/.test(read('src/lib/purchases.ts')));
  ok('an unconfigured Superwall build explains itself instead of disabling both actions',
    /const checkoutReady = sellable && billing\.available && billing\.configured/.test(pro) &&
      !/disabled=\{billingAction !== null \|\| !checkoutReady\}/.test(pro));
  ok('the purchase contract keeps store subscription management reachable',
    /manageSubscription/.test(pro) && /subscriptionManagementUrl/.test(pro));

  // No English sentence built inline: every user-visible string goes through
  // t() or tf(), so Arabic gets Arabic.
  const inlineSentence = /[`'"][A-Z][a-z]+ [a-z]+ [a-z]+ [a-z]+[^`'"]*[`'"]/g;
  const suspects = (pro.match(inlineSentence) || []).filter(
    (m) => !/accessibilityLabel|Alert\.alert|^['"`]Wafra/.test(m),
  );
  ok('the paywall builds no English sentence inline', suspects.length === 0, suspects.slice(0, 3));

  ok('the plan rows show storefront prices without popularity or saving claims',
    /offer\.priceString/.test(read('src/components/pro/pro-plan-options.tsx')) &&
      /offer\.priceString/.test(read('src/components/onboarding/e-paywall.tsx')) &&
      !/proMostPopular|proSavePercent|proYearlyPerWeek/.test(
        read('src/components/pro/pro-plan-options.tsx') + read('src/components/onboarding/e-paywall.tsx')));
  ok('no hard-coded saving survives in the copy',
    !/\d+ months free|[Ss]ave \d+\s?%/.test(fs.readFileSync(path.join(ROOT, 'src/lib/i18n.ts'), 'utf8')));

  const store = fs.readFileSync(path.join(ROOT, 'src/lib/store.tsx'), 'utf8');
  ok('an editable ledger backup cannot grant Pro or restart the trial',
    /pro: _pro,[\s\S]{0,120}trialStartTs: _trial/.test(store) &&
      /const current = authoritativeState\.current;[\s\S]{0,180}pro: current\.pro,[\s\S]{0,180}trialStartTs: current\.trialStartTs/.test(store));
}


/* ── every user-visible sentence is translated ────────────────────────
 *
 * The app auto-switches to Arabic on Arabic devices and flips to RTL, and
 * Settings was still answering in English — while several of the strings it
 * hardcoded already HAD translations sitting two lines apart in i18n.ts,
 * unused. This counts English sentences written straight into a screen. */
{
  const stray = [];
  for (const file of sources('src/app').concat(sources('src/components'))) {
    const rel = path.relative(ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    let inComment = false;
    for (const line of text.split('\n')) {
      // Prose inside a block comment is prose ABOUT the code, not copy. Only
      // the opening line starts with a slash, so the state has to be tracked.
      if (/\/\*/.test(line)) inComment = true;
      const wasComment = inComment;
      if (/\*\//.test(line)) inComment = false;
      if (wasComment) continue;
      // Comments, imports, styles and accessibility labels are not copy.
      if (/^\s*(\/\/|\*|import|export type)/.test(line)) continue;
      if (/accessibilityLabel|testID|placeholder=\{`|fontFamily|require\(/.test(line)) continue;
      // Three or more words starting with a capital, in a quoted literal...
      const quoted = line.match(/['"`][A-Z][a-z]+(?: [a-z]+){2,}[^'"`]*['"`]/);
      if (quoted && !/\bt\(|\btf\(/.test(line)) stray.push(`${rel}: ${quoted[0].slice(0, 52)}`);
      // ...and the same thing written straight into JSX as a text child,
      // which is how the onboarding copy escaped the first version of this
      // check — the screen a new user reads before any other.
      const child = line.match(/^\s{6,}[A-Z][a-z]+(?: [a-z,]+){3,}[.,]?\s*$/);
      if (child && !/\bt\(|\btf\(|^\s*[/*]/.test(line)) {
        stray.push(`${rel}: ${line.trim().slice(0, 52)}`);
      }
    }
  }
  ok('no screen writes an English sentence of its own', stray.length === 0,
    stray.slice(0, 6));
}


/* ── no translated string is frozen at import time ────────────────────
 *
 * t() reads a module-level `lang` that is set during hydrate. A t() call
 * evaluated while the file is being IMPORTED therefore runs before the
 * language is known, keeps the default forever, and never re-renders — the
 * onboarding bullet points were a module-level array doing exactly this, so
 * an Arabic phone was greeted in English on the first screen a user sees. */
{
  const frozen = [];
  for (const file of sources('src')) {
    const rel = path.relative(ROOT, file);
    if (rel.includes('lib/i18n.ts')) continue;
    let depth = 0;
    let inComment = false;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (/\/\*/.test(line)) inComment = true;
      const wasComment = inComment;
      if (/\*\//.test(line)) inComment = false;
      const code = line.replace(/\/\/.*$/, '');
      if (!wasComment && depth === 0 && /\btf?\((?!\?)/.test(code)) {
        frozen.push(`${rel}: ${line.trim().slice(0, 46)}`);
      }
      depth += (code.match(/[{([]/g) || []).length - (code.match(/[})\]]/g) || []).length;
      if (depth < 0) depth = 0;
    }
  }
  ok('no translated string is evaluated at import time', frozen.length === 0,
    frozen.slice(0, 4));
}


/* ── billing / Superwall ────────────────────────────────────────────── */
{
  const src = read('src/lib/purchases.ts');
  const sdk = read('src/lib/billing.ts');
  const provider = read('src/components/superwall-billing-provider.native.tsx');
  const remoteOnboarding = read('src/components/superwall-onboarding.native.tsx');
  const layout = read('src/components/app-root-layout.tsx');
  const pkg = JSON.parse(read('package.json'));

  ok('the entitlement id is named once and exported',
    /export const ENTITLEMENT_ID = 'pro'/.test(src) &&
      (src.match(/'pro'/g) || []).length === 1);
  ok('Superwall owns the native purchase stack',
    pkg.dependencies?.['expo-superwall'] && !pkg.dependencies?.['react-native-purchases']);
  ok('the root is wrapped in the Superwall billing provider',
    /SuperwallBillingProvider/.test(layout));
  ok('native Wafra onboarding owns first run while Superwall stays mounted for billing',
  /SuperwallOnboarding/.test(layout) &&
    /<OnboardingGate>\{children\}<\/OnboardingGate>/.test(remoteOnboarding) &&
    !/presentOnboardingFlow/.test(remoteOnboarding));
  ok('the provider uses public platform keys and named placements',
    /EXPO_PUBLIC_SUPERWALL_IOS_API_KEY/.test(provider) &&
      /EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY/.test(provider) &&
      /pro_upgrade/.test(provider) && /onboarding: 'onboarding'/.test(provider));
  ok('the remote handoff validates every personalization value and is durable',
    /wafra_onboarding_handoff/.test(provider) &&
      /\['spending', 'bills', 'cashflow', 'overview'\]/.test(provider) &&
      /\['none', 'bank-apps', 'spreadsheet', 'finance-app'\]/.test(provider) &&
      /'control'/.test(provider) && /'spend-intentionally'/.test(provider) &&
      /'stay-ahead'/.test(provider) && /'build-buffer'/.test(provider) &&
      /stage: 'remote-handoff'/.test(provider) && /await ensureDurable\(\)/.test(provider));
  ok('the local first name is never sent to Superwall',
    !/userName|setUserAttributes/.test(provider) &&
      /eventTrackingBehavior: 'none'/.test(provider) &&
      // The ONE allowed placement param is the app language ("en" | "ar").
      (provider.match(/params:/g) ?? []).length === 2 &&
      (provider.match(/params: \{ language: placementLanguage \}/g) ?? []).length === 2 &&
      /const placementLanguage: 'en' \| 'ar' = state\.language === 'ar' \? 'ar' : 'en';/.test(provider));
  ok('unknown storefront state preserves the cached Pro flag',
    /status\.status === 'UNKNOWN'\) return null/.test(sdk) &&
      /if \(!snapshot\) return/.test(provider));
  ok('resolved entitlements are re-checked and mirrored on launch/foreground',
    /entitlementSnapshot\(\s*subscriptionStatus,\s*customerInfo,/.test(provider) &&
      /AppState\.addEventListener\('change'/.test(provider) &&
      /await getCustomerInfo\(\)/.test(provider) &&
      /setPro\(stamped\.active\)/.test(provider));
  ok('foreground refresh never synthesizes inactive from an empty entitlement fetch',
    !/const resolved: SubscriptionStatus = entitlements\.active/.test(
      provider.match(/const refresh = useCallback[\s\S]*?\n  \}, \[[^\]]*\]\);/)?.[0] ?? '',
    ));
  ok('store snapshots carry a bounded or exact expiration into native capture',
    /expirationDateMs: number \| null/.test(sdk) &&
      /STORE_CAPTURE_FALLBACK_LEASE_MS/.test(sdk) &&
      /setIosStoreCaptureEntitlementLease/.test(sdk) &&
      /syncStoreCaptureEntitlement/.test(provider));
  ok('restore has three answers and refreshes the pro entitlement',
    /Promise<boolean \| null>/.test(provider) &&
      /restored\.result === 'failed'\) return null/.test(provider) &&
      /return active/.test(provider));
  const releaseCheck = read('scripts/lib/release-readiness.mjs');
  ok('the release gate requires both Superwall public keys',
    /EXPO_PUBLIC_SUPERWALL_IOS_API_KEY/.test(releaseCheck) &&
      /EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY/.test(releaseCheck));
  ok('no RevenueCat client dependency remains',
    !/react-native-purchases/.test(read('package.json')) &&
      !/revenueCat(?:Android|Ios)Key/.test(read('app.json')));

  const { PRO_SKUS, PRO_REFERENCE_PRICE_STRINGS } = require('./build/purchases');
  ok('both plans have a product id and an explicit USD preview reference',
    Object.keys(PRO_SKUS).every(
      (k) => PRO_SKUS[k] && /^US\$/.test(PRO_REFERENCE_PRICE_STRINGS[k]),
    ),
    { PRO_SKUS, PRO_REFERENCE_PRICE_STRINGS });
  ok('the setup doc names the same product ids and Superwall placement',
    Object.values(PRO_SKUS).every((sku) => read('docs/billing.md').includes(sku)) &&
      read('docs/billing.md').includes('pro_upgrade'));
}

/* ── private ledger persistence ───────────────────────────────────────
 *
 * A finance app can look private while quietly storing its whole ledger in
 * plaintext. These source/config contracts keep the native persistence path,
 * migration order and native build configuration aligned. Runtime encryption
 * is verified again in native build QA with PRAGMA cipher_version. */
{
  const config = JSON.parse(read('app.json')).expo;
  const sqlite = config.plugins.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-sqlite',
  );
  ok('native SQLite is built with SQLCipher', sqlite?.[1]?.useSQLCipher === true);
  ok('Android does not cloud-backup the encrypted database', config.android?.allowBackup === false);

  const accessedApis = config.ios?.privacyManifests?.NSPrivacyAccessedAPITypes ?? [];
  // App-private settings/files, App Group widget snapshots, and the parser
  // deadline use first-party APIs; SDK manifests do not replace our declaration.
  const expectedApiReasons = {
    NSPrivacyAccessedAPICategoryUserDefaults: ['1C8F.1', 'CA92.1'],
    NSPrivacyAccessedAPICategorySystemBootTime: ['35F9.1'],
    NSPrivacyAccessedAPICategoryFileTimestamp: ['C617.1'],
  };
  ok('first-party required-reason APIs declare app settings, files, App Group and timer use',
    accessedApis.length === Object.keys(expectedApiReasons).length &&
      JSON.stringify(Object.fromEntries(accessedApis.map((entry) =>
        [entry.NSPrivacyAccessedAPIType, [...entry.NSPrivacyAccessedAPITypeReasons].sort()])
        .sort(([a], [b]) => a.localeCompare(b)))) ===
      JSON.stringify(Object.fromEntries(Object.entries(expectedApiReasons)
        .sort(([a], [b]) => a.localeCompare(b)))));

  const widgetPrivacy = read('targets/widget/PrivacyInfo.xcprivacy');
  ok('the widget executable has its own App Group defaults reason',
    /<key>NSPrivacyAccessedAPIType<\/key>\s*<string>NSPrivacyAccessedAPICategoryUserDefaults<\/string>/.test(widgetPrivacy) &&
      /<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>\s*<string>1C8F\.1<\/string>\s*<\/array>/.test(widgetPrivacy) &&
      /<key>NSPrivacyTracking<\/key>\s*<false\s*\/>/.test(widgetPrivacy));

  const collectedData = config.ios?.privacyManifests?.NSPrivacyCollectedDataTypes ?? [];
  const collectedTypes = new Set(collectedData.map((entry) => entry.NSPrivacyCollectedDataType));
  // Matches docs/store-compliance/app-privacy-answers.md and the CEO's 13–14 Nov
  // decisions. Emails or Text Messages is excluded only after legacy /v1/ingest
  // is disabled: that server-side submission gate remains mandatory.
  const AF = 'NSPrivacyCollectedDataTypePurposeAppFunctionality';
  const AN = 'NSPrivacyCollectedDataTypePurposeAnalytics';
  const expectedPurposes = {
    NSPrivacyCollectedDataTypePurchaseHistory: [AF, AN].sort(),
    NSPrivacyCollectedDataTypeDeviceID: [AF, AN].sort(),
    NSPrivacyCollectedDataTypeUserID: [AF, AN].sort(),
    NSPrivacyCollectedDataTypeCrashData: [AF],
    NSPrivacyCollectedDataTypeOtherDiagnosticData: [AF, AN].sort(),
    NSPrivacyCollectedDataTypeProductInteraction: [AF, AN].sort(),
    NSPrivacyCollectedDataTypeCoarseLocation: [AF, AN].sort(),
    NSPrivacyCollectedDataTypeOtherFinancialInfo: [AF],
    NSPrivacyCollectedDataTypeCustomerSupport: [AF],
    NSPrivacyCollectedDataTypeOtherUserContent: [AF],
  };
  const expectedCollectedTypes = Object.keys(expectedPurposes);
  ok('the iOS config declares exactly the approved data types with no tracking',
    collectedData.length === expectedCollectedTypes.length &&
      !collectedTypes.has('NSPrivacyCollectedDataTypeEmailsOrTextMessages') &&
      config.ios?.privacyManifests?.NSPrivacyTracking === false &&
      expectedCollectedTypes.every((type) => collectedTypes.has(type)) &&
      collectedData.every((entry) =>
        entry.NSPrivacyCollectedDataTypeTracking === false));
  ok('pseudonymous data is linked, with only unlinked customer support excepted',
    collectedData.every((entry) => entry.NSPrivacyCollectedDataTypeLinked ===
      (entry.NSPrivacyCollectedDataType !== 'NSPrivacyCollectedDataTypeCustomerSupport')));
  ok('each declared data type carries exactly its approved purposes',
    JSON.stringify(Object.fromEntries(collectedData.map((entry) =>
      [entry.NSPrivacyCollectedDataType, [...entry.NSPrivacyCollectedDataTypePurposes].sort()]).sort(([a], [b]) => a.localeCompare(b)))) ===
    JSON.stringify(Object.fromEntries(Object.entries(expectedPurposes).sort(([a], [b]) => a.localeCompare(b)))));
  const purchaseHistory = collectedData.find((entry) =>
    entry.NSPrivacyCollectedDataType === 'NSPrivacyCollectedDataTypePurchaseHistory');
  ok('Superwall purchase history declares both entitlement and analytics use',
    purchaseHistory?.NSPrivacyCollectedDataTypePurposes?.includes(
      'NSPrivacyCollectedDataTypePurposeAnalytics',
    ));

  const storage = read('src/lib/state-storage.native.ts');
  const store = read('src/lib/store.tsx');
  const persistence = read('src/lib/ledger-persistence.ts');
  ok('the database key is generated on-device and kept device-only',
    /getRandomBytesAsync\(32\)/.test(storage) &&
      /WHEN_UNLOCKED_THIS_DEVICE_ONLY/.test(storage));
  ok('SQLCipher receives its key before the ledger table is touched',
    storage.indexOf('PRAGMA key') < storage.indexOf('CREATE TABLE'));
  ok('the active store persists through the encrypted adapter',
    /storage: stateStorage/.test(store) &&
      /storage\.multiSet/.test(persistence) &&
      /storage\.multiGet/.test(persistence) &&
      !/AsyncStorage\./.test(store));
  ok('plaintext legacy data is removed only after encrypted migration succeeds',
    storage.indexOf('await encryptedStorage.multiSet(present)') <
      storage.indexOf('await AsyncStorage.multiRemove(keys)'));
}

/* ── Private Mode is a data path, not a label ───────────────────────── */
{
  const types = read('src/lib/types.ts');
  const store = read('src/lib/store.tsx');
  const ledgerImport = read('src/lib/ledger-import.ts');
  const capture = read('src/lib/capture.ts');
  const settings = settingsSurface();
  const copy = read('src/lib/i18n.ts');

  ok('Private Mode is persisted as part of app state', /privateMode: boolean/.test(types));
  ok('Private Mode strips retained and newly imported raw text',
    /transactions: action\.enabled\s*\? state\.transactions\.map\(withoutCaptureText\)/.test(store) &&
      /function withoutCaptureText[\s\S]*?const \{ raw, \.\.\.clean \} = tx;[\s\S]*?return clean;/.test(read('src/lib/dedupe.ts')) &&
      /raw: state\.privateMode \? undefined : transaction\.raw/.test(ledgerImport) &&
      /materializeImportBatch\(input, base, makeId\)/.test(store));
  ok('capture opt-out is durable and stops every source before it can read messages',
    /captureOptOut: boolean/.test(types) &&
      capture.indexOf('if (state.captureOptOut') <
        capture.indexOf('if (isSmsScanningAvailable())') &&
      capture.indexOf('if (state.captureOptOut') <
        capture.indexOf("if (isRelayPlatform())"));
  ok('erasing data preserves capture opt-out while automatic enable clears it explicitly',
    /captureOptOut: state\.captureOptOut/.test(store) &&
      /setCaptureOptOut\(false\)/.test(settings));
  ok('Private Mode blocks the non-local relay without disabling local Android parsing',
    /state\.privateMode && isRelayPlatform\(\)/.test(capture));
  ok('the saved local-only preference can resume only through explicit review',
    /reviewLegacyPrivacyPreference[\s\S]*setConfirmation\([\s\S]*onConfirm:[\s\S]*setPrivateMode\(false\)/.test(settings) &&
      /state\.privateMode && <Block>[\s\S]*onPress=\{reviewLegacyPrivacyPreference\}/.test(settings) &&
      !/togglePrivateMode|setPrivateMode\(true\)/.test(settings));
  ok('privacy copy names both local platform paths and protected retention',
    /Android SMS alerts are processed on this phone/.test(copy) &&
      /local iPhone capture never uploads SMS content/.test(copy) &&
      /short-lived encrypted list on this phone/.test(copy) &&
      /Automatic capture works with your saved preferences/.test(copy));
}

/* ── relay acknowledgement follows encrypted durability ─────────────── */
{
  const store = read('src/lib/store.tsx');
  ok('an import exposes an encrypted-write durability promise',
    /interface ImportReceipt[\s\S]*durable: Promise<void>/.test(store) &&
      /const next = dispatch\(action\)/.test(store) &&
      /persist\(next\)/.test(store));
  // Actual setup/routine persistence failures and ACK ordering are exercised
  // in relay.test.js and repair/capture-review-admission.test.cjs. Source
  // spelling cannot prove async durability or selective acknowledgement.

}

/* ── iOS relay wakes the app without carrying financial data ───────── */
{
  const config = JSON.parse(read('app.json')).expo;
  const notifications = config.plugins.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-notifications',
  );
  const background = read('src/lib/background-relay.ts');
  const executor = read('src/lib/capture-executor.ts');
  const capture = read('src/lib/capture.ts');
  const relay = read('src/lib/relay.ts');
  const home = read('src/hooks/use-auto-import.ts');
  const onboarding = read('src/components/onboarding-gate.tsx');
  const layout = read('src/components/app-root-layout.tsx');
  const worker = read('server/src/push.ts');
  const wake = worker.match(/function wakePayload[\s\S]*?return \{([\s\S]*?)\n  \};/)?.[1] || '';

  ok('iOS build enables background remote notifications',
    notifications?.[1]?.enableBackgroundRemoteNotifications === true);
  ok('the notification task is defined at module scope and loaded early',
    /TaskManager\.defineTask/.test(background) &&
      /import '@\/lib\/background-relay'/.test(layout));
  ok('the wake contains no financial or visible notification fields',
    /kind: 'wafra\.sync'/.test(wake) &&
      /_contentAvailable: true/.test(wake) &&
      !/\btitle:|\bbody:|merchant|amountFils/.test(wake));
  ok('Android notification permission is requested only from an explicit user action',
    /onPress:\s*\(\) => void \(async \(\) => \{[\s\S]{0,420}requestNotificationPermission\(\)/.test(home) &&
      /const startScan = async \(\) => \{[\s\S]{0,1800}requestVisibleNotificationPermission\(\)/.test(onboarding) &&
      /const finishNotificationChoice = async[\s\S]{0,650}requestVisibleNotificationPermission\(\)/.test(onboarding) &&
      (home.match(/requestNotificationPermission\(\)/g) ?? []).length === 1 &&
      (onboarding.match(/requestVisibleNotificationPermission\(\)/g) ?? []).length === 2,
    'cold launch may offer an Enable action, but it must not open Android permission UI until the user taps it');
  ok('headless sync writes SQLCipher before relay acknowledgement',
    executor.indexOf('await background.stage(queued.parsed)') <
      executor.indexOf(
        'await dependencies.acknowledge(cfg, acknowledge)',
        executor.indexOf('const executeBackground'),
      ));

  ok('only a parsed Messages-automation delivery records proof after durable storage',
    executor.indexOf('await background.stage(queued.parsed)') <
      executor.indexOf('await background.recordAutomationProof(cfg, marker)') &&
      /row\.captureSource === 'shortcut'[\s\S]{0,240}row\.captureAutomation\?\.kind === 'message'[\s\S]{0,240}sourceDeviceId === cfg\.deviceId[\s\S]{0,240}generation === cfg\.automationGeneration/.test(executor));
  ok('email, PDF, and manual Shortcut delivery cannot impersonate Message automation',
    /row\.captureSource === 'shortcut'[\s\S]{0,240}row\.captureAutomation\?\.kind === 'message'/.test(executor) &&
      /row\.captureSource !== 'shortcut'/.test(relay) &&
      /candidate\.sourceDeviceId/.test(relay) &&
      /AUTOMATION_GENERATION_RE\.test\(candidate\.generation\)/.test(relay));
  ok('a synthetic relay probe cannot make Home claim local automation is ready',
    /AUTOMATION_PROOF_KEY/.test(relay) &&
      !/getRelayAutomationProof|isRelayAutomationProofCurrent/.test(home) &&
      /setupProofVersion/.test(home) && /firstCapturedAt/.test(home));
  ok('locked background credentials use the sync-only bearer',
    /BackgroundRelayConfig = Pick<[\s\S]*'syncToken'[\s\S]*>;/.test(read('src/lib/relay.ts')) &&
      !/BackgroundRelayConfig = Pick<[\s\S]*'adminToken'[\s\S]*>;/.test(read('src/lib/relay.ts')));
  ok('the durable local inbox is cleared only by the UI import commit',
    /commit: async \(\) => \{[\s\S]*clearStagedRows\(staged\.snapshot\)/.test(
      read('src/lib/capture.ts')));
  ok('erase intent survives restart and prevents staged rows re-entering the ledger',
    /BACKGROUND_RELAY_ERASE_PENDING_KEY/.test(background) &&
      /getItem\(BACKGROUND_RELAY_ERASE_PENDING_KEY\)/.test(capture) &&
      /return \{ rows: \[\], snapshot: null \}/.test(capture));
}

/* ── a revoked device is told, not shown a status that is false ──────── */
//
// The vault owner removes this phone from another device. Nothing tells this
// phone: the relay deletes the row that authenticates it and the only symptom
// is a 401 on the next /v1/sync. relay.ts threw a non-retryable error for it
// and NOTHING consumed that error, so the Keychain kept a 'verified' config
// and its automation-proof marker, Home went on printing "Shortcut connected ·
// syncing silently" over a pipe that answered 401 to everything, and there was
// no route back to pairing from inside the app. Each assertion below is one
// link in that chain.
{
  const relay = read('src/lib/relay.ts');
  const hook = read('src/hooks/use-auto-import.ts');
  const capture = read('src/lib/capture.ts');
  const home = read('src/screens/journal-home-screen.tsx');

  ok('a 401 from sync records the refusal rather than only throwing',
    /res\.status === 401/.test(relay) && /markRelayRevoked\(cfg\.syncToken\)/.test(relay));
  // Stamped, not erased. A 401 is also what a captive portal or an
  // authenticating proxy answers, and the X25519 private key is the only thing
  // that can open a row still sealed in the queue while the admin token is the
  // only thing that can delete this device server-side. Neither survives being
  // destroyed on a guess.
  ok('the refusal is a marker, never a deletion of the keys it would need back',
    !/res\.status === 401[\s\S]{0,600}deleteRelayCredentials\(\)/.test(relay) &&
      /revokedAt: at/.test(relay));
  // Both keychain items, or the headless wake goes on re-authenticating
  // against a device the relay has already deleted, on every push, forever.
  ok('a stamped credential reads as "no pairing" on both keychain surfaces',
    /revokedAt\(cfg\) !== null && !includeRevoked/.test(relay) &&
      /return decodeStoredRelayConfig\(raw\);/.test(relay) &&
      /if \(revokedAt\(cfg\) !== null\) return null;/.test(relay));
  ok('relay revocation cannot replace truthful local capture state',
    !/\| 'revoked'|revokedAt\s*\?\s*'revoked'/.test(hook) &&
      /getCaptureStatus/.test(hook) && /setupProofVersion/.test(hook));
  ok('and Home never turns a healthy local queue off because the relay was revoked',
    !/status === 'revoked'|captureIosRevoked/.test(code(home)) &&
      /first-alert-captured/.test(home));
  // A revocation discovered by the scan itself is the same outcome one tick
  // later, and it must not surface as an exception on an interactive refresh.
  // Every other sync failure still has to propagate: swallowing an offline
  // sync into "you are not set up" walks a working user into the wizard.
  ok('a revocation found mid-scan degrades to needs-setup rather than throwing',
    /isRelayRevokedError\(error\)/.test(capture) && /throw error;/.test(capture));
}

/* ── only the setup screen may acknowledge a setup probe ─────────────── */
//
// syncRelay() reports a probe's queue id in BOTH `ids` and `testIds`. It does
// have to be acknowledged eventually — but only by /ios-setup, which is the
// screen polling for it. Any other collector that acks the whole `ids` array
// eats the proof, and because the tabs shell mounts useAutoImport(true) UNDERNEATH
// the setup flow, that is not an unlucky interleaving, it is the ordinary one: the
// user leaves Wafra to run the Shortcut, comes back, the AppState 'active'
// scan fires, and step 3 times out on a phone that is configured correctly.
// The "Try again" it offers resends a byte-identical probe, which the relay's
// replay receipt suppresses AND whose expiry every retry refreshes, so the
// remedy extends the outage.
//
// background-relay.ts got this right on its own; capture.ts and
// supplement-imports.tsx did not, and neither failed any test. This is the
// behavior is exercised across executor intents in relay.test.js; these
// checks retain the screen/adapter boundary assertions.
{
  // Probe ownership across every executor intent is covered in relay.test.js.
  const capture = read('src/lib/capture.ts');
  const background = read('src/lib/background-relay.ts');
  const supplemental = read('src/components/supplement-imports.tsx');

  ok('the foreground collector still reserves setup probe ids internally',
    /new Set\(testIds\)/.test(capture) &&
      /ids\.filter\(\(id\) => !reserved\.has\(id\)\)/.test(capture));
  ok('background and supplemental adapters no longer receive queue ids',
    !/\backRelay\b/.test(background) && !/\backRelay\b/.test(supplemental) &&
      /execute\('background'\)/.test(background) && /execute\('supplemental'\)/.test(supplemental));
  ok('supplemental connect cannot replace an unread existing Shortcut identity',
    /useState\(true\)/.test(supplemental) &&
      /if \(loadingConfig \|\| busy !== null\) return/.test(supplemental) &&
      supplemental.indexOf('const existing = await getRelayConfig()') <
        supplemental.indexOf('const connected = await pairDevice(DEFAULT_RELAY_URL)'));

}

/* ── the staging queue is cleared by snapshot, never by key ──────────── */
//
// The queue has two writers that do not take turns. A foreground import reads
// the staged rows, puts a review screen in front of the user, and commits
// minutes later; a push wake in that gap appends rows AND acknowledges them to
// the relay, so the server no longer holds them. An unconditional delete of
// the key at commit time then loses those rows from both sides at once — the
// only shape of bug in this pipe that costs a transaction outright instead of
// costing a re-sync.
{
  const capture = read('src/lib/capture.ts');
  const background = read('src/lib/background-relay.ts');
  const storage = read('src/lib/background-relay-storage.ts');
  const native = read('src/lib/background-relay-storage.native.ts');
  const queueKey = (src) => src.match(/'wafra\/[\w/.-]+'/)?.[0];

  ok('the reader and the writer name the same staging key',
    queueKey(capture) !== undefined && queueKey(capture) === queueKey(background),
    `${queueKey(capture)} vs ${queueKey(background)}`);
  ok('the snapshot is read before the rows are parsed, never after',
    capture.indexOf('backgroundRelayStorage.getItem(') <
      capture.indexOf('await readBackgroundRelayRows()'));
  // The prose below still names clearBackgroundRelayRows to say why it must
  // not be used here, so this checks the import and the call, not the word.
  ok('the import commit clears only the snapshot it read',
    /removeItemIfUnchanged\(STAGED_ROWS_KEY, snapshot\)/.test(capture) &&
      !/import \{[^}]*\bclearBackgroundRelayRows\b/.test(capture) &&
      !/\bclearBackgroundRelayRows\(/.test(capture));
  ok('both storage backends implement the conditional delete',
    /removeItemIfUnchanged\(key: string, expected: string \| null\)/.test(storage) &&
      /removeItemIfUnchanged\(key: string, expected: string \| null\)/.test(native));
  ok('the shipping backend compares and deletes in one statement',
    /DELETE FROM \$\{TABLE\} WHERE key = \? AND value = \?/.test(native));
  ok('an empty read owns nothing and deletes nothing',
    /if \(expected === null\) return false;/.test(storage) &&
      /if \(expected === null\) return false;/.test(native));
}

/* iOS Message automation forwards sender identity. */
{
  const setup = read('src/app/ios-setup.tsx');
  const setupWorkflow = read('src/lib/ios-capture-setup.ts');
  const copy = read('src/lib/i18n.ts');
  const automationGuide = read('src/components/ios-message-setup/automation-guide.tsx');
  const shortcutSpec = read('docs/superpowers/specs/2026-08-25-ios-local-capture-design.md');
  const releaseCheck = read('scripts/lib/release-readiness.mjs');
  const updateCheck = read('scripts/check-update-config.mjs');
  const historySetup = read('src/lib/ios-history-setup.ts');
  const testflight = read('.github/workflows/ios-testflight.yml');

  ok('iOS setup shows the exact local Shortcut action with complete Received Message input',
    /<AutomationGuide/.test(setup) &&
      automationGuide.includes("'iosMessageGuideRunShortcut'") &&
      /shortcutName = IOS_LOCAL_CAPTURE_SHORTCUT_NAME/.test(automationGuide) &&
      /tf\(step, \{ shortcut: shortcutName \}\)/.test(automationGuide) &&
      /iosMessageGuideRunShortcut:\s*\{ en: 'Pick \{shortcut\} from the list \(not New Blank Automation\)\. Tap Done if it appears\.'/.test(copy) &&
      /iosMessageGuideImmediate:\s*\{ en: 'Choose Run Immediately, turn off Notify When Run if shown, then Next'/.test(copy) &&
      /complete \*\*Received Message\*\*/.test(shortcutSpec));
  ok('the installed Shortcut uses Message input and a separate no-input setup proof',
    /accepts only Messages/.test(shortcutSpec) &&
      /run with no input invokes the native setup-proof action/.test(shortcutSpec));
  ok('iOS setup explains the space trigger, personal texts, queue deletion and Review retention',
    /default automation leaves Sender empty/.test(copy) &&
      /passes new messages containing a space, including personal texts/.test(copy) &&
      !/Apple requires a bank sender you select|alerts only from bank senders you select/.test(copy) &&
      /protected list on this iPhone/.test(copy) &&
      /Once a result is saved, the original is deleted from the list/.test(copy) &&
      /Review can keep its text and sender for up to 30 days/.test(copy) &&
      /Unprocessed messages expire after 30 days and are removed the next time Wafra checks for messages/.test(copy) &&
      /uploads no Message data/.test(copy));
  ok('local setup has no relay proof, test-limit, or captured-merchant state',
    !/(?:captured \|\| captureOn|iosTestLimit|refresh-proof|relay)/.test(
      `${setup}\n${setupWorkflow}`) &&
      /isCaptureTimestamp\(status\.firstCapturedAt\)/.test(setupWorkflow) &&
      /requiredProofVersion = 1/.test(setupWorkflow) &&
      /status\.setupProofVersion === requiredProofVersion/.test(setupWorkflow));
  const shortcutCallback = code(setupWorkflow.match(
    /case 'shortcut-callback':([\s\S]*?)case 'go-to-stage':/,
  )?.[1] ?? '').replace(/\s+/g, ' ').trim();
  ok('callbacks and foreground returns refresh native status without forging proof',
    /AppState\.addEventListener\('change'/.test(setup) &&
      /next !== 'active'\) return;[\s\S]{0,160}send\(\{ type: 'refresh-status' \}\)/.test(setup) &&
      /isIosCaptureAttemptId\(attemptId\)/.test(setup) &&
      /send\(\{ type: 'shortcut-callback', result, attemptId \}\)/.test(setup) &&
      /const check = pendingShortcutCheck; if \(!check \|\| !isIosCaptureAttemptId\(intent\.attemptId\) \|\| check\.attemptId !== intent\.attemptId \|\| check\.generation !== operationGeneration\) return; pendingShortcutCheck = null; await refreshStatus\(false\); if \(disposed \|\| check\.generation !== operationGeneration\) return;/.test(shortcutCallback) &&
      /publish\(\{ shortcutCallback: \{ result: intent\.result, attemptId: check\.attemptId \} \}\)/.test(shortcutCallback) &&
      /intent\.result === 'error' && model\.failure !== 'load'/.test(shortcutCallback) &&
      /publish\(\{ failure: 'shortcut-run' \}\)/.test(shortcutCallback) &&
      /const status = await native\.getCaptureStatus\(\);/.test(setupWorkflow) &&
      /resolveIosSetupReadiness\(status, native\.getMessageShortcutURL \? 3 : 1\)/.test(setupWorkflow) &&
      !/setCaptureEnabled|(?:readiness|setupProofVersion|setupProofAt|firstCapturedAt)\s*(?::|=(?!=))/.test(shortcutCallback));
  ok('local setup exposes no clipboard, setup-code, token, or credential clearing path',
    !/\b(?:Clipboard|setupCode|tokenPreview|sensitiveCopyPending|writeClipboard|credential)\b/.test(
      `${setup}\n${setupWorkflow}`));
  ok('the Message-object and setup instructions have first-class Arabic copy',
    /iosMessageGuideRunShortcut:\s*\{ en: '[^']*', ar: 'اختر \{shortcut\} من القائمة \(وليس أتمتة جديدة فارغة\)\. اضغط «تم» إن ظهر\.'/.test(copy) &&
      /iosMessageGuideImmediate:\s*\{ en: '[^']*', ar: 'اختر تشغيل فوراً، وأوقف الإشعار عند التشغيل إن ظهر، ثم اضغط التالي'/.test(copy) &&
      /الإدخال: «الرسالة المستلمة» \(وليس «المحتوى» فقط\)/.test(copy) &&
      /iosLocalAutomationAdded:[\s\S]{0,80}ar: 'فعّلتها'/.test(copy) &&
      /جهات الاتصال فقط/.test(copy) &&
      /معرّفات رسائل البنوك ليست جهات اتصال/.test(copy) &&
      /تحتوي على مسافة، بما فيها الرسائل الشخصية/.test(copy) &&
      /قائمة محمية على هذا الآيفون/.test(copy) &&
      /بعد حفظ النتيجة تُحذف الرسالة من القائمة/.test(copy) &&
      /في المراجعة حتى 30 يوماً/.test(copy));
  ok('the next production build rejects every exact retired Capture Shortcut snapshot',
    /03d2ab22a33f4fef9d503142575a70fb/.test(releaseCheck) &&
    /85bd1e080e5849b591049eccffb9a3a1/.test(releaseCheck) &&
      /broken-capture-shortcut/.test(releaseCheck) &&
      /scripts\/check-release-config\.mjs/.test(testflight));
  ok('runtime, build, and OTA gates all reject the superseded History Shortcut',
    /cc85a21db99a4e4698c1a498de670199/.test(releaseCheck) &&
      /cc85a21db99a4e4698c1a498de670199/.test(updateCheck) &&
      /cc85a21db99a4e4698c1a498de670199/.test(historySetup) &&
      /retired-history-shortcut/.test(releaseCheck) &&
      /retired History artifact/.test(updateCheck) &&
      /normalizeIosHistoryShortcutUrl/.test(historySetup));
  const otaEnv = {
    ...process.env,
    EXPO_PUBLIC_WAFRA_FOUNDER_UNLOCK: '0',
    EXPO_PUBLIC_WAFRA_PARSER_RESEARCH: '0',
    EXPO_PUBLIC_WAFRA_SMS_CORPUS_EXPORT: '0',
    WAFRA_SMS_CORPUS_EXPORT: '0',
    EXPO_PUBLIC_WAFRA_RELAY_URL: 'https://wafra-relay.khanjer496.workers.dev',
    EXPO_PUBLIC_WAFRA_SHORTCUT_SETUP_CHECK_VERSION: '1',
    EXPO_PUBLIC_SUPERWALL_IOS_API_KEY: 'contract-test-ios-public-key',
    EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY: 'contract-test-android-public-key',
  };
  const otaStatus = (captureUrl, historyUrl) => spawnSync(
    process.execPath,
    ['scripts/check-update-config.mjs', '--environment', 'production'],
    {
      cwd: ROOT,
      env: {
        ...otaEnv,
        EXPO_PUBLIC_WAFRA_SHORTCUT_URL: captureUrl,
        ...(historyUrl === undefined ? {} : { EXPO_PUBLIC_WAFRA_HISTORY_SHORTCUT_URL: historyUrl }),
      },
      encoding: 'utf8',
    },
  ).status;
  const captureUrl = 'https://www.icloud.com/shortcuts/9a85d5f8b44d416181a76e68fcdf569d';
  const historyUrl = 'https://www.icloud.com/shortcuts/e0ba137df950416e8c8cba8528287d95';
  ok('OTA accepts distinct canonical current Shortcut artifacts',
    otaStatus(captureUrl, historyUrl) === 0);
  ok('OTA accepts no History link: the app installs its bundled History Shortcut',
    otaStatus(captureUrl, undefined) === 0);
  /* An update is bundled from the hosted environment, not from eas.json. One
   * published without a billing key could not sell or restore Pro. */
  const otaWithout = (name, value) => {
    const env = { ...otaEnv, EXPO_PUBLIC_WAFRA_SHORTCUT_URL: captureUrl };
    if (value === undefined) delete env[name]; else env[name] = value;
    return spawnSync(process.execPath, ['scripts/check-update-config.mjs', '--environment', 'production'],
      { cwd: ROOT, env, encoding: 'utf8' });
  };
  for (const name of ['EXPO_PUBLIC_SUPERWALL_IOS_API_KEY', 'EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY']) {
    const missing = otaWithout(name, undefined);
    ok(`OTA refuses a hosted environment with no ${name}`,
      missing.status !== 0 && missing.stderr.includes(name) && /cannot sell or restore Wafra Pro/.test(missing.stderr));
    ok(`OTA refuses a placeholder ${name}`, otaWithout(name, 'YOUR_SUPERWALL_KEY_HERE').status !== 0);
    ok(`OTA refuses a blank ${name}`, otaWithout(name, '   ').status !== 0);
  }
  ok('OTA refuses a hosted environment that would drop the setup connection test',
    otaWithout('EXPO_PUBLIC_WAFRA_SHORTCUT_SETUP_CHECK_VERSION', undefined).status !== 0 &&
      otaWithout('EXPO_PUBLIC_WAFRA_SHORTCUT_SETUP_CHECK_VERSION', '0').status !== 0);
  ok('OTA rejects a History link into the private repository',
    otaStatus(
      captureUrl,
      'https://github.com/khanjer496-alt/Wafra/releases/download/ios-history-v6-20260919/Wafra-History-v6.signed.shortcut',
    ) !== 0);
  ok('OTA rejects a Shortcut URL with an explicit port that runtime refuses',
    otaStatus(
      'https://www.icloud.com:8443/shortcuts/9a85d5f8b44d416181a76e68fcdf569d',
      historyUrl,
    ) !== 0);
  ok('OTA compares canonical Shortcut IDs rather than raw URL casing',
    otaStatus(
      captureUrl,
      'https://www.icloud.com/shortcuts/9A85D5F8B44D416181A76E68FCDF569D',
    ) !== 0);
  ok('the replacement Shortcut contract prohibits file-backed configuration',
    /no URL, bearer token, device ID, file action, clipboard action/.test(shortcutSpec) &&
      /There is no relay pairing, setup JSON, clipboard secret/.test(shortcutSpec));
}

/* ── Android inbox scans stay off the interaction critical path ─────── */
{
  const scan = read('src/lib/auto-import.ts');
  const home = read('src/hooks/use-auto-import.ts');
  const budget = Number(scan.match(/const PARSE_TIME_BUDGET_MS = (\d+)/)?.[1]);
  const maxSlice = Number(scan.match(/const MAX_PARSE_SLICE_SIZE = (\d+)/)?.[1]);

  ok('SMS parsing yields by elapsed time with a bounded fast-device ceiling',
    budget >= 4 && budget <= 12 && maxSlice > 32 && maxSlice <= 96 &&
      scan.includes("const background = RNAppState?.currentState === 'background'") &&
      scan.includes('Date.now() - state.startedAt < (background ? PARSE_TIME_BUDGET_MS * 4 : PARSE_TIME_BUDGET_MS)') &&
      scan.includes('state.parsed < (background ? MAX_PARSE_SLICE_SIZE * 4 : MAX_PARSE_SLICE_SIZE)') &&
      // Every parsing path keeps the same UI yield. History repair also has a
      // cheap pre-parser rejection branch now, so do not pin the exact number
      // of call sites: adding another safe early exit must not fail this
      // contract as long as the bounded yield remains present throughout.
      (scan.match(/await yieldToUi\(\)/g) ?? []).length >= 5,
    `budget=${budget}, maxSlice=${maxSlice}`);
  ok('concurrent capture requests join one scan',
    /const existing = importInFlight;[\s\S]*if \(!existing\) return startAutoImport\(interactive, liveEvent\)/.test(home) &&
      /importInFlight = \{ promise: operation, interactive, liveEvent \}/.test(home));
  // ...and the thing they join is MODULE-level, not a component ref. Four tabs
  // now mount this hook; a per-component ref would have given each screen its
  // own "one" scan, which is four inbox reads racing four import plans built
  // from the same stale ledger — the duplicate-charge bug the join prevents.
  ok('the in-flight scan is shared across screens, not per component',
    /^let importInFlight: \{/m.test(home) && !/importInFlight = React\.useRef/.test(home));
  // A silent scan cannot deliver a permission prompt, a paywall/setup
  // redirect, or the up-to-date toast — every one of those is gated on
  // `interactive`, which that scan ran with false. An explicit action that
  // joins one instead of starting its own used to inherit that silent
  // outcome and go unanswered. It must run its own follow-up once the shared
  // scan settles, without re-entering as a second concurrent scan.
  ok('an interactive join preserves feedback without duplicating a successful scan',
    /if \(existing\.interactive\) return existing\.promise\.then\(\(\) => undefined\);/.test(home) &&
      /shouldReplayJoinedAutoImport/.test(home) &&
      /return startAutoImport\(true\)\.then\(\(\) => undefined\)/.test(home) &&
      /if \([^\n]*outcome === 'up-to-date'\)[\s\S]*upToDateNoNew/.test(home));
}

/* ── every tab that shows captured money can go and refresh it ──────── */
//
// A user paid AED 5,645 off a FAB card, opened Bills — the screen whose entire
// job is "is this card settled?" — and it still said AED 5,645 owing. The scan
// lived inside Home, so nothing on Bills, Wallet or Flow could ask the inbox
// for the payment SMS. The screen that raises the question has to be able to
// answer it.
{
  const hook = read('src/hooks/use-auto-import.ts');
  ok('the pull-to-refresh helper exists and scans interactively',
    /export function usePullToRefresh/.test(hook) && /runAutoImport\(true\)/.test(hook));
  // `.finally` is not error handling. This helper had a finally and no catch,
  // so any scan that threw — a dead network, a relay 5xx, a revoked device —
  // was an unhandled promise rejection whose only visible effect was the
  // spinner disappearing. The one gesture in the app that asks a question out
  // loud answered it with silence. The catch has to come first, too: a
  // rejection is not handled by the finally that runs after it.
  const refresh = hook.slice(hook.indexOf('export function usePullToRefresh'));
  ok('a failed pull-to-refresh tells the user instead of rejecting into nothing',
    /runAutoImport\(true\)\s*\.catch\(/.test(refresh) &&
      refresh.indexOf('.catch(') < refresh.indexOf('.finally(') &&
      /toast\.show\(t\('captureRefreshFailed'\),\s*\{\s*tone:\s*'error'\s*\}\)/.test(refresh));
  ok('permission denial does not mark the inbox fresh and offers Android settings',
    hook.indexOf("return 'no-permission'") < hook.indexOf('lastScanAt = Date.now()') &&
      /toast\.show\(t\('smsAccessOff'\)[\s\S]*openSmsPermissionSettings/.test(hook));
  ok('Home rechecks Android permission as soon as onboarding enables capture',
    /\[\s*entitlementActive,[\s\S]{0,80}refreshCaptureStatus,[\s\S]{0,80}sharedAccessUnavailable,[\s\S]{0,80}state\.captureOptOut,[\s\S]{0,80}state\.hydrated,[\s\S]{0,80}state\.onboarded,[\s\S]{0,80}watchStatus,?\s*\]/
      .test(hook));
  // The scan hook reads the whole store, so it lives in its own control and
  // only that control re-renders on store updates, not the tab.
  const refreshControl = read('src/components/capture-refresh-control.tsx');
  ok('the capture refresh control runs the pull-to-refresh scan',
    /usePullToRefresh\(\)/.test(refreshControl) &&
      /<RefreshControl \{\.\.\.props\} refreshing=\{refreshing\} onRefresh=\{onRefresh\}/.test(refreshControl));
  for (const tab of ['bills', 'wallet', 'flow']) {
    const src = read(`src/app/(tabs)/${tab}.tsx`);
    ok(`${tab} can pull to refresh`,
      /refreshControl=\{\s*<CaptureRefreshControl /.test(src) && !/usePullToRefresh\(\)/.test(src));
  }
  // The tabs shell keeps the mount + foreground watch regardless of which tab
  // Android restores after an update. Home separately owns the visible status
  // query, so a tab switch does not start another parser migration.
  const home = read('src/screens/journal-home-screen.tsx');
  const tabsLayout = read('src/components/app-tabs-layout.tsx');
  ok('the tabs shell owns parser migrations independent of the active tab',
    /function CaptureOwner/.test(tabsLayout) &&
      /useAutoImport\(true, false\)/.test(tabsLayout) &&
      /<CaptureOwner \/>/.test(tabsLayout));
  const iosTabsLayout = read('src/components/app-tabs-layout.ios.tsx');
  const tabClearance = read('src/hooks/use-tab-bar-clearance.ts');
  ok('the iOS tabs shell also owns parser migrations',
    /function CaptureOwner/.test(iosTabsLayout) &&
      /useAutoImport\(true, false\)/.test(iosTabsLayout) &&
      /<CaptureOwner \/>/.test(iosTabsLayout));
  ok('the iOS tabs shell uses native tabs with the same four destinations',
    /from 'expo-router\/unstable-native-tabs'/.test(iosTabsLayout) &&
      ['index', 'flow', 'bills', 'wallet'].every((name) => iosTabsLayout.includes(`name: '${name}'`)));
  ok('iOS native tabs leave content insets to ScreenScaffold',
    /disableAutomaticContentInsets/.test(code(iosTabsLayout)));
  ok('the iOS shell declares native chrome so clearance reads the inset, not the custom bar height',
    /<TabBarMetricsProvider nativeChrome>/.test(iosTabsLayout) &&
      /if \(nativeChrome\) \{[\s\S]*?return Math\.max\(insets\.bottom, NATIVE_TAB_BAR_FLOOR\) \+ Spacing\.three;/.test(code(tabClearance)));
  ok('bottom sheets pad for the window inset, not the per-tab inset that includes the iOS tab bar',
    /Math\.min\(insets\.bottom, initialWindowMetrics\?\.insets\.bottom \?\? insets\.bottom\)/.test(read('src/components/ui/bottom-sheet.tsx')));
  ok('iOS native tab icons come from the shared SF Symbol vocabulary',
    ['house', 'chart.bar.xaxis', 'doc.text', 'wallet.pass'].every((sf) => iosTabsLayout.includes(`'${sf}'`)));
  ok('iOS uses the Icon Composer asset',
    JSON.parse(read('app.json')).expo.ios.icon === './assets/wafra.icon');
  ok('Home observes status without registering a second foreground scan',
    /useAutoImport\(false, true\)/.test(home));
  ok('a hidden SMS access failure reaches Home unless bank notifications remain available',
    /React\.useSyncExternalStore\(\s*subscribeSmsAccess/.test(hook) &&
      /setSharedSmsAccessUnavailable\(true\)/.test(hook) &&
      /captureState: sharedAccessUnavailable &&[\s\S]{0,120}hasBankNotificationAccess\(\)[\s\S]{0,80}\? 'off' : captureState/.test(hook));
  ok('Home refresh surfaces a native inbox failure',
    /await runAutoImport\(true\);[\s\S]*?catch \{[\s\S]*?captureRefreshFailed/.test(home));
}

/* ── an erased ledger rebuilds itself from the inbox ─────────────────── */
//
// "Erase everything", then nothing. Home sat empty for the rest of the
// session and no amount of leaving and returning to the app changed it. Three
// separate things had to be true for the app to be that stuck, and each one
// is a line below:
//
//   1. the reducer resets the watermark to 0, which is what makes a scan
//      re-read the whole inbox rather than only what arrived since;
//   2. the watch effect re-runs when that watermark moves, because Home is a
//      tab — it never unmounts while the user is in Settings, so a wipe
//      changed neither of the two deps the effect used to have;
//   3. that re-run ignores the 30s freshness throttle, which an erase does
//      not reset and which is the last thing standing between a blank ledger
//      and the messages that would refill it.
//
// The fourth line is the one that would have made the other three look fixed
// while the app stayed empty: the resume listener has to read the CURRENT
// scan, not the one it closed over when it subscribed. That closure holds
// `state`, so a listener registered before the erase deduped every message
// against a ledger that no longer existed and reported "up to date".
{
  const hook = read('src/hooks/use-auto-import.ts');
  const store = read('src/lib/store.tsx');
  const empty = store.match(/const EMPTY_STATE: AppState = \{([\s\S]*?)\n\};/)?.[1] || '';
  const clear = store.match(/case 'clearAll':([\s\S]*?)(?=\n    (?:case |default:))/)?.[1] || '';

  ok('erasing resets the scan watermark to nothing',
    /lastScanTs: 0,/.test(empty) &&
      /\.\.\.EMPTY_STATE,/.test(clear) &&
      !/lastScanTs/.test(clear));
  // The other half of the same contract, in capture.ts: a zero watermark is
  // what turns the next scan into a full-history re-read.
  ok('a zero watermark reads the whole inbox, not just what is new',
    // (A parser release may reach back over the recent window instead, but
    // only ever further back than lastScanTs + 1, never past zero's full read.)
    /state\.lastScanTs <= 0\s*\?\s*0\s*:\s*(?:recentRereadDue\s*\?\s*Math\.min\(state\.lastScanTs \+ 1, recoveryFloor\)\s*:\s*)?state\.lastScanTs \+ 1/
      .test(read('src/lib/capture.ts')));
  ok('the foreground watch re-runs when the ledger is wiped',
    /if \(!state\.hydrated\) return;/.test(hook) &&
      /Platform\.OS !== 'ios' && !state\.onboarded/.test(hook) &&
      /state\.lastScanTs <= 0 \|\| captureJustEnabled/.test(hook));
  ok('the rebuild scan is not refused by the freshness throttle',
    /const scan = \(force = false\) => \{/.test(hook) &&
      /Platform\.OS !== 'ios'[\s\S]*Date\.now\(\) - lastScanAt < RESCAN_AFTER_MS/.test(hook) &&
      /const force = state\.lastScanTs <= 0 \|\| captureJustEnabled \|\| entitlementJustActivated;/.test(hook) &&
      /scan\(force\)/.test(hook));
  // Silent, not interactive. An interactive scan on an iPhone whose relay the
  // erase just unpaired pushes /ios-setup — a setup wizard thrown at a user
  // who has just erased everything and is being shown the Shortcut cleanup
  // prompt at the same moment.
  ok('the rebuild scan asks for nothing and redirects nowhere',
    /void latestScan\.current\(false\)/.test(hook));
  ok('the resume listener scans the current ledger, not the one it subscribed with',
    !/void runAutoImport\(false\)/.test(code(hook)) &&
      hook.indexOf('latestScan.current = runAutoImport') <
        hook.indexOf('const scan = (force = false)'));

  // Everything the erase claims to delete, in the two places it actually
  // lives. The ledger is one encrypted database; the rows a headless push
  // wake has already parsed are in a SECOND one, with its own key, that
  // `stateStorage.destroy` has never heard of. The iOS confirmation says
  // "this iPhone's relay queue will be permanently deleted" — so it has to be.
  const settings = settingsSurface();
  const staged = read('src/lib/background-relay-storage.native.ts');
  const ledger = read('src/lib/state-storage.native.ts');
  const nameOf = (src) => src.match(/const DATABASE_NAME = '([^']+)'/)?.[1];
  ok('the staged relay inbox is a different database from the ledger',
    !!nameOf(staged) && nameOf(staged) !== nameOf(ledger));
  ok('erasing empties the staged relay inbox too',
    /await clearBackgroundRelayRows\(\)/.test(settings) &&
      /SmsReader\.clearCaptured\(\)/.test(settings) &&
      /notificationReader\.clearCaptured\(\)/.test(settings) &&
      /await clearAll\(cleanupCaptureQueue\)/.test(settings));
}

{
  const settings = settingsSurface();
  const recovery = code(read('src/components/storage-recovery.tsx'));
  const store = read('src/lib/store.tsx');
  const copy = read('src/lib/i18n.ts');
  ok('every erase keeps capture cleanup inside the blocked ledger transaction',
    /await clearAll\(cleanupCaptureQueue\)/.test(settings) &&
      /SmsReader\.clearCaptured\(\)/.test(settings) &&
      /notificationReader\.clearCaptured\(\)/.test(settings) &&
      /cfg = await getRelayConfigStrict\(\)/.test(settings) &&
      /eraseLocalInitializeFailedTitle/.test(settings) &&
      /recoveryState === 'erased-initialize'/.test(recovery) &&
      /storageRecoveryInitializeBody/.test(recovery) &&
      /!erased/.test(recovery) &&
      /Your data was erased/.test(copy) &&
      /isRelayPlatform\(\) \? await getRelayConfigStrict\(\) : null/.test(recovery) &&
      /if \(relay\) await unpairDevice\(relay\)/.test(recovery) &&
      /clearAll\(cleanupCaptureQueue\)/.test(recovery) &&
      /SmsReader\.clearCaptured\(\)/.test(recovery) &&
      /notificationReader\.clearCaptured\(\)/.test(recovery) &&
      store.indexOf('await afterErase()') <
        store.lastIndexOf("dispatch({ type: 'hydrate', state: persistedBlank })"));
}

/* ── iOS live capture is local-first and source-free ─────────────────── */
{
  const hook = code(read('src/hooks/use-auto-import.ts'));
  const capture = code(read('src/lib/capture.ts'));
  const types = read('src/lib/types.ts');
  const store = code(read('src/lib/store.tsx'));
  const home = read('src/screens/journal-home-screen.tsx');
  const settingsSource = settingsSurface();
  const settings = code(settingsSource);
  const recovery = code(read('src/components/storage-recovery.tsx'));
  const layout = code(read('src/components/app-root-layout.tsx'));
  const copy = read('src/lib/i18n.ts');

  ok('the hook shares the local coordinator from the authoritative ledger adapter',
    /getSharedIosLocalCaptureCoordinator\(/.test(hook) &&
      /const captureLedger = useMemo/.test(hook) &&
      /getState:\s*getStateSnapshot/.test(hook) &&
      /getStateGeneration/.test(hook) &&
      !/getState:\s*\(\)\s*=>\s*stateRef\.current/.test(hook));
  ok('iOS lifecycle work is hydration-gated and every active event reaches the current scan',
    /if \(!state\.hydrated\) return;/.test(hook) &&
      /next === 'active'/.test(hook) &&
      /latestScan\.current\(false\)/.test(hook));
  ok('iOS local capture bypasses only the Android freshness throttle',
    /Platform\.OS !== 'ios'[\s\S]*RESCAN_AFTER_MS/.test(hook));
  ok('iOS relay collection is supplemental and only selected with a config outside Private Mode',
    /iosRelayIntentFor/.test(hook) &&
      /captureExecutor\.execute\(relayIntent\)/.test(hook) &&
      !/Platform\.OS === 'ios'[\s\S]{0,500}execute\('routine'\)/.test(hook));
  ok('status and foreground retirement retries stay behind the local coordinator',
    /coordinator\.retryRetirementIfNeeded\(\)/.test(hook) &&
      /const retireLegacyShortcutCapture[\s\S]*await retireRelayShortcutCapture\(cfg\)/.test(hook) &&
      /retireShortcutCapture:\s*retireLegacyShortcutCapture/.test(hook) &&
      !/export function useAutoImport[\s\S]*await retireRelayShortcutCapture\(/.test(hook));
  ok('source-free status refresh is published and observed without message attributes',
    /publishStatusRefresh\('(warning|drain)'\)/.test(hook) &&
      /subscribeIosCaptureStatusRefresh/.test(hook) &&
      /new Set<\(\) => void>/.test(capture));

  ok('the native capability query is optional, iOS-16 gated, and never statically imports the module',
    /requireOptionalNativeModule/.test(capture) &&
      /Platform\.OS !== 'ios'/.test(capture) &&
      /Platform\.Version/.test(capture) &&
      !/from ['"].*wafra-live-capture['"]/.test(
        capture.replace(/import type[^;]+;/g, ''),
      ));

  ok('the source-free warning state is exact and persisted on AppState',
    /export interface IosCaptureWarningState\s*\{[\s\S]*dropped: number;[\s\S]*corrupt: boolean;[\s\S]*recordedAt: number;[\s\S]*nativeWarningId: string \| null;[\s\S]*\}/
      .test(types) &&
      /iosCaptureWarning: IosCaptureWarningState \| null/.test(types) &&
      /recordIosCaptureWarning/.test(store) && /clearIosCaptureWarning/.test(store));
  const warningRecord = store.match(
    /const recordIosCaptureWarning[\s\S]*?\n\s*\}, \[dispatch, persist\]\);/,
  )?.[0] || '';
  ok('only targeted recovery acknowledges the exact warning after encrypted durability',
    /await warningReceipt\.durable/.test(hook) &&
      /await persistWarning\(status\)[\s\S]*?acknowledgeCaptureWarning\(status\.warningId\)/.test(hook) &&
      !/runIosLocalCaptureCycle[\s\S]*?acknowledgeCaptureWarning/.test(
        hook.slice(hook.indexOf('runIosLocalCaptureCycle'), hook.indexOf('interface IosCaptureRecoveryDependencies')),
      ) &&
      /persist\(next\)/.test(warningRecord) &&
      /clearIosCaptureWarning[\s\S]*?persist\(next\)/.test(store));
  const optOut = store.match(
    /const setCaptureOptOut[\s\S]*?\n\s*\}, \[[^\]]*\]\);/,
  )?.[0] || '';
  ok('opting out disables native admission before dispatch or persistence',
    /if \(enabled\)[\s\S]*await setIosCaptureEnabled\(false\)/.test(optOut) &&
      optOut.indexOf('await setIosCaptureEnabled(false)') < optOut.indexOf("dispatch({ type: 'setCaptureOptOut'") &&
      optOut.indexOf('await setIosCaptureEnabled(false)') < optOut.indexOf('persist(next)'));
  ok('clearing opt-out never enables native admission implicitly',
    !/setIosCaptureEnabled\(true\)/.test(optOut));
  const clearAllReducer = store.match(
    /case 'clearAll':[\s\S]*?case 'blockPersistence':/,
  )?.[0] || '';
  const loadDemo = store.match(
    /const loadDemoData = useCallback\(\(\) => \{[\s\S]*?\n\s*\}, \[dispatch\]\);/,
  )?.[0] || '';
  ok('ledger erase preserves the original entitlement and trial clock',
    /pro: state\.pro/.test(clearAllReducer) &&
      /founderPro: state\.founderPro/.test(clearAllReducer) &&
      /trialStartTs: state\.trialStartTs/.test(clearAllReducer));
  ok('demo loading cannot restart the trial or discard cached access',
    /pro: authoritativeState\.current\.pro/.test(loadDemo) &&
      /founderPro: authoritativeState\.current\.founderPro/.test(loadDemo) &&
      /trialStartTs: authoritativeState\.current\.trialStartTs/.test(loadDemo));

  const settingsEraseStart = settingsSource.indexOf('const eraseAllData = async () => {');
  const settingsErase = settingsSource.slice(
    settingsEraseStart,
    settingsSource.indexOf('const confirmErase', settingsEraseStart),
  );
  ok('Settings erase disables admission before clearAll and retries native erase inside cleanup',
    settingsErase.indexOf('await setIosCaptureEnabled(false)') <
      settingsErase.indexOf('await clearAll(cleanupCaptureQueue)') &&
      /eraseIosCaptureStore/.test(settingsErase) &&
      settingsErase.indexOf('eraseIosCaptureStore') <
        settingsErase.indexOf('await clearAll(cleanupCaptureQueue)'));
  ok('storage recovery applies the same native disable and retryable erase ordering',
    recovery.indexOf('await setIosCaptureEnabled(false)') <
      recovery.indexOf('await clearAll(cleanupCaptureQueue)') &&
      /eraseIosCaptureStore/.test(recovery) &&
      recovery.indexOf('eraseIosCaptureStore') <
        recovery.indexOf('await clearAll(cleanupCaptureQueue)'));
  const captureErase = capture.match(
    /export const eraseIosCaptureStore[\s\S]*?\n\};/,
  )?.[0] || '';
  const billingProvider = read('src/components/superwall-billing-provider.native.tsx');
  ok('native erase deterministically requests local and store entitlement reseeding',
    /await native\.eraseAll\(\)[\s\S]*publishIosCaptureEntitlementReset\(\)/.test(captureErase) &&
      /subscribeIosCaptureEntitlementReset\(syncLocalCaptureLease\)/.test(billingProvider) &&
      /subscribeIosCaptureEntitlementReset\(\(\) => \{[\s\S]*latestSnapshot\.current/.test(billingProvider));
  ok('erase replays the last verified store snapshot without inventing a new entitlement',
    /const snapshot = latestSnapshot\.current/.test(billingProvider) &&
      /if \(snapshot\) void applySnapshot\(snapshot\)/.test(billingProvider));
  ok('storage recovery offers conditional legacy Shortcut cleanup after a successful erase',
    /const hadLegacyShortcut = isLegacyShortcutCaptureActive\(relay\)/.test(recovery) &&
      /await clearAll\(cleanupCaptureQueue\)[\s\S]*?shortcutCleanupApplies\(hadLegacyShortcut\)[\s\S]*?openShortcutsApp\(\)/.test(recovery) &&
      /If this iPhone previously configured the old “Wafra Capture” automation/.test(copy));
  ok('generic relay pairing never claims that an old Shortcut definitely exists',
    /If you installed the old “Wafra Capture” automation/.test(copy) &&
      /If that device is an iPhone, it may still have the old Wafra Capture automation/.test(copy) &&
      !/The Wafra Capture Shortcut is still installed/.test(copy));

  for (const [key, english] of [
    ['captureIosNeedsAutomation', 'Finish the one-time Message automation'],
    ['captureIosWaitingForAlert', 'Ready — waiting for the first bank message'],
    ['captureIosFirstAlertCaptured', 'First bank message received'],
    ['captureIosQueueWarning', 'Some bank alerts need your attention. Open to check.'],
    ['captureIosMigrationRetry', 'Automatic capture works. Finish turning off the old shortcut’s uploads.'],
  ]) {
    ok(`${key} has exact English and genuine Arabic copy`,
      new RegExp(`${key}: \\{[\\s\\S]*?en: '${english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'[\\s\\S]*?ar: '[^']*[\\u0600-\\u06ff][^']*'`)
        .test(copy));
  }
  ok('Home renders every closed local status instead of relay proof states',
    /needs-automation/.test(home) && /waiting-for-alert/.test(home) &&
      /first-alert-captured/.test(home) && /queue-warning/.test(home) &&
      /migration-retry/.test(home) && !/pipe-ready|needs-test|revoked/.test(code(home)));
  ok('Settings capture truth is the same closed local status and Private Mode is not off',
    /useAutoImport\(false, true\)/.test(settings) &&
      /captureState/.test(settings) &&
      !/state\.privateMode \|\| state\.captureOptOut/.test(settings));
  const iosCapturePreference = settings.match(
    /const setIosAutomaticCapture[\s\S]*?\n\s*};\n/,
  )?.[0] || '';
  ok('Settings exposes a race-safe iOS capture switch whose off path is durable',
    /iosCapturePreferenceInFlight/.test(iosCapturePreference) &&
      /if \(iosCapturePreferenceInFlight\.current\) return/.test(iosCapturePreference) &&
      /if \(!enabled\)[\s\S]*?await setCaptureOptOut\(true\)/.test(iosCapturePreference) &&
      /await setCaptureOptOut\(false\)[\s\S]*?router\.push\('\/ios-setup'\)/.test(iosCapturePreference) &&
      /Platform\.OS === 'ios'[\s\S]*?iosCaptureSwitchRow\([\s\S]*?setIosAutomaticCapture/.test(settings));
  ok('Settings recovery is explicit, compare-and-clear, and independent of the Pro import gate',
    /confirmIosCaptureRecovery/.test(settings) &&
      /recoverIosCaptureQueue\(\)/.test(settings) &&
      /captureIosRecoveryAction/.test(settings) &&
      /const recoverIosCaptureQueue[\s\S]*?coordinator\.drain\(\)[\s\S]*?acknowledgeCaptureWarning\(status\.warningId\)[\s\S]*?clearWarning\(status\.warningId\)/.test(hook) &&
      !/captureState === 'queue-warning'[\s\S]{0,220}runAutoImport/.test(settings));
  ok('legacy iPhone charge alerts are gated for fresh and post-retirement local capture',
    /isLegacyShortcutCaptureActive\(relay\)/.test(settings) &&
      /const retireLegacyShortcutCapture[\s\S]*?if \(!cfg \|\| !isLegacyShortcutCaptureActive\(cfg\)\)[\s\S]*?await setChargeAlertsEnabled\(false\)[\s\S]*?await retireRelayShortcutCapture\(cfg\)[\s\S]*?await setChargeAlertsEnabled\(false\)/.test(hook) &&
      /retirementPending:[\s\S]*?isLegacyShortcutCaptureActive\(cfg\)/.test(hook));

  const privacyRetention = copy.match(
    /privacyRetentionExact:\s*\{[\s\S]*?\n\s*\},\n\s*privacySecurityExact:/,
  )?.[0] || '';
  const privacySecurity = copy.match(
    /privacySecurityExact:\s*\{[\s\S]*?\n\s*\},\n\s*privacySecurityExactIos:/,
  )?.[0] || '';
  const privacySecurityIos = copy.match(
    /privacySecurityExactIos:\s*\{[\s\S]*?\n\s*\},\n\s*country:/,
  )?.[0] || '';
  ok('privacy copy separates source-free UI counts from encrypted pending Message records',
    /capture status and warning/.test(privacyRetention) &&
      /keep only counts/.test(privacyRetention) &&
      /do not keep Message text or sender/.test(privacyRetention) &&
      /Messages still waiting/.test(privacyRetention) &&
      /short-lived encrypted list on this phone/.test(privacyRetention));
  ok('privacy copy states exact opportunistic 30-day expiry and removal',
    /expire after 30 days/.test(privacyRetention) &&
      /removed the next time automatic capture runs or Wafra checks the list/.test(privacyRetention) &&
      /(?:30|٣٠)[^\n]*يوماً/.test(privacyRetention));
  ok('privacy copy discloses that a legacy Shortcut can upload until removal or retirement',
    /old Wafra Shortcut automation/.test(privacySecurity) &&
      /continue uploading/.test(privacySecurity) &&
      /remove it or Wafra confirms retirement/.test(privacySecurity) &&
      /أتمتة[^\n]*الاختصار[^\n]*القديمة/.test(privacySecurity) &&
      /رفع[^\n]*إلى أن/.test(privacySecurity));
  ok('the iPhone privacy copy keeps the legacy Shortcut disclosure without naming Android',
    /old Wafra Shortcut automation/.test(privacySecurityIos) &&
      /continue uploading/.test(privacySecurityIos) &&
      /remove it or Wafra confirms retirement/.test(privacySecurityIos) &&
      /never uploads SMS content/.test(privacySecurityIos) &&
      /أتمتة[^\n]*الاختصار[^\n]*القديمة/.test(privacySecurityIos) &&
      /رفع[^\n]*إلى أن/.test(privacySecurityIos) &&
      !/Android|Google|أندرويد/.test(privacySecurityIos));

  const accuracyScreen = read('src/app/accuracy.tsx');
  const settingsAccuracyRow = copy.match(
    /formatsNotKeptRow:\s*\{[\s\S]*?\n\s*\},\n\s*formatsNotKeptRelay:/,
  )?.[0] || '';
  const iosAccuracyCopy = copy.match(
    /formatsNotKeptIosLocal:\s*\{[\s\S]*?\n\s*\},\n\s*formatsNotKeptPrivate:/,
  )?.[0] || '';
  ok('Accuracy renders a local-capture-aware iOS source-retention state',
    /localCaptureAvailable:\s*isCaptureAvailable\(\)/.test(accuracyScreen) &&
      /noFormats === 'ios-local'[\s\S]*?'formatsNotKeptIosLocal'/.test(accuracyScreen) &&
      /processed Message text is not retained in the ledger/.test(settingsAccuracyRow) &&
      /pending records expire after 30 days/.test(settingsAccuracyRow) &&
      /removed on the next queue access/.test(settingsAccuracyRow) &&
      /reads new bank messages on this iPhone/.test(iosAccuracyCopy) &&
      /its text is deleted before your ledger or this report can keep it/.test(iosAccuracyCopy) &&
      !/low-confidence text can remain/.test(iosAccuracyCopy) &&
      /Messages still waiting are protected\. They expire after 30 days/.test(iosAccuracyCopy) &&
      /removed the next time Wafra checks the waiting list/.test(iosAccuracyCopy) &&
      /old Wafra Capture shortcut never included their message text/.test(iosAccuracyCopy) &&
      /يقرأ[^\n]*رسائل البنك الجديدة/.test(iosAccuracyCopy) &&
      /30 يوماً/.test(iosAccuracyCopy));

  const purchases = read('src/lib/purchases.ts');
  const proScreen = proSurface();
  const proIosCopy = copy.match(
    /featAutoTrackingIosText:\s*\{[^\n]*\}/,
  )?.[0] || '';
  ok('Pro models iPhone automation as local capture and does not promise every alert imports',
    /'manual' \| 'inboxScan' \| 'localAutomation'/.test(purchases) &&
      /Platform\.OS === 'ios'\) return 'localAutomation'/.test(purchases) &&
      !/relayCapture/.test(purchases) && !/relayCapture/.test(proScreen) &&
      /autoCaptureMethod\(\) === 'localAutomation'/.test(proScreen) &&
      /supported bank messages your Shortcuts automation passes to it, all on this iPhone/.test(proIosCopy) &&
      /رسائل البنوك المدعومة/.test(proIosCopy));
}

/* ── the budget editor answers the same question as the budget bar ──── */
//
// Flow's budget row excludes hidden accounts and both halves of a move
// between the user's own accounts. The sheet that EDITS that same limit read
// the raw ledger, so one AED 200,000 sweep between two of the user's own
// accounts showed "0 spent" on Flow and "limit exceeded" in the editor for
// that limit — and the three-month average it offered was built from the same
// inflated months. Both screens have to pass the same two sets.
{
  const sheet = read('src/components/limit-sheet.tsx');
  // Whitespace-free, so reformatting the argument list does not read as the
  // exclusions having been dropped.
  const flat = sheet.replace(/\s/g, '').replace(/,\)/g, ')');
  const calls = flat.split('spentInMonthForCategory(').length - 1;

  ok('the budget editor derives the live-account and internal-transfer sets',
    /liveAccountIds\(state\.accounts\)/.test(sheet) &&
      /internalTransferIdsForState\(state\)/.test(sheet));
  ok('every spend figure in the budget editor applies both exclusions',
    calls === 2 &&
      flat.includes('spentInMonthForCategory(state.transactions,key,picked,liveAccounts,internal)') &&
      flat.includes(
        'spentInMonthForCategory(state.transactions,shiftMonthKey(key,-i),picked,liveAccounts,internal)',
      ),
    `${calls} call sites`);
  ok('the merchant breakdown adds up to the total printed above it',
    /isSpending\(t, liveAccounts, internal\)/.test(sheet));
  ok('the limit editor uses the shared sheet and field contracts',
    /<BottomSheet/.test(sheet) && /<TextField/.test(sheet) &&
      !/<Modal/.test(sheet) && !/useKeyboardHeight/.test(sheet) &&
      !/<ScrollView/.test(sheet));

  const picker = sheet.indexOf('!category &&');
  const current = sheet.indexOf('picked && limitFils !== null');
  const amount = sheet.indexOf('<View style={styles.amountBlock}>');
  const suggestions = sheet.indexOf('picked && (', amount);
  const merchants = sheet.indexOf('merchants.length > 0');
  ok('the limit editor keeps picker, current, amount, suggestions, and merchant blocks in order',
    picker >= 0 && picker < current && current < amount && amount < suggestions && suggestions < merchants,
    `${picker}, ${current}, ${amount}, ${suggestions}, ${merchants}`);
  ok('the limit editor keeps shared footer actions and existing delete behavior',
    /const removeExisting = \(\) => \{[\s\S]*?deleteBudget\(existing\.category\);[\s\S]*?onClose\(\)/.test(sheet) &&
      /footer=\{\([\s\S]*?<EButton[\s\S]*?label=\{t\('remove'\)\}[\s\S]*?onPress=\{removeExisting\}[\s\S]*?<EButton[\s\S]*?label=\{t\('saveLimit'\)\}[\s\S]*?disabled=\{!picked \|\| !limitFils\}/.test(sheet));
}

/* ── one card's obligation is decided in one place ──────────────────── */
//
// The detail sheet held its own copy of the "newest statement only", "scope by
// card not by account row" and "credit payments through duePaidFils" rules,
// and got each of them wrong at least once — invisibly, because no suite here
// can load a .tsx. The rules belong beside openDues, under test.
{
  const sheet = read('src/components/card-detail-sheet.tsx');
  ok('the card detail sheet reads its figures from cards.ts',
    /cardStatementView\(state, account\.id\)/.test(sheet));
  ok('the card detail sheet keeps no statement rules of its own',
    !/state\.cardDues/.test(sheet) && !/duePaidFils/.test(sheet),
    sheet.match(/state\.cardDues|duePaidFils/g));
}

/* ── Bills uses the payment allocation behind its outstanding figure ── */
//
// Imported SMS card payments are transactions; they intentionally leave the
// due's raw `paidFils` at zero. openDues/dueWithStatus allocates those rows and
// returns the remainder. The single-card focal used that remainder for
// "Outstanding", but raw paidFils for both the progress bar and "paid of
// total", so the three figures contradicted one another on the same card.
{
  const cards = require('./build/cards');
  const account = {
    id: 'sms-card', name: 'FAB Credit Card', kind: 'card', cardType: 'credit',
    openingFils: 0, color: '#fff',
  };
  const due = {
    id: 'sms-due', accountId: account.id, totalDueFils: 100000,
    minDueFils: 5000, dueDate: '2026-08-20', paidFils: 0,
  };
  const state = {
    accounts: [account],
    cardDues: [due],
    transactions: [{
      id: 'sms-payment', type: 'income', isTransfer: true,
      accountId: account.id, amountFils: 40000, date: '2026-08-05',
      category: 'other', title: 'Credit card payment received', source: 'sms',
    }],
  };
  const allocated = cards.dueWithStatus(state, due, new Date(2026, 7, 10));
  const allocatedPaidFils = due.totalDueFils - allocated.remainingFils;
  ok('an SMS card payment supplies the paid and outstanding focal figures',
    due.paidFils === 0 && allocatedPaidFils === 40000 && allocated.remainingFils === 60000,
    `raw=${due.paidFils} paid=${allocatedPaidFils} outstanding=${allocated.remainingFils}`);

  /**
   * Anchored on the focal figures themselves, not on the block they used to
   * be computed in.
   *
   * The first version of this scan sliced bills.tsx between `dues.length ===
   * 1` and `dues.length > 1` and searched inside. When the per-render scan
   * was hoisted into a `focalDue` memo — a fix for a different defect, and a
   * correct one — the opening marker disappeared, the slice came back as the
   * empty string, and every regex below failed against nothing. A contract
   * that breaks when the code it protects is merely MOVED reports refactors
   * as regressions and says nothing about the thing it exists to defend.
   *
   * So: the whole file, and the property. `paidFils` must be derived from the
   * allocated remainder, the bar must be that same figure over the total, the
   * "paid of total" line must print that same figure, and raw `due.paidFils`
   * — which records manual edits only — must not appear on this screen at
   * all. Where those four live is the screen's business.
   */
  const bills = read('src/app/(tabs)/bills.tsx');
  // Comments stripped before the last check: the line that documents WHY the
  // raw field is unused says its name, and a scan that cannot tell prose from
  // code would force that explanation to be deleted to stay green.
  const billsCode = bills.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  ok('Bills agenda and detail use allocated remainder, never manual-only paid values',
    // Recording a payment moved into the card's own payment sheet, which
    // offers amounts from the same allocated remainder.
    /amountFils: remainingFils/.test(billsCode) &&
    /remainingFils: status\.remainingFils/.test(read('src/components/card-payment-sheet.tsx')) &&
    /<CardDetailSheet/.test(billsCode) && !/\bdue\.paidFils\b/.test(billsCode), billsCode.match(/\bdue\.paidFils\b/g));
}

/* ── the same rule, written the other way round ─────────────────────── */
//
// The scan above looks for `type !== 'expense' || t.isTransfer` — the shape
// the hand-rolled definitions happened to be written in on the day it was
// written. categoryTrend used the POSITIVE form of the same thing,
// `type === 'expense' && !t.isTransfer`, and was therefore invisible to it for
// as long as it existed. A rule spelled by hand is the defect; which way round
// the author typed it is not.
//
// Scoped to src/lib, where a match is always a money rollup. Screens filter
// row LISTS with this shape for display, which is a different question.
{
  const offenders = [];
  for (const file of sources('src/lib')) {
    const rel = path.relative(ROOT, file);
    if (rel.includes('lib/ledger.ts')) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/type === 'expense' && !\w+\.isTransfer/g)) {
      offenders.push(`${rel}: ${m[0]}`);
    }
  }
  ok('no library rollup spells spending out in the positive form either',
    offenders.length === 0, offenders.join(' | '));

  // Every rollup in analytics.ts takes both sets and hands both to isSpending.
  // netWorthSeries is exempt: it derives its own from the state it is given.
  //
  // The exact count is deliberate and is meant to be edited. `every` alone
  // cannot see a call that was DELETED — remove the exclusions from a rollup
  // and the remaining calls are all still well-formed — so the number is what
  // catches a removal. The cost is that adding a rollup fails this line until
  // someone comes here, which is the point: the person adding it is exactly
  // who should be asked whether their new total counts transfers.
  //
  // 5 since periodComparison, which powers the "vs last month" line on Home.
  // 7 since comparableSpend (the Compare headline) and dailySpendForMonth (the
  // Spending calendar); both take live and internal and pass both through.
  const an = read('src/lib/analytics.ts');
  const calls = an.match(/isSpending\([^)]*\)/g) ?? [];
  ok('every analytics rollup applies both exclusions',
    calls.length === 8 && calls.every((c) => c === 'isSpending(t, live, internal)'),
    calls.join(' | '));

  // The one insight that names a single row rather than a total. It sits on
  // the same card as figures derived from summarizeMonth, so it has to be
  // drawn from the same rows they are.
  const insights = read('src/lib/insights.ts');
  ok('the biggest-purchase insight is chosen from countable spending',
    /isSpending\(t, liveAccounts, internalTransfers\)/.test(insights));
}

/* ── per-account spend agrees about what spending is ────────────────── */
//
// Cards and Wallet both print "this month" under an account. Both read the
// raw ledger, so a legacy own-account sweep — a structural title, no transfer
// flag, because it predates the flag — was reported as that account having
// spent AED 19,000 in a month Home showed 3,000 for.
//
// They deliberately do NOT apply the live-account set. These are per-account
// figures on an account's own row, and Cards shows hidden cards on purpose;
// filtering by account there would print "AED 0" beside a card that plainly
// spent money. Nothing sums either map, so no total can disagree with Home.
for (const rel of ['src/app/cards.tsx']) {
  const screen = read(rel);
  ok(`${rel} derives the internal-transfer set`,
    /internalTransferIdsForState\(state\)/.test(screen));
  ok(`${rel} excludes own-account moves from per-account spend`,
    /isSpending\(\w+, undefined, internal\)/.test(screen),
    screen.match(/isSpending\([^)]*\)/g));
}

{
  const statement = read('src/components/card-payment-sheet.tsx');
  ok('credit-card statement activity uses canonical spending rather than a hand-written transfer check',
    /internalTransferIdsForState\(state\)/.test(statement) &&
      /isSpending\(t, undefined, internal\)/.test(statement) &&
      !/t\.isTransfer \|\| t\.type !== 'expense'/.test(code(statement)),
    'statement charge totals must exclude the same unresolved/internal movements as every other spending surface');
}

// Accounts removed per-account spending and cash-flow drilldowns. Its render
// path now consumes the already-indexed balance and due projections instead of
// calling cardFigure() once per account (which can rescan the ledger). Keep the
// same no-spending/no-cashflow boundary while pinning that cheaper projection.
{
 const wallet=read('src/app/(tabs)/wallet.tsx');
 ok('Wallet uses indexed balance and due figures without rebuilding spending or cash-flow summaries',
  /dueByAccountId\.get\(account\.id\)/.test(wallet) &&
  /balances\.balanceByAccountId\[account\.id\]/.test(wallet) &&
  !/cardFigure\(state, account, now\)/.test(code(wallet)) &&
  !/summarizeCashOutflow\(|monthSpendByAccount|isSpending\(/.test(wallet));
}
/* ── subscriptions and the expense export learn the same two exclusions ── */
//
// detectSubscriptions and reportExpenses/buildExpenseReportHtml both totalled
// every title's own history without ever consulting internalTransferIds or
// the live-account set. A legacy own-account sweep — a structural title, no
// transfer flag, because it predates the flag — repeats on a stable monthly
// cadence exactly like a subscription, so it surfaced in Bills as a recurring
// commitment and printed on the PDF handed to someone else as reimbursable
// spend. Unlike the per-account figures above, these are app-level totals, so
// they DO apply the live-account set too.
{
  const subs = read('src/lib/subscriptions.ts');
  ok('detectSubscriptions applies the live-account and internal-transfer exclusions',
    /isSpending\(t, liveAccounts, internalTransfers\)/.test(subs));

  const report = read('src/lib/reimbursement-report.ts');
  ok('reportExpenses applies the same two exclusions',
    /isSpending\(tx, liveAccounts, internalTransfers\)/.test(report));
  ok('buildExpenseReportHtml derives the live-account and internal-transfer sets from its own inputs',
    /liveAccountIds\(accounts\)/.test(report) &&
      /internalTransferIds\(options\.transactions, options\.accounts\)/.test(report));

  // Every call site that builds subscriptions or the export from a full
  // AppState has to derive both sets and thread them through, or the merchant
  // it drops is the one on this list, not the one under test above.
  for (const [rel, callNeedle, owner = 'state'] of [
    // The expense report moved with the other exports to Settings → Data and help.
    ['src/app/settings-data.tsx', 'reportExpenses(expenses,from,to,liveAccounts,internal)', 'snapshot'],
    ["src/app/(tabs)/bills.tsx", 'detectSubscriptions(state.transactions,state.notSubscriptions,now,liveAccounts,internal)'],
    ['src/lib/leaving-soon.ts', 'detectSubscriptions(state.transactions,state.notSubscriptions,today,liveAccounts,internal)'],
    // The planning half of the reminder set moved out of notifications.ts into
    // reminders.ts, which imports no native module and is therefore the only
    // half a test can reach. notifications.ts no longer detects anything — it
    // schedules what it is handed — so the contract follows the code. Pointing
    // it at the old file would have passed by finding nothing to object to.
    ['src/lib/reminders.ts', 'detectSubscriptions(state.transactions,state.notSubscriptions,now,liveAccounts,internal,)'],
  ]) {
    const text = read(rel);
    const flat = text.replace(/\s/g, '');
    ok(`${rel} derives the live-account and internal-transfer sets`,
      flat.includes(`liveAccountIds(${owner}.accounts)`) &&
        flat.includes(`internalTransferIdsForState(${owner})`));
    ok(`${rel} threads both sets into its subscription/export call`,
      flat.includes(callNeedle), rel);
  }

  const insights = read('src/lib/insights.ts');
  ok('the subscription-load insight applies the live-account and internal-transfer exclusions',
    /detectSubscriptions\(transactions, notSubscriptions, today, liveAccounts, internalTransfers\)/.test(insights));
}

// ---------------------------------------------------------------------------
// The reporting period and the month start day.
//
// currentMonthPeriod() reads a module global that only receives its real value
// during hydration, which is AFTER PeriodProvider first renders. A provider
// that answers "which month is it" once and never again therefore opens on the
// wrong month for every user whose month does not start on the 1st, and shows
// them zeros over a full ledger.
const periodCtx = read('src/lib/period-context.tsx');
ok('PeriodProvider re-answers which month it is once the start day is known',
  /useEffect\(/.test(periodCtx) && /state\.monthStartDay/.test(periodCtx),
  'without this it keeps the month it guessed before settings loaded');
ok('a period the user picked is not overwritten by that recompute',
  /chosenByUser/.test(periodCtx),
  'resyncing unconditionally would yank them out of the month they opened');

// ---------------------------------------------------------------------------
// Direction and meaning are two questions; one flag cannot answer both.
//
// A transfer is kept out of income because of what it COUNTS as. That is not
// licence to state the wrong direction: "Inward remittance −265" was printed
// for money that had just landed. The sign follows the type; the colour is
// what separates earned from merely moved.
const txRow = read('src/components/transaction-row.tsx');
// Confirmed repayments are unsigned; ordinary movements still follow direction.
// Executed row/speech regressions also live in transaction-presentation.test.cjs.
ok('ordinary movement signs follow direction; only confirmed repayments are unsigned',
  /const arrived = transaction\.type === 'income';/.test(txRow) && /\{presentation\.repayment \? '' : arrived \? '\+' : '−'\}/.test(txRow),
  'an arriving transfer was rendered with a minus');
ok('green is still reserved for money actually earned',
  /const amountColor = isIncome \? theme\.income : isTransfer \|\| pending \? theme\.textSecondary : theme\.text;/.test(txRow) &&
    /color: amountColor/.test(txRow),
  'painting transfer arrivals green made the list read as income landing twice');
ok('the spoken label matches the visible repayment exception and direction',
  /\$\{presentation\.repayment \? '' : arrived \? t\('plusWord', language\) : t\('minusWord', language\)\}/.test(txRow),
  'a screen reader saying "minus" over a plus is worse than either alone');

// ---------------------------------------------------------------------------
// A merchant rule's blast radius is defined once, and the printed count is it.
//
// The classic shape of this file's bug, in its purest form: the reducer matched
// the bare override key and rewrote every row carrying it, while the screen
// offering the tap counted through a filter that drops rows on purpose. Five
// rows titled TALABAT printed "2 entries" and moved 5 — reverting a hand-filed
// `dining` decision and stamping an expense category onto an income refund,
// which puts that row off-list in the entry sheet's own chips.
//
// uncategorised.test.js proves the predicate's behaviour. What cannot be
// proved there is that the two React modules still ROUTE through it: store.tsx
// and entry-detail-sheet.tsx are not compiled by this suite.
{
  const store = read('src/lib/store.tsx');
  const sheet = read('src/components/entry-detail-sheet.tsx');
  const uncat = read('src/lib/uncategorised.ts');
  const branch = store.match(/case 'setMerchantOverride': \{[\s\S]*?\n    \}/)[0];

  ok('the blast radius is one exported predicate, not three key matches',
    /export function overrideAppliesTo\(\s*t: Transaction, key: string, type: TransactionType = 'expense',?\s*\): boolean/.test(uncat));
  ok('the store applies a merchant rule through that predicate',
    /overrideAppliesTo\(transaction, key, direction\)/.test(branch) &&
      !/t\.title\.trim\(\)\.toLowerCase\(\) === key/.test(branch),
    'a bare key match here moves rows nothing counted');
  ok('a bulk merchant rule does not forge a hand edit',
    !/userEdited/.test(code(branch)),
    'userEdited is immutable, and a default must not masquerade as an answer');
  ok('the entry sheet counts the same rows the store will move',
    /overrideAppliesTo\(t, key, transaction\.type\)/.test(sheet),
    'the "also update N entries" prompt is the only warning before the rewrite');

  // THE DIRECTION RULE ON THE PATH THAT WRITES. `overrideAppliesTo` is
  // expense-only, so an income category reaches no row through it — and the
  // reducer applied `action.category` to every row the predicate named without
  // ever asking whether the category could be there in the first place.
  // Correcting a credit to Salary and tapping "yes, update all" therefore
  // stamped `salary` onto every EXPENSE row carrying that merchant: exactly the
  // crossing `overrideFitsDirection` was written to stop, on the one path that
  // rewrites the ledger rather than reading it. Neither module is compiled by
  // any suite, so this is the only place it can be asserted.
  ok('a merchant rule is not applied across the direction it was chosen under',
    /categorySupportsType\(action\.category, direction\)/.test(branch) && /scopedMerchantOverrideKey\(key, direction\)/.test(branch),
    'a merchant rule must use its explicit direction and preserve the opposite direction');
  ok('the entry sheet asks that same question before printing a count',
    /overrideFitsDirection\((?:category|nextCategory), transaction\.type\)/.test(sheet),
    'a prompt offering "also update 5 entries" over a rule that moves none of them');
  ok('the count on the categorise list is the override predicate, not candidacy',
    /if \(!overrideAppliesTo\(t, key\)\) continue;/.test(uncat) &&
      /if \(t\.userEdited\) return false;/.test(uncat));
}

// ---------------------------------------------------------------------------
// titleEdited: a hand-typed shop name is not a parser success.
//
// parserCoverage() measures how often the parser NAMED a merchant correctly.
// `userEdited` cannot answer that — it is also set by correcting an amount or
// a date — so the narrow signal has to be written where the edit happens.
{
  const types = read('src/lib/types.ts');
  const store = read('src/lib/store.tsx');
  const editHelper = store.match(/function applyTransactionEdit\([\s\S]*?\n\}/)[0];
  // The reducer branch, not the earlier transfer-normalization switch that
  // shares the case label.
  const branch = store.match(/case 'editTransaction': \{\s*const index = state\.transactions\.findIndex[\s\S]*?\n    \}/)[0];
  const override = store.match(/case 'setMerchantOverride': \{[\s\S]*?\n    \}/)[0];

  ok('titleEdited is an optional, additive field on Transaction',
    /titleEdited\?: boolean;/.test(types),
    'existing rows must read as absent, which is correct for them');
  ok('an edit sets titleEdited only when the title actually changed',
    /const renamed = patch\.title !== undefined && patch\.title !== transaction\.title;/
      .test(editHelper),
    'editing an amount, a date or an account is not a renaming');
  ok('titleEdited stays true once set',
    /renamed \|\| transaction\.titleEdited/.test(editHelper));
  ok('a normal one-row edit does not rescan the full ledger just to prove sort order',
    /state\.transactions\.slice\(\)/.test(branch) &&
      /edited\.date !== previous\.date \? sortTxs\(transactions\) : transactions/.test(branch),
    'only an actual posting-date change may require a whole-ledger sort check');
  ok('a bulk merchant rule never claims the title was retyped',
    !/titleEdited/.test(code(override)),
    'that path does not touch titles');
}

/* ── a drill-down adds up to the figure that was tapped ───────────────
 *
 * Every route into src/app/transactions.tsx comes from a NUMBER on another
 * screen: Home's In/Out, a Flow category row, a Stats merchant row. The
 * contract is that the header on the screen you land on equals the figure you
 * touched to get there. Four separate ways it did not:
 *
 *   Home computes Out from live accounts; this screen's total did not, so
 *   archiving a card made 12,000 open as −16,000.
 *   Flow's slices come from allocationsOf; this screen read t.category, so a
 *   split charge was counted whole or dropped entirely.
 *   Stats' merchant rows are period-scoped; this screen opened all-time.
 *   Flow's slices are spending-only; this screen netted refunds off.
 */
{
  const tx = code(read('src/app/transactions.tsx'));
  const projection = code(read('src/lib/transaction-filter.ts'));
  ok('the screen uses the tested indexed filter projection', /projectTransactionFilter\(filterIndex, appliedFilters/.test(tx));

  ok('the transactions total asks ledger.ts what counts',
    /countsInTotals\(row, options\.live, options\.internal\)/.test(projection) &&
      !/!t\.isTransfer && !internal\.has/.test(tx),
    'the local spelling had no live-account check, so a hidden card kept spending');

  ok('the category filter matches every part of a split row',
    /touchesCategories\(row, filters\.categories\)/.test(projection) &&
      !/filters\.categories\.has\(/.test(projection),
    'reading t.category hides the smaller half of a split from its own list');

  ok('the total counts only the filtered categories of a split row',
    /amountInCategories\(row, filters\.categories\)/.test(projection),
    'otherwise a 400-groceries/100-dining charge adds 500 to a groceries total');

  ok('"Last 3 months" is bounded at both ends',
    /filters\.datePreset === '3months'\) \{ monthFrom = three; monthTo = options\.currentKey; \}/.test(projection) &&
      /belowMonth = monthFrom !== null && month < monthFrom/.test(projection) &&
      /aboveMonth = monthTo !== null && month > monthTo/.test(projection),
    'a bill dated next month was listed and totalled under it');

  ok('a merchant drill-down opens in the period the figure was read in',
    /datePreset: dayFromLink \? 'custom' : source === 'sms' \|\| accountFromLink \? 'all' : 'selected'/.test(tx) && !/merchantParam[^\n]*\? 'all'/.test(tx),
    'topMerchants is period-scoped; the drill-down was all-time');

  ok('a category or merchant drill-down is scoped to spending',
    /deepCategories\.length > 0 \|\| merchantParam \|\| dayFromLink\s*\n?\s*\? 'expense'/.test(tx),
    'both rows are built from isSpending, so a refund must not net off the header');

  ok('the SMS restriction is state rather than a route param',
    /useState\(source === 'sms'\)/.test(tx) &&
      /options\.smsOnly && row\.source !== 'sms'/.test(projection) &&
      !/source === 'sms' && t\.source/.test(tx),
    'a route param cannot be cleared by "Clear all filters"');
  ok('"Clear all filters" clears the SMS restriction and counts it',
    /setSmsOnly\(false\)/.test(tx) && /\(smsOnly \? 1 : 0\)/.test(tx));

  ok('"Oldest first" sorts by date rather than reversing store order',
    !/\.reverse\(\)/.test(tx),
    'sortTxs orders by date alone, so reversing gave reverse IMPORT order within a day');

  // The range is the shared date field's now: on the web it answers with a typed
  // field before it reaches the phone's calendar (run in repair/date-entry).
  ok('the custom range is usable where there is no native picker',
    /<DateRangeFields\b/.test(fs.readFileSync(path.join(ROOT, 'src/components/transaction-filter-sheet.tsx'), 'utf8')) &&
      /if \(Platform\.OS === 'web'\) \{[^}]*?return <TextField/.test(fs.readFileSync(path.join(ROOT, 'src/components/ui/date-field.tsx'), 'utf8')),
    'datetimepicker has no web build; it warns and renders null');
}

/* ── splits are read by their parts, everywhere ───────────────────────── */
{
  const { amountInCategories, touchesCategories } = require('./build/splits');
  const carrefour = {
    id: 'a',
    amountFils: 50000,
    type: 'expense',
    category: 'dining',
    splits: [
      { category: 'groceries', amountFils: 10000 },
      { category: 'dining', amountFils: 40000 },
    ],
  };
  const plain = { id: 'b', amountFils: 20000, type: 'expense', category: 'groceries' };

  ok('a split row belongs to every category it touches',
    touchesCategories(carrefour, new Set(['groceries'])) &&
      touchesCategories(carrefour, new Set(['dining'])) &&
      !touchesCategories(carrefour, new Set(['transport'])));
  ok('a split row contributes only its own part to a category total',
    amountInCategories(carrefour, new Set(['groceries'])) === 10000 &&
      amountInCategories(carrefour, new Set(['dining'])) === 40000);
  ok('a pooled slice sums exactly the parts it stands for',
    amountInCategories(carrefour, new Set(['groceries', 'dining'])) === 50000);
  ok('an unsplit row still counts whole, under its own category',
    amountInCategories(plain, new Set(['groceries'])) === 20000 &&
      amountInCategories(plain, new Set(['dining'])) === 0);
}

/* ── the trial clock cannot run backwards or overrun ──────────────────
 *
 * `trialStartTs` is a device clock reading, so it can land in the future — a
 * fast clock at first launch, a restored backup, a deliberate change. The
 * subtraction was unbounded above, and the paywall offered "your first 3 days
 * — 8 days left". */
{
  const {
    trialDaysLeft,
    TRIAL_DAYS,
    TRIAL_DURATION_MS,
    isProActive,
    localCaptureEntitlementLease,
  } = require('./build/purchases');
  const DAY = 86400000;
  const now = Date.UTC(2026, 5, 1);

  ok('a trial that has just started is the full length',
    trialDaysLeft({ trialStartTs: now }, now) === TRIAL_DAYS);
  ok('a trial that has run out is over',
    trialDaysLeft({ trialStartTs: now - 4 * DAY }, now) === 0 &&
      isProActive({ pro: false, trialStartTs: now - 4 * DAY }, now) === false);
  ok('a trial start in the future grants no more than the trial has',
    trialDaysLeft({ trialStartTs: now + 5 * DAY }, now) === TRIAL_DAYS,
    `got ${trialDaysLeft({ trialStartTs: now + 5 * DAY }, now)}`);

  const offsets = [];
  for (let d = -400; d <= 400; d += 7) offsets.push(d);
  const out = offsets.map((d) => trialDaysLeft({ trialStartTs: now + d * DAY }, now));
  ok('no clock reading produces a day count outside 0…TRIAL_DAYS',
    out.every((v) => Number.isInteger(v) && v >= 0 && v <= TRIAL_DAYS),
    out.filter((v) => v < 0 || v > TRIAL_DAYS).join(' | '));
  ok('the native local-capture trial lease keeps the original absolute deadline',
    JSON.stringify(localCaptureEntitlementLease({ trialStartTs: now, pro: false })) ===
      JSON.stringify({ expiresAtMs: now + TRIAL_DURATION_MS, lifetime: false }));
  ok('a cached purchased flag cannot mint a native lifetime lease',
    JSON.stringify(localCaptureEntitlementLease({ trialStartTs: now, pro: true })) ===
      JSON.stringify({ expiresAtMs: now + TRIAL_DURATION_MS, lifetime: false }));
  ok('founder capture is the only local lifetime grant',
    JSON.stringify(localCaptureEntitlementLease({
      trialStartTs: now,
      founderPro: true,
      pro: false,
    })) === JSON.stringify({ expiresAtMs: null, lifetime: true }));
  ok('an invalid local trial timestamp creates no native entitlement',
    localCaptureEntitlementLease({ trialStartTs: Number.NaN, pro: true }) === null);
}

/* ── a store that cannot be reached is not a customer who never paid ─── */
{
  const provider = read('src/components/superwall-billing-provider.native.tsx');
  const pro = proSurface();
  const strings = read('src/lib/i18n.ts');

  ok('restorePro keeps failure distinct from no active purchase',
    /Promise<boolean \| null>/.test(provider) &&
      /restored\.result === 'failed'\) return null/.test(provider) &&
      /return active/.test(provider));
  ok('the paywall tells an unreachable-store restore apart from no purchase found',
    /restored === null/.test(code(pro)) && /restoreFailed/.test(pro) &&
      /!restored/.test(code(pro)) && /noPurchaseFound/.test(pro));
  ok('the purchase UI is Wafra\'s own screen driving the storefront checkout',
    /billing\.purchasePro\(/.test(code(pro)) && !/presentProPaywall/.test(pro));
  ok('a completed transaction is not Pro until the entitlement confirms it',
    /verifyProEntitlement/.test(provider) &&
      /'unconfirmed'/.test(provider) &&
      /outcome === 'purchased'/.test(code(pro)) &&
      /t\('purchaseFailed'\)/.test(pro));
  ok('a price refresh cannot leave a stale figure the CTA would charge',
    /setOffers\(\[\]\);/.test(code(pro)) &&
      /const selectedOffer = offerState === 'ready'/.test(code(pro)));
  ok('a second tap in the same frame cannot start a second checkout',
    /if \(actionLatch\.current\) return;/.test(code(pro)) &&
      (code(pro).match(/actionLatch\.current = false;/g) ?? []).length === 3 &&
      (code(pro).match(/if \(actionLatch\.current\) return;/g) ?? []).length === 3);
  ok('a plan the storefront did not return is drawn as unavailable, not dropped',
    /unavailablePlanRow/.test(code(pro)) &&
      /missingPlans/.test(code(pro)) &&
      !/\.filter\(\(offer\): offer is ProPlanOffer => offer != null\)/.test(pro));
  ok('a cancelled purchase and a deferred one are not reported as failures',
    // A cancel is answered with one calm neutral line (no title, no alert box), never with the purchaseFailed notice.
    /outcome === 'cancelled'\) \{\s*setNotice\(\{ title: '', body: t\('purchaseNotCompleted'\), tone: 'neutral' \}\);\s*return;\s*\}/.test(code(pro)) &&
      !/outcome === 'cancelled'[^\n]*purchaseFailed/.test(code(pro)) &&
      /purchasePendingTitle/.test(pro) &&
      /result = await checkout\.purchase\(\)/.test(code(provider)) &&
      /result === 'cancelled'\) return result/.test(code(provider)) &&
      /result === 'pending'\) return 'pending'/.test(code(provider)));
  ok('the neutral cancel line is English and Arabic and promises nothing about charges',
    /purchaseNotCompleted: \{\s*en: '[^']+',\s*ar: '[^']*[\u0600-\u06FF][^']*',/.test(strings) &&
      !/purchaseNotCompleted: \{[^}]*(charged|refund|free of charge|خصم|مجان)/i.test(strings));
  ok('an unconfirmed entitlement never guarantees that the store charged nothing',
    !/Nothing has been charged/.test(strings) && !/لم يتم خصم أي مبلغ/.test(strings));
  ok('the paywall exposes one live announcement path instead of announcing twice',
    !/announceForAccessibility/.test(pro) && /accessibilityLiveRegion="polite"/.test(pro));
}

/* ── a background mode Apple will reject the binary for ─────────────────────
 *
 * App Store Connect refused build 1.0.0 (6) with error 90771: declaring
 * `processing` in UIBackgroundModes obliges the app to list
 * `BGTaskSchedulerPermittedIdentifiers`, and it did not.
 *
 * The honest fix was to remove the mode, not invent an identifier. `processing`
 * was added speculatively — the commit that added it called it "the
 * precondition for the relay's sync-back leg reaching the device" — but nothing
 * in this app ever calls BGTaskScheduler. The relay's wake is
 * `Notifications.registerTaskAsync`, which is a REMOTE NOTIFICATION task and
 * needs `remote-notification` alone. There is no BGTask to permit.
 *
 * Nothing local could have caught it: typecheck, lint, 3,296 assertions and a
 * web export never touch Info.plist, and the Android APK never reads
 * UIBackgroundModes. The first signal was an upload rejected 40 minutes after
 * a build finished.
 *
 * So the invariant is the pair, in both directions: `processing` obliges the
 * identifier list, and a background mode must correspond to something the app
 * actually does.
 */
{
  const app = JSON.parse(fs.readFileSync(path.join(__dirname, '../../app.json'), 'utf8'));
  const info = app.expo?.ios?.infoPlist ?? {};
  const modes = info.UIBackgroundModes ?? [];
  const ids = info.BGTaskSchedulerPermittedIdentifiers ?? [];

  ok('`processing` is declared only with the identifiers Apple demands for it',
    !modes.includes('processing') || (Array.isArray(ids) && ids.length > 0),
    'App Store Connect error 90771 — either list BGTaskSchedulerPermittedIdentifiers ' +
      'or drop the mode');

  // The other direction: identifiers listed for a mode that is not declared are
  // dead config that reads as though a scheduler is running.
  ok('no BGTaskScheduler identifiers without the mode that uses them',
    ids.length === 0 || modes.includes('processing'));

  // And a mode nothing uses is a capability claimed for nothing. This is the
  // one the rejection was really about.
  const src = fs.readFileSync(
    path.join(__dirname, '../../src/lib/background-relay.ts'),
    'utf8',
  );
  ok('the declared background mode matches how the app actually wakes',
    modes.includes('remote-notification') && /registerTaskAsync/.test(src),
    'the relay wake is a remote-notification task; that is the mode it needs');

  // `audio` is the mode iOS ties Picture in Picture to. It may be declared
  // only for the setup guide that floats over Shortcuts, and that guide floats
  // only in a binary that declares it (WafraLiveCaptureModule reads the
  // declaration back natively). It is not declared today: the guide has not
  // been seen floating on a device, and a mode for a feature a reviewer cannot
  // reach is the 2.5.4 version of the rejection above. Declare it here, in
  // infoPlist, where this test can see it; a plugin option would hide it.
  const floatingGuide = fs.readFileSync(
    path.join(__dirname, '../../src/components/ios-floating-guide-player.tsx'), 'utf8');
  const captureBridge = fs.readFileSync(
    path.join(__dirname, '../../modules/wafra-live-capture/ios/WafraLiveCaptureModule.swift'), 'utf8');
  ok('`audio` is declared only for the floating setup guide, which reads the declaration back natively',
    !modes.includes('audio') ||
      (/allowsPictureInPicture/.test(floatingGuide) && /Constant\("floatingGuideSupported"\)/.test(captureBridge)));
  ok('no plugin option adds a background mode this test cannot see',
    !(app.expo?.plugins ?? []).some((entry) => Array.isArray(entry) && entry[0] === 'expo-video' &&
      (entry[1]?.supportsPictureInPicture === true || entry[1]?.supportsBackgroundPlayback === true)),
    'declare `audio` in ios.infoPlist.UIBackgroundModes instead');
}

/* ── the one line without which neither platform can be built ───────────────
 *
 * `expo.extra.eas.projectId` is the UUID tying this checkout to a project on
 * EAS servers. EAS CLI reads it from the app config and no environment
 * variable substitutes for it, so without it `eas build --non-interactive`
 * cannot resolve what it is building.
 *
 * It was added by "Link the app to an EAS project so it can be built", and it
 * has never been on main: it lives on `integration/combine-prs` and was lost
 * in the merge that rebuilt app.json. `ios-testflight.yml` therefore could
 * never have worked from main, and the first run to get past its EXPO_TOKEN
 * check died fourteen seconds later on this instead.
 *
 * Nothing in `npm test` covered it. `scripts/check-release-config.mjs` does,
 * but that is `npm run release:check` — a command someone has to remember, at
 * release time, which is months after the line goes missing. This is the same
 * shape as the Info.plist rejection: a config value no test read, whose
 * absence only ever surfaced from a build service.
 *
 * Its reach is wider than iOS. `EXPO_PROJECT_ID` in server/wrangler.toml is
 * the relay's copy of this same UUID, and the Worker refuses push
 * registration without it — so a missing projectId also means silent
 * no-op push on both platforms.
 */
{
  const app = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../../app.json'), 'utf8'),
  ).expo ?? {};
  const projectId = app.extra?.eas?.projectId ?? '';
  ok('app.json links the app to an EAS project',
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId),
    `expo.extra.eas.projectId is ${projectId ? `"${projectId}"` : 'missing'}`);
  // The bundle identifier is the other half a build cannot start without, and
  // unlike the UUID it can never be changed after the first submission.
  ok('app.json declares the iOS bundle identifier',
    app.ios?.bundleIdentifier === 'app.wafra.ios',
    `expo.ios.bundleIdentifier is ${app.ios?.bundleIdentifier ?? 'missing'}`);

  /**
   * And the relay's copy of the same UUID is the same UUID.
   *
   * Expo's push service scopes a token to a project. The app registers under
   * `expo.extra.eas.projectId`; the Worker addresses wakes using
   * `EXPO_PROJECT_ID` from server/wrangler.toml. Two different values means
   * every wake is sent to a project the device is not registered under —
   * accepted by the API, delivered to nobody.
   *
   * There is no error to see. Capture keeps working on foreground and
   * background sync, so the only symptom is alerts arriving later than they
   * should, on a schedule nobody chose. Nothing on either side can notice,
   * because neither file can see the other; a test is the only place the two
   * are ever compared.
   */
  const wrangler = fs.readFileSync(
    path.join(__dirname, '../../server/wrangler.toml'),
    'utf8',
  );
  // The [vars] assignment, not the prose above it — the comment block there
  // spells out a placeholder UUID, and a scan that could not tell them apart
  // would pass on the documentation rather than the configuration.
  const relayId = wrangler
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .map((line) => line.match(/^\s*EXPO_PROJECT_ID\s*=\s*"([^"]+)"/)?.[1])
    .find(Boolean) ?? '';
  ok('the relay is pointed at the same EAS project as the app',
    relayId === projectId,
    `wrangler.toml has ${relayId || '(unset — the Worker registers no push tokens)'}, app.json has ${projectId}`);
}

/* ── a workflow that GitHub cannot load fails silently ──────────────────────
 *
 * `feedback-agent.yml` answers `repository_dispatch`, and it referenced the
 * bare `inputs` context — a named value GitHub only recognises for
 * `workflow_dispatch` and `workflow_call`. Expressions are validated when the
 * file is LOADED, not when a job runs, so the whole workflow was rejected: it
 * never registered, `repository_dispatch` matched nothing, and the only
 * outward sign was a zero-second failed run with no jobs appearing on pushes
 * to a workflow that does not trigger on push.
 *
 * Meanwhile the relay reported `dispatched: true` and was right to — GitHub
 * accepted the dispatch. There was simply no workflow behind it. Nothing in
 * this repository could have caught that, which is what this is for.
 *
 * `github.event.inputs.<name>` is the form that works under every trigger,
 * because it reads the event payload rather than a context that may not
 * exist. It is null for a repository_dispatch run, which is exactly what the
 * `||` fallbacks want.
 */
{
  const dir = path.join(__dirname, '../../.github/workflows');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)) : [];
  ok('the workflow directory is readable', files.length > 0, dir);

  const offenders = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    // WHICH triggers this workflow declares, read off the `on:` block rather
    // than guessed from the whole file — "push:" appears in prose in several
    // of these, and a comment must not decide whether a workflow is valid.
    const onBlock = (() => {
      const lines = text.split('\n');
      const at = lines.findIndex((l) => /^on:\s*$/.test(l));
      if (at < 0) return '';
      const out = [];
      for (let i = at + 1; i < lines.length; i += 1) {
        if (/^\S/.test(lines[i])) break;
        out.push(lines[i]);
      }
      return out.join('\n');
    })();
    const triggers = (onBlock.match(/^ {2}([a-z_]+):/gm) ?? []).map((m) => m.trim().slice(0, -1));
    // `inputs` is a recognised named value ONLY for these two. A workflow that
    // declares nothing else may use it and is correct; one that declares
    // anything else alongside cannot, and GitHub rejects the whole file.
    const inputsAreValid =
      triggers.length > 0 && triggers.every((t) => t === 'workflow_dispatch' || t === 'workflow_call');
    if (inputsAreValid) continue;
    // Inside ${{ }} only; `inputs.foo` in a comment or a shell line is prose.
    for (const expr of text.match(/\$\{\{[^}]*\}\}/g) ?? []) {
      if (/(^|[^.\w])inputs\s*\./.test(expr)) offenders.push(`${file}: ${expr.trim()}`);
    }
  }
  /**
   * And `runner` before the steps that own it.
   *
   * The same failure a second time, from a different context. `WORK: ${{
   * runner.temp }}/feedback` in a job-level `env:` block is not a runtime
   * error — `runner` exists only inside a step, so GitHub refused the whole
   * file and the workflow never registered. The dispatch was accepted and
   * matched nothing, exactly as before, and a schema validator passes it
   * happily because the shape is fine and only the context is wrong.
   *
   * Checked positionally: a `runner.` expression must come after the `steps:`
   * that introduces the scope it lives in. That under-reports in a file whose
   * SECOND job declares env after the first job's steps — it would be missed —
   * and it is still worth having, because the shape it does catch is the one
   * that has now cost two deploys.
   */
  const earlyRunner = [];
  for (const file of files) {
    const lines = fs.readFileSync(path.join(dir, file), 'utf8').split('\n');
    let stepsAt = -1;
    lines.forEach((raw, n) => {
      // Comments stripped first — a whole-line one, and a trailing one. The
      // comment on the very line this check exists to protect NAMES the thing
      // it forbids, and a scan that cannot tell prose from code would force
      // that explanation to be deleted to stay green. The SQLCipher step-order
      // check in db.test.js was broken the same way, by the same author, an
      // hour earlier.
      const line = /^\s*#/.test(raw) ? '' : raw.replace(/\s+#.*$/, '');
      if (stepsAt < 0 && /^\s{4}steps:\s*$/.test(line)) stepsAt = n;
      if (!/\$\{\{[^}]*(^|[^.\w])runner\s*\./.test(line)) return;
      if (stepsAt < 0 || n < stepsAt) earlyRunner.push(`${file}:${n + 1}`);
    });
  }
  /**
   * And an `env:` value that only LOOKS like a variable.
   *
   * `WORK: ${RUNNER_TEMP}/feedback` in a job-level `env:` block is a literal
   * string — GitHub passes env values through verbatim and no shell ever sees
   * them. `$WORK` therefore expanded to the characters `${RUNNER_TEMP}/feedback`,
   * a RELATIVE path, and the feedback report was written inside the git
   * workspace instead of the runner's temp directory. A `git add -A` two steps
   * later would have committed a user's bank SMS into a public pull request.
   *
   * Nothing failed. The directory was created, the file was written, the run
   * reached the agent. Only the location was wrong, and the only place it was
   * visible was one line of an env dump in the log.
   *
   * `${{ ... }}` is a GitHub expression and is fine; `${NAME}` and `$NAME` are
   * shell syntax and belong in a `run:` block, or in `$GITHUB_ENV` written by
   * one.
   */
  const literalEnv = [];
  for (const file of files) {
    const lines = fs.readFileSync(path.join(dir, file), 'utf8').split('\n');
    let inEnv = false;
    let envIndent = 0;
    lines.forEach((raw, n) => {
      const line = /^\s*#/.test(raw) ? '' : raw.replace(/\s+#.*$/, '');
      const opens = line.match(/^(\s*)env:\s*$/);
      if (opens) { inEnv = true; envIndent = opens[1].length; return; }
      if (inEnv && line.trim() && (line.length - line.trimStart().length) <= envIndent) inEnv = false;
      if (!inEnv) return;
      // `${{ }}` first, so a GitHub expression is never mistaken for a shell one.
      const withoutExpressions = line.replace(/\$\{\{[^}]*\}\}/g, '');
      if (/\$\{?[A-Za-z_][A-Za-z0-9_]*\}?/.test(withoutExpressions)) {
        literalEnv.push(`${file}:${n + 1} ${line.trim()}`);
      }
    });
  }
  ok('no env: value expects a shell to expand it',
    literalEnv.length === 0,
    literalEnv.slice(0, 3).join(' | '));

  ok('no workflow reads the runner context outside a step',
    earlyRunner.length === 0,
    earlyRunner.slice(0, 3).join(' | '));

  ok(`no workflow reads the bare inputs context (${files.length} files)`,
    offenders.length === 0,
    offenders.slice(0, 3).join(' | '));
}

/* ── uncertain inspectors can reach review, never automatic import ─────── */
{
  const shipping = [...sources('src'), ...sources('server/src')];
  const alertConsumers = shipping
    .filter((file) => !file.endsWith(`${path.sep}alert-draft.ts`) &&
      !file.endsWith(`${path.sep}alert-market-pack-types.ts`) &&
      !file.endsWith(`${path.sep}alert-semantics.ts`))
    .filter((file) => /(?:from\s+|require\(\s*|import\(\s*)['"][^'"]*alert-draft['"]/.test(
      fs.readFileSync(file, 'utf8'),
    ));
  const metadataConsumers = shipping
    .filter((file) => !file.endsWith(`${path.sep}alert-draft.ts`) &&
      !file.endsWith(`${path.sep}currency-metadata.ts`) &&
      !file.endsWith(`${path.sep}ledger-money.ts`) &&
      !file.endsWith(`${path.sep}alert-market-pack-types.ts`) &&
      !file.endsWith(`${path.sep}alert-rollout.ts`))
    .filter((file) => /(?:from\s+|require\(\s*|import\(\s*)['"][^'"]*currency-metadata['"]/.test(
      fs.readFileSync(file, 'utf8'),
    ));
  const marketReviewConsumers = shipping
    .filter((file) => !file.endsWith(`${path.sep}alert-semantics.ts`) &&
      !file.endsWith(`${path.sep}alert-market-packs.ts`) &&
      !file.endsWith(`${path.sep}alert-market-packs.us-eu.ts`) &&
      !file.endsWith(`${path.sep}alert-market-packs.india-me.ts`) &&
      !file.endsWith(`${path.sep}alert-market-detection.ts`) &&
      !file.endsWith(`${path.sep}alert-rollout.ts`))
    .filter((file) => /(?:from\s+|require\(\s*|import\(\s*)['"][^'"]*(?:alert-semantics|alert-market-packs|alert-rollout)['"]/.test(
      fs.readFileSync(file, 'utf8'),
    ));
  const launchFallback = read('src/lib/unparsed-launch-alert.ts');
  const parserResearch = read('src/lib/parser-research.ts');
  const parserResearchContract = read('src/lib/parser-research-contract.ts');
  const capture = read('src/lib/auto-import.ts');
  const reviewDraftModules = new Set([
    'unparsed-launch-alert.ts', 'parser-research.ts', 'universal-dates.ts',
    'universal-fields.ts', 'universal-money.ts', 'universal-types.ts',
    // The on-device semantic layer sees deterministic spans only to replace
    // them with typed placeholders before anything is embedded; it is a
    // redactor, and its own contract below keeps it away from ledger writers.
    'local-semantic-model.ts',
    // Per-user learned formats ground the confirmed amount on a draft money
    // token; they store slot types and anchors only, never message text.
    'learned-alert-formats.ts',
    // Source selection is read-only and cannot write the ledger or call a provider.
    'ai-alert-source-contract.ts',
    'private-alert-formats.ts',
    'private-alert-format-review.ts',
    'alert-source-ownership.ts',
    // Review routing normalizes shaped letters; it cannot inspect raw drafts.
    'launch-alert-parser.ts',
    // The reader of alerts itself: while it reads one message, that message's
    // clauses are split once. It takes no draft and gives none.
    'universal-parser.ts',
  ]);
  ok('drafts reach only the reviewed extraction modules and isolated research redactor',
    alertConsumers.length === reviewDraftModules.size &&
      alertConsumers.every((file) => reviewDraftModules.has(path.basename(file))),
    alertConsumers.join(' | '));
  const routingSource = read('src/lib/launch-alert-parser.ts');
  const ts = require('typescript');
  const usesOnlyDraftNormalizer = (source) => {
    const ast = ts.createSourceFile('routing.ts', source, ts.ScriptTarget.Latest, true);
    const fromDraft = (node) => node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) &&
      /(?:^|\/)alert-draft(?:\.ts)?$/.test(node.moduleSpecifier.text);
    const imports = ast.statements.filter((node) => ts.isImportDeclaration(node) && fromDraft(node));
    const exports = ast.statements.filter((node) => ts.isExportDeclaration(node) && fromDraft(node));
    const clause = imports[0]?.importClause;
    const bindings = clause?.namedBindings;
    return imports.length === 1 && exports.length === 0 && clause && !clause.name && bindings &&
      ts.isNamedImports(bindings) && bindings.elements.length === 1 &&
      bindings.elements[0].name.text === 'normalizeAlertText' && !bindings.elements[0].propertyName &&
      !/\binspectAlertDraft\b/.test(source) &&
      !/(?:require|import)\(\s*['"][^'"]*alert-draft['"]/.test(source);
  };
  ok('Review routing imports only the length-preserving draft normalizer',
    usesOnlyDraftNormalizer(routingSource));
  ok('the routing dependency boundary refuses namespace, default and extra draft access',
    ["import * as draft from '@/lib/alert-draft';", "import draft from '@/lib/alert-draft';",
      "import { inspectAlertDraft } from '@/lib/alert-draft';",
      "export { inspectAlertDraft } from '@/lib/alert-draft';", "import '@/lib/alert-draft';"]
      .every((extra) => !usesOnlyDraftNormalizer(routingSource + '\n' + extra)));
  ok('the Gulf fallback can reach only the explicit encrypted review path',
    !/(?:from\s+|require\(\s*|import\(\s*)['"][^'"]*(?:store|import-plan|ledger-import)['"]/.test(
      launchFallback,
    ) &&
      /prepareLaunchReviewAlert/.test(capture) &&
      /reviewCandidates\.push\(\{ \.\.\.reviewPrepared, \.\.\.identity \}\)/.test(capture),
    'an uncertain alert must never become parsed or mutate the ledger directly');
  ok('parser research cannot mutate the ledger or perform its own network request',
    !/(?:fetch\s*\(|https?:|XMLHttpRequest|WebSocket|(?:from\s+|require\(\s*|import\(\s*)['"][^'"]*(?:store|import-plan|ledger-import))/.test(
      parserResearch,
    ) && /rawMessages: false/.test(parserResearchContract) &&
      /timestamps: false/.test(parserResearchContract));
  const extraMetadataConsumers = new Set([
    // The native preview validates source units; its preference snapshot
    // validates the selected exponent without accessing ledger rows.
    'ios-background-alert-parser.ts',
    'ios-native-parser-context.ts',
    'ledger-currency-sheet.tsx',
    'launch-alert-parser.ts',
    'universal-money.ts',
    'transfer-reconciliation.ts',
    // Exponent-correct foreign originals and exact FX conversion.
    'fx.ts',
    // The unproven-format policy validates the principal amount's exponent.
    'best-effort-autopost.ts',
    // Any ISO purchase currency is read at its own exponent; outside the
    // offline table it converts only with a dated rate or waits in Review.
    'sms-parser.ts',
    // A refund headline's money subject recognizes ISO currency tokens.
    'credit-settlement-guards.ts',
    // Completion proof locates stated price/FX boundaries without choosing,
    // converting or changing the selected amount or its currency.
    'principal-posting-guards.ts',
    // Learned formats re-check exponents.
    'learned-alert-formats.ts',
    // Gulf-neighbour posting checks the launch grammar's original amount is
    // at its own currency's exponent (KWD/BHD/OMR three, QAR two).
    'gulf-neighbour-alerts.ts',
    'private-alert-formats.ts',
    // A layout the person confirmed keeps its sum at the ledger currency's exponent; what it reads is posted by the scanner.
    'private-alert-format-runtime.ts',
    // Balance-chain induction reads each figure at its currency's exponent
    // to close b(n) = b(n-1) ± a(n) exactly; it never writes the ledger.
    'template-induction.ts',
    // Shared shapes only check a downloaded currency code has a known exponent;
    // they carry no amount and never write the ledger.
    'shared-alert-formats.ts',
    // Library patterns check a currency code has a known exponent and read the
    // amount figure at it; matching only proposes, posting is privateAlertFormatPosting's.
    'format-library.ts',
    // Logo lookup strips "AED 55.00"-style amount text from a merchant name; it reads codes only, never money.
    'merchant-logo-resolver.ts',
    // The worldwide reader reads each figure at its own currency's exponent (dinars three, yen none); it never posts.
    'world-money.ts',
    // Whose dollar a "$" is, by the code, country or name printed beside it. It reads codes only and never an amount's worth.
    'money-sign.ts',
    // Only the letters of scripts written without spaces, to find a shop's name in another alert; no currency and no money.
    'notice-copies.ts',
    // What a bank says became of a payment: a sentence with a figure of its own is about other money. It reads codes only.
    'stated-outcome.ts',
  ]);
  ok('ISO metadata is confined to currency routing, exact money and transfer evidence validation',
    metadataConsumers.length === extraMetadataConsumers.size && metadataConsumers.every((file) => extraMetadataConsumers.has(path.basename(file))),
    metadataConsumers.join(' | '));
  // The universal extractor reads market packs to inspect alerts; template
  // certification reads them only to refuse a market-inconsistent currency;
  // the money extractor reads only a routed pack's own transaction labels.
  // Best-effort posting reads a pack's unsettled wording and its pays-into-reader
  // labels only to refuse or hold a row; posting stays the caller's.
  // None may write the ledger or reach the network.
  const marketReviewModules = new Set(['universal-parser.ts', 'universal-template-certification.ts', 'universal-money.ts', 'launch-alert-parser.ts', 'best-effort-autopost.ts']);
  const directWriterOrTransport = /(?:fetch\s*\(|XMLHttpRequest|WebSocket|(?:from\s+|require\(\s*|import\(\s*)['"][^'"]*(?:store|import-plan|ledger-import))/;
  ok('global review semantics have no direct ledger writer or network transport',
    marketReviewConsumers.length === marketReviewModules.size &&
    marketReviewConsumers.every((file) => marketReviewModules.has(path.basename(file)) &&
      !directWriterOrTransport.test(fs.readFileSync(file, 'utf8'))) &&
    /decision: 'review' \| 'ignore'/.test(read('src/lib/universal-types.ts')),
    marketReviewConsumers.join(' | '));
}

/* ── a manual workflow run cannot bypass third-party-AI consent ─────────── */
{
  const root = path.join(__dirname, '../..');
  const workflow = fs.readFileSync(
    path.join(root, '.github/workflows/feedback-agent.yml'),
    'utf8',
  );
  const prompt = fs.readFileSync(
    path.join(root, '.github/scripts/feedback-prompt.mjs'),
    'utf8',
  );
  const input = read('.github/scripts/feedback-input.mjs');
  const publisher = read('.github/scripts/feedback-publish.mjs');
  ok('generation and publication each validate original consent through trusted input code',
    /Verify explicit third-party AI consent/.test(workflow) &&
    /feedback-input\.mjs/.test(workflow) &&
    /item\.aiReviewConsent !== true/.test(input) &&
    /diagnostic\?\.delivery\?\.thirdPartyAi !== true/.test(input) &&
    /validateFeedback\(/.test(input) && /await fetchFeedbackItem\(/.test(publisher));
  ok('the prompt builder independently refuses reports without AI consent',
    /item\.aiReviewConsent !== true/.test(prompt) &&
    /diagnostic\?\.delivery\?\.thirdPartyAi !== true/.test(prompt) &&
    /process\.exit\(1\)/.test(prompt));
}

/* ── what the prompt demands, the flags must permit ─────────────────────────
 *
 * feedback-agent.yml hands the agent a prompt that requires it to run
 * `npm test` and to write `$RUNNER_TEMP/feedback/SUMMARY.md`. The flags it ran
 * under granted neither: `--permission-mode acceptEdits` allows unprompted
 * file edits inside the checkout and nothing more — no shell, and nothing
 * outside the workspace — and `--print` means there is no human to approve
 * either one, so both were refused mid-turn.
 *
 * Nothing about that looked like a misconfiguration. The agent found a real
 * defect, added a real failing test, wrote a real fix, and the red-then-green
 * gate went green on all of it. The run then died at the summary gate, seven
 * minutes and two full suite runs later, and the only account of why was one
 * sentence of the agent's own prose in the log.
 *
 * These two files are edited independently — one is YAML, one is a template
 * string — and the coupling between them is invisible in either. So it is
 * asserted: read what the prompt asks for out of the prompt, and require the
 * workflow to grant exactly that.
 */
{
  const root = path.join(__dirname, '../..');
  const wfPath = '.github/workflows/feedback-agent.yml';
  const promptPath = '.github/scripts/feedback-prompt.mjs';
  const prompt = fs.readFileSync(path.join(root, promptPath), 'utf8');
  // Whole-line comments dropped before anything is matched. The comment block
  // above this check, and the one in the workflow, both NAME the flags at
  // issue; a scan that cannot tell prose from code would force the
  // explanations to be deleted to stay green. Third time this file has had to
  // learn that.
  const wf = fs.readFileSync(path.join(root, wfPath), 'utf8')
    .split('\n')
    .map((line) => (/^\s*#/.test(line) ? '' : line))
    .join('\n');

  // Anchored on the invocation itself, not on the flags appearing anywhere in
  // the file, so a flag mentioned in prose cannot satisfy it.
  const invocation = (wf.match(/^\s*claude \$CLAUDE_ARGS\b.*$/m) ?? [''])[0];
  const args = (wf.match(/^\s*CLAUDE_ARGS:\s*'([^']*)'/m) ?? [null, ''])[1];
  ok('the agent is actually invoked', invocation.length > 0 && args.length > 0, wfPath);

  // The prompt names the summary as a path under the work directory it is
  // given. A path outside the checkout needs --add-dir; the CLI refuses to
  // write there otherwise, and refuses quietly enough that the first sign is
  // a missing file two steps later.
  const writesOutsideCheckout = /\$\{workDir\}\/SUMMARY\.md/.test(prompt);
  ok('the prompt asks for a summary outside the checkout', writesOutsideCheckout, promptPath);
  ok('the agent is given access to the directory the prompt tells it to write into',
    !writesOutsideCheckout || /--add-dir\s+"\$WORK"/.test(invocation),
    `${wfPath}: claude ... --add-dir "$WORK"`);

  // Same shape for the shell. `acceptEdits` is not a superset of Bash.
  const bypass = /--permission-mode\s+bypassPermissions|--dangerously-skip-permissions/.test(args);
  // Variadic, so the list runs from the flag to the next one. Commas are split
  // as well as spaces: the CLI accepts both spellings, and a guard that
  // understood only one would fail a correct file.
  const allowed = [];
  for (const token of ((args.match(/--allowed-tools\s+(.*)$/) ?? [null, ''])[1]).split(/[\s,]+/)) {
    if (!token) continue;
    if (token.startsWith('--')) break;
    allowed.push(token);
  }
  const needsShell = /npm test/.test(prompt);
  ok('the prompt requires the agent to run the suite', needsShell, promptPath);
  ok('the agent is permitted the shell the prompt requires',
    !needsShell || bypass || allowed.includes('Bash'),
    `${wfPath}: CLAUDE_ARGS = ${args}`);
  // Write is separately gated from Edit, and SUMMARY.md is a new file.
  ok('the agent is permitted to create files, not only edit them',
    bypass || (allowed.includes('Write') && allowed.includes('Edit')),
    `${wfPath}: CLAUDE_ARGS = ${args}`);

  /**
   * And the agent's own prose stays off the public log.
   *
   * Rule 1 at the top of that workflow is that the user's words do not leave
   * the runner, and the file broke it: the agent's stdout was `| tee`'d, so
   * every sentence it wrote after reading a bank alert went straight into an
   * Actions log that is as public as the repository. The verbatim gate cannot
   * help — it guards the pull request body and the diff, both of which come
   * later. Redirect, never tee.
   */
  ok('the agent output is captured, not published',
    />\s*"\$WORK\/agent\.log"/.test(invocation) && !/\btee\b/.test(invocation),
    `${wfPath}: ${invocation.trim()}`);

  // A refused PR leaves a uniquely named branch. Its safe identifier is
  // reported without reprinting candidate prose or server error bodies.
  const publisher = read('.github/scripts/feedback-publish.mjs');
  ok('a refused draft reports its surviving checked branch without publishing raw output',
    /Draft PR creation failed; the checked branch remains at/.test(publisher) &&
    /feedback\/\$\{feedbackId\}-\$\{runId\}-\$\{attempt\}/.test(publisher) &&
    !/cat "\$WORK\/(?:agent\.log|pr-body\.md)"/.test(wf));

}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
