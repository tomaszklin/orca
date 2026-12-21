---
name: orcanext-update
description: Update OrcaNext (the user's own Orca, branch orcanext of their fork tomaszklin/orca) from upstream - merge the newest Orca release (tag vX.Y.Z), build the Windows app, push the orcanext branch, and offer the new build in Orca's own update card. Use when the user says "zaktualizuj Orkę", "update Orki", "zrób update orki", "ściągnij nowości z oryginalnej Orki", "merge upstream", "update OrcaNext".
---

# Update OrcaNext from upstream

Repo `D:\Projects\OrcaNext` on the office computer and `E:\Projects\OrcaNext` at home ("Dom", since 2026-12-18; read "Dom" at the end first), branch `orcanext`. The paths below are the office ones; at home use `E:` instead of `D:`. Remotes: `upstream` = stablyai/orca (fetches only `main`; release tags are fetched one by one), `origin` = the user's public fork github.com/tomaszklin/orca, configured to fetch and push only `orcanext`.
The fork's other branches (`voice` = Orca Voice, `main`, release branches) are the user's other work: never push, sync, rename or touch them or the repo itself. Installers for other people go to the separate public repo `tomaszklin/OrcaNext` (step 5), never to the fork's releases (those are Orca Voice's).
The user installs a new build themselves: Orca's update card ("Update Available") offers every published build, and its restart swaps the install. Never restart Orca yourself unless the user asks: it kills every agent session, this one included.

## 1. Preflight

- Switch to the newest `orcanext` first: both computers push to it (on 2026-12-20 the office checkout was 1333 commits behind the home merge of v1.4.314). `git fetch --no-tags origin && git merge --ff-only origin/orcanext`; with unpushed local commits `git merge --no-edit origin/orcanext` and push. Git refuses rather than overwrite other sessions' uncommitted files; then stop and ask.
- Other sessions' uncommitted work in `D:\Projects\OrcaNext` doesn't block the update: the merge runs in a clean build worktree (step 2) and never touches it.

## 2. Merge the newest release (in the build worktree)

OrcaNext follows Orca's releases, not `main` (user's decision 2026-12-15, as Orca Voice does). Release tags sit on side branches: each is a `main` commit plus release-only commits (cherry-picks, sometimes reverts, the version bump), so a tag is not an ancestor of the next one or of `main`.

