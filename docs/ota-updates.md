# Mobile over-the-air updates

Wafra uses EAS Update for reviewed JavaScript, TypeScript, copy, layout, and
bundled-asset fixes. The app does not use OTA delivery to introduce native
capabilities or features that were absent from the store-reviewed binary.

The installed binary selects updates using two independent boundaries:

- `runtimeVersion: fingerprint` prevents a bundle from running against a
  different native dependency, custom module, config plugin, or native config.
- The EAS channel keeps preview, corpus research, capture beta, production
  candidate, and production users isolated from one another.

Opening the app never waits for an update. Wafra starts from what is installed,
downloads in the background, and applies the update on the next cold start.

## Closed for now

The update workflow has never run. It accepts `main` only, and `main` is far
behind the store builds. Release branches stay closed until all of this is true.
Point 1 is; the others were still open on 22 December 2026:

1. **Both store builds can take an update.** Done with 1.0.9 (Google Play build
   463, iPhone build 209), 1.0.10 (465 and 210) and 1.0.11 (466 and 211): each
   carries exactly the runtime version its commit gives, checked on 28 and
   29 December 2026 and 1 January 2027 with
   `node scripts/store-runtime.mjs resolve`. No
   Play build up to 453 can take one: those worked out their runtime version
   last, after the build had stamped its version code into `app.json` and after
   Gradle had written into a folder the version covers, so every bundle got a
   value that nothing else can have. `build-apk.yml` now works it out first, from
   the clean source, compares it with the one inside the finished bundle, and
   warns if they differ.
2. **An update can be tried on a real phone first.** Today it would reach
   customers untried. Every TestFlight upload needs a new build number, and that
   number is part of the runtime version, so no `production-candidate` build from
   TestFlight takes what the store build takes. Play bundles are all on the
   `production` channel, and test APKs have no channel. What is missing is a
   build of the store build's commit with the same runtime version, on the
   `production-candidate` channel, installed outside the stores.
3. **Someone has to approve it.** The `production-ota` environment does not
   exist. GitHub creates an environment that a workflow names but cannot find,
   without any protection. The workflow now checks for a required reviewer
   before it gets that far, and stops. Setting it up is described below.
4. **Someone watches the first days of an update.** `expo-updates` returns to
   the last good bundle by itself only when the app crashes. Wafra's own error
   screen catches a screen that fails while drawing, so an update that breaks its
   first screen stays until someone uses `revert-rollout` or
   `rollback-production`.
5. **Signing is decided.** See Code signing below. Until then a phone runs
   whatever is published with this project's Expo token.

Then open the route in one reviewed change: accept the release branch in
`ota-update.yml` ("Validate request before installing anything") and in
`validatePublishRevision` (`scripts/lib/update-group.mjs`). Keep every other
check: passed CI on the exact commit, a store build that takes the update, both
platforms, a merged source commit, and the approval.

### Set up the approval (owner, once)

On GitHub, in this repository: **Settings → Environments → New environment**.

1. Name it `production-ota` and choose **Configure environment**.
2. Tick **Required reviewers** and add yourself. Leave **Prevent self-review**
   off: with one person on the project, nobody else could approve.
3. Untick **Allow administrators to bypass configured protection rules**.
4. Choose **Save protection rules**.
5. Under **Deployment branches and tags**, choose **Selected branches and tags**
   and add `main`.

GitHub offers required reviewers on public repositories, and on private ones
only with an Enterprise plan. If this repository becomes private on a smaller
plan, the approval disappears and the workflow refuses to send updates. The
approval guards this workflow, not the Expo token: store builds use the same
`EXPO_TOKEN`.

## One-time activation

`expo-updates` and its native configuration only exist in binaries built after
this setup landed. Produce and install a `production-candidate` build on both
platforms, verify update delivery, and then ship new `production` binaries.
Older installations cannot receive OTA updates retroactively.

Each store build's runtime version is recorded in `docs/store-runtimes.json`. A
Play build prints the line in its run summary; an iPhone build has the value in
`verification.json`. Add it when the build goes to the store. To see what an
update from a clean checkout would carry:

