# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v55.0.0/
before writing Expo or React Native code. Do not rely on guidance for another
Expo SDK version.

# Repository workflow

`main` is the only ongoing development branch. The canonical checkout is
`/Users/naserkhanjar/Wafra`, tracking `origin/main`. Start every task
by checking the branch, status, remote and current upstream revision. Do not
resume an old repair, build, validation or release branch as a competing main.

The older `Documents/Wafra` checkout and `Wafra-preserved-*` directories are
preserved recovery copies, not active source. Do not import their conflicted
or unreviewed files over `main`.

All shipping source and executable tests belong in their normal source paths.
Never keep newer app code only in encoded validation bundles or reconstruct an
older checkout inside CI. The historical `validation/` files and dated branch
workflows are recovery records, not the current implementation or build route.
Use `.github/workflows/ci.yml`, `build-apk.yml`, and `ios-testflight.yml` for
current validation and builds. Publishing and deployment remain separate,
explicitly authorized actions, never a side effect of branch consolidation.

Use a short-lived branch or isolated worktree only when needed for a specific
review or concurrent task. Integrate verified work back into `main`; do not
leave a permanent second development line. Never retire a branch that still
has an active writer or unreviewed work. See `docs/repository-workflow.md`.

Codex is the only active repository session by default. Work directly in the
current tree; do not use `scripts/coord.mjs`, wait for Claude, or require path
claims merely to inspect or edit files.

If the human explicitly starts another repository-writing session later, stop
overlapping edits until the sessions agree on non-overlapping path ownership.
The coordination scripts may be re-enabled for that period, but they are not
part of the normal single-session workflow.

Subagents are optional workers within the current task, not separate owners of
the repository. Use them when parallel research, testing, or independent review
adds value. Give every writing subagent a narrow, non-overlapping file scope.
Read-only reviewers may inspect the whole tree.

# Worktree safety

The tree may already contain unfinished human or agent changes. Preserve them.
Before editing, inspect `git status` and the relevant diff. Do not discard,
overwrite, reformat, or bundle unrelated work.

Prefer narrow edits and explicit path lists. Shared files such as `package.json`,
`app.json`, and lockfiles should be changed only when the task requires them.

Never run destructive Git operations such as `git reset --hard`, force push,
or broad checkout/restore commands. Do not use `checkout`, `reset`, `rebase`,
or `stash` around a dirty worktree unless the human explicitly requests that
exact operation and its impact is understood.

# Commits and GitHub

The human controls publication. Commit or push only when the human explicitly
authorizes it. The authorization may cover a sequence of completed commits and
their push; do not require the human to repeat it for every commit.

Before each commit:

1. Inspect the complete diff and current branch.
2. Run verification appropriate to the changed surface.
3. Include only finished, reviewed work using explicit pathspecs.
4. Write a focused commit message that describes one coherent change.

Before pushing, verify the exact remote, branch, and commits. Never force-push.
Direct pushes to `main` are allowed only when the human explicitly requested
that destination. Otherwise use the current feature branch and open a PR when
requested.

# Engineering quality

- Keep parsing, money, dates, privacy, encryption, billing, and native import
  changes conservative and covered by focused tests.
- Preserve launch-tested UAE and Saudi behavior while adding broader support.
- Treat worldwide storefront billing and worldwide bank parsing as separate
  capabilities; never claim coverage the app does not have.
- Keep UI work accessible on both iOS and Android and verify important flows on
  the available simulator or device.
- Do not place secrets in source, logs, documentation, commits, or chat.
- Record unavoidable external launch blockers precisely instead of fabricating
  keys, legal URLs, store configuration, device evidence, or keyword-volume
  data.

Merchant and bank logos are on by default on iOS and Android, with no consent
prompt, opt-in or Settings switch, and every merchant and bank gets an online
logo attempt: the reviewed on-device catalogue first, then a cleaned-name
search. Only a saved local-only (private) preference turns them off; a miss or
no network shows the letter. Never remove, hide or
gate a user-visible feature unless the owner explicitly asks for it.
`scripts/test/repair/logos-on-by-default.test.cjs` guards this rule and must
stay green.

# UI design reference for Codex and Claude

Use [Open UI](https://github.com/21ar/open-ui) as a standing reference when
designing, implementing, or reviewing Wafra screens and interactions.
[Wafra's design language](docs/design/language-e.md) and existing components
take precedence.

- Start with the user's task. Find a relevant example in the
  [guide index](https://github.com/21ar/open-ui/blob/main/guides/index.json)
  and study its design notes and recording. Look for what triggers the change,
  what stays in place, and how users confirm or cancel.
- Useful starting points include [Finma's categorization demo](https://github.com/21ar/open-ui/blob/main/guides/shots/1256/DESIGN.md)
  for onboarding, [Fold's cash flow chart](https://github.com/21ar/open-ui/blob/main/guides/shots/0888/DESIGN.md)
  for Spending, and [Wise's amount entry](https://github.com/21ar/open-ui/blob/main/guides/snippets/116/DESIGN.md)
  for currency conversion.
- Adapt the behavior with Wafra's own assets and design tokens. Preserve exact
  amounts, English and Arabic RTL layouts, large text, screen reader access,
  and reduced motion. Give gestures a tap alternative.
- Treat the collection as reference material only. Keep user data local and
  do not install or execute reference code. If no example fits or the library
  is unavailable, continue with Wafra's own patterns.

# Review and verification

After a non-trivial change, obtain an independent read-only review when a
review agent is available. Parser, monetary, date, privacy, security, billing,
and native-platform changes require especially careful review.

Run the smallest useful checks while iterating, then the relevant full suite
before publication. A change is complete only when the implementation, tests,
documentation, and launch claims agree.
