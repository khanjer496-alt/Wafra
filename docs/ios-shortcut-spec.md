# Wafra Capture — publishable Shortcut specification

> **CURRENT STATUS — RETIRED / DO NOT USE FOR NEW SETUP**
>
> This document preserves the historical relay-uploading **Wafra Capture**
> design for audit purposes. Do not build, publish, configure, or restore this
> Shortcut for a new user. The current local-capture implementation and its
> remaining physical-iPhone release gates are defined in
> [`2026-08-25-ios-local-capture.md`](./superpowers/plans/2026-08-25-ios-local-capture.md).
> Nothing below is evidence that a replacement Shortcut has been exported,
> signed, tested on a physical iPhone, or published to iCloud.

This is the source-of-truth action graph for the credential-free iCloud
Shortcut referenced by `EXPO_PUBLIC_WAFRA_SHORTCUT_URL`. The published Shortcut
must contain no Wafra server URL, bearer token, device identifier, bank name or
user data. Pairing supplies a versioned one-paste JSON value:

```json
{"v":1,"url":"https://<relay>/v1/ingest","token":"<device ingest bearer>"}
```

## Action graph

The repository generator produces the audited 50-action version of this graph.

1. Accept **Messages** and **Text** as `Shortcut Input`. The intended personal
   automation passes the whole Message object so the graph can try to extract
   its sender. Text stays accepted so the manual setup test below still runs.
2. Add one **Text** action for the setup JSON. Its shared value must be empty.
   In the Shortcut's **Setup** screen, attach an import question to that Text
   field: “Paste the setup code copied by Wafra.” Apple clears a field covered
   by an import question from the shared copy and asks the recipient to supply
   their own value when customising or first running it.
3. Get Dictionary from that Text action. Require `v` to equal `1`, `url` to be
   an HTTPS URL ending in `/v1/ingest`, and `token` to be non-empty. Stop with
   “Open Wafra and copy a new setup code” when validation fails.
4. If `Shortcut Input` has no value, show “Wafra Capture is ready” and stop.
   This makes the one-time configuration run visibly complete without sending
   any financial or setup data.
5. Branch on the type of `Shortcut Input` before reading Message details:
   - For **Text**, explicitly convert `Shortcut Input` to Text as `text` and
     leave `sender` absent.
   - For **Messages**, explicitly convert the Message's **Content** to Text as
     `text`, and explicitly convert its **Sender** to Text as `sender`. Do not
     rely on JSON coercion of a Contact or participant object. The request from
     this branch also gets the fixed literal discriminator
     `automation: "message"`; the Text branch never gets it.
6. Require non-empty `text`; stop without a request when it is empty.
7. Generate one UUID-shaped `eventId`. The repository graph hashes two random
   numbers plus Current Date, then formats the hash as a UUID; Current Date is
   entropy for this request id only.
8. In each branch, use Get Contents of URL with the saved `url`:
   - Method: `POST`
   - Header: `Authorization: Bearer <saved token>`
   - Header: `Content-Type: application/json`
   - Text body: `{ "text": <text>, "eventId": <UUID> }`
   - Messages body:
     `{ "text": <text>, "sender": <sender>, "eventId": <UUID>, "automation": "message" }`
   - An empty `sender` is accepted and treated as absent. The generated graph
     supplies the key only in the Messages branch.
9. Close the top-level Text-or-Messages conditional, then append **Stop This
   Shortcut** with no input as the final action. It must be outside the
   conditional so both successful POST branches discard the HTTP response
   instead of returning it as a response file.
10. Do not show, speak, copy or log the response. A `202` means a row was
    accepted; `204` means the alert was intentionally ignored.

The official graph intentionally has no Message Date detail, Format Date,
Convert Time Zone or `receivedAt` action/body field. Its only Current Date
value is the event-id entropy above. Native inspection on iOS 26.1 found that
`WFMessageContentItem` exposes Content, Name, Recipients and Sender, but not
Date. The relay therefore stamps its receipt time on rows from this graph.
`receivedAt` remains an optional, plausibility-checked wire field for older or
alternate clients that can supply a real message timestamp; it is not part of
the publishable 50-action graph.

The published graph must contain **no Get File, Save File, Move File or Folder
action**. The first public Wafra Capture accidentally configured Get File to
use `Shortcut Input` as its directory. The app's text probe therefore produced
Apple's “The provided file path must be contained within the directory” error.
File-backed configuration is prohibited so that failure class cannot return.

