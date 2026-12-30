# Google Play compliance package

_Prepared 6 November 2026. Complete against the exact AAB uploaded to Play._

## Financial features declaration

Wafra is a **personal budgeting / expense-tracking app**. It is not a bank,
payment processor, lender, broker, crypto exchange, remittance service, wallet
that holds funds, or financial-advice service. It cannot initiate, approve or
move money. Users record or import information about activity that already
happened.

## SMS permissions declaration

Permitted-use category: **SMS-based money management / budgeting**, subject to
Google Play review.

- `READ_SMS`: after an explanation and consent, Wafra reads retained SMS on
  the device to find financial alerts for the user's ledger. It ignores
  non-financial messages. Automatic scanning does not upload raw SMS bodies.
- `RECEIVE_SMS`: if the user separately enables live SMS tracking, new
  messages can trigger on-device processing in the background. Supported
  activity can update the ledger; uncertain activity may enter Review.
  Wafra can additionally show a transaction notification when enabled.
- Inbox history works without live tracking. Manual entry works without
  either SMS permission. Bank-app notification access excludes the default
  SMS app and recognized messaging apps regardless of SMS permission.

Reviewer evidence to attach: release-build screen recording showing the in-app
prominent disclosure immediately before each Android permission prompt, a deny
path that leaves manual entry usable, an approved historical scan, and a live
supported bank alert creating one ledger entry.

## Foreground service permissions declaration

`modules/sms-reader` declares `FOREGROUND_SERVICE_DATA_SYNC` with
`foregroundServiceType="dataSync"` for the user-started import of past SMS
history, which must keep running while the user leaves the app. The Play
Console declaration (App content → Foreground service permissions) was
completed on 2026-11-06 and is listed as actioned. Update it if a new
foreground service type is added.

## Data Safety draft

Do **not** submit “No data collected” without reviewing the exact enabled SDKs
and optional network features in the submitted AAB.

- Android SMS/bank-notification content used for automatic tracking is processed
  on-device and is not uploaded to the relay.
- On teaching a bank layout or confirming an unchanged reading of an unknown
  format, the user can keep it private or explicitly enable sharing. Both
  choices save locally. Outgoing sharing stays off without affirmative consent,
  including for earlier default-on settings. While consent remains on, an
  eligible save can send a screened layout (sender code, currency, direction,
  generic words and field placeholders) to the relay and uses an anonymous
  pairing for this purpose. The relay receives the network address. Published
  layouts are downloaded separately. Check collection, purposes, retention
  and deletion against the shared-format section of the Privacy Policy.
- Main ledger records are stored in encrypted app storage on the device.
- Since 1.0.5, **Share app activity** is a device-only opt-in, paused in
  Private Mode. Superwall can link session starts, main tab and Settings
  views, paywall, checkout and restore steps, and native SDK events to its
  own identifiers. Billing, entitlement checks and associated SDK requests
  still operate without consent. Pulse's **Share anonymous usage counts**
  starts on independently. Neither setting sends bank-alert content.
- In 1.0.6 the existing optional anonymous App interactions / Analytics
  reports add once-per-install setup milestones, goal categories, coarse
  screen duration, reminder choices, first transaction and capture events,
  and returns on days 1, 3, 7 and 30. No raw answers, financial values,
  exact event times or device identifiers go to Pulse. Store reports and
  web analytics stay separate. Include Analytics for **Other actions**
  as well as **App interactions** to cover optional setup choices.
- In 1.0.7 the same choice covers the first active day of each Monday–Sunday
  week, first-day setup and activation, and returns relative to a measured
  first day. The date guards stay on the phone. Pulse compares daily totals
  without a persistent installation ID. Aggregate Play reports and internal
  issue emails add no new data sent by the app.
- After 1.0.8 the same choice covers two daily failure counts: Wafra's error
  screen was shown, and a save failed. No error text or screen name. Google
  gives "the number of times your app has crashed" as its example of **Crash
  logs**, so check that **Crash logs** and **Diagnostics** are both declared
  as collected for Analytics before that release.
- Review **App interactions**, **Device or other IDs** and **User IDs** for
  Analytics alongside the existing billing purposes. Check purchase history,
  diagnostics and approximate location against the shipped SDK and actual
  processing. Assess any sharing and service-provider exceptions separately.
  Only mark a type optional if users can decline all collection of that type
  across builds and regions. See [Google Play's Data safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en).
- Optional feedback deliberately sends the exact previewed, redacted report to
  Wafra's relay and retains it for at most 14 days.
- Optional statement/email/trusted-device features can send user-selected data
  to Wafra's relay as described in the Privacy Policy; raw statement/email data
  is processed transiently and structured results are device-sealed.
- Wafra has no ads. Its Superwall and ML Kit integrations can process
  diagnostic or analytics data as described above and below.
- ML Kit GenAI Prompt API (`com.google.mlkit:genai-prompt`, Gemini Nano via
  AICore) runs inference on the device; Wafra sends it only an Ask question or
  an unclassified merchant name and makes no network request of its own for
  it. Google's ML Kit Android data disclosure
  (https://developers.google.com/ml-kit/android-data-disclosure) states that ML
  Kit SDKs collect device information, app information and performance/usage
  metrics for diagnostics and analytics. Declare that SDK collection in the
  Data Safety form after checking the disclosure for the exact shipped
  version.

## Remaining Play Console blockers

- Sensitive SMS permission declaration approval.
- Final Data Safety answers checked against the uploaded AAB and Superwall SDK.
- Financial features declaration, content rating, target audience and app-access
  tasks in the publisher's Play Console.
- Production Superwall public key, products, `pro` entitlement, `pro_upgrade`
  campaign and store-formatted pricing verification.
- Global English Play screenshots and 1024×500 feature graphic captured from a
  release-like build.
- Public Privacy/Terms/Support URLs and monitored support contact.
