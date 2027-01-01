# Wafra billing and Superwall setup

Wafra uses Apple/Google for payment and **Superwall** as the storefront seam:
it supplies the localized products, runs the platform checkout sheet, restores
purchases and hosts remote campaigns. iOS uses its `pro` entitlement answer;
Android confirms ownership through an independent Play ownership query, as
described below. Wafra's native onboarding owns first run.

**The Pro purchase screen is Wafra's own native `/pro` screen.** It reads the
plan prices from the device's storefront through Superwall's `products()` and
buys through `purchase(productId)`; it never presents the remote `pro_upgrade`
paywall. A plan the store does not return is shown as unavailable with a retry,
never advertised at a price from this repository.

**When the SDK is configured.** On a first run Superwall is configured as soon
as the ledger is hydrated (onboarding can offer checkout). On an onboarded
launch it is configured after Home's first frames plus
`SUPERWALL_CONFIGURE_DELAY_MS` (2s) and the foreground lease, so paywall
preloading and the entitlement refresh do not land on Home's entrance. Until
then billing reports `available: true, configured: false` (no checkout or
restore offered) and the stored Pro flag stands, so an entitlement change
(a renewal, a refund, a purchase on another device) and Superwall's standard
placements arrive about 2 seconds later than before on such a launch. The Pro
screen asks for configure at once if it opens first (`configureNow`). Nothing
about prices,
entitlements, placements or Pro semantics changes. The app tree under the
provider keeps one shape across hydration and configure (the SDK provider sits
beside it and publishes its value), so configure never remounts the app.

## Product contract

Create these subscriptions in both stores:

| plan | product id | reference price |
| --- | --- | --- |
| weekly | `wafra_pro_weekly` | US$4.99 |
| yearly | `wafra_pro_yearly` | US$49.99 |

The reference prices are documentation only. The paywall uses the current
storefront's formatted prices. If Superwall cannot resolve a Play offer,
Android 1.0.6 can query Play Billing directly for the matching full-price
base plan. It checks that offer again before checkout through Superwall.
An unavailable price cannot authorize a purchase. A price lookup retry must
never resubmit a purchase.

Every country has its own price in both stores since 31 December 2026, approved by
the publisher. A price follows what people in that country usually pay (price level
and income with local tax, checked against Spotify's and Netflix's local prices). It
is not an exchange-rate conversion. The full list, 175 App Store and 174 Google Play
storefronts, is in `docs/store-local-prices.json`; the main ones are below. All of
them were read back from App Store Connect and the Google Play API on 31 December
2026 after they were set. A yearly plan costs about ten weekly ones everywhere.

| storefront | weekly | yearly |
| --- | --- | --- |
| United States | USD 4.99 | USD 49.99 |
| United Kingdom | GBP 4.99 (Play GBP 4.49) | GBP 49.99 (Play GBP 44.49) |
| Germany, France | EUR 5.99 (Play EUR 5.49) | EUR 59.99 (Play EUR 54.99) |
| United Arab Emirates | AED 12.99 | AED 129.99 |
| Saudi Arabia | SAR 11.99 | SAR 119.99 |
| Qatar | QAR 12.99 | QAR 129.99 |
| Kuwait | USD 2.99 | USD 29.99 |
| Bahrain, Oman | USD 2.49 | USD 24.99 |
| Egypt | EGP 49.99 | EGP 499.99 |
| India | INR 99 | INR 999 |
| Pakistan | PKR 290 | PKR 2,900 |
| Japan | JPY 480 | JPY 4,800 |

The richest countries, the United States included, kept the prices they had; no price
went up. Mainland China keeps its old App Store price because the app is not offered
there. The app needs no update for a price change: it always shows the store's own
formatted price.

