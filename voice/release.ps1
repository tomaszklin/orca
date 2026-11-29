# Nowy build od początku do końca (prośba właściciela, 2026-11-30): buduje APK (build-apk.ps1), dopisuje
# notatki wydania na górę voice\RELEASE-NOTES.md, commituje numer buildu razem z notatkami, wystawia wydanie
# na GitHubie i instaluje je na telefonie (publish-github.ps1, a on install-phone.ps1). Bez notatek nie ma
# buildu. Notatki: zwięźle, po polsku, to, co widać na telefonie, jeden punkt na zmianę.
#
# Użycie:  pwsh -File voice\release.ps1 -Notes 'Pierwsza zmiana.' 'Druga zmiana.'
#          -NoPhone     wydanie bez instalacji z komputera (aktualizacja z samej Orki)
#          -NoPublish   tylko build, notatki i commit; wydanie później: publish-github.ps1 -Build <N>
#          -Trailer     dopisek do commitu buildu, np. 'Co-Authored-By: ...'
# Każdy punkt to osobny argument po -Notes. W samym PowerShellu działa też -Notes 'a', 'b'.
#
# Najpierw commit zmian. Skrypt nie rusza, gdy w drzewie są niezacommitowane zmiany (APK byłby z czegoś
# innego niż wydany commit) albo gdy trwa inny build (sesje mają wspólne drzewo robocze, zob. AGENTS.md).
[CmdletBinding(PositionalBinding = $false)]
param(
    [Parameter(Mandatory)][string[]]$Notes,
    [switch]$NoPhone,
    [switch]$NoPublish,
    [string]$Trailer,
    # Why: pwsh -File nie składa tablic, więc kolejne punkty po -Notes przychodzą jako reszta argumentów.
    [Parameter(ValueFromRemainingArguments)][string[]]$MoreNotes
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$buildFile = Join-Path $PSScriptRoot 'build-number.txt'
$notesFile = Join-Path $PSScriptRoot 'RELEASE-NOTES.md'

function Invoke-Checked([string]$Exe, [string[]]$Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE) { throw "$Exe nie powiódł się (kod $LASTEXITCODE)" }
}

# Punkt listy zawinięty do 100 znaków, jak reszta pliku.
function Format-Point([string]$Point) {
    $lines = @()
    $line = '-'
    foreach ($word in $Point -split '\s+') {
        if ($line.Length + 1 + $word.Length -gt 100 -and $line.Trim() -ne '-') {
            $lines += $line
            $line = ' '
        }
        $line += " $word"
    }
    ($lines + $line) -join "`n"
}

$points = @(@($Notes) + @($MoreNotes) | ForEach-Object { ($_ -replace '^\s*[-*]\s+', '').Trim().TrimEnd(',').Trim() } |
    Where-Object { $_ })
if (-not $points) { throw "Brak notatek wydania: -Notes 'Co się zmieniło.'" }

$dirty = @(git -C $root status --porcelain)
if ($dirty) { throw "Najpierw commit, w drzewie są zmiany:`n$($dirty -join "`n")" }

# Procesy nad tym skryptem (np. pwsh, który go wywołał) też mają release.ps1 w poleceniu.
$ancestors = @()
$id = $PID
while ($id -and $ancestors -notcontains $id) {
    $ancestors += $id
    $id = (Get-CimInstance Win32_Process -Filter "ProcessId=$id").ParentProcessId
}
$other = @(Get-CimInstance Win32_Process -Filter "Name='pwsh.exe' OR Name='powershell.exe'" |
    Where-Object { $ancestors -notcontains $_.ProcessId -and $_.CommandLine -match 'build-apk\.ps1|release\.ps1' })
if ($other) { throw "Trwa inny build (proces $($other[0].ProcessId)): $($other[0].CommandLine)" }

$before = [int](Get-Content $buildFile)
& (Join-Path $PSScriptRoot 'build-apk.ps1')
$build = [int](Get-Content $buildFile)
if ($build -le $before) { throw "build-apk.ps1 nie podbił numeru buildu ($before)." }

$text = if (Test-Path $notesFile) { [IO.File]::ReadAllText($notesFile) -replace "`r`n", "`n" } else { "# Release notes`n" }
if ($text -match "(?m)^## Build $build \(") { throw "RELEASE-NOTES.md ma już wpis buildu $build." }
$entry = "## Build $build ($(Get-Date -Format 'yyyy-MM-dd'))`n`n" + (($points | ForEach-Object { Format-Point $_ }) -join "`n") + "`n`n"
$first = [regex]::Match($text, '(?m)^## ')
$text = if ($first.Success) { $text.Insert($first.Index, $entry) } else { $text.TrimEnd() + "`n`n" + $entry }
[IO.File]::WriteAllText($notesFile, $text.TrimEnd() + "`n", [Text.UTF8Encoding]::new($false))

Invoke-Checked git @('-C', $root, 'add', '--', $buildFile, $notesFile)
$message = @('-m', "Orca Voice: build $build")
if ($Trailer) { $message += @('-m', $Trailer) }
Invoke-Checked git (@('-C', $root, 'commit', '-q') + $message)
Write-Host "Build $build zacommitowany z notatkami."

if ($NoPublish) {
    Write-Host "Bez wydania (-NoPublish). Wydanie: pwsh -File voice\publish-github.ps1 -Build $build"
    return
}
$publish = @{ Build = $build }
if ($NoPhone) { $publish.NoPhone = $true }
& (Join-Path $PSScriptRoot 'publish-github.ps1') @publish
