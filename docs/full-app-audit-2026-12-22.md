# Wafra 1.0.8 polish and reliability audit — 22 December 2026

Read against commit `a400071c` on `release/1.0.1` (iOS build 208, Play build 453),
which Google Play was serving on this date. No app code was changed.

How sure each item is:

- **Tried**: reproduced in the 1.0.8 web build with sample data, or by running
  the app's own functions.
- **Read**: the code path was read end to end. Not run on a phone.
- **Reported**: found by a read-only reviewer and not re-checked. Confirm before
  fixing.

Nothing here was tested on a real phone or simulator. Size is S (hours),
M (a day or two).

**Status on 25 December 2026.** Everything below is repaired or built in the
version after 1.0.8. Two parts were left out on purpose: checking each bank
separately for silence (item 16), because a card nobody uses any more would raise
false alarms, and rewriting the tests that match source text (item 20), which
changes nothing for users. Items 10, 12 and 19 also need a step in the owner's
accounts: deploying the server, creating the `production-ota` environment, and
moving the uptime check onto `main`.

## Behind the scenes

| # | What happens | Evidence | Sure? | Size |
|---|---|---|---|---|
| 1 | **Android capture stops 25 hours after Wafra was last opened, for paying subscribers too.** Bank-app alerts are dropped; one that was swiped away is gone. Alerts still showing are swept up on the next opening, and bank texts are read from the inbox then. Founder access never expires, so the owner's phone cannot show this. iPhone keeps capture until the renewal date plus 7 days (weekly) or 30 days (yearly). | `src/lib/trusted-bank-notification-packages.ts:36,50` (function run: 25 h); `NotificationCapturePolicy.kt` `isLeaseActiveAt`; `BankNotificationListenerService.kt:69`; `src/lib/android-live-background.ts:292`; renewed only from the open app, `src/hooks/use-auto-import.ts:715-738`; iPhone rule in `src/lib/billing.ts:40-81` | Tried (function), Read (native) | M |
| 2 | **After the free days end, Android still shows "spent" banners for bank texts it no longer records.** | `SmsDeliveryReceiver.kt` posts the banner before the entitlement check; `InstantAlert.kt:56,85` checks only the person's switch | Read | S |
| 3 | **A backup holding a payment marked "Checking", or one proven by a balance, cannot be restored.** Wafra blames the password (encrypted) or says it is not a Wafra backup (plain). Accepting the payment with "Looks right" first avoids it. In the code since 29 Nov (`5121ecaa`). | `src/lib/backup-validation.ts:74` accepts `universal`, `semantic`, `ai`; `src/lib/best-effort-autopost.ts:1440` also writes `checking` and `balance` | Tried | S |
| 4 | **No backup reminder and no "last backup" date anywhere.** Items waiting in Review are left out of a backup without saying so. | No match for either in `src`; `src/lib/store.tsx:4598-4636` | Read | S–M |
| 5 | **Moving to a new iPhone by device backup ends at "Your ledger could not be opened".** The key is this-device-only, so the copied ledger cannot be read. The screen offers Try again (which it says will not help) or Erase, and never mentions restoring a Wafra backup. | `src/lib/state-storage.native.ts:218`; `src/lib/i18n.ts:1573`; `src/components/storage-recovery.tsx:243-264` | Read | S–M |
| 6 | **A mistyped date makes a payment vanish from its month.** Edit accepts `2026-13-45`. December went from 40 to 39 payments and the net moved by exactly AED 359.79. | `src/components/entry-detail-sheet.tsx:274,704-716` checks the shape only | Tried | S |
| 7 | **Android: a deleted payment or card can come back** after an update with a newer message reader, because the last 14 days are read again and ordinary deletions are not remembered. | `src/lib/capture.ts:129,425-440`; `src/lib/import-plan.ts:2010`; tombstones cover auto-added rows only | Tried at planner level | S–M |
| 8 | **A failed save is silent.** The error is recorded, but only a failed load reaches a screen. The app looks fine until it is closed. | `src/lib/store.tsx:3431-3434`; `src/components/onboarding-gate.tsx:1434-1439` | Read | S–M |
| 9 | **Crashes caught by the app's own error screen are reported nowhere.** No crash reporting is installed. A count could travel with the existing anonymous daily report. | `src/components/app-error-boundary.tsx:91-100`; `src/lib/usage-counts.ts` | Read | M |
| 10 | **"Report a problem" messages arrive with no notice** and are deleted after 14 days. The live inbox held none on 22 Dec, so nothing was missed in that window. | `server/src/index.ts:3127-3206,3600` | Read, live count checked | S |
| 11 | **A Play build can go out with failed checks.** 1.0.2 (build 431, `a104cb6a`) did: the failed check was "Keep initials: could not be pressed", the question that hid the logos. 1.0.8 passed everything. | CI run 48947825389, build run 48947827084; `release/1.0.1` has no branch protection; the CI gate in `build-apk.yml:155-174` only runs for the unused automatic submission | Tried | S |
| 12 | **Small fixes cannot reach phones without a store release.** The update route only runs from `main`, about 906 commits behind, and its `production-ota` environment does not exist. | `.github/workflows/ota-update.yml:80` | Read | M |
| 13 | **Bank texts written as `$45.20`, `£12.50` or `€12.50` get no instant banner on Android.** They are still recorded. `USD 45.20` works. Matters for the US and Europe. | `InstantAlert.kt` `CUR` and `AMOUNT_RE` have no symbols | Read | S–M |
| 14 | One alert held for review can block newer ones, because each wake reads the 12 oldest. | `src/lib/android-live-background.ts:62,222,248` | Reported | S–M |
| 15 | Widgets do not refresh when a payment is captured in the background (Android). | `src/lib/android-live-background.ts:350-367` | Reported | M |
| 16 | Set-up that never worked looks fine. The "stopped" check needs 6 captures over 14 days and pools all banks. | `src/lib/capture-pause.ts:23-29,77-80` | Read | M |
| 17 | iPhone: "Not now" on reminders also silences payment alerts, while Settings still shows them on. | `src/components/onboarding-gate.tsx:907-911`; `src/app/settings.tsx:1347` | Reported | S |
| 18 | iPhone: the 9 pm "spent today" figure is the one from the last opening. | `src/hooks/use-auto-import.ts:1870-1903` | Reported | S–M |
| 19 | The server has no uptime check, and its GitHub deploy lacks secrets. | `server/`, `deploy-relay.yml` | Reported | S |
| 20 | The iPhone checks hang now and then (6 of 29 runs), and tests that match source text fail for harmless edits. | `.github/workflows/ci.yml:354` | Reported | M |
| 21 | About 8.6 MB of iPhone-only videos and fonts ship inside the Android download. | `src/lib/ios-setup-recordings.ts:26-35` | Reported | S |