On Google Play a new price applies to new subscribers only, until the publisher ends
the old price group (Play Console, base plan menu, "View legacy price points"). That
was done on 1 January 2027 for both plans in the 151 countries whose price fell, so
existing subscribers there pay the lower price from their next renewal. Before ending
a group, check that no older group pays less than today's price: for those it would be
an increase. On the App Store a lower price applies to existing subscribers at their
next renewal. Both stores bill Kuwait, Bahrain and Oman in US dollars, so there is no
KWD price. Changing a store price is a separate, approved store action, not a docs
edit.

The native paywalls show the yearly plan first and preselect it when available.
Each plan shows the storefront’s formatted price and period. Onboarding, the Pro screen
and the Pro sheet repeat the selected price and period on Subscribe, in the same words
(`src/lib/pro-plans.ts`). In onboarding the separate free action, pinned under the offer,
continues the local period that began on first launch. A purchase starts billing when confirmed.
Keep full prices, renewal terms, legal links and restore accessible in both languages.

The Superwall dashboard’s `pro_upgrade` campaign measures only presentations of
that remote paywall. Wafra's native screens use Superwall products and checkout
directly. Use Pulse to measure the native screens. Before testing a remote design,
verify the product IDs, free path, localized prices, entitlement checks and Pulse
coverage on both platforms. Compare one presentation per visit and avoid presenting
a second offer after the user dismisses the first.

`wafra_pro_monthly` is retired: it is no longer offered, but it stays in
`RETIRED_PRO_SKUS` so anyone holding it keeps Pro, the exact store deadline
and the renewal grace for iPhone capture. Keep it attached to `pro` in
Superwall and do not delete it from either store while it has subscribers.

Wafra currently grants its own local three-day Pro access period. **Do not add a
store introductory trial while that local clock ships**, or the two trials will
stack. Move the trial to the stores only in a release that removes the local
clock and updates every paywall/listing claim together.

## Superwall dashboard

1. Add the Wafra iOS and Android apps and connect their store products.
2. Use the entitlement named exactly `pro`.
3. Attach the weekly and yearly products (and the retired monthly one) to `pro`
   on both platforms.
4. Create placement `onboarding` using `docs/superwall-flow-spec.md`.
5. Keep `pro_upgrade` and `post_import_pro` reserved: the app does not register
   either one, so publishing a campaign on them changes nothing a user sees.

Both plan products must be fetchable by the SKUs above. On Play the SDK may
return `wafra_pro_weekly:<base plan id>`; Wafra matches on the first segment,
so either identifier works — but a product that is not connected to the app in
Superwall returns nothing, and `/pro` then reports the price as unavailable.

On Android Wafra requests `wafra_pro_weekly:weekly:sw-none` and
`wafra_pro_yearly:yearly:sw-none` (`src/lib/purchases.ts`): the base plan
pinned and `sw-none` meaning "no offer", so a store trial can never be chosen.
The Superwall dashboard imports the same products as `…:sw-auto`; that is
fine. In superwall-android 2.7.24 the SDK queries Play by the subscription id
and returns the product with the id Wafra asked for (`QueryProductDetailsUseCase`),
and a purchase maps to `pro` by falling back from the exact id to
`<sku>:<base plan>:` and then the bare sku (`Entitlements.byProductId`). With no
offers in Play, `sw-auto` and `sw-none` select the same base plan. Do not add a
Play offer while the local trial ships: `sw-auto` paywall slots would pick it.

A product purchase that is not attached to `pro` is misconfigured: the store
may charge successfully while Wafra correctly remains non-Pro.

## Public SDK keys

Wafra reads Superwall's public client keys from the EAS production environment:

```text
EXPO_PUBLIC_SUPERWALL_IOS_API_KEY
EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY
```

They are public SDK keys intended to ship in the app. Never place Superwall
secret/server credentials in an `EXPO_PUBLIC_*` value. The production release
gate blocks either platform when its public key is missing or placeholder-like.

Because `expo-superwall` contains native code, a new native build is required;
an OTA update cannot add the SDK to an older binary.