### Why the sender is sent, and what may be sent as one

`sender` must resolve to the bank label — `ADCB`, `Emirates NBD`, a shortcode.
The physical-device proof below must verify that the converted value really is
that label on the target iOS version. It tells Wafra which bank a card ending
in four digits belongs to; without it two
cards ending in the same four digits at two banks are indistinguishable, and a
payment can settle the wrong card's statement. Android reads this off the inbox
row it scans, so this field is a prerequisite for iOS parity.

The history import route cannot supply it. On iOS 26 the `MessageEntity`
returned by Find Messages exposes Body, GUID and Date only; `Sender` and every
related field are absent as properties and are dropped silently as filters
(device probes, see `docs/test-evidence/ios-sender-field-2026-09-20.md`). A
history record therefore reaches the parser without a sender, and the bank
comes from the one bank the body claims as the reader's own, "your ADIB …
card/account" or a leading "ADCB:" header (`soleBankNamedInText`), and stays
unknown otherwise; a bank named as an ATM owner, remitter, merchant or
transfer destination ("to your FAB Account") never counts. The live-capture route
keeps sending the automation's Sender; the same body fallback applies there
only when that value resolves no bank.

It is a label and nothing else. The relay discards a `sender` that is not a
string, contains control characters or bidi overrides, or is longer than 80
characters. It still accepts and parses the transaction without bank identity:
putting a Contact object or message body in this optional field must neither
store it nor silently lose the whole alert. Accepted senders are trimmed,
sealed to the user's devices alongside the parsed row, and stored in D1 only
inside device-sealed ciphertext, never as plaintext or a queryable sender
column.

The message text is still parsed and dropped. `sender` does not change that.

The setup test passes `WAFRA_CAPTURE_TEST_V1` as Shortcut Input, with no
sender. It proves the Shortcut, relay, encryption and sync path only. When the
user later confirms that the personal automation is ready, the app uses its
admin credential to rotate an opaque generation for this device. A subsequent
Messages-branch request still sends only `automation: "message"`; after
authenticating it, the relay binds that request to its server-held generation
and seals this marker into the parsed row:

```json
{"kind":"message","sourceDeviceId":"<authenticated device>","generation":"<current opaque generation>"}
```

The app records automation proof only after that parsed row is durably staged
or imported and both `sourceDeviceId` and `generation` exactly match its current
setup. Foreground recovery and the background task are equally valid consumers
of the sealed evidence. A row captured by another trusted device cannot prove
this iPhone, and a queued or locally staged row from an older setup generation
cannot become fresh merely because it is processed after setup is retried.

A Shortcut built against the earlier `{ "text", "eventId" }` contract keeps
capturing; `sender`, `receivedAt` and `automation` are optional on the wire.
It cannot earn the app's stronger “automation verified” status until replaced
with a graph that sends the Messages-only discriminator. The server, not the
Shortcut, supplies the source-device and generation proof metadata.

## Personal automation the user creates

1. Automation → **Message** → **Sender**.
2. Select the existing bank conversations listed by Wafra. Do not use a broad
   “Message Contains” rule as a substitute for sender selection.
3. Choose the automatic/no-confirmation execution option shown by that iOS
   version (`Run Immediately`, or disable `Ask Before Running`).
4. Add **Run Shortcut**, choose **Wafra Capture**, and pass the **Messages**
   variable — the received message itself — as `Shortcut Input`. Passing only
   its Content works, but drops the sender and with it the bank identity.
5. Keep the automation enabled.

Apple documents that the Message trigger can filter by selected senders and is
eligible to run without asking:

- https://support.apple.com/guide/shortcuts/communication-triggers-apdd711f9dff/ios
- https://support.apple.com/guide/shortcuts/enable-or-disable-a-personal-automation-apd602971e63/ios

Those pages do not prove that **Run Shortcut** receives a rich Message object
or exposes its Sender detail. Treat the graph above as the required setup spec,
not as parity proof, until the first real alert passes the physical test below.

## Publication and release proof

- Build this graph in Apple Shortcuts and test it with a disposable staging
  relay. Before sharing, add the import question to the setup Text field and
  use **Customise Shortcut** to prove Apple asks the question and replaces that
  field. Publish only the credential-free shared copy.
- Download the unsigned source behind the resulting iCloud record and verify:
  one setup import question exists; no file/folder action exists; and no relay
  URL, bearer token, phone number, bank name or test data appears literally.
