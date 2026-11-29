# Jak części forka ze sobą rozmawiają

Stan z 2026-11-29 (build 134, trzeci krok przebudowy). Fork zmienia tylko aplikację na telefon, a na komputerze działa
oficjalna Orka. Historia zmian, z powodami decyzji, jest w [README.md](README.md). Szczegóły zegarka
są w [garmin/README.md](garmin/README.md), a Pucka w [puck/README.md](puck/README.md).

## Warstwy

1. **Urządzenia**: zegarek Garmin z aplikacją Orca Remote, Puck.js, słuchawki Shokz, Android Auto
   i ekran telefonu.
2. **Część natywna aplikacji** (Kotlin, moduł `mobile/modules/orca-voice-background`). Każde
   urządzenie ma tu swój sterownik, a obok są części wspólne.
3. **Część JS aplikacji** (React Native, `mobile/src/speech`): lista sesji, czytnik, wysyłanie
   odpowiedzi i router. Tylko ta część rozmawia z komputerem.
4. **Komputer**: Orca desktop. Sesje agentów i czat routera (projekt SessionRouter) to zwykłe czaty
   Orki.

Linia przerywana na diagramie to wywołanie innej części wprost, po nazwie. Te miejsca trzeba
rozplątać, zanim dojdą kolejne piloty (zob. „Gdzie części gadają wprost”).

```mermaid
flowchart TB
  subgraph DEV["Urządzenia"]
    direction LR
    W["Zegarek Garmin<br/>Orca Remote"]
    P["Puck.js"]
    H["Słuchawki Shokz"]
    A["Android Auto"]
    T["Ekran telefonu"]
  end

  subgraph NAT["Telefon: część natywna (Kotlin)"]
    subgraph ADP["Sterowniki urządzeń"]
      direction LR
      GR["GarminRemote"]
      PR["PuckRemote"]
      HV["HeadsetVoice<br/>ReplyCall"]
      MS["ReadAloudMediaSession<br/>przyciski mediów"]
      CAR["Ekrany auta<br/>OrcaCarApp, CarMediaBrowser,<br/>CarReplyScreen, CarReplyNotification"]
    end
    subgraph CORE["Części wspólne"]
      direction LR
      HUB["RemoteHub<br/>polecenia, wybrana sesja,<br/>dziennik, tryb testu"]
      VOICE["PhoneVoiceTest<br/>nagranie odpowiedzi"]
      CTL["ReadAloudControls<br/>polecenia czytnika"]
      CD["CarData<br/>lista sesji i prośby do JS"]
      LOG["RemoteVoice<br/>własny głos pilotów"]
      TTS["ReadAloudSpeech,<br/>ReadAloudService"]
    end
    BR["OrcaVoiceBackgroundModule<br/>most do JS"]
  end

  subgraph JS["Telefon: część JS (React Native)"]
    direction LR
    AG["car-agents<br/>lista sesji i prośby"]
    RD["czytnik<br/>reply-speaker, reader-controls"]
    AU["czytanie automatyczne"]
    RP["car-replies<br/>wysyłanie"]
    RT["voice-router"]
  end

  subgraph PC["Komputer: Orca desktop"]
    direction LR
    HOST["host Orki, RPC"]
    S["sesje agentów"]
    SR["czat SessionRouter"]
  end

  W <-->|Connect IQ| GR
  P -->|reklama BLE| PR
  H -->|przyciski| MS
  H -->|przytrzymanie 2 s| HV
  A --> CAR
  T -->|przycisk Read, ustawienia| RD

  GR --> HUB
  PR --> HUB
  HV --> HUB
  HUB --> VOICE
  HUB --> CTL
  HUB --> CD
  HUB --> LOG
  MS --> CTL
  CAR --> CTL
  VOICE --> CD
  CAR --> CD
  VOICE -->|dziennik, głos| HUB

  CD -->|zmiana sesji| HUB
  HUB -->|zdarzenie| GR
  HUB -->|zdarzenie| PR
  HUB -->|zdarzenie| CAR
  VOICE -.->|woła wprost| HV

  CTL --> BR
  CD <--> BR
  TTS <--> BR
  BR <--> AG
  BR <--> RD
  AG --> RP
  AG --> RT
  RT --> RP
  AU --> RD
  AG <-->|RPC| HOST
  AU <-->|RPC| HOST
  RP -->|RPC| HOST
  HOST --- S
  HOST --- SR
```

