# Jak części forka ze sobą rozmawiają

Stan z 2026-11-29 (build 136, po przebudowie pilotów). Fork zmienia tylko aplikację na telefon, a na
komputerze działa oficjalna Orka. Historia zmian, z powodami decyzji, jest w [README.md](README.md).
Szczegóły zegarka są w [garmin/README.md](garmin/README.md), a Pucka w [puck/README.md](puck/README.md).

## Warstwy

1. **Urządzenia**: zegarek Garmin z aplikacją Orca Remote, Puck.js, słuchawki Shokz, Android Auto
   i ekran telefonu.
2. **Piloty** (Kotlin, moduł `mobile/modules/orca-voice-background`): każde urządzenie ma swój plik,
   który zamienia jego gesty na polecenia. Pilot nie woła innego pilota.
3. **Rdzeń pilotów** (`RemoteHub`): polecenia, wybrana sesja, zdarzenia, dziennik, tryb testu i własny
   głos pilotów. Obok niego są lista sesji (`SessionHub`), nagranie odpowiedzi (`VoiceReply`) i
   czytnik.
4. **Część JS aplikacji** (React Native, `mobile/src/speech`): lista sesji z komputera, czytnik,
   wysyłanie odpowiedzi i router. Tylko ta część rozmawia z komputerem.
5. **Komputer**: Orca desktop. Sesje agentów i czat routera (projekt SessionRouter) to zwykłe czaty
   Orki.

Linia ciągła na diagramie to polecenie albo prośba. Linia przerywana to słuchanie zdarzeń rdzenia.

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

  subgraph ADP["Piloty: każdy to jeden plik (Remote)"]
    direction LR
    GA["GarminRemote"]
    PA["PuckRemote"]
    HA["HeadsetRemote"]
    CA["CarRemote<br/>ekrany i odtwarzacz auta"]
  end

  subgraph HUB["Rdzeń pilotów: RemoteHub"]
    direction LR
    CMD["command(polecenie, skąd)<br/>RemoteCommand"]
    EV["zdarzenia RemoteEvent<br/>subscribe i publish"]
    SVC["wybrana sesja, dziennik,<br/>tryb testu, RemoteVoice"]
  end

  subgraph CORE["Części wspólne"]
    direction LR
    VR["VoiceReply<br/>nagranie odpowiedzi"]
    SH["SessionHub<br/>lista sesji i prośby do JS"]
    MS["ReadAloudMediaSession<br/>przyciski podczas czytania"]
    RD["ReadAloudSpeech,<br/>ReadAloudService: czytnik"]
  end

  BR["most do JS<br/>OrcaVoiceBackgroundModule"]

  subgraph JS["Telefon: część JS (React Native)"]
    direction LR
    LIST["car-agents<br/>lista sesji i prośby"]
    READER["czytnik i czytanie<br/>automatyczne"]
    RP["car-replies<br/>wysyłanie"]
    RT["voice-router"]
  end

  subgraph PC["Komputer: Orca desktop"]
    direction LR
    HOST["host Orki, RPC"]
    S["sesje agentów"]
    SR["czat SessionRouter"]
  end

  W <-->|Connect IQ| GA
  P -->|reklama BLE| PA
  H -->|przytrzymanie 2 s| HA
  H -->|przyciski| MS
  A --> CA
  T -->|przycisk Read, ustawienia| READER

  GA --> CMD
  PA --> CMD
  HA --> CMD
  CA --> CMD
  EV -.->|słucha| GA
  EV -.->|słucha| PA
  EV -.->|słucha| CA

  CMD --> VR
  CMD --> SH
  CMD --> SVC
  CMD -->|polecenia czytnika| BR
  VR --> SH
  SH -->|zmiana sesji, odpowiedź agenta| EV
  MS --> BR
  RD <--> BR
  SH <--> BR
  BR <--> LIST
  BR <--> READER
  LIST --> RP
  LIST --> RT
  RT --> RP
  LIST <-->|RPC| HOST
  READER <-->|RPC| HOST
  RP -->|RPC| HOST
  HOST --- S
  HOST --- SR