```bash
node scripts/store-runtime.mjs resolve ios
node scripts/store-runtime.mjs check
```

The EAS `production` environment must define these exact public build values:

- `EXPO_PUBLIC_WAFRA_FOUNDER_UNLOCK=0`
- `EXPO_PUBLIC_WAFRA_PARSER_RESEARCH=0`
- `EXPO_PUBLIC_WAFRA_SMS_CORPUS_EXPORT=0`
- `WAFRA_SMS_CORPUS_EXPORT=0`
- `EXPO_PUBLIC_WAFRA_RELAY_URL`
- `EXPO_PUBLIC_WAFRA_SHORTCUT_URL`
- `EXPO_PUBLIC_WAFRA_HISTORY_SHORTCUT_URL`

SDK 55 publishing always names an EAS environment explicitly. The candidate and
public build profiles also select that same `production` environment. Their
committed `env` blocks pin only closed safety gates to `0`; relay and Shortcut
URLs have one source of truth on EAS, so build-profile values cannot override
them and make the embedded and OTA bundles disagree.

## Standard release path

1. Merge, commit, and review every intended file on `main`. OTA publishing from
   another branch, a dirty tree, or a local revision that differs from fetched
   `origin/main` is rejected.
2. Publish a candidate from GitHub Actions → **Mobile OTA update** →
   `publish-candidate`, or locally:

   ```bash
   npm run update:candidate -- --message "Fix duplicate card payment display"
   ```

3. Copy the update group UUID from EAS. Verify that update on an iOS TestFlight
   build and an Android internal-track build using the `production-candidate`
   channel. Exercise cold start, unlock, capture/import, ledger totals, and the
   changed behavior on both platforms.
4. Run **Mobile OTA update** from `main`, select `promote-candidate`, paste the
   verified group UUID, and begin at 5–10%. Promotion republishes the already
   tested bundle; it does not generate a new one. The workflow verifies that
   the group came from `production-candidate`, contains both platform bundles,
   can be taken by a store build on each platform, and records a source commit
   already merged into the checked-out `main`.
5. Review EAS Update insights, then use `expand-rollout` with the production
   update group UUID to move through 25%, 50%, and 100%.
6. If a staged rollout regresses, use `revert-rollout`; Expo must end an active
   rollout with `update:revert-update-rollout` before another update can publish.
   After an update is fully released, use `rollback-production` instead. Both
   require a verified group from the production branch. Neither operation can
   undo persistent data changes, so migrations must remain backward-compatible
   with the previous bundle.

## Eligibility gate

Appropriate OTA changes include styling, navigation fixes, bundled images, and
fixes implemented entirely against native APIs already in the reviewed binary.

Some small changes look like JavaScript but alter the runtime version, so they
need a store release: any text in `src/lib/i18n.ts` and any change to the shared
parser (both are also built into the app for the iPhone's background parser),
the version or a build number in `app.json`, `eas.json`, and the scripts in
`package.json`.

A new store build is mandatory for changes to either Wafra native capture
module, permissions, entitlements, background modes, Expo config plugins,
SQLCipher/native database settings, native dependencies, Expo/React Native,
icons, or the splash screen.

Parser, money, date, billing, encryption, privacy, and database-migration code
may be technically compatible with OTA delivery, but it still requires focused
tests, both-platform candidate evidence, a small rollout, and explicit review.

## Code signing

End-to-end EAS Update signing is intentionally not enabled by repository config
alone. Expo currently restricts it to Production and Enterprise plans, and its
private key needs an agreed password-manager/KMS backup plus a GitHub secret
restoration procedure. The store builds so far accept unsigned updates. Enable
signing before the first update is sent if the Expo account has that plan and
the signing key has durable custody; adding or rotating the certificate creates
a new native runtime and requires another store build.

References: [Expo SDK 55 Updates](https://docs.expo.dev/versions/v55.0.0/sdk/updates/),
[deployment](https://docs.expo.dev/eas-update/deployment/),
[code signing](https://docs.expo.dev/eas-update/code-signing/), and
[Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).
