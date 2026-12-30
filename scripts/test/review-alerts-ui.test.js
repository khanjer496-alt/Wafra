/**
 * Interface contract for the structured-only review tray.
 *
 * The domain suite proves admission and retention. This pins the user-facing
 * boundary: one aggregate doorway, no raw alert rendering, no pretend ledger
 * promotion, accessible dismissal, and exact string-based minor-unit display.
 */
const fs = require('fs');
const path = require('path');

let pass = 0;
let fail = 0;
function ok(name, condition, detail = '') {
  if (condition) {
    pass += 1;
    console.log(`✓ ${name}`);
  } else {
    fail += 1;
    console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const ROOT = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const route = read('src/app/review-alerts.tsx');
const home = read('src/screens/journal-home-screen.tsx');
const settings = read('src/app/settings.tsx');
const add = read('src/app/add-transaction.tsx');
const reviewFields = read('src/components/universal-review-fields.tsx');
const store = read('src/lib/store.tsx');
const onboarding = read('src/components/onboarding-gate.tsx');
const copy = read('src/lib/i18n.ts');

ok('review route reads the structured tray directly',
  /state\.reviewTray\.pending/.test(route) && /type ReviewEntry/.test(route) && /isUniversalReviewAlert/.test(route));
ok('review route never reads or renders source-message fields',
  !/\.raw\b|\.sourceKey\b|\.sender\b|\.reasons\b/.test(route));
ok('review route asks only for unresolved facts before promotion, never silent import',
  /pathname:\s*['"]\/add-transaction['"][\s\S]*reviewId/.test(route) &&
    /promoteReviewAlert/.test(add) && /[aA]nswers\.in\.own/.test(add) && /[aA]nswers\.out\.own/.test(add) && !/reviewAlertOwnAccounts/.test(add) &&
    /reviewMoneyChoices/.test(add) && /observedReviewDate/.test(add) &&
    !/postedConfirmed/.test(add) && !/genericConfirmPosted/.test(reviewFields) &&
    /type:\s*['"]promoteReviewAlert['"]/.test(store) &&
    /dismissReviewAlert\(item\.id, ['"]dismissed['"]\)/.test(route));
ok('review candidates infer safe defaults and still expose genuinely ambiguous accounts',
  /rememberedReview\?\.accountId \?\? matchedAccount\?\.id \?\? ''/.test(add) &&
    // An Apple Pay capture adds one more default, only when neither applies.
    /\(rememberedReview\?\.accountId \?\? matchedAccount\?\.id \?\? ''\) \|\|\s*\(applePayItem \? applePayReviewAccountDefault\(state, genericItem\) \?\? '' : ''\)/.test(add) &&
    /suggestUniversalCategory/.test(add) && /!categorySuggestion\.needsReview/.test(add) && /categorySupportsType\(reviewCategory, reviewType\)/.test(add) && /matchReviewAccount\(state\.accounts, reviewItem, reviewInstrument\)/.test(add) &&
    /setAccountId\(matchReviewAccount\(state\.accounts, genericItem, value\)/.test(add) &&
    /testID="review-matched-account"/.test(add) &&
    /reviewTemplateRuleFor/.test(add) &&
    /: 'other' : null,/.test(add) &&
    /!reviewItem \|\| !matchedAccount \|\| event\?\.instrument\.evidence === 'ambiguous'/.test(add) &&
    /reviewAlertChooseAccount/.test(add) &&
    /!reviewItem \? <View[\s\S]{0,200}categoryRef/.test(add));
ok('a review-only cash event defaults to the cash-withdrawal category',
  /reviewFamily === 'cash-withdrawal'[\s\S]{0,80}\? 'cash-withdrawal'/.test(add));
// Review rows share the ledger rows' grouping (#263) through one label: an
// integer reaches the formatter only when it is a safe integer; anything
// larger keeps the exact digit string.
ok('review amounts stay exact instead of crossing floating point',
  /return universalMoneyLabel\(item\.amount\);/.test(route) &&
    !/Number\(minorUnits\)|parseFloat\(minorUnits\)|parseInt\(minorUnits\)/.test(route) &&
    /Number\.isSafeInteger\(minor\)/.test(reviewFields) && /formatMinorUnits\(minor, spec/.test(reviewFields) &&
    /unsigned\.padStart/.test(reviewFields) &&
    !/parseFloat|parseInt/.test(reviewFields));
// Design language E: the green band scaffold owns the safe areas; the full
// list is still one virtualized FlatList that clears the home indicator.
ok('review list follows the band safe-area and scalable-list conventions',
  /<BandScaffold[\s\S]*band="flow"[\s\S]*scroll=\{stepMode\}/.test(route) &&
    /useBandBottomInset\(\)/.test(route) &&
    /<FlatList/.test(route) && /keyExtractor=/.test(route) &&
    /contentContainerStyle=\{\[styles\.listContent, \{ paddingBottom: listBottom \}/.test(route) &&
    /scrollIndicatorInsets=\{\{ top: 0, bottom: listBottom \}\}/.test(route) &&
    /contentInsetAdjustmentBehavior="never"/.test(route));
ok('dismissal is an accessible 44-point confirmed action',
  /accessibilityRole="button"/.test(route) &&
    /accessibilityLabel=/.test(route) &&
    /accessibilityHint=/.test(route) &&
    Number(route.match(/dismissButton:\s*\{[\s\S]*?minHeight:\s*(\d+)/)?.[1]) >= 44 &&
    /<ConfirmSheet[\s\S]*destructive/.test(route));
ok('structured-only privacy is visible on the route, and names the one exception',
  /t\('reviewAlertsPrivacy'\)/.test(route) &&
    /Wafra keeps a summary of each alert here and a coded pattern of its wording, not the message itself\. For a possible transaction, the message stays on this phone until you answer\./.test(copy));
// "Never miss, teach once": only a Possible transaction carries its message,
// and only the card component renders it. The route itself still never reads
// the sender, the raw text or a source key.
const possibleCard = read('src/components/possible-transaction-card.tsx');
ok('only the Possible-transaction card renders message text, from the item it is given',
  /item\.possible\.text/.test(possibleCard) && !/\.possible\.text/.test(route) &&
    !/\.raw\b|\.sourceKey\b|\.reasons\b|reviewTray/.test(possibleCard) &&
    /isPossibleTransactionReview\(current\)/.test(route) && /PossibleTransactionCard/.test(route));
ok('a Possible transaction is added by one store call that also learns, never by the route writing money',
  /confirmPossibleReview\(item\.id, possibleAnswer\)/.test(route) &&
    !/promoteReviewAlert|learnFromAnswer|teachPossibleTransaction/.test(route) &&
    /const confirmPossibleReview = useCallback/.test(store) && /await learnFromAnswer\(item, input\)/.test(store) &&
    /teachPossibleTransaction\(\{ source: item\.possible, observedAt: item\.observedAt/.test(store));
ok('every tappable figure and direction on the card has an accessible radio equivalent',
  /testID="possible-amount-choice" accessibilityRole="radio"/.test(possibleCard) &&
    /testID=\{`possible-direction-\$\{direction\}`\} accessibilityRole="radio"/.test(possibleCard));

const captureAt = home.indexOf('testID="journal-import-controls"');
// The owner's rule since 22 December 2026 (it was "Home never mentions Review"):
// one quiet line, through the Needs you pill, only while something waits.
ok('Home names waiting reviews in one place only, the Needs you line, and that line opens Review',
  captureAt >= 0 &&
    (home.match(/\/review-alerts/g) ?? []).length === 1 &&
    /shown\.kind === 'review'\) router\.push\('\/review-alerts'\)/.test(home) &&
    !/warning=\{[^}]*'review'/.test(home) && !/BandCount|tabBarBadge/.test(home));
ok('Home and Review count the same waiting items, with one shared rule',
  /waitingReviews\(s\.reviewTray\.pending, Date\.now\(\)\)\.length/.test(home) &&
    /waitingReviews\(state\.reviewTray\.pending, now\)/.test(route));
ok('Review still has its own row in Settings while something waits',
  /state\.reviewTray\.pending/.test(settings));
ok('Settings exposes pending reviews without promoting an empty destination',
  /state\.reviewTray\.pending/.test(settings) &&
    /reviewAlertsSettingsCount/.test(settings) &&
    /reviewAlertCount > 0 && linkRow\(/.test(settings) &&
    /router\.push\('\/review-alerts'\)/.test(settings));
ok('review copy is localized in both supported UI languages',
  /reviewAlertsTitle:\s*\{\s*en:[^\n]+ar:/.test(copy) &&
    /reviewAlertDismissQuestion:\s*\{\s*en:[^\n]+ar:/.test(copy));
ok('capacity, expiry and currency-skip notices are localized and counted, never silent',
  ['reviewAlertsFullWaiting', 'reviewAlertsExpiredCount', 'reviewAlertsCurrencySkipped', 'reviewAlertExpiresIn']
    .every((key) => new RegExp(`${key}:\\s*\\{\\s*en: '[^'\\n]*\\{count\\}[^'\\n]*', ar: '[^'\\n]*\\{count\\}[^'\\n]*'`).test(copy)) &&
    /reviewCaptureBacklog\.subscribe/.test(route) && /reviewTrayCapacity\(state\.reviewTray, now\)/.test(route) &&
    /recentlyExpiredReviewCount\(state\.reviewTray, now\)/.test(route) &&
    /reviewExpiresInDays\(item, Date\.now\(\)\)/.test(route) &&
    /accessibilityLiveRegion="polite"/.test(route));

// Design language E: "I'll add by hand" sits beside every automatic source on
// the first-payment step, and says there is no message access.
// iOS 15 has no capture to turn on later, so its row names what stays available.
ok('SMS access is visibly optional and the no-access path is explicit',
  /<SourceRow palette=\{stepBand\} icon="plus" title=\{words\.addByHand\}\s*body=\{iosCaptureUnsupported \? t\('onboardManualIosUnsupportedBody'\) : words\.addByHandBody\}[\s\S]{0,160}runSetupAction\(continueManually\)/.test(onboarding) &&
    /addByHandBody: 'No message access\./.test(read('src/lib/onboarding-e-copy.ts')) &&
    /continueManually/.test(onboarding) &&
    /onboardManualChoiceBody:[\s\S]{0,180}No SMS access/.test(copy) &&
    /onboardManualChoiceIosBody:[\s\S]{0,180}No Messages access/.test(copy) &&
    /setCaptureOptOut\(true\)/.test(onboarding));
ok('privacy copy explains filtering without alarming security-code language',
  /Android SMS alerts are processed on this phone/.test(copy) &&
    /short-lived encrypted list on this phone/.test(copy) &&
    /never uploads SMS content/.test(copy) &&
    /cannot sign in to a bank/.test(copy) &&
    /encrypted import service reads them, discards the raw text immediately/.test(copy) &&
    /privacySecurityExact/.test(settings));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
