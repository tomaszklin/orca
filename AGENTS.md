# Useful Commands

- **Typecheck**: `pnpm tc` (or `tc:node` / `tc:cli` / `tc:web`)
- **Test**: `pnpm test [path/to/file.test.ts] --maxWorkers=2`; incremental: `pnpm test:changed [path] --maxWorkers=2` ([details](.github/CONTRIBUTING.md#targeting-local-tests)). Separate rendered UI E2E checks need explicit, reproducible viewport/state.
- **Lint/format**: Basic: `pnpm exec oxlint <files>`; full lint gate: `pnpm lint`; formatting: `pnpm exec oxfmt --check <files>` (fix: `--write`). Applicable gates include `pnpm check:code-quality:changed <base>` and `pnpm check:flaky-test-pattern-ratchet`.

> [!IMPORTANT]
> Run `pnpm check:changed` after your last edit/rebase, right before every push. Never `--no-verify`.

If selection fans out excessively, use scoped checks and report limits. Use the PR base (default `origin/main`; `ORCA_CODE_QUALITY_BASE=<ref>` for stacks). `--base=HEAD` and dirty-only checks provide incremental evidence only.

# Don't Poll the CI

Use `gh run watch <run-id> --compact --exit-status` or `gh pr checks --watch` to prevent token waste

# Repo Rules

- Ensure main is always releasable
- Never break the CI. If it's broken, merge fixes.
- **Do not add tests by default.** Low-value tests cost more than they catch. Add one only when it fails if your change is reverted, hardcodes its expected values (never computed by production code, locale files, or mocks), and runs at the single layer that owns the behavior. Never test copy/translations, CSS classes, constants, third-party libraries, private state, timing, or work counts. If you touch a test like that, delete it instead of updating it. One exception: a perf contract in a `*.performance.test.{ts,tsx,mjs}` file may count work ([rules](./docs/agents-md-refs/test-antipatterns.md#perf-contracts)). If not convinced see [anti-patterns](./docs/agents-md-refs/test-antipatterns.md).

# Design System

All UI work — layout, color, typography, spacing, component selection, UX behavior — must follow [`docs/STYLEGUIDE.md`](./docs/STYLEGUIDE.md). Use the tokens defined in `src/renderer/src/assets/main.css` (the canonical source) and the shadcn primitives in `src/renderer/src/components/ui/`. Don't invent new color values, font sizes, or shadow tiers when a documented one already covers the role.

# Electron UI Validation

- Always run tests and agent-launched apps in the background with `ORCA_BACKGROUND_LAUNCH=1`.
- Never steal monitor focus or reveal test windows: no `show()`, `showInactive()`, `bringToFront()`, `app.focus()`, or OS activation. Use CDP screenshots of hidden renderers.
- Keep native-focus and visible-window tests paused on the user's desktop; run them on an isolated display or CI.
- Rebuild modified launch-policy code before running an app (stale build wrappers are not safe).
- Use the `$electron` skill and Playwright CDP for rendered Orca UI checks. Do not use computer-use for Orca UI validation.
- Screenshot presentational components without Electron: `pnpm fixtures:shot <id>` ([fixtures](docs/agents-md-refs/component-fixtures.md)).

# Code Style

## Reuse Before Reimplementing

Before writing new logic at any scale extend or generalize it instead of building a parallel version.

## Avoid Comments

- Only use when code does not describe
- BE CONCISE. 1 LINE if possible (why not how)

## File and Module Naming

Never use vague names like `helpers`, `utils`, `common`, `misc`, or `shared-stuff` for files, folders, or modules. They carry zero info and tend to become dumping grounds. Name files after what they _actually_ contain — prefer the concrete domain concept (e.g. `tab-group-state.ts`, `terminal-orphan-cleanup.ts`) over the generic role (`tabs-helpers.ts`, `terminal-utils.ts`). If you find yourself reaching for `helpers`, the file probably has more than one responsibility and should be split, or there's a better name hiding in the code that describes what the functions operate on.

# First Class Citizens

Every change must consider these areas:

1. Cross-Platform Support (mac/linux/windows)
   - Guard platform-specific behavior at runtime; use platform-aware shortcuts, paths, and existing process wrappers. Before changing platform-specific code, processes, shells, shortcuts, paths, or native modules, read [`docs/agents-md-refs/cross-platform-support.md`](./docs/agents-md-refs/cross-platform-support.md).
2. Remote hosts
   - Features should work locally and on remote hosts
3. Mobile
4. Folder Workspaces
   - Don't assume every workspace is a git worktree.

# Footguns

## Git / GitHub

If changing code around `git`, `gh`, source-control, or review behavior read [`docs/agents-md-refs/git-workflow.md`](./docs/agents-md-refs/git-workflow.md).

## Orca Voice fork: releases and release notes

Every new build goes through one script, with its release notes as an argument (owner's request, 2026-11-30). Commit your change first, then run `pwsh -File voice/release.ps1 -Notes 'First change.', 'Second change.'`. Add `-Trailer 'Co-Authored-By: …'` for your attribution line. The script refuses to start when the working tree has uncommitted changes or another build runs. It builds the APK (`voice/build-apk.ps1`, which bumps `voice/build-number.txt`), puts the notes on top of `voice/RELEASE-NOTES.md`, commits both as `Orca Voice: build N`, and calls `voice/publish-github.ps1`. That script puts the notes into the GitHub release and installs the release on the phone. Don't run `build-apk.ps1` and `publish-github.ps1` by hand for a release.

Write the notes in Polish and keep them short: one point per change, only what the owner notices on the phone, in everyday words. When a build changes nothing the owner can notice, say so in one point. Every build since 120 has an entry in `voice/RELEASE-NOTES.md`.

## Orca Voice fork: installing on the owner's phone

Every release goes onto the owner's phone by itself (owner's request, 2026-11-29). `voice/publish-github.ps1` (called by `voice/release.ps1`) calls `voice/install-phone.ps1` at the end. That script finds the phone over USB or over Wi-Fi debugging on the local network (adb mDNS). It pushes the APK into Orca's own folder and asks Orca to install it (`ShellUpdateReceiver`, through Shizuku). Then it waits up to two minutes for the owner to tap Update, checks the version and the install record, and starts Orca again. Don't skip that step or install by hand in some other way. When the phone isn't reachable or Orca doesn't take the file, the script says so, and the owner updates from inside the app, which also installs through Shizuku.

After each release, tell the owner three things in plain, short Polish: the build number, whether it is installed on the phone (the script's `TELEFON:` line; when the phone was not reachable, say just "Nie zainstalowana. Zainstaluj w aplikacji."), and what's new in one or two short points. The script prints these under `=== WYDANIE ===`, with the notes from `voice/RELEASE-NOTES.md`. Say nothing else about the build.

Never put Orca on the owner's phone with `adb install`, not even with `-i com.android.vending`. Android Auto shows Orca's full-screen car app (Car App Library) only when the system package installer did the install, so `dumpsys package com.stably.orca.mobile` must show both `installerPackageName=com.android.vending` and `initiatingPackageName=com.google.android.packageinstaller`. An `adb install` leaves `initiatingPackageName=com.android.shell`. Then Android Auto logs `CAR.VALIDATOR: Package DENIED; failed all other checks [com.stably.orca.mobile]` and shows Orca as a messaging app ("Brak nowych wiadomości podczas tej trasy").

- That happened with build 128 on 2026-11-29.
- The phone log shows the full screen working only after an install by the system installer. At first that was UnknownAuto. Since build 132 it is Orca's own install through Shizuku.
- An earlier note here said an `adb install -i` was enough; that was wrong. The car session that seemed to prove it had started before that install.
- `install-phone.ps1` does it the right way: it pushes the APK to `/sdcard/Android/data/com.stably.orca.mobile/files/update.apk` and calls `ShellUpdateReceiver`. Orca then installs it through Shizuku after one Update tap.
- Don't install through UnknownAuto any more. The owner said on 2026-11-29 that it is out of date. When Orca's own path fails, nothing else installs, not `adb install` either, and the owner updates from inside the app.