## Localization and privacy

Publish English and Arabic variants in Superwall and let Superwall's built-in
locale localization choose between them: Wafra configures the SDK with a
`localeIdentifier` built from its saved app language and the device region, and
sends exactly ONE placement parameter with every `onboarding` and `pro_upgrade`
request: `language`, with the value `"en"` or `"ar"` taken from the saved app
language (the SDK's `localeIdentifier` is fixed when the SDK is configured, so
`language` is what follows an in-session language change, including choosing Arabic
in first-run onboarding). Use `params.language` to choose the Arabic variant. No
other placement parameter and NO user attributes are sent, so a rule or template
that reads `market`, `source`, `focus`, `intention` or `platform` will never match.
Manually QA Arabic RTL.

In 1.0.5, Settings → Data sharing → **Share app activity** is a separate
opt-in on Android and iOS. Without consent or in Private Mode, optional
Superwall event tracking is `none`. Products, purchases, restore and entitlement
checks still work. The SDK can send its pseudonymous alias, device context and
store data, and the service sees the request IP.

With consent, Superwall can associate native SDK events and Wafra's fixed
session, main tab, Settings, paywall, checkout and restore events with its
installation or device ID. These events measure use of the native screens.
They do not establish a sale or a remote paywall presentation. See the
[data minimization checks](./qa/billing-data-minimization.md).

## Entitlement behavior

`state.pro` is a local cache of the most recent confirmed store ownership answer.
On iOS, Superwall supplies that answer; its `UNKNOWN` status preserves the cache.

**Pro is not sold where it cannot be used.** Pro only gates automatic capture,
and iPhone capture needs iOS 16 (App Intents). An iPhone below that has no
capture module, so `proUsableOnThisDevice()` (`src/lib/purchases.ts`) is false
there: the billing provider returns no offers and refuses `purchase`, the Pro
screen and sheet show "Not available on this iPhone" with no plan, price,
purchase or restore, and onboarding skips its paywall. The App Store would
otherwise charge for something that can never work on that phone.

**A store answer the iPhone capture gate does not take is never reported as
Pro.** The native gate keeps the revision (time) of the last store answer and
refuses one that is not later, so a late response cannot shorten a newer
lease. The provider gives every answer a revision strictly later than the one
before it, so two answers taken in the same millisecond cannot collide, and
after checkout or Restore it waits until no answer is pending and reads the
Pro flag itself: if the store says Pro and Pro is not on, checkout answers
"Purchase not confirmed" and Restore answers that it could not check. A phone
whose clock was ahead at an earlier check and was then set right used to
refuse every later answer; the gate now ignores a saved revision more than five
minutes later than its own clock.

The billing SDK is not started on an iPhone that cannot use Pro, so no
checkout, hosted paywall or SDK data collection happens there.

On Android, `WafraPlayBilling.querySubscriptions()` performs a Google
Play Billing 8 subscription query when billing is configured, on foreground,
after checkout/restore, and when SDK events signal a possible change. Only a
successful response can grant or revoke purchased access. A successful empty
result means inactive; setup failure, disconnect, timeout, an unsupported binary
or malformed response means unknown and leaves prior access unchanged. Pending
purchases do not grant access. The weekly, yearly and retired monthly product
IDs share the same existing Pro contract. Founder and complimentary access stay
independent.

The Android SDK's cached subscription callbacks are refresh signals rather than
ownership proof. Query generations prevent an older response from overwriting a
newer one; purchase/restore invalidate prior requests and defer new checks until
the action settles. This avoids the SDK's failed-query-as-empty behavior without
adding a new offline grace cutoff. Google Play supplies the current ownership
answer, including paid-through cancellation; no expiry is inferred from the
SDK's nominal billing-period arithmetic. A new native build is required for this
module. An older binary without it cannot start a new purchase from Wafra's UI.

