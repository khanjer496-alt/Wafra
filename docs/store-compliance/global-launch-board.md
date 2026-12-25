# Wafra global launch board

_Status read: 6 December 2026, from App Store Connect (API), the Superwall
dashboard, Play Console, the public site and release line `release/1.0.1`.
Console state changes; read it again before acting on a row._

## iPhone (App Store)

| Area | Status | Evidence / next gate |
| --- | --- | --- |
| Selling on the App Store | BLOCKED-ACCOUNT | App Store Connect reports `CANNOT_SELL` for all 175 territories. The Paid Apps Agreement for Nasida Apps LLC is not in effect until the U.S. tax form is accepted. Developer Support (case 30000004857922) referred the form question to Apple's finance team on 2 December; the finance case (23571599) had no reply on 6 December. Only the account holder can resolve this. |
| Buying in TestFlight and test builds | BLOCKED-ACCOUNT | Apple TN3186: products are unavailable in the sandbox, which TestFlight also uses, without a Paid Apps Agreement in effect. Until then the Pro screen can only say that the store returned no prices, and a store-rules build pauses automatic capture after the three days of free automatic capture. |
| Subscriptions in App Store Connect | READY TO SUBMIT | Group "Wafra Pro" (22463214): `wafra_pro_weekly` USD 4.99 and `wafra_pro_yearly` USD 49.99, names and descriptions in en-US and ar-SA, a review screenshot each, the same 175 territories, no introductory offer. A first subscription must be submitted from the app version page together with the version. Weekly is ranked at level 1 and yearly at level 2, so a yearly subscriber who switches to weekly is switched at once with a prorated refund; put both at one level if that is not wanted. |
| Store version record | NEEDS UPDATE | The version is still named 1.0 and holds build 197. The candidate is 1.0.1. Rename the version, attach the submission build and replace the review notes, which describe the setup screens of build 197. |
| Listing | DONE | en-US name, subtitle, description with renewal terms and both legal links, keywords, support and marketing URLs, eight 1206×2622 screenshots (frame 8 is the build 197 capture), age rating 18+, manual release. No Arabic App Store listing yet. |
| Purchase, restore and expiry on a real iPhone | NOT DONE | No sandbox purchase has been made on any build. The checks in `docs/billing.md` ("Physical-store QA") are all still owed and cannot start before the agreement is in effect. |
| Superwall (iPhone app) | PARTLY | The three App Store products are attached to `pro`. The App Store Connect API key, the In-App Purchase key and Apple's server notifications are not configured, so Superwall sees no iPhone revenue, renewals, cancellations or refunds. Purchases in the app do not depend on them. |
| TestFlight | 1.0.1 (198) | Internal testing; the public group waits for Apple's beta review. Built with store rules (`production` profile). Ten testers (nine through the public link) cannot subscribe until products load, so their automatic capture pauses after the three days unless an earlier tester build gave that phone founder access. |
| Subscription handling in the app | PARTLY | Fixed after build 198 (not in it): Pro is no longer offered or sold on an iPhone below iOS 16, where capture cannot run; a renewing weekly plan keeps the capture lease 7 days past its period end (it was 2) and a renewing yearly plan 30 days (it was 7); a purchase the capture gate did not take is reported as not confirmed; a saved lease revision that lies in the future no longer refuses later store answers. Still open, to be settled with sandbox purchases: the phone learns of a renewal only when Wafra is opened, and a message refused after the grace is not kept; a stale "active" answer earns a fresh 25-hour lease on each foreground; a confirmed "inactive" answer clears the lease even when the last transaction was set to renew; Restore with nothing to restore reports that the store could not be checked; the Pro screen before the SDK is ready names the App Store instead of saying it is loading. |
| Automatic capture on a real iPhone | PARTLY | Setup screens for bank texts and Apple Pay walked on an iPhone 15 (iOS 27.0.1). The Apple Pay one-switch Shortcut has not yet captured a real purchase. |
| Export compliance declaration | PUBLISHER TO CONFIRM | `ITSAppUsesNonExemptEncryption` is false on the strength of the build 155 self-assessment. `docs/rc1-encryption-assessment.md` (9 November) asks the publisher to complete Apple's questionnaire and record the basis before submission. |

## Android (Google Play)

