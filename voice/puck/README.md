# Puck.js jako przycisk Orki (od buildu 94, 2026-11-28)

Puck.js (przycisk Bluetooth z Espruino) służy do mówienia do agenta w biegu. Zegarek Garmin pokazuje
i przełącza sesje, a Puck odpowiada na sesję wybraną na zegarku. Bez zegarka Puck odpowiada na sesję,
która ostatnio odpisała.

## Gesty

- **Trzymanie:** długi sygnał, potem nagranie, jak z zegarka. Pucka możesz puścić. Nagranie kończy
  kolejne naciśnięcie: krótki podwójny sygnał, odpowiedź idzie do sesji i Orka czyta ją na głos
  („Wysłałem do …”).
- **Trzymanie 3 sekundy** (od buildu 114): to samo, ale nagranie idzie do rozdzielacza, bez względu
  na wybraną sesję. Po 3 sekundach od naciśnięcia grają trzy szybkie rosnące nuty, wtedy można
  puścić. Telefon liczy czas sam, od naciśnięcia (gest 7), a puszczenie przed 3 sekundami (gest 4)
  zostawia wybraną sesję, więc działa to też ze starszym programem Pucka.
- **Czasy (2026-11-30):** naciśnięcie do 0,4 s to kliknięcie, od 0,7 s trzymanie, a pomiędzy nic
  się nie dzieje.
- **Jedno naciśnięcie:** zatrzymuje czytanie albo czyta ostatnią odpowiedź wybranej sesji.
  Podczas czytania każde krótkie naciśnięcie (jedno, dwa, trzy) tylko zatrzymuje czytanie.
- **Dwa naciśnięcia:** następna sesja. Orka mówi jej nazwę, a zegarek też ją wybiera.
- **Trzy naciśnięcia:** poprzednia sesja.
- **Krótko, potem długo:** Orka mówi, która sesja jest wybrana.
- **Diody są wyłączone** (2026-11-29, dla baterii): `LEDS` w `orca-puck.js` i `BLINK_ON_REPLY` w
  `PuckRemote.kt` włączają je z powrotem, z zielonym mruganiem, gdy agent odpisał.

## Jak to działa

- Puck niczego nie paruje. Każdy gest wpisuje na 3 sekundy do swojego ogłoszenia Bluetooth
  (identyfikator Espruino 0x0590, „OR”, gest, licznik). Orka na telefonie stale tego szuka
  (`PuckRemote.kt`), także przy wygaszonym ekranie. Dzięki temu naciśnięcie trafia do Orki,
  a nie do aplikacji, która ostatnio grała.
- Do mrugania Orka łączy się z Puckiem na chwilę i wywołuje `orcaReplied()` przez konsolę
  Espruino (Nordic UART). W tym czasie Puck nie ogłasza gestów, więc naciśnięcie może przepaść.
- Orka prosi raz o zgodę „Urządzenia w pobliżu”. Bez niej i bez włączonego Bluetootha Puck nie działa.
- Dziennik: ten sam plik co zegarek, `garmin-remote.log`, wiersze `Puck: …`.

## Wgranie programu na Pucka

1. W Chrome na komputerze otwórz https://www.espruino.com/ide i połącz się z Puckiem.
2. Wklej `orca-puck.js` w prawą część okna.
3. Wyślij go przyciskiem wysyłania.
4. W lewej części okna wpisz `save()` i Enter. Program zostaje po wyjęciu baterii.