```

## Przykład: odpowiedź głosem z Pucka

Zegarek, słuchawki i nowy pilot różnią się tylko pierwszym krokiem. Auto dyktuje własnym mikrofonem
(`CarVoiceInput`) i wysyła gotowe słowa poleceniem `SendReply`.

```mermaid
sequenceDiagram
  autonumber
  participant P as Puck.js
  participant PA as PuckRemote
  participant HUB as RemoteHub
  participant VR as VoiceReply
  participant SH as SessionHub
  participant JS as car-agents i car-replies (JS)
  participant O as Orca na komputerze
  P->>PA: przytrzymanie, w reklamie BLE
  PA->>HUB: command(RecordReply(selected), Puck)
  HUB->>VR: listen(wybrana sesja)
  VR->>VR: sygnał, nagranie, rozpoznawanie mowy
  P->>PA: następne naciśnięcie
  PA->>HUB: command(FinishReply, Puck)
  HUB->>VR: stop
  VR->>SH: reply(sesja, tekst)
  SH->>JS: zdarzenie onRemoteReply
  JS->>O: RPC: wiadomość do czatu sesji
  O-->>JS: przyjęta
  JS-->>SH: replyResult
  SH-->>VR: wynik
  VR->>HUB: say: Wysłałem do …
```

Gdy celem jest router (przytrzymanie 3 s albo słowa ze słuchawek zaczęte od „Orka”), JS najpierw pyta
czat SessionRouter. Wysyła mu listę sesji i słowa właściciela, czyta z czatu jego decyzję w JSON i
dopiero wtedy wysyła słowa do wybranej sesji. Słuchawki nagrywają dla wybranej sesji z flagą `byWord`
(od 2026-12-13): JS (`replyByWord`) wysyła słowa bez „Orka” prosto do niej, a te z „Orka” do routera.
Router czyta całe polecenie po „Orka” (`voice-router-wake-word.ts`). Przy nowej sesji telefon pyta o
pierwszą wiadomość, a następne słowa bez „Orka” zakładają sesję i idą do niej bez zmian.

## Rdzeń pilotów (`RemoteHub`)

- **Polecenia** (`RemoteCommand`), jedna lista dla wszystkich pilotów:
  - dla pilotów z przyciskami: `ReadLast`, `StopReading`, `Select(by)`, `SaySelected`,
    `RecordReply(to, held)` (do sesji usłyszanej ostatnio, do routera albo do wskazanej sesji;
    `held`: pilot zgłosi puszczenie), `SendToRouter`, `FinishReply`, `ReleaseHold` (Puck puszczony:
    sygnał nagrywania milknie i pada nazwa sesji), `MicrophoneTest`,
  - dla ekranów auta: `Reader(control)`, `ReadMessage(paneKey, messageId)`, `FollowLive(paneKey)`,
    `SendReply(paneKey, text)`, `NewSession(hostId, project)`, `CloseSession(paneKey)` („Orka zamknij
    sesję”, od 2026-12-10).
- **Stan**, który piloty czytają: `current()` (sesja usłyszana ostatnio: odpowiadają jej Puck i
  słuchawki), `selected()` (sesja na zegarku), `select(paneKey)`, `choose(paneKey)`, `recording`,
  `busy`, `talking`.
- **Sesja usłyszana** (`heardKey`, od 2026-12-18, zapisana w SharedPreferences): przestawia ją
  wiadomość zaczęta przez czytnik, słowa wysłane głosem albo z auta (też przez router, most
  `heardRemoteSession`) i wybór na Pucku albo zegarku. Sygnały zegarka, nowe wiadomości z komputera
  i wysłanie z czatu na telefonie przestawiają tylko zegarek.
- **Wybrana sesja idzie za właścicielem** (`follow`, od buildu 140):
  - wysłana odpowiedź (zegarek, Puck, słuchawki, auto) ustawia sesję, do której poszła;
  - wiadomość czytana na głos ustawia swoją sesję, gdy się zaczyna (`speech/remote-follow.ts`,
    most `selectRemoteSession`);
  - wiadomość wysłana z czatu na telefonie i przycisk Read też: klient komputera zgłasza wysłanie
    (`followSentMessages`), a Read szuka sesji po treści wiadomości;
  - nowa wiadomość właściciela w dowolnej sesji, także wpisana na komputerze albo pierwsza w nowej
    sesji: nowe `prompt` w wierszu agenta (`followNewPrompts` w `publishCarData`, po `setSessions`);
    wiadomości innych sesji i zadań w tle są pomijane;
  - wysłana wiadomość pokazuje się na zegarku od razu (restart odtwarzacza), a czytana po cichu,
    bo restart wstrzymałby czytanie; tak samo po cichu, gdy telefon akurat mówi;
  - router zostaje poza tym, bo sam wybiera cel, a odpowiedź celu przestawi sesję, gdy zostanie przeczytana.
- **Zdarzenia** (`RemoteEvent`), których piloty słuchają przez `subscribe`: `SessionsChanged`,
  `AgentReplied`, `SelectionMoved(from, quiet)`. Przy `quiet` (po `follow`) zegarek dostaje nowy
  wybór bez restartu odtwarzacza, który wstrzymywałby czytanie. Rdzeń nie zna pilotów po nazwie.
- **Usługi**: `log` (jeden dziennik, ekran „Remote controls”), `testMode` i `onlyLogged` (tryb testu),
  `say` (własny głos pilotów, silnik w `RemoteVoice.kt`).
- **Gesty** (`RemoteGestures.kt`): co robi każdy gest Pucka i przytrzymanie słuchawek, ustawiane na
  ekranie „Remote controls” (sekcja GESTURES). Domyślnie to, co zawsze. Dwie zasady zostają dla
  każdego gestu: podczas nagrania każde naciśnięcie je kończy, a gdy Orka mówi, krótkie naciśnięcie
  tylko ją ucisza.
- **Pilot** (`Remote`, plik `Remotes.kt`) ma nazwę do dziennika i `start`. `Remotes.all` wymienia
  wszystkie piloty, a `Remotes.start` uruchamia je razem z aplikacją.

Przyciski słuchawek podczas czytania (`ReadAloudMediaSession`) i przyciski powiadomienia
(`ReadAloudService`) to przyciski samego czytnika. Idą przez `ReadAloudControls` prosto do
czytnika w JS.

## Jak dodać nowy pilot

1. Nowy plik z obiektem `NowyRemote : Remote`. Ma nazwę (`name`) i w `start` zaczyna słuchać
   urządzenia.
2. Pilot zamienia gesty urządzenia na `RemoteHub.command(context, RemoteCommand…, name)`. Na początku
   obsługi gestu wywołuje `RemoteHub.onlyLogged(context, name, "co przyszło")`, więc tryb testu działa
   od razu.
3. Jeśli pilot coś pokazuje (ekran, dioda), słucha zdarzeń: `RemoteHub.subscribe { … }`.
4. Wpis w `Remotes.all`.
5. Opcjonalnie gesty do ustawienia: wpis w `RemoteGestures.DEFAULTS` (Kotlin) i w `GESTURES`
   (`remote-gestures.ts`), a pilot pyta `RemoteGestures.command(context, "pilot.gest")`.
6. Opcjonalnie zakładka filtra na ekranie „Remote controls”. Wiersze dziennika zaczynają się od nazwy
   pilota (`remoteLineSource`).

Inne pliki zostają bez zmian.

## Czytanie na głos

- **Skąd wiadomości**: JS pyta komputer o `worktree.ps`, co 3 s przy otwartej aplikacji albo co 15 s w
  tle. W tle tempo wyznacza `onTick` z usługi `ReadAloudService`. Czaty Orki przychodzą też strumieniem
  `nativeChat.subscribe` (`use-auto-read-replies`, `chat-message-feeds`).
- **Czyja tura**: odpowiedź w turze, której nie zaczęła wiadomość właściciela (wiadomość innej sesji,
  koniec zadania w tle), nie jest czytana (`structured-turn-opener.ts`, od buildu 128).
- **Kolejka i mowa**: `reply-speaker` układa kolejkę, a `tts-engine` przez most woła
  `ReadAloudSpeech`, czyli syntezator Androida z fokusem audio. Przycisk Read na stronie czatu idzie
  przez czasownik mostka `native.speech.control`.
- **Stan czytnika** wraca przez `setReaderState` do powiadomienia (`ReadAloudService`), do
  przycisków słuchawek (`ReadAloudMediaSession`) i do auta (`SessionHub.setReader`).
- **Przyciski** czytnika idą jedną drogą: `ReadAloudControls.send(polecenie, skąd)`, potem zdarzenie
  `onReaderControl`, potem `reader-controls` w JS. Piloty i auto wysyłają je przez rdzeń.

## Historia przebudowy

Przed przebudową części wołały się wprost. `CarData` wołał po nazwie zegarek, Pucka i odtwarzacz w
aucie. Puck wołał kod zegarka. Dziennik i głos pilotów były w module zegarka, a wybrana sesja w pliku
Pucka. Nowy pilot wymagał więc zmian w cudzych plikach. Właściciel zgodził się na przebudowę
2026-11-29.

1. Build 131: `RemoteHub` z listą poleceń. Zegarek, Puck i słuchawki wysyłają polecenia do rdzenia.
2. Build 133: wybrana sesja, dziennik, tryb testu i głos pilotów przechodzą do rdzenia, a
   `RemoteTest.kt` znika.
3. Build 134: zdarzenia (`subscribe`, `publish`) zamiast wołania pilotów po nazwie.
4. Build 135: nowe nazwy. `CarData` to teraz `SessionHub`, a `PhoneVoiceTest` to `VoiceReply`. Na
   moście `setCarData` to `setSessions`, `carReplyResult` to `replyResult`, a `carNewSessionResult`
   to `newSessionResult`. Zdarzenia `onCarReply`, `onCarRead` i `onCarNewSession` nazywają się
   `onRemoteReply`, `onRemoteRead` i `onRemoteNewSession`. Nazwy tylko auta zostają: `onCarSession`,
   `onCarLive`, `onCarHistory`, `setCarHistory`.
5. Build 135: interfejs `Remote` i lista `Remotes.all`. Auto też wysyła polecenia do rdzenia.
6. Build 136: przypisanie gestów do poleceń jako ustawienie (`RemoteGestures.kt`, sekcja GESTURES na
   ekranie „Remote controls”).

## Pliki

| Część               | Pliki                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rdzeń pilotów       | `RemoteHub.kt` (polecenia, zdarzenia, stan, dziennik, tryb testu), `RemoteVoice.kt`, `Remotes.kt` (`Remote`, `Remotes`, `CarRemote`), `RemoteGestures.kt`                                                                                                                                                               |
| Zegarek             | `voice/garmin/orca-remote` (Monkey C), `GarminRemote.kt`                                                                                                                                                                                                                                                                |
| Puck.js             | `voice/puck/orca-puck.js`, `PuckRemote.kt`                                                                                                                                                                                                                                                                              |
| Słuchawki           | `HeadsetVoice.kt` (`HeadsetRemote`, przytrzymanie 2 s), `ReplyCall.kt` (rozmowa Orki; kliknięcie kończy nagranie), `ReadAloudMediaSession.kt` (przyciski podczas czytania)                                                                                                                                              |
| Auto                | `OrcaCarApp.kt`, `CarMediaBrowser.kt`, `CarReplyScreen.kt`, `CarVoiceInput.kt`, `CarReplyNotification.kt`                                                                                                                                                                                                               |
| Wspólne natywne     | `SessionHub.kt`, `VoiceReply.kt`, `ReadAloudService.kt` (z `ReadAloudControls`), `ReadAloudSpeech.kt`, `OrcaVoiceBackgroundModule.kt`                                                                                                                                                                                   |
| JS                  | `car-agents.ts`, `car-replies.ts`, `voice-router*.ts`, `reply-speaker.ts`, `reader-controls.ts`, `tts-engine.ts`, `use-auto-read-replies.ts`, `chat-message-feeds.ts`, `structured-turn-opener.ts`, `voice-native-module.ts`, `remote-control-settings-screen.tsx`, `remote-gesture-settings.tsx`, `remote-gestures.ts` |
| Strona czatu (Read) | `bridge-reply-speech-verbs.ts`, `native-reply-speech.ts`                                                                                                                                                                                                                                                                |

Pliki Kotlin leżą w `mobile/modules/orca-voice-background/android/src/main/java/expo/modules/orcavoicebackground/`,
a pliki JS w `mobile/src/speech/`.
