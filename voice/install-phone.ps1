# Instaluje build forka na telefonie właściciela, jeśli telefon jest osiągalny przez adb (kabel albo
# debugowanie przez Wi-Fi w sieci lokalnej). Wywoływany na końcu publish-github.ps1 (prośba właściciela,
# 2026-11-29: każde wydanie ma się samo zainstalować, gdy telefon jest w sieci).
# Użycie:  pwsh -File voice\install-phone.ps1            (ostatni zbudowany build)
#          pwsh -File voice\install-phone.ps1 -Build 127
#
# Zawsze `adb install -r -i com.android.vending`: zwykłe `adb install` kasuje znak instalatora Google Play
# i Android Auto chowa wtedy ekrany Orki (AGENTS.md). Wypisuje na końcu jedną linię "TELEFON: ...".
param([int]$Build)

$ErrorActionPreference = 'Stop'
$package = 'com.stably.orca.mobile'
$buildFile = Join-Path $PSScriptRoot 'build-number.txt'
if (-not $Build) { $Build = [int](Get-Content $buildFile) }
$apk = Get-ChildItem (Join-Path $PSScriptRoot 'dist') -Filter "orca-voice-*-b$Build.apk" | Select-Object -First 1
if (-not $apk) { throw "Brak APK buildu $Build w voice\dist." }

function Get-ReadyDevices {
    adb devices 2>$null | Select-Object -Skip 1 | Where-Object { $_ -match '\tdevice$' } | ForEach-Object { ($_ -split "`t")[0] }
}

if (-not (Get-Command adb -ErrorAction SilentlyContinue)) {
    Write-Host "TELEFON: nie zainstalowano, brak adb na tym komputerze"
    exit 0
}

$devices = @(Get-ReadyDevices)
if (-not $devices) {
    # Debugowanie przez Wi-Fi: sparowany telefon ogłasza się w sieci (mDNS) z portem, który zmienia się
    # po każdym włączeniu. adb zwykle łączy się sam; gdy nie, łączymy się z adresem z ogłoszenia.
    $services = adb mdns services 2>$null | Where-Object { $_ -match '_adb-tls-connect\._tcp' }
    foreach ($line in $services) {
        if ($line -match '(\d{1,3}(\.\d{1,3}){3}:\d+)') { adb connect $Matches[1] 2>$null | Out-Null }
    }
    Start-Sleep -Seconds 2
    $devices = @(Get-ReadyDevices)
}
if (-not $devices) {
    Write-Host "TELEFON: nie zainstalowano, telefonu nie ma w sieci (debugowanie przez Wi-Fi wyłączone albo inna sieć)"
    exit 0
}

# Ten sam telefon bywa na liście dwa razy (kabel i Wi-Fi); wystarczy pierwszy.
$device = $devices[0]
Write-Host "Instaluję build $Build na $device..."
$out = adb -s $device install -r -i com.android.vending $apk.FullName 2>&1 | Out-String
if ($out -notmatch 'Success') {
    Write-Host $out
    Write-Host "TELEFON: nie zainstalowano, adb install się nie udał"
    exit 0
}
$info = adb -s $device shell dumpsys package $package 2>$null | Out-String
$name = if ($info -match 'versionName=(\S+)') { $Matches[1] } else { '?' }
$installer = if ($info -match 'installerPackageName=(\S+)') { $Matches[1] } else { '?' }
if ($name -notmatch "voice\.$Build$") {
    Write-Host "TELEFON: zainstalowano, ale telefon pokazuje wersję $name zamiast buildu $Build"
} elseif ($installer -ne 'com.android.vending') {
    Write-Host "TELEFON: zainstalowano ($name), ale bez znaku Google Play (instalator $installer), Android Auto może schować Orkę"
} else {
    # Instalacja zamyka Orkę; otwarta od nowa, żeby czytanie i piloty działały dalej.
    adb -s $device shell monkey -p $package -c android.intent.category.LAUNCHER 1 2>$null | Out-Null
    Write-Host "TELEFON: zainstalowano ($name), Orka uruchomiona"
}
