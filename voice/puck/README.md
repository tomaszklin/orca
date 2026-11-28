# Puck.js jako przycisk Orki (od buildu 94, 2026-11-28)

Puck.js (przycisk Bluetooth z Espruino) służy do mówienia do agenta w biegu. Zegarek Garmin pokazuje
i przełącza sesje, a Puck odpowiada na sesję wybraną na zegarku. Bez zegarka Puck odpowiada na sesję,
która ostatnio odpisała.

## Gesty

- **Trzymanie:** Orka mówi „<sesja>, słucham”, potem nagrywa. Po puszczeniu odpowiedź idzie do sesji
  i Orka czyta ją na głos („Wysłałem do …”). Gdy Pucka puścisz przed „słucham”, nagranie kończy się
  na pauzie w mowie, tak jak z zegarka. Podczas trzymania świeci niebieska dioda.
- **Jedno naciśnięcie:** zatrzymuje czytanie albo czyta ostatnią odpowiedź wybranej sesji.
- **Dwa naciśnięcia:** następna sesja. Orka mówi jej nazwę, a zegarek też ją wybiera.
- **Trzy naciśnięcia:** poprzednia sesja.
- **Krótko, potem długo:** Orka mówi, która sesja jest wybrana.
- **Zielone mruganie:** agent odpisał. Dioda mruga co 3 sekundy do naciśnięcia (najwyżej 10 minut).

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