## Przykład: odpowiedź głosem z Pucka

Zegarek i słuchawki idą tą samą drogą od kroku 2. Auto nagrywa własnym mikrofonem (`CarVoiceInput`)
i też woła `CarData.reply`.

```mermaid
sequenceDiagram
  autonumber
  participant P as Puck.js
  participant PR as PuckRemote
  participant V as PhoneVoiceTest
  participant CD as CarData
  participant AG as car-agents (JS)
  participant RP as voice-router lub car-replies
  participant O as Orca na komputerze
  P->>PR: przytrzymanie, w reklamie BLE
  PR->>V: listen(wybrana sesja z RemoteSelection)
  V->>V: sygnał, nagranie przez mikrofon słuchawek, rozpoznawanie mowy
  P->>PR: następne naciśnięcie
  PR->>V: stop
  V->>CD: reply(sesja, tekst)
  CD->>AG: zdarzenie onCarReply
  AG->>RP: router? routeFromVoice, inaczej replyFromCar
  RP->>O: RPC: wiadomość do czatu sesji
  O-->>RP: przyjęta
  RP-->>CD: carReplyResult
  CD-->>V: wynik
  V->>V: GarminRemote.say: Wysłałem do …
```

Router działa w kroku 8. Telefon wysyła do czatu SessionRouter listę sesji i słowa właściciela,
czyta z czatu jego decyzję w JSON i dopiero wtedy wysyła słowa do wybranej sesji.

## Czytanie na głos

- **Skąd wiadomości**: JS pyta komputer o `worktree.ps`, co 3 s przy otwartej aplikacji albo co
  15 s w tle. W tle tempo wyznacza `onTick` z usługi `ReadAloudService`. Czaty Orki przychodzą też
  strumieniem `nativeChat.subscribe` (`use-auto-read-replies`, `chat-message-feeds`).
- **Kolejka i mowa**: `reply-speaker` układa kolejkę, a `tts-engine` przez most woła
  `ReadAloudSpeech`, czyli syntezator Androida z fokusem audio. Przycisk Read na stronie czatu idzie
  przez czasownik mostka `native.speech.control`.
- **Stan czytnika** wraca przez `setReaderState` do powiadomienia (`ReadAloudService`), do
  przycisków słuchawek (`ReadAloudMediaSession`) i do auta (`CarData.setReader`).
- **Czyja tura**: odpowiedź w turze, której nie zaczęła wiadomość właściciela (wiadomość innej
  sesji, koniec zadania w tle), nie jest czytana (`structured-turn-opener.ts`, od buildu 128).
- **Przyciski** ze wszystkich miejsc idą jedną drogą: `ReadAloudControls.send(polecenie, skąd)`,
  potem zdarzenie `onReaderControl`, potem `reader-controls` w JS.

## Co już jest wspólnym interfejsem

- `ReadAloudControls.send`: jedno wejście poleceń czytnika dla powiadomienia, słuchawek, auta i
  Pucka.
- `CarData.reply`, `read` i `newSession`: jedna droga próśb do JS. JS odpowiada przez
  `carReplyResult` i `carNewSessionResult`.
- Z komputerem rozmawia tylko JS (RPC). Część natywna nie zna komputera.
- Router to zwykła sesja na liście (`withRouters`), więc każdy pilot może do niego mówić.
- Jeden dziennik i tryb testu dla pilotów (`RemoteHub`, ekran „Remote controls” w ustawieniach).

## Gdzie części gadają wprost

