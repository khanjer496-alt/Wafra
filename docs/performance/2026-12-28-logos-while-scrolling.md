# Logos while scrolling and searching (2026-12-28)

Owner's report on the live app: "When scrolling transactions or searching it
feels buggy and laggy." Work for the version after 1.0.9.

Every row that came into view, and every search result, first drew the
merchant's letter and swapped it for the logo a moment later, also for logos the
phone had drawn many times. Each swap cost two updates, and any update of one row
makes the phone lay out and compare the whole list. In the search box the glass
turned into a spinner and back at every letter.

Measured with the released Android app (463) and its JavaScript replaced:
Android 16 emulator, 3,000 synthetic payments, stand-in logos kept inside the app.
"Slower phone" is the same with ten busy processes on the Mac. An emulator is not
a phone: compare the columns, do not quote the milliseconds as phone times.
Nothing here was run on a real phone. Figures are separate runs.

| | 1.0.9 | After |
|---|---|---|
| Letters among the merchant tiles while scrolling (about 3 in 10 have no logo) | 87 % | 30 % |
| Eight fast flings each way: updates of the list | 553 / 530 | 126 / 135 / 144 |
| the same, time they took, ms | 2551 / 2642 | 1316 / 1220 / 1079 |
| the same on the slower phone, ms | 3300 / 3497 | 2259 / 2025 |
| Type "aster", clear it: updates of the list | 137 / 133 | 27 / 25 / 26 |
| the same, time they took, ms | 443 / 430 | 137 / 138 / 133 |
| the same on the slower phone, ms | 1531 / 1644 | 537 |

The share of late frames on the slower phone barely changed (29 and 33 % before, 23
and 26 % after; Android's own Settings app 13 % under the same load, 1 % without it).
What is left there is creating the text and picture views of each row, which only
a list that reuses its rows would avoid.

## What changed

| Cause | Fix | Where |
|---|---|---|
| A row asked for its logo in an effect, so its first frame was always the letter | A logo the phone knows (reviewed list, or searched earlier in this session) is in the first frame | `merchant-logo-resolver.ts` (`knownMerchantLogo`), `merchant-avatar.tsx` |
| The picture was kept hidden until loaded, then uncovered by an update | It is drawn uncovered and appears by itself; the letter comes only if that takes more than 120 ms. A view around the picture covers and uncovers it, because on iPhone any change to the image view itself starts its download over | `merchant-avatar.tsx` |
| Android kept pictures on disk only, so a returning row was empty for two or three frames | Also in memory while the app is open. The image library bounds it (about two screens of pixels); memory use did not change measurably | `merchant-avatar.tsx` |
| A row that came back tried an address that had just failed, and measured a site icon again | An address that drew is remembered for the session, one that failed for ten minutes, in memory only | `logo-artwork.ts` |
| Logos that arrived together each updated the list | One update for all that arrive within 100 ms | `logo-artwork.ts` |
| Glass and spinner took turns at every letter | A spinner only when results take longer than half a second. The wait is the animation's own: while React draws results it shows nothing else, so a timer that sets state would bring the spinner together with them | `search-field.tsx` |
| The row under the finger turned grey at the start of every scroll | It turns grey after 100 ms, or on a tap | `transaction-row.tsx` |

Tried and left out: keeping seven screens of rows instead of nine. It saved a
third of the update time on the fast emulator and nothing on the slower one, where
one of six runs showed an empty stretch.

Which names are searched online, and when, did not change. The picture of a logo
the phone already knows is now asked for when its row is drawn and no longer in an
idle moment, so also for rows that are only flung past.

Tests: `logo-avatar-privacy`, `logo-artwork`, `merchant-logo-resolver`,
`search-field`, `transactions-everyday`.