Merge in the build worktree that is NOT the published one (`latest-build.json`'s `path`; see step 5), so a merge never shifts files under other sessions:

```bash
git fetch --no-tags upstream main
TAG=v$(git ls-remote --tags --refs upstream 'v*' | grep -oE '[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1)
git fetch --no-tags upstream "refs/tags/$TAG:refs/tags/$TAG"
# New only if not merged yet and its main base is at or past what orcanext already has from main.
git merge-base --is-ancestor $TAG orcanext && echo "already on $TAG"
git merge-base --is-ancestor "$(git merge-base orcanext upstream/main)" "$(git merge-base $TAG upstream/main)" || echo "orcanext is past $TAG"
git branch -f orcanext-before-update orcanext          # local safety copy (from Orca Voice's update-orca-base)
cd D:/Projects/OrcaNext-build                          # or OrcaNext-build2
git status --short                                     # must be empty: it is a build-only worktree
git checkout --detach orcanext
git merge --no-edit -m "Merge upstream release $TAG into orcanext" $TAG
```

- Either `echo` fires: no new release, skip the merge. If the installed build (`commit` in `%LOCALAPPDATA%\Programs\orca\resources\orcanext-build.json`) is not `orcanext`'s HEAD, still build and publish HEAD (steps 3 and 5) so this computer switches to the newest OrcaNext; otherwise tell the user and stop. Never merge an older release over newer `main` code: its release-only reverts would undo fixes orcanext already has (on 2026-12-15 orcanext held `main` past v1.4.310, whose release reverted a daemon fix, so the switch waits for the first release cut after that).
- `could not fetch ... from promisor remote`: the repo was a partial clone. Fill the gap once with `git rev-list --objects --missing=print $TAG ^orcanext | grep '^?' | cut -c2- | git -c fetch.negotiationAlgorithm=noop fetch upstream --no-tags --no-write-fetch-head --filter=blob:none --stdin`, keep `remote.upstream.partialclonefilter` unset, `git reset --hard` the build worktree and merge again.
- Fork-only commits: `git log --oneline --no-merges orcanext --not upstream/main --tags` (every merged release tag stays local). Conflicts in a file with fork commits (add `-- <file>`): keep the release's change AND the fork feature. If the right resolution is unclear, stop and ask; never drop a fork feature to make the merge pass.
- A conflicted file with no fork commits: take the release's version (`git checkout --theirs`). A lockfile conflict: take the release's lockfile and rerun `pnpm install`.
- Fork size budgets (`config/build-plugins/main-chunk-budget-guard.ts`): take upstream's number first; raise it only when the build's budget guard fails, with a one-line `OrcaNext:` comment.
- After the build and typecheck pass (step 3), move `orcanext` onto the merge in the main checkout: `git -C D:/Projects/OrcaNext merge --ff-only <merge sha>`. Git refuses rather than overwrite other sessions' uncommitted files; then stop and ask. Undo before push: `git -C D:/Projects/OrcaNext reset --keep orcanext-before-update`.
- Fork patches to re-check after every merge:
  - `src/main/updater/lifecycle/updater-status.ts` (`upstreamUpdatesBlocked`) and `updater-download-install.ts`: automatic updates `off`, downloads and installs refused (an upstream installer would overwrite the fork); `config/vitest.config.ts` sets `ORCA_ALLOW_UPSTREAM_UPDATES=1` so upstream's updater tests still run.
  - `config/scripts/native-build/windows/initialize-windows-native-toolchain.mjs`: VS 2026 reports `VSCMD_VER=18.0`.
  - Perforce: `isPerforceRoot` (`src/main/perforce/`) must still guard `repo-detection.ts` (both inspect functions), `reopen-project-as-folder.ts`, `local-repo-registration.ts` and `runtime-repository-command-surface.ts`; `lazy-folder-repo-git-upgrade.ts` still starts `demotePerforceGitProjects`. `pnpm test src/main/perforce/perforce-root.test.ts` must pass.
  - Host API 1.11 `workspace.decorate` (fork-only, used by `plugins/perforce`): spec in `plugin-host-api-workspace-decoration.ts`; if upstream ships its own 1.11, move the fork's method to the next minor and regenerate (`pnpm generate:plugin-schemas`, `generate:plugin-author-typings`, `generate:plugin-authoring-skill-references`). The renderer side is `pluginSubtitle` in `use-worktree-card-review-details.ts` and the `FolderPath` card part; its `hideName` (allowed with `subtitle: null`) becomes the card fact `ws.nameHidden`; `default-workspace-card.json`'s `underProject`, `folderLine` and `nameHidden` vars drop the name row, status lane and classic folder-name line under the project row while the card has a line or agent rows, and keep the name with neither; `use-worktree-card-review-details.ts` shows the plugin line for a hidden name even with the path line off.
  - Panel `placement: "sourceControl"` + host API 1.11 `editor.openDiff` (fork-only, used by `plugins/perforce`): the non-Git branch of `source-control/panel/panel.tsx` draws the plugin panel (`use-source-control-plugin-panel.ts`); `right-sidebar-activity-visibility.ts` shows Source Control for it (`hasSourceControlPlugin`); `editor.openDiff` goes through the `open-file` view request's `diffBase` to `plugin-view-host-actions.ts`, and `useEditorPanelDiffContentLoader.ts` reads it via `readPluginBaseDiff` (`plugin-diff-base.ts`) before its Git reads.

  - Setting `openTabInEmptyWorkspace` (Settings > Agents > "Open a tab in empty workspaces", in `global-settings-base.ts`): `shouldAutoCreateInitialTerminal` (`initial-surface/initial-terminal.ts`) returns false when it is `false` (the fork default in `default-global-settings.ts`), so every automatic shell/default-chat seed path must still route through that function; `TabGroupPanel.tsx` then shows `SplitPaneLanding` in an empty workspace's only pane (`showsEmptyWorkspaceLanding`). The switch is drawn by `AgentLaunchDefaultsGroup.tsx` (`showEmptyWorkspaceSetting`).

## 3. Build (Bash, run in background, takes a long time)

```bash
export PATH="$USERPROFILE/.cargo/bin:$PATH"
pnpm install --frozen-lockfile && pnpm -C mobile install --frozen-lockfile
# Stamp the newest upstream release so version-matched remote/runtime assets resolve (= the merged $TAG once orcanext is on releases).
export ORCA_LOCAL_BUILD_VERSION=$(git ls-remote --tags --refs upstream 'v*' | grep -oE '[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1)
pnpm build:unpack
```

- Success = `dist/win-unpacked/Orca.exe` rebuilt now, then `pnpm tc:node`, `pnpm tc:web`, `pnpm tc:cli` and the Perforce test from step 2 pass in the same worktree. Build or typecheck fails after the merge: fix it (it's usually a merge result), rebuild. Never restart Orca on a failed build.
- Never launch `dist/` directly: it shares `%APPDATA%\orca` with the running Orca.
- Other sessions often work in this checkout with uncommitted changes; a build here would ship them. Build from the clean worktree instead: `git worktree add --detach D:/Projects/OrcaNext-build orcanext` (or `git -C D:/Projects/OrcaNext-build checkout --detach orcanext`), build there, and publish `D:\Projects\OrcaNext-build\dist\win-unpacked` (step 5; `-Plugins D:\Projects\OrcaNext\plugins\next-episode` when a plugin needs the new build, several separated by `;`: its approval is bound to that folder, another folder needs a new approval). Run generators there too: they read the whole tree. Build only `orcanext`'s HEAD, never a commit made in `OrcaNext-build`: commit on `orcanext` first. The one exception is step 2's upstream merge, made on top of `orcanext` and fast-forwarded onto it before the push. (On 2026-12-13 builds made from a side commit there shipped without other sessions' fixes already on `orcanext`.)

## 4. Push

`git -c credential.helper= -c credential.helper='!gh auth git-credential' push origin` (pushes only `orcanext`; the gh helper avoids a Git Credential Manager popup)

## 5. Publish the build, then report

```powershell
& .claude/skills/orcanext-update/publish-build.ps1 -Build D:\Projects\OrcaNext-build\dist\win-unpacked -Version <ORCA_LOCAL_BUILD_VERSION> -Commit (git rev-parse --short=11 orcanext) -Plugins '<plugin folders, or empty>'
```

It stamps the build (`resources/orcanext-build.json`) and points `%LOCALAPPDATA%\OrcaNext\latest-build.json` at it. The running Orca (`src/main/updater/lifecycle/updater-orcanext-builds.ts`) reads that at start, every 10 minutes and on Check for Updates, and shows the update card for a build newer than its own. Update, then the restart, runs `install-and-restart.ps1 -Now` in a scheduled task: it waits up to 30 s for Orca to quit, kills what is left in the install folder, moves `%LOCALAPPDATA%\Programs\orca` to `orca.prev`, copies the build in, rolls back on failure, relaunches Orca and reinstalls the plugins. Log: `%LOCALAPPDATA%\OrcaNext-update.log`. Don't rebuild `dist/` after publishing until the user has installed it: the install copies what is there then. If the offered build (`latest-build.json`'s `path`) is still waiting and you need a newer one, build `orcanext` in the other worktree (`D:\Projects\OrcaNext-build2`, `git worktree add --detach D:/Projects/OrcaNext-build2 orcanext`, then `pnpm install` and `pnpm -C mobile install`) and publish from there; next time alternate back.

Then release it for other people (user's decision 2026-12-21; every published build, also without an upstream merge), run in background, takes a few minutes:

```powershell
& .claude/skills/orcanext-update/publish-release.ps1 -Build D:\Projects\OrcaNext-build\dist\win-unpacked
```

It packs that same `win-unpacked` (stamped by `publish-build.ps1`) into an unsigned NSIS installer and creates the release `v<version>-next.<build time>` with assets `orcanext-windows-setup.exe` and `orcanext-build.json` (the build's identity plus `tag`) on the public repo github.com/tomaszklin/OrcaNext (downloads only, its README links `releases/latest`). It skips a tag that already exists. At home too: the build has no plugins in it (`config/electron-builder.config.cjs` excludes `plugins/`).

Every OrcaNext (the other computer, other people) reads `releases/latest/download/orcanext-build.json` at start, every 30 minutes and on Check for Updates (`orcanext-build-feed.ts`): a newer build shows in the update card, Update downloads the installer to `%LOCALAPPDATA%\OrcaNext\downloads`, and the restart runs it as `--updated /S --force-run` in the `OrcaNext-update` scheduled task. A local build of the same id wins (no download). Builds of an older Orca version than the running one are never offered (databases migrate forward only).

Tell the user in a few sentences: which release came in and how many upstream commits, the notable ones, conflicts resolved, build version, and that Orca's update card offers it (within 10 minutes, or at once from Check for Updates).

Without `-Now` the script is the old unattended path (waits until no agent has worked for two minutes, then restarts Orca): use it only when the user asks for it, or for an installed Orca older than the update card (fork commit with `updater-orcanext-builds.ts`).

## Rollback (new build broken)

With Orca closed: `Remove-Item "$env:LOCALAPPDATA\Programs\orca" -Recurse -Force; Rename-Item "$env:LOCALAPPDATA\Programs\orca.prev" orca`, then start Orca. `git reset --keep orcanext-before-update` undoes an unpushed merge.

## Dom (the home computer)

Set up 2026-12-18. Checkout `E:\Projects\OrcaNext`, build worktrees `E:\Projects\OrcaNext-build` and `-build2`, same remotes as in the office.

- Tools: the global Node there is 26 and its corepack `pnpm` is broken. Use the Node 24 and pnpm 12.18 kept by the phone project: `export PATH="/e/Projects/Orca/.voice-tools/node-v24.22.0-win-x64:/e/Projects/Orca/.voice-tools/pnpm:$HOME/.cargo/bin:$PATH"` (`$HOME`, not `$USERPROFILE`: its `C:` breaks a Git Bash PATH). Rust is rustup's stable toolchain (installed 2026-12-18); Visual Studio 2026 Community is installed.
- No company plugins at home (YouTrack, Perforce, Next Episode), the user's decision of 2026-12-18: always publish with `-Plugins ''`.
- `E:\Projects\Orca` (branch `voice`, the phone app) shares the pnpm store. A `pnpm install` here while its `voice/build-apk.ps1` runs can break that build: check for a running gradle or build-apk process first.
- The home Orca must never go back to an older Orca release than the one it runs: its databases migrate forward only. On 2026-12-18 it ran official 1.4.313, so OrcaNext first took v1.4.314.
