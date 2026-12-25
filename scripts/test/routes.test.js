/**
 * Every route the app navigates to must have a file behind it.
 *
 * expo-router resolves a name with no file to "Unmatched Route". There is no
 * compile error and no warning — the string is just a string — so a screen
 * that was renamed or moved leaves working-looking buttons that can only
 * fail, and nobody finds out until a user taps one.
 *
 * This has now happened twice. First a root `bills` screen kept its <Stack>
 * entry after bills.tsx moved into (tabs). Then a budget warning's own "See
 * the breakdown" button pointed at `/budgets`, which has never existed at
 * all — the one button on the one card the app puts in front of you when
 * you overspend.
 */
const fs = require('fs');
const path = require('path');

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

const APP = path.join(__dirname, '../../src/app');
const SRC = path.join(__dirname, '../../src');

/** Every route expo-router will resolve, from the files on disk. */
function routes(dir = APP, prefix = '') {
  const out = new Set();
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // A (group) directory does not appear in the URL.
      const next = /^\(.*\)$/.test(entry.name) ? prefix : `${prefix}/${entry.name}`;
      for (const r of routes(full, next)) out.add(r);
      continue;
    }
    if (!/\.tsx?$/.test(entry.name)) continue;
    const base = entry.name.replace(/\.tsx?$/, '');
    if (base === '_layout') continue;
    out.add(base === 'index' ? prefix || '/' : `${prefix}/${base}`);
  }
  return out;
}

const available = routes();
ok('the route table was read off disk', available.size >= 8, [...available].join(' '));
ok('the tab routes are there', ['/', '/flow', '/bills', '/wallet'].every((r) => available.has(r)),
  [...available].join(' '));

ok('card and review routes retain their serializable IDs',
  /useLocalSearchParams<\{ card\?: string \}>/.test(
    fs.readFileSync(path.join(SRC, 'app/cards.tsx'), 'utf8'),
  ) &&
  /pathname: '\/add-transaction', params: \{ reviewId: item\.id \}/.test(
    fs.readFileSync(path.join(SRC, 'app/review-alerts.tsx'), 'utf8'),
  ));

ok('Wallet opens cards by serializable account ID on a normal row press',
  /const openAccount = \(account: Account\)[\s\S]{0,240}router\.push\(`\/card\?id=\$\{encodeURIComponent\(account\.id\)\}`\)/.test(
    fs.readFileSync(path.join(SRC, 'app/(tabs)/wallet.tsx'), 'utf8'),
  ));

