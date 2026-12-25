# Wafra iOS: App Privacy answers (draft for approval)

## 1.0.5 review

This update supersedes the November draft below for Superwall activity and
identifier purposes. Confirm the final archive, SDK traffic and dashboard
integrations against [Apple's App Privacy guidance](https://developer.apple.com/app-store/app-privacy-details/).

- **Product Interaction, User ID and Device ID.** Include Analytics alongside
  App Functionality. With **Share app activity** enabled, Superwall can link
  sessions, main tab and Settings views, paywall and checkout steps, restore
  outcomes and native SDK events to pseudonymous identifiers. Treat these
  types as linked. Keep the fixed `wafra_*` event names out of campaigns.
- **Purchase History, Other Diagnostic Data and Coarse Location.** Recheck
  the SDK's store, technical, locale and IP-derived data. Billing requests
  continue with optional events disabled. Verify attribution, forwarding
  and advertising uses before confirming any tracking answer.
- **Two independent choices.** Superwall activity requires explicit opt-in
  on this device. Anonymous Pulse counts start on. Private Mode pauses both.
  Pulse can send the publisher anonymous first-day open alerts, verified
  subscription alerts and daily totals by email.
  The app's counts carry no receipts or payment identifiers. Signed store
  events arrive separately. See the [policy](../privacy-policy.md) and
  [native checks](../qa/billing-data-minimization.md).

## Historical baseline

_Draft, 13 November 2026, for the iOS build on `release/1.0.0-rc1-reconciled` (app source as of `1e5229a4`). Nothing has been entered in App Store Connect. The answers go in only after the CEO approves them, and they must be re-checked against the exact archive that is submitted._

**These answers are valid only for an archive built with the `production` or `production-candidate` EAS profile.** The `capture-beta` profile (store distribution) sets `EXPO_PUBLIC_WAFRA_PARSER_RESEARCH` to `"1"` in `eas.json`. With that on, the parser-research screen sends redacted bank-message shapes and counts. That can start a GitHub Actions run of Claude Code (`.github/workflows/feedback-agent.yml`) and a draft PR with an agent summary (`.github/scripts/feedback-publish.mjs`), so Emails or Text Messages, and Customer Support processed by GitHub and Anthropic, would also need declaring.

This draft follows Apple's definitions:

- **Collected** means data leaves the device and the developer or a third-party partner can access it for longer than it takes to serve the request in real time.
- **Linked** means the data is tied to the user's identity, including through a persistent identifier.
- **Tracking** means linking the data with other companies' data for advertising, or sharing it with data brokers.

Data that stays on the iPhone is not "collected". Every claim cites the code at that commit, or the SDK source at its pinned version. Line numbers can shift after #223 and #224 merge; i18n strings are cited by key.

### Summary

- **Tracking: No.** There is no App Tracking Transparency prompt, no `NSUserTrackingUsageDescription`, no IDFA or AdSupport use, and no ads or analytics SDK. The lockfile has no Sentry, Firebase, Meta, AppsFlyer, Adjust, Branch, Amplitude, Mixpanel, PostHog, Segment or RevenueCat. SuperwallKit 4.16.1 declares `NSPrivacyTracking = false`.
- **Automatic collection for every user:**
  - Superwall: identifiers, purchases and device context.
  - Expo Updates: an install ID, and the previous fatal-error message after a crash.
- Before shipping the Pulse checkout update, review both stores’ analytics disclosures against the current privacy policy. Anonymous product interaction counts now include free access, paywall surfaces, plan availability, checkout attempts and outcomes, and restore results during use. Review purchase history for analytics as well as existing Superwall billing disclosures. Pulse receives no receipt, price, store order or identity from the app. Confirm the public policy is updated before release.
- Online logos and anonymous usage counts are enabled by default in the updated build. The saved local-only preference disables both. The usage counts also have their own switch.
- **Collected only when the user chooses a feature:** statement upload, feedback, trusted devices and opt-in sharing of bank-message formats.

### Proposed answers

**The CEO's decisions of 13 November 2026 are applied below** (see "Decisions"). The answers stay a draft until the app's privacy manifest and the privacy policy match them, and nothing goes into App Store Connect until the CEO's go.

| App Store category: type | Source (evidence) | Purpose | Linked | Tracking | Optional? |
|---|---|---|---|---|---|
| **Purchases: Purchase History** | Superwall: StoreKit transaction JWS and `appTransactionId` in the redeem request (SuperwallKit 4.16.1 `Models/Web2App/RedeemRequest.swift:9-15`, `ReceiptManager.swift:114-133`), and entitlements in the `X-Entitlements` header (`Dependencies/DependencyContainer.swift:415-454`). Manifest: `Sources/SuperwallKit/Resources/PrivacyInfo.xcprivacy` @4.16.1 (Purchase History, App Functionality, not linked, no tracking). | App Functionality, Analytics (Superwall's labelling guide adds Analytics) | **Linked** (decision 1). It is sent with an install-persistent alias ID and Apple's per-account `appTransactionId`. | No | No |
| **Identifiers: Device ID** | Superwall `X-Vendor-ID` (IDFV) and `$SuperwallDevice:<IDFV>` (`DependencyContainer.swift:430, 651-653`); Expo `EAS-Client-ID`, a random per-install UUID (expo-updates 55.0.33 `ios/EXUpdates/AppLoader/FileDownloader.swift:464`, expo-eas-client 55.0.5 `EASClientID.swift:9-11`); the relay device ID and tokens created at pairing (`server/src/index.ts:1921-1949`); on a paired relay setup, the Expo push token, which goes to Expo's push service and is registered with the relay (`src/lib/background-relay.ts:283-299`; stored encrypted for 180 days, `server/src/push.ts:17`). | App Functionality | **Linked** (decision 1) | No | Superwall and Expo: no. Relay: created when the user uses statement import, trusted devices or opt-in format sharing, which pairs on its own (`src/lib/shared-alert-format-identity.ts:77`). Push token: relay setups only. |
| **Identifiers: User ID** | Superwall alias ID and `appTransactionId` (`RedeemRequest.swift:10-15`). The app never calls `identify` or `setUserAttributes`. | App Functionality | **Linked** (decision 1) | No | No |
| **Diagnostics: Crash Data** | expo-updates sends the `Expo-Fatal-Error` header, the previous fatal error message (up to 1024 characters), on the next launch (`FileDownloader.swift:468-473`). Wafra has no crash SDK. | App Functionality | **Linked** (decision 1). It is sent with `EAS-Client-ID`. | No | No |
| **Diagnostics: Other Diagnostic Data** | Superwall sends device model, OS version, radio type, low-power mode, interface style and SDK version on every request (`X-Device-Model`, `X-OS-Version`, `X-Radio-Type`, `X-Low-Power-Mode` etc., `Dependencies/DependencyContainer.swift:415-454`), plus the `/enrich` device template, `getTemplateDevice()` (`Network/Device Helper/DeviceHelper.swift:583-677`, with the properties it reads at `:304-424`). | App Functionality, Analytics | **Linked** (decisions 1 and 5) | No | No |
| **Usage Data: Product Interaction** | Superwall's `/enrich` template carries `appInstallDate`, `daysSinceInstall`, `totalPaywallViews`, `daysSinceLastPaywallView` and `isFirstAppOpen` (`getTemplateDevice()`, `DeviceHelper.swift:583-677`; properties at `:164, 304-424`). It isn't gated by `eventTrackingBehavior`. | App Functionality, Analytics | **Linked** (decisions 1 and 5) | No | No |
| **Location: Coarse Location** | Superwall's labelling guide lists IP-derived `ipCountry`, `ipCity`, `ipRegion` and `ipTimezone`, which its server derives from `/enrich` (`Network/Device Helper/DeviceHelper.swift:554-568`, not gated by `eventTrackingBehavior`). Server-side use can't be verified from code. | App Functionality, Analytics | **Linked** (decision 3: declared, and linked because it travels with the alias ID and IDFV) | No | No |
| **Financial Info: Other Financial Info** | Statement import uploads the file the user picks (PDF, CSV/TSV, XLSX, OFX/QFX, QIF, camt XML, MT940) to the Wafra relay (`src/lib/cloud-import.ts:268-280, 331-342`; `server/src/index.ts:2484, 2647, 2820`). A password-protected PDF's password is sent too, in the `x-wafra-pdf-password-b64` header (`src/lib/cloud-import.ts:267`; `server/src/index.ts:567`); no storage of it was found. Parsed rows are sealed for the device and deleted after acknowledgement, or after 30 days (`server/src/index.ts:3007-3041, 3592`). | App Functionality | **Linked** (decision 1; stored per paired device) | No | Yes. It is user-initiated and blocked in Private Mode (`src/components/supplement-imports.tsx:626`). |
| **User Content: Customer Support** | Feedback: typed text, an optional topic, app version, platform, locale, market and currency (`src/lib/feedback-transport.ts:91, 150-151`). No device ID, token or IP is stored (`server/schema.sql:164-202`), and it is kept 14 days (`server/src/feedback.ts:73`). | App Functionality | Not linked | No | Yes, with a preview and confirmation (`src/app/settings-data.tsx:624-628`) |
| **User Content: Other User Content** | Opt-in shared bank-message formats: sender code, direction, currency and generic wording with placeholders (`src/lib/shared-alert-format-sync.ts:63-80`), stored under an HMAC of the vault ID (`server/src/shared-formats.ts:182`). Trusted-device labels (`src/app/trusted-devices.tsx:79-82`). | App Functionality | **Linked** (decision 1; vault-keyed) | No | Yes. Formats are sent only when `shareAlertFormatsV1 === true`, after a consent prompt (`src/lib/shared-alert-format-share.ts:7-9`, `shared-alert-format-submit.ts:38-56`). |
| **User Content: Emails or Text Messages** | The legacy relay Shortcut posts message text and sender to `POST /v1/ingest` (`server/src/index.ts:2246-2481`). It is parsed in memory and the raw text is not stored (`server/schema.sql:1-6`). The release app can't create this setup (`shortcutSetupCode` has no callers), but an older TestFlight setup can keep uploading until it is retired (`src/hooks/use-auto-import.ts:128-136`). | App Functionality | Not declared once ingest is switched off (decision 2). If submission happens before that, declare it as **Linked** (decision 1: ingest is tied to the relay device and its token) | No | Yes, legacy only |

**Online artwork in the updated 1.0.2 client**

Logos are on by default with no prompt or switch. A local-only preference blocks them.
The phone first matches names to a reviewed list. For eligible unmatched
card purchases, business bills, subscriptions and bank names, the
cleaned merchant or bank name (never amounts, card or account numbers, or
message text) goes to Brandfetch Search and, for a merchant with no
confident match, to Apple's App Store search with the chosen App Store
region (`src/lib/merchant-logo-resolver.ts`, `src/lib/bank-logo-resolver.ts`).
Brandfetch, Google or Apple can see that name, the brand image or domain
requested, the network address and the usual image-request metadata.
The Coming up widget loads the same images by itself, for reviewed shops and
banks only (`targets/widget/WafraLogoLoader.swift`).

Keep Purchase History and Other Financial Info for App Functionality and
retain their linkage from the other flows. Logo requests do not implement
tracking. See `docs/1.0.2-logos-store-forms.md` for the release distinction.

**FX reference rates (Frankfurter):** only two currency codes and a date are sent (`src/lib/fx.ts:27, 68`). There is no identifier or user content. Recommend: not collected.

### Not collected: stays on the iPhone

- **Bank messages, notifications and Apple Pay purchases** captured by the current local Shortcuts. They sit in a backup-excluded queue for at most 30 days (`modules/wafra-live-capture/ios/WafraLiveCaptureStore.swift:93, 1104-1127`). No network action is allowed (`scripts/build-ios-local-capture-shortcut.mjs:586-598`).
- **The ledger**, including Apple Pay card links. It is stored in SQLCipher with a this-device-only Keychain key (`src/lib/state-storage.native.ts:3-5, 211-220`).
- **Widget data**, in the App Group's UserDefaults. The only networking in `targets/` or `modules/` Swift loads the logos this data names (`targets/widget/WafraLogoLoader.swift`, see Online artwork above); the rest of it is never sent (`modules/wafra-widgets/ios/WafraWidgetsModule.swift:13, 39`).
- **On-device AI**, free text entered during setup and local stability logs. In 1.0.6 the separate anonymous Pulse setting also covers setup steps, goal categories, coarse time ranges, reminders, capture outcomes and first actions. Counts of day 1, 3, 7 and 30 returns are measured on the device. They belong under Product Interaction for analytics. Pulse receives no identity or personal text.
- Version 1.0.7 adds a weekly open and counts of first-day setup, first actions and later returns under the same optional Product Interaction setting. Weekly and first-day date guards remain on the phone. No cross-day identifier is uploaded.
- After 1.0.8 the same optional setting adds two daily failure counts: Wafra's error screen was shown, and a save failed. They carry no error text, screen or stack, so they belong under Other Diagnostic Data for analytics, not Crash Data.
- **Diagnostic export:** there is none in release builds; it is development-only (`__DEV__`).
- **Backups and exports:** these go only where the user sends them through the share sheet.

### Decisions (CEO, 13 November 2026)

1. **Pseudonymous IDs are Linked.** Every type sent with a Superwall, Expo or relay identifier is marked Linked.
2. **Legacy `/v1/ingest` is switched off before submission**, on the CEO's go, right before submitting. A reviewed server-side global switch is preferred. A one-off `UPDATE devices SET shortcut_ingest_enabled = 0` alone is insufficient: the migration defaults this column to `1`, and both device-pairing INSERTs omit it, so later pairings would re-enable ingest. The fallback must first make new devices default to `0` (and prevent an explicit enable path), then update existing rows. Export the `devices` table first, record the affected device IDs for rollback, and get the migration/update reviewed by Reviewer and Security Reviewer. After deploying either approach, verify live that otherwise-valid ingest credentials for both an existing device and a newly paired device are refused (expected `401`), without retaining or printing tokens or real message content. Keep this check beside the submission-day `static_config` re-check. Android doesn't use `/v1/ingest`: only the retired iOS relay Shortcut posts to it (`scripts/build-ios-capture-shortcut.mjs:245`); the app only stores the URL in its relay config (`src/lib/relay.ts`). The in-app legacy-retirement copy must say the old Shortcut stops. Once ingest is off for existing and future pairings, Emails or Text Messages is not declared. Until then this gate remains open.
3. **Superwall coarse location: declared, Linked.**
4. **Apple Search Ads attribution: OFF**, so nothing was changed. The live iOS config that SuperwallKit downloads (`GET api.superwall.me/api/v1/static_config`, production iOS public key, 13 Nov 2026) has `attribution_options = {"apple_search_ads":{"enabled":false},"mmp":{"enabled":false}}`. SuperwallKit 4.16.1 decodes it as `Config.attribution` (`Config/Models/Config.swift:84`) and posts the token only when `appleSearchAds.enabled == true` (`AttributionPoster.swift`, around line 222). The dashboard's Integrations page lists no Apple Search Ads integration. Evidence: `Shared/launch-review/superwall-asa-attribution-2026-11-13.md` and `superwall-integrations-2026-11-13.png` (OpenBot shared folder, outside the repo).
5. **Superwall device context and usage counters: both declared** (Other Diagnostic Data, Product Interaction), Linked.

6. **Online logos** are on by default. Keep Purchase History and Other Financial Info for App Functionality with the linkage described above.

7. **Product Personalization: not a purpose (approved by the CEO on 14 Nov 2026).** Android's Data safety form declares Personalization on User IDs, Approximate location and User interaction, because Superwall *can* target paywalls by user attributes. Wafra's Superwall setup doesn't:
   - **Every audience rule is an entitlement check.** In the live `static_config` (fetched 2026-11-14T00:14Z with the production iOS and Android keys), the only rules are on `pro_upgrade`, plus iOS `campaign_trigger`, which is a 0% holdout with no paywall. Each is `expression_cel = "size(device.activeEntitlements) == 0"`, so it only skips users who already have Pro, and each has empty `computed_properties` and `referenced_properties`. No rule reads location, an ID, user attributes, locale, install age or usage counters. Android's `onboarding` has no rules.
   - **The rule runs on the iPhone.** SuperwallKit 4.16.1 evaluates it locally, so nothing is sent for targeting (`Paywall/Presentation/Audience Logic/Expression Evaluator/CELEvaluator.swift:35-100`).
   - **The release app never registers a placement.** `presentProPaywall` and `presentOnboardingFlow`, the only `registerPlacement` calls, have no callers (`src/components/superwall-billing-provider.native.tsx:379-400`). `/pro` is Wafra's own purchase screen (`:584-588`). The app sets no user attributes and never calls `identify`. None of the SDK's implicit placements (`app_install`, `app_launch`, `session_start`, `deepLink_open` and the others under "Not verified") is used as a trigger: the live triggers are `pro_upgrade`, `onboarding` and `campaign_trigger`, which is SuperwallKit's default stub placement name (`Models/Triggers/Trigger.swift:23`), not a built-in event.
   - **Superwall's own labelling guide** lists only App Functionality and Analytics as purposes.

   So no collected type is used to customise what the user sees, and Product Personalization is not declared. Android's Personalization entries are broader than this setup needs; that is the Android owner's call. Evidence: `Shared/launch-review/superwall-targeting-2026-11-14/` (OpenBot shared folder, outside the repo; trigger rules saved with the keys removed). Campaigns are dashboard settings: see the submission-day re-check under "Not verified". **If any audience ever filters on a non-entitlement property, add Product Personalization to the types it reads before submitting.**

### Mismatches found (to fix separately)

1. **Manifest alignment (PR #194):** `app.json` now matches the ten-type table above, including the per-type linkage and purposes, and no Product Personalization or tracking. It declares first-party required-reason APIs: UserDefaults `CA92.1` for app-private settings and `1C8F.1` for App Group widget data (`WafraPrivacyCover.swift`, `WafraWidgetsModule.swift`, `targets/widget/WafraSnapshot.swift`), plus SystemBootTime `35F9.1` for the parser's local elapsed-time deadline (`WafraBackgroundAlertParser.swift`). FileTimestamp `C617.1` covers `lstat`/`fstat` metadata checks on private history-store directories and lock files (`WafraMessageHistoryStore.swift`, `WafraPagedHistoryStore.swift`, `WafraPreparedHistoryStore.swift`), inside the app or App Group container. Reason definitions: [Apple required-reason APIs](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype). The widget executable also carries its own `targets/widget/PrivacyInfo.xcprivacy` with UserDefaults `1C8F.1`, Purchase History and Other Financial Info for its logo requests, and no tracking, because Apple requires a manifest in each executable's bundle. The pinned apple-targets 5.0.0 plugin uses a filesystem-synchronized widget group, so this resource belongs to that target; the final archive must confirm packaging. These declarations describe source; **verify the final archive's Privacy Report and the manifests packaged with the app and widget extension before submission.** Omitting Emails or Text Messages remains conditional on decision 2; no archive or server-state proof is implied by this PR.
2. **`docs/store-compliance/apple-app-store.md:7-8`** says Superwall collects "product events". Events are off: `eventTrackingBehavior: 'none'` and `isExternalDataCollectionEnabled: false` (`src/components/superwall-billing-provider.native.tsx:621-622, 368-371`). The doc also never mentions Expo.
3. **`docs/privacy-policy.md`:**
   - It doesn't mention the Expo Updates install ID, fatal-error reporting or Expo's push service (legacy).
   - `:391-397` lists only PDF and CSV/TSV, but XLSX, OFX/QFX, QIF, camt and MT940 are uploaded too. It also doesn't say that a PDF's password is sent to the relay to open the file.
   - `:377-380` says the language is sent "with a paywall request", but the app registers no placement; the locale goes to Superwall at configure time (`superwall-billing-provider.native.tsx:620`).
4. **In-app copy:** the `onboardHistoryGapBody` and `onboardHistoryGapManualBody` strings in `src/lib/i18n.ts` say statement import means "nothing leaves your phone". The onboarding import button (`src/components/onboarding-gate.tsx:1039, 1605`) opens `SupplementImports`, which uploads the file to the relay.
5. **Push registration TTL:** the client comment says 30 days (`src/lib/background-relay.ts:280-281`); the server uses 180 days (`server/src/push.ts:17`).

### Not verified

- Superwall's server-side retention and its use of IP-derived location.
- Superwall dashboard settings other than Apple Search Ads attribution. That one was verified off in the live `static_config` on 13 Nov 2026, but it's a server-side value the dashboard can change without a new build: **on submission day, re-fetch `static_config` and confirm `attribution_options.apple_search_ads.enabled` is `false`.** In the same fetch, confirm that every `trigger_options[].rules[]` entry is still `size(device.activeEntitlements) == 0`, with empty `computed_properties` and `referenced_properties`, and that no `trigger_options[].event_name` is one of SuperwallKit's implicit placements: `app_install`, `app_launch`, `session_start`, `deepLink_open`, `transaction_fail`, `transaction_abandon`, `paywall_decline`, `survey_response` or `touches_began` (SuperwallKit 4.16.1 `SuperwallEvent.canImplicitlyTriggerPaywall`, `Analytics/Superwall Placement/SuperwallEvent.swift:368-383`). Those fire with no app code, so a campaign on one of them would present a paywall without a new build (decision 7).
- Whether EAS "production" environment variables override `eas.json`, for example `EXPO_PUBLIC_WAFRA_PARSER_RESEARCH` or the Brandfetch client ID.
- Whether the deployed relay Worker matches `server/`.
- Brandfetch's and Expo's own retention.
