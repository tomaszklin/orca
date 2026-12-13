---
name: orcanext-update
description: Update OrcaNext (the user's private fork of stablyai/orca) from upstream - merge upstream main, build the Windows app, push to the private repo, and restart Orca on the new build. Use when the user says "zaktualizuj Orkę", "update Orki", "zrób update orki", "ściągnij nowości z oryginalnej Orki", "merge upstream", "update OrcaNext".
---

# Update OrcaNext from upstream

Repo `D:\Projects\OrcaNext`. Remotes: `upstream` = stablyai/orca (fetch `main` only), `origin` = github.com/tomaszklin/OrcaNext (private). Branch `main`.
Restarting Orca kills this agent session, so the restart is the very last step, after everything is reported.

## 1. Preflight

- `git status --short` must be clean and the branch `main`. Uncommitted fork work: ask the user whether to commit it first; never stash or discard it silently.

## 2. Merge upstream

```bash
git fetch --no-tags upstream main
git log --oneline HEAD..upstream/main | wc -l      # nothing new -> tell the user and stop
git merge --no-edit upstream/main
```

- Conflicts: see what the fork changed with `git log --oneline upstream/main..HEAD` / `git diff upstream/main...HEAD --stat`. Keep upstream's change AND the fork feature. If the right resolution is unclear, stop and ask; never drop a fork feature to make the merge pass.
- Fork patches to re-check after every merge:
  - `src/main/updater/lifecycle/updater-status.ts`: automatic updates forced `off` (an upstream installer would overwrite the fork).
  - `config/scripts/native-build/windows/initialize-windows-native-toolchain.mjs`: VS 2026 reports `VSCMD_VER=18.0`.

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

## 4. Push

`git push origin main`

## 5. Report, then restart (last step)

Tell the user in a few sentences: how many upstream commits came in, the notable ones, conflicts resolved, build version, and that Orca restarts now. Then (PowerShell):

```powershell
$ps1 = (Resolve-Path .claude/skills/orcanext-update/install-and-restart.ps1).Path
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$ps1`""
Register-ScheduledTask -TaskName 'OrcaNext-update' -Action $action -Force | Out-Null
Start-ScheduledTask -TaskName 'OrcaNext-update'
```

The script (scheduled task, outside Orca's process tree) kills Orca, moves `%LOCALAPPDATA%\Programs\orca` to `orca.prev`, copies the new build in, rolls back on failure, and always relaunches Orca. Log: `%LOCALAPPDATA%\OrcaNext-update.log`.

## Rollback (new build broken)

With Orca closed: `Remove-Item "$env:LOCALAPPDATA\Programs\orca" -Recurse -Force; Rename-Item "$env:LOCALAPPDATA\Programs\orca.prev" orca`, then start Orca. `git reset --hard ORIG_HEAD` undoes an unpushed merge.