1. `CarData` ma w nazwie auto, a jest magazynem sesji dla wszystkich: zegarek, Puck, słuchawki i
   nagranie odpowiedzi czytają `CarData.sessions`.
2. `CarData.set` wołał trzy piloty po nazwie: `PuckRemote.agentReplied()` (dioda),
   `GarminRemote.sessionsChanged()` i `CarMediaBrowser.refresh()`. Od buildu 134 ogłasza zmianę
   przez `RemoteHub.publish`, a zegarek, Puck i odtwarzacz w aucie same jej słuchają
   (`RemoteHub.subscribe`).
3. Wspólne nagranie odpowiedzi to `PhoneVoiceTest` („Test” zostało w nazwie z prototypu). Woła
   wprost `ReplyCall`, czyli część słuchawek. Od buildu 131 zegarek, Puck i słuchawki nie wołają
   go same, tylko przez `RemoteHub`.
4. Wspólny dziennik i mówienie do właściciela były w module zegarka. Od buildu 133 są w rdzeniu:
   `RemoteHub.log` i `RemoteHub.say` (własny głos w `RemoteVoice.kt`).
5. Wybrana sesja była w pliku Pucka i miała limit zegarka. Od buildu 133 to `RemoteHub.selected`, z
   limitem `RemoteHub.MAX_SESSIONS`.
6. Puck wołał zegarek wprost: `GarminRemote.showSelected`, `say` i `note`. Od buildu 133 nie woła
   go wcale. Od buildu 134 rdzeń ogłasza wybór (`SelectionMoved`), a zegarek go słucha.
7. Zdarzenia i funkcje mostu mają nazwy od auta (`onCarReply`, `carReplyResult`, `setCarData`),
   choć korzysta z nich każdy pilot.
8. Każdy pilot ma gesty zaszyte w kodzie: Puck ma przytrzymanie i 1–3 naciśnięcia, zegarek ma
   następny, poprzedni i pauzę. Nie ma wspólnej listy poleceń.

## Po przebudowie (propozycja)

Jeszcze niezrobione. Cel: nowy pilot to jeden nowy plik, a inne pliki zostają bez zmian.

Pośrodku jest jeden rdzeń pilotów (`RemoteHub`). Każdy pilot rozmawia tylko z nim:

- **Polecenia** (`RemoteCommand`) mają jedną listę dla wszystkich pilotów: czytaj ostatnią, stop,
  pauza i wznowienie, następna i poprzednia wiadomość, następna i poprzednia sesja, powiedz, która
  sesja jest wybrana, nagraj odpowiedź (do wybranej sesji albo do routera), zakończ i wyślij, nowa
  sesja. Pilot wysyła je przez `RemoteHub.command(polecenie, skąd)`.
- **Stan** (`RemoteState`) zawiera listę sesji, wybraną sesję, stan czytnika, nagrywanie, wynik
  ostatniej odpowiedzi i chwilę, gdy agent odpisał. Pilot, który coś pokazuje (zegarek, dioda Pucka,
  auto), zapisuje się jako słuchacz. Rdzeń nie zna pilotów po nazwie.
- **Usługi** rdzenia to mówienie do właściciela, dźwięki, jeden dziennik i tryb testu.
- **Pilot to adapter**: zamienia swoje gesty na polecenia i pokazuje stan po swojemu. Żaden pilot
  nie woła innego pilota.

Linia ciągła na diagramie to polecenie albo prośba. Linia przerywana to słuchanie stanu.

