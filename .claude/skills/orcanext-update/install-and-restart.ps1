# Swaps the installed Orca for the OrcaNext build in dist\win-unpacked and relaunches it.
# Run detached (scheduled task): it kills Orca, and with it the agent that started it.
# -PluginDir: plugin folders (';'-separated) to reinstall once the new Orca runs, for plugins that need the new build.
# -Now: Orca's own update card started this and is quitting; install as soon as it has quit.
param(
  [string]$Source = (Join-Path $PSScriptRoot '..\..\..\dist\win-unpacked'),
  [string]$PluginDir,
  [switch]$Now
)
$ErrorActionPreference = 'Stop'
$target = Join-Path $env:LOCALAPPDATA 'Programs\orca'
$prev = "$target.prev"
# A second instance finds the log held by the first; it must still run, so the log is optional.
try { Start-Transcript (Join-Path $env:LOCALAPPDATA 'OrcaNext-update.log') -Append | Out-Null } catch {}

# The user's rule: never interrupt a working agent. Install only once no session (this agent's included)
# has been working for two minutes in a row; outside the try so waiting can never relaunch Orca.
$cli = Join-Path $target 'resources\bin\orca.exe'
$idleSince = $null
if ($Now) {
  # The person chose the restart; give Orca the NSIS updater's grace period to quit by itself.
  Write-Host "$(Get-Date -Format s) Orca's update card asked for the install; waiting for Orca to quit"
  for ($i = 0; $i -lt 30 -and (Get-Process | Where-Object { $_.Path -like "$target\*" }); $i++) { Start-Sleep -Seconds 1 }
} else {
  Write-Host "$(Get-Date -Format s) waiting until no agent session is working"
}
while (-not $Now -and (Get-Process | Where-Object { $_.Path -like "$target\*" })) {
  $working = $null
  try { $working = @((& $cli agent list --state working --json | ConvertFrom-Json).result.agents).Count } catch {}
  if ($working -ne 0) { $idleSince = $null }
  elseif (-not $idleSince) { $idleSince = Get-Date }
  elseif (((Get-Date) - $idleSince).TotalSeconds -ge 120) { break }
  Start-Sleep -Seconds 30
}
Write-Host "$(Get-Date -Format s) no agent working, installing"

try {
  $Source = (Resolve-Path $Source).Path
  if (-not (Test-Path "$Source\Orca.exe")) { throw "No build at $Source" }

  # Same as Orca's own NSIS updater after its grace period: terminate everything running from the install folder.
  for ($i = 0; $i -lt 30; $i++) {
    $running = Get-Process | Where-Object { $_.Path -like "$target\*" }
    if (-not $running) { break }
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
  }

  if (Test-Path $prev) { Remove-Item $prev -Recurse -Force }
  # Killed processes (and scanners) let go of their files a moment later; on 2026-12-14 the first try failed.
  for ($i = 1; ; $i++) {
    try { Move-Item $target $prev; break } catch { if ($i -ge 30) { throw } }
    Get-Process | Where-Object { $_.Path -like "$target\*" } | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
  }
  try {
    robocopy $Source $target /E /NFL /NDL /NJH /NJS /NP /R:2 /W:1 | Out-Host
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed with $LASTEXITCODE" }
    Copy-Item "$prev\Uninstall Orca.exe" $target -ErrorAction SilentlyContinue
    Write-Host "Installed $Source -> $target (previous build kept in $prev)"
  } catch {
    Write-Host "Install failed, rolling back: $_"
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    Move-Item $prev $target
  }
} catch {
  Write-Host "Update aborted: $_"
} finally {
  # Always give the user an Orca back, new or rolled back; an inherited background flag would start it hidden.
  Remove-Item Env:ORCA_BACKGROUND_LAUNCH -ErrorAction SilentlyContinue
  # Through Explorer: started from here, Orca would keep this headless console (and the task) alive.
  Start-Process explorer.exe -ArgumentList ('"' + (Join-Path $target 'Orca.exe') + '"')
  foreach ($dir in @($PluginDir -split ';' | Where-Object { $_ })) {
    # Same access keeps its approval; anything else stays on the old version until the user approves.
    for ($i = 0; $i -lt 36; $i++) {
      Start-Sleep -Seconds 5
      # try: under 'Stop', any stderr line from the CLI would end the script here.
      $out = try { & $cli plugin install $dir --json 2>$null | Out-String } catch { '' }
      if ($out -match '"ok":\s*true') { Write-Host "Plugin installed: $dir"; break }
      if ($out -match 'approval_required|approval_stale') { Write-Host "Plugin needs approval, left as it was: $dir"; break }
    }
  }
  try { Stop-Transcript | Out-Null } catch {}
}
