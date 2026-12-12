# iPhone tester setup

## Catch new bank texts

1. During onboarding, tap **Set up bank texts**. This opens the instructions
   for your iPhone directly. To come back later, open **Settings → Capture
   sources** in Wafra.
2. Follow the instructions for your version below. Apple asks you to enable
   the automation yourself. If Shortcuts asks for permission to send the
   message to Wafra, review the prompt and allow it to continue.
3. Return to Wafra. It tries a connection test after you add the Shortcut.
   If needed, use **I added it — test it**. A successful test checks the
   connection without adding a transaction.
4. After you turn on the automation, confirm that step in Wafra. You can
   finish now. After the next incoming bank alert, check **Transactions** or
   **Review**. A message receipt alone can come from any matching text. Wafra
   waits for a qualifying bank alert before reporting one.

The default trigger passes every new message containing a space to Wafra,
including personal texts. Wafra filters these on your iPhone. A text with
no space can be missed. You can paste it separately. Wafra cannot browse
your inbox. Importing past messages is a separate action. A possible
transaction can keep its text and sender in Review for up to 30 days.
Unprocessed queue records expire after 30 days and are removed at the next
capture or queue check.

### New setup on iOS 27 or later

Tap **Open Shortcuts** and then **Add Shortcut**. Open the arrow beside
**When I receive a message** and turn on **Automation**. Wafra Capture v4
includes the trigger. If Apple opens the Gallery or the link fails, return
to Wafra, tap **Add it another way** and choose **Shortcuts**. Keep one copy.

### iOS 16 through 26 and existing v3 installations

Add **Wafra Capture v3** through the share sheet and return to Wafra for
the connection test. Then open **Shortcuts → Automation → + → Message**.
Leave **Sender** empty. In **Message Contains**, press the space bar once.
The field will look blank. Choose **Run Immediately** if offered. On older
versions Apple may still ask before each run. Tap **Next**, select **Wafra
Capture v3**, and tap **Done** if shown.

Keep a working v3 automation when upgrading iOS. If you already have the
Shortcut, choose **Cancel** when prompted to add another copy. To replace
it, delete the old Shortcut first, add the bundled file from **How it works**
and check that your existing automation points to that copy. Two active
automations can run for the same message. An app update leaves your installed
Shortcut in place.

### Other sources

On iOS 17 or later, **No bank texts?** opens a short chooser for Apple Pay
or SMS. On supported iOS 27 phones, bank app notification setup is available
from **Settings**. On iOS 15 use a statement or paste messages manually.

### Test a credit card payment

Save the bank account and the credit card with their bank names, account
types and last four digits. On supported iPhones, open **Settings → Bank
app notifications** in Wafra. Follow the permission check, then select
your bank app in a Shortcuts Notification automation and set it to **Run
Immediately**. Set up the card issuer’s app too if it is separate. Only
select banking apps you trust. Shortcuts passes text to Wafra and cannot
prove which app wrote that text. Open Wafra to process waiting alerts.

Use a test ledger to check these two example alerts in either order.

- “Wio: AED 1,000.00 has been debited from your account XXXX5678 towards payment of Credit Card ending 4321.”
- “Emirates NBD: Payment of AED 1,000.00 received towards your Credit Card ending 4321. Thank you.”

Expect one AED 1,000 repayment from Wio •5678 to Emirates NBD •4321.
Check that the statement balance falls once and both spending and income
are unchanged. Repeat with a matching bank SMS. A card-only receipt may
settle the card while the funding account stays blank. If two cards share
the same ending and the alert cannot distinguish their issuers, check
Review before recording the payment.

Automatic matching covers supported completed English AED and SAR bank
alerts. It cannot infer details hidden by notification settings. Statement
reminders, one-time codes and declined payments must never settle a card.
A new alert for the same amount with insufficient evidence may need Review.
Verify a manual balance refresh after a repayment and an interrupted save
followed by reopening Wafra. These checks do not send money.

### Device checks before rollout

On a clean install, test the steps in English and Arabic with a real incoming
bank text while the phone is locked. Verify the result appears just once.
Repeat with an ordinary text, a code challenge, a declined payment and an
unfamiliar receipt. Check that only confirmed money affects totals and that
a reinstall cannot reuse a prior test as fresh evidence. Test the Gallery
fallback with no network and a duplicate Shortcut name. The automated
journey tests simulate Shortcuts and cannot verify delivery by iOS. See
[the Shortcut spec](ios-shortcut-spec.md) for earlier device observations.

Try two cards from different banks with the same last four digits. For an
alert in Review, verify the recognized bank selects the correct card. Remove
the bank name and sender, and check that the collision requires a choice.
Confirm a purchase on one card, then use the same message format with another
card. Check that the previous account does not override the new digits. In a
group of messages from one bank, confirm that adding a group affects only the
account shown. Repeat with Apple Pay and its corresponding bank text and
check that the purchase is counted once.

