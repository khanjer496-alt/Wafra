# Product analytics: anonymous usage counts

Wafra counts a few things the apps do, so we can see where onboarding stalls
and how people add entries. Everything is first party: the apps post to
Wafra's own Worker, which writes to Cloudflare Workers Analytics Engine. No
third-party SDK and no identifier are involved. The user-facing disclosure is
the "Anonymous usage counts" section of `docs/privacy-policy.md`.

## Privacy rules

- **No identifier leaves the phone.** There is no install, user, device or
  session id, no timestamp from the phone and no country. Events that the app
  sends together in one request (up to a minute's worth) arrive together;
  nothing links one request to another, and Wafra reads only daily totals.
- **Fixed allowlist.** Only the event names and enum values in
  `src/lib/app-events-policy.ts` are sent. The phone and the Worker both
  rebuild every event from that allowlist; anything else is dropped.
- **The stored data points hold no IP, country or user agent.** The address
  is used only as the ephemeral `EVENTS_RATE_LIMITER` key, and the route never
  logs a payload. Separately, the Worker's general invocation logs
  (`[observability]`, sampled at 10%) and Cloudflare's own request logs may
  include request metadata such as the address; they are sampled and kept
  briefly by Cloudflare. No document in `server/` states a retention for them.
- **On by default, with an off switch:** Settings → Privacy → "Share anonymous
  usage counts" (`AppState.shareUsageCounts`; undefined means on;
  `testID="settings-usage-counts"`). While the legacy local-only preference
  (`privateMode`) is on, the switch shows off and disabled with a note, and
  nothing is sent. Erase all data keeps an opt-out, like `captureOptOut` and
  `shareAlertFormatsV1`. The choice is left out of exported backups, and a
  restore keeps the phone's own choice.
- **Consent is three-state** (`unknown` / `allowed` / `denied`). Until the
  store has read the ledger, and with it any opt-out, it is `unknown`: up to
  20 events wait in memory, are sent if it becomes `allowed`, and are dropped
  if it becomes `denied`. Turning counts off drops what waits and aborts a
  request in flight.
- **Only store releases send.** Web sends nothing. A release build sends only
  when built with `EXPO_PUBLIC_APP_EVENTS=1`, which is set in the `production`
  EAS profile only (`production-candidate` sets `0`; preview, history-beta and
  tester profiles leave it unset) and in `build-apk.yml` only for a Play
  bundle run. `__DEV__` builds send only with `EXPO_PUBLIC_APP_EVENTS_IN_DEV=1`.
  OTA updates take their environment from the EAS `production` environment,
  so `EXPO_PUBLIC_APP_EVENTS=1` must be set there too, or an updated bundle
  stops counting (it fails closed).
- **Never in the way.** Counting cannot throw into the action it counts. The
  queue lives in memory only (at most 50 events), is sent 60 seconds after its
  first event or when the app goes to the background, and a batch that fails
  to send is dropped. Nothing is retried.
- **On the phone**, under `wafra:app-events:` and outside the ledger: the local
  day `app_opened` was last sent, a once-per-install `onboarding_started`
  marker, and Android background tallies (per-source integers only, at most
  50 in all) until the next foreground start. None of these is sent as such,
  and Erase all data does not touch them.

## Events

Every event carries `platform` (`ios` | `android`) and `app_version`.

| Event | Properties | Sent when |
| --- | --- | --- |
| `app_opened` | `install_age`: `d0`, `d1`, `d2_7`, `d8_30`, `d31_90`, `d90_plus` | The app is active, at most once per local calendar day. The age comes from the locally stored first-open date (`trialStartTs`); the date itself is never sent. |
| `transaction_added` | `source`: `manual`, `sms`, `bank_notification`, `shortcut`, `apple_pay`, `statement`, `other` | A row is durably in the ledger (see below). |
| `statement_imported` | `format`: `csv`, `pdf`, `xlsx`, `ofx`, `other`; `rows`: `1_10`, `11_100`, `101_1000`, `1000_plus` | Once per file after its import is durably filed. Its rows do not also send `transaction_added`. |
| `budget_saved` | `kind`: `created`, `updated` | A budget save has been written to the encrypted ledger. |
| The 14 onboarding funnel events in `src/lib/growth-funnel.ts` | `focus`, `tracking`, `alerts`, `placement`, `outcome`, `source` (their existing enums) | Wherever `trackGrowthEvent` already fires. `onboarding_started` is sent once per install, so the funnel counts installs, not launches. |