| Area | Status | Evidence / next gate |
| --- | --- | --- |
| Production | LIVE | Wafra 1.0.0 (405), released 26 November, 178 countries and regions. |
| Next release | DRAFT | A 1.0.2 production release exists in Play Console and has not been sent for review. Online merchant logos (PR 298) need the matching privacy-policy text deployed and the saved Data safety edit sent with it. |
| Subscriptions | LIVE | Weekly and yearly base plans active in Play; Superwall imports both and attaches them to `pro`. |
| Play warnings | OPEN | Obfuscation below Play's threshold (fix by February 2027) and deprecated edge-to-edge APIs. |

## Both platforms

| Area | Status | Evidence / next gate |
| --- | --- | --- |
| Public Privacy, Terms and Support pages | LIVE; UPDATE WAITING | `https://wafra-app-azg.pages.dev/privacy/`, `/terms/` and `/support/` answer and matched the repository on 6 December (policy dated 26 November). The policy's Apple Pay section did not describe cards that are added automatically; the corrected text and a privacy-rights section are in the repository and must be deployed. |
| Governing law / counsel review | PUBLISHER ADOPTED; NO COUNSEL REVIEW RECORDED | The adopted Terms use Wyoming law and preserve mandatory local consumer protections. Nobody has assessed the texts jurisdiction by jurisdiction, including for Europe. |
| Over-the-air updates | NOT USABLE YET | `ota-update.yml` publishes from `main` only, and `main` is far behind the release line, so an update built from it has another runtime fingerprint and never reaches the store build. No Android build up to 453 can take any update; the next Play build should be the first that can. The workflow stops unless someone has to approve the update and a store build takes it. What has to come first is in `docs/ota-updates.md`. The update check now refuses a hosted environment without the Superwall keys. |
| Crash screen | DONE after build 198; NOT SEEN ON A PHONE; COUNTED, NOT REPORTED | Both root layouts wrap the app in a guard (`src/components/app-error-boundary.tsx`): a screen that throws while rendering shows a screen with one button, "Restart Wafra", instead of ending the app. It is in English or Arabic by the phone's own language, not Wafra's language setting, because that setting may be what failed. The button reloads the app in a new JavaScript context, so App Lock asks again and nothing of the broken session keeps running; until then the crash is remembered and the app is not drawn again, whichever guard is mounted. The reload is not a cold start (the link the app was opened with is kept), which is why the screen also says to close Wafra and open it again. Seen in a web export on 6 December 2026 (a screen made to throw showed it, and the button reloaded the page); not seen on a phone. Since the version after 1.0.8 each showing adds one to an anonymous daily count (`src/lib/usage-faults.ts`: a whole number for the day, no error text, stack or screen name, and nothing while usage counts are off). There is still no crash reporting: the count says that it happened, not what or where. Before updates over the air are used: expo-updates rolls an update back only after a fatal error, and a render error is no longer fatal, so an update whose first screen throws will not roll itself back. |
| Arabic system prompts (iPhone) | PARTLY | The Face ID prompt is now localised (`locales/ar.json`, written to `ar.lproj/InfoPlist.strings` at prebuild); not yet seen on a phone. The "history beta" App Shortcut title is still English only. |
| Tester access in a store build (iPhone) | NOT CHECKED BY CI | Android reads its build-flag markers back from the built artifact; the iPhone workflow does not, and `ios-fast-public-testflight.yml` defaults to the tester profile. The markers are readable in `main.jsbundle` (`wafra-build-flag:founder-unlock=off` and three more). |

## Earlier snapshot (10 September 2026, not read again)

| Area | Status | Evidence / next gate |
| --- | --- | --- |
| Global ledger currency engine (0/2/3 ISO minor units) | DONE | Explicit `ledgerMoney` is persisted and used by formatting/import guards. |
| First manual monetary action requires currency | DONE | Transaction/account/budget/bill/goal paths cannot create money on a fresh ledger without a selected currency. |
| Worldwide positioning | DONE | English default listing; automatic bank-alert claims remain limited to verified packs/formats. |
| Android SMS disclosure architecture | DONE | `READ_SMS` and `RECEIVE_SMS` have separate purposes. |
| Store metadata/pricing validators | DONE | Global English launch metadata and storefront-native price strategy are machine checked. |