## Look and feel

### Small bugs

| What happens | Evidence | Sure? | Size |
|---|---|---|---|
| Spending's search icon opens the calendar; the search box is behind the tab bar and not focused | `src/app/(tabs)/flow.tsx:428,488` | Tried | S |
| Tapping Expense, even when already selected, changes a chosen category to Groceries | `src/app/add-transaction.tsx:502-508` (locked by `protected-handlers.json:270`) | Tried | S |
| "Add bank statements" says to choose the file "below"; the button is above (English and Arabic) | `src/app/statement-import.tsx` | Tried | S |
| Ask Wafra answers Arabic questions half in English ("Spending", "transactions", "so far", "Top category", "Average transaction"), and a suggested question contains "rent" | `src/lib/wafra-assistant.ts:2059-2071`; `src/lib/assistant-copy.ts:174` | Tried | M |
| The currency picker finds nothing for "dollar"; only codes match | `src/components/ledger-currency-sheet.tsx:57` | Read | S |
| Someone who chose to add by hand gets "Check alerts" as Home's main button. It does nothing, and opens the paywall once the free days end. Pull to refresh does the same | `src/screens/journal-home-screen.tsx:1274`; `src/hooks/use-auto-import.ts:1080-1092` | Read | S |
| A card statement opened from a due row opens again after saving or hiding | `src/app/cards.tsx:91-95` (closing alone was fine when tried) | Reported | S |
| Improve categories drops unsaved answers on back | `src/app/categorise.tsx:114-115` | Read | S |
| Joining two cards or removing a limit has no confirm and no undo | `src/app/(tabs)/wallet.tsx:467-470`; `src/components/limit-sheet.tsx:272-276` | Reported | S |

### Behaviour

- **One row, one result.** Tapping a shop's name opens the payment on Home but
  the shop's page on Transactions and Spending (Tried). Open the payment
  everywhere and link to the shop from inside it.
  `src/components/transaction-row.tsx:122`, `src/components/home/home-recent.tsx:123`.