```mermaid
flowchart TB
  subgraph DEV["Urządzenia"]
    direction LR
    W["Zegarek Garmin"]
    P["Puck.js"]
    H["Słuchawki"]
    A["Android Auto"]
    N["Nowy pilot"]
  end

  subgraph ADP["Adaptery: każdy pilot to jeden plik"]
    direction LR
    GA["GarminRemote"]
    PA["PuckRemote"]
    HA["HeadsetRemote"]
    CA["CarRemote<br/>ekrany i odtwarzacz auta"]
    NA["NowyRemote"]
  end

  subgraph HUB["Rdzeń pilotów: RemoteHub"]
    direction LR
    CMD["command(polecenie, skąd)<br/>jedna lista RemoteCommand"]
    ST["RemoteState<br/>sesje, wybrana sesja, czytnik,<br/>nagrywanie, ostatni wynik"]
    SVC["usługi: mówienie, dźwięki,<br/>dziennik, tryb testu"]
    VR["VoiceReply<br/>nagranie odpowiedzi"]
    SH["SessionHub<br/>lista sesji i prośby do JS"]
  end

  BR["most do JS<br/>zdarzenia onRemote*"]

  subgraph JS["Telefon: część JS"]
    direction LR
    LIST["remote-sessions<br/>lista sesji"]
    RD["czytnik"]
    RP["wysyłanie odpowiedzi"]
    RT["voice-router"]
  end

  subgraph PC["Komputer: Orca desktop"]
    HOST["host Orki, RPC"]
  end

  W <-->|Connect IQ| GA
  P -->|reklama BLE| PA
  H -->|przyciski i przytrzymanie| HA
  A --> CA
  N --> NA

  GA --> CMD
  PA --> CMD
  HA --> CMD
  CA --> CMD
  NA --> CMD

  ST -.->|słucha| GA
  ST -.->|słucha| PA
  ST -.->|słucha| CA
  ST -.->|słucha| NA

  CMD --> VR
  CMD --> SH
  CMD --> SVC
  CMD -->|polecenia czytnika| BR
  VR --> SH
  SH --> ST
  SH <--> BR
  BR <--> LIST
  BR <--> RD
  LIST --> RP
  LIST --> RT
  RT --> RP
  LIST <-->|RPC| HOST
  RP -->|RPC| HOST
```

Tak wyglądałaby odpowiedź głosem z Pucka. Zegarek, słuchawki i nowy pilot różnią się tylko pierwszym
krokiem.

```mermaid
sequenceDiagram
  autonumber
  participant P as Puck.js
  participant PA as PuckRemote
  participant HUB as RemoteHub
  participant VR as VoiceReply
  participant SH as SessionHub
  participant JS as JS: odpowiedzi i router
  participant O as Orca na komputerze
  P->>PA: przytrzymanie
  PA->>HUB: command(RecordReply, Puck)
  HUB->>VR: nagraj do wybranej sesji
  P->>PA: następne naciśnięcie
  PA->>HUB: command(FinishReply, Puck)
  HUB->>VR: zakończ
  VR->>SH: reply(sesja, tekst)
  SH->>JS: zdarzenie onRemoteReply
  JS->>O: RPC: wiadomość do czatu sesji
  O-->>JS: przyjęta
  JS-->>SH: wynik
  SH-->>HUB: nowy stan: ostatni wynik
  HUB->>HUB: usługa mówienia: Wysłałem do …
  HUB-->>PA: nowy stan, dioda zapali się, gdy agent odpisze
```

### Interfejs (szkic w Kotlinie)

```kotlin
sealed interface RemoteCommand {
  data object ReadLast : RemoteCommand
  data object StopReading : RemoteCommand
  data object PauseOrResume : RemoteCommand
  data class Message(val by: Int) : RemoteCommand  // +1 następna, -1 poprzednia
  data class Select(val by: Int) : RemoteCommand   // następna albo poprzednia sesja
  data object SaySelected : RemoteCommand
  data class RecordReply(val toRouter: Boolean) : RemoteCommand
  data object FinishReply : RemoteCommand
  data class NewSession(val hostId: String, val project: String) : RemoteCommand
}

data class RemoteState(
  val sessions: List<Session>,
  val selected: Session?,
  val reader: String,       // idle, reading, paused, stopped
  val recording: Boolean,
  val lastResult: String?,
  val agentRepliedAt: Long
)

interface Remote {
  val name: String          // w dzienniku i w trybie testu
  fun start(context: Context, hub: RemoteHub)
  fun stop()
}

object RemoteHub {
  fun command(command: RemoteCommand, from: String)
  fun subscribe(listener: (RemoteState) -> Unit): () -> Unit
  fun say(text: String)
  fun log(from: String, text: String)
}
```

