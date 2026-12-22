# Apple App Store compliance package

_Prepared 10 September 2026. Complete against the exact archive selected in App Store Connect._

## App Privacy draft

For 1.0.5, include optional Superwall activity linked to SDK identifiers
alongside core billing, Expo and the separate anonymous Pulse counts.
**Share app activity** starts off on each device and pauses in Private Mode.
Recheck the [draft answers](./app-privacy-answers.md) against the archive,
SDK traffic and dashboard integrations. The lack of an ATT prompt alone
cannot establish whether tracking occurs.

Relevant categories to review in App Store Connect include financial information
and purchase history used for app functionality, customer-support content sent
only when the user explicitly submits feedback, and any identifier/purchase data
Superwall documents for the shipping SDK version. The main ledger itself is
stored in encrypted app storage on the device and is not a Wafra account/profile.

QA-008 update: online merchant and bank logos are off by default on both iOS and
Android, including older saved states without an explicit logo preference.
Settings → Online merchant logos explains that opting in shares cleaned names
with Brandfetch, which also sees requested domains and the network address.
Private Mode overrides that choice. Turning the switch off revokes queued
lookups and removes remote image sources; requests already sent cannot be recalled.
App Privacy must still disclose the union of enabled optional collection:
Purchase History remains in the draft because of Superwall, and Brandfetch
merchant lookups are an additional source only after opt-in. Do not remove a
data category merely because this optional feature starts off. Retention,
linkage and dashboard integration evidence remain release gates.

6 December 2026: the QA-008 paragraph describes earlier builds. The release
line `release/1.0.1` has no online logo lookup and no logo setting (see
"Merchant and bank logos" in `docs/privacy-policy.md`). If online logos return,
update the policy and both stores' privacy forms in the same release.

QA-009 update: App Lock enables a native iOS inactive-window cover and Android
secure-window protection for the recent-apps preview. Hide widget amounts with
App Lock starts on, omitting monetary values from the shared widget summary
while App Lock is enabled, even after unlocking the app. Names, dates and counts
can remain visible. Native candidate QA must verify recents, Face ID/passcode
return, cold start, Home Screen widgets and preference changes; source tests
do not prove the operating system has refreshed an existing widget image.

The current iPhone automatic-capture path is user-configured Apple Message
automation invoking Wafra's local App Intent on the same iPhone. Do not say that
Wafra reads the iPhone Messages inbox. Optional relay-backed email, PDF/CSV and
trusted-device features are separately initiated by the user and are described
in `docs/privacy-policy.md`.

## Export compliance

The binary contains application-level cryptography including X25519,
HKDF-SHA-256, AES-256-GCM and SQLCipher. Build 155 has a retained
[application-specific exempt-use assessment](apple-export-assessment-155.md),
recorded in `apple-export-compliance.json` and matched by
`ITSAppUsesNonExemptEncryption=false` in the app configuration. This is not a
no-encryption or OS-only declaration. Reassess it when the cryptographic scope
changes; repository automation still rejects missing or inconsistent decisions.

## App Review notes

The text below is the App Review note for the 1.0.1 candidate (the setup
screens changed after build 197, whose note described the older flow). Keep
App Store Connect and this section identical. Provide synthetic demonstration
data only: never a real user's bank message, account credential or reusable
bearer token.

```text
Wafra is a personal money organizer, not a bank or payment service. No Wafra account, bank login, or sign-in is required. It cannot approve payments or move money.

REVIEW WITHOUT A SHORTCUT
1. Complete the initial preferences and ledger-currency choices. Choose manual tracking, or Skip for now on the iPhone capture setup screen. Leave Shortcuts automation unconfigured.
2. Use Add transaction to add a synthetic expense and income in the selected currency. Review the ledger, budgets, bills, card dues, accounts and savings goals.
3. Open Settings and tap the card at the top. It is titled "Free automatic capture" during the first three days after first launch and "Wafra Pro" afterwards. On that screen tap Paste a bank message, paste the synthetic alert below, tap Parse pasted text and review the proposed result. No real financial message is needed. This example is AED; choose AED as the demonstration ledger currency.

Credit Card Purchase
Card No XXXX1234
AED 34.15
SAMPLE CAFE
09/11/26 10:30
Available Balance AED 9000.00

OPTIONAL AUTOMATIC CAPTURE
The user adds an Apple Shortcuts personal automation that invokes Wafra's local App Intent. Wafra does not independently read the iPhone Messages inbox. The broad Message trigger may pass personal conversations as well as bank alerts into a protected local queue. Processing occurs on the iPhone; unrelated content is discarded after processing, and pending records expire after 30 days. This local path does not upload Message content. Supported formats and availability vary by bank, device and iOS version. Optional network-backed imports and sharing are separately initiated and disclosed.

PURCHASES
Three days of Pro access from first launch do not start a subscription or charge. Afterward automatic capture requires Pro; manual entries, pasted alerts, statement imports and backup/restore remain free. When Pro is not active, automatic capture pauses and nothing already in the ledger is removed. The Pro screen offers weekly and yearly App Store subscriptions through Superwall with purchase and Restore controls, and links to the Privacy Policy and Terms of Use. There is no Wafra cross-platform login.

Privacy: https://wafra-app-azg.pages.dev/privacy/
Support: https://wafra-app-azg.pages.dev/support/

TEST AUTOMATIC CAPTURE (OPTIONAL)
1. In Wafra, open Settings > Automatic capture. Setup asks one question, "How does your bank tell you when you pay?". Choose "It texts me".
2. On iOS 27 or later: tap Open Shortcuts, tap Add Shortcut, tap the arrow beside "When I receive a message" and turn Automation on. Return to Wafra and answer "Yes, it's on".
   On iOS 26 or earlier: Wafra shows the steps to create the automation yourself: in Shortcuts open Automation > New Automation > Message, leave Sender empty and put one space in Message Contains, choose Run Immediately, and select the Wafra Capture shortcut.
3. Send the device a text containing the synthetic alert above. The transaction appears in Wafra (open the app once if it has not been processed yet).
Apple Pay: choosing "It doesn't, or I'm not sure" opens Apple Pay setup instead, which adds a Wallet automation that runs the Wafra action "Capture Apple Pay purchase".

SANDBOX PURCHASE
Settings > the card at the top ("Free automatic capture" during the first three days, "Wafra Pro" afterwards) > choose Weekly or Yearly > subscribe with a sandbox Apple Account. Restore purchase is on the same screen. On an iPhone below iOS 16 no plan is offered, because automatic capture needs iOS 16.

Terms of Use: https://wafra-app-azg.pages.dev/terms/
```

Automatic capture cannot be shown to a reviewer without a phone that receives
bank texts or makes a Wallet payment. Attach a short screen recording of the
setup and of one captured alert if App Review asks how the paid feature works.

## Remaining App Store Connect blockers

Read on 6 December 2026; the full board is `global-launch-board.md`.

- Paid Apps Agreement in effect for Nasida Apps LLC (U.S. tax form). Until
  then App Store Connect reports `CANNOT_SELL` in every territory and StoreKit
  returns no products in the sandbox or TestFlight.
- Rename the store version to the candidate's version, attach the submission
  build, paste the review note above, and add both subscriptions to the
  version's first submission from the version page.
- One sandbox purchase, restore and expiry on a real iPhone (`docs/billing.md`,
  "Physical-store QA"), once products load.
- Publisher confirmation of the export-compliance answer
  (`docs/rc1-encryption-assessment.md`).
- Corrected Privacy Policy and Terms deployed to the public URLs.
- Counsel review of the Terms and Privacy Policy remains unrecorded.