Ownership reads remain query-only. Once a successful Play answer grants Pro
locally and reports an unacknowledged purchase, Wafra durably saves that grant and starts background
`WafraPlayBilling.acknowledgeSubscriptions()` recovery. Startup, foreground,
checkout and Restore all use this path. A local durability failure does not ACK.
The ownership query exports only a safe `needsAcknowledgement` boolean in addition
to the existing ownership fields. Already-acknowledged subscriptions skip both the
full ledger persistence and the second billing query on foreground refresh.
An OTA bundle on an older native binary without acknowledgeSubscriptions still
grants queried ownership, but skips forced persistence and recovery entirely.

Recovery queries current Play subscriptions again, then acknowledges only
PURCHASED, unacknowledged Pro subscriptions. Pending payments, unrelated products
and already acknowledged purchases are untouched. Errors never revoke access.
Each attempt is bounded by the existing 12-second native query deadline; failed
attempts retry after 1 then 2 seconds, at most three attempts. Each retry performs
a fresh query so a concurrent successful Superwall ACK becomes a no-op. A later
normal refresh can start another recovery. Revoked or stale local sessions stop
retries. Release diagnostics are deliberately retained as the bounded field diagnostic.
Native diagnostics are limited to `ack:recovered` and
`ack:failed:<numeric-code>`; tokens, orders, receipts and Billing debug messages
are never logged. Tokens remain native and are not persisted by Wafra.

The module sends no data to a new service, never launches or consumes purchases,
and exports no receipt, order ID, purchase token or account identifier. Superwall
continues to own product prices and checkout. In SDK 2.7.24 its automatic purchase
controller acknowledges successful purchase callbacks, but its startup/restore
queries do not recover a failed acknowledgement. Wafra's separate recovery closes
that gap; `shouldObservePurchases` does not gate the automatic controller's ACK.

**The Android capture window.** Android hands bank texts and bank-app alerts to
Wafra while it is closed, so they follow a window that Wafra saves on the phone
(`bankNotificationAdmissionExpiresAt`). Google Play says that a plan is active,
never when it ends. The window therefore runs from the last time Play itself
confirmed the plan, for the grace the iPhone rule below gives that plan: thirty
days for the yearly plan, seven for the weekly and the retired monthly plan
(`src/lib/renewal-grace.ts` holds both). That can never outlast what an iPhone
allows. The encrypted ledger keeps the confirmed product and time; they are
this phone's own facts, so a backup does not contain them and a restore does not
change them. Opening Wafra offline does not start those days again. A cached plan
by itself is worth 25 hours from each opening, as before: that is the least a
subscriber gets, and all there is until Play has confirmed the plan on this
phone (the first opening after the update, for example, when it is offline).
Founder access and the three free days are unchanged.

An alert that arrives with less than half of the window left makes the
background task ask Play again, once the payment is saved and for at most six
seconds. Only a confirmed "active" moves the end. Inactive, unknown or no answer
changes nothing: the window ends on its own, and the open app decides. Capture
therefore goes on without opening Wafra as long as one alert arrives in the
second half of each window while Play can answer. The cost is bounded as on
iPhone: a plan cancelled after the last confirmation records for at most that
plan's grace on a phone where Wafra is not opened.

Outside the window Wafra does not read, announce or record a bank text: the text
receiver checks the same saved window (`CaptureWindow.kt`), so no "spent" banner
can appear for a payment Wafra did not record. The text stays in the phone's
inbox for a later scan. A bank-app alert that arrives then is read only if it is
still showing when capture starts again. An update installed over a version that
never saved a window goes on as before until Wafra is opened.

For iPhone automatic capture, a confirmed active subscription is mirrored into
the native App Intent gate. When exact transaction expiration is not yet
available, Wafra uses only a short bounded lease and replaces it when customer
information arrives. A plan that is set to renew, with no billing retry, keeps
capture past the current period end, because Apple renews in the background
and Wafra only sees the renewal when it next runs: seven days for the weekly
plan (one opening per paid week is enough), thirty days for the yearly plan
(one opening in the month after the renewal), seven for the retired monthly
plan. A cancelled plan or one in billing retry stops at the exact period end,
and a confirmed inactive answer clears the lease at once. A message that
arrives after the grace, before Wafra is opened again, is refused and not kept.