### Jak wtedy dodać nowy pilot

1. Nowy plik z klasą `Remote`. Zamienia gesty urządzenia na `RemoteCommand`. Jeśli pilot ma ekran
   albo diodę, słucha też `RemoteState`.
2. Wpis na liście pilotów (`Remotes.all`), która uruchamia `start`.
3. Opcjonalnie wiersz na ekranie „Remote controls”. Dziennik i tryb testu działają od razu, bo idą
   przez rdzeń.

Inne pliki zostają bez zmian. Bez zmian zostaje też to, co już działa dobrze: z komputerem rozmawia
tylko JS, router jest zwykłą sesją, a czytnik ma jedną drogę poleceń.

### Kolejność przebudowy

Każdy krok to osobny build, sprawdzony na biegu albo w aucie.

1. **Zrobione w buildzie 131:** `RemoteHub` z listą poleceń, który na razie woła obecny kod.
   Działanie się nie zmienia. Zegarek, Puck i słuchawki wysyłają już polecenia do rdzenia, a auto
   jeszcze nie. Dziennik pokazuje każde polecenie, np. „Puck → Select(+1)”.
2. **Zrobione w buildzie 133:** wybrana sesja, dziennik, mówienie i tryb testu przechodzą do rdzenia.
   `RemoteTest.kt` znikł, a nazwy gestów Pucka są teraz w samym `PuckRemote.kt`.
3. **Zrobione w buildzie 134:** `CarData` przestaje wołać piloty po nazwie, a piloty słuchają
   zdarzeń rdzenia: `SessionsChanged`, `AgentReplied`, `SelectionMoved`. Stan (wybrana sesja,
   czy Orka mówi, czy trwa nagranie) piloty czytają z rdzenia.
4. Nowe nazwy: `SessionHub`, `VoiceReply`, `onRemote*` (także w JS).
5. Adaptery: zegarek, Puck, słuchawki i auto, po kolei.
6. Później: przypisanie gestów do poleceń jako ustawienie dla każdego pilota.

## Pliki

| Część               | Pliki                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zegarek             | `voice/garmin/orca-remote` (Monkey C), `GarminRemote.kt`                                                                                                                                                                              |
| Puck.js             | `voice/puck/orca-puck.js`, `PuckRemote.kt`                                                                                                                                                                                            |
| Słuchawki           | `ReadAloudMediaSession.kt` (przyciski podczas czytania), `HeadsetVoice.kt` (przytrzymanie 2 s), `ReplyCall.kt` (rozmowa Orki; kliknięcie kończy nagranie)                                                                             |
| Auto                | `OrcaCarApp.kt`, `CarMediaBrowser.kt`, `CarReplyScreen.kt`, `CarVoiceInput.kt`, `CarReplyNotification.kt`                                                                                                                             |
| Wspólne natywne     | `RemoteHub.kt`, `RemoteVoice.kt`, `CarData.kt`, `PhoneVoiceTest.kt`, `ReadAloudService.kt` (z `ReadAloudControls`), `ReadAloudSpeech.kt`, `OrcaVoiceBackgroundModule.kt`                                                              |
| JS                  | `car-agents.ts`, `car-replies.ts`, `voice-router*.ts`, `reply-speaker.ts`, `reader-controls.ts`, `tts-engine.ts`, `use-auto-read-replies.ts`, `chat-message-feeds.ts`, `voice-native-module.ts`, `remote-control-settings-screen.tsx` |
| Strona czatu (Read) | `bridge-reply-speech-verbs.ts`, `native-reply-speech.ts`                                                                                                                                                                              |

Pliki Kotlin leżą w `mobile/modules/orca-voice-background/android/src/main/java/expo/modules/orcavoicebackground/`,
a pliki JS w `mobile/src/speech/`.
