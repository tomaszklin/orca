# Offers a finished OrcaNext build to the running Orca: stamps the build with its identity and points
# %LOCALAPPDATA%\OrcaNext\latest-build.json at it. Orca's update card then shows it (at start, every
# 10 minutes, or on Check for Updates), and its restart runs install-and-restart.ps1 -Now.
# -Plugins: plugin folders (';'-separated) to reinstall once the new build runs.
param(
  [Parameter(Mandatory)][string]$Build,
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$Commit,
  [string]$Plugins = ''
)
$ErrorActionPreference = 'Stop'
$Build = (Resolve-Path $Build).Path
if (-not (Test-Path "$Build\Orca.exe")) { throw "No build at $Build" }
$builtAt = (Get-Item "$Build\Orca.exe").LastWriteTime.ToString('o')
$id = "$Commit-$((Get-Item "$Build\Orca.exe").LastWriteTime.ToString('yyyyMMddHHmmss'))"
$own = [ordered]@{ id = $id; version = $Version; commit = $Commit; builtAt = $builtAt }
# WriteAllText: UTF-8 without the BOM that Windows PowerShell's Set-Content adds, which JSON.parse refuses.
[IO.File]::WriteAllText("$Build\resources\orcanext-build.json", ($own | ConvertTo-Json))
$latest = [ordered]@{
  id = $id; version = $Version; commit = $Commit; builtAt = $builtAt; path = $Build
  script = (Join-Path $PSScriptRoot 'install-and-restart.ps1')
  plugins = @($Plugins -split ';' | Where-Object { $_ })
}
$dir = Join-Path $env:LOCALAPPDATA 'OrcaNext'
New-Item -ItemType Directory -Force $dir | Out-Null
[IO.File]::WriteAllText((Join-Path $dir 'latest-build.json'), ($latest | ConvertTo-Json))
Write-Host "Offered $id ($Version) from $Build"
