# Wafra mobile acceptance guide

Use synthetic balances and a disposable test ledger. Repeat in English and Arabic,
at the largest supported text size and with VoiceOver or TalkBack. All checks
below are device acceptance steps. Automated checks cannot establish real
bank delivery, OS permissions, reminder scheduling or performance on a phone.

## Bank texts and the first result

Follow [iPhone tester setup](iphone-tester-setup.md) to install the Shortcut
and enable the automation. The default space filter can forward personal texts
to local filtering and can miss messages without a space. Check that disclosure
before turning it on. A successful connection test must leave the ledger
unchanged. Try the alternate install path and a cancelled handoff.

* Verify that a qualifying entry shows the saved account and merchant. A
  pending alert should open Review. A message that carries no bank evidence
  should never count as a recorded purchase.
* Use two accounts with the same ending. A distinguishing bank or instrument
  can resolve a match. When it remains ambiguous, confirm the correct account
  in Review. Replaying the receipt must leave a single entry. Change the
  suffix in a later example to check that an earlier correction cannot
  override stronger evidence.
* With Wafra closed and the iPhone locked, check alert delivery, then reopen
  Wafra. On Android, repeat with each enabled capture source.
* On Home, open **Capture status**. Check that the recent processing time,
  latest transaction date, monthly count and alerts awaiting Review describe
  different things. Routine messages and duplicates can advance processing
  without creating entries. Test a paused source, disabled capture and
  reconnection.

## Plan until payday

On Home, open **Plan until payday**. Select a monthly day or use the day
of a recorded salary. The next payday is strictly after today. Day 31 maps
to the last day of shorter months. This choice does not change reporting
periods. Saving persists the day and reserve in the ledger currency. A test
purchase is a temporary calculation.

1. With 1,000 in cash and bank balances, 200 of unpaid bills, a card payment
   of 100 and a reserve of 150, verify that 550 remains. A test purchase of
   75 leaves 475. Reopen the screen to see 550 and check that no transaction
   was added. Try a purchase above 550 and check the shortfall.
2. Include payments on payday. Check a previously paid bill, partial card
   settlement and debit recorded on a separate instrument. Credit limits
   and debit card balances cannot add to available cash. Rounding down the
   daily amount must not raise the total.
3. Refresh a stale bank balance in Wallet. For multiple plausible funding
   accounts, check each balance. Add a later manual expense and check that a
   running bank balance falls. A newer debit against a quoted balance should
   trigger a refresh prompt. Test unassigned expenses and unfinished imports.
4. Remove the plan, change ledger currency on an empty ledger and restore a
   previous plan. No reserve may silently change currency.

The estimate uses recorded balances and scheduled payments through payday.
It includes unpaid bills from the current reporting month and explicit older
notices. It cannot reconstruct earlier missed bills without evidence. It
excludes future salary, unconfirmed alerts, predicted renewals and costs the
user has not recorded. An old bank quote can block the estimate. A manual
running balance depends on the person keeping the ledger up to date.

## Refunds, subscriptions and statements

* Open an explicit refund and its purchase on the same account. Check a
  full credit, two partial credits, two competing purchases at the same
  merchant, a converted purchase and a reward. The comparison uses a 30-day
  window and should never mark a debt as settled or change spending totals.
* Open a recurring service in Bills. Compare the latest price with the
  previous pattern. Check reminders close to the cutoff, with permission
  denied and when a bill already tracks the renewal. Eligibility cannot
  guarantee that the OS will deliver a reminder.
* In statement import, check a saved match, a conflicting row and an entry
  created directly by import. Inspect the original transaction from the
  comparison. This covers retained statement links across imports. It cannot
  verify missing rows or reconcile opening and closing balances.

## Portable backups

In Settings, open **Data and help** and choose **Create encrypted backup**.
Use a unique password with at least 12 characters and keep it safe. Wafra
cannot recover a lost password. The encrypted format uses AES-256-GCM and
scrypt with N of 32768, r of 8 and p of 3. It accepts up to 16 MiB of
unencoded ledger data. The file picker and plain JSON export allow up to
32 MiB. Plain JSON and CSV contain readable data.

1. Use synthetic data to test the system file picker, cancellation, sharing
   and password entry on both phones. Time encryption and decryption on the
   oldest supported phone. Verify that an incorrect password and a modified
   file both leave the current ledger untouched.
2. From Welcome and Settings, open an encrypted file and an older JSON file.
   Check dates and counts in the preview. Back out without replacing anything.
   Add a captured transaction while the preview is open. A changed ledger
   must require a fresh preview before replacement.
3. With App Lock enabled, lock the phone during file selection, password entry
   and preview. After the lock grace period, no sheet should appear above
   App Lock. Restore only on the disposable test ledger. Verify the local
   lock, language and privacy choices survive, raw message text stays out
   of Private Mode and the restored ledger survives restarting the app.
4. A file that opens with the right password but can't be restored must say
   that the backup can't be used here and keep the file, never "wrong
   password". A wrong password and a damaged file can't be told apart, so they
   share one message.
5. After the share sheet closes, Wafra asks whether the file was saved.
   Neither phone tells an app that, so only "Yes" sets the last backup date.
   A restore sets it to the day the file was made. The date and the reminder's
   "Not now" stay on the phone: they aren't in the file, and an erase clears
   them.
6. Payments waiting in Review aren't in the file. Since 1.0.11 it says when
   their texts came, so a new Android phone that has the same texts asks again.
   The person's answers in Review are in the file, by the message's number,
   time, amount and side and without a word of it, so an answered message is
   neither asked again nor added on the next phone.
   Payments, cards, accounts and bill reminders the person deleted are
   remembered in it too, so they stay deleted when an update reads recent
   messages again. A full scan the person asks for brings the deleted ones back,
   but not a message answered "Not a transaction".
7. A new Android phone gives the copied texts new numbers. Wafra knows a text
   again by its exact time, its amount and its card digits, so nothing is added
   twice. A file from 1.0.8 or older says nothing of answers or deletions: after
   restoring one, a re-read that Wafra starts itself asks about a payment the
   file doesn't have instead of adding it.

### After an update from 1.0.8

That version kept no list of what was deleted. The first time the new version
reads the last 14 days again, a payment 1.0.8 would have added and that is no
longer there is asked about in Review once, not added. A card payment and the
statement of a card that is gone are shown there for reference. A bill whose
reminder is still in the inbox isn't made again; the next reminder makes it.
Check it on a disposable Android phone: in 1.0.8 delete one payment, one card and
one bill of the last two weeks, then update, open the app and leave it in front
without touching it for a minute or two: since 1.0.11 these messages are read
again behind the scenes, page by page, and only while nobody uses the phone.

### Moving to a new iPhone

The key that opens the ledger never leaves the phone that made it. A ledger
copied to a new iPhone therefore opens on "This copy can't be opened on this
phone". The way across is a backup file: make one on the old phone, choose
**Remove this copy** on the new one, then **Restore from a backup** on the
first screen. Test this on two real phones; a simulator can't show it.

### A change that couldn't be saved

When a save fails and no later one succeeds within four seconds, "Your last
change isn't saved yet" stays above the tab bar with **Try again** until a save
works. To see it on a disposable phone, fill the storage and edit a payment.
