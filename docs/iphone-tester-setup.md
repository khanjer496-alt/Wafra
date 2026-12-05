# iPhone tester setup

The tester build includes automatic device-local Pro and the corrected signed
Wafra Capture v3 Shortcut. Pro does not remove the iPhone's permission steps.

1. Open the new TestFlight build, then Settings → Capture sources.
2. Open How it works and choose **Reinstall Shortcut**. Share/open the bundled
   file in Shortcuts. If Shortcuts says you already have Wafra Capture v3, tap
   **Cancel**, as the card and How it works say: Replace and Keep Both leave two copies with
   one name, and the connection test then fails. To get a corrected Shortcut,
   delete the old one in Shortcuts first, add the bundled file, then set up
   its Message automation again (step 4). Updating Wafra alone does not update
   an installed Shortcut.
3. Return to Wafra and run the connection test. This checks the local handoff;
   it does not insert a transaction or prove that an automation has fired.
4. Follow the Message automation instructions. Leave Sender unselected and put
   one space in Message Contains. Choose Run Immediately, select Wafra Capture
   v3, and use Done/Notify When Run only if those controls appear. Edit an
   existing Wafra automation instead of adding a duplicate.
5. Test with a new incoming bank alert and verify its transaction, card due or
   Review result. Check capture details if it does not appear.

A fresh setup (nothing configured yet) starts with one question: "How does
your bank tell you when you pay?" **It texts me** continues with the bank-text
shortcut below. **Its app notifies me** and **It doesn't, or I'm not sure**
open Apple Pay setup; from Settings on iOS 27 the first of those opens bank-app
notification setup instead. The steps above (Reinstall Shortcut, connection
test) only appear in How it works after "It texts me".

On iOS 27 or later a fresh bank-text setup uses **Wafra Capture v4**, which
carries its own Message automation. Tap **Open Shortcuts**, tap Add Shortcut,
tap the arrow beside "When I receive a message", and turn Automation on. If
Shortcuts does not open on Add Shortcut (no connection, for example), come
back and tap **Add it another way**, then pick Shortcuts in the share sheet.
Wafra runs the connection test when you come back and then asks only "Is
Automation on?". If it says Shortcuts doesn't have the Shortcut yet, tap
**Add it again**. An iPhone whose Capture v3
automation was already confirmed keeps v3; that automation still runs after
the iOS 27 upgrade. Do not add v4 beside a working v3 automation, or both run on every
message. See `docs/ios-shortcut-spec.md` for what was verified on a device.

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