- Put the resulting `https://www.icloud.com/shortcuts/<id>` URL in
  `EXPO_PUBLIC_WAFRA_SHORTCUT_URL` and run `npm run release:check`.
- On a signed physical iPhone, prove one real bank alert while Wafra is closed
  and the phone is locked. Open Wafra in airplane mode and confirm the already
  staged row is present. Repeat after reboot plus first unlock, and document
  force-quit recovery. Simulator or source inspection is not that proof.

Creating the local graph or publishing its iCloud share link changes the
user's Shortcuts/iCloud state and must be completed in the owning Apple account.

## iOS 27: Wafra Capture v4 carries its own automation

iOS 27 no longer has a separate Automation tab. A trigger is a card at the top
of a Shortcut, and a shared Shortcut keeps it. Wafra Capture v4 is the Capture
v3 action graph, unchanged, plus one Message trigger, so on iOS 27 the owner
adds the Shortcut and turns one switch on instead of building a personal
automation over five Apple screens. iOS 17–26 keep Capture v3 and the
walkthrough; the app only offers v4 on iOS 27 or later
(`resolveIosOneSwitchCapture` in `src/lib/ios-setup-availability.ts`).

File format, read back from an iPhone 15 on iOS 27.0.1 (2026-12-04):

```json
"WFWorkflowTriggers": [{
  "WFTriggerIdentifier": "WFMessageTrigger",
  "WFTriggerSerializedParameters": { "WFMessageConditions": {
    "Value": { "WFActionParameterFilterPrefix": 1,
      "WFActionParameterFilterTemplates": [
        { "Operator": 1, "Property": "Message", "Removable": false, "Values": { "Text": " " } }],
      "WFContentPredicateBoundedDate": false },
    "WFSerializationType": "WFContentPredicateTableTemplate" } },
  "WFTriggerUUID": "<written by Apple>"
}]
```

The same phone showed `WFNotificationTrigger` (its `SelectedApps` names
installed apps, so it cannot be pre-filled for someone else) and
`WFWalletTransactionTrigger` (empty parameters mean Any Card). Triggers stack
with "or". Whether a trigger is on, and "Confirm Before Run", are stored per
device, not in the file. v4 carries the Message trigger only: adding the Wallet
trigger to the same Shortcut would capture an Apple Pay purchase twice for
every bank that also texts.

Building and signing:

- `node scripts/build-ios-local-capture-shortcut.mjs --v4` writes the source
  graph. `verifyLocalCaptureV4ShortcutGraph` accepts only v3's exact actions
  and exactly this one trigger (Apple's trigger UUID aside).
- `shortcuts sign` on macOS 26.1 re-serialises the file and drops
  `WFWorkflowTriggers`. The bundled file was therefore signed by Apple through
  an iCloud link made on the iOS 27 iPhone: the Mac-signed action graph was
  added to Shortcuts, synced to the phone, the Message trigger was added there
  (Message contains one space), and Share → Copy iCloud Link produced
  `https://www.icloud.com/shortcuts/b8fa313aa34e4f67949018a305c294e5`. The
  signed download of that record is `Resources/Wafra Capture v4.shortcut`
  (24,288 bytes, SHA-256 `1e808b2e…57ee`, signing certificate valid until
  2027-12-16). Its payload was unpacked and matches the generator: 37 actions
  equal to v3 and the one trigger.
- The app opens that iCloud link first (`IOS_ONE_SWITCH_LINK_FIRST = true` in
  `src/lib/ios-setup-availability.ts`). Apple's share lands on Shortcuts' own
  "Add Shortcut" sheet, with no share sheet and no "pick Shortcuts" step. The
  add card says "Open Shortcuts", and "Add it another way" (the bundled file
  through the share sheet, the route Capture v3 has always used) is offered
  there, on "Back from Shortcuts?", on the "not added yet" card and after a
  failed test. "Is Automation on?" has no such button. An https link opens
  without an error even offline, so the app cannot fall back to the file by
  itself; that button is the way back. Both routes hand over the same signed
  file. The TestFlight workflow runs the check below in both build jobs, and
  `one-switch-capture.test.cjs` fails if the link route is on without it.
- `scripts/release/check-ios-one-switch-link.mjs` is a read-only check of the
  public record. It passes only when the record's name is "Wafra Capture v4",
  Apple's signing status is APPROVED, the signed download (the file iOS
  installs) is, byte for byte, the bundled file, and the published graph is
  v3's 37 actions plus the one Message trigger. If Apple signs the record
  again the bytes change and the check fails on purpose, until the new file
  has been unpacked, compared and bundled. Run on 2026-12-04: passed. It says
  nothing about the hand-over from Wafra or about the automation running.