While capture is off or the lease has lapsed, the capture automations finish
without an error, so Shortcuts does not post an "Automation failed" banner for
every incoming message. Instead Wafra posts its own notification, if the user
allows Wafra notifications:

- capture switched off: once, until capture is turned on again;
- capture on but access lapsed ("paused"): at most once a day.

A message saved in between, or turning capture on, resets that throttle. The
notice carries no message text. With the provisional permission iOS setup
requests, it is delivered quietly to Notification Center without a banner. Capture status in Wafra shows the off or paused
state, and the Notification and Apple Pay setup checks still report it as an
error. Messages that arrive while capture is off are not saved; History import
is the way to recover them. iOS's own "Running your automation" banner is a
per-automation setting (Notify When Run) that the user controls in Shortcuts.

While capture is working, a bank SMS the automation hands Wafra gets the same
per-charge banner Android posts ("AED 45.00 · CARREFOUR", bank and card
underneath). On iPhone the bank-app Notification automation posts it too, at the
user's request; Android does not, because the bank's own push is already
showing, so an iPhone user sees both. It is a preview only: the App Intent has no
JavaScript parser, so `WafraInstantAlertReader.swift` reads the text with the
patterns of Android's `InstantAlert.kt`, generated into
`WafraInstantAlertPatterns.generated.swift` by
`scripts/generate-ios-instant-alert.mjs`. Nothing it reads is stored; the
ledger row is still the TypeScript parser's. It stays silent for credentials,
declines, promotions, pending or future charges and anything else that does
not plainly say money moved. Settings → "Alert me on every charge" turns it
off; erase turns it off, as on Android. After changing `InstantAlert.kt`, regenerate the Swift
file; CI fails while they disagree, and the macOS job checks the iPhone reader
against every corpus message.

## Existing RevenueCat subscribers

RevenueCat is no longer required in the Wafra binary. Existing subscriptions are
owned by Apple/Google, not by RevenueCat. On the Superwall build, verify old test
subscriptions using **Restore purchase** and confirm entitlement `pro` becomes
active. Keep the old RevenueCat dashboard only as long as needed for historical
reporting/audit; it is not the new runtime source.

## Physical-store QA

- Test weekly and yearly purchase on TestFlight and a Play-installed internal build,
  and check the yearly row's saving and per-week figure against the store prices.
  On iPhone confirm the "Save N%" badge actually appears: it is left out
  whenever the SDK does not hand back a numeric price, which fails safe but
  silently.
- A renewing weekly plan keeps iPhone capture 7 days past its period end
  (`STORE_CAPTURE_WEEKLY_RENEWAL_GRACE_MS`) and a renewing yearly plan 30 days
  (`STORE_CAPTURE_YEARLY_RENEWAL_GRACE_MS`). Check that a weekly subscriber who
  opens Wafra once a week never loses capture, and that a cancelled plan of
  either length stops at its period end.
- On Android, use a Play-installed build with a real plan; a license tester's
  plan ends far too soon for this. Open Wafra once online, then leave it closed
  for more than two days while bank texts or bank-app alerts arrive: each one
  must be recorded, and the widgets must follow. On a weekly plan an alert after
  day four makes Wafra ask Play in the background, so capture must still work on
  day eight without opening Wafra.
- On Android, let the free days end without a plan and receive a bank text with
  Wafra closed: no Wafra banner may appear and nothing may be recorded. Opening
  Wafra with a plan afterwards must still find that text in the inbox.
