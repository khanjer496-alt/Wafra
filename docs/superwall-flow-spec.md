# Wafra Superwall Flow specification

This is the app/dashboard contract for Wafra's remotely editable onboarding and
Pro paywall. The identifiers below are API contracts; changing them in Superwall
requires a matching app update.

## Placements

| placement | purpose |
| --- | --- |
| `onboarding` | First-run value journey and non-sensitive personalization |
| `pro_upgrade` | Reserved. Wafra's native `/pro` screen owns Pro checkout; the app does not register this placement |
| `post_import_pro` | Reserved post-import conversion experiment |

## `onboarding` Flow

Superwall owns only the part that benefits from remote visual/copy experiments.
Device-state work stays native and recoverable.

### 1. Welcome/value

Show Wafra's real visual language and product-inspired scenes. Do not fabricate
balances, testimonials or bank connectivity. Explain that supported bank
activity can become a clear view of spending, bills and cash flow.

### 2. Focus

Persist Flow variable `focus` as exactly one of:

```text
spending
bills
cashflow
overview
```

### 3. Previous tracking method

Persist Flow variable `tracking` as exactly one of:

```text
none
bank-apps
spreadsheet
finance-app
```

### 4. Intention

Persist Flow variable `intention` as exactly one of:

```text
control
spend-intentionally
stay-ahead
build-buffer
```

### 5. Personalized preview

Branch by `focus`/`intention` and show the benefit the person chose. This is a
value screen, not an OS setup screen. Do not request SMS, notification access or
iOS Shortcut actions here.

### Final action: native handoff

Use a **custom callback** named exactly:

```text
wafra_onboarding_handoff
```

Pass all three variables:

```text
focus = <focus>
tracking = <tracking>
intention = <intention>
```

Wafra validates all values, persists stage `remote-handoff` to encrypted local
storage, then dismisses the remote Flow. If persistence fails, the callback
returns failure and the Flow must stay visible with Retry.

After handoff, Wafra asks the optional first name/nickname **locally on-device**.
Do not collect a name in Superwall: the app intentionally never sends the user's
name to Superwall. Saving or skipping the name then continues directly into the
native capture/setup step without replaying Focus/Tracking/Intention.

## Intentionally native after handoff

- first-name personalization and its device-only storage;
- Android SMS permission and historical scan;
- Android notification access/source admission;
- iPhone Shortcut/App Intent setup and validation;
- iPhone message-history import and recovery;
- statement/import progress;
- storage/hydration recovery;
- final durable `onboarded=true` transition and notification consent.

## Localization

Create English and Arabic variants. Keep Arabic conversational and GCC-friendly,
keep “Wafra” as the product name, keep CTAs short, and manually review RTL.
Wafra sends exactly ONE placement parameter, `language` (`"en"` or `"ar"`, from the
saved app language), and NO user attributes. Choose the Arabic variant from
`params.language`: the SDK's `localeIdentifier` (saved language plus device region)
is fixed at configure time and does not follow an in-session language change.
Do not write rules on `market`, `source`, `focus`, `intention` or `platform`: they
are no longer sent and such a rule silently never matches.

## Failure/fallback rules

Wafra automatically falls back to its native onboarding if Superwall is not
configured, configuration fails, the placement is missing/skipped/errors,
initial configuration takes too long, or an interrupted native iOS setup already
exists. Dismissing the remote Flow before the callback also falls back to native
onboarding so first run can never become a dead end.

## Privacy contract

Wafra supplies no targeting metadata beyond the placement parameter
`language` (`"en"` or `"ar"`, the app display setting) and no user attributes.
In 1.0.5, optional Superwall event tracking is `none` unless the user opts in
to **Share app activity** on this device and Private Mode is off. Keep the
fixed activity event names out of paywall triggers. Never send personal names,
opened URLs, invitation links, ledger rows, balances, bank amounts, message
bodies or card/account identifiers. Core SDK requests still include a
pseudonymous alias and device fields and expose the request IP.
