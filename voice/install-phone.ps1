# Instaluje build forka na telefonie właściciela, jeśli telefon jest osiągalny przez adb (kabel albo
# debugowanie przez Wi-Fi w sieci lokalnej). Wywoływany na końcu publish-github.ps1 (prośba właściciela,
# 2026-11-29: każde wydanie ma się samo zainstalować, gdy telefon jest w sieci).
# Użycie:  pwsh -File voice\install-phone.ps1            (ostatni zbudowany build)
#          pwsh -File voice\install-phone.ps1 -Build 127
#
# Przez UnknownAuto, nie przez `adb install`. Pełny ekran Orki w aucie wymaga instalacji zrobionej przez
# systemowy instalator (initiatingPackageName=com.google.android.packageinstaller). `adb install`, także z
# `-i com.android.vending`, zostawia jako inicjatora powłokę. Android Auto odrzuca wtedy pełny ekran
# ("failed all other checks") i pokazuje Orkę jako komunikator (build 128, 2026-11-29). Skrypt wysyła więc
# APK do UnknownAuto i czeka, aż właściciel naciśnie tam Install, a potem Aktualizuj. Bez UnknownAuto
# na telefonie zostaje `adb install -r -i com.android.vending`. Wypisuje na końcu jedną linię "TELEFON: ...".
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
    # Tak, jak właściciel chce to przeczytać (2026-11-29).
    Write-Host "TELEFON: Nie zainstalowana. Zainstaluj w aplikacji."
    exit 0
}

# Ten sam telefon bywa na liście dwa razy (kabel i Wi-Fi); wystarczy pierwszy.
$device = $devices[0]

function Get-PackageInfo { adb -s $device shell dumpsys package $package 2>$null | Out-String }
function Get-Field($info, $field) { if ($info -match "$field=(\S+)") { $Matches[1] } else { '?' } }

$unknownAuto = (adb -s $device shell pm path com.mag.unknownauto 2>$null | Out-String) -match 'package:'
if ($unknownAuto) {
    # UnknownAuto czyta APK z tej ścieżki (--es apk) i podaje je systemowemu instalatorowi.
    $pending = '/sdcard/Android/data/com.mag.unknownauto/files/pending.apk'
    # Czekamy na nową instalację, także gdy ten sam build już jest na telefonie.
    $updatedBefore = if ((Get-PackageInfo) -match 'lastUpdateTime=(\S+ \S+)') { $Matches[1] } else { '' }
    Write-Host "Wysyłam build $Build do UnknownAuto na $device..."
    adb -s $device shell mkdir -p /sdcard/Android/data/com.mag.unknownauto/files 2>$null | Out-Null
    $pushed = adb -s $device push $apk.FullName $pending 2>&1 | Out-String
    if ($pushed -notmatch 'pushed') {
        Write-Host $pushed
        Write-Host "TELEFON: nie zainstalowano, nie udało się wysłać APK do UnknownAuto"
        exit 0
    }
    # Zamknięty najpierw, bo otwarte okno UnknownAuto nie bierze nowego pliku.
    adb -s $device shell am force-stop com.mag.unknownauto 2>$null | Out-Null
    adb -s $device shell am start -n com.mag.unknownauto/.InstallActivity --es apk $pending 2>$null | Out-Null
    Write-Host "Czekam do 2 minut, aż właściciel naciśnie Install w UnknownAuto i Aktualizuj..."
    $deadline = (Get-Date).AddMinutes(2)
    do {
        Start-Sleep -Seconds 5
        $info = Get-PackageInfo
        $updated = if ($info -match 'lastUpdateTime=(\S+ \S+)') { $Matches[1] } else { '' }
        $done = $updated -ne $updatedBefore -and (Get-Field $info 'versionName') -match "voice\.$Build$"
    } until ($done -or (Get-Date) -gt $deadline)
} else {
    Write-Host "Instaluję build $Build na $device (bez UnknownAuto: pełny ekran w aucie nie zadziała)..."
    $out = adb -s $device install -r -i com.android.vending $apk.FullName 2>&1 | Out-String
    if ($out -notmatch 'Success') {
        Write-Host $out
        Write-Host "TELEFON: nie zainstalowano, adb install się nie udał"
        exit 0
    }
    $info = Get-PackageInfo
}

$name = Get-Field $info 'versionName'
$installer = Get-Field $info 'installerPackageName'
$initiator = Get-Field $info 'initiatingPackageName'
if ($unknownAuto -and -not $done) {
    Write-Host "TELEFON: build $Build czeka w UnknownAuto, trzeba nacisnąć Install i Aktualizuj"
} elseif ($name -notmatch "voice\.$Build$") {
    Write-Host "TELEFON: zainstalowano, ale telefon pokazuje wersję $name zamiast buildu $Build"
} elseif ($installer -ne 'com.android.vending') {
    Write-Host "TELEFON: zainstalowano ($name), ale bez znaku Google Play (instalator $installer), Android Auto schowa Orkę"
} else {
    # Instalacja zamyka Orkę; otwarta od nowa, żeby czytanie i piloty działały dalej.
    adb -s $device shell monkey -p $package -c android.intent.category.LAUNCHER 1 2>$null | Out-Null
    if ($initiator -eq 'com.google.android.packageinstaller') {
        Write-Host "TELEFON: zainstalowano ($name), Orka uruchomiona"
    } else {
        Write-Host "TELEFON: zainstalowano ($name), Orka uruchomiona, ale pełny ekran w aucie nie zadziała (instalacja przez $initiator)"
    }
}