On iOS 26 the Message automation step still shows the ordinary watch card. A
version that floats the recording over Shortcuts is built but switched off in
every build until it has been seen working on an iOS 26 iPhone
(`docs/ios-shortcut-spec.md`).

Apple Pay setup now runs its permission check by itself when you come back
from adding the Shortcut; "I added the Shortcut" and "Run permission check"
remain for when that does not happen. It does not run if the hand-over
failed, or after you tapped another button, went back to setup or opened
Review. If you close the share sheet and leave Wafra within five seconds, the
check can still be attempted when you return; the automatic check marks
nothing as added unless it passes. The same holds for the bank-text setup,
where your own "I added it" still marks the Shortcut before its test.

Message setup and past-message History import are separate. The app includes
real iOS 26.1 Simulator recordings of Message automation and History install/start
with English or Arabic captions. Populated History import and live incoming SMS
still need physical-phone verification. Statements remain the faster history
import option.

Apple Pay setup is offered on iOS 17+ (when Wallet Transaction automations
arrived) for banks that send no SMS. On iOS 17–26 the owner creates a personal
Transaction automation that runs the bundled Wafra Apple Pay v1 Shortcut. On
iOS 27 a fresh Apple Pay setup uses **Wafra Apple Pay v2**, which carries its
own Wallet automation ("When Any Card is tapped"): tap **Open Shortcuts**, tap
Add Shortcut, tap the arrow beside the trigger and turn Automation on. Wafra
runs its check when you come back and then asks only "Is Automation on?". An
iPhone that already has an Apple Pay automation (you confirmed one in Wafra,
or an Apple Pay purchase has already reached Wafra) keeps v1 and that
automation; do not add v2 beside it, or both run on every tap. Adding v2 again
asks about the switch again, because a new copy arrives with it off. If
Shortcuts opens on its Gallery without an Add Shortcut sheet (seen when
Shortcuts already had another page open), come back and tap **Open
Shortcuts** once more, or use **Add it another way**. The setup screens were
walked on an iPhone 15; v2 has not yet been seen capturing a real purchase
(`docs/ios-shortcut-spec.md`). The
first captured purchase from each Wallet card goes to Review; confirming it on
an account links that card (by Wallet's "Card or Pass" name, kept on the
iPhone only) and its later purchases post on their own. Answering **Already
recorded** on that first purchase links the card as well, when the bank's own
alert for the purchase is on the account you chose. A captured purchase opens
with an account already picked when Wafra can tell which one: the one account
that holds the bank's alert for the same amount within two minutes of the
tap, or else the card's linked account. When those two disagree nothing is
picked. You can always change it. Confirming a captured purchase asks
"Already recorded?" when a row of that amount is within ten minutes on any
account, not only the one you chose. A purchase without a
card name, from an unlinked card, in another currency, on a deleted or hidden
account, while the Review lane is full, or that may already be in the ledger
(same amount within ten minutes, or within three days unless the shop names
clearly differ) still goes to Review. A card name confirmed on two different
accounts is treated as ambiguous (Wallet names are not unique) and always
asks until it is forgotten. Links can be forgotten on the Apple Pay setup
screen.

Bank texts and Apple Pay may both be on for the same card. For a linked card,
a tap and the bank's alert for the same amount on that card's account within
two minutes are one purchase and one row, and nothing asks. The shop name is
not compared, because banks rarely write it the way Wallet does. If the alert
(a text or a bank-app notification) was recorded first, the tap is recorded
as already counted and no row is added. If the tap was recorded first, the
bank text is attached to that row, which keeps the name Wallet gave it. One
alert takes one tap: a second tap of the same amount beside it asks. So does
anything less certain: more than two minutes apart (up to ten minutes always
asks), two alerts or two taps that both fit, two bank texts naming different
shops that both fit one tap, another row of the same amount within ten
minutes, a review of the same amount still waiting, an alert that is part of
a transfer or a card or bill payment, an alert whose own text names another
bank or card type than the linked account, or a bank-app notification that
arrives after the tap is already a row. A tap and an alert with different
amounts (a fuel pre-authorisation, a tip added afterwards) are two rows;
nothing joins them. Once a row holds its Apple Pay receipt, a new tap of the
same amount the next day is not compared with it, and a bank text of that
amount the next day is not held back by an Apple Pay row that already has its
own text. An Apple Pay row still waiting for its text keeps the older rule: a
bank text of that amount for the same shop within three days asks. This
pairing is covered by tests; it has not been watched on an iPhone with a real
card yet.

Release note: native builds from this change write the card name into the
queued Apple Pay record. An over-the-air JS bundle older than this change
rejects those records, which then wait in the native queue and expire after
30 days. The fingerprint runtime policy (app.json) already keeps bundles
built for older native code off this runtime; do not republish or roll back
an older JS bundle onto it by hand.
Review-and-confirm was verified with a real tap on an iPhone 15 (iOS 26.6.2);
automatic posting of a linked card is not yet device-verified. The simulator's strict History file-protection failure was not bypassed
and does not qualify History behavior on an iPhone.
