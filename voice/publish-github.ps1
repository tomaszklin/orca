# Wystawia build forka jako wydanie na GitHubie (publiczny fork tomaszklin/orca, do 2026-11-29 orca-voice). Stamtąd
# aplikacja sama się aktualizuje (od buildu 20: Settings → Check for updates) i stamtąd można ją komuś dać.
# Zwykle woła go voice\release.ps1 (build, notatki, commit, wydanie; od 2026-11-30). Samodzielnie:
# Użycie:  pwsh -File voice\publish-github.ps1            (ostatni zbudowany build)
#          pwsh -File voice\publish-github.ps1 -Build 19
#
# Wydanie `voice-b<N>` (znacznik na bieżącym commicie, jeśli go jeszcze nie ma) z dwoma plikami:
# orca-voice-<wersja>-b<N>.apk i version.json { build, version, file, date }. Aplikacja czyta version.json
# przez https://github.com/tomaszklin/orca/releases/latest/download/, czyli zawsze z najnowszego
# wydania, a APK pobiera od buildu 45 z adresu znacznika voice-b<N> (app-update/voice-build-update-source.ts).
# -NoPhone: nie instaluje na telefonie, żeby właściciel sprawdził aktualizację z samej Orki.
param([int]$Build, [switch]$NoPhone)

$ErrorActionPreference = 'Stop'
$repo = 'tomaszklin/orca'
$buildFile = Join-Path $PSScriptRoot 'build-number.txt'
if (-not $Build) { $Build = [int](Get-Content $buildFile) }
$apk = Get-ChildItem (Join-Path $PSScriptRoot 'dist') -Filter "orca-voice-*-b$Build.apk" | Select-Object -First 1
if (-not $apk) { throw "Brak APK buildu $Build w voice\dist - najpierw voice\build-apk.ps1." }

function Invoke-Checked([string]$Exe, [string[]]$Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE) { throw "$Exe nie powiódł się (kod $LASTEXITCODE)" }
}

$tag = "voice-b$Build"
if (-not (git -C $PSScriptRoot tag --list $tag)) { Invoke-Checked git @('-C', $PSScriptRoot, 'tag', $tag, 'HEAD') }
Invoke-Checked git @('-C', $PSScriptRoot, 'push', "https://github.com/$repo.git", 'refs/heads/voice:refs/heads/voice', "refs/tags/$tag")

$version = ($apk.BaseName -replace '^orca-voice-', '') -replace "-b$Build$", ''
$index = [ordered]@{ build = $Build; version = $version; file = $apk.Name; date = (Get-Date -Format 'yyyy-MM-dd') }
$tmp = New-Item -ItemType Directory -Force (Join-Path ([IO.Path]::GetTempPath()) "orca-voice-release-$Build")
$local = Join-Path $tmp 'version.json'
$index | ConvertTo-Json -Compress | Set-Content $local -Encoding utf8NoBOM

# Poprzednie wydanie: najwyższy znacznik niższy od tego buildu.
$previousBuild = git -C $PSScriptRoot tag --list 'voice-b*' |
    ForEach-Object { if ($_ -match '^voice-b(\d+)$' -and [int]$Matches[1] -lt $Build) { [int]$Matches[1] } } |
    Sort-Object -Descending | Select-Object -First 1
$previous = if ($previousBuild) { "voice-b$previousBuild" } else { $null }

# Co nowego: wpisy z RELEASE-NOTES.md (dopisuje je release.ps1) od poprzedniego wydania, np. 134 i 135.
$entries = @{}
$notesFile = Join-Path $PSScriptRoot 'RELEASE-NOTES.md'
if (Test-Path $notesFile) {
    $current = $null
    foreach ($line in Get-Content $notesFile -Encoding utf8) {
        if ($line -match '^## Build (\d+)\b') { $current = [int]$Matches[1]; $entries[$current] = @(); continue }
        if ($line -match '^#') { $current = $null; continue }
        if ($null -ne $current -and $line.Trim()) { $entries[$current] += $line.TrimEnd() }
    }
}
$from = $previousBuild ?? ($Build - 1)
$noted = @($entries.Keys | Where-Object { $_ -gt $from -and $_ -le $Build } | Sort-Object -Descending)
if ($noted) {
    $changeList = (@($noted | ForEach-Object {
        $lines = $entries[$_] -join "`n"
        if ($noted.Count -gt 1) { "**Build $_**`n$lines" } else { $lines }
    })) -join "`n`n"
    $language = ' (in Polish)'
} else {
    # Bez wpisu (wydanie z pominięciem release.ps1): tematy commitów, bez commitów samego numeru buildu.
    Write-Warning "Brak wpisu buildu $Build w voice\RELEASE-NOTES.md, w wydaniu idą tematy commitów."
    $changes = @()
    if ($previous) {
        $changes = @(git -C $PSScriptRoot log --no-merges --format=%s "$previous..$tag" |
            Where-Object { $_ -notmatch '^Orca( Voice)?: build \d+$' })
    }
    $changeList = if ($changes) { ($changes | ForEach-Object { "- $_" }) -join "`n" } else { '- (no code changes)' }
    $language = ''
}

$notes = @"
Android build $Build of an unofficial fork of [Orca](https://github.com/stablyai/orca) Mobile. It reads agent replies aloud and adds a car app, watch and button remotes and a voice router. Not affiliated with the Orca team.

Install: open this page on the phone, download **$($apk.Name)** and open it. It installs over the official Orca Mobile app and keeps its pairing. Later builds arrive in the app (Settings → Check for updates).

What's new since $previous$language`:

$changeList

All builds: [voice/RELEASE-NOTES.md](https://github.com/$repo/blob/voice/voice/RELEASE-NOTES.md). Details: [voice/README.md](https://github.com/$repo/blob/voice/voice/README.md). Both in Polish.
"@

Write-Host "Wydanie $tag na github.com/$repo..."
Invoke-Checked gh @('release', 'create', $tag, $apk.FullName, $local, '--repo', $repo,
    '--title', "Orca fork build $Build", '--notes', $notes, '--latest')
Remove-Item -Recurse $tmp
Write-Host "Gotowe: https://github.com/$repo/releases/tag/$tag"

# Od razu na telefon, gdy jest w sieci (prośba właściciela, 2026-11-29).
$phone = if ($NoPhone) { 'TELEFON: nie instalowano (-NoPhone), aktualizacja z samej Orki' } else { & (Join-Path $PSScriptRoot 'install-phone.ps1') -Build $Build 6>&1 | Out-String }
Write-Host $phone.Trim()

# Podsumowanie dla właściciela: numer, czy zainstalowany, co nowego (z RELEASE-NOTES.md).
Write-Host ""
Write-Host "=== WYDANIE ==="
Write-Host "Wersja: $Build ($version)"
Write-Host (($phone -split "`n" | Where-Object { $_ -match '^TELEFON:' } | Select-Object -Last 1) ?? 'TELEFON: ?')
Write-Host "Zmiany od $previous`:"
Write-Host $changeList