- Test Restore for subscriptions created before the Superwall migration.
- Test cancel/refund/expiry and verify revocation occurs only on confirmed inactive state.
- Launch offline after a confirmed subscription and verify cached access is preserved.
- Verify `/pro` lists both plans at storefront prices, and that pulling a product
  out of the Superwall app config makes it read "Price unavailable" with a retry
  rather than a guessed figure.
- Verify a cancelled checkout leaves no error, and that a completed purchase whose
  `pro` entitlement is not attached reports "Purchase not confirmed".
- Check EN/AR and RTL on onboarding and on `/pro`.
- Verify Privacy, Terms, Restore and renewal wording on `/pro` and on the published
  onboarding flow.
- Verify iOS native capture entitlement stops after the real subscription expires.
- Never use a side-loaded Android APK as final Play Billing evidence.

## Pulse checkout measurement

Keep the native Wafra paywalls and Superwall checkout. The app counts foreground opens,
onboarding, Pro screen and sheet presentations, store price responses, weekly and yearly
attempts, and checkout and restore outcomes. An after-trial open means the first counted
open that day was past the three free days without another entitlement. Store-reported
payment totals come separately through signed Superwall events. A device can confirm Pro
on restore without a new payment. Unconfirmed, pending and cancelled purchases remain separate.

Ship Pulse first. Review the privacy policy and both stores’ forms before distributing
the mobile update. The description of build 436 in the 1.0.2 usage notes is historical.
Use the store consoles for impressions and downloads before first launch. Pulse can miss
short visits, phones that never reconnect and people who turn sharing off. Never infer
individual behavior or a conversion cohort by dividing these independent event totals.

Pulse uses **Share anonymous usage counts** independently of Superwall activity
consent. It emails the owner for a
first-day open or a new paid subscription. The morning report groups yesterday's
activity by each phone's local date and verified payments by Dubai date.
Reports can be late, and a reinstall can trigger another first-day open.

On Android 1.0.6 the Superwall lookup has four seconds. An empty response,
error or timeout leads to one direct Play query, with a 650 ms pause after
a fast failure. The native query has six seconds and the bridge waits at
most eight seconds for it. A mismatched plan, trial or missing
localized price never authorizes checkout. Restore still checks the separate
Play ownership query if the SDK is unavailable. If a restore takes over eight
seconds, the ownership check proceeds while checkout and additional SDK
restores wait for the original SDK call to settle. A transient query failure can
retry the read once. A confirmed empty answer stays empty, and an unresolved
answer preserves the previous entitlement. Never retry the purchase itself.
Optional anonymous diagnostic counters distinguish recovered reads, empty
catalogs, invalid plans and failed requests. Older reports cannot show the cause.

A failed direct price query returns only Play's response code. After a quick
connection failure Wafra asks once more, never after a timeout. Beside
`play_catalog_error` it then counts at most one reason: `play_catalog_unavailable`
(billing unavailable or unsupported, for example no Play account),
`play_catalog_connection` (network, service or timeout) or
`play_catalog_refused` (item unavailable or developer error). Other failures and
older binaries count no reason. When Play answers but neither plan is usable
(missing, inactive, or with an extra offer or wrong period) the count is
`play_catalog_empty`; when only one is, see `prices_weekly_only` and
`prices_yearly_only`. Before release, confirm that Pulse drops counters it does
not know, as usage-counts.ts expects, or teach it these three first.

For a Play check use the Wafra license tester on a clean emulator with Google Play.
Open the official app.wafra.android listing and confirm localized plan prices. Cancel
once and verify that access stays unchanged. Only proceed with an explicit Google
test card. Verify the resulting Pro flag separately from free access. On a fresh test install
using the same Play account, verify automatic recovery or use Restore if offered.
Confirm Pro is active without a new order,
and confirm a sandbox delivery at the Pulse endpoint. An earlier live build can verify
billing but cannot demonstrate the new counters. Use synthetic fixtures for analytics
and exclude test activity when evaluating real sales.