- Editing the Shortcut in the phone editor rewrites the graph (End If actions
  gain UUIDs, single-attachment text tokens are normalised). Add the trigger
  and nothing else, then compare with the generator before sharing.

Verified on the iPhone 15 (iOS 27.0.1):

- Opening the file shows Add Shortcut with the trigger marked "Configure this
  automation". After Add Shortcut the Shortcut opens with "Automation is turned
  off". The switch is behind the arrow beside "When I receive a message".
  Once on, "Confirm Before Run" shows off.
- The first manual run asks "Allow “Wafra Capture v4” to run actions from
  “Wafra”?". Setup's test run exists to surface that prompt.
- A real incoming iMessage ran the Shortcut: the phone showed "Wafra Capture
  v4 · Received a message Containing ' ' · Running Wafra Capture v4". Apple
  still shows that banner for every message.
- A personal Message automation made on iOS 26 survives the upgrade and still
  runs (the phone's older Capture v3 automation fired on the same message).
  The app therefore keeps v3 on an iPhone whose saved setup has a confirmed
  v3 Message automation; adding v4 beside it would run both. An iPhone that
  only added or tested v3, without confirming an automation, restarts at "add"
  with v4, because the setup proof shows that a Shortcut ran, not that an
  automation exists. Which Shortcut an iPhone started is remembered under
  `wafra/ios-one-switch-capture/v1`; if that cannot be saved, nothing is
  shared.

Setup around it (2026-12-04): the app asks how the bank tells the owner about
a payment and only shows this Shortcut after "It texts me". The add card lists
the whole visit to Shortcuts (Add Shortcut, the arrow, the Automation switch)
above "Open Shortcuts"; on the file route it adds "pick Shortcuts" first and
the button reads "Send to Shortcuts". The connection test runs by
itself on return; the next card asks "Is Automation on?" with "Show me the
switch" opening `shortcuts://open-shortcut?name=Wafra%20Capture%20v4`. The
test on return runs once, and only for what looks like a real hand-over
(`src/lib/ios-handover-return.ts`): Wafra left while the share sheet was open
(or the link was opened) or within 5 seconds of it closing, and came back within 15 minutes. A sheet
that was only closed, or one still on screen when Wafra came back, does not
run it, and opening another setup from the card cancels it. iOS does not say
what the share sheet did, so someone who closes the sheet and leaves Wafra
within those 5 seconds (locks the phone, goes Home) still gets the test on
return: an unrequested trip to Shortcuts that finds no Shortcut. The
automatic test claims nothing, so nothing is left marked. A test that passes
after the attempt began is what marks the Shortcut added, whoever started it,
including "Run test again" from the card; the owner's own "I added it" marks
it before the test, as before.
When the test finds no such Shortcut, the card says Shortcuts doesn't
have Wafra Capture v4 yet and its first button is "Add it again". Adding it again after
the automation was confirmed asks for the switch again, because a Shortcut
added fresh arrives with its Automation off. In first run, the capture step
no longer lists the four bank-text steps on a fresh start: "Set up on iPhone"
opens the question, and the checklist (add, test, automation, next bank
message) appears only once one of its rows is done.

Verified on the iPhone 15 with a build of this branch (2026-12-05, iOS 27.0.1,
development build 1.0.1 (197) with founder access, English; screenshots in
`docs/test-evidence/ios-one-switch-setup-2026-12-05/`):

- The setup opens on the question "How does your bank tell you when you
  pay?". "It texts me" shows the add card with its three steps.
- "Open Shortcuts" in Wafra lands straight on Shortcuts' "Add Shortcut" sheet
  for Wafra Capture v4, with no web page. The phone already had the Shortcut,
  so the sheet was cancelled, as the card says, instead of adding a copy.
- Back in Wafra the connection test started by itself. Shortcuts asked "Allow
  “Wafra Capture v4” to run actions from “Wafra”?"; after Allow it returned to
  Wafra by itself, and the card was "Is Automation on?" with no "I added it"
  tap in between.
- "Show me the switch" opened the Shortcut's own page; the arrow beside "When
  I receive a message" expands to the Automation switch (on) and Confirm
  Before Run (off), as the card describes.
- "Yes, it's on" led to "You're set" with "Connected to Shortcuts".
- A real incoming iMessage in a bank-alert style was captured: capture status
  showed "Working. Last message handled" at the minute it arrived, and Review
  held one item, TEST CAFE, AED 15.00, card ending 4821, "Issuer not
  verified", waiting for confirmation. The sender was not a bank, so it was
  not added by itself.
- Apple Pay setup, through the share sheet: "Add Apple Pay Shortcut", then
  Shortcuts in the share sheet (it had been open for about two minutes),
  opened Shortcuts on "Add Shortcut" for Wafra Apple Pay v1. That copy was
  already on the phone, so the sheet was cancelled. Back in Wafra the
  permission check ran by itself and returned, and Step 1 was ticked with
  "Shortcut marked as added" and "Permission check received", with no tap.

Not yet verified:

- A recognised bank's text being added to the ledger by itself on this build.
  The test text came from an unverified sender and went to Review, which is
  the intended handling.
- Which automation delivered that text. The phone still has its iOS 26
  personal automation for Capture v3 beside v4's own (both on); the Shortcuts
  banner seen was v3's, and Wafra recorded the message once.
- A first-time add from this build: Add Shortcut, the arrow, then turning the
  switch on. That sequence was seen on 2026-12-04 with the file opened
  outside Wafra.
- The file route ("Add it another way"), the "not added yet" card and the
  Arabic screens on a device.
- The Arabic Shortcuts labels quoted in the Arabic setup copy.
- iOS 27 behaviour after a restart before first unlock, and with the phone
  locked.
- The Capture v3 paths that remain reachable on iOS 27 for an iPhone kept on
  v3 (the v3 update card, "check your Message automation", and the five-screen
  walkthrough). Their wording describes iOS 26's Automation tab, which iOS 27
  replaced. A kept v3 setup that is already working does not show them.

Found by building for the device: the first build failed to compile, because
the one-switch native function used the resource bundle without the iOS 16
check its neighbours have. The host test suites compile against stubs and
could not see it; `one-switch-capture.test.cjs` now checks every such
function.

## iOS 26: the automation steps as a floating video (built, switched off)

iOS 17–26 still need a personal Message automation built by hand over five
Apple screens. For iOS 26, where the bundled recording matches Apple's
screens, the app can start that recording and ask iOS to float it (Picture in
Picture) when "Open Shortcuts" is tapped, so the steps stay in view over the
Shortcuts app (`IosCaptureGuide` in `src/components/ios-setup-video-card.tsx`,
`ios-floating-guide-player.tsx`). The video is muted, loops, mixes with other
audio and has no controls of its own. Shortcuts opens only after iOS reports
that the video is floating, or after about 3 seconds without it (up to 1.5 for
playback to start, then up to 1.5 for iOS to report it floating); a failed
start never blocks opening Shortcuts. During that wait no other button on the
screen is live. If iOS declines to float it, the ordinary watch card replaces
the floating one from then on. Returning to Wafra, a failed open and leaving
the screen all take the video off the screen.

No build floats it today. iOS ties Picture in Picture to the `audio`
background mode, and the player is used only when the native module reports
`floatingGuideSupported`, which reads that declaration back from the binary.
`app.json` does not declare it, so every build shows the ordinary watch card
and opens Shortcuts exactly as before. The mode is left out on purpose: the
guide has not been seen floating on a device, and an earlier upload was
refused over a background mode that had been added speculatively
(`processing`, error 90771, recorded in `scripts/test/contracts.test.js`).

To turn it on, after seeing it float on an iOS 26 iPhone: add `"audio"` to
`ios.infoPlist.UIBackgroundModes` in `app.json`. Do not use the `expo-video`
plugin option `supportsPictureInPicture`; it adds the same mode where the
contract test cannot see it, and that test refuses it. Wafra plays no audio in
the background; App Review may ask what the mode is for.

Not yet verified: any of this on a device. No iOS 26 iPhone or simulator was
available, so whether iOS accepts a muted inline video into Picture in
Picture from this screen, and how it looks over Shortcuts, is untested. The
component logic and the fallbacks are covered by
`scripts/test/repair/ios-floating-guide.test.cjs` and the setup journey test.

## Apple Pay on iOS 27: Wafra Apple Pay v2 carries its own automation

`node scripts/build-ios-apple-pay-shortcut.mjs --v2` writes the source graph
for "Wafra Apple Pay v2": the Apple Pay v1 actions, unchanged, plus one
`WFWalletTransactionTrigger` with empty parameters, which Shortcuts shows as
"When Any Card is tapped".

Authored and signed on 2026-12-05, the same way as Capture v4: the Mac-signed
action graph was added to Shortcuts, synced to the iPhone 15 (iOS 27.0.1), the
Wallet trigger was added in the phone editor (Search, Automation, Wallet) and
nothing else was touched, and Share → Copy iCloud Link produced
`https://www.icloud.com/shortcuts/136ea074b8ae41b58bae87d65a124fbf`. Apple's
public record carries the name "Wafra Apple Pay v2" and signing status
APPROVED; its published graph is the generator's six actions plus that one
trigger; the signed download is 22,708 bytes, SHA-256
`ae6780a57ef51ffd9b1a2e2e8881146afcd5d946b2d4be63920c4bef07865cfe`, and
carries Apple's certificate chain. That signed file is bundled
(`modules/wafra-live-capture/ios/Resources/Wafra Apple Pay v2.shortcut`) and
handed out by `getOneSwitchApplePayShortcutURL` (iOS 16 guard, then iOS 27,
then the resource). `scripts/release/check-ios-one-switch-link.mjs` checks
this record and Capture v4's before every build and before an over-the-air
update is published: name, APPROVED, signed bytes identical to the bundled
file, reviewed graph. A 5xx, a 429 or no answer from Apple is retried twice;
a served mismatch is never retried.

Which iPhones use it (`resolveIosApplePayOneSwitch`): iOS 27 with a binary
that bundles both Apple Pay Shortcuts, unless this iPhone already has an
Apple Pay automation. Two things say it has one: the owner confirmed it in
Wafra, or an Apple Pay purchase has already reached this iPhone. Those keep
Wafra Apple Pay v1 and the automation they built; adding v2 beside it would
run both on every tap. An iPhone that started the one-switch install stays
on it (marker `wafra/ios-apple-pay-one-switch/v1`, kept outside the setup
progress record and erased with it).

The steps on the Apple Pay screen in one-switch mode:

1. **Open Shortcuts** opens Apple's link, which lands on Shortcuts' "Add
   Shortcut" sheet (`IOS_ONE_SWITCH_LINK_FIRST`). **Add it another way** hands
   over the bundled file through the share sheet instead. Before anything is
   handed over, the start of the attempt is saved and then the marker; until
   the marker is saved, an older Shortcut's "added" and its check do not
   count, and the screen shows the new attempt's state from the moment it is
   saved.
2. Back in Wafra the permission check runs by itself, under the same return
   rule as the bank-text setup. A check recorded after the attempt began marks
   the Shortcut added. A failed check says what to do when Shortcuts has no
   copy or two.
3. **Is Automation on?** **Show me the switch** opens the Shortcut's own
   page; **Yes, it's on** is the owner's confirmation. Wafra cannot read the
   switch.

Adding the Shortcut again asks step 3 again: a new copy arrives with
Automation off, so the earlier confirmation is set aside until the owner
answers (`futureAutomationRelink`). Home keeps what it showed meanwhile, as it
does for the bank-text Shortcut. The recorded guide to building the automation
by hand is not shown in one-switch mode, on the Apple Pay screen or beside it
on the setup screen.

The trigger is "Any Card", so every Wallet card's taps reach Wafra, including
cards whose bank also texts. The last section of this document says how a tap
and its bank alert are paired.

Seen on the iPhone 15 (iOS 27.0.1) with a build of the merged branch, on
2026-12-05 (screenshots 10 to 19 in
`docs/test-evidence/ios-one-switch-setup-2026-12-05/`):
- With bank texts ready, the setup screen's "More ways to capture" says who
  Apple Pay is for.
- Apple Pay setup shows the one-switch steps. **Open Shortcuts** lands on
  Apple's "Wafra Apple Pay v2" sheet with its Add Shortcut button. The phone
  already had the Shortcut, so the sheet was cancelled.
- Back in Wafra the check ran by itself, behind Apple's one-time "Allow
  'Wafra Apple Pay v2' to run actions from 'Wafra'?", and came back to Wafra
  by itself: the Shortcut was marked added and "Is Automation on?" appeared.
- **Show me the switch** opened the Shortcut's own page; its trigger card
  reads "When Any Card is tapped" and holds the Automation switch (and a
  Notify switch, off). **Yes, it's on** returned to setup with "Apple Pay is
  set up — waiting for your first purchase", and the hand-built automation
  guide was not shown.
- Tapping **Open Shortcuts** again, then coming back, asked about the switch
  again; after the answer the screen read "Automation is on, confirmed by
  you".
- **Add it another way** opened the share sheet with the bundled "Wafra Apple
  Pay v2" file (23 KB); picking Shortcuts showed the same Add Shortcut sheet.
  Under the share sheet the screen already showed the new attempt
  ("Installation has not been confirmed"), not the earlier ticks.
- In Arabic the same screen reads right to left with nothing clipped
  (screenshot 19).
- One thing to know, seen twice: when Shortcuts was already showing another
  page (its Automation list, or an open Shortcut), the link switched it to
  the Gallery and no Add Shortcut sheet appeared. Tapping **Open Shortcuts**
  once more, with Shortcuts now on the Gallery, showed the sheet. The same
  can be expected of the bank-text link. "Add it another way" does not
  depend on this.

Not yet verified:
- Wafra Apple Pay v2 has never been run by a real Apple Pay tap. If Wallet's
  in-Shortcut trigger did not pass the transaction as Shortcut Input, each tap
  would record a setup check and capture nothing. The same holds for a v1
  Shortcut whose Wallet trigger was added by hand on iOS 27; only the iOS 26
  personal automation has been seen capturing a real tap.
- What a first-time recipient sees after Add Shortcut: whether Automation
  arrives off, and whether "Confirm Before Run" is off once it is on. The
  Arabic trigger label in the copy is a translation, not read off an iPhone.

Apple Pay setup with the v1 Shortcut now runs its permission check by itself
when the owner comes back from adding the Shortcut, under the same rule as the
bank-text setup: Wafra left while the share sheet was open or within 5
seconds of it closing, and came back within 15 minutes. It does not run after
a failed hand-over, after a sheet that was only closed or was still on screen
when Wafra came back, after another action on the screen (anything that
starts an operation, and the switch to manual setup; "Check setup status" and
the video card do not cancel it), after going back to setup, or after opening
Review. The automatic check claims nothing.
Adding the Shortcut saves when that attempt began; a permission check
recorded after it marks the Shortcut added (also on a freshly opened screen,
since the start time is saved), and an older check no longer answers for the
copy being added. So a check that ran with nothing added leaves "Installation
has not been confirmed", unless an earlier copy with the same name is still
in Shortcuts and runs: then the Shortcut is there, and is marked added. The
automation step waits for a check of this copy even after "I added the
Shortcut", which remains the owner's own word. Progress saved before attempts
were timed behaves as it did.


## One purchase captured twice: the bank's alert and the Apple Pay tap

The Message automation and the Wallet automation are independent, and both
may be on for the same card. The ledger then sees one purchase twice. Owner
decision, 2026-12-05: pair the two without asking when the card and the
amount match within two minutes, whatever each calls the shop; ask whenever
that is not certain.

"The card" is an account. A Wallet tap carries only Wallet's "Card or Pass"
name, never the card's digits; it is tied to an account once the owner has
confirmed one purchase from that card on that account, or has answered
"Already recorded" for one while a captured bank alert of that amount, which
no other tap had been merged into, sat on the account on the form
(`applePayAccountOfRecordedDuplicate`). With that answer the one such alert
within ten minutes, on whichever account it sits, also takes the receipt
(`applePayReceiptOfRecordedDuplicate`). An unlinked card always asks. To make
that first answer one tap, the add form opens a captured Apple Pay purchase on
the one account holding such an alert within two minutes of the tap, or else
on the card's linked account; when the two disagree it offers nothing
(`applePayReviewAccountDefault`). It is only the starting choice. Confirming a
captured purchase asks "Already recorded?" when any row of that amount with a
clock is within ten minutes on ANY account (`possibleApplePayDuplicate`; a
bank alert, a typed entry, a transfer): that row is why the capture was
waiting, and the chosen account proves nothing about which card paid.

- **The alert is already a row, then the tap arrives** (the usual order: one
  drain reads bank alerts first, then Wallet records).
  `planLinkedApplePayPosts` looks for exactly one captured bank alert (a text
  or a bank-app notification for an ordinary purchase; not a statement or
  e-mailed row, a hand-typed row, a transfer, one leg of a card or bill
  payment, or a Wallet row) on the linked account, for the same amount,
  within 120 seconds of the tap by the time each reached the iPhone. What the
  alert itself stated must not contradict the account (another issuer, where
  Liv and Emirates NBD count as one, or credit against a debit card); the
  digits are not compared, because a bank may print an Apple Pay card's
  device number. It must be the only sign of
  the purchase: any other row of that amount within ten minutes on any
  account, a same-day row of that amount without a clock, or a waiting review
  with the same money, and the tap asks as before. On a match nothing is
  posted. The tap's receipt is recorded in the Review tray as already counted
  (its replay barrier), and the bank row stores the receipt in
  `applePayReceiptKey`. A row holds one receipt, so a second tap can never be
  folded into the same alert. The same write must land both; if the receipt
  cannot be recorded on its alert the whole write is refused and the tap asks.
- **The tap is already a row, then the bank text arrives.**
  `applePayWalletPriorFor` (import planner) binds the text to the one
  unbound Wallet row on the stated card (card kind and issuer explicit,
  exactly one stored card fits) for the same amount within 120 seconds. The
  shop text is no longer compared. The row keeps its title, account, category
  and date and takes the text's identity (`walletBound`). Two new texts in
  one batch that name different shops and both fit the same Wallet row are
  not bound; both ask. A bank-app notification is never bound this way; it
  asks.
- **Everything else is unchanged**: 2 to 10 minutes apart asks; two taps or
  two alerts that both fit ask; the ten-minute and three-day possible
  duplicate rules still decide what asks. Two refinements, both about a row
  that already has both halves of its purchase: a new tap is not compared
  with a row that already holds an Apple Pay receipt (a Wallet row, a bound
  one, or an alert a tap was merged into) beyond ten minutes, because a new
  tap is a new receipt; and a later bank TEXT is compared with a Wallet row
  already bound to its own text only within ten minutes (`nearestWalletRow`).
  Before, a daily purchase at the same shop asked twice a day: the text, then
  the tap beside the waiting text. An unbound Wallet row keeps the three-day
  rule, and so does a bank-app notification beside a bound row: that row has
  its text, not necessarily its notification, and banks re-post them.

Known limits.
- Amounts must be equal. A fuel pre-authorisation, a tip added later or a
  foreign-currency purchase the bank converts is not paired: both are
  recorded, or the tap asks when it is in another currency.
- Only arrival times are compared, not the time an alert's own text states.
  A text delayed by its carrier that lands within two minutes of a later tap
  of the same amount pairs with that tap.
- A wrong pair needs two debits of the same amount on one account within two
  minutes. When the tap is already a row and the OTHER purchase's text is
  read first, in an earlier drain than the tap's own text, that text binds
  and the tap's own text then asks; answering "Already recorded" there loses
  the other purchase. In one batch the two texts both ask instead. When the
  alert is read first the tap takes whichever alert is alone beside it, and
  the other purchase's text still posts as its own row.
- A bank-app notification read in a later drain than the bound text asks
  (within ten minutes always, for three days unless the shop names clearly
  differ); in the same batch it is folded into the text silently. On a day
  with a repeat purchase at the same shop, a notification read before its
  own text therefore asks, and the tap beside it asks too.
- "An ordinary purchase" is judged by the row's markers. An outgoing payment
  the parser recorded as plain spending, with no transfer or payment marker,
  on the linked account counts as a purchase alert.
- Texts contest a tap only when each fits it on its own (card kind and issuer
  stated, within two minutes) and they are new in the same batch.
- It assumes Wallet's Transaction automation runs once per purchase. If
  Wallet ever reported the same purchase again more than ten minutes later
  (on settlement, say) it would post as a second row; that has not been seen
  and needs a real card to rule out.
- Account merges and card renewals do not move a card's link. Links to
  accounts that no longer exist or are hidden (a renewed card's old account)
  are dropped the next time any card is confirmed, so that card can be
  linked afresh instead of being marked ambiguous.

Covered by `scripts/test/repair/ios-apple-pay-bank-alert-merge.test.cjs`,
`apple-pay-card-links.test.cjs` (full drains in both orders),
`apple-pay-sms-reconciliation.test.cjs` and `ios-apple-pay-promotion.test.cjs`.
The store's own write path is covered through its reducer and a model of its
handler, not the React provider. Not yet verified: any of this on an iPhone
with a real card and a real bank text.
