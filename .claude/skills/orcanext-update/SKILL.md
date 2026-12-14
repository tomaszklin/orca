---
name: orcanext-update
description: Update OrcaNext (the user's own Orca, branch orcanext of their fork tomaszklin/orca) from upstream - merge upstream main, build the Windows app, push the orcanext branch, and restart Orca on the new build. Use when the user says "zaktualizuj Orkę", "update Orki", "zrób update orki", "ściągnij nowości z oryginalnej Orki", "merge upstream", "update OrcaNext".
---

# Update OrcaNext from upstream

Repo `D:\Projects\OrcaNext`, branch `orcanext`. Remotes: `upstream` = stablyai/orca (fetches only `main`), `origin` = the user's public fork github.com/tomaszklin/orca, configured to fetch and push only `orcanext`.
The fork's other branches (`voice` = Orca Voice, `main`, release branches) are the user's other work: never push, sync, rename or touch them or the repo itself.
Restarting Orca kills every agent session, this one included, so the restart is the very last step, after everything is reported. The user's rule: never restart while any other session works; the install script waits for that itself.

## 1. Preflight

- `git status --short` must be clean and the branch `orcanext`. Uncommitted fork work: ask the user whether to commit it first; never stash or discard it silently.

## 2. Merge upstream

```bash
git fetch --no-tags upstream main
git log --oneline HEAD..upstream/main | wc -l      # nothing new -> tell the user and stop
git merge --no-edit upstream/main
```

- Conflicts: see what the fork changed with `git log --oneline upstream/main..HEAD` / `git diff upstream/main...HEAD --stat`. Keep upstream's change AND the fork feature. If the right resolution is unclear, stop and ask; never drop a fork feature to make the merge pass.
- Fork patches to re-check after every merge:
  - `src/main/updater/lifecycle/updater-status.ts` (`upstreamUpdatesBlocked`) and `updater-download-install.ts`: automatic updates `off`, downloads and installs refused (an upstream installer would overwrite the fork); `config/vitest.config.ts` sets `ORCA_ALLOW_UPSTREAM_UPDATES=1` so upstream's updater tests still run.
  - `config/scripts/native-build/windows/initialize-windows-native-toolchain.mjs`: VS 2026 reports `VSCMD_VER=18.0`.
  - Perforce: `isPerforceRoot` (`src/main/perforce/`) must still guard `repo-detection.ts` (both inspect functions), `reopen-project-as-folder.ts`, `local-repo-registration.ts` and `runtime-repository-command-surface.ts`; `lazy-folder-repo-git-upgrade.ts` still starts `demotePerforceGitProjects`. `pnpm test src/main/perforce/perforce-root.test.ts` must pass.
  - Host API 1.11 `workspace.decorate` (fork-only, used by `plugins/perforce`): spec in `plugin-host-api-workspace-decoration.ts`; if upstream ships its own 1.11, move the fork's method to the next minor and regenerate (`pnpm generate:plugin-schemas`, `generate:plugin-author-typings`, `generate:plugin-authoring-skill-references`). The renderer side is `pluginSubtitle` in `use-worktree-card-review-details.ts` and the `FolderPath` card part.
  - Panel `placement: "sourceControl"` + host API 1.11 `editor.openDiff` (fork-only, used by `plugins/perforce`): the non-Git branch of `source-control/panel/panel.tsx` draws the plugin panel (`use-source-control-plugin-panel.ts`); `right-sidebar-activity-visibility.ts` shows Source Control for it (`hasSourceControlPlugin`); `editor.openDiff` goes through the `open-file` view request's `diffBase` to `plugin-view-host-actions.ts`, and `useEditorPanelDiffContentLoader.ts` reads it via `readPluginBaseDiff` (`plugin-diff-base.ts`) before its Git reads.

## 3. Build (Bash, run in background, takes a long time)

```bash
export PATH="$USERPROFILE/.cargo/bin:$PATH"
pnpm install --frozen-lockfile && pnpm -C mobile install --frozen-lockfile
# Stamp the newest upstream release so version-matched remote/runtime assets resolve.
export ORCA_LOCAL_BUILD_VERSION=$(git ls-remote --tags --refs upstream 'v*' | grep -oE '[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1)
pnpm build:unpack
```

- Success = `dist/win-unpacked/Orca.exe` rebuilt now. Build or typecheck fails after the merge: fix it (it's usually a merge result), rebuild. Never restart Orca on a failed build.
- Never launch `dist/` directly: it shares `%APPDATA%\orca` with the running Orca.
- Other sessions often work in this checkout with uncommitted changes; a build here would ship them. Build from the clean worktree instead: `git worktree add --detach D:/Projects/OrcaNext-build orcanext` (or `git -C D:/Projects/OrcaNext-build checkout --detach orcanext`), build there, and pass `-Source D:\Projects\OrcaNext-build\dist\win-unpacked` (and `-PluginDir D:\Projects\OrcaNext\plugins\next-episode` when the plugin needs the new build, several separated by `;`: its approval is bound to that folder, another folder needs a new approval) to the install script. Run generators there too: they read the whole tree. Build only `orcanext`'s HEAD, never a commit made in `OrcaNext-build`: commit on `orcanext` first. (On 2026-12-13 builds made from a side commit there shipped without other sessions' fixes already on `orcanext`.)

## 4. Push

`git -c credential.helper= -c credential.helper='!gh auth git-credential' push origin` (pushes only `orcanext`; the gh helper avoids a Git Credential Manager popup)

## 5. Report, then restart (last step)

Tell the user in a few sentences: how many upstream commits came in, the notable ones, conflicts resolved, build version, and that Orca restarts once no agent session is working. Then (PowerShell):

```powershell
$ps1 = (Resolve-Path .claude/skills/orcanext-update/install-and-restart.ps1).Path
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$ps1`""
# Parallel: an older install's instance may still count as running.
$settings = New-ScheduledTaskSettingsSet -MultipleInstances Parallel -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'OrcaNext-update' -Action $action -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName 'OrcaNext-update'
```

The script (scheduled task, outside Orca's process tree) first waits until `orca agent list --state working` has been empty for two minutes (this agent counts too, so end the turn after starting it), then kills Orca, moves `%LOCALAPPDATA%\Programs\orca` to `orca.prev`, copies the new build in, rolls back on failure, and always relaunches Orca. Log: `%LOCALAPPDATA%\OrcaNext-update.log`. Don't rebuild `dist/` while the task is still waiting: it copies whatever is there when the agents go quiet. Don't rebuild `dist/` while the task is still waiting: it copies whatever is there when the agents go quiet.

## Rollback (new build broken)

With Orca closed: `Remove-Item "$env:LOCALAPPDATA\Programs\orca" -Recurse -Force; Rename-Item "$env:LOCALAPPDATA\Programs\orca.prev" orca`, then start Orca. `git reset --hard ORIG_HEAD` undoes an unpushed merge.