- **Notifications should open what they are about.** No tap handler exists, so
  every one only opens Wafra (Read). `src/lib/notifications.ts`.
- **Tap the current tab to go to the top.** It does nothing today (Read).
  `src/components/tab-bar.tsx:173-176`.
- **Bills in date order.** Six subscriptions sit above a DEWA bill due in three
  days, a card due on 31 Dec and rent due on 1 Jan (Tried).
- **Add bank statements** should ask for the day/month order only when a file is
  ambiguous. `/import-sms` and `/statement-import` overlap.
- **Page transitions** slide on some Android pages and fade on others (Reported).
  `src/components/app-root-layout.tsx:268,274-305`.

### One version of each thing

- Page titles: two styles (large under the arrow, small beside it).
- Search boxes: four styles (Transactions, Merchants, Transfers, Settings).
- Buttons: the older small green one is still used in create sheets and
  confirmations; the order of Cancel differs.
- Dates: entered four different ways. The picker in
  `src/components/transaction-filter-sheet.tsx:259-278` is the good one.
- Plus and minus signs: `+AED 7,993.64` on Home, `AED +250.27` on Spending.
- Switches: green in Settings, black in Customize Home.
- Payment cards: the same card appears twice, once in a bright blue that belongs
  to no other page, and the amount has no currency.
- Home-screen widgets draw letters on both platforms.
  `src/lib/widget-logo.ts` always returns nothing, left over from 14 Nov
  (`39b91f22`), when 1.0 shipped without logos.

### Words

| Now | Suggested |
|---|---|
| Auto-add bank alerts · From unverified formats | Add new kinds of bank alerts automatically |
| Send a note or improve the bank parser | Report a problem or a bank message Wafra misread |
| Export plain JSON · Plain JSON · not encrypted | Backup without a password |
| Ledger currency | Main currency |
| Amount in your ledger currency | Amount |
| Review the available features and store price before choosing a plan. | Say what Pro did for them, such as "Wafra added 37 payments this month" |
| Of the 250 purchases whose category it was actually asked for, it filed 250 under a real category. | Wafra sorted all 250 purchases it was asked about. |
| Only separately relay-delivered supplemental imports can reach trusted devices, and joining never backfills older transactions. | New imports reach your other devices. Older payments are not copied over. |
| Tracking, Capture and Automatic capture for one feature | Pick one word |

Arabic uses four words for "transaction" (المعاملات، العمليات، الحركات، القيود) and
mixes two digit styles (Tried for the first two words, Reported for the rest).

### Accessibility (Reported)

- Payment card rows are read out without figures. `src/app/cards.tsx:243`
- Edit's errors are shown by colour only. `src/components/entry-detail-sheet.tsx:692,714`
- Inactive accounts and cards are too faint, 2.4 to 3.9:1.
  `src/app/(tabs)/wallet.tsx:1022`, `src/app/cards.tsx:466`
- Choice sheets do not speak their explanations. `src/components/ui/choice-sheet.tsx:127`

## Decisions for the owner

1. **Payments waiting in Review never show on Home, and expire after 30 days.**
   The Home row was removed on purpose on 15 Sep (`52e1d566`) and tests keep it
   out. Recommendation: one quiet line, only when something is waiting. This also
   covers a first Apple Pay payment, which waits in Review while Home says nothing
   has arrived.
2. **Real logos on home-screen widgets**, to match the rest of the app.

## What held up

338 screenshots of 1.0.8 in light, dark, Arabic, a small phone (360×640) and 1.6×
text: no page errors, no sideways overflow and no unlabelled controls. TestFlight
lists no crash reports. Saving is all-or-nothing, an unreadable ledger is never
overwritten, and restore either completes or changes nothing.

Letters instead of logos in the audit screenshots came from testing in a browser:
Brandfetch only serves its logos to the app itself. They are not an app fault,
except on the widgets above.

## Being done elsewhere

Speed on large ledgers, haptics, press effects, search smoothness and swipe on
rows are in progress in the "Wafra UI and UX review" thread
(`.worktrees/touch-feel`). Do not repeat them here.

## Not covered

Real phones and simulators, the full test suite, a visual pass of onboarding,
native sheets, Play Console crash rates and Play reviews.
