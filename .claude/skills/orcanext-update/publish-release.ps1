# Publishes a build already offered by publish-build.ps1 as a Windows installer on GitHub Releases
# (public repo tomaszklin/OrcaNext), so other people can download OrcaNext. Reads the build's identity
# from its resources\orcanext-build.json and packs the same files into an NSIS installer.
param(
  [Parameter(Mandatory)][string]$Build,
  [string]$Repo = 'tomaszklin/OrcaNext'
)
$ErrorActionPreference = 'Stop'
$Build = (Resolve-Path $Build).Path
$own = Get-Content -Raw "$Build\resources\orcanext-build.json" | ConvertFrom-Json
$tag = "v$($own.version)-next.$($own.id.Split('-')[-1])"
gh release view $tag -R $Repo *> $null
if ($LASTEXITCODE -eq 0) { Write-Host "Release $tag already exists"; exit 0 }

# --prepackaged packs the existing win-unpacked as-is (it only adds NSIS's resources\elevate.exe).
$root = Split-Path (Split-Path $Build)
$env:ORCA_LOCAL_BUILD_VERSION = $own.version
Push-Location $root
try {
  pnpm exec electron-builder --config config/electron-builder.config.cjs --win nsis --prepackaged $Build --publish never
  if ($LASTEXITCODE -ne 0) { throw "electron-builder failed ($LASTEXITCODE)" }
} finally { Pop-Location }

$out = Join-Path $env:LOCALAPPDATA 'OrcaNext\release'
New-Item -ItemType Directory -Force $out | Out-Null
$installer = Join-Path $out 'orcanext-windows-setup.exe'
Move-Item -Force "$root\dist\orca-windows-setup.exe" $installer

$notes = @"
OrcaNext $($own.version), built from [tomaszklin/orca@$($own.commit)](https://github.com/tomaszklin/orca/commit/$($own.commit)) (branch ``orcanext``).

Windows only. The installer is not signed: Windows SmartScreen asks first, choose **More info → Run anyway**. It replaces an installed official Orca and keeps its settings.
"@
gh release create $tag $installer -R $Repo --title "OrcaNext $($own.version) ($($own.commit))" --notes $notes --latest
if ($LASTEXITCODE -ne 0) { throw "gh release create failed ($LASTEXITCODE)" }
Write-Host "Released $tag on $Repo"