### Durable success points

- **Manual entry and budgets** (`addTransaction`, `upsertBudget` in
  `src/lib/store.tsx`) ride the debounced save. They are queued against the
  store revision and sent only when a save that holds that revision commits.
  An erase, restore or demo load in between drops them.
- **Foreground captures and imports** (`importBatch`): after the encrypted
  write resolves. History pages, parser re-reads and batches of more than 25
  rows are not counted row by row; statement rows are left to
  `statement_imported`.
- **Android background capture** (`src/lib/android-live-background.ts`) writes
  without the store. After its durable save, the same rule picks the rows that
  count, and they are added to per-source tallies on the phone. The next
  foreground start sends them once consent is `allowed`, or clears them if it
  is `denied`. They are cleared before they are queued, so a crash can lose
  them but never send them twice.
- **Review promotions** (`promoteReviewAlert`): after the awaited encrypted
  write, and only for a live capture: the Review row came on a live channel
  (SMS delivery, notification or Shortcut) and its alert is at most three days
  old. Inbox and history reads, email, statement and pasted rows are not
  counted. A recent iPhone history row enriched through the Shortcut channel
  can still count; this is an approximation.
- **Linked Apple Pay** (`postLinkedApplePay`): after its durable write.
- **Statement files** (`src/components/supplement-imports.tsx`): counted
  inside `finishQueuedImport` once the batch is complete, remembered and
  durable. A batch whose first filing fails keeps its files in the retry
  context and is counted when a retry or a later merged filing succeeds; the
  context is cleared at that point, so a file is never counted twice. Files
  already imported before are not counted.

## Server

- Route: `POST /v1/events` in `server/src/index.ts`, logic in
  `server/src/events.ts`. Requires `content-type: application/json` (else
  415). Body `{ "events": [{ "name", "props" }] }`, 1 to 50 events, at most
  16 KB. Answers 204; 400 for an invalid batch, 413 for an oversized body, 429
  when rate-limited. A missing binding still answers 204 and records nothing.
- Rate limit: its own `EVENTS_RATE_LIMITER` (namespace 26091704), 300 requests
  per 60 seconds per address, so many phones behind one carrier NAT fit. The
  other public routes keep `PUBLIC_RATE_LIMITER`.
- Binding: `APP_EVENTS` → dataset `wafra_app_events` in `server/wrangler.toml`.
- One data point per event: `indexes = [event]`, `doubles = [1]`, and
  13 blobs in this order: `event`, `platform`, `app_version`, `focus`,
  `tracking`, `alerts`, `placement`, `outcome`, `source`, `install_age`,
  `format`, `rows`, `kind` (empty when not set).
- Analytics Engine keeps data for about three months.

## Volume

A phone sends at most one request a minute while events are waiting, plus one
when it goes to the background. A typical active day is an `app_opened` and a
handful of entries: about 2 to 5 requests and 5 to 15 data points per device.
1,000 daily active devices is therefore about 2,000 to 5,000 requests and
5,000 to 15,000 data points a day.

The relay runs on the Workers Free plan, whose 100,000 requests a day are
shared with every other relay route (pairing, capture sync, imports,
feedback). Analytics Engine has its own limits on data points written per
invocation and per day (a batch here is at most 50); check Cloudflare's
current limits before traffic grows by an order of magnitude.

## Report

```sh
CF_ACCOUNT_ID=… CF_ANALYTICS_TOKEN=… node server/scripts/app-events-report.mjs
```

The token needs only "Account Analytics: Read". The report prints the
onboarding funnel for 7 and 30 days, daily active devices (`app_opened` per
UTC day; the oldest and current days are marked partial), the install-age
split, `transaction_added` by source, statement imports and budgets. Every
figure uses `SUM(_sample_interval)`. Country breakdowns come from the Play
Console and App Store Connect, not from these counts.

## Caveats

- "Daily active devices" counts one open per phone per local day; a phone that
  crosses midnight in another time zone can count twice.
- Counts from people who turned the switch off, use the local-only
  preference, run a non-production build, or are offline when a batch is
  sent are missing by design.

## Adding an event

Add it to `APP_EVENT_SCHEMA` in `src/lib/app-events-policy.ts` with enum-only
properties (no free text, numbers or ids), fire it only after the action is
durable, and update this file, the privacy policy and the store disclosures if
it counts something new. A new property name also needs a blob column at the
end of `APP_EVENT_PROPERTIES` and in `server/scripts/app-events-report.mjs`.