{
  // Accuracy is a local review/correction flow in the public app. It never
  // shares retained messages or card diagnostic reports.
  const accuracy = fs.readFileSync(path.join(APP, 'accuracy.tsx'), 'utf8');
  ok('Improve Accuracy sends named uncategorised shops to the local sorter',
    /uncategorized\.length > 0[\s\S]{0,300}router\.push\('\/categorise'\)/.test(accuracy));
  ok('Improve Accuracy has no diagnostic sharing actions',
    !/shareUnread|shareCards|Share\.share|shareText\(/.test(accuracy));

  const feedback = fs.readFileSync(path.join(APP, 'feedback.tsx'), 'utf8');
  ok('Parser Research remains gated to internal and test builds',
    /isParserResearchBuild\(\)[\s\S]{0,500}router\.push\('\/parser-research'/.test(feedback));

  // Erase (and its last-owner recovery) moved to Settings → Data and help.
  const settings = fs.readFileSync(path.join(APP, 'settings.tsx'), 'utf8') +
    fs.readFileSync(path.join(APP, 'settings-data.tsx'), 'utf8');
  ok('last-owner recovery can still reach Trusted Devices',
    /last_owner[\s\S]{0,800}router\.push\('\/trusted-devices'/.test(settings));
  // The redesign gives Trusted devices & family an ordinary Privacy row.
  ok('Trusted Devices is an ordinary Settings row on phones',
    /Platform\.OS !== 'web' && linkRow\(\s*copy\.trustedRow[\s\S]{0,160}router\.push\('\/trusted-devices'\)/.test(settings));
}

/** Every file under src/, so nothing is missed by only checking screens. */
function sources(dir = SRC) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sources(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

{
  // Literal router.push('/x') / router.replace('/x') targets. Template
  // literals are skipped deliberately: their path is not knowable here, and
  // a test that guessed at them would be worse than one that says so.
  const bad = [];
  for (const file of sources()) {
    const text = fs.readFileSync(file, 'utf8');
    const re = /router\.(?:push|replace)\(\s*'([^']+)'/g;
    let m;
    while ((m = re.exec(text))) {
      const route = m[1].split('?')[0];
      if (!available.has(route)) bad.push(`${path.relative(SRC, file)} → ${route}`);
    }
  }
  ok('every route the app pushes to exists', bad.length === 0, bad.join(' | '));
}

{
  // The insight destinations are declared as a list precisely so this can
  // check them — they are reached through a variable, so the scan above
  // cannot see them.
  const text = fs.readFileSync(path.join(SRC, 'lib/insights.ts'), 'utf8');
  const decl = text.match(/INSIGHT_DESTINATIONS = \[([^\]]*)\]/);
  ok('the insight destinations are declared in one place', !!decl);
  const declared = decl ? [...decl[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
  const bad = declared.filter((r) => !available.has(r));
  ok('every insight destination exists', declared.length > 0 && bad.length === 0, bad.join(' | '));

  // Every href goes through `dest()`, whose first argument is a plain literal.
  // That is the whole reason the helper exists: a template literal assembled
  // at the call site would carry a real route AND be invisible here, which is
  // how "/budgets" survived for months.
  const used = [...text.matchAll(/\bdest\(\s*'([^']+)'/g)].map((m) => m[1]);
  ok('every insight destination is built from a declared route', used.length > 0
    && used.every((r) => declared.includes(r)), used.filter((r) => !declared.includes(r)).join(' | '));

  // Every insight the builder can produce must carry one. An insight without
  // an href still draws no chevron, but the "See the breakdown" button on Home
  // is unconditional and falls back to '/flow'.
  const pushed = (text.match(/insights\.push\(\{/g) ?? []).length;
  const withHref = (text.match(/href: dest\(/g) ?? []).length;
  ok(`every insight the builder pushes carries a destination (${withHref} of ${pushed})`,
    pushed > 0 && withHref === pushed);

  /**
   * And none of them may be '/flow'.
   *
   * "Worth knowing" is rendered ON Flow, so `router.push('/flow')` from a card
   * there is a no-op: the row keeps its chevron and does nothing, forever.
   * That is the state the app was left in after the /stats and /budgets fix —
   * the dead route became a dead tap, which no route table can catch.
   */
  ok('no insight sends you to the screen the insight list is drawn on',
    !used.includes('/flow'), used.filter((r) => r === '/flow').join(' | '));
}

/**
 * Settings: what a control PROMISES has to be what it does.
 *
 * A chevron is this app's "a screen opens here" affordance, and Settings had
 * three rows wearing one while doing something else. Country cycled the market
 * pack on a single tap — the same stored 125050 fils printing "AED 1,250.50"
 * before it and "SAR 1,250.50" after, nothing converted, no confirmation.
 * Language did the same to the whole UI and mirrored the layout, so a mis-tap
 * left the escape route unreadable. And "Erase all data" sat one hairline
 * below "Sort your shops" wearing the same chevron, separated only by colour.
 *
 * None of that is reachable from a unit test — it is layout, and the failure
 * is a user's thumb. What IS reachable is the shape of the file, so this
 * checks the shape: that the mutating cycles are gone, that the destructive
 * action stands at the end under its own heading and only opens a
 * confirmation, and that a row which leads to the paywall says so before it
 * is tapped rather than after.
 */
{
  // Settings is the main list plus its Data and help sub-screen, drawn with
  // the shared row shapes; the inventory holds across all three files.
  const settings = fs.readFileSync(path.join(SRC, 'app/settings.tsx'), 'utf8') + '\n' +
    fs.readFileSync(path.join(SRC, 'app/settings-data.tsx'), 'utf8') + '\n' +
    fs.readFileSync(path.join(SRC, 'components/settings-rows.tsx'), 'utf8');
  // Search has the same labels. Order checks apply to actual rendered controls.
  const settingsRows = settings.slice(settings.indexOf('<React.Fragment>'));
  const at = (needle) => settingsRows.indexOf(needle);

  const settingsInventory = [
    ['Pro summary', /testID="settings-pro-card"[\s\S]{0,300}router\.push\('\/pro'\)/],
    ['daily notifications', /toggleDailySummary\(next\)/],
    ['per-charge notifications', /toggleInstantAlerts\(next\)[\s\S]*paymentAlerts\.setEnabled\(next\)/],
    ['SMS capture', /toggleSms/],
    ['iPhone local capture', /setIosAutomaticCapture/],
    ['history recovery', /beginHistoryImport\(\)[\s\S]*confirmIosCaptureRecovery/],
    // Design language E: a gated row names its feature; a non-Pro tap opens
    // the in-context Pro sheet instead of leaving for /pro (pro-gate.ts).
    ['bank notification import', /gated\('notifications', onNotificationAccess\)/],
    ['saved privacy preference review', /reviewLegacyPrivacyPreference[\s\S]*privacyLegacyReview/],
    ['App Lock', /toggleAppLock/],
    ['retention and security', /privacyRetentionExact[\s\S]*privacySecurityExact/],
    ['Review Alerts', /router\.push\('\/review-alerts'\)/],
    ['Sort Shops', /router\.push\('\/categorise'\)/],
    ['Improve Accuracy', /router\.push\('\/accuracy'\)/],
    ['backup and restore', /backupJson[\s\S]*restoreFromFile/],
    ['CSV and PDF exports', /exportCsv[\s\S]*setReportScopeSheet\(true\)/],
    ['internal launch export', /isInternalLaunchDiagnosticsEnabled\(\)[\s\S]*exportLaunchMetrics/],
    ['appearance', /setPreferenceSheet\('appearance'\)/],
    ['ledger currency', /setCurrencySheetVisible\(true\)/],
    ['language', /setPreferenceSheet\('language'\)/],
    ['feedback', /router\.push\('\/feedback'\)/],
    ['public links', /configuredPublicUrl\('privacyPolicyUrl'\)[\s\S]*configuredPublicUrl\('termsOfUseUrl'\)[\s\S]*configuredPublicUrl\('supportUrl'\)/],
    ['founder brand gate', /isFounderUnlockBuild\(\)[\s\S]*onFounderLogoTap\(\)[\s\S]*<WafraMark/],
    ['destructive erase', /<SettingsLinkRow\s+title=\{t\('eraseAll'\)\}[\s\S]{0,200}tone="danger"[\s\S]{0,120}onPress=\{confirmErase\}/],
  ];
  const missingSettingsInventory = settingsInventory
    .filter(([, pattern]) => !pattern.test(settings))
    .map(([name]) => name);
  ok(`Settings retains its complete capability inventory (${settingsInventory.length})`,
    missingSettingsInventory.length === 0, missingSettingsInventory.join(' | '));

  ok('appearance, language and ledger currency open explicit controls instead of mutating rows directly',
    !/cycleMarket|cycleLanguage/.test(settings) &&
      /<ChoiceSheet[\s\S]{0,500}visible=\{preferenceSheet === 'appearance'\}[\s\S]{0,500}options=\{appearanceChoices\}/.test(settings) &&
      /<ChoiceSheet[\s\S]{0,500}visible=\{preferenceSheet === 'language'\}[\s\S]{0,500}options=\{languageChoices\}/.test(settings) &&
      /<LedgerCurrencySheet[\s\S]{0,400}visible=\{currencySheetVisible\}/.test(settings));

  /**
   * And the picker may not be an alert.
   *
   * The first fix for the cycles used `Alert.alert` with one button per
   * option, which looked right and was inert where it mattered:
   * react-native-web's Alert is `static alert() {}` — an empty method, no
   * warning, no error — so in the web export both rows opened nothing at all.
   * That is strictly worse than the cycle it replaced, and it shipped green
   * because the unit test above pinned the alert as the fix. Android also
   * draws at most three alert buttons, which two country packs plus Cancel
   * already exhausts. Pin the sheet, not the alert.
   */
  ok('the region pickers are drawn, not delegated to Alert',
    !/const chooseMarket|const chooseLanguage|const chooseExpenseReportPeriod/.test(settings));

  ok('ledger currency opens a real picker rather than cycling the value',
    /setCurrencySheetVisible\(true\)/.test(settings) &&
      /<LedgerCurrencySheet[\s\S]{0,400}onSelect=\{setLedgerMoney\}/.test(settings));

  ok('ledger currency becomes visibly locked once money exists instead of silently relabelling it',
    /const ledgerCurrencyLocked = ledgerStateHasMoney\(state\)/.test(settings) &&
      /ledgerCurrencyLocked \? \([\s\S]{0,700}ledgerCurrencyPermanentHint/.test(settings) &&
      /<Icon name="lock"/.test(settings));

  ok('both languages are named in the language picker',
    /LANGUAGE_NAMES = \{ en: 'English', ar: '[^']+' \}/.test(settings) &&
      /\(\['en', 'ar'\] as const\)\.map\(/.test(settings));

  // The row now answers "which language am I in", which the old subtitle
  // ("English · العربية is available instantly") never did.
  ok('the language row shows the language that is on',
    /linkRow\(t\('language'\)[\s\S]{0,400}value: languagePreference === 'system'[\s\S]{0,180}LANGUAGE_NAMES\[language\]/
      .test(settings));

  ok('ledger backup and restore remain available without Pro',
    /linkRow\(copy\.backupTitle, copy\.backupDetail, backupJson/.test(settings) &&
      /linkRow\(copy\.restoreTitle, copy\.restoreDetail, restoreFromFile/.test(settings) &&
      !/gated\(backupJson|gated\(restoreFromFile/.test(settings));

  const cards = fs.readFileSync(path.join(SRC, 'app/cards.tsx'), 'utf8');
  ok('Payment cards names stored instruments and keeps their details accessible',
    /const cardsNav: BandNav = \{[\s\S]{0,180}title: t\('cardsTitle'\)/.test(cards) &&
      /activeCards\.map/.test(cards) && /setDetail\(card\)/.test(cards) &&
      /<CardDetailSheet[\s\S]*?account=\{detail\}/.test(cards));

  const flow=fs.readFileSync(path.join(SRC,'app/(tabs)/flow.tsx'),'utf8');
  const trends=fs.readFileSync(path.join(SRC,'components/spending/spending-trends.tsx'),'utf8');
  ok('six-month figures stay visible in a wrapping readable list at every text size',
    /<SpendingTrends/.test(flow) && /useWindowDimensions\(\)/.test(trends) &&
    !/!showAllTrendLabels &&/.test(trends) && /cashflow-month-details/.test(trends) &&
    /p\.months\.map/.test(trends) && /flexWrap: 'wrap'/.test(trends));
  ok('Arabic labels retain their language face and amounts stay tabular',
    /<ThemedText[^>]*>\{w\.income\}<\/ThemedText>[\s\S]*?<Money/.test(trends) &&
    /<ThemedText[^>]*>\{w\.spending\}<\/ThemedText>[\s\S]*?<Money/.test(trends) &&
    !/<ThemedText[^>]*tabular[^>]*>\{w\.(?:income|spending)\}/.test(trends));
  ok('empty large-text months are no-data rather than zero balances',
    /month\.incomeFils !== 0 \|\| month\.expenseFils !== 0/.test(trends) && /— \{w\.noData\}/.test(trends));

  // Erase is a row like its neighbours (the design's "Erase everything"),
  // told apart by the destructive tone on its glyph and title, under its own
  // Danger zone heading, and it only opens the confirmation dialog.
  ok('erase is a destructive-toned row that only opens the confirmation',
    !/linkRow\(t\('eraseAll'\)/.test(settings) &&
      /<SettingsLinkRow\s+title=\{t\('eraseAll'\)\}[\s\S]{0,200}icon="trash"[\s\S]{0,40}tone="danger"[\s\S]{0,120}onPress=\{confirmErase\}/.test(settings) &&
      /color: tone === 'danger' \? band\.statusOver : band\.text/.test(settings) &&
      /const confirmErase = \(\) => \{[\s\S]{0,700}setEraseDialogVisible\(true\)/.test(settings));

  // Alone at the end: nothing routine may sit against it. "Sort your shops"
  // was its immediate neighbour.
  ok('erase stands after everything else on the screen',
    at("t('eraseAll')") > at("publicLinkRow(t('supportWebsite')") &&
      !settings.includes('<TesterDiagnosticsControl') &&
      at("t('eraseAll')") > at("t('sortShops')"));

  // Every gated() call site carries the lock, or a free user learns which
  // rows are paid by being thrown at the paywall.
  {
    const gatedCalls = (settings.match(/\bgated\(['a-zA-Z]/g) ?? []).length;
    const marked = (settings.match(/pro: true/g) ?? []).length;
    ok(`every paywalled row is marked as one (${marked} of ${gatedCalls})`,
      gatedCalls > 0 && marked === gatedCalls);
  }

  // The nightly digest and the per-charge banner are notification settings,
  // not privacy ones, and they are what people come here to switch off.
  // The navigation also uses privacyHeader; locate the actual section rather
  // than accidentally comparing notification content with its tab label.
  const notificationsAt = at("t('dailySummarySetting')");
  const privacySectionAt = at("<SettingsGroupTitle title={copy.privacyAndSecurity}");
  ok('the notification switches are out of the Privacy group and above it',
    notificationsAt >= 0 && privacySectionAt > notificationsAt);

  // Android's row and iPhone's row are mutually exclusive, so a user never
  // sees both — which is exactly why they must not have had two names.
  ok('the per-charge alert has one label on both platforms',
    !/chargeAlertsSetting/.test(settings) &&
      (settingsRows.match(/t\('alertEveryCharge'\)/g) ?? []).length === 2);

  ok('the founder logo gesture is test-build gated and never forges store Pro',
    !/\bsetPro\b/.test(settings) &&
      /Platform\.OS !== 'web' && isFounderUnlockBuild\(\)/.test(settings) &&
      /await unlockFounderPro\(\)/.test(settings));

  ok('Trusted devices and family has one Settings row, in Privacy and security',
    (settings.match(/linkRow\(\s*copy\.trustedRow/g) ?? []).length === 1 &&
      at('copy.trustedRow') > at('<SettingsGroupTitle title={copy.privacyAndSecurity}'));

  // A toggle row whose label and sub-line are dead text, beside link rows that
  // are tappable edge to edge, is a target the user has to find twice. The
  // handler belongs on the text and not on the Row: Row's own onPress makes it
  // one accessibilityRole="button" Pressable, which is an accessibility
  // element by default and would swallow the switch's on/off state.
  ok('setting text opens available details or toggles the setting, with a separate switch',
    /<Pressable\s+accessible=\{disclosure\}[\s\S]*?if \(disclosure\) setExpanded\(!expanded\)[\s\S]*?else onChange\(!value\)/.test(settings) &&
      /<\/Pressable>\s*<Toggle value=\{value\} onChange=\{onChange\} label=\{title\}/.test(settings) &&
      !/<Row last=\{last\} onPress=/.test(settings));

  // Android never revokes a permission on request, so the switch can only
  // snap back. Naming the path without opening it is a dead end.
  // The confirmation's handler goes through openSmsRevocationSettings (it must
  // not depend on accepting a grant disclosure), and that helper is what opens
  // the system settings on Android. Both links are pinned, not just the call.
  const autoImportSource = fs.readFileSync(path.join(SRC, 'lib/auto-import.ts'), 'utf8');
  ok('the SMS revoke alert can open the system settings it names',
    /t\('smsRevokeHint'\)[\s\S]{0,300}onConfirm:[\s\S]{0,200}openSmsRevocationSettings\(\)/.test(settings) &&
      /export async function openSmsRevocationSettings\(\)[^{]*\{[\s\S]{0,120}Platform\.OS === 'android'[\s\S]{0,60}Linking\.openSettings\(\)/.test(autoImportSource));
  ok('the SMS revoke settings helper never re-requests the permission it is revoking',
    !/requestSmsPermission|ensureAndroidCaptureConsent/.test(
      autoImportSource.match(/export async function openSmsRevocationSettings\(\)[\s\S]*?\n\}/)?.[0] ?? 'missing'));

  // The salary-day grid was removed from Settings AND onboarding at the
  // owner's request (961684b). Its styles outlived it and kept this file
  // describing a screen it no longer was.
  ok('no styles survive for the removed money-month grid',
    !/monthHead|dayGrid|dayCell|dayChoice/.test(settings));
}

/**
 * A button that commits something may not depend on an alert to do it.
 *
 * Same defect as the region pickers above, one screen further on. On
 * react-native-web `Alert.alert` is `static alert() {}` — an empty method, no
 * dialog, no warning, no throw. An alert-driven CHOOSER opens nothing, which
 * is bad; an alert-driven CONFIRMATION is worse, because the work itself sits
 * in `onPress` of a button that is never drawn. "Mark paid", "Pay", "Delete"
 * and "Remove" were all in that state: the store call was unreachable code in
 * the web export and the tap did nothing at all, in silence.
 *
 * What is pinned here is the property, not the fix. The previous version of
 * this file asserted that `Alert.alert` was PRESENT and therefore locked the
 * bug in; asserting the opposite — that no alert survives anywhere — would be
 * the same mistake mirrored, because an alert that only REPORTS costs a
 * message, not an action. So: find every alert call, and check that no
 * committing action is inside one. A screen may keep an alert; it may not put
 * the commit in it.
 *
 * Two scanning rules, both learned the hard way:
 *  • comments are stripped first, or the comment explaining why an alert is
 *    not used here fails the scan for alerts;
 *  • nothing is sliced between markers. Each check is anchored on the thing
 *    itself — the call, the element — so moving code around cannot fake a
 *    pass or invent a failure.
 */
{
  const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  /** The argument list of every `Alert.alert(...)`, balanced across nesting. */
  function alertCalls(text) {
    const out = [];
    const re = /\bAlert\.alert\s*\(/g;
    while (re.exec(text)) {
      let depth = 1;
      let i = re.lastIndex;
      let quote = null;
      for (; i < text.length && depth > 0; i += 1) {
        const c = text[i];
        if (quote) {
          if (c === '\\') i += 1;
          else if (c === quote) quote = null;
          continue;
        }
        if (c === "'" || c === '"' || c === '`') quote = c;
        else if (c === '(') depth += 1;
        else if (c === ')') depth -= 1;
      }
      out.push(text.slice(re.lastIndex, i - 1));
    }
    return out;
  }

  // Everything on these three screens that changes stored state or money.
  const COMMITS = [
    'markBillPaid',
    'payCardDue',
    'deleteBill',
    'setNotSubscription',
    'setSubscriptionCancelled',
    'addBill',
    'setPro',
  ];

  const screens = {
    // Card payments are recorded from the card's own payment sheet (below).
    'app/(tabs)/bills.tsx': ['markBillPaid', 'deleteBill', 'setNotSubscription', 'setSubscriptionCancelled'],
    'components/card-payment-sheet.tsx': ['payCardDue'],
  };

  for (const [rel, expected] of Object.entries(screens)) {
    const src = code(read(rel));
    const inAlerts = [];
    for (const args of alertCalls(src)) {
      for (const id of COMMITS) {
        if (new RegExp(`\\b${id}\\s*\\(`).test(args)) inAlerts.push(`${rel}: ${id}`);
      }
    }
    ok(`${rel} commits nothing from inside an alert`, inAlerts.length === 0, inAlerts.join(' | '));

    // And the scan is not vacuously green because the action was renamed away
    // from under it: each screen still performs the work it is checked for.
    const missing = expected.filter((id) => !new RegExp(`\\b${id}\\s*\\(`).test(src));
    ok(`${rel} still performs its committing actions (${expected.length})`,
      missing.length === 0, missing.join(' | '));
  }

  /**
   * The same property, across the whole of src/, without an allowlist.
   *
   * The per-screen scan above needs a list of identifiers that count as
   * committing, which is fine for three files it was written beside and
   * useless as a repo-wide rule: the next screen commits through a function
   * nobody thought to add, and the check passes because it was never looking.
   *
   * `onPress` is the property itself, and it needs no list. An alert that only
   * REPORTS has no buttons of its own — `Alert.alert(title, body)` — and costs
   * a message on web. An alert that carries an `onPress` has put a handler
   * somewhere that is never drawn, never invoked, and never errors: not a
   * missing message but a dead control, for any action, under any name.
   *
   * So the rule is exactly one sentence, and it holds everywhere: an alert may
   * say something; it may not be the only way to DO something.
   */
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = path.join(dir, e.name);
      return e.isDirectory() ? walk(full) : /\.tsx?$/.test(e.name) ? [full] : [];
    });

  const withHandler = [];
  for (const file of walk(SRC)) {
    for (const args of alertCalls(code(fs.readFileSync(file, 'utf8')))) {
      if (/\bonPress\b/.test(args)) withHandler.push(path.relative(SRC, file));
    }
  }
  ok(`no alert anywhere in src/ carries an onPress (${withHandler.length} found)`,
    withHandler.length === 0, [...new Set(withHandler)].join(' | '));

  {
    const bills = code(read('app/(tabs)/bills.tsx'));
    // Each commit hangs off a confirmation the screen draws itself, and the
    // one sheet that renders them is handed that same callback.
    const wired = [
      // The paid stamp follows the booking inside the same callback, never before it.
      /onConfirm: \(\) =>\s*\{?\s*markBillPaid\(/,
      /onConfirm: \(\) =>\s*deleteBill\(/,
      /onConfirm: \(\) =>\s*setNotSubscription\(/,
      /onConfirm: \(\) => \{\s*setSubscriptionCancelled\(/,
    ].filter((re) => re.test(bills));
    ok(`every Bills commit hangs off a confirmation (${wired.length} of 4)`, wired.length === 4);
    ok('Bills draws the confirmation it gates on',
      /<ConfirmSheet[\s\S]{0,600}onConfirm=\{confirmation\.onConfirm\}/.test(bills));

    // The wording is the part of this that was never broken. Pin the keys so a
    // later rewrite of the mechanism cannot quietly take the copy with it.
    const keys = [
      'markBillPaidTitle', 'billRecordsExpense',
      'deleteReminderTitle', 'deleteReminderBody', 'notASubscriptionQ', 'removeSubscriptionBody',
    ];
    const lost = keys.filter((k) => !bills.includes(`'${k}'`));
    ok(`Bills still says what it always said (${keys.length} strings)`, lost.length === 0,
      lost.join(' | '));
  }

  {
    const sheet = code(read('components/card-payment-sheet.tsx'));
    ok('the card sheet files its payment from a drawn confirmation',
      /const filePayment = \(\) => \{[\s\S]{0,500}payCardDue\(/.test(sheet) &&
        /<ConfirmSheet[\s\S]{0,600}onConfirm=\{filePayment\}/.test(sheet));

    // The two notices that only report were not left silent either: they are
    // drawn in the sheet, where an alert would have shown nothing on web.
    ok('the reminder answers are shown in the sheet rather than announced',
      /setNotice\(\{ title: t\('notifsAreOff'\)/.test(sheet) &&
        /title: t\('reminderSet'\)/.test(sheet) &&
        /\{notice && \(/.test(sheet));

    const keys = ['markStatementPaid', 'fileCardPaymentBody', 'notifsForCardDue', 'cardReminderBody'];
    const lost = keys.filter((k) => !sheet.includes(`'${k}'`));
    ok(`the card sheet still says what it always said (${keys.length} strings)`,
      lost.length === 0, lost.join(' | '));
  }

  {
    // The checkout moved verbatim into useProCheckout (shared with the Pro
    // sheet); the screen and the hook are one surface.
    const pro = code(read('app/pro.tsx') + '\n' + read('hooks/use-pro-checkout.ts'));
    // Superwall owns checkout; native fallback outcomes must still be visible.
    const outcomes = [
      "title: t('purchaseUnavailable')",
      "title: t('restoreFailed')",
      "title: t('noPurchaseFound')",
      "title: t('proRestoreSuccessTitle')",
    ].filter((s) => pro.includes(s));
    ok(`every native Superwall fallback outcome reaches the screen (${outcomes.length} of 4)`, outcomes.length === 4);
    // A cancel is drawn as the neutral line under the buy button, every other answer in the titled alert box.
    ok('the paywall renders the answer it just produced',
      /\{notice && notice\.tone !== 'neutral' && \(/.test(pro) && /notice\?\.tone === 'neutral'/.test(pro));
  }

  {
    // The sheet itself is drawn, like ChoiceSheet, and offers the shape
    // ChoiceSheet does not: confirm or cancel, with a destructive variant.
    const confirm = code(read('components/ui/confirm-sheet.tsx'));
    ok('the confirmation sheet is drawn, not delegated',
      /<BottomSheet/.test(confirm) && !/\bAlert\b/.test(confirm));
    ok('the confirmation sheet offers a way out and a destructive variant',
      /cancelLabel \?\? t\('cancel'/.test(confirm) &&
        /<ActionPair[\s\S]*?action=\{\{[^}]*\bdestructive \}\}/.test(confirm) &&
        /color=\{destructive && !press\.disabled \? \{ fill: palette\.statusOver/.test(code(read('components/ui/band/action-pair.tsx'))));
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
