# Orca — własna wersja Orca Mobile (dawniej Orca Voice)

Fork [stablyai/orca](https://github.com/stablyai/orca) (licencja MIT), gałąź `voice`. Od 2026-10-25
publiczny: [tomaszklin/orca](https://github.com/tomaszklin/orca) (do 2026-11-29 `tomaszklin/orca-voice`;
GitHub przekierowuje starą nazwę, więc starsze buildy dalej się aktualizują), APK w Releases.
Zmieniona jest **tylko aplikacja na telefon**. Desktop zostaje oficjalny i aktualizuje się sam.

**Nazwa (2026-11-29, prośba właściciela):** projekt to już dużo więcej niż czytanie na głos, więc
nazywa się „Orca”: tak w Orce na komputerze (krótka nazwa jest łatwiejsza dla routera) i na GitHubie.
Techniczne nazwy zostają, bo zależą od nich starsze buildy i aktualizacja z upstream: gałąź `voice`,
znaczniki `voice-b<N>` (starsze buildy szukają pod nimi APK), pliki `orca-voice-*.apk`, moduł
`orca-voice-background`, oznaczenia `Orca Voice fork:` w kodzie i przedrostek commitów `Orca Voice:`.
Od buildu 125 odtwarzacz (powiadomienie, ekran auta) podpisuje czytanie „Orca”, nie „Orca Voice”,
a aplikacja pyta o aktualizacje pod nową nazwą repozytorium. Folder projektu nazywa się `Orca` od
2026-11-30 (dotąd `OrcaVoice`). Przeniósł go lokalny skrypt spoza repozytorium, przy zamkniętej Orce.
Poprawił ścieżkę w bazach Orki razem z ich sumami kontrolnymi, w ustawieniach Claude'a i w kopiach
roboczych gita. Zmianę nazwy blokował serwer adb uruchomiony z folderu projektu, więc
`install-phone.ps1` uruchamia go teraz z folderu tymczasowego. Polecenia poniżej są względne.

**Architektura (2026-11-29):** jak czytnik, router, zegarek, Puck, słuchawki i auto rozmawiają ze
sobą, z diagramem, listą miejsc do rozplątania i propozycją jednego rdzenia pilotów:
[ARCHITECTURE.md](ARCHITECTURE.md). Przy zmianach w połączeniach poprawiaj też ten plik.

Powód (2026-10-18): Orca nie ma czytania odpowiedzi agenta na głos (prośba
[#15817](https://github.com/stablyai/orca/issues/15817) bez odzewu). Obejście przez ntfy + SpeakThat!
czyta zawsze i natychmiast, a właściciel chce sam decydować, kiedy słucha.

> **Ważne: większość ekranów Orca Mobile to strona pobierana z desktopu.** Lista workspace'ów,
> sesja/czat, pliki i review przychodzą z komputera (ekran „Downloading the latest app from Dom”;
> lista tras w `%LOCALAPPDATA%\Programs\orca\resources\app.asar.unpacked\out\mobile-web\manifest.json`).
> APK nie może do nich dodać przycisków — dlatego wersja 1 (przycisk przy odpowiedzi na liście,
> 2026-10-18) była niewidoczna. Wersja 2 czyta przez **natywną warstwę** nad nawigacją, niezależną
> od pobieranego widoku. Natywne w APK są m.in. ustawienia i transport RPC.

## Co dodaje (wersja 2, 2026-10-18)

- **Settings → Chat UI → „Auto-read new replies”** — gdy włączone, każda nowa odpowiedź agenta
  jest czytana na głos zaraz po zakończeniu tury, na dowolnym ekranie (lista, czat). Domyślnie
  wyłączone. Działa przy otwartej aplikacji (brak usługi w tle).
- Jak: `useAutoReadReplies` co 15 s (do 2026-10-18: 3 s) pyta każdy połączony host o `worktree.ps` przez natywnego
  klienta RPC, `findNewReplies` wybiera nowe odpowiedzi (pomija podagentów i to, co było przed
  włączeniem przełącznika).
- **Przycisk „Stop”** u góry ekranu, widoczny tylko podczas czytania.
- Czytany tekst: bez bloków kodu i tabel (zamiast nich krótka informacja, po polsku na polskim
  telefonie), bez emoji i formatowania; ścieżki plików skrócone do nazwy. Link markdown czytany
  jako sam opis, goły adres (też `<https://…>`, od 2026-10-21) jako słowo „link”. Dlatego hook
  trybu głosowego od 2026-10-21 pozwala agentowi podawać ważne linki (wcześniej je zakazywał,
  przez co znikały z odpowiedzi np. przy researchu).
- Głos: systemowy syntezator mowy Androida (ten sam, który ustawiono dla SpeakThat!).
- **Nie ma** przycisku „odtwórz” pod każdą odpowiedzią w czacie — czat jest stroną z desktopu.
  Wymagałoby to podmiany widoku na komputerze albo własnej kopii czatu w APK (zob. historia rozmowy
  2026-10-18; właściciel wybrał na razie auto-czytanie).

Do biegania z wygaszonym ekranem dalej służy tryb głosowy na komputerze (ntfy + SpeakThat!) —
zob. `~/.claude/hooks/voice/`.

## Przycisk „Read” w czacie + wbudowana strona (build 4, 2026-10-18)

**Stan: działa na telefonie właściciela (potwierdzone 2026-10-18, build 4).** Auto-czytanie
(opcja) jeszcze nie — w buildzie 3 przy włączonym przełączniku nic nie czytało; diagnostyka w
Settings → Chat UI pokaże, czy problem jest w odpytywaniu `worktree.ps`, czy w wykrywaniu nowych odpowiedzi.

Właściciel chce: auto-czytanie jako opcja + **niezależnie** przycisk „Read” pod każdą odpowiedzią.
Czat to strona z desktopu, więc APK niesie **własną kopię strony** i serwuje ją zamiast desktopowej.

- **Baza forka = wydanie Orki** (od 2026-12-08 `v1.4.299`; wcześniej `v1.4.290`, `v1.4.282`, `v1.4.265`, `v1.4.258`, `v1.4.255`, `v1.4.247`, `v1.4.245`, `v1.4.243`, `v1.4.229`). Zob. „Aktualizacja
  z upstream”.
- **Mostek:** jeden czasownik `native.speech.control` (`{action:'speak', id, markdown}` |
  `{action:'stop'}`) — `bridge/bridge-reply-speech-verbs.ts`, wpis w `bridge-native-verbs.ts`, obsługa
  `platform/native-reply-speech.ts` ← `use-native-device-verbs.ts`. Jeden, nie dwa, bo trasa sesji ma
  limit grantów. W `config/scripts/build/mobile-web-app/mobile-web-page-routes.mjs` jako `optionalGrants` trasy
  sesji — oficjalna powłoka dalej serwuje czat, tylko bez przycisku.
- **Limit grantów:** od `v1.4.247` Orka liczy 16 osobno dla listy wymaganej i opcjonalnej, więc
  nasze podniesienie do 18 (2026-10-28 – 2026-11-04) usunięte. Trasa sesji (od `v1.4.258`): 13 wymaganych + 9
  opcjonalnych (w tym nasz).
- **Przycisk:** `components/MobileReplyReadButton.tsx` w
  `session/native-chat/transcript/MobileNativeChatMessage.tsx` (od `v1.4.243`; wcześniej `session/`)
  (obok kopiowania, tylko odpowiedzi asystenta, nie podczas pisania). Mówienie przez
  `platform/reply-speech.ts` (natywnie) / `reply-speech.web.ts` (strona → mostek).
- **Wbudowana strona:** `voice/build-page.mjs` buduje ją esbuildem z zależności `mobile/` (~2 s,
  ~8,4 MB), `build-apk.ps1` kopiuje do `android/app/src/main/assets/voice-page/`.
  `mobile-web-shell/embedded-bundle-source.ts` czyta ją z `asset:///voice-page/…`;
  `mobile-web-shell-session-effects.ts` (`readManifest`, `download`) bierze ją zamiast desktopowej.
- **Przełącznik:** Settings → Chat UI → „Built-in chat page (Read buttons)”, domyślnie włączony
  (`speech/built-in-page-preference.ts`, klucz `orca:voiceBuiltInPage`). Wyłączony = strona z
  desktopu. Zmiana działa dla ekranów otwartych później.
- **Pamięć strony (build 69, 2026-11-14):** powłoka najpierw otwiera stronę z pamięci, a nowszą tylko
  pobiera w tle na następne wejście. Przez to buildy 67–68 wyglądały na telefonie jak bez zmian.
  `openCache` w `mobile-web-shell-session-effects.ts` pomija zapisaną stronę, gdy jej buildId różni się
  od wbudowanej.
- Odrzucone: łatanie zainstalowanego desktopu (asar z listą plików po hashach → pełny repack,
  restart Orki, powtarzać po każdej aktualizacji).

## Czytanie przy zgaszonym ekranie (build 5–7, 2026-10-18)

**Stan: działa na telefonie właściciela (potwierdzone 2026-10-18, build 7).** Od buildu 7 usługa
nie jest zatrzymywana przy odmontowaniu komponentu, wraca przy każdym powrocie Orki na ekran, a po
ubiciu samej usługi przez system wraca sama (START_STICKY; po śmierci całego procesu kończy się, bo
nie ma JS, który by tykał). Settings → Chat UI pokazuje stan usługi i ostatnie tyknięcie. Hook
trybu głosowego na komputerze ma `push: false` — ntfy i SpeakThat! nie są już potrzebne.

Właściciel wybrał czytanie w tle w samej Orce i zamierza usunąć ntfy + SpeakThat!. Po wygaszeniu
ekranu blokują je trzy rzeczy: Android zamraża proces, React Native wstrzymuje zegary JS, a
transport sam zamyka relay po 30 s w tle (`mobile-relay-background-grace.ts`).

- Moduł natywny `mobile/modules/orca-voice-background` (Kotlin): `ReadAloudService` — usługa
  pierwszoplanowa typu `mediaPlayback` z cichym, stałym powiadomieniem, częściowy wake lock i
  „tyknięcie” co 15 s przekazywane do JS jako zdarzenie `onTick` (zdarzeń nie wstrzymuje tło).
  Zamyka się po zdjęciu Orki z listy ostatnich aplikacji.
- `speech/background-reading.ts`: przełącznik Settings → Chat UI → „Keep reading with the screen
  off” (domyślnie włączony, działa tylko przy włączonym auto-czytaniu; klucz
  `orca:voiceBackgroundReading`), start/stop usługi, odpytywanie na tyknięciach.
- `speech/background-reading-state.ts` + `transport/host-logical-client.ts`: gdy usługa działa,
  połączenie z desktopem jest traktowane jak na pierwszym planie (nie zamyka się po 30 s).
- Koszt: bateria (wake lock + odpytywanie `worktree.ps` co 15 s; od 2026-10-19, wcześniej co 3 s — właściciel wybrał oszczędność baterii kosztem do 15 s opóźnienia).
- **Błąd naprawiony w buildzie 6:** auto-czytanie czekało na `state === 'done'`, a sesja agenta z
  zadaniem w tle (serwer, budowanie) zostaje `working` także po zakończonej turze — z odpowiedzią
  już w `lastAssistantMessage` (sprawdzone logiem `orca worktree ps --json` co 2 s). Teraz
  sygnałem jest nowa niepusta wartość `lastAssistantMessage`, bez względu na stan.
- **Poprawka w buildzie 10 (2026-10-19):** auto-czytanie czytało też wyniki narzędzi (wyszukiwanie w
  internecie, czytane pliki) — host w trakcie tury wpisuje je do `lastAssistantMessage`
  (`PostToolUse`). Teraz bramką jest `mainAgent.state === 'done'` (stan samego głównego agenta;
  przy zadaniu w tle wiersz jest `working`, a `mainAgent` już `done` — sprawdzone logiem
  `orca worktree ps --json`); starsze hosty bez `mainAgent` → stan wiersza.

## Własny silnik mowy (build 9, 2026-10-19)

**Stan: działa (potwierdzone przez właściciela 2026-10-19, build 9).**

W samochodzie (Bluetooth) przycisk Read milczał, a muzyka z YouTube grała dalej bez ściszenia —
expo-speech gra z domyślnymi atrybutami i nie prosi o fokus audio. Po odłączeniu od auta też nie
działało (prawdopodobnie zawieszony silnik TTS po przełączeniu wyjścia; niezweryfikowane).
`modules/orca-voice-background/.../ReadAloudSpeech.kt`: własny `TextToSpeech` z atrybutami
`USAGE_ASSISTANCE_NAVIGATION_GUIDANCE` + `CONTENT_TYPE_SPEECH` (jak komunikaty Map Google),
fokus `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` na czas kolejki, przebudowa silnika po błędzie.
JS: `speech/tts-engine.ts` (zdarzenia `onSpeech` po id), `speech/voice-native-module.ts`;
expo-speech zostaje jako zapas, gdy modułu brak.

## Wszystkie wiadomości, menu „Read aloud”, odporne czytanie (build 11, 2026-10-21)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Zgłoszenia właściciela z 2026-10-21:

- **Czytanie urywało się po kilku sekundach** (Stop + Read od razu pomagało). Przyczyny nie
  ustalono (brak logów z telefonu). Zmiany: odpowiedź idzie w kawałkach ≤ 300 znaków
  (`SPEECH_PIECE_LENGTH` w `speech/reply-speaker.ts`), kawałek przerwany przez silnik jest
  powtarzany raz. `ReadAloudSpeech.kt` liczy wypowiedzi po id, nie licznikiem: spóźnione
  `onStop` starej wypowiedzi nie zwalnia już fokusu ani nie wyłącza silnika nowej; `onStop`, o
  który nie prosiliśmy, idzie do JS jako błąd (wcześniej czytnik czekał w nieskończoność);
  fokus trzymany 1,5 s po ostatnim kawałku, żeby muzyka nie podgłaśniała się między kawałkami.
  **Dziennik czytnika** (ostatnie 15 zdarzeń: start, błąd z kodem, kto zatrzymał) jest w
  Settings → Read aloud pod przełącznikami — przy następnym urwaniu poprosić o zrzut ekranu.
- **Pomijane wiadomości:** `worktree.ps` niesie tylko wiadomość kończącą turę (hook Stop
  Claude'a; w trakcie tury `lastAssistantMessage` to wynik narzędzia), więc wiadomości pisane w
  trakcie pracy nigdy nie były czytane. `speech/chat-message-feeds.ts`: dla każdego głównego
  agenta ten sam strumień `nativeChat.subscribe`, który czyta czat (sesja z `session.tabs.list`
  → `agentStatus.providerSession`); każdy dopisany wiersz asystenta z tekstem jest czytany
  (rozumowanie ma rolę `reasoning` i jest pomijane). Pierwszy snapshot to historia — czytane z
  niego są tylko wiadomości bieżącej tury (`mainAgent.stateStartedAt`). Gdy strumień działa,
  odpowiedź końcowa z `worktree.ps` jest pomijana (czyta ją strumień); już przeczytana nie jest
  czytana drugi raz. Sesje strukturalne (`agent-session`) i agenci bez transkryptu na hoście
  zostają przy odpowiedziach końcowych.
- **Wybór „What to read”** (klucz `orca:voiceReadScope`): `all` (domyślnie) — wszystkie
  wiadomości; `all-on-screen` — wszystkie przy otwartej Orce, końcowe przy zgaszonym ekranie;
  `replies` — tylko końcowe (zachowanie do buildu 10).
- **Odpytywanie:** co 3 s przy otwartej Orce, co 15 s w tle.
- **Menu Settings → Read aloud** (`speech/read-aloud-settings-screen.tsx`, trasa
  `app/read-aloud-settings.tsx`) — wszystkie opcje czytania; Chat UI wrócił do wersji z tagu.
  Dyktowanie zostaje w oficjalnym menu „Voice”.
- Hook trybu głosowego na komputerze pozwala podawać ważne linki (czytane jako opis albo „link”).

## Bez mikrofonu w czacie, czytanie ustępuje dyktowaniu (build 13, 2026-10-21)

**Stan: zbudowane, niepotwierdzone na telefonie.**

- **Mikrofon w czacie ukryty** (`speech/chat-mic.ts`, wstawka w `session/MobileNativeChatOverlay.tsx`).
  Dyktowanie Orki wymaga modelu mowy na komputerze, więc przypadkowe dotknięcie otwierało jego
  konfigurację. Build 12 otwierał zamiast tego systemowe okno rozpoznawania mowy
  (`RecognizerIntent`) — działało, ale bez wypowiadanej interpunkcji („kropka”) i zamykało się po
  krótkiej ciszy, w przeciwieństwie do mikrofonu klawiatury. Dyktowania klawiatury aplikacja nie
  może uruchomić (należy do klawiatury), więc właściciel wybrał usunięcie mikrofonu; build 12
  cofnięty. Dyktuje z klawiatury (dotknięcie pola tekstu → mikrofon klawiatury).
  Odrzucone: własne słuchanie w aplikacji (`SpeechRecognizer`, jedno dotknięcie) — inne
  rozpoznawanie niż w klawiaturze.
- **Czytanie milknie przy dyktowaniu i rozmowie**, jak odtwarzacz muzyki: `ReadAloudSpeech.kt`
  słucha zmian fokusu audio; utrata (`LOSS` / `LOSS_TRANSIENT`) zatrzymuje czytanie i wysyła do
  JS zdarzenie `interrupted` → `stopSpeaking` (kolejka też przepada). Ściszenie
  (`LOSS_TRANSIENT_CAN_DUCK`, np. dźwięk powiadomienia) nie przerywa.
- **Nic nie zaczyna czytać, gdy ktoś mówi do mikrofonu:** przed wypowiedzią sprawdzane są aktywne
  nagrania (`getActiveRecordingConfigurations`, źródła MIC/VOICE_RECOGNITION/VOICE_COMMUNICATION…,
  bez nasłuchu „Hey Google”); wtedy wypowiedź czeka na zwolnienie mikrofonu (najwyżej 2 min),
  bo zabranie fokusu przerwałoby dyktowanie. W dzienniku czytnika: „waiting for the microphone”.

## Tymczasowe wyciszenie auto-czytania (build 14, 2026-10-21)

**Stan: zbudowane, niepotwierdzone na telefonie.** Build 13 potwierdzony przez właściciela
(2026-10-21: mikrofon ukryty, czytanie milknie przy dyktowaniu).

- Przycisk **Mute / Unmute** w powiadomieniu usługi czytania (`ReadAloudService.kt`, akcja
  `TOGGLE_MUTE` → zdarzenie `onMuteToggle` do JS) i przełącznik „Mute for now” w Settings → Read
  aloud. Wyciszenie zatrzymuje bieżące czytanie, nie zmienia ustawienia auto-czytania i żyje tylko
  w pamięci JS (`speech/auto-read-mute.ts`) — restart Orki zawsze wraca do stanu niewyciszonego.
  Przycisk Read pod wiadomością dalej czyta.
- Powiadomienie istnieje tylko przy włączonym „Keep reading with the screen off”. Jest ciche
  (niski priorytet), więc przycisk może być widoczny dopiero po rozwinięciu powiadomienia.
  Od buildu 23 zamiast napisu jest ikona głośnika i kafelek w szybkich ustawieniach (niżej).

## Szybkość i głos czytania (build 17, 2026-10-23)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel chciał zmieniać szybkość i rodzaj głosu w samej aplikacji (wcześniej tylko systemowe
ustawienia „Zamiana tekstu na mowę”, wspólne dla całego telefonu).

- Settings → Read aloud → grupa **VOICE**: „Speed” (Phone setting, 0.8×–2×), „Voice” (Phone
  setting albo jeden z zainstalowanych głosów w języku, w którym silnik czyta), „Test voice” i
  skrót do systemowych ustawień TTS (pobieranie głosów, inny silnik). Wybór od razu czyta próbkę.
- Głosy Google mają nazwy typu `pl-pl-x-oda-local` / `-network`, więc lista je numeruje („Voice 2 ·
  Offline” / „Voice 2 · Needs internet”, para lokalny/sieciowy ma ten sam numer) —
  `speech/voice-choice.ts`. Głosy sieciowe wymagają internetu.
- Ustawienia trzyma **moduł natywny** (SharedPreferences `orca-voice-speech`), nie AsyncStorage,
  żeby pierwsze czytanie po restarcie już ich używało. `ReadAloudSpeech.kt` nakłada je na każdy
  nowy silnik (też po przebudowie po błędzie); zmiana działa od następnego kawałka odpowiedzi.
  „Phone setting” przywraca systemową szybkość (`TTS_DEFAULT_RATE`) i domyślny głos silnika.
- JS: `speech/speech-options.ts`, `speech/read-aloud-voice-settings.tsx`; style ekranu wydzielone do
  `speech/read-aloud-settings-styles.ts`. Zapasowe expo-speech (bez modułu) ustawień nie ma.
- **Build 18 (2026-10-23, na prośbę właściciela):** szybkość przyciskami − / + co 0,05 w zakresie
  0,75–2 (pierwszy krok od systemowej szybkości, którą moduł podaje jako `phoneRate`), wiersz „Use
  the phone's speed” wraca do ustawienia telefonu; próbka czyta się 0,6 s po ostatnim dotknięciu.
  **Głosy online ukryte** (na trasie bez zasięgu milkną) — na liście tylko offline, chyba że głos
  online był już wybrany.

## Dowolny plik w czacie (build 19, 2026-10-25; przywrócone w buildzie 30)

**Stan build 19–21: działało. Usunięte w buildzie 22 przez pomyłkę, przywrócone w buildzie 30
(2026-10-28, niepotwierdzone na telefonie) — zob. „Plik w czacie po `v1.4.243`” niżej.** Opis
pierwszej wersji poniżej zostaje dla historii.

Właściciel chciał wysłać agentowi PDF, a czat pozwalał załączyć tylko zdjęcie (galeria).

- Obok przycisku zdjęcia w polu wiadomości jest **spinacz „Attach file”** — systemowy wybór
  plików, dowolny typ, najwyżej 18 MB (`mobile/src/file-attach/`; wstawki w
  `session/MobileNativeChatComposer.tsx` i `session/MobileSessionActiveContent.tsx` przez kontekst).
- **Jedyna droga bajtów z telefonu na desktop to metody `clipboard.*ImageUpload`** — desktop nie
  pozwala telefonowi na `files.writeBase64` ani `agentSessionAttachment.*` (lista
  `runtime-rpc-mobile-method-routing.ts`, desktop 1.4.229; „sprawdzone do v1.4.240” było błędem — `v1.4.240` już na to pozwala). Desktop
  zapisuje każdą przesyłkę bez sprawdzania treści jako `%TEMP%\orca-paste-<czas>-<uuid>.png`.
- Dlatego plik nie jest „obrazkiem” w wiadomości, tylko tekstem dopisanym do szkicu, np.
  `[File from my phone (PDF), saved on this computer as `…png`. It is not an image despite the .png
  name: copy it to a .pdf file before opening it.]` (`file-attach/chat-file-reference.ts`).
  Ścieżka w backtickach i nie na końcu: goła ścieżka `.png` wklejona do Claude Code zostałaby
  dołączona jako obraz, a PDF jako obraz psuje rozmowę (błąd API przy każdym kolejnym kroku).
  Bez `@` z tego samego powodu.
- Na wbudowanej stronie (czat) nazwa pliku nie dociera — werbalny `native.media.pick` niesie tylko
  typ MIME; rozszerzenie bierze się z typu (lista znanych typów w `chat-file-reference.ts`).
  Dodanie nazwy wymagałoby zmiany ścisłego schematu mostka (oficjalna strona z desktopu by go
  odrzuciła).
- Zdjęcie wybrane spinaczem trafia jako tekst „[Image from my phone…]”, nie jako miniatura —
  do zdjęć dalej służy przycisk obrazka.

## Nazwa projektu przed wiadomością (build 21, 2026-10-25)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel chciał słyszeć, z którego projektu jest czytana wiadomość.

- Settings → Read aloud → **PROJECT NAME**: „When the project changes” (domyślnie), „Before every
  message”, „Off” (klucz `orca:voiceProjectName`). „When the project changes” mówi nazwę, gdy
  poprzednia czytana wiadomość była z innego projektu albo minęły 2 minuty ciszy — żeby kilka
  wiadomości jednego agenta nie zaczynało się za każdym razem od nazwy.
- Nazwa to `repo` z wiersza `worktree.ps` (dla workspace'u-folderu też jego nazwa; awaryjnie
  `displayName` — dla głównych worktree to często tylko „main”). Złączone słowa są rozdzielane
  („OrcaVoice” → „Orca Voice”), bo syntezator czytałby je jako jedno słowo.
- Tylko auto-czytanie; przycisk Read pod wiadomością czyta bez nazwy (czat i tak jest na ekranie).
  Nazwa idzie jako osobny kawałek, więc po niej jest pauza (`speakReply(…, intro)`).
- Kod: `speech/project-name-announcement.ts`; wybór zapisany przez wspólne
  `speech/stored-choice.ts` (na nim też „What to read”).

## Orca v1.4.243 (build 22, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

- Fork przeniesiony z `v1.4.229` na `v1.4.243` (scalenie, szczegóły w „Aktualizacja z upstream”).
- Nasz spinacz usunięty — **błąd**, przywrócone w buildzie 30: oficjalne „Files” jest tylko w
  czatach strukturalnych i tylko z desktopem co najmniej `v1.4.240`.
- Limit grantów trasy sesji podniesiony do 18 (przycisk „Read”).
- `build-apk.ps1`: poprawka ścieżki dla `react-native-libsodium` (nowe w `v1.4.243`) — na Windowsie
  CMake odrzucał ścieżkę z `\`.
- Wbudowana strona: 147 plików, ok. 10 MB, desktopVersion 1.4.243; protokół bez zmian (3 / min 2,
  pageVersion 1), więc działa też ze starszym desktopem — poza nowymi funkcjami, których on nie ma.

## Dźwięk przed wiadomością, „agent czeka” (build 23, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel chciał krótkiego dźwięku przed czytaniem (z nazwą projektu albo zamiast niej) i
wiadomości, gdy agent stanie i czeka na niego — przy zgaszonym ekranie nie było tego słychać.

- Settings → Read aloud → **SOUND BEFORE A MESSAGE**: „Before every message” (domyślnie), „When the
  project changes” (ta sama zasada co przy nazwie projektu), „Off” (klucz `orca:voiceChime`). Wybór
  od razu gra próbkę. Kolejność: dźwięk, nazwa projektu, wiadomość. Tylko auto-czytanie.
  „Zamiast nazwy” = nazwa projektu na „Off”.
- Dźwięk to dwa miękkie tony (G5 → D6, ok. 0,4 s), cichsze od głosu, **generowane w kodzie**
  (`ReadAloudChime.kt`) — w repo nie ma pliku dźwiękowego. Gra go nasz proces (`AudioTrack`), nie
  silnik TTS jako „earcon”: silnik działa w innej aplikacji, która może nie mieć dostępu do zasobów
  Orki. Te same atrybuty (nawigacja) i fokus audio co mowa, czeka na wolny mikrofon jak mowa;
  w kolejce czytnika jest osobnym kawałkiem (`speech/reply-speaker.ts`, `playChime` w
  `speech/tts-engine.ts`). Nieudany dźwięk nie blokuje wiadomości.
- Settings → Read aloud → AUTO-READ → **„Say when an agent waits for you”** (domyślnie włączone,
  klucz `orca:voiceAnnounceWaits`). Gdy główny agent przejdzie w stan `waiting` / `blocked`, czytane
  jest raz na każde czekanie: „Agent ma pytanie.” (AskUserQuestion), „Agent prosi o zgodę.” (prośba
  o uprawnienie do narzędzia), „Agent czeka na ciebie.” (reszta) — od buildu 25 w języku
  głosu, który czyta (niżej), wcześniej według języka telefonu (polski albo angielski). Przed tym dźwięk i nazwa projektu jak przed wiadomością. Wyciszenie („Mute”) też to ucisza.
- Źródło: ten sam `worktree.ps`, który odpytuje auto-czytanie (co 3 s na ekranie, co 15 s w tle);
  stan głównego agenta (`mainAgent.state`) obejmuje też czekanie, na które trafił podagent. Jak przy
  odpowiedziach, czekanie zastane przy włączeniu auto-czytania nie jest ogłaszane.
  Kod: `speech/agent-wait-announcement.ts`.
- Treści pytania nie czytamy — `worktree.ps` jej nie niesie (tylko nazwę narzędzia).

## Wyciszanie: kafelek w szybkich ustawieniach, ikony w powiadomieniu (build 23, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel uznał tekstowy przycisk „Mute / Unmute” z buildu 14 za mało elegancki (widoczny dopiero
po rozwinięciu powiadomienia) i wybrał kafelek plus ikony.

- **Kafelek „Read aloud”** w szybkich ustawieniach (`ReadAloudTileService.kt`, wpis w manifeście
  modułu), jak latarka: włączony = czyta, wyłączony = wyciszone („Muted”). Działa, póki działa usługa
  czytania (ten sam czas życia co powiadomienie, czyli przy „Keep reading with the screen off”);
  inaczej jest wyszarzony („Orca is not reading”). Dotknięcie idzie tą samą drogą co przycisk w
  powiadomieniu (`ReadAloudControls` → `onMuteToggle` → JS), wyciszenie dalej żyje w pamięci JS.
  Działa też przy zablokowanym ekranie.
- Settings → Read aloud → AUTO-READ → **„Add the Quick Settings tile”** (`speech/quick-settings-tile-row.tsx`):
  na Androidzie 13+ systemowe okno „dodać kafelek?” (`requestAddTileService`); na starszym — opis,
  jak dodać ręcznie (ołówek w panelu).
- **Powiadomienie w stylu odtwarzacza** (`Notification.MediaStyle`, bez sesji multimediów), żeby
  przyciski były ikonami widocznymi bez rozwijania: głośnik (przekreślony, gdy wyciszone) i — tylko
  podczas czytania — Stop (zdarzenie `onStopReading` → `stopSpeaking`). Czytnik zgłasza „czytam /
  nie czytam” synchronicznie z `emit()` w `speech/reply-speaker.ts` (`setSpeaking`), nie z renderu,
  żeby działało przy zgaszonym ekranie. Bez sesji multimediów Android rysuje to jak zwykłe
  powiadomienie, nie jako odtwarzacz w szybkich ustawieniach, a przyciski słuchawek i kierownicy
  zostają przy aplikacji z muzyką. **Od buildu 24** zmienione — zob. sekcja niżej: `setReaderState`
  zamiast `setSpeaking`, `onReaderControl` zamiast `onStopReading`, osobna sesja multimediów na czas
  czytania.
- Ikony: wektorowe Material Icons (`res/drawable/orca_voice_*.xml`, licencja Apache 2.0).
- Napisy (kafelek, powiadomienie) po angielsku, jak reszta interfejsu aplikacji.

## Sterowanie czytaniem, powtórka, wznawianie, słuchawki, linki (build 24, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Punkty 1, 2, 3 i 5 z listy pomysłów właściciela (2026-10-28) plus jego prośba o słowo „link”.

- **Przyciski słuchawek i kierownicy** (`ReadAloudMediaSession.kt`): podczas czytania pauza /
  wznowienie, następna, poprzednia wiadomość. Android daje te przyciski sesji aplikacji, która
  ostatnio zaczęła grać dźwięk, a mowa gra w procesie silnika TTS — dlatego na starcie czytania
  gramy u siebie 0,1 s ciszy (`ReadAloudChime.silence`). Sesja istnieje tylko, gdy jest co czytać,
  i znika 10 minut po pauzie, więc potem przyciski wracają do muzyki. Wyświetlacz auta pokazuje
  nazwę projektu. Niesprawdzone, czy każde auto to respektuje.
- **Powiadomienie** (`ReadAloudService.kt`): podczas czytania Poprzednia, Pauza/Wznów, Następna
  (widoczne bez rozwijania), po rozwinięciu też Stop i głośnik; bez czytania „Powtórz” (ostatnia
  wiadomość) i głośnik. Tekst: „Reading · projekt · 2 more waiting”, „Paused…”. Powiadomienie jest
  tylko przy „Keep reading with the screen off”. W aplikacji obok Stop jest Pause / Resume.
- **Poprzednia** jak w odtwarzaczu (`speech/reader-model.ts`): po 3 s czytania wiadomość od początku,
  wcześniej poprzednia wiadomość, bez czytania ostatnia przeczytana; przerwana wraca po niej.
  (Od buildu 53 zawsze poprzednia wiadomość.)
  Historia: 10 ostatnich wiadomości, bez próbek z ustawień. **Pauza** trzyma kolejkę — nowe
  wiadomości czekają.
- **Wznawianie po rozmowie i dyktowaniu**: chwilowa utrata fokusu audio (`LOSS_TRANSIENT`) już nie
  kasuje czytania. `ReadAloudSpeech.kt` zatrzymuje mowę, ale zostawia prośbę o fokus („held”), więc
  Android oddaje go po rozmowie („regained”), a czytnik powtarza przerwany kawałek (≤ 300 znaków).
  Po więcej niż 10 minutach czytanie się kończy (wiadomość zostaje do „Powtórz”); to samo, gdy fokus
  nigdy nie wróci (`expireHolds` przy odpytywaniu). Trwała utrata (np. włączona muzyka) dalej kończy
  czytanie.
- **„Only with headphones or a car”** (Settings → Read aloud → AUTO-READ, domyślnie wyłączone, klucz
  `orca:voiceHeadphonesOnly`): auto-czytanie przez głośnik telefonu milczy (wiadomość pominięta, w
  dzienniku „skipped: no headphones”); przycisk Read czyta zawsze. Odłączenie słuchawek / auta w
  trakcie (`ACTION_AUDIO_BECOMING_NOISY`) wstrzymuje czytanie, powrót (`AudioDeviceCallback`) je
  wznawia, jeśli minęło mniej niż 10 minut. Za „prywatne” wyjście uznajemy słuchawki przewodowe, BT
  (także głośnik BT — nie da się go odróżnić od auta), USB, aparaty słuchowe, LE Audio, AUX
  (`ReadAloudOutput.kt`).
- **Linki** (Settings → Read aloud → LINKS, klucz `orca:voiceLinks`): „link” + tekst (domyślnie),
  „link” + tekst + strona (`who.int`), sam tekst (jak do buildu 23), pomijanie. Goły adres to
  „link” (z opcją strony: „link example.com”). Słowo „link” idzie przez `READER_WORDS` w
  `speech/reader-words.ts` (od buildu 25; wcześniej `PLACEHOLDERS` w `speech/speech-text.ts`). Dotyczy przycisku Read i auto-czytania.
- Kod JS: stan czytnika i akcje w `speech/reply-speaker.ts`, reguły w `speech/reader-model.ts`,
  przyciski i synchronizacja opcji w `speech/reader-controls.ts`, opcje w
  `speech/reading-preferences.ts`. Zdarzenia dźwięku z modułu: `onAudioEvent` w `speech/tts-engine.ts`.

## Słowa czytnika w języku głosu (build 25, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel zauważył, że komunikat „agent czeka” źle brzmi. Słowa, które czytnik dodaje od siebie
(pominięty kod i tabela, „link”, czekanie agenta, próbka głosu), szły według języka **interfejsu
telefonu** i tylko po polsku albo angielsku, a czyta je głos w języku ustawień mowy — przy różnych
ustawieniach polski głos czytał angielskie zdanie albo odwrotnie. To też blokowało zgłoszenie
czytania do Orki (wszystko poza polskim słyszałoby angielski).

- Teraz te słowa są w języku **głosu, który czyta**: wybranego w Settings → Read aloud → Voice
  albo domyślnego głosu silnika („Phone setting”). `ReadAloudSpeech.kt` zapisuje ten język
  (`language` w SharedPreferences `orca-voice-speech`) przy starcie silnika, zmianie głosu i
  otwarciu listy głosów; JS czyta go synchronicznie z `getSpeechOptions().language`.
- Języki: te, na które przetłumaczony jest desktop Orki (angielski, chiński, japoński, koreański,
  hiszpański, francuski, portugalski), plus polski — `speech/reader-words.ts` (`READER_WORDS`).
  Głos w innym języku (np. włoski) dostaje angielski. Zanim silnik raz ruszy (pierwsze czytanie
  po instalacji), działa jak dawniej: język telefonu; wtedy też silnik jest uruchamiany w tle.
- Próbka głosu w ustawieniach jest już jednojęzyczna (wcześniej „Test czytania odpowiedzi. Test
  reading replies aloud.”).
- Zdania kończone „。！？” (chiński, japoński) nie dostają już dodatkowej kropki.
- Sama odpowiedź agenta szła jednym głosem — od buildu 26 zdania w innym języku mają własny głos
  (niżej).

## Inne języki własnym głosem (build 26, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel chciał, żeby angielskie fragmenty odpowiedzi nie były czytane polskim głosem.

- Settings → Read aloud → VOICE → **„Other languages in their own voice”** (domyślnie włączone,
  klucz `orca:voiceLanguageVoices`). Dotyczy przycisku Read i auto-czytania.
- Tekst do czytania jest dzielony na zdania (`speech/language-segments.ts`). Język zdania
  zgaduje **telefon** — wbudowane rozpoznawanie języka Androida 10+ (`TextClassifier.detectLanguage`,
  bez internetu; `ReadAloudLanguage.kt`, jedno wywołanie na wiadomość). Liczy się tylko pewność
  ≥ 0,8 i zdania od 4 słów (albo 4 znaków chińskich/japońskich/koreańskich). Gdzie telefon nie
  umie (starszy Android), zgaduje sam tekst: pismo CJK albo polski/angielski po typowych słowach
  i polskich literach.
- **Ostrożnie, bo koszt jest nierówny:** obcy głos czytający polski brzmi dużo gorzej niż polski
  głos czytający angielski. Dlatego: zdanie wyraźnie polskie (polskie litery, „się”, „że”…) zostaje
  przy głosie czytnika, nawet gdy telefon twierdzi inaczej; zdanie niepewne albo krótkie też.
  Wyjątek: krótkie zdanie między dwoma angielskimi („Done.”) idzie angielskim, żeby głos nie
  skakał. Pojedyncze angielskie słowa w polskim zdaniu („build”, „test passed”) zostają w
  polskim głosie.
- Kolejne zdania w jednym języku idą jednym kawałkiem; kawałek niesie język (`Piece.language`).
  `ReadAloudSpeech.kt` przed wypowiedzią ustawia głos tego języka i zaraz po niej wraca do głosu
  czytnika (silnik bierze głos z każdą wypowiedzią w chwili kolejkowania). Głos: tylko offline i
  zainstalowany — wybór silnika dla języka, inaczej z regionu telefonu, inaczej pierwszy. Brak
  takiego głosu → czyta głos czytnika, jak dawniej.
- Niesprawdzone na telefonie: jak pewne jest rozpoznawanie Androida na tekstach agenta (mieszanka
  polskiego z terminami) i czy przełączanie głosu nie robi przerw między kawałkami.

## Pauza wznawia od słowa (build 27, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel zgłosił: pauza działała jak stop, a wznowienie zaczynało od początku (kawałka do 300
znaków, więc krótka wiadomość szła od nowa). Silnik mowy Androida nie ma pauzy, tylko stop.

- `ReadAloudSpeech.kt` słucha `onRangeStart` (Android 8+): silnik podaje, które słowo właśnie
  czyta. Moduł zwraca je funkcją `spokenOffset(id)`; `speech/tts-engine.ts` pamięta, która
  wypowiedź jest czytana (zerowane przy wysłaniu nowej i po jej końcu, żeby pauza między kawałkami
  nie wzięła pozycji z poprzedniego).
- `speech/reply-speaker.ts`: przy pauzie (też przerwie na rozmowę, odłączeniu słuchawek) zapisuje
  pozycję w kawałku, wznowienie czyta kawałek od tego słowa. Kolejna pauza liczy się od miejsca, od
  którego wznowiono. Silnik, który nie podaje słów, wznawia jak dawniej od początku kawałka.
- Budowanie kawałków przeniesione do `speech/reply-pieces.ts` (limit 300 linii w pliku, jak w Orce).

## Szybka pierwsza odpowiedź i ta sama odpowiedź drugi raz (build 28, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: odpowiedź w nowej sesji (agent odpisał w 4 s) nie została przeczytana.

- Przyczyna: `findNewReplies` traktował panel widziany pierwszy raz jako stary i tylko zapisywał
  jego odpowiedź — żeby po włączeniu auto-czytania nie czytać historii. Sesja, która powstała i
  skończyła turę między dwoma odpytaniami (3 s na ekranie, 15 s w tle), wpadała w ten wyjątek.
- Teraz tylko **pierwsze spojrzenie na dany host** (po włączeniu auto-czytania albo gdy host się
  połączył) zapisuje panele bez czytania; panel, który pojawi się później, to nowy agent i jego
  gotowa odpowiedź jest czytana.
- Odpowiedź rozpoznajemy po tekście **i chwili końca tury** (`mainAgent.stateStartedAt`, zmienia się
  tylko przy zmianie stanu) — ta sama odpowiedź w kolejnej turze też jest czytana (wcześniej nie,
  bo tekst się nie zmienił).

## Poprzednia / Następna wyszarzone, gdy nie ma dokąd (build 28, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: przyciski Poprzednia i Następna w powiadomieniu były aktywne, choć nie było wcześniejszej
ani czekającej wiadomości.

- `speech/reply-speaker.ts` podaje modułowi `canPrevious` (w historii jest wiadomość przed obecną) i
  `canNext` (coś czeka w kolejce) — `setReaderState` ma dwa nowe argumenty.
- Powiadomienie (`ReadAloudService.kt`): brakujący kierunek ma przyciemnioną ikonę
  (`orca_voice_previous_off` / `orca_voice_next_off`, alfa 0,38) i nic nie robi — przyciski nie
  zmieniają miejsc.
- `ReadAloudMediaSession.kt`: `ACTION_SKIP_TO_PREVIOUS/NEXT` tylko, gdy jest dokąd — wyświetlacz auta
  może je wtedy wyszarzyć. Przycisk słuchawek dalej działa jak dawniej (Poprzednia bez wcześniejszej
  wiadomości czyta obecną od początku).

## Mowa do nagrania ekranu (build 29, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel nagrywał film do zgłoszenia w Orce: nagranie ekranu nie miało dźwięku mowy, a nagrywanie
z mikrofonem uciszało Orkę.

- Przyczyny: nagrywanie ekranu (AudioPlaybackCapture) zapisuje tylko dźwięk typu multimedia, gra i
  nieznany — komunikatów nawigacji (`USAGE_ASSISTANCE_NAVIGATION_GUIDANCE`, nasz wybór dla auta)
  nie. Nagrywanie z mikrofonem to aktywne nagranie, a czytnik czeka, aż mikrofon będzie wolny
  (build 13).
- Settings → Read aloud → VOICE → **„Let screen recordings capture speech”** (domyślnie wyłączone,
  SharedPreferences `recordable` w `orca-voice-speech`): mowa i dźwięk przed wiadomością grają jako
  `USAGE_MEDIA`, więc nagranie ekranu je zapisuje. Działa od następnej wypowiedzi. Po nagraniu
  wyłączyć — w aucie lepszy jest tryb nawigacji.
- Tylko w forku, nie w zgłoszeniu do Orki.

## Plik w czacie po `v1.4.243` (build 30, 2026-10-28)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Po buildzie 22 właściciel nie mógł wybrać PDF-a: plus w czacie otwierał od razu galerię zdjęć.

- Przyczyny: w `v1.4.243` plus → „Files” jest **tylko w czatach strukturalnych** (`agent-session`);
  czat Claude'a w terminalu (zwykły u właściciela) ma sam wybór zdjęć — upstream mówi to wprost
  (`MobileNativeChatComposer.tsx`: „A terminal-backed chat has only photos to add”). Do tego
  **desktop właściciela stoi na `v1.4.229`** (sprawdzone 2026-10-28: `Orca.exe` 1.4.229, ostatnia
  pobrana aktualizacja z 18.10), więc i czat strukturalny nie dostałby „Files”.
- Teraz plus w czacie terminalowym otwiera arkusz z oficjalnymi wierszami „Photos” i „Files”
  (`file-attach/terminal-chat-attach-actions.ts`). W czacie strukturalnym nasze „Files” wchodzi
  tylko, gdy host nie dał oficjalnego. Wybór plików to oficjalne `useMediaPicker().pickFiles()`
  (dowolny typ, kilka naraz, ≤ 18 MB, z nazwą — także na wbudowanej stronie).
- Wysyłka jak w buildzie 19: `clipboard.*ImageUpload`, ale z `fileName`. Desktop od `v1.4.243`
  zapisuje plik pod jego nazwą (`%TEMP%\orca-paste-<uuid>\raport.pdf`) i szkic dostaje
  `[File from my phone "raport.pdf", saved on this computer as `…`]`. Starszy desktop nazwę
  pomija (zapisuje `orca-paste-<czas>-<uuid>.png`) — wtedy wraca tekst z prośbą o kopię jako .pdf
  (`hostKeptFileName` w `file-attach/chat-file-reference.ts`).
- Wstawki: kontekst w `session/MobileSessionActiveContent.tsx`, arkusz i blokada Send podczas
  wysyłania w `session/native-chat/composer/MobileNativeChatComposer.tsx`; mock haka w
  `vitest.setup.ts` (sięga do pickerów Expo).
- Desktop właściciela zaktualizowany do `v1.4.245` (2026-10-30).

## „Read” w jednej linii z kopiowaniem i godziną (build 31, 2026-10-29)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: przycisk „Read” wygląda na niższy od sąsiadów. Pomiar zrzutu: środki elementów są
równe (±0,5 px), ale „Read” miał czcionkę 10 (godzina 12) i ikonę 13 (kopiowanie 14), więc jego linia
bazowa była inna, a małe litery wyglądały na przesunięte w dół. Teraz etykieta ma typ godziny
(`metaSize` ze skalą tekstu czatu i tą samą interlinią), ikona 14 — `MobileNativeChatMessage.tsx`
przekazuje `fontScale` do `MobileReplyReadButton`.

## Stały układ przycisków, pauza czytania automatycznego (build 32, 2026-10-29)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: po dodaniu Play, Pauzy, Poprzedniej, Następnej, Powtórki i wyciszenia działanie było mało
czytelne — przyciski zmieniały miejsca. Przyjęta propozycja:

- **Powiadomienie** (`ReadAloudService.kt`): zawsze pięć przycisków w tej samej kolejności —
  Poprzednia, Play/Pauza, Następna (widoczne bez rozwijania), Stop, czytanie automatyczne.
  Nieaktywny jest przyciemniony (`*_off`, alfa 0,38) i nic nie robi. Osobnej Powtórki nie ma: gdy nic
  nie jest czytane, Play czyta ostatnią wiadomość jeszcze raz (`playReading` w
  `speech/reply-speaker.ts`).
- **Wyciszenie → pauza czytania automatycznego** (`speech/auto-read-pause.ts`, dawniej
  `auto-read-mute.ts`): nowe wiadomości (także „agent czeka”) **czekają w kolejce** zamiast przepadać,
  a czytana wiadomość pauzuje się w miejscu. Play czyta jedną czekającą (albo dokończa wstrzymaną),
  Następna przechodzi do kolejnej; wznowienie czyta dalej od słowa i wszystko, co czekało. Tekst
  powiadomienia: „Auto-read paused · 2 waiting”. Ikona: Material „record_voice_over” /
  „voice_over_off” (głowa z falą głosu, przekreślona przy pauzie) zamiast głośnika, który wyglądał na
  ściszanie. To samo na kafelku („Paused”) i w ustawieniach („Pause auto-read”). Po restarcie Orki
  pauza znika (jak wyciszenie).
- Przycisk Read w czacie przerywa czytaną wiadomość, ale **nie kasuje kolejki**.
- Play/Następna naciśnięte ręcznie czytają też przez głośnik przy „Only with headphones”.
- Granie jednego kawałka z ponowieniem wydzielone do `speech/piece-player.ts` (limit linii pliku).
- Zdarzenie modułu `onMuteToggle` → `onAutoReadToggle`, funkcja `setMuted` → `setAutoReadPaused`.

## Bez dziennika w ustawieniach (build 33, 2026-10-29)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: dziennik czytnika na dole Settings → Read aloud nie jest już potrzebny. Zniknął razem ze
zbieraniem stanu (`recordSpeechDiagnostics`: ostatnie sprawdzenie, hosty, usługa, tyknięcia).
`logSpeechEvent` w `speech/speech-diagnostics.ts` pisze teraz kroki czytnika do logu aplikacji
(`adb logcat`, znacznik `[read-aloud]`) — na wypadek, gdyby telefon znowu milczał. Numer buildu
dalej widać przy aktualizacji aplikacji.

## Poprawki po przeglądzie kodu (build 34, 2026-10-29)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel zlecił przegląd zgłoszenia stablyai/orca#35166 i poprawienie wszystkiego, co wyszło. Te same
poprawki są w zgłoszeniu (commit `ebaffe3fa5` na gałęzi `read-aloud`); tu przeniesione z zachowaniem
rzeczy tylko z forka (wbudowana strona, przełącznik nagrywania ekranu, napis „Read”, limit 18).

- **Czytnik:** Read na wiadomości czekającej w kolejce nie przeczyta jej drugi raz; pauza czytania
  automatycznego w czasie rozmowy zostaje po rozmowie; „Pomijam fragment kodu.” zawsze głosem czytania;
  japoński z kaną to japoński; próbka w ustawieniach pauzuje czytanie zamiast je kasować; kod w tekście
  skracany do nazwy pliku tylko, gdy wygląda na ścieżkę; linki nie zjadają nawiasów, obrazki czytane
  tekstem alternatywnym; Poprzednia aktywna, gdy wiadomości czekają.
- **Czytanie automatyczne:** kanały czatu otwierają się na nowo po ponownym połączeniu z komputerem,
  nie biorą błędnego „snapshotu” za historię i nie czytają drugi raz tego, co już padło; odpowiedź
  końcowa, której kanał nie przeczytał, czyta się po dwóch sprawdzeniach. Każda odpowiedź ma własne id
  (`paneKey@czas`), więc przy pauzie nie wypierają się w kolejce. Zawieszone sprawdzenie zastępowane
  po 60 s. `worktree.ps` przez typowaną operację `worktreeCatalogRead` (nowe `speech/auto-read-agent-rows.ts`,
  `speech/chat-feed-target.ts`).
- **Moduł Androida:** brak działającego silnika mowy nie wiesza czytania; zwykłe zatrzymanie nie
  przebudowuje silnika (koniec przerwy po pauzie i utraty głosów innych języków); w czasie rozmowy
  telefonicznej mowa czeka na fokus audio zamiast mówić do ucha; bezpieczne zatrzymanie usługi tuż po
  starcie; przyciski słuchawek na Androidzie 7; mikrofony nie liczą się jako słuchawki.
- **Ustawienia i mostek:** `MobileSwitch` i wspólne style ustawień głosu; kolory nadążają za trybem
  jasnym/ciemnym; przycisk Read widoczny (wyszarzony) już w trakcie pisania odpowiedzi, więc wiersz nie
  skacze; akcja `stop` czasownika `native.speech.control` usunięta (nikt jej nie wołał), strona woła go
  przez `useNativeVerbs`; limit tekstu 81 920 znaków; test limitu uprawnień liczy z limitu (18).

## Tabele, przykłady w ustawieniach, krótsze powiadomienie, bez kafelka (build 35, 2026-10-29)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel po zainstalowaniu buildu 34:

- **Tabele czytane na głos** (`speech/speech-tables.ts`): użytkownicy nie będą mieli umiejętności
  voice-mode, więc agent odpowie tabelą. Nowa sekcja TABLES (`orca:voiceTables`): wiersz po wierszu z
  nazwami kolumn („Day: Tuesday, Run: Intervals.”, domyślnie), same wartości (nagłówek raz, jako
  pierwszy wiersz) albo „Table skipped.” jak dotąd. Tabela bez wiersza `|---|` czytana samymi
  wartościami; puste komórki pomijane, `\|` zostaje w komórce.
- **Przykład po wybraniu opcji** linków i tabel: czytane zdanie i tabelka w języku głosu
  (`linkSample`, `tableSample` w `speech/reader-words.ts`); opisy opcji pokazują, co słychać.
- **Test voice** jako przycisk na końcu sekcji VOICE; próbka zależy od języka głosu („Tak będą
  brzmiały odpowiedzi.”).
- Sekcja CONTROLS (samo objaśnienie) usunięta. Gdy czytanie automatyczne jest wyłączone, jego opcje
  (pauza, ekran wyłączony, „agent czeka”, słuchawki, WHAT TO READ, PROJECT NAME, SOUND) są wyszarzone.
  Wiersze opcji w `speech/read-aloud-setting-rows.tsx`, listy w `speech/read-aloud-choices.ts`.
- **Kafelek w szybkich ustawieniach usunięty** w całości (`ReadAloudTileService`, wpis w manifeście,
  `requestAddTile`) — pauzę ma powiadomienie.
- **Powiadomienie:** tytuł „Auto-read active” / „Auto-read paused” zamiast „Orca” i „Reading agent
  replies aloud”; druga linijka tylko, gdy coś jest czytane albo czeka („Reading · projekt”, „2
  waiting”). Przy pauzie czytania automatycznego zwinięte powiadomienie pokazuje tylko przycisk
  wznowienia. `start` modułu bierze już tylko `tickMs`.

## Powiadomienie znika po wyłączeniu czytania automatycznego (build 36, 2026-10-30)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: wyłączenie czytania automatycznego nie zdejmowało powiadomienia. Usługa się zatrzymywała,
ale tuż przed zatrzymaniem JS kazał odświeżyć powiadomienie (stan pauzy, a przy wyłączeniu też stan
czytnika). Gdy odświeżenie trafiło na wątek główny już po tym, jak Android zdjął powiadomienie usługi,
`notify` wystawiało je od nowa jako zwykłe, nieusuwalne — i zostawało bez usługi. Teraz:

- `stop` usługi od razu przestaje odświeżać powiadomienie, a `onDestroy` je kasuje;
- `background-reading.ts` wysyła stan pauzy tylko wtedy, gdy usługa ma działać.

## Ikona pauzy czytania automatycznego: dymek (build 37, 2026-10-30)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: głowa z falą głosu (przekreślona przy pauzie) wyglądała, jak głośnik wcześniej, na
wyłączenie czytania, a nie na pauzę. Z kilku propozycji wybrał parę Material Symbols „auto_read_pause”
/ „auto_read_play”: dymek rozmowy z dwiema kreskami pauzy albo z trójkątem. Ikona pokazuje, co
przycisk zrobi, jak sąsiedni Play / Pause: przy czytaniu automatycznym dymek z pauzą, przy pauzie dymek
z trójkątem (sam on w zwiniętym powiadomieniu). Pliki `orca_voice_auto_read_pause.xml` /
`orca_voice_auto_read_play.xml` (ścieżki z widoku 0 −960 960 960, stąd przesunięcie grupy o 960).

**Build 38 (2026-10-30):** właściciel chce, żeby ikona pokazywała **stan**, a nie to, co zrobi
dotknięcie — odwrotnie: przy czytaniu automatycznym dymek z trójkątem, przy pauzie dymek z pauzą
(sam on w zwiniętym powiadomieniu). Etykiety dostępności dalej mówią, co zrobi dotknięcie.

## Poprawki z recenzji CodeRabbita (build 39, 2026-10-30)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Automatyczny recenzent zgłoszenia do Orki (#35166) znalazł drobiazgi; te same poprawki są w forku:

- gdy JS aplikacji znika (przeładowanie), moduł zatrzymuje mowę i usługę, zamiast trzymać blokadę
  uśpienia bez nikogo, kto by nią sterował;
- sesja multimediów zwolniona po 10 minutach pauzy nie wraca przy każdej zmianie statusu (nowa
  czekająca wiadomość), tylko przy wznowieniu czytania; zmiany statusu w pauzie nie przedłużają
  już tych 10 minut;
- opis wyłączonego „Pause auto-read” mówi o stanie wyłączonym („Off — new messages are read as
  they arrive…”);
- odpowiedź przycięta do limitu mostka (81 920 znaków) zamyka urwany blok kodu, żeby kod nie był
  czytany (`limitedMarkdown` w `platform/reply-speech.web.ts`).

**Build 40 (2026-10-30), druga runda CodeRabbita:**

- Previous nie czyta dwa razy wiadomości, która jednocześnie czeka w kolejce;
- bez „Keep reading with the screen off” czytanie automatyczne kończy się, gdy Orka schodzi z
  ekranu (jak mówi opis opcji); to, co włączył przycisk Read, czyta dalej (`stopAutoReading`);
- „Keep reading with the screen off” i „Only with headphones or a car” są ukryte, gdy nie ma
  natywnego czytnika (iOS), bo nic by tam nie robiły;
- zamknięcie Orki z listy aplikacji zatrzymuje też mowę;
- budowanie wypowiedzi z odpowiedzi przeniesione do `reply-pieces.ts` (limit 300 linii).
- Nie zmienione: Previous przy pierwszej wiadomości zostaje wyszarzony (wybór właściciela), choć
  CodeRabbit proponował, żeby wtedy zaczynał ją od nowa.

## Plik w czacie: ta sama linijka co w zgłoszeniu do Orki (build 41, 2026-10-30)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Dodawanie plików jest zgłoszone do Orki ([#36361](https://github.com/stablyai/orca/pull/36361), szkic).
Ten build to wersja testowa do nagrania filmu. Zgłoszenie stoi na nowszej bazie Orki (w `v1.4.243` nie
ma jego magazynu szkiców), więc do forka przeszło to samo zachowanie, nie ten sam kod:

- Linijka w szkicu: ``[File from my phone, saved on this computer as `…`]``, bez osobnej nazwy (jest
  w ścieżce). To nie wzmianka `@`: Claude Code podaje modelowi przy wzmiance tylko rozmiar PDF-a. W
  próbie z `claude -p` tekst znalazł 3 na 5 razy przez `@`, 5 na 5 z samej ścieżki i 10 na 10 z tej
  linijki.
- Plik wraca do czatu, który o niego poprosił, także gdy w trakcie wysyłania zmienisz kartę.
- Błąd jednego pliku nie kasuje pozostałych, a komunikat podaje jego nazwę.
- Różnica: przy desktopie, który nie zachowuje nazw, fork dalej prosi agenta o kopię z właściwym
  rozszerzeniem, a zgłoszenie odmawia wysłania.

Do filmu potrzebny jest desktop co najmniej `v1.4.243`; desktop właściciela ma `v1.4.245` od 2026-10-30.

## Bez odpowiedzi z zagnieżdżonych sesji i bez „zaraz wrócę” (build 42, 2026-10-31)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel przy „Final replies only” słyszał urywki z sesji, która testowała wtyczkę. Rozumowania
czytnik nie czyta, a wiadomości ze środka tury przy tej opcji nie przechodzą: to były dwie inne rzeczy.

- **`claude -p` uruchomiony w panelu Orki melduje się jako ten panel.** Dziedziczy `ORCA_PANE_KEY` i
  `CLAUDE_CONFIG_DIR`, więc jego hooki idą do Orki jak hooki agenta panelu. Zmierzone: wiersz
  `worktree.ps` przechodzi na `done` z odpowiedzią zagnieżdżonej sesji i tak stoi, aż skończy się
  polecenie agenta, a panel zgłasza numer zagnieżdżonej sesji. Host chroni przed tym tylko Codexa i
  Groka (`server-foreign-turn-hook.ts`), a desktopu nie zmieniamy.
- `speech/nested-session-guard.ts`: czytnik pamięta sesję panelu (od pierwszego `working` albo
  odpowiedzi). Odpowiedź z innej sesji odpada tylko wtedy, gdy zapis sesji panelu kończy się wywołaniem
  narzędzia albo jego wynikiem (`nativeChat.readSession`, koszt tylko w tym rzadkim przypadku).
  Odpowiedź z tej samej sesji idzie bez dodatkowego pytania i bez opóźnienia. Bez dowodu (błąd
  odczytu, brak sesji) odpowiedź jest czytana: zgubiona odpowiedź kosztuje więcej niż przypadkowa.
- Odpowiedź z tej samej sesji, gdy panel już wrócił do pracy: wyścig, zagnieżdżona sesja skończyła się
  między `worktree.ps` a `session.tabs.list`. Też sprawdzana po zapisie sesji panelu.
- Agent ubity w trakcie polecenia wygląda na zajętego na zawsze. Sesja, która ma w zapisie więcej niż
  jedno polecenie użytkownika, przejmuje wtedy panel; koszt to pierwsza odpowiedź nowej sesji.
- Strumienie czatu przy „Every message” też zostają na sesji panelu (`isNested` w `sync`).
- **Tura zakończona przy pracującym podagencie** („Zaraz wrócę z odpowiedzią”): `findNewReplies` nie
  czyta jej, póki podagent ma stan `working`, `blocked` albo `waiting`, i nie zapisuje jej jako
  przeczytanej. Agent budzi się po podagencie, a końcem tej tury jest prawdziwa odpowiedź; gdyby się
  nie obudził, tekst zostanie przeczytany po końcu podagenta.
- Sprawdzone na prawdziwych zapisach sesji przez dekoder Orki: zapis w chwili uruchamiania
  zagnieżdżonych sesji jest „w trakcie”, pięć zakończonych sesji nie.
- **Znane braki:** zagnieżdżona sesja przy agencie, który już skończył turę (test w tle), zostanie
  przeczytana, bo nic nie odróżnia jej od nowej sesji w panelu. Tura zakończona przy poleceniu w tle
  (nie podagencie) też: serwer deweloperski działa bez końca, więc nie można na niego czekać.
- Tylko w forku, nie w zgłoszeniu do Orki.

## Kolejka jak w odtwarzaczu, przycisk Read poza kolejką (build 43, 2026-10-31)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: Stop kasował kolejkę, a ręczny Read mieszał się z nią, choć powinien tylko pojawiać się w
powiadomieniu z pauzą. Całość ma działać jak odtwarzacz audio.

- **Stop nie kasuje kolejki** (`stopReading`). Gdy coś czeka, wiadomość wraca na swój początek, stan to
  `stopped` („Stopped · projekt · 2 more waiting”), a nic nie czyta się samo, także nowe wiadomości.
  Rusza Play (ta wiadomość od początku, potem reszta) albo Następna / Poprzednia. Gdy nic nie czeka,
  czytnik jest bezczynny jak dawniej i nowe wiadomości czytają się od razu: inaczej zatrzymanie jednej
  niechcianej wiadomości wyłączałoby czytanie, aż się jej wysłucha. Stop jest wyszarzony, gdy nie ma
  czego zatrzymać. W aplikacji zostaje pastylka Play, bo powiadomienia może nie być.
- **Read poza kolejką** (`readOutsideQueue`). Czyta od razu, ale nie wchodzi do historii, więc
  Poprzednia do niego nie wraca, a Play po nim nie powtarza go. W powiadomieniu Pauza i Stop działają,
  Poprzednia i Następna są wyszarzone; przy pauzie czytania automatycznego zwinięte powiadomienie
  pokazuje wtedy też Pauzę (`outsideQueue` w `setReaderState`). Wiadomość z kolejki, którą przerwał,
  czeka na swoim miejscu (`Parked`) i po nim czyta się dalej od słowa; wstrzymana albo zatrzymana taka
  zostaje. Nowe wiadomości czekają do jego końca. Pauza czytania automatycznego go nie zatrzymuje.
  Stop na nim daje ciszę, a przerwana wiadomość zostaje wstrzymana na swoim słowie. Read na wiadomości
  czekającej w kolejce albo właśnie czytanej dalej nie czyta jej dwa razy.
- **Kolejki nie kasują też zdarzenia systemowe** (`endReading`): inna aplikacja zabierająca dźwięk na
  stałe i rozmowa dłuższa niż 10 minut kończą czytaną wiadomość, ale to, co czeka, zostaje na Play albo
  następną wiadomość. Nie blokują czytania jak Stop, bo włączenie muzyki po cichu wyłączałoby czytanie
  automatyczne. Kolejkę kasuje już tylko wyłączenie czytania automatycznego i zejście z ekranu bez
  „Keep reading with the screen off” (`stopAutoReading`; ręczny Read czyta wtedy dalej).
- **Poprzednia:** wyszarzona, gdy przed obecną wiadomością nic nie czytano. Świeciła się też przy
  jednej wiadomości, bo ręczne Read trafiały do historii. Gdy czytano już inne wiadomości (historia: 10
  ostatnich), dalej cofa do nich, jak w odtwarzaczu; właściciel skłaniał się ku wyszarzeniu, ale
  rozstrzygnięcie zostawił zasadzie „jak w odtwarzaczu”.
- Moduł natywny: stan `stopped` (dla sesji multimediów jak pauza) i parametr `outsideQueue`. Stop w
  powiadomieniu zależy od stanu (`reading` albo `paused`).
- Wydzielone z `speech/reply-speaker.ts` (limit 300 linii): `speech/reader-interruptions.ts` (rozmowy,
  inne aplikacje, słuchawki) i `speech/reader-samples.ts` (próbki z ustawień). `repeatLast` wszedł do
  `playReading`, `stopSpeaking` zniknął (`stopReading`, `stopAutoReading`, `endReading`).
- **Znany brak:** powiadomienie dalej istnieje tylko przy włączonym czytaniu automatycznym i „Keep
  reading with the screen off”; bez nich ręczny Read ma tylko pastylki w aplikacji.
- Tylko w forku, nie w zgłoszeniu do Orki.

## Aktualizacja w aplikacji z paskiem postępu (build 45, 2026-10-31)

**Stan: sprawdzone na emulatorze (Android 16, prawdziwe pobieranie z GitHuba i instalacja),
niepotwierdzone na telefonie.** Build 44 powstał po drodze i nie został wydany: bez usługi z punktu
niżej wyjście z Orki przerywało pobieranie.

Właściciel: w jego aplikacji On the Road widać pasek pobierania i od razu rusza instalacja, a w Orce
trzeba było otwierać przeglądarkę. Pobieranie w aplikacji istniało od buildu 15, ale jedynym śladem
było ciche powiadomienie w tle. Drugie dotknięcie „Update” trafiało na „pobieranie już trwa”, a to
otwierało przeglądarkę. Do tego ekran blokady („Get Orca build N”) zawsze szedł przez przeglądarkę.

- **Nakładka** `app-update/VoiceUpdateOverlay.tsx` u dołu ekranu, nad nawigacją, więc widać ją też na
  stronach z desktopu: „Downloading update” z paskiem i procentami, potem system otwiera instalator.
  Stan i przejścia w `app-update/voice-update-installer.ts`, kolejne dotknięcia w trakcie nic nie robią.
- **Przeglądarka już nie jest zapasem.** Zostaje tylko dla kompilacji bez modułu natywnego, czyli poza
  naszymi buildami. Błąd pokazuje „Update failed” z przyczyną i „Try again”.
- **Instalator:** otwiera go JS, gdy Orka jest na ekranie, bo Android zabrania tego aplikacji w tle.
  Pobieranie skończone poza Orką czeka na powrót do niej, a powiadomienie „Tap to install” działa od
  razu. Po anulowaniu instalatora nakładka zostaje z „Install”, bez ponownego pobierania.
- **Zgoda na instalowanie** sprawdzana przed pobieraniem, jak w On the Road. Bez niej otwiera się
  systemowy ekran, a po powrocie ze zgodą pobieranie rusza samo.
- **Sprawdzanie:** przy każdym starcie, przy każdym wejściu do Settings i przy powrocie do Orki, jeśli
  minęła godzina (`VOICE_UPDATE_CHECK_INTERVAL_MS`, wcześniej doba). Sam „start” by nie wystarczył: z
  czytaniem w tle proces żyje całymi dniami.
- **APK z adresu wydania** (`releases/download/voice-b<N>/…`), nie z `latest/download/`: plik starszego
  buildu pod `latest/` to 404, gdy tylko wyjdzie nowszy (sprawdzone), a buildów bywa kilka dziennie.
  `version.json` dalej przez `latest/download/`.
- **Usługa pierwszoplanowa na czas pobierania** (`UpdateDownloadService`, typ `dataSync`, nowe
  uprawnienie `FOREGROUND_SERVICE_DATA_SYNC`, blokada uśpienia do 15 minut). Bez niej Android odcinał
  sieć po wyjściu z Orki: pobieranie padało z „Software caused connection abort”. Działało tylko przy
  włączonej usłudze czytania, która trzyma proces. Sprawdzone: wyjście z Orki i zgaszony ekran.
- `UpdateInstaller.kt`: pobiera do pliku `.part` i przenosi po sprawdzeniu długości, żeby urwane
  połączenie nie dało uszkodzonego APK. Nowe funkcje modułu: `openUpdateInstaller`,
  `canInstallUpdates`, `openInstallPermission`, zdarzenie `onUpdateDownload`.
- Wejście tej zmiany: aktualizacja **do** buildu 45 idzie jeszcze starą drogą, bo robi ją kod buildu 43. Nowy pasek widać od aktualizacji na kolejny build.
- **Test na emulatorze:** APK na telefon (tylko arm64) wywraca się na starcie
  (`couldn't find DSO to load: libreactnative.so`), także build 43, mimo tłumaczenia ARM. Trzeba
  zbudować x86_64: po `build-apk.ps1` w `mobile/android` `gradlew assembleRelease
  -PreactNativeArchitectures=x86_64` z `ORCA_VOICE_BUILD` niższym od wydanego numeru, to aplikacja sama
  zaproponuje prawdziwe wydanie z GitHuba. `adb emu network speed` nie spowalnia tego pobierania.
- Tylko w forku, nie w zgłoszeniu do Orki.

## Wydanie do testu aktualizacji (build 46, 2026-11-01)

Bez zmian w kodzie. Właściciel chciał wypróbować nową aktualizację na telefonie, a z buildu 45 nie
było na co aktualizować.

## Poprzednia aktywna, gdy wszystko przeczytane (build 47, 2026-11-01)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: w powiadomieniu Poprzednia była wyszarzona, gdy wszystkie wiadomości były przeczytane
(błąd). Od buildu 34 była aktywna bez czytania tylko wtedy, gdy coś czekało.

- `canGoPrevious` (`speech/reader-model.ts`): bez czytania Poprzednia jest aktywna, gdy w historii
  jest jakakolwiek wiadomość, i czyta ostatnią jeszcze raz, jak odtwarzacz po końcu albumu. Play
  robi wtedy to samo, jak dawniej.
- Sesja multimediów (słuchawki, auto) bez czytania i tak nie istnieje, więc tam nic się nie zmienia.
- W zgłoszeniu do Orki też: `4f89136a97` na gałęzi `read-aloud`, wypchnięte na prośbę właściciela.

## Jeden wiersz wersji w Settings (build 47, 2026-11-01)

**Stan: zbudowane, niepotwierdzone na telefonie.** Właściciel chciał zamiast dwóch wierszy („Version”
i „Check for updates”) jeden: po lewej „Version 0.0.59 (build 47)”, po prawej stan: „Checking…”,
„Up to date”, „Update to build 48”, „Couldn't check” albo „Check” przed pierwszym udanym sprawdzeniem.
Dotknięcie sprawdza, a gdy jest nowszy build, aktualizuje. Wynik zostaje do następnego sprawdzenia
(wcześniej znikał po 3 s, a potem było „Last checked …”). Karta na ekranie głównym bez zmian: już
pokazuje numer („Orca build 48 is available”) i aktualizuje tą samą drogą.
`settings/app-update-settings-rows.tsx`, `installedVersionLabel` w `app-update/app-update-runtime.ts`.

## Wydanie do testu aktualizacji (build 48, 2026-11-01)

Bez zmian w kodzie, jak build 46: test nowego wiersza wersji i paska z buildu 47.

## Orca v1.4.245 (build 49, 2026-11-01)

Fork przeniesiony z `v1.4.243` na `v1.4.245` (szczegóły w „Aktualizacja z upstream”). Z Orki
przychodzą m.in.: słowa z dyktowania widoczne na bieżąco, miernik głosu z licznikiem, koniec
dyktowania po minucie ciszy, tłumaczenia interfejsu, czytelniejszy kod i tabele w czacie, obrazy
z komputera w czacie. Do sprawdzenia na telefonie: czytanie na głos razem z nowym dyktowaniem
(oba biorą dźwięk), przycisk „Read”, załączanie plików, wiersz wersji w Settings.

## Dwie zaległe uwagi CodeRabbita (build 49, 2026-11-01)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Uwagi z 2026-10-30 do commita `5fe8b517e0` zgłoszenia, wtedy bez odpowiedzi. Właściciel: „Popraw”.

- **Bez czytania przy zgaszonym ekranie nic nie czyta się poza ekranem** (`use-auto-read-replies.ts`).
  Kanały czatu zostają otwarte, gdy Orka schodzi z ekranu, a wiadomość mogła przyjść, zanim Android
  wstrzymał JS. Przy zakresie „wszystkie wiadomości” zaczynała się wtedy czytać. Teraz kanał jej nie
  czyta; odpowiedź końcową czytnik bierze po powrocie, jak dawniej.
- **Zamknięcie Orki z listy aplikacji kończy też czytanie w JS** (`ReadAloudService.onTaskRemoved`).
  Usługa wyciszała mowę, ale JS mógł przeżyć zamknięcie i dalej pokazywać „Reading”. Teraz dostaje
  zdarzenie `interrupted`, jak przy muzyce, która zabrała dźwięk.

## Bez odpowiedzi, o które właściciel nie prosił (build 50, 2026-11-01)

**Stan: zbudowane, niepotwierdzone na telefonie.** Przy „What to read” = tylko końcowe właściciel
usłyszał cztery odpowiedzi z rzędu na jedną swoją wiadomość. Dwie były reakcją na koniec budowania w
tle, dwie na wiadomości od innej sesji Claude'a. Każda kończyła turę, więc każda była „końcowa”.

- Settings → Read aloud → **„Replies you did not ask for”**, domyślnie wyłączone (klucz
  `orca:voiceOtherTurnReplies`). Wyłączone: końcowa odpowiedź jest czytana tylko wtedy, gdy
  odpowiada na wiadomość właściciela.
- `speech/user-turn-guard.ts`: przed czytaniem czyta koniec transkryptu (40 wiadomości) i bierze
  ostatnią wiadomość użytkownika. Powiadomienie o zadaniu w tle widać w transkrypcie jako
  `<task-notification>` (rozpoznaje je `isKnownHarnessInjectedUserTurnText` z kodu Orki).
  Wiadomości od innej sesji w transkrypcie nie widać (Claude zapisuje ją jako `isMeta`, dekoder
  Orki ją pomija), więc wychodzi jako druga końcowa odpowiedź po tej samej wiadomości właściciela,
  a ta jest pomijana. Bez czytelnego transkryptu odpowiedź jest czytana.
- Koszt: odpowiedź na koniec budowania („build gotowy”) też milczy. Przy „wszystkie wiadomości”
  strumień czatu dalej czyta wiadomości z takich tur, opcja dotyczy odpowiedzi końcowych.

## Inne nagrania pauzują zamiast ściszać się (build 51, 2026-11-01)

**Stan: zbudowane, niepotwierdzone na telefonie.** Właściciel: czytanie wycisza inne media, np.
YouTube; „chciałbym, żebyś pauzował, nie wyciszał”.

- `ReadAloudSpeech.kt` prosi o fokus `AUDIOFOCUS_GAIN_TRANSIENT` zamiast
  `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`. Inne aplikacje dostają `LOSS_TRANSIENT`: YouTube czy Spotify
  pauzują i same grają dalej, gdy czytanie odda fokus (1,5 s po ostatnim kawałku). Ściszony film
  wcześniej mówił dalej pod czytaniem.
- Koszt: Pauza czytania, Stop i dłuższa przerwa między dwiema wiadomościami oddają fokus, więc
  film rusza na chwilę i znów staje, gdy przyjdzie następna wiadomość. Aplikacja, która na utratę
  fokusu nie reaguje, gra teraz pod czytaniem pełną głośnością (wcześniej system ściszał ją sam).

## Ściszanie i pauza razem (build 52, 2026-11-01)

**Stan: zbudowane, niepotwierdzone na telefonie.** Właściciel o aplikacjach, które nie pauzują:
„wyciszaj zawsze i próbuj pauzować”.

- `ReadAloudSpeech.kt` prosi o fokus w dwóch krokach: najpierw `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`
  (system sam ścisza aplikacje, które nie reagują na fokus), zaraz potem `AUDIOFOCUS_GAIN_TRANSIENT`
  (reszta dostaje `LOSS_TRANSIENT` i pauzuje). Android nie zamienia utraty fokusu na lżejszą
  (`FocusRequester.focusLossForGainRequest`), a ściszenie cofa dopiero, gdy aplikacja odzyska fokus,
  więc ściszona zostaje ściszona do końca czytania. Działanie oparte na kodzie AOSP, nie sprawdzone
  na telefonie właściciela (producent może to zmieniać).
- Gdy drugi krok zostanie odrzucony, czytanie idzie ze ściszeniem, a następny kawałek prosi o pauzę
  jeszcze raz. Prośba o ściszenie opóźniona przez rozmowę dostaje drugi krok po jej końcu.

## Cała odpowiedź z czatów Orki, Poprzednia zawsze wstecz (build 53, 2026-11-03)

**Stan: zbudowane, niepotwierdzone na telefonie.**

- **Czytanie automatyczne urywało się po 200 znakach** i od razu szła następna wiadomość, zawsze w
  tym samym miejscu; przycisk Read czytał tę samą wiadomość do końca. Dotyczy czatów Orki
  (`agent-session`, klucz panelu `structured-agent-session-<id>:…`), nie terminali: ich wiersz w
  `worktree.ps` niesie tylko jednolinijkowy podgląd (`AGENT_STATUS_MAX_FIELD_LENGTH` = 200,
  sprawdzone `orca worktree ps --json` na wiadomości o biletach do Parlamentu). Strumień czatu
  takich paneli nie obejmuje, więc czytnik brał podgląd. Teraz `speech/structured-reply-text.ts`
  czyta koniec historii czatu (`agentSession.history`, `tail`, 40 pozycji; skrócona kopia →
  `agentSession.item`) i bierze najnowszą odpowiedź głównego agenta tą samą funkcją, którą host
  robi podgląd. Używa jej tylko wtedy, gdy podgląd do niej pasuje; inaczej, i gdy czatu nie da się
  przeczytać, czyta podgląd jak dawniej.
- **Poprzednia** przechodzi do poprzedniej wiadomości, ile by bieżąca nie grała (właściciel:
  zamiast poprzedniej czytała bieżącą od początku). Zasada odtwarzacza „po 3 s od początku”
  usunięta; od początku tylko pierwsza wiadomość historii, przed którą nic nie ma.

## Budowanie

Nowy build do wydania (od 2026-11-30, prośba właściciela) robi jeden skrypt, a notatki wydania są
jego argumentem. Najpierw commit zmian, potem:

```powershell
pwsh -File voice\release.ps1 -Notes 'Pierwsza zmiana.' 'Druga zmiana.'
```

- Buduje APK (`build-apk.ps1`), dopisuje notatki na górę [RELEASE-NOTES.md](RELEASE-NOTES.md),
  commituje `build-number.txt` z notatkami jako „Orca Voice: build N”, wystawia wydanie z notatkami
  (`publish-github.ps1`) i instaluje je na telefonie (`install-phone.ps1`).
- Nie rusza, gdy w drzewie są niezacommitowane zmiany albo trwa inny build.
- `-NoPhone`: bez instalacji z komputera. `-NoPublish`: tylko build, notatki i commit.
  `-Trailer`: dopisek do commitu buildu.
- Notatki: zwięźle, po polsku, tylko to, co widać na telefonie. Wpisy są od buildu 120.

Sam build, bez wydania:

```powershell
pwsh -File voice\build-apk.ps1
```

Wynik: `voice\dist\orca-voice-<wersja>.apk` (ok. 55 MB, tylko arm64). Pierwsze budowanie trwa
długo (Gradle pobiera zależności, kompiluje C++), kolejne kilka minut.

Dwie poprawki pod Windows, wbudowane w skrypt (bez nich kompilacja C++ `react-native-worklets`
kończy się „ninja: manifest 'build.ninja' still dirty after 100 tries” — za długie ścieżki):

- `node_modules` w układzie płaskim (`pnpm_config_node_linker=hoisted`; lockfile bez zmian),
- CMake 3.31.6 z ninja 1.12 (`sdkmanager "cmake/3.31.6"`) wskazany w `android/local.properties`.
  Skrypt robi `expo prebuild --clean`, więc katalog `mobile/android/` jest za każdym razem generowany od nowa.

## Wydania na GitHubie (od buildu 20, 2026-10-25)

Właściciel uznał rozsyłanie z domowego serwera za błąd: fork może być publiczny, z GitHuba pobiera
się szybko i można się tą wersją dzielić. Fork: [tomaszklin/orca](https://github.com/tomaszklin/orca)
(prawdziwy fork na GitHubie, gałąź domyślna `voice`; do 2026-11-29 `tomaszklin/orca-voice`).

Od 2026-11-30 oba kroki robi `release.ps1` (sekcja „Budowanie”). Ręcznie, bez notatek:

```powershell
pwsh -File voice\build-apk.ps1
pwsh -File voice\publish-github.ps1
```

- „Co nowego” w wydaniu to wpisy z `RELEASE-NOTES.md` od poprzedniego wydania. Bez wpisu skrypt
  ostrzega i bierze tematy commitów.
- `publish-github.ps1` wypycha gałąź `voice` i znacznik `voice-b<N>`, potem tworzy wydanie „Orca fork
  build N” (do buildu 124 „Orca Voice build N”) z plikami `orca-voice-<wersja>-b<N>.apk` i
  `version.json` `{build, version, file, date}`, oznaczone jako najnowsze. Najpierw commit, potem publikacja — znacznik idzie na bieżący commit.
- Aplikacja (`app-update/voice-build-update-source.ts`) czyta
  `https://github.com/tomaszklin/orca/releases/latest/download/version.json`; adres
  `latest/download/<plik>` przekierowuje do pliku najnowszego wydania. APK pobiera od buildu 45 z
  adresu konkretnego wydania (`releases/download/voice-b<N>/<plik>`).
- Build 19 jest na GitHubie, ale sam jeszcze pyta serwer HAL. Build 20 wystawiony też na HAL
  (ostatni raz), żeby telefony na buildach 15–19 przeszły na GitHuba same.
- **E-mail w commitach:** prywatny Gmail podmieniony przed pierwszym wypchnięciem na
  `24731628+tomaszklin@users.noreply.github.com` (na profilu GitHub właściciel e-mail ukrywa); ten
  adres jest ustawiony w `git config user.email` tego repo. Gałąź sprzed podmiany:
  `voice-before-email-rewrite` (lokalna).

## Aktualizacje z serwera domowego (build 15–19, 2026-10-21, wycofane)

Zastąpione wydaniami na GitHubie (sekcja wyżej). Build 15–19 pobierały `version.json` i APK z
domowego serwera (Home Assistant, tylko sieć domowa i VPN); skrypt `publish-apk.ps1` usunięty
2026-10-28 razem z adresami sieci domowej, które były w tym opisie (repo jest publiczne).
Mechanizm aktualizacji w aplikacji został ten sam:

- Aplikacja (`app-update/voice-build-update-source.ts`, wstawki w `app-update-runtime.ts` i
  `app-update-checker.ts`): build z numerem (`extra.voiceBuild`) pyta o `version.json` (zamiast
  wydań Orki) i porównuje numery buildów („Orca build 15 is available”).
  „Update” pobiera APK w aplikacji i otwiera systemowy instalator (`UpdateInstaller.kt`,
  `UpdateFileProvider`, uprawnienie `REQUEST_INSTALL_PACKAGES`); przy pierwszym razie Android prosi
  o zgodę na instalowanie z Orki. Od buildu 45 z paskiem w aplikacji (sekcja wyżej).
- Oficjalnych wersji Orki aplikacja już nie zgłasza — nowy tag desktopu sprawdzać ręcznie.

## Przesłanie na telefon (ręcznie)

Telefon łączy się z komputerem przez **ZeroTier** (adres komputera w tej sieci jest w
`CLAUDE.local.md`, poza repo). Plik ma ok. 55 MB — za dużo na ntfy.

```powershell
& "C:\Program Files\nodejs\node.exe" voice\serve-apk.mjs <adres-ZeroTier-komputera>
```

Wypisuje jednorazowy link (losowy token), który otwiera się w przeglądarce telefonu. Serwer słucha
tylko na adresie ZeroTier i wyłącza się po 30 minutach. Używa **systemowego** Node, bo tylko on ma
regułę w zaporze Windowsa (profil Public, na którym jest karta ZeroTier); bez uprawnień
administratora nie da się dodać nowej reguły.

**Podpis:** wydanie jest podpisane publicznym kluczem debug z szablonu React Native — tak samo jak
oficjalne APK Orca Mobile (sprawdzone 2026-10-18). Dlatego ta wersja instaluje się **na** oficjalną,
z zachowaniem parowania. Powrót do oryginału: zainstalować oficjalne APK z wydań na GitHubie.

## Narzędzia (lokalne, poza gitem)

`.voice-tools/` — Node 24.22.0 (portable, sprawdzona suma SHA256) i pnpm 12.8.1. Globalny Node
w systemie to 20.x i zostaje nietknięty. Java: Microsoft JDK 17. Android SDK:
`%LOCALAPPDATA%\Android\Sdk` (Gradle sam dociąga brakujące NDK/CMake).

## Aktualizacja z upstream

Fork stoi na **ostatnim wydaniu Orki** (tag `vX.Y.Z`), a desktop właściciel aktualizuje sam. Zasada
„fork na wersji desktopu z komputera” jest nieaktualna (właściciel, 2026-10-28) — protokół telefon ↔
desktop toleruje różnice wersji, a nowe funkcje Orki (np. załączniki) wymagają nowego desktopu.

1. `git fetch origin tag vX.Y.Z --no-tags`, kopia gałęzi (`git branch voice-before-X.Y.Z voice`),
   potem `git merge vX.Y.Z` — scalanie, nie przepisywanie historii, bo gałąź jest publiczna, a
   `publish-github.ps1` wypycha bez nadpisywania.
2. Konflikt w `mobile/pnpm-lock.yaml` → wziąć wersję z tagu i `pnpm install --no-frozen-lockfile`
   w `mobile/` (z `pnpm_config_node_linker=hoisted`); doda tylko `expo-speech`.
3. Sprawdzić limit grantów trasy sesji (sekcja o przycisku „Read”) i przeniesione pliki Orki
   (`tsc --noEmit -p tsconfig.json` w `mobile/`).
4. Testy: `node node_modules/vitest/vitest.mjs run src/speech src/settings src/session
   src/mobile-web-shell src/platform src/app-update src/transport` w `mobile/`.
5. `pwsh -File voice\build-apk.ps1`, potem `voice\publish-github.ps1` (telefon dostanie aktualizację w aplikacji).

Tagi wydań Orki nie leżą na jednej linii (`v1.4.243` nie jest przodkiem `v1.4.245`), więc zwykły
`git merge` daje konflikty w plikach, których fork nie ruszał. Wtedy: pliki spoza
`git diff --name-only <stary tag> voice` wziąć z nowego tagu bez zmian, a pliki forka scalić
`git merge-file` z bazą = stary tag.

Historia: 2026-10-28 z `v1.4.229` na `v1.4.243` (kopia: `voice-before-1.4.243`, lokalna);
2026-11-01 z `v1.4.243` na `v1.4.245` (kopia: `voice-before-1.4.245`, lokalna).
2026-11-04 z `v1.4.245` na `v1.4.247` (kopia: `voice-before-1.4.247`, lokalna). Orka przebudowała
wygląd ustawień: style, których używał ekran „Read aloud”, zniknęły, więc ich kopia z `v1.4.245`
jest w `speech/read-aloud-screen-styles.ts`. Do zrobienia kiedyś: przenieść ten ekran na nowe
`ListRow` / `SettingsSection`. Pnpm z `.voice-tools` (12.14), nie z corepack.
2026-11-10 z `v1.4.247` na `v1.4.255` (kopia: `voice-before-1.4.255`, lokalna), skillem `update-orca-base`.
2026-11-13 z `v1.4.255` na `v1.4.258` (kopia: `voice-before-1.4.258`, lokalna), skillem `update-orca-base`.
2026-11-20 z `v1.4.258` na `v1.4.265` (kopia: `voice-before-1.4.265`, lokalna), skillem `update-orca-base`.
Orka zmieniła pakiet Androida na `dev.orca.app`; fork zostaje przy `com.stably.orca.mobile` (`app.config.js`).
2026-11-30 z `v1.4.265` na `v1.4.282` (kopia: `voice-before-1.4.282`, lokalna), skillem `update-orca-base`.
2026-12-04 z `v1.4.282` na `v1.4.290` (kopia: `voice-before-1.4.290`, lokalna), skillem `update-orca-base`.
Orka zmieniła motyw: nie ma już `colors` w `mobile-theme`, a style i kolory dają hooki `useThemedStyles` i
`useMobileColors` (React Compiler). Ekrany forka przeszły na nie. Orka skróciła testy aplikacji (z 286 do 66
plików) i usunęła ich pomocniki. Dwa zostały jako pliki forka (`settings-chrome-test-double.ts`,
`bridge-host-test-harness.ts`), a test pola wiadomości forka (`composer-files.test.ts`) usunięty. Wydania
mają teraz R8 (minify i shrink resources), więc moduł `orca-voice-background` trzyma swoje klasy regułą
w `consumer-rules.pro`.
2026-12-08 z `v1.4.290` na `v1.4.299` (kopia: `voice-before-1.4.299`, lokalna), skillem `update-orca-base`.

Uwaga: oficjalne APK Orki zainstalowane na tę wersję usuwa czytanie (wraca oryginał).

## Testy — stan 2026-10-18 (build 4)

Zmiany forka mają testy w `src/speech/*.test.ts`; zaktualizowane listy grantów w
`page-route-policy.test.ts` i `bridge-host-init.test.ts`; przycisk Read jest zamockowany globalnie
w `vitest.setup.ts`, żeby nie ruszać mocków w testach czatu Orki. Testy czatu, mostka, ustawień i
mowy przechodzą. Na tym Windowsie **niezależnie od zmian** (sprawdzone na czystym tagu) nie
przechodzi 70 testów w `rpc-recording/*` i `native-document-bundle` oraz kilka plików, którym
brakuje zależności głównego workspace'u (`zod`, `oxc-parser`…). `tsc --noEmit`: 7 błędów, wszystkie
w plikach spoza zmian (brak tych samych zależności).

## Wersja Orki 1.4.247 (build 54, 2026-11-04)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Desktop właściciela jest na `v1.4.247`; fork przeniesiony z `v1.4.245` na `v1.4.247` (szczegóły w
„Aktualizacja z upstream”). Ekran „Read aloud” zachowuje stary wygląd (kopia stylów), wiersz wersji
w Settings zbudowany na nowym `ListRow`. Do sprawdzenia na telefonie: czat i przycisk „Read”,
załączanie plików, ekran „Read aloud”, aktualizacja w aplikacji.

## Adresy e-mail czytane przez aplikację (build 55, 2026-11-05)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Agent napisał adres jako „shop małpa sziklakorhaz kropka hu”, żeby syntezator go przeczytał. Na
ekranie taki adres nie nadaje się do skopiowania. Teraz zamianę robi czytnik (`speech/speech-text.ts`):
na ekranie zostaje `shop@sziklakorhaz.hu`, a głos czyta „shop małpa sziklakorhaz kropka hu”. Słowa
na „@” i „.” są w języku głosu (`at` / `dot` w `reader-words.ts`). Przedrostek `mailto:` jest
pomijany. Hook trybu głosowego (tomaszklin/agents-skills) każe agentowi pisać adresy normalnie.

## Każda tura czatu Orki czytana (build 56, 2026-11-08)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel w czacie Running wysłał pod rząd cztery wiadomości (strategia tętna, tabela, strategia
tempa, negative split) i usłyszał tylko ostatnią odpowiedź, o tempie. Wiadomość z kolejki zaczyna
następną turę około 2 s po końcu poprzedniej (sprawdzone w historii czatu: przerwy 2,2–2,4 s), a
wiersz `worktree.ps` jest `done` tylko w tej przerwie. Telefon pyta co 3 s (ekran włączony) albo co
15 s (wyłączony), więc trafiał tylko na ostatnią turę.

- `speech/structured-reply-text.ts` czyta odpowiedzi czatów Orki z historii czatu, turę po turze:
  ostatnia odpowiedź głównego agenta każdej tury zakończonej od ostatniego sprawdzenia, w całości
  (skrócona kopia → `agentSession.item`). Historię pobiera, gdy stan głównego agenta zmienił się od
  poprzedniego sprawdzenia (`agentSession.history`, `tail`, 60 pozycji). Koniec tury bierze z wiersza
  tury (`completedAt`, ten sam czas co `stateStartedAt` wiersza `done`); tura bez wiersza na stronie
  skończyła się, gdy po niej jest następna, a ostatnia — gdy agent jest `done`. Zasada podagentów
  jak dotąd: „wrócę, gdy skończą” czeka na następną turę. Gdy czatu nie da się przeczytać, czyta się
  podgląd z wiersza jak dotąd; odpowiedź wiersza, której tury nie pokazują, czyta się w całości z
  najnowszej odpowiedzi czatu.
- `speech/use-auto-read-replies.ts`: to, co przeczytane, jest zapisywane dopiero po kolejkowaniu
  odpowiedzi. Sprawdzenie zawieszone dłużej niż 60 s i zastąpione nowym zostawiało odpowiedź
  oznaczoną jako przeczytaną, choć nikt jej nie przeczytał.

## Wersja Orki 1.4.255 (build 57, 2026-11-10)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Desktop właściciela jest na `v1.4.255`; fork przeniesiony z `v1.4.247` (skill `update-orca-base`).

- Orka dodała własne dyktowanie na telefonie (`native.speech.act`) w plikach o tych samych nazwach co
  nasz przycisk „Read”. Nasze pliki mają teraz własne nazwy: `bridge/bridge-reply-speech-verbs.ts`,
  `platform/native-reply-speech.ts`; czasownik dalej `native.speech.control`.
- Przycisk „Read” siedzi w nowym `MobileNativeChatMessageMeta.tsx` (wiersz z godziną i kopiowaniem).
- Pliki forka w nowej strukturze katalogów Orki (np. `transport/connection/`, `session/tabs/`);
  `voice/build-page.mjs` bierze skrypt strony z `config/scripts/build/mobile-web-app/`.
- Załączanie plików w czatach terminalowych: przycisk + w `MobileNativeChatComposerAttachButton.tsx`.
- Test przycisku „Read” w `use-native-verbs.test.tsx` zniknął razem z tamtymi testami Orki.

Do sprawdzenia na telefonie: przycisk „Read”, auto-czytanie, załączanie plików w czacie
terminalowym, dyktowanie Orki razem z czytaniem na głos.

## Poprawki z przeglądu czytania (build 63, 2026-11-11)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Przegląd kodu czytania (prośba właściciela: „co chwila dziury, kiedy czyta, kiedy nie”).

- Pauza albo Stop starsze niż 10 minut ustępują następnej nowej wiadomości
  (`USER_HOLD_EXPIRES_MS`). Słuchawki z czujnikiem ucha i auta same naciskają Pauzę, a po
  10 minutach przyciski słuchawek wracają do muzyki, więc taka pauza blokowała czytanie po cichu.
  Pauza auto-czytania (przycisk w powiadomieniu) dalej trzyma bez limitu; jej wznowienie nie kończy
  już pauzy zrobionej przez użytkownika (`Hold.byAutoRead`).
- „Tylko przez słuchawki”: wiadomość bez słuchawek czeka na nie (`unplugged`) zamiast przepadać.
- Utrata dźwięku (inna aplikacja, za długi telefon) odkłada przerwaną wiadomość na początek kolejki,
  także tę, w którą wszedł przycisk „Read”; Play ją czyta od początku.
- Agent, który kończy turę „zaraz wrócę” i czeka na subagenta: tura po jego powrocie zaczyna się od
  `<task-notification>`, ale jest czytana (wcześniej filtr tur ją odrzucał i nie było słychać nic).
- Filtr „tylko odpowiedzi na moje wiadomości” działa też dla kanałów czatu (`turn-origin.ts`), więc
  nie zależy już od zakresu czytania ani od tego, czy ekran jest włączony.
- `user-turn-guard.ts` zapisuje odpowiedziane prompty dopiero po przyjęciu wyników (`commit`).
- Dzwonek i nazwa projektu decydowane przy starcie wiadomości, nie przy wstawieniu do kolejki.
- Każde odrzucenie wiadomości jest w logu (`[read-aloud]` w `adb logcat`) z powodem.
- Natywnie: odmowa fokusu przy starcie silnika zgłasza „held” raz, nie dla każdego kawałka.

## Stop odkłada zaległe, nowa wiadomość czytana od razu (build 64, 2026-11-11)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: po Stop przy 10 czekających nowa wiadomość zaczynała czytanie od starej. Stop (i utrata
dźwięku na rzecz innej aplikacji) przenosi teraz przerwaną wiadomość, od początku, i całą kolejkę
do osobnej listy zaległych (`backlog` w `reply-speaker.ts`). Nowe wiadomości czytają się od razu;
zaległe czytają tylko Play i Next. Powiadomienie pokazuje je jako „N waiting”.

## Stop oznacza czekające jako przeczytane (build 65, 2026-11-12)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: po Stop w powiadomieniu wisiał napis „N waiting”, a nowa wiadomość dalej uruchamiała
stare, pominięte. Teraz:

- Stop (powiadomienie, słuchawki, pigułka na ekranie) oznacza czytaną wiadomość i wszystko, co
  czeka, jako przeczytane (`markRead` w `reply-speaker.ts`). Trafiają do historii, więc Poprzednia
  dalej do nich sięga, ale same już się nie czytają.
- Stop działa też, gdy wiadomości tylko czekają (wcześniej w powiadomieniu był wyszarzony, a na
  ekranie nie było pigułki Stop) — tak znika napis „N waiting”.
- Pauza starsza niż 10 minut: nowa wiadomość czyta się sama, a to, co czekało za pauzą, jest
  oznaczone jako przeczytane (wcześniej wznawiała starą wiadomość i całą kolejkę).
- Utrata dźwięku (inna aplikacja, za długi telefon) dalej odkłada wiadomości do zaległych: Play i
  Następna je czytają, Stop czyści.

Przerwy w czytaniu przy otwartym czacie: dyktowanie Orki (`expo-two-way-audio`) bierze fokus
`GAIN_TRANSIENT_EXCLUSIVE` i nagrywa mikrofonem, więc czytanie celowo czeka i wraca po dyktowaniu
(zasada z 2026-10-21). Bez logów z telefonu nie potwierdzone, że to była ta przerwa.

## Wersja Orki 1.4.258 (build 66, 2026-11-13)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Desktop właściciela jest na `v1.4.258`; fork przeniesiony z `v1.4.255` (skill `update-orca-base`).

- Orka przeszła z Expo 55 na Expo 58. `expo-speech` teraz `~58.0.3` (58.0.4 jest za świeże dla
  `minimumReleaseAge` w pnpm).
- Orka dodała czasownik `native.a11y.announce`; stoi obok naszego `native.speech.control` w
  `bridge-native-verbs.ts`, `use-native-verbs.ts` i w `optionalGrants` trasy sesji.
- Orka nie pobiera już katalogów językowych strony (`kind: 'catalog'`), a rozmiar pobierania liczy z
  odpowiedzi desktopu. Wbudowana strona nie ma tej odpowiedzi, więc rozmiar bierze z manifestu
  (`mobile-web-shell-session-effects.ts`).
- Nowe ścieżki: `composer/mobile-native-chat-attach-actions.ts`,
  `agent-session/mobile-structured-agent-session-rpc.ts`, `notifications/navigation/`.
- Test `use-chat-file-attach.test.ts` czyści szkice przez `closeMobileNativeChatTabDraft` (Orka
  usunęła `resetMobileNativeChatDraftStoreForTests`).

Do sprawdzenia na telefonie: czy aplikacja startuje (nowe Expo, nasz moduł natywny), przycisk „Read”,
auto-czytanie przy zgaszonym ekranie, załączanie plików, wbudowana strona i aktualizacja w aplikacji.

## Cicha aktualizacja (build 70, 2026-11-14)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: po „Update” Android pokazywał cztery okna: „Zaktualizuj” (instalator), „Skanuj” i
„Zainstaluj” (Play Protect), na końcu „Otwórz”. Chciał, żeby aktualizacja szła sama.

- `UpdateInstaller.kt`: na Androidzie 12+ zamiast otwierać instalator (`ACTION_VIEW`) Orka instaluje
  APK sama przez sesję `PackageInstaller` z `USER_ACTION_NOT_REQUIRED` i uprawnieniem
  `UPDATE_PACKAGES_WITHOUT_USER_ACTION`. Android pozwala na to aplikacji, która aktualizuje samą
  siebie. Starsze Androidy dalej dostają instalator.
- `UpdateInstallReceiver`: gdy Android jednak chce zgody, otwiera jego okno (jedno). Błąd instalacji
  idzie do nakładki jako „Update failed” (zdarzenie `installFailed`).
- Aktualizacja kończy stary proces. `UpdateReplacedReceiver` (`MY_PACKAGE_REPLACED`) w nowym buildzie
  próbuje otworzyć Orkę i pokazuje powiadomienie „Orca updated — Tap to open” na wypadek, gdyby Android
  zablokował start z tła. Działa tylko po aktualizacji, którą zaczęła Orka (plik `relaunch` w
  katalogu aktualizacji).
- Nakładka w fazie „ready” mówi „Installing update”.
- Wejście tej zmiany: aktualizacja **do** buildu 70 idzie jeszcze starą drogą. Cicha działa od
  aktualizacji na kolejny build.
- Niepewne: czy Play Protect dalej pyta o skanowanie przy cichej instalacji (podpis kluczem debug,
  każdy build nowy dla Google). Tego aplikacja nie wyłączy.

## Wersja Orki 1.4.265 (build 73, 2026-11-20)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Fork przeniesiony z `v1.4.258` na `v1.4.265` (desktop właściciela: `1.4.264`).

- Orka przeszła na Google Play jako `dev.orca.app` i starą aplikację z GitHuba
  (`com.stably.orca.mobile`) zasłania ekranem „przenieś się” (`AppMoveScreen`) z nazwą „Orca (old)”.
  Telefon ma nas jako `com.stably.orca.mobile`, więc `app.config.js` trzyma ten pakiet (inaczej
  aktualizacja nie weszłaby na miejsce starej i dane by zniknęły), pomija wtyczkę
  `android-retired-app-name.js`, a `isRetiredGithubAndroidApp` jest fałszywe w naszych buildach.
- Orka przeniosła wiele plików do podfolderów (kompozytor, mostek, platforma, wiersz projektu);
  importy forka i ścieżki w `vi.mock` poprawione. Style wiersza projektu są teraz w
  `worktree/row-presentation/worktree-list-row-styles.ts` (nasza zmiana `repoName` tam).
- Wiersz projektu: tytuł forka (projekt najpierw) plus nowe logo agentów bota z Orki; linia stanu
  bota ma pierwszeństwo przed naszym opisem.
- Ustawienia: nasz jeden wiersz wersji; Orka może ukryć sprawdzanie, gdy nie ma kanału aktualizacji.

Do sprawdzenia na telefonie: czy aktualizacja wchodzi na miejsce (ta sama ikona, bez ekranu
„przenieś się”, bez nazwy „Orca (old)”), przycisk „Read”, auto-czytanie przy zgaszonym ekranie,
załączanie plików, lista projektów, aktualizacja w aplikacji.

## Android Auto: odpowiedzi jako wiadomości (build 74, 2026-11-24)

**Stan: zbudowane, niepotwierdzone w samochodzie.**

Właściciel chciał Orkę w aucie i wybrał wersję „komunikator”: odpowiedź agenta przychodzi do
Android Auto jako wiadomość, auto czyta ją swoim głosem, a odpowiedź podyktowana asystentowi idzie
do terminala tego agenta.

- `modules/orca-voice-background/.../CarMessaging.kt`: powiadomienia `MessagingStyle`, jedna rozmowa
  na panel agenta (ostatnie 6 linii), akcja odpowiedzi z `RemoteInput` i akcja „przeczytane”
  (obie z akcjami semantycznymi, wymagane przez Android Auto). `CarMessageReceiver` przekazuje
  odpowiedź do JS (`onCarReply`). Połączenie z autem: `CarConnection` z `androidx.car.app:app`
  (`onCarConnection`). Manifest: `com.google.android.gms.car.application` →
  `res/xml/automotive_app_desc.xml` (`<uses name="notification"/>`).
- `speech/car-messages.ts`: przełącznik Settings → Read aloud → „Android Auto messages” (domyślnie
  włączony, klucz `orca:voiceCarMessages`). Gdy auto jest połączone, `speakAutoRead` w
  `use-auto-read-replies.ts` wysyła wiadomość do auta zamiast czytać ją czytnikiem telefonu.
  Odpowiedź z auta: `terminal.list` dla workspace'u → uchwyt terminala panelu →
  `sendMobileNativeChatMessage` (tekst + Enter). Błąd → wiadomość „Your reply was not sent.”
- Wymaga włączonego auto-czytania (i czytania przy zgaszonym ekranie) — to ono znajduje odpowiedzi.
- **Android Auto nie pokazuje aplikacji spoza Sklepu Play**, dopóki w ustawieniach Android Auto
  nie włączy się trybu dewelopera (kilka stuknięć w „Wersja”) i w menu dewelopera opcji
  „Nieznane źródła”.

## Orka na ekranie auta (build 75, 2026-11-24)

**Stan: zbudowane, niepotwierdzone w samochodzie.**

Uwagi właściciela po buildzie 74: Orki nie ma na liście aplikacji w aucie (tak działają aplikacje
oparte tylko na powiadomieniach), wiadomości czytał głos samochodu zamiast ustawionego w Orce, a
odpowiedź dawała „Reply was not sent”.

- **Własny ekran w Android Auto** (`OrcaCarApp.kt`, Car App Library, kategoria `IOT`, bo
  aplikacje z „nieznanych źródeł” mogą mieć dowolną): lista agentów (projekt, stan, początek
  ostatniej wiadomości), ekran agenta z przyciskami „Czytaj” i „Odpowiedz”, pasek z Pauza/Wznów/
  Dalej/Stop czytnika (`ReadAloudControls`). Napisy po polsku na polskim telefonie.
  Dane z JS: `setCarAgents` przy każdym odpytaniu auto-czytania (`rememberCarPanes`).
- **Czytanie w aucie zostaje w czytniku Orki** (głos, opcje, kolejka). Powiadomienia Android Auto
  są teraz opcją, domyślnie wyłączoną: „Android Auto notifications” (nowy klucz
  `orca:voiceCarNotifications`).
- **Odpowiedź głosem z ekranu auta** (`CarVoiceInput.kt`): mikrofon auta przez `CarAudioRecord`
  (API auta 5+), dźwięk przez rurę do `SpeechRecognizer` (`EXTRA_AUDIO_SOURCE`, Android 13+);
  inaczej mikrofon rozpoznawania mowy telefonu. Potem „Wyślij” / „Jeszcze raz”, wynik jako toast.
- Wysyłanie: terminal szukany po `leafId` (wcześniej wymagana zgodność `tabId`, możliwa przyczyna
  „not sent”), po odmowie zapis do terminala drugą drogą (`terminal.send`, jak dyktowanie).
  Komunikat błędu podaje powód; dziennik czytnika też.

Build 76 (2026-11-25): w buildzie 75 ekran auta był pusty mimo czytania wiadomości — lista z JS
prawdopodobnie nie przechodziła konwersji argumentu Expo (`List<Map<String, Any?>>`), a błąd był
połykany. Teraz `setCarAgents` bierze JSON, błąd idzie do dziennika czytnika, a pusta lista w aucie
mówi, kiedy telefon ostatnio ją przysłał („nigdy” = JS nic nie wysłał).

Build 77 (2026-11-25): build 76 dalej pokazywał w aucie „Brak nowych wiadomości podczas tej trasy” —
to widok wiadomości samego Android Auto, nie nasz ekran. Przez `<uses name="notification"/>` auto
traktowało Orkę jak komunikator i nie otwierało `OrcaCarAppService`. Deklaracja usunięta (zostaje
`template`), przełącznik „Android Auto notifications” zniknął z ustawień (kod powiadomień został,
wyłączony). Tytuł listy w aucie pokazuje numer buildu.

Build 78 (2026-11-25): w buildzie 77 Orki nie było na liście aplikacji Android Auto — ekran z Car App
Library (kategoria `IOT`) nie jest pokazywany, a podczas czytania auto widziało tylko odtwarzacz
(nasza sesja mediów) bez możliwości przeglądania. Teraz Orka jest **aplikacją multimedialną**
(`CarMediaBrowser.kt`, `MediaBrowserService`, `<uses name="media"/>`): lista agentów (projekt, stan,
pierwsza linia ostatniej wiadomości), wybór agenta = czytnik Orki czyta jego ostatnią wiadomość
(`onPlayFromMediaId` → `onCarAction read`). Sesja `ReadAloudMediaSession` zostaje (wstrzymana), póki
auto przegląda Orkę. Ekran `OrcaCarApp.kt` został w kodzie. **Odpowiadanie głosem w tej wersji
nie działa** — aplikacja multimedialna nie ma pola na tekst; do zrobienia osobno.

Build 79 (2026-11-25): poprawki po przeglądzie kodu całej funkcji i porządki.

- Usunięte, bo Android Auto ich nie używa: własny ekran auta (`OrcaCarApp.kt`), odpowiedź głosem
  przez mikrofon auta (`CarVoiceInput.kt`), wiadomości jako powiadomienia (`CarMessaging.kt`), wysyłanie
  odpowiedzi do terminala i zależność `androidx.car.app`. Zostaje aplikacja multimedialna:
  `CarMediaBrowser.kt` + `speech/car-agents.ts`. Odpowiadanie wróci jako osobna praca; przegląd
  znalazł w starym wysyłaniu podwójne wysłanie przy niepewnym dostarczeniu (`'unknown'` brane za
  odmowę i wysyłane drugą drogą) — nie powtarzać tego.
- Korzeń listy ma jeden element przeglądalny „Agenci” (auta przyjmują w korzeniu tylko takie, jako
  zakładki); w nim agenci do odtworzenia.
- Listę może przeglądać tylko Android Auto, aplikacje systemowe i sama Orka (`onGetRoot`), bo niesie
  wiadomości agentów.
- Komunikat „agent czeka” nie zastępuje już wiadomości agenta w aucie; nowsza zakończona tura
  z hosta zastępuje starszą przeczytaną wiadomość (test `car-agents.test.ts`).
- Sesja mediów trzymana dla auta: po rozłączeniu auta pauza dłuższa niż 10 minut zwalnia sesję od
  razu (wcześniej mogła zostać do śmierci procesu i zabierać przyciski muzyce).

Build 80 (2026-11-26): build 79 działa w aucie (lista agentów, wybór czyta wiadomość), ale głos urywa
się po kilku sekundach w każdej rozmowie. Przyczyny nie znamy. Najbardziej prawdopodobna: Orka jest
w aucie źródłem multimediów, a mowa szła jako komunikat nawigacji, więc auto lub Android Auto
wstrzymywało „multimedia” (nasz przycisk pauzy). Dwie zmiany:

- Póki Android Auto przegląda Orkę (`CarMediaBrowser` połączony), mowa gra jako multimedia
  (`ReadAloudSpeech.setForCar`, te same atrybuty co opcja nagrywania ekranu).
- Dziennik czytnika podaje, która aplikacja nacisnęła pauzę, stop lub odtwarzanie (np.
  `pause button (com.google.android.projection.gearhead)`), z `MediaSession.getCurrentControllerInfo`.
  Przy następnym urwaniu: Settings → Read aloud → dziennik czytnika.

## Ścieżki plików: wybór w ustawieniach (build 81, 2026-11-26)

**Stan: zbudowane, niepotwierdzone na telefonie.**

Właściciel: czytane są całe ścieżki plików; chciał wyboru: cała ścieżka, nazwa pliku albo pominięcie.
Skracanie do nazwy działało tylko dla ścieżek w backtickach. Całe ścieżki szły z trzech miejsc
(sprawdzone na odpowiedziach agentów z dwóch tygodni): ścieżka zwykłym tekstem (agent SmartHome
kończy odpowiedzi linią „Plik: E:\…\central-vacuum.md”), link do pliku (`[profil/zawodnik.md](…)`
czytany „link profil/zawodnik.md”) i sama nazwa pliku z rozszerzeniem („CLAUDE kropka md”).

- Settings → Read aloud → LINKS, FILES AND TABLES → **File paths**: „Only the file name” (domyślnie),
  „The whole path” (jak napisane), „Skip file paths”. Klucz `orca:voiceFiles`, przykład czytany przy
  wyborze (`fileSample` w `reader-words.ts`).
- `speech/speech-files.ts`: rozpoznaje ścieżki w backtickach i w zwykłym tekście. W zwykłym tekście
  ukośnik łączy też słowa i liczby (`and/or`, `FV/90/10/2026`, `UI.Colour/UI.Font`), więc ścieżką
  jest tam tylko słowo z dyskiem (`E:\`), odwrotnym ukośnikiem, `./`, `~/`, `file://` albo znanym
  rozszerzeniem (`.md`, `.py`, `.bat`…). Nazwa: bez folderów, numeru linii (`:12`, `:12-20`),
  znanego rozszerzenia, z „-”/„_” i CamelCase jako spacjami (`ReleaseNotes.md` → „Release Notes”).
- Link do pliku (cel bez `http`/`mailto`) czyta się jak ścieżkę, bez słowa „link”; tekst linku
  w kilku słowach zostaje.
- Strzałki zamieniane przed ścieżkami (`plan.py→trip.py` → „plan, trip”); po pominiętej ścieżce nie
  zostaje samotny przecinek ani dwukropek.

## Orka na ekranie auta: komputer, projekt, sesja (build 82, 2026-11-26)

**Stan: zbudowane, niesprawdzone w aucie ani w emulatorze.**

Właściciel chce pełnego ekranu jak w Home Assistant (szablony Car App Library mogą być interaktywne):
najpierw komputer, potem projekt, potem sesja; w sesji słuchanie, podsłuch tury na żywo i odpowiedź
głosem; dodatkowo lista ostatnich wiadomości. Odtwarzacz z buildu 78–80 zostaje obok.

- `OrcaCarApp.kt`: `OrcaCarAppService` (kategoria `IOT`, `HostValidator` z listą
  `androidx.car.app.R.array.hosts_allowlist_sample`, przy debug wszyscy), ekrany: komputery (pierwszy
  wiersz „Ostatnie wiadomości”) → projekty → sesje → sesja (Słuchaj, Odpowiedz; pasek: Na żywo,
  Pauza/Wznów) → odpowiedź (Wyślij, Jeszcze raz).
- **Zasady szablonów** (dokumentacja ListTemplate/PaneTemplate): aktualizacja jest „odświeżeniem”
  tylko przy tym samym tytule i tych samych tytułach wierszy; inaczej liczy się do limitu 5 szablonów
  w zadaniu (przekroczenie = awaria). Dlatego listy zamrażają swoje wiersze przy otwarciu (zmienia się
  tylko tekst pod tytułem), a „Odśwież” robi pop + push (netto zero kroków). Ekran główny czeka
  w stanie ładowania na pierwsze dane z telefonu. Ekran odpowiedzi to `PaneTemplate`, bo zmiana treści
  `MessageTemplate` nie jest odświeżeniem.
- `CarData.kt`: dane z JS (`setCarData`, JSON), zdarzenia do JS (`onCarRead`, `onCarReply`,
  `onCarLive`, `onCarSession`), odpowiedź z wynikiem (`carReplyResult`, limit 30 s), tyknięcie co 8 s
  (`ReadAloudTicker`), póki ekran auta jest otwarty — JS odpytuje komputery także przy zgaszonym
  ekranie telefonu.
- `CarVoiceInput.kt`: mikrofon auta (`CarAudioRecord`, API auta 5+, Android 13+) przez rurę do
  `SpeechRecognizer`; każda próba ma własne nagranie (poprawka z przeglądu).
- JS: `car-agents.ts` (dane, decyzja o czytaniu: przy „Na żywo” tylko ta sesja, bez — jak
  auto-czytanie), `car-agent-messages.ts` (ostatnia wiadomość sesji, 20 ostatnich), `car-replies.ts`
  (wysyłka raz: `sendMobileNativeChatMessageWithOutcome` na `address` z `worktree.ps`; `unknown` nie
  jest powtarzane; sesje czatu na razie bez odpowiedzi).
- Otwarty ekran auta uruchamia odpytywanie i usługę w tle nawet przy wyłączonym auto-czytaniu
  (`useCarControls`), a `backgroundReadingActive()` jest wtedy prawdą (łącze z komputerem nie zamyka się
  po 30 s).
- **Emulator**: AVD `orca_auto` (Android 16 z Google Play) i DHU (`extras;google;auto`) zainstalowane,
  ale Android Auto na emulatorze to zaślepka, którą aktualizuje dopiero Sklep Play po zalogowaniu.
  Pełny test wymaga logowania do Play na emulatorze albo telefonu podłączonego do komputera (DHU).

**Dlaczego ekranu z buildu 82 (i 77) nie ma w aucie** (ustalone 2026-11-26): Google, „Test Android
apps for cars”: opcja dewelopera „Unknown sources” „applies to media, messaging notifications, and
parked apps but doesn't apply to apps built using the Android for Cars App Library”, a „to test your
app in real vehicles, you must install it from a trusted source such as Google Play”. Aplikacja
z szablonami (Car App Library) instalowana z GitHuba nigdy nie pokaże się w prawdziwym aucie;
w DHU tak. Droga oficjalna: Google Play (Internal App Sharing albo ścieżka testów wewnętrznych, bez
przeglądu), czyli konto dewelopera Play właściciela i instalacja z Play (inny podpis niż nasz klucz
debug: jednorazowa reinstalacja, aktualizacje przez Play). Bez Play zostają: aplikacja multimedialna
(lista może mieć foldery) i powiadomienia z odpowiedzią przez Asystenta.

## Foldery w odtwarzaczu i odpowiedź przez wiadomość (build 83, 2026-11-26)

**Stan: zbudowane, niesprawdzone w aucie.**

Pełny ekran z buildu 82 nie pokaże się w aucie przy instalacji z GitHuba (zob. wyżej), więc właściciel
wybrał wersję bez Sklepu Play: ścieżka komputer → projekt → sesja w aplikacji multimedialnej,
odpowiedź głosem przez wiadomość Android Auto.

- `CarMediaBrowser.kt`: zakładki „Komputery” i „Ostatnie”; foldery komputer → projekt → sesja;
  w sesji pozycje „Słuchaj ostatniej wiadomości”, „Na żywo: włącz/wyłącz” (czytnik mówi, co
  zrobił) i „Odpowiedz”. Odświeżane są foldery, które auto już otworzyło.
- `CarReplyNotification.kt`: „Odpowiedz” wystawia wiadomość `MessagingStyle` od tej sesji
  („Podyktuj odpowiedź.”) z akcją odpowiedzi i ukrytym „przeczytane”; podyktowany tekst idzie przez
  `CarData.reply` do JS. Po wysłaniu wiadomość znika; przy błędzie wraca z powodem (auto go
  przeczyta). Wróciło `<uses name="notification"/>` (opcja „nieznane źródła” obejmuje powiadomienia).
- **Sesje właściciela to czaty Orki** (`structured-agent-session-…`, sprawdzone `orca worktree ps
  --json` 2026-11-26: 12 z 12), a desktop 1.4.264 nie wysyła `address`. Dlatego odpowiedź z buildu 74
  („Reply was not sent”) nie mogła dojść: szukała terminala. Teraz `car-replies.ts` wysyła do czatu jak
  okno czatu: najpierw `agentSession.history` (limit 1) po aktualny `fence`, potem
  `sendMobileStructuredAgentSessionMessage` bez `delivery` (w trakcie tury wiadomość „steruje” turą,
  jak wpisana ręcznie). Terminale nadal przez `address` (hosty od 1.4.265).
- Ryzyko do sprawdzenia: z `notification` w deklaracji ikona Orki w aucie może otwierać widok
  wiadomości zamiast odtwarzacza (tak było w buildach 74–76, gdy nie było odtwarzacza).

## Sesja w aucie: odpowiedź na górze, wiadomości od najnowszej; UnknownAuto (build 84, 2026-11-26)

**Stan: zbudowane, niesprawdzone w aucie.**

Uwagi właściciela do buildu 83 (przekazane przez sesję badawczą): zamiast „Słuchaj ostatniej
wiadomości” wszystkie wiadomości sesji od najnowszej, „Odpowiedz” na samej górze; „Na żywo” niejasne;
dyktowanie Android Auto (odpowiedź na wiadomość) urywa się przy każdej pauzie. Decyzja: najpierw
spróbować pełnego ekranu bez Sklepu Play przez UnknownAuto (Shizuku), potem wybrać drogę.

- `car-history.ts`: wiadomości czatu (użytkownika i agenta, bez podagentów i narzędzi) z
  `agentSession.history` (ogon 80 pozycji, do 30 wiadomości, od najnowszej); skrócone kopie przed
  czytaniem uzupełniane przez `agentSession.item`. Auto prosi o nie (`onCarHistory`) przy pierwszym
  otwarciu sesji; JS odświeża je, gdy zmieni się aktywność sesji. Bez czatu: wiadomości z auto-czytania.
- Odtwarzacz: w folderze sesji „Odpowiedz”, potem wiadomości (dotknięcie czyta), na końcu „Czytaj nowe
  wiadomości tej sesji: włączone/wyłączone” (dawne „Na żywo”).
- Pełny ekran (`SessionScreen`, lista): „Odpowiedz”, trzy wiersze o stałych nazwach „Najnowsza”,
  „Poprzednia”, „Wcześniejsza” (nowa wiadomość to odświeżenie, nie nowy krok szablonu), „Wszystkie
  wiadomości” (`HistoryScreen`) i przełącznik czytania na bieżąco.
- Odpowiedź z pełnego ekranu (`ReplyScreen`): mikrofon auta, rozpoznawanie w kółko — każda pauza kończy
  jeden kawałek, następny startuje od razu, tekst się dokleja; po ok. minucie ciszy przerwa („Mów
  dalej”), „Wyślij” wysyła całość, „Od nowa” czyści.
- `UpdateInstaller.kt`: gdy jest `com.mag.unknownauto`, pobrana aktualizacja idzie do UnknownAuto
  (`ACTION_VIEW` z `setPackage`, `<queries>` w manifeście), żeby Sklep Play został instalatorem
  i pełny ekran nie znikał po aktualizacji. UnknownAuto wymaga działającego Shizuku.
- Odtwarzacz dalej odpowiada przez wiadomość Android Auto (dyktowanie Asystenta, urywa się przy
  pauzach). Dyktowanie telefonem przy zgaszonym ekranie wymagałoby mikrofonu w tle — Android to
  ogranicza; nie zrobione.

## Wszystkie projekty i „Nowa sesja” w aucie (build 85, 2026-11-26)

**Stan: zbudowane, niesprawdzone w aucie.**

- Lista projektów pokazuje też projekty bez sesji (prośba właściciela): `readAgentRows` zapamiętuje
  worktree z `worktree.ps` (`latestHostWorktrees`, bez zarchiwizowanych), `car-projects.ts` składa
  projekty hosta (nazwa repo albo workspace'u) od ostatniej aktywności (`lastActivityAt` worktree
  i sesji). JS wysyła je w danych dla auta (`projects`).
- „Nowa sesja” na górze listy sesji projektu tworzy czat Claude (`createMobileStructuredAgentSession`,
  agent `claude`) w głównym worktree projektu, a bez niego w ostatnio aktywnym. Pełny ekran od razu
  otwiera ekran odpowiedzi dla nowej sesji (pierwszą wiadomość się dyktuje); odtwarzacz mówi, że
  sesja powstała, i wystawia wiadomość „Podyktuj pierwszą wiadomość.” (odpowiedź przez Android
  Auto). Nowa sesja ma w JS tymczasowy klucz `new:<id>`, dopóki host nie poda jej panelu.
- Porządki: wspólny stan auta w `car-sessions.ts`, historia i czytanie w `car-history-store.ts`
  (car-agents.ts przekroczył limit 300 linii).

## Orca Remote na zegarku Garmin, prototyp (build 86, 2026-11-28)

**Stan (build 90): działa od zegarka do telefonu.** Na zegarku dziennik pokazuje `tx ok`, `web 200` i `tel ok`, a telefon mówi, co przyszło. Słuchawki muszą być połączone z zegarkiem, żeby odtwarzacz ruszył; OpenRun Pro ma multipoint.

- Cel: odpowiadać i przełączać sesje w biegu bez dotykania telefonu. Przycisk słuchawek odpada,
  bo trafia do aplikacji, która ostatnio grała (np. YouTube). Wbudowane sterowanie muzyką na
  Forerunnerze 970 działa w trakcie biegu i przyjmuje własne źródła muzyki z Connect IQ.
- Szczegóły, pliki i budowanie: `voice/garmin/README.md`.
- Telefon (`GarminRemote.kt`, SDK `ciq-companion-app-sdk` 2.4.0): po starcie modułu nasłuchuje
  aplikacji Orca Remote na zegarkach znanych w Garmin Connect i mówi na głos, co przyszło
  („Następna sesja: …”, „Pauza…”). Nic poza tym nie robi.
- Build 88: R8 w wydaniu zmieniał nazwy klas SDK Garmina, a Garmin Connect przysyła `IQDevice`
  jako Parcelable po nazwie klasy. Każda wiadomość z zegarka wyłączała Orkę
  (`ClassNotFoundException: com.garmin.android.connectiq.IQDevice`). Reguła `-keep` w
  `consumer-rules.pro` modułu to naprawia.
- Build 89–90: build 88 poprosił Garmin Connect o dostarczanie przez `IQGarminBindingService`
  (`registerAppToUseBinderService`) i nic nie dochodziło; build 89 to odwołał, ale
  `unregisterAppFromUsingBinderService` przy okazji wyłącza SDK, więc build 90 już go nie woła.
  Od buildu 90 wiadomości przychodzą (do ogólnego słuchacza, bez nazwy zegarka). Dziennik telefonu:
  `/sdcard/Android/data/com.stably.orca.mobile/files/garmin-remote.log` (adb).

## Test dyktowania z zegarka (build 91–92, 2026-11-28)

**Stan (build 92): działa przy włączonym i wyłączonym ekranie** (np. „test na wyłączonym ekranie”,
mikrofon OpenRun Pro). Rozpoznawanie z `EXTRA_AUDIO_SOURCE` oddaje pusty wynik końcowy (`[]`), więc
liczy się ostatni wynik częściowy (`EXTRA_PARTIAL_RESULTS`); build 91 przez to mówił „nic nie usłyszałem”.

- Cel: sprawdzić, czy Orka nagra odpowiedź przy zgaszonym ekranie, przez mikrofon Shokzów.
- `PhoneVoiceTest.kt`: „Test sygnalu”, pauza/wznowienie albo kciuk w górę na zegarku powodują, że
  telefon mówi „Słucham”, nagrywa (`AudioRecord`, mikrofon słuchawek przez `setCommunicationDevice`),
  podaje dźwięk rozpoznawaniu mowy (jak `CarVoiceInput`) i mówi „Usłyszałam: …”. Nic nie wysyła.
- `ReadAloudService` bierze typ `microphone` obok `mediaPlayback`, gdy Orka ma zgodę na mikrofon i
  startuje na ekranie; z tła Android odmawia i usługa działa bez mikrofonu (`hasMicrophone`).
- W dzienniku `garmin-remote.log`: czy usługa ma mikrofon, który mikrofon, najgłośniejsza próbka
  (0 = Android wyciszył mikrofon) i wynik.

## Odpowiedzi z zegarka do sesji (build 94, 2026-11-28)

**Stan: zbudowane, niesprawdzone.** Decyzja właściciela: wysyłać od razu, potem przeczytać, co poszło.

- Zegarek mówi „hello” przy starcie odtwarzacza i przy otwarciu menu; telefon odsyła listę sesji
  (`sessions`: `[paneKey, tytuł, projekt]`, do 8, te z `canReply`, od ostatnio aktywnej) i wybiera
  tę z ostatnią odpowiedzią agenta (`CarData.recent`). Nowa lista idzie też po każdej zmianie
  `CarData`, jeśli zegarek odezwał się w ciągu 3 godzin.
- Następny/poprzedni: telefon mówi nazwę sesji. Pauza, wznowienie albo kciuk w górę: „<sesja>,
  słucham”, nagranie, wysłanie przez `CarData.reply` (ta sama droga co odpowiedź z auta) i
  „Wysłałem do <sesja>: <tekst>” albo powód, czemu nie poszło, z treścią.
- „Test mikrofonu” w menu zegarka tylko powtarza, co usłyszał.
- Zegarek nie sprawdza już sieci (`web`); każdy sygnał niesie klucz sesji (`key`).

## Puck.js jako przycisk mówienia (build 94, 2026-11-28)

Puck.js odpowiada głosem na sesję wybraną na zegarku, czyta i przełącza sesje, a zielonym
mruganiem mówi, że agent odpisał. Program na Pucka, gesty i wgrywanie: `voice/puck/README.md`.
Telefon: `PuckRemote.kt` (skanowanie ogłoszeń Bluetooth) i `RemoteSelection` (sesja wspólna
z zegarkiem).

## Auto: ukryte projekty, rozpoznawanie mowy bez gubienia słów (build 96, 2026-11-28)

- Projekty, których właściciel nie widzi w Orce, nie pokazują się w aucie (z ich sesjami):
  ukryte przez „Hide project” (`hiddenAt` w `repo.list`) i należące do grupy projektów zwiniętej
  w pasku bocznym (`project-group:<id>` w `ui.get` → `collapsedGroups`; u właściciela grupa
  Marketplace z wtyczkami). `car-hidden-projects.ts`, odczyt co minutę.
- `CarVoiceInput.kt`: przy dźwięku podawanym przez `EXTRA_AUDIO_SOURCE` wynik końcowy bywa pusty
  na Pixelu właściciela (ustalone przez sesję Garmina), więc bierze ostatni wynik cząstkowy
  (`EXTRA_PARTIAL_RESULTS`); wcześniej takie zdanie liczyło się jako cisza i przepadało.
- Odpowiedź w odtwarzaczu dalej idzie przez dyktowanie Android Auto (urywa się przy pauzach);
  odtwarzacz nie ma dostępu do mikrofonu auta. Bez urywania odpowiada pełny ekran Orki.

## Odtwarzacz w aucie do wyłączenia (build 97, 2026-11-28)

- W aucie dalej był tylko odtwarzacz. Instalacja 95 przez UnknownAuto ma przy tym oznaczenie
  Sklepu Play (`adb shell dumpsys package com.stably.orca.mobile`:
  `installerPackageName=com.android.vending`,
  `initiatingPackageName=com.google.android.packageinstaller`). Android Auto ma też włączone
  nieznane źródła (`dumpsys activity service com.google.android.projection.gearhead`:
  `allow_unknown_sources: true`).
- 95 zainstalowała się w trakcie połączenia z autem. Android Auto ocenia aplikacje przy
  połączeniu, więc ta jazda nic nie rozstrzygnęła. Poprzednia instalacja (94) szła przez
  `adb install -i com.android.vending`. Dla pełnego ekranu to za mało, bo jako inicjujący
  instalację zostaje zapisana powłoka (README UnknownAuto). Pełny ekran wymaga instalacji przez
  UnknownAuto.
- Pomysł właściciela: Android Auto pokazuje jedną Orkę na aplikację i wybiera odtwarzacz.
  Przełącznik jest w Ustawienia → Read aloud → ANDROID AUTO → „Media player in the car”.
  - Wyłączony wyłącza komponent `CarMediaBrowser` (`setComponentEnabledSetting`,
    `DONT_KILL_APP`). Android pamięta ten stan przez aktualizacje.
  - Po zmianie trzeba od nowa połączyć telefon z Android Auto. Przy połączeniu bez kabla
    wystarczy wyłączyć i włączyć Bluetooth w telefonie.
  - Jeśli po wyłączeniu Orki nie ma w aucie wcale, Android Auto odrzuca pełny ekran i nie chodzi
    o konflikt z odtwarzaczem.
- Werdykt Android Auto o aplikacji (`CAR.VALIDATOR`) trafia do logcat tylko w chwili połączenia.
  - Zrzut `gearhead` trzyma ostatnie 500 wierszy.
  - Domyślny bufor logcat (256 KiB) nie przetrwa jazdy.
  - Na czas testu: `adb logcat -G 16M` oraz zapis `logcat -f /data/local/tmp/... -s CAR.VALIDATOR
    GH.CAR.AUTH`. Oba działają do restartu telefonu.

## Odpowiedź jak automatyczna sekretarka (build 100, 2026-11-28)

**Stan: zbudowane, niesprawdzone.** Prośba właściciela po pierwszym udanym teście („test test”
doszło do sesji): nie wiedział, czy nagrywa, a nagranie kończyło się na pauzie w mówieniu.

- Play albo pauza na zegarku (wszystko jedno, co pokazuje przycisk): długi ton 1 kHz (0,8 s),
  nagrywanie, następne naciśnięcie kończy, krótki podwójny ton, wysłanie i „Wysłałem do …”. Bez
  końca na ciszy; najdłużej 3 minuty. Puck: puszczenie kończy tak samo.
- Rozpoznawanie w sesji segmentowanej (`EXTRA_SEGMENTED_SESSION` = źródło dźwięku): nie kończy
  się na pauzie, tylko na końcu dźwięku; tekst to segmenty plus ostatni wynik częściowy.
- Tony idą kanałem rozmowy (`USAGE_VOICE_COMMUNICATION`) po włączeniu mikrofonu słuchawek, bo
  muzyka grana z zegarka zagłuszała dźwięki telefonu. Z tego samego powodu nazwa sesji po zmianie
  na zegarku pada 1,3 s później (zegarek gra wtedy swój 2-sekundowy utwór).
- Zegarek (build 99 i nowsze): utwór ma 2 s i sam staje, więc odtwarzacz zwykle stoi.
- Build 101 (zegarek i telefon): play nagrywa, pauza kończy i wysyła (prośba właściciela). Zegarek
  ma dwa utwory: po zmianie sesji 0,4 s ciszy (odtwarzacz od razu staje i pokazuje play), po play
  tyknięcie i 3 minuty ciszy (gra w trakcie nagrywania, więc jest pauza). Start w ciągu 3 s od
  otwarcia odtwarzacza się nie liczy (otwarcie z menu albo restart przez Pucka).
- Build 102 (telefon, prośby właściciela): łagodne tony zamiast piszczenia 1 kHz (start: jedna nuta
  G5 0,7 s; koniec: E5 i C5 w dół, ciszej, z 40 ms wejściem i wyjściem); na czas odpowiedzi Orka
  bierze dźwięk na wyłączność (`AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE`), więc YouTube i czytanie stają
  i wracają po „Wysłałem do …”; telefon nie mówi już nazwy sesji przy przełączaniu na zegarku.

## Rozdzielacz: sesja wskazana głosem (gałąź `voice-router`, 2026-11-29)

**Stan: build 113, niesprawdzone na telefonie.** Pomysł właściciela:
mówi się temat albo nazwę projektu czy sesji, potem treść, a wiadomość trafia do właściwej sesji bez
przełączania sesji na zegarku czy Pucku.

- Rozdzielacz to zwykły czat Claude'a w projekcie o nazwie **SessionRouter** na komputerze (od
  buildu 125, 2026-11-29: właściciel ma nazwy projektów po angielsku; telefon przyjmuje też
  „Rozdzielacz” i „Router”, bez względu na wielkość liter, spacje i myślniki). Wybiera się go jak
  każdą sesję (zegarek, Puck, auto). Na listach jest pierwszy i nazywa się jak jego projekt, np.
  „SessionRouter: <bieżąca sesja>”; tak też mówi o nim w komunikatach („SessionRouter nie
  odpowiedział.”).
- Nagranie dla rozdzielacza telefon zamienia w prośbę (`voice-router-request.ts`): do 20 sesji z
  projektem, tytułem, ostatnim poleceniem właściciela (`prompt` z `worktree.ps`) i ostatnią
  wiadomością sesji, bieżąca sesja i słowa właściciela. Każda prośba jest samodzielna, więc
  rozdzielacz nie musi pamiętać rozmowy.
- Rozdzielacz odpowiada jedną linijką JSON (`voice-router-decision.ts`): `send` (sesja i słowa,
  które ją tylko nazywały), `select` (sama zmiana bieżącej sesji, np. „ustaw bieżącą sesję …”) albo
  `ask` (krótkie pytanie, gdy pasuje kilka sesji). Następne nagranie odpowiada na pytanie, a
  wcześniejsze słowa czekają do 5 minut.
- Wiadomość dostarcza telefon, tą samą drogą co odpowiedź z zegarka (`sendCarReply`), więc sesja
  docelowa dostaje zwykłą wiadomość od właściciela. Z treści znika tylko nazwa sesji z początku albo
  końca, gdy pasuje dokładnie. Reszty słów rozdzielacz zmienić nie może.
- Odpowiedzi rozdzielacza nie są czytane (`carLetsRead`), nie trafiają do „Ostatnich” i nie zapalają
  Pucka. Pojedyncze naciśnięcie Pucka przy wybranym rozdzielaczu czyta ostatnią wiadomość bieżącej
  sesji (`routedPane`).
- Zegarek i Puck mówią zdanie złożone przez telefon: „Wysłałem do …: …”, „Bieżąca sesja: …”, pytanie
  rozdzielacza albo powód, dla którego nic nie poszło (`PhoneVoiceTest.kt`, `Session.router`). Na
  decyzję telefon czeka do 75 s, a strona natywna na całość do 150 s (`CarData.kt`; zwykła
  odpowiedź 30 s).
- **Puck (build 114, prośby właściciela):** trzymanie 3 sekundy zawsze nagrywa dla rozdzielacza, bez
  względu na wybraną sesję, i ma własny dźwięk: trzy szybkie rosnące nuty po 3 s od naciśnięcia
  (`PuckRemote.kt` odlicza od gestu 7, `PhoneVoiceTest.toRouter`). Puszczenie wcześniej zostawia
  wybraną sesję.
- **Nowa sesja (build 148, prośba właściciela):** „PrivateChat, nowa sesja, <treść>” albo „Stwórz
  nową sesję w PrivateChat, <treść>” daje decyzję `new` z listy projektów (`carProjects`, bez
  projektu routera). Telefon zakłada czat Claude'a (`createCarSession`) i wysyła treść jako pierwszą
  wiadomość (`voice-router-new-session.ts`, ponowna próba, gdy świeży czat nie ma jeszcze `fence`).
  Bez treści sesja tylko powstaje i staje się bieżąca, więc następne nagranie bez nazwy trafia do niej.
  Do pierwszej tury czat nie ma wiersza w `worktree.ps`, więc telefon sam dopisuje go do listy sesji
  (od 2026-12-08 wspólnie dla auta, pilotów i routera: „Nowa sesja z auta od razu na liście sesji”).
  Próba z Sonnetem: obie formy rozpoznane, 7–8 s razem ze startem Claude'a.
- **Zamykanie i rozumowanie (prośby właściciela, 2026-12-01):** decyzja `close` (np. „zamknij sesję
  …”) nic jeszcze nie zamyka. Telefon pyta „Zamknąć sesję …? Powiedz tak.” i sam, bez routera,
  sprawdza następne nagranie (`voice-router-session-actions.ts`, 90 s). „Tak” zamyka czat przez
  `agentSession.close`, „nie” zostawia sesję, a każde inne słowa idą do routera jak zwykle. Decyzja
  `effort` (np. „ustaw rozumowanie na wysokie”: niskie, średnie, wysokie, bardzo wysokie,
  maksymalne) ustawia opcję `effort` czatu przez `agentSession.setOption`, tak jak wybór w czacie.
  Terminali to nie dotyczy. Próba z Sonnetem: „W sesji Android Auto ustaw rozumowanie na bardzo
  wysokie” daje `effort` `xhigh`, a sesji, której nie ma na liście, router nie zamyka, tylko pyta.
- **Więcej komend (prośby właściciela, 2026-12-03):** `status` („co się dzieje?”: kto czeka na zgodę,
  kto na ciebie, kto pracuje, ile skończonych; z listy sesji, `voice-router-status.ts`), `read` („co
  odpisał Garmin?”: ostatnia wiadomość sesji głosem pilota), `approval` (telefon czyta prośbę agenta
  i pyta „Zatwierdzić?”; „tak” wybiera opcję `allow_once`, „nie” `reject_once`, a „odrzuć” od razu
  odrzuca; `voice-router-approvals.ts`), `stop` (`agentSession.cancel` bez wskazania tury), `model`
  (rodzina modelu, np. opus, dopasowana do listy z `agentSession.options`) i `command`, czyli
  dowolny skill w sesji jako `/nazwa`. Na wait-what nie trzeba angielskiej nazwy: „zaraz, co?”, „nie
  rozumiem”, „wytłumacz prościej” i przekręcone „łejt łot” router tłumaczy na `/wait-what`. Router
  widzi stan każdej sesji (working, blocked, waiting, done). Próba z Sonnetem: wszystkie sześć form
  rozpoznane, 6–7 s.
- **Router w ukrytym projekcie (prośba właściciela, 2026-12-03):** czat routera jest brany ze
  wszystkich wierszy `worktree.ps`, także z projektów ukrytych w Orce i pominiętych przez filtr
  projektów. Od buildu 165 filtr chował SessionRouter i auto mówiło „Brak czatu SessionRouter na
  komputerze”. Projekt SessionRouter jest teraz w Orce ukryty, żeby czatu nie zamknąć przez
  pomyłkę. Gdy jest projekt SessionRouter, czaty starszych nazw (Rozdzielacz) są pomijane
  (`preferredRouters`).
- **Tytuł nowej sesji (prośba właściciela, 2026-12-03):** decyzja `new` ma pole `title` („Random, nowa
  sesja o tytule Pogoda, …”). Telefon nie może sam zmienić nazwy czatu (`agentSession.rename` nie
  jest na liście metod telefonu), więc pierwsza wiadomość zaczyna się prośbą do czatu, żeby nadał
  sobie tę nazwę poleceniem `orca chat rename` i nie wspominał o tym. Próba z Sonnetem: `title`
  „Pogoda” i `cut` z tytułem, 7 s.
- **Słowo „Orka” w słuchawkach (prośba właściciela, 2026-12-13):** przytrzymanie słuchawek nagrywa dla
  bieżącej sesji, a do routera idą tylko słowa zaczęte od „Orka” (także „Orca”, „Orko”). Wcześniej
  wszystko szło do routera, a gdy telefon go nie widział, po cichu do bieżącej sesji; tak 2026-12-13
  prośba o nową sesję trafiła do ostatniego projektu. „Orka” tylko otwiera polecenie, a router czyta
  całą resztę. Najpierw drugie „Orka” zamykało polecenie, a dalsze słowa szły jako wiadomość (build
  184), ale nazwa projektu OrcaNext („Orka Next”) zamykała je w środku i router pytał, w którym
  projekcie. Build 186 omijał nazwy z listy; właściciel wolał prostszą zasadę i od buildu 187
  zamykającego słowa nie ma. Nowa sesja jest dwuetapowa: „Orka, nowa sesja w Random”, telefon pyta
  „Założę nową sesję w Random. Jaka ma być pierwsza wiadomość?”, a następne nagranie bez „Orka”
  (do 2 minut) zakłada sesję i wysyła je bez zmian; „anuluj” rezygnuje, a „Orka …” zaczyna nowe
  polecenie. Router nie wycina już pierwszej wiadomości z polecenia. Słowa bez „Orka” idą do
  wybranej sesji, z wyjątkiem odpowiedzi na pytanie routera (do 2 minut) i „tak” albo „nie” przy
  zamykaniu i zgodach. Bez czatu routera słowa z „Orka” nie idą nigdzie, telefon to mówi. Router
  bierze wybraną sesję pilotów za bieżącą. Puck (3 s), zegarek z wybranym routerem i ekran routera
  w aucie dalej wysyłają wszystko do routera; „Orka” na początku nie przeszkadza.
- **Nazwy komputerów (prośba właściciela, 2026-12-13):** lista sesji i projektów dla routera ma
  kolumnę z nazwą komputera (z profili hostów na telefonie), bo ten sam projekt bywa na dwóch
  komputerach. Decyduje komputer, który właściciel nazwie („nowa sesja w Random na laptopie”). Bez
  nazwy router bierze ten, na którym jest bieżąca sesja, a pyta tylko, gdy tam takiego projektu nie
  ma. Router działa z sesjami każdego komputera, z którym telefon jest połączony, ale sam czat
  SessionRouter jest na domowym komputerze: bez połączenia z nim routera nie ma. Próba z Sonnetem:
  4 z 4 dobrze (komputer nazwany, bez nazwy przy bieżącej sesji na każdym z dwóch komputerów, nazwa
  jednoznaczna).
- Czekanie działa przy zgaszonym ekranie. Zegary JS wtedy stoją, więc odpytywanie historii czatu
  idzie przez natywny `sleep` (`OrcaVoiceBackgroundModule.kt`).
- **Na komputerze:** folder `SessionRouter` (od 2026-11-29; pierwszy, `Rozdzielacz`, jest w Orce
  ukryty) dodany do Orki jako projekt folderowy
  (`orca repo add --path … --kind folder`) i w nim czat na szybkim modelu (`orca agent launch
  --agent claude --worktree path:… --model claude-sonnet-5-5 --effort low --surface chat`). Wszystko
  na abonamencie, bez klucza API (decyzja właściciela).
- Próba 2026-11-29 (`claude -p`, Sonnet 5.5, niski wysiłek, prawdziwa lista 12 sesji): „Odkurzacz,
  niech jutro rano posprząta kuchnię.” → `send` do „Sterownik odkurzacza” z `cut` „Odkurzacz”;
  „Ustaw bieżącą sesję na Puck.” → `select` Puck.js; „W tej sesji od zegarka dodaj…” → `ask`
  („Sterowanie Orką”, „Puck.js” czy „Android Auto”?), bo żaden tytuł nie mówi o zegarku. Bez
  ostatnich poleceń właściciela wybrał tu źle Puck.js. Każda próba 7–23 s razem ze startem
  Claude'a; czat rozdzielacza działa cały czas, więc powinien odpowiadać szybciej.
- Do sprawdzenia: ile trwa decyzja (Sonnet przy niskim wysiłku, Haiku, jeśli za wolno); czy dopisek
  hooka trybu głosowego nie psuje odpowiedzi JSON; rosnąca historia czatu rozdzielacza. `/clear`
  może dać czatowi nowy identyfikator (`replacementSessionId`) i zegarek zgubiłby wybór, więc na
  razie zostaje autokompaktowanie Claude'a.

## Przycisk słuchawek Shokz (2026-11-29)

**Stan: podwójny klik i przytrzymanie działają (build 119); klik kończący nagranie przez rozmowę
Orki zbudowany, niesprawdzony.** Prośba właściciela: wycisnąć więcej z przycisku OpenRun Pro (S810,
„OpenRun Pro by Shokz”), obok zegarka, Pucka i auta.

- Co wysyła przycisk (instrukcja S810): klik to play/pauza, podwójny klik to następny, potrójny to
  poprzedni (oba tylko, gdy coś gra), przytrzymanie 2 s woła asystenta głosowego telefonu. Klik w
  rozmowie odbiera ją albo kończy. Głośność i kombinacje przycisków zostają w słuchawkach.
- Play, pauza i skoki idą do aplikacji, która ostatnio grała (`MediaPlayerList.sendMediaKeyEvent`
  w AOSP), więc Orka dostaje je tylko w trakcie czytania i 10 minut po pauzie.
- **Podwójny klik w trakcie czytania:** następna wiadomość, a bez następnej czytanie się kończy i
  nowa wiadomość jest czytana od razu, bez pauzy (`nextMessage`). To samo dla wiadomości czytanej poza
  kolejką (przycisk Read, zegarek, Puck, auto): kończy się tak, jakby doczytała do końca. Sesja
  multimediów oferuje Next tylko przy czekającej wiadomości (auto wyszarza przycisk), więc
  `ReadAloudMediaSession.onMediaButtonEvent` sama przyjmuje ten klawisz. Każdy klawisz trafia do
  dziennika telefonu („Headset key: …”).
- **Przytrzymanie 2 s:** słuchawki proszą o asystenta (HFP `AT+BVRA=1`), a stos Bluetooth otwiera
  aktywność z `android.intent.action.VOICE_COMMAND` (`HeadsetSystemInterface.activateVoiceRecognition`).
  Bierze ją `HeadsetVoiceActivity`: nagranie jak z Pucka, dla rozdzielacza, a bez niego dla
  wybranej sesji. Działa też wtedy, gdy przyciski muzyki ma YouTube. Przy pierwszym przytrzymaniu
  Android może zapytać, która aplikacja ma odpowiadać: Orka i „Zawsze”. Przytrzymanie przestaje
  wtedy otwierać asystenta Google.
- Test właściciela (build 119): przytrzymanie dochodzi (`startVoiceRecognitionByHeadset`, potem
  okno wyboru z Orką, Home Assistant i Google). Po wyborze Orki nagranie rusza.
- **Klik w trakcie nagrywania wysyła (rozmowa Orki, `ReplyCall.kt`):** w rozmowie klik słuchawek
  znaczy „zakończ rozmowę” (`AT+CHUP`). Rozmowa wirtualna z `setCommunicationDevice` kończy się wtedy
  w samym stosie Bluetooth (`stopScoUsingVirtualVoiceCall` z procesu Bluetooth), bez żadnego znaku
  dla aplikacji, a kanał dźwięku na tym telefonie zostaje otwarty. Tak było w teście 119: klik
  nic nie zrobił, nagranie stało do limitu 3 minut. Dlatego nagranie idzie teraz w rozmowie
  samodzielnej Orki (Telecom, `CAPABILITY_SELF_MANAGED`, `ReplyCallService`). Stos Bluetooth
  zgłasza ją słuchawkom (jego `BluetoothInCallService` ma `INCLUDE_SELF_MANAGED_CALLS`), a
  „zakończ rozmowę” trafia do `ReplyConnection.onDisconnect` i kończy nagranie. Bez słuchawek
  Bluetooth, bez Telecom albo bez trasy do słuchawek w 4 s zostaje stara droga. Dotyczy też
  nagrań z zegarka i Pucka.
- **Minuta bez słów kończy nagranie** (prośba właściciela, 2026-11-29), tak jak drugie naciśnięcie:
  liczy się od ostatnich słów rozpoznawania (wynik częściowy albo segment). Limit 3 minut zostaje.
- Utrata kanału dźwięku w trakcie nagrania (`watchCallChannel`) też je kończy.

## Android Auto w osobnym menu, powrót w odtwarzaczu (2026-11-29)

- Przełącznik odtwarzacza przeniesiony z Read aloud do osobnego menu, o co prosił właściciel.
  Ścieżka: Ustawienia → Android Auto → „Media player in the car”. Menu jest tylko na Androidzie
  (`android-auto-settings-screen.tsx`).
- Według właściciela wyłączenie odtwarzacza nic w aucie nie zmieniło. Android Auto może sprawdzać
  listę aplikacji dopiero przy nowym połączeniu, dlatego notatka pod przełącznikiem każe wyłączyć
  i włączyć auto.
- W odtwarzaczu nie dało się wrócić podczas przeglądania projektów. Przyczyną mogło być
  `CarMediaBrowser.refresh()`: zgłaszał zmianę również dla korzenia, czyli dwóch zakładek, a to
  może cofać listę w aucie do zakładki. Teraz korzeń jest pomijany. Jeszcze nie sprawdzone w aucie.

## Pełny ekran w aucie: listy się nie wywracają (build 121, 2026-11-29)

- Po wyłączeniu odtwarzacza (i wymuszonym zatrzymaniu Android Auto) właściciel pierwszy raz
  zobaczył w aucie pełny ekran Orki z komputerami. Po wejściu w komputer aplikacja się wywracała.
- Przyczyna: listy z „Odśwież” miały na pasku dwa przyciski z napisami („Odśwież” i
  odtwarzanie). Car App Library 1.4.0 dopuszcza na pasku listy najwyżej jeden napis
  (`ActionsConstraints.ACTIONS_CONSTRAINTS_SIMPLE`, `setMaxCustomTitles(1)`, sprawdzone `javap`
  w AAR), więc `ListTemplate.Builder.setActionStrip` rzucał wyjątek. Ekran komputerów miał tylko
  jeden przycisk, dlatego działał.
- Teraz przycisk odtwarzania jest ikoną (pauza, odtwórz, stop; te same ikony co w powiadomieniu),
  a napis ma tylko „Odśwież”.

## Odpowiedź w aucie: pauza nie przerywa, cały tekst widać (build 124, 2026-11-29)

- Właściciel: dyktowanie w pełnym ekranie urywało się przy każdej pauzie, a widać było tylko
  pierwsze zdanie w jednym wierszu.
- `CarVoiceInput.kt`: zamiast nowego rozpoznawania po każdej pauzie jest jedna sesja
  segmentowa (`EXTRA_SEGMENTED_SESSION` = `EXTRA_AUDIO_SOURCE`) z mikrofonem auta przez
  potok, tak jak w `PhoneVoiceTest` przy słuchawkach.
  - Pauza kończy tylko segment.
  - Sesja kończy się po „Wyślij”, które zamyka dźwięk, a rozpoznawanie oddaje resztę słów, albo
    po minucie bez słów.
  - Interpunkcja przez `EXTRA_ENABLE_FORMATTING`.
- `CarReplyScreen.kt`: tekst idzie wierszami (około 32 znaki) przez tytuły i teksty wierszy
  panelu. Status jest w pierwszym tytule. Liczba wierszy jest stała (limit auta z
  `ConstraintManager`, najwyżej 4), więc każda zmiana jest odświeżeniem. Gdy tekst się nie mieści,
  widać najnowsze wiersze.
- „Wyślij” w trakcie słuchania czeka na ostatnie słowa („Kończę słuchanie…”) i dopiero wysyła.

## Odpowiedź w aucie: bez „Tego zadania nie można wykonać podczas jazdy” (build 125, 2026-11-29)

- W 124 ekran odpowiedzi od razu pokazywał „Tego zadania nie można wykonać podczas jazdy”.
- Przyczyna: wiersze dyktowanego tekstu siedziały też w tytułach wierszy panelu. Android Auto
  liczy zmianę tytułu w `PaneTemplate` jako nowy krok, a nie jako odświeżenie. Ekran odpowiedzi
  jest piątym krokiem (komputer, projekt, sesje, sesja, odpowiedź), więc już pierwsza zmiana
  przekraczała limit, którego w czasie jazdy nie wolno przekroczyć.
- Do 123 tytuł był stały, a zmieniał się tylko tekst wiersza, i to Android Auto przyjmował.
- Teraz tytuły są stałe („Twoja odpowiedź”, pozostałe puste), a każdy wiersz ma zawsze dwa
  teksty. Status i tekst idą tylko w teksty wierszy.
- Na pierwszym ekranie auta (prośba właściciela) są teraz najnowsze sesje: „Ostatnia sesja”,
  „Poprzednia sesja”, „Wcześniejsza sesja”, a w tekście nazwa sesji, projekt i stan. Z nich
  odpowiedź jest trzecim krokiem zamiast piątego. Tytuły wierszy są stałe, więc nowa sesja jest
  odświeżeniem. Liczba sesji (1–3) mieści się obok komputerów w limicie listy auta
  (`CONTENT_LIMIT_TYPE_LIST`).
- Przewijanie listy nie jest krokiem. Krokiem jest nowy ekran albo zmiana treści, która nie jest
  odświeżeniem.

## Router sesji na górze, nazwy sesji w ostatnich wiadomościach (build 126, 2026-11-29)

- Pierwszy wiersz pierwszego ekranu auta to „Router sesji” (prośba właściciela).
  - Otwiera od razu dyktowanie do czatu SessionRouter, który kieruje polecenie do wskazanej sesji.
    To drugi krok.
  - Tekst wiersza to tytuł czatu routera („SessionRouter: <cel>”).
  - Bez czatu routera wiersz mówi, że go nie ma.
- „Ostatnia sesja” i kolejne pomijają czat routera. `withRouters` stawia go na początku listy sesji.
- Liczba ostatnich sesji (1–3) mieści się teraz obok routera, „Ostatnich wiadomości” i komputerów.
- „Ostatnie wiadomości”: tytuł wiersza to nazwa sesji, pod nim projekt i godzina, potem początek
  wiadomości. Wcześniej był tylko projekt.

## Odpowiedzi na wiadomości innych czatów nie są czytane (build 128, 2026-11-29)

- Właściciel usłyszał „OK.”, które jeden czat odpisał innemu czatowi. Prośba właściciela: to
  „wiadomość do agenta, a nie odpowiedź”, więc telefon ma jej nie czytać. Agent może pisać w takiej
  turze pełnymi zdaniami.
- Przyczyna: czat Orki ukrywa wiadomość od innej sesji (`isMeta`). Dlatego odpowiedź na nią
  wyglądała jak druga odpowiedź na ostatnią wiadomość właściciela, a strumień czatu też uznawał ją
  za odpowiedź właścicielowi.
- Historia czatu wie, co zaczęło turę. Wiadomość wysłana przez Orkę (wpisana, podyktowana albo
  wysłana przez telefon w imieniu właściciela) staje się w wierszu tury `userItemId` i ma
  `requestedAt`. Turę zaczętą wiadomością innej sesji albo końcem zadania w tle wiersz wskazuje
  sam siebie i nie ma `requestedAt` (sprawdzone na prawdziwym czacie 2026-11-29).
- `speech/structured-turn-opener.ts`: odpowiedź z takiej tury nie jest czytana, chyba że
  właściciel napisał coś w trakcie tej tury (od tej wiadomości) albo w ustawieniach jest włączone
  czytanie odpowiedzi z innych tur. Działa dla odpowiedzi końcowych (`structured-reply-text.ts`) i
  dla każdej wiadomości ze strumienia (`chat-message-feeds.ts` pyta historię, w kolejności).
  Gdy historii nie da się odczytać, wiadomość jest czytana jak dotąd. Czaty terminalowe bez zmian.

## Instalacja na telefonie przez UnknownAuto, nie przez adb (2026-11-29)

- Po wersji 128 auto znów pokazywało Orkę jako komunikator („Brak nowych wiadomości podczas tej
  trasy”).
- Log telefonu przy połączeniu z autem: `CAR.VALIDATOR: Package DENIED; failed all other checks
  [com.stably.orca.mobile]`. Wersję 128 zainstalował `install-phone.ps1` przez
  `adb install -r -i com.android.vending`, więc inicjatorem instalacji była powłoka
  (`initiatingPackageName=com.android.shell`).
- Pełny ekran działał w aucie tylko po instalacjach przez UnknownAuto, gdzie inicjatorem jest
  systemowy instalator (`initiatingPackageName=com.google.android.packageinstaller`).
  Wcześniejszy wniosek, że wystarczy `adb install -i`, był błędny.
- `install-phone.ps1`:
  - wysyła APK do `/sdcard/Android/data/com.mag.unknownauto/files/pending.apk`;
  - otwiera `com.mag.unknownauto/.InstallActivity` z `--es apk`;
  - czeka do 2 minut, aż właściciel naciśnie Install i Aktualizuj;
  - na końcu sprawdza wersję, znak Google Play i inicjatora.
- Gdy na telefonie nie ma UnknownAuto, zostaje `adb install -r -i com.android.vending`: działa wtedy
  odtwarzacz i powiadomienia, ale bez pełnego ekranu.

## Orka aktualizuje się sama przez Shizuku (build 129, 2026-11-29)

- Prośba właściciela: Orka ma sama robić to, co UnknownAuto, czyli używać Shizuku.
- `ShizukuInstall.kt` uruchamia systemowy instalator przez powłokę (usługa użytkownika Shizuku,
  `OrcaShellService`, `am start -a android.intent.action.INSTALL_PACKAGE`) z
  `INSTALLER_PACKAGE_NAME=com.android.vending`. Plik pobranej aktualizacji idzie z dostawcy Orki
  (`grantUriPermission` dla instalatora).
- Wynik jest taki jak z UnknownAuto: `initiatingPackageName=com.google.android.packageinstaller`,
  więc pełny ekran w aucie zostaje. Właściciel naciska tylko „Aktualizuj”.
- Działa na Androidzie 15+ z działającym Shizuku. Za pierwszym razem Shizuku pyta o zgodę dla
  Orki. Gdy Shizuku nie działa albo odmówi, aktualizacja idzie jak dotąd przez UnknownAuto.
- `canInstallUpdates` jest prawdą także przy samym Shizuku, bo uprawnienie „Instalowanie
  nieznanych aplikacji” jest wtedy niepotrzebne.

## Rdzeń pilotów, krok 1 (build 131, 2026-11-29)

- Właściciel zgodził się na przebudowę z `voice/ARCHITECTURE.md` („Po przebudowie”): jeden rdzeń
  pilotów, z którym rozmawia każdy pilot.
- Nowy `RemoteHub.kt` ma listę poleceń (`RemoteCommand`): czytaj ostatnią, stop, wybór sesji, powiedz,
  która wybrana, nagraj odpowiedź (do wybranej sesji, do routera albo do wskazanej sesji), przekaż
  do routera, zakończ odpowiedź i test mikrofonu. Rdzeń na razie woła ten sam kod, który piloty
  wołały same, więc działają tak samo jak wcześniej.
- Puck, zegarek i przytrzymanie słuchawek wysyłają już polecenia do rdzenia zamiast do
  `PhoneVoiceTest`, `RemoteSelection` i `ReadAloudControls`. Auto zostaje na razie bez zmian.
- Dziennik na ekranie „Remote controls” pokazuje każde polecenie, np. „Puck → RecordReply(selected)”.
- Od buildu 132 także wydania z komputera (`install-phone.ps1`) idą przez samą Orkę: adb wysyła APK do
  `/sdcard/Android/data/com.stably.orca.mobile/files/update.apk`, a potem wywołuje
  `ShellUpdateReceiver` (chroniony uprawnieniem `DUMP`, które ma tylko powłoka). Orka instaluje
  wtedy przez Shizuku, a właściciel naciska tylko „Aktualizuj”. UnknownAuto zostaje jako zapas dla
  starszych buildów albo gdy Shizuku nie działa.

## Rdzeń pilotów, krok 2 (build 133, 2026-11-29)

- Do `RemoteHub` przeszło to, co piloty mają wspólne:
  - wybrana sesja (`RemoteHub.selected`, `select`, limit `MAX_SESSIONS`; wcześniej `RemoteSelection`
    w pliku Pucka),
  - dziennik (`RemoteHub.log`, `readLog`, `clearLog`; wcześniej `GarminRemote.note`; plik
    `garmin-remote.log` ten sam),
  - tryb testu (`RemoteHub.testMode`, `onlyLogged`; wcześniej `RemoteTest.kt`, którego już nie ma),
  - własny głos pilotów (`RemoteHub.say`, silnik w nowym `RemoteVoice.kt`; wcześniej w
    `GarminRemote`).
- Nazwy gestów Pucka i czas od wciśnięcia w trybie testu są w `PuckRemote.kt`, bo to wiedza samego
  Pucka.
- Puck nie woła już kodu zegarka. Nagranie odpowiedzi (`PhoneVoiceTest`) i rozmowa Orki
  (`ReplyCall`) piszą do dziennika i mówią przez rdzeń.
- Działanie bez zmian. Krok 3: `CarData` przestaje wołać piloty po nazwie, a piloty słuchają stanu.

## Rdzeń pilotów, krok 3 (build 134, 2026-11-29)

- `RemoteHub` ma listę słuchaczy: `subscribe` i `publish`, z trzema zdarzeniami (`RemoteEvent`):
  `SessionsChanged` (nowa lista sesji z komputera), `AgentReplied` (nowa wiadomość agenta na górze
  ostatnich) i `SelectionMoved` (pilot zmienił wybraną sesję).
- `CarData.set` nie woła już `GarminRemote`, `PuckRemote` ani `CarMediaBrowser`, tylko ogłasza zmianę.
  Zegarek słucha listy sesji i wyboru innego pilota, Puck odpowiedzi agenta (dioda, dziś wyłączona),
  a odtwarzacz w aucie listy sesji, póki Android Auto go trzyma.
- Wybór sesji Puckiem idzie do zegarka jako `SelectionMoved`, a nie przez wywołanie
  `GarminRemote.showSelected`.
- Działanie bez zmian.

## Rdzeń pilotów, kroki 4 i 5 (build 135, 2026-11-29)

- Nowe nazwy: `CarData` to `SessionHub` (lista sesji dla wszystkich pilotów i auta), a `PhoneVoiceTest`
  to `VoiceReply` (nagranie odpowiedzi). Na moście JS są `setSessions`, `replyResult` i
  `newSessionResult` oraz zdarzenia `onRemoteReply`, `onRemoteRead` i `onRemoteNewSession`. Nazwy
  tylko auta zostają (`onCarSession`, `onCarLive`, `onCarHistory`, `setCarHistory`).
- Każdy pilot to `Remote` (`Remotes.kt`), z nazwą do dziennika i `start`. `Remotes.all` wymienia
  zegarek, Pucka, słuchawki (`HeadsetRemote`) i auto (`CarRemote`); aplikacja uruchamia je razem.
- Auto wysyła polecenia do rdzenia: przycisk czytnika (`Reader`), wiadomość do przeczytania
  (`ReadMessage`), śledzenie na żywo (`FollowLive`), odpowiedź (`SendReply`) i nową sesję
  (`NewSession`). Nowa sesja z zegarka też idzie przez rdzeń.
- Ekran „Remote controls” ma zakładkę Car, a polecenia zegarka i słuchawek trafiają do ich zakładek.
- `voice/ARCHITECTURE.md` opisuje teraz stan po przebudowie: warstwy, rdzeń i jak dodać nowy pilot.
- Działanie bez zmian.

## Rdzeń pilotów, krok 6: gesty do ustawienia (build 136, 2026-11-29)

- Ekran „Remote controls” ma sekcję GESTURES. Właściciel wybiera tam, co robi każdy gest Pucka (jedno,
  dwa i trzy naciśnięcia, „krótko, potem długo”, trzymanie) i przytrzymanie słuchawek 2 s.
- Do wyboru: przeczytaj ostatnią, stop, następna i poprzednia sesja, powiedz, która wybrana, odpowiedź
  do wybranej sesji, odpowiedź przez router albo nic. Domyślnie każdy gest robi to, co dotąd.
- Wybór trzyma telefon (`RemoteGestures.kt`, SharedPreferences `orca-remote-gestures`), więc piloty
  znają go także przy zgaszonym ekranie. JS czyta go przez `getRemoteGestures` i zapisuje przez
  `setRemoteGesture` (`remote-gestures.ts`, `remote-gesture-settings.tsx`).
- Zostają dwie zasady: podczas nagrania każde naciśnięcie je kończy, a gdy Orka mówi, krótkie
  naciśnięcie tylko ją ucisza. Trzymanie Pucka przez 3 s przekazuje do routera tylko odpowiedź do
  wybranej sesji.

## Bez UnknownAuto w aktualizacji, notatki wydań, jeden skrypt wydania (build 137, 2026-11-30)

- Prośba właściciela: usunąć resztki UnknownAuto. `UpdateInstaller.kt` nie szuka już
  `com.mag.unknownauto`, a manifest nie wymienia go w `<queries>`.
  - Z Shizuku aktualizacja idzie jak dotąd (`ShizukuInstall.kt`). Gdy Shizuku zawiedzie, jest
    komunikat o błędzie.
  - Bez Shizuku działa sesja instalatora Orki (Android 12+) albo systemowy instalator. Orka staje się
    wtedy swoim własnym instalatorem, więc Android Auto może schować pełny ekran do następnej
    aktualizacji przez Shizuku.
  - Notatka w menu Android Auto mówi, że pełny ekran wymaga aktualizacji przez Shizuku.
- Prośba właściciela: notatki wydań w jednym pliku i skrypt, który buduje z notatkami jako
  argumentem.
  - [RELEASE-NOTES.md](RELEASE-NOTES.md) ma wpisy od buildu 120.
  - `release.ps1` robi build, notatki, commit, wydanie i instalację (sekcja „Budowanie”).
  - `publish-github.ps1` bierze „Co nowego” z tego pliku. Zasada jest w `AGENTS.md`.

## Wersja Orki 1.4.282 (build 138, 2026-11-30)

**Stan: zbudowane, niepotwierdzone na telefonie.** Prośba właściciela: scalić z najnowszą Orką z
GitHuba. Baza forka przeszła z `v1.4.265` na `v1.4.282` (kopia gałęzi: `voice-before-1.4.282`).

- Konflikty: 65 plików, w tym 13 plików forka. Pliki spoza forka wzięte z tagu. W plikach forka kod
  Orki z nowego tagu i wstawki forka na nowo:
  - przycisk Read przy odpowiedzi (`MobileNativeChatMessageMeta.tsx`; Orka usunęła z niego
    `rowKey` i `fontScale`, więc `fontScale` podaje teraz wstawka);
  - jeden wiersz wersji w Settings;
  - menu ustawień w trzech grupach Orki: Read aloud po Voice, a Android Auto i Remote controls
    (tylko Android) po Browser;
  - czasownik `native.speech.control` obok nowych czasowników Orki.
- Pliki w czacie: wstawki w kodzie Orki mają po kilka linii.
  - Kontekst plików daje `file-attach/chat-file-attach-provider.tsx` w `MobileSessionContentRow.tsx`,
    więc `MobileSessionActiveContent.tsx` jest znów plikiem Orki bez zmian.
  - Pole wiadomości i przycisk + czytają go przez `file-attach/use-fork-chat-files.ts`.
  - Arkusz Photos/Files czatu terminalowego robi funkcja Orki `mobileNativeChatAttachActions`, więc
    `terminal-chat-attach-actions.ts` zniknął.
  - Wyłączone sprawdzanie pisowni jest teraz w `MobileNativeChatComposerField.tsx`.
- Nowy motyw Orki, R8 i testy: zob. „Aktualizacja z upstream”.
- Sprawdzone tutaj: `tsc` (tylko znany błąd typów `semver` w kodzie desktopu), 387 testów w 61
  plikach, oxlint i oxfmt plików forka, budowa wbudowanej strony (`build-page.mjs`, desktop 1.4.282).
- Desktop właściciela ma 1.4.264, czyli starszy od nowej bazy. Nowe funkcje Orki mogą wymagać
  aktualizacji desktopu.
- Do sprawdzenia na telefonie:
  - przycisk Read i czytanie automatyczne;
  - Files w czacie terminalowym;
  - nowe menu ustawień i wiersz wersji;
  - ekrany auta, Puck, zegarek i słuchawki (R8 mógłby coś wyciąć);
  - aktualizacja przez Orkę.

## Bieżąca sesja idzie za wysłaną i czytaną wiadomością (build 140, 2026-11-30)

- Prośba właściciela: po wysłaniu wiadomości i po przeczytaniu wiadomości na głos ta sesja ma być
  bieżąca dla pilotów, żeby od razu do niej odpowiadać. Ekrany auta nie idą za tą sesją (właściciel:
  „nie podpinaj na razie”). Odpowiedź wysłana z auta i wiadomość czytana z auta też ją przestawiają.
- `RemoteHub.follow(paneKey, from)` ustawia wybraną sesję. Router zostaje poza tym. Zdarzenie
  `SelectionMoved(from, quiet = true)` przesuwa zegarek bez restartu jego odtwarzacza.
- Wysłanie: odpowiedź głosem z zegarka, Pucka albo słuchawek (`VoiceReply`) i odpowiedź z auta
  (`SendReply`), po potwierdzeniu wysłania.
- Czytanie: czytanie automatyczne i czytanie na życzenie pilota albo auta (`readForCar`).
  - Sesja zmienia się, gdy wiadomość się zaczyna, a nie gdy czeka w kolejce
    (`speech/remote-follow.ts`, most `selectRemoteSession`).
- Potem (prośba właściciela, 2026-11-30) także wiadomość wysłana z czatu na telefonie i przycisk Read:
  - `followSentMessages` obserwuje zapytania klienta komputera (`host-logical-client.ts`).
    Wysłanie do czatu Orki (`agentSession.send` i `queuedMessageSend`, id sesji w kopercie) oraz
    Enter albo polecenie w terminalu agenta przestawiają sesję. Pasującą sesję skrypt szuka na liście
    sesji pilotów.
  - Przycisk Read przestawia sesję czytanej wiadomości. Szuka jej po treści wiadomości, które
    obsłużyło czytanie automatyczne. Starej wiadomości, której tam nie ma, nie znajdzie.
- Czytanie wygrywa z wysłaniem (prośba właściciela, 2026-12-13). Wypowiedź idzie do sesji chwilę po
  nagraniu, a przez router nawet do 150 s później. Jeśli w tym czasie czytnik zaczął wiadomość innej
  sesji, wysłanie już nie przestawia bieżącej sesji (`RemoteHub.follow`, `spokeAt` i `readAt`). Wcześniej
  „Tak, wrzuć” poszło do sesji poprzedniej wypowiedzi, choć właściciel słyszał już inną.
- Pauza w głosie pilotów: pusta linia w tekście daje 600 ms ciszy (`RemoteVoice`). „Wysłałem do
  <sesja>.” i treść nie zlewają się już w jedno, jak przy dwukropku (2026-12-13).

## Aktualizacja pobiera się sama, wersja na pierwszym ekranie ustawień (build 144, 2026-11-30)

- Prośba właściciela: po scaleniu z Orką 1.4.282 wiersz wersji był tylko w Settings → About, a w menu
  głównym About pokazywało wersję Orki (`0.0.x`), nie nasz build. Aktualizacja miała się pobierać sama.
- **Settings:** wiersz „Orca build N” z aktualizacją wrócił na pierwszy ekran (`app/settings.tsx`,
  `SettingsAppUpdateSection`, tytuł `installedBuildTitle`). About go już nie ma.
- **Pobieranie w tle:** gdy sprawdzanie (start, Settings, powrót do Orki co godzinę) znajdzie nowszy
  build, `voiceUpdateInstaller.download(url)` pobiera go bez dotknięcia (`app-update-runtime.ts`).
  - Status ma wtedy `quiet: true`: nakładka się nie pokazuje, instalator się nie otwiera, bo instalacja
    restartuje Orkę i przerwałaby czytanie albo dyktowanie.
  - Po pobraniu: powiadomienie „Update downloaded, Tap to install”, a karta na ekranie głównym i wiersz
    w Settings instalują od razu, bez czekania (Shizuku).
  - Dotknięcie w trakcie pobierania pokazuje nakładkę i instaluje zaraz po pobraniu.
  - Pobiera tylko, gdy Orka może instalować (Shizuku albo zgoda); nie otwiera ekranu zgody sam.
- **Po restarcie bez instalacji** nie pobiera drugi raz: `UpdateInstaller.kt` zapisuje adres obok APK
  (`update-url.txt`), a `downloadedUpdateUrl()` go zwraca.

## Zegarek przełącza się na sesję, do której właśnie napisałeś (build 145, 2026-11-30)

- Właściciel napisał w nowej sesji „Koszt prądu”, a zegarek się na nią nie przełączył. Były trzy
  powody:
  - telefon znał tylko wysłanie do sesji, które już miał na liście, a pierwsza wiadomość nowej sesji
    idzie inaczej;
  - wiadomości wpisanej na komputerze telefon w ogóle nie widział;
  - zegarek dostawał nowy wybór po cichu, bez restartu odtwarzacza, więc tytuł zostawał stary.
- Teraz `followNewPrompts` (`remote-follow.ts`, wołane w `publishCarData`) patrzy na najnowszą
  wiadomość właściciela w każdym wierszu agenta (`prompt`).
  - Gdy się zmieni albo pojawi się nowa sesja, ta sesja jest bieżąca. Liczy się wpisana na telefonie
    albo na komputerze i wysłana pilotem.
  - Pierwsza lista po starcie tylko się zapamiętuje.
  - Wiadomości innych sesji, zadań w tle i systemu są pomijane (`ownerPrompt`).
- Wysłana wiadomość przełącza zegarek z restartem odtwarzacza, więc widać nowy tytuł
  (`selectRemoteSession(paneKey, show)`). Wyjątkiem jest moment, gdy telefon akurat mówi: wtedy po
  cichu. Czytana wiadomość przełącza zawsze po cichu.
- Zegarek, który od startu Orki niczego nie wysłał, jest odnajdywany jak przy wyborze Puckiem.

## Ekran w aucie z zakładkami, kolorami i pływającym mikrofonem (build 146, 2026-11-30)

Właściciel: „zobacz, jak wygląda WhatsApp: ikony, sensowny układ, wiszący przycisk; u nas wszystko
szare, ściana tekstu”. Car App Library podniesiona z 1.4.0 do 1.7.0 (stabilna). Zostaje kategoria
`IOT`, bez udawania nawigacji (własne rysowanie jak w Mapy.cz wymaga kategorii `NAVIGATION`; właściciel
uznał, że nowsze szablony wystarczą).

- `CarHomeScreen.kt`: `HomeScreen` na `TabTemplate` (car API 6+): zakładki Sesje (router, potem sesje
  z ostatnimi wiadomościami: okrągłe inicjały w kolorze stanu, stan kolorem, ▶ przy wierszu, od API 8
  też ↩ odpowiedź), Komputery (kafelki z kółkami), Czytanie (`playerGrid`). Pływające przyciski:
  zielony mikrofon (dyktowanie do routera), niebieski odtwórz/pauza. Wiersze zakładki są ustalane przy
  jej wyborze, więc dane z telefonu to odświeżenie; ponowny wybór zakładki bierze nowe wiersze.
- `CarArt`: kółka z ikoną i inicjały rysowane jako bitmapy (host ich nie wyszarza), kolory stanów
  przez standardowe `CarColor` (host zawsze je przepuszcza). Kolor tylko w drugim wierszu: tytuł wiersza
  koloru nie przyjmuje.
- `CarPlayerScreen.kt`: duże okrągłe przyciski (`ITEM_SIZE_LARGE`, kształt koła; API 8), główny w kolorze.
- Hosty poniżej API 6 dostają dawny `HostsScreen`. Poziom API zapisany przy otwarciu ekranu, widoczny
  w Settings → Android Auto („Car API level”).
- Makieta i porównanie dróg: odpowiedź w czacie z 2026-11-30 (poza repo).

## Pasek czytania na samej górze ekranu (2026-12-03)

Właściciel: pigułki Pause i Stop wisiały nad ekranem i zasłaniały nagłówek czatu; woli stałe
miejsce na samej górze. Teraz `mobile/src/speech/ReplyReaderBar.tsx` (dawniej
`ReplyReaderOverlay.tsx`) to zwykły pasek nad nawigatorem w `mobile/app/_layout.tsx`: zajmuje
miejsce paska stanu i podaje swoją wysokość do `SideSafeArea` (nowy parametr `topOffset` w
`mobile/src/layout/side-safe-area.tsx`), które wtedy zeruje górny margines ekranów. Ekrany
przesuwają się w dół, więc nic nie jest zasłonięte. Okna modalne dalej biorą prawdziwe marginesy
okna (`useWindowSafeAreaInsets`). Gdy nic nie czeka i nic się nie czyta, paska nie ma.

## Wersja Orki 1.4.290 (build 174, 2026-12-04)

**Stan: zbudowane, niepotwierdzone na telefonie.** Prośba właściciela: scalić z najnowszą Orką z
GitHuba. Baza forka przeszła z `v1.4.282` na `v1.4.290` (kopia gałęzi: `voice-before-1.4.290`).

- Konflikty: 13 plików, w tym 7 plików forka. Pliki spoza forka (aktualizator desktopu, workflow
  wydań, główny `package.json`) wzięte z tagu. W plikach forka kod Orki z nowego tagu i wstawki forka:
  - `mobile/app/_layout.tsx`: Orka wydzieliła śledzenie trasy do `NotificationViewingTracker`; pasek
    czytania i jego wysokość zostają w `RootLayout`.
  - Nagłówki projektów na stronie komputera: Orka dała im wspólny `SectionHeader` (13 pt, szary),
    a style forka z `host-screen-secondary-styles.ts` zniknęły. Większy, pogrubiony tytuł forka
    wraca jako parametr `prominent` w `components/list/ListGroup.tsx` (styl `prominentTitle` w
    `section-header-styles.ts`), ustawiony tylko w `host-section-header.tsx`.
  - `MobileSessionContentRow.tsx`: `ChatFileAttachProvider` obejmuje nowy kontekst Orki
    `MobileSessionDockOverlapContext`.
  - `MobileNativeChatComposer.tsx`: fokus pola z nowego `useMobileComposerFocus` Orki, obok
    `useForkAttaching`.
  - `MobileNativeChatMessageMeta.tsx`: Orka dała odpowiedziom własny wiersz `metaReplyActions`; Read
    stoi w nim po kopiowaniu i ⋯ (odstęp `gap` dopisany w `mobile-native-chat-message-styles.ts`).
  - `app-update-settings-rows.tsx`: zostaje jeden wiersz wersji forka (Orka dodała tylko strzałkę ↗
    do „Update”, bo u niej to sklep).
  - `host-logical-client.ts`: nowy znacznik Orki „wraca z tła” razem z regułą forka, że połączenie
    zostaje na pierwszym planie, gdy czytnik czyta w tle.
- Sprawdzone tutaj: `tsc` bez błędów, 622 testy w 102 plikach.
- Desktop właściciela ma 1.4.283, czyli starszy od nowej bazy.
- Do sprawdzenia na telefonie: przycisk Read pod odpowiedzią (odstęp od kopiowania i ⋯), duże
  nagłówki projektów na liście, dołączanie plików w czacie, czytanie w tle przy zgaszonym ekranie,
  pasek czytania na górze.

## Budzenie komputera przez HAL (2026-12-06)

**Stan: zbudowane, niepotwierdzone na telefonie.** Prośba właściciela: na ekranie komputera „dom”
budzić go tak jak aplikacja HAL 9000 z projektu SmartHome. Wybrał budzenie przez HAL: Orca sama
nie wysyła magicznego pakietu ani nie zna Home Assistanta.

- Gdy komputer nie odpowiada, pod nazwą komputera jest pasek „Computer asleep? HAL can wake it.” z
  przyciskiem **Wake** (`mobile/src/wake/HostWakeBanner.tsx`, jedna wstawka w
  `host-screen/workspace-list/host-workspace-list.tsx`). Pasek jest tylko na Androidzie i tylko
  wtedy, gdy HAL jest zainstalowany (`<queries>` z `com.tomaszklin.hal9000` w manifeście
  `orca-voice-background`).
- Wake otwiera `hal9000://wake?address=<adres z endpointu>&name=<nazwa w Orce>&name=<nazwa
  komputera>&back=1` (`host-wake-link.ts`). HAL wybiera komputer po adresie, potem po nazwie, a
  na końcu bierze jedyny komputer, jaki ma. Budzi go jak zwykle: w domowym Wi-Fi sam, a poza domem
  przez Home Assistanta. Po wysłaniu wraca do Orki. Przy błędzie HAL zostaje otwarty, żeby było widać
  komunikat.
- Orca potem przez 2 minuty co 10 s łączy się ponownie, aż komputer odpowie. Bez odpowiedzi pasek
  mówi to i proponuje „Wake again”.
- Strona HAL: `E:\Projects\SmartHome`, `app/www/app.js` (`wakeLink`) i filtr intencji w manifeście
  (HAL 0.1.17, `docs/hal-app.md`).

## Polecenia głosem przy dyktowaniu w aucie (build 155, 160, 162, 177, 2026-12-10)

Polecenie działa tylko na samym końcu fragmentu, po którym rozpoznawanie usłyszało pauzę, i tylko
po słowie „Orka” (`VoiceCommand` w `CarVoiceInput.kt`). Samo polecenie nie trafia do tekstu.

- „Orka wyślij” wysyła, „Orka anuluj” nic nie wysyła i zamyka ekran (build 155).
- „Orka cofnij” kasuje ostatnie słowo, „Orka cofnij cofnij” dwa (build 160), a „Orka cofnij trzy”
  albo „Orka cofnij 5 słów” tyle słów (build 162). Liczby słownie od jednego do dziesięciu, cyfrą do 200.
- Prośba właściciela z 2026-12-08: „Orka skasuj” i „Orka usuń” działają tak samo jak „cofnij”. Przy
  liczbie może też paść „ostatnie”, np. „Orka usuń ostatnie trzy słowa” albo „Orka skasuj dwa
  ostatnie wyrazy”.
- Najpierw znikają słowa z bieżącej rundy słuchania, reszta z wcześniejszych rund
  (`CarReplyScreen.kt`, po „Mów dalej”).
- Sprawdzone 2026-12-08 na 37 zdaniach (JDK, ten sam wzorzec co w kodzie): stare polecenia działają
  jak wcześniej, zdania bez „Orka” albo z innym słowem po poleceniu („Orka usuń wszystko”) zostają
  tekstem.
- Prośba właściciela z 2026-12-10: „Orka zamknij sesję” zamyka sesję, do której się dyktuje, od razu,
  bez pytania (też „zamknij tę sesję”, „zamknij czat”, „Orko”, bez polskich liter). Podyktowane słowa
  przepadają. Auto mówi „Zamknąłem sesję …” i wraca za ekran tej sesji, do listy. Polecenie idzie
  przez rdzeń (`RemoteCommand.CloseSession`, `SessionHub.close`, zdarzenie `onRemoteClose`), a JS
  zamyka czat tak samo jak router po „tak” (`agentSession.close`, `car-close-session.ts`). Terminali
  nie zamyka. Czatu routera nie zamyka nigdy: tam słowa „Zamknij sesję.” idą do routera, który pyta o
  bieżącą sesję i czeka na „tak”.

## Kafelki projektów w aucie: „5 / 2” (2026-12-08)

Właściciel: w zakładce Projekty napis „sesje: 5 · aktywne: 2” urywał się na „akty…”; lepiej „5 / 2”
z drugą liczbą na niebiesko albo krótszy wiersz.

- Kafelek projektu pokazuje „wszystkie / aktywne” (`CarArt.counts`). Aktywne to sesje w stanie innym
  niż „done”, w kolorze `Tone.BUSY`; bez aktywnych zwykłe „0”, bez sesji dalej „Brak sesji.”.
- To samo na kafelkach `ProjectsScreen` (hosty poniżej car API 8) i komputerów („online · 5 / 2”).
- Wiersze list (`HostsScreen`, lista w odtwarzaczu) mają miejsce, więc tam zostaje pełny opis.

## Nowa sesja z auta od razu na liście sesji (2026-12-08)

Właściciel: po utworzeniu nowej sesji w Android Auto tej sesji nie było na liście sesji.

- Przyczyny:
  - Czat nie ma wiersza w `worktree.ps` przed pierwszą turą, a telefon wysyłał do auta tylko
    wiersze z komputera. Router dopisywał swoją nową sesję tylko do własnych kandydatów.
  - Ekran sesji projektu (`SessionsScreen`) ustalał wiersze raz, przy otwarciu. Po powrocie z
    ekranu odpowiedzi pokazywał więc listę sprzed nowej sesji, a od car API 6 nie ma tam Odśwież.
- Teraz:
  - `car-sessions.ts` pamięta czaty założone z auta, zegarka i routera (`noteStartedChat`), aż
    komputer je poda, najwyżej 15 minut. `publishCarData` dopisuje je na górę listy pod kluczem
    `new:<id czatu>`, ze stanem „czeka na ciebie”, a po pierwszej wiadomości „pracuje”. Telefon
    wysyła je do auta, zanim auto usłyszy, że sesja powstała.
  - Każda sesja w danych dla auta ma `chatId`. Po nim `SessionHub.session("new:<id>")` znajduje
    sesję także pod kluczem z komputera, więc wiersz zapamiętany na ekranie dalej działa
    (`sessionRow`). Tak samo wybór pilotów (`RemoteHub.selected`); zegarek nie pokazuje już drugiej
    „Nowej sesji” obok prawdziwej.
  - `SessionsScreen` czyta wiersze od nowa, gdy wraca z innego ekranu, jak pierwszy ekran. Przy
    powrocie host pozwala zmienić listę bez liczenia kroku.
  - Router bierze nową sesję z tej samej listy (`pendingRouterSession` i `listedRouterSession`
    usunięte).

## Wersja Orki 1.4.299 (build 179, 2026-12-08)

**Stan: zbudowane, niepotwierdzone na telefonie.** Prośba właściciela: scalić z najnowszą Orką z
GitHuba. Baza forka przeszła z `v1.4.290` na `v1.4.299` (kopia gałęzi: `voice-before-1.4.299`).

- Konflikty: 36 plików, w tym 4 pliki forka. Pliki spoza forka (host terminali w Rust, desktop,
  tłumaczenia, główny `package.json`) wzięte z tagu. W plikach forka kod Orki z nowego tagu i wstawki forka:
  - `host-workspace-list.tsx`: Orka przeniosła tytuł i pasek parowania do `HostListHeader` (z nową
    linią o hostach WSL); pasek budzenia `HostWakeBanner` stoi teraz pod nim.
  - `MobileAgentListRows.tsx`: miejsce agenta zaczyna się od projektu (fork), a Orka dopisuje nazwę
    hosta wykonawczego.
  - `bridge-native-verbs.ts`: `native.speech.control` obok nowego czasownika Orki dla wspólnych agentów.
  - `host-logical-client.ts`: przy zamykaniu połączenia odpinanie czytania w tle obok nowej migracji
    klucza urządzenia Orki.
- Cztery pliki Orki doszły do limitu linii lintera (300 w `.ts`, 400 w `.tsx`), więc wstawki forka
  wyszły z nich: pobieranie strony do `fetchPageBundle` w `embedded-bundle-source.ts`, wpis
  `native.speech.control` do `SPEECH_NATIVE_VERB` w `bridge-reply-speech-verbs.ts`, liczenie
  wysyłania plików forka z `MobileNativeChatComposer` do `MobileNativeChatDraftComposer`, a rozmiar
  i stan przycisku Read idą do `MobileNativeChatMessageMeta` jednym parametrem `read`.
- Nowe testy Orki w `use-shell-update-check.test.tsx` odpowiadały na odczyt manifestu od razu, a
  fork najpierw sprawdza, czy wbudowana strona jest włączona. Testy czekają teraz, aż odczyt dotrze.
- Sprawdzone tutaj: `tsc` bez błędów, 660 testów w 118 plikach (jeden plik nie rusza bez
  `@orca/process-host`, jak wcześniej).
- Desktop właściciela ma 1.4.290, czyli starszy od nowej bazy.
- Z Orki na telefonie: podpowiedzi następnej wiadomości (przesunięcie w prawo przyjmuje), łatwiej
  dostępne „Edytuj i wyślij ponownie”, poprawka wywracania ekranu sesji, załączniki Markdown jako tekst.
- Do sprawdzenia na telefonie: przycisk Read i czytanie w tle, lista agentów (projekt na początku),
  ekran komputera z paskiem budzenia, czat z wbudowaną stroną.

## Aktualizacja tylko przez Shizuku (build 181, 2026-12-09)

- Build 179 wszedł na telefon 2026-12-08 o 22:35 bez Shizuku. Shizuku nie działało, więc Orka
  zainstalowała go sama, sesją swojego instalatora. Na telefonie instalatorem Orki była wtedy Orka,
  a nie Sklep Google, i Android Auto przestał ją pokazywać. Build 180 poszedł tak samo.
- Prośba właściciela: nigdy nie instalować Orki z pominięciem Shizuku (zasada w globalnym
  `CLAUDE.md` właściciela, sekcja „Orka na telefonie”).
- `UpdateInstaller.openInstaller` instaluje już tylko przez Shizuku. Bez niego nic nie instaluje i
  zgłasza błąd „Shizuku isn't running…”. Usunięte: sesja instalatora (`installInSession`,
  `UpdateInstallReceiver`) i systemowy instalator przez `ACTION_VIEW`.
- `canInstallUpdates` mówi teraz, czy Shizuku działa. `openInstallPermission` otwiera aplikację
  Shizuku, a okienko aktualizacji pisze „Start Shizuku to install updates”. Po powrocie do Orki z
  działającym Shizuku aktualizacja rusza sama.
- Android 14 i starsze nie dostają już aktualizacji w aplikacji, bo droga przez Shizuku działa od
  Androida 15.

## Aparat przy dodawaniu zdjęcia (2026-12-11)

- Prośba właściciela: przy dodawaniu zdjęcia do czatu móc od razu zrobić zdjęcie aparatem. U twórców
  Orki to prośba [#38851](https://github.com/stablyai/orca/issues/38851) (otwarta, z kilkoma
  „+1”); ich PR-y #37031 i #42639 nie są włączone, więc fork robi to po swojemu.
- Plus w czacie ma wiersz „Camera” zaraz pod „Photos”. W czacie na terminalu plus otwiera teraz krótką
  listę Photos / Camera / Files zamiast od razu galerii. Pasek terminala ma przycisk „Camera” obok
  „Photo”.
- Zdjęcie robi systemowa aplikacja aparatu (`ImagePicker.launchCameraAsync`), a dalej idzie tą samą
  drogą co zdjęcie z galerii: zmniejszenie, podgląd, miejsce w szkicu. Pierwszy raz Android pyta o
  zgodę na aparat. Bez zgody pojawia się „Camera permission denied”.
- Kod: źródło `camera` w `MobileImageSource` i w `BRIDGE_MEDIA_SOURCES` (`native.media.pick`, bez
  nowego grantu), `launchCamera` w `native-media-device.ts` (zgoda, potem aparat; odmowa to
  `native_media_permission_denied`), `CameraPermissionError` w `media-picker-contract.ts`.
- Przycisk w czacie bierze aparat z `ChatFileAttachContext` (`takePhoto`, z
  `controller.nativeChatImages`), a `ForkChatCameraScope` w `MobileNativeChatDraftComposer` ogranicza
  go do głównego pola czatu, żeby zdjęcie nie trafiło do szkicu innej rozmowy niż edytowana
  wiadomość z kolejki. Tak, bo `MobileNativeChatOverlay`, `MobileNativeChatView` i
  `MobileNativeChatComposer` są na granicy limitu `max-lines` i nie zmieszczą nowego propa.

## Pauza czytania automatycznego zostaje po restarcie (2026-12-15)

- Prośba właściciela: pauza czytania automatycznego ma przetrwać restart Orki. Dotąd żyła tylko w
  pamięci i po restarcie czytanie zawsze ruszało.
- `speech/auto-read-pause.ts` zapisuje pauzę w AsyncStorage (`orca:voiceAutoReadPaused`) przy każdej
  zmianie: z powiadomienia, z auta i z pilotów. Przy starcie wczytuje ją i ustawia czytnik oraz
  powiadomienie. Wybór zrobiony, zanim zapis się wczyta, wygrywa z zapisem.
- Auto pauzuje czytanie na czas dyktowania. Gdy Orka padnie w trakcie dyktowania, po restarcie
  czytanie zostanie wstrzymane; wznawia je przycisk w powiadomieniu albo kafelek w aucie.

## Słuchawki i Puck odpowiadają sesji, którą ostatnio słyszałeś; sygnał w pętli i nazwa sesji (2026-12-18)

- Zgłoszenie właściciela: słowa ze słuchawek poszły do „Blendspace 3D”, choć ostatnio czytała mu
  sesja „Sprawdzenie maila”. Telefonu nie było na adb, więc przyczyny szukaliśmy w kodzie. Bieżąca
  sesja pilotów przesuwała się też po rzeczach, których właściciel nie słyszał:
  - każdy sygnał zegarka (`hello`, pauza, wznowienie) niesie sesję, którą zegarek pokazuje, i po
    cichu ustawiał ją jako bieżącą, także gdy czytnik przestawił już sesję gdzie indziej;
  - komputer, który połączył się później (np. biuro), wyglądał jak nowe wiadomości we wszystkich swoich
    sesjach, i najświeższa z nich stawała się bieżąca (`followNewPrompts` gruntował tylko pierwszą
    listę po starcie);
  - po restarcie Orki wybór znikał, a zastępowała go sesja, która odpisała ostatnia, nawet nieczytana.
- Teraz rdzeń pilotów ma osobno sesję usłyszaną (`RemoteHub.heardKey`, `current()`), zapisaną w
  SharedPreferences (`orca-remote-hub`), więc przetrwa restart. Przestawiają ją tylko:
  - wiadomość, którą czytnik zaczął czytać;
  - słowa wysłane głosem albo z auta („Wysłałem do …”), także te, które rozdzielił router
    (`followHeardSession`, most `heardRemoteSession`), i sesja wybrana głosem;
  - wybór na pilocie: Puck (następna, poprzednia, z nazwą na głos) i zegarek (następna, poprzednia,
    menu).
- Przytrzymanie Pucka i słuchawek, kliknięcie Pucka (czytaj ostatnią) i „która sesja” biorą tę
  sesję. Zegarek pokazuje dalej swoją sesję (`selectedKey`) i jego własna odpowiedź idzie do tej
  pokazanej. Nowe wiadomości z komputera i z czatu na telefonie przesuwają tylko zegarek. Każdy
  komputer gruntuje się teraz na swojej pierwszej liście.
- Zasada z 2026-12-13 zostaje: wiadomość zaczęta przez czytnik po wypowiedzi wygrywa z wysłaniem tej
  wypowiedzi.
- W dzienniku pilotów: „… → replies go to: <sesja>”, „Słuchawki → records for <sesja>” i
  „Voice: start for <sesja> (<klucz>)”.

### Sygnał nagrywania w pętli i nazwa sesji po puszczeniu

- Prośba właściciela: pojedynczy dźwięk startu często ginął, bo kanał rozmowy w słuchawkach otwiera
  się chwilę później, niż Orka myśli. Teraz `RecordingSignal.kt` powtarza krótki dźwięk (G5 300 ms,
  potem 350 ms ciszy) w kanale rozmowy. Wyciszenie na końcu dźwięku zapobiega trzaskom.
  - Puck zgłasza puszczenie (`RELEASE`, polecenie `ReleaseHold`), więc sygnał gra, dopóki Puck jest
    wciśnięty. Po puszczeniu kończy się dźwięk, który akurat gra, razem ze swoją ciszą
    (`RecordingSignal.finish`), więc nie urywa się w połowie. Gdy reklama Pucka zgubi puszczenie,
    sygnał kończy się po 10 s.
  - Słuchawki nie mówią telefonowi, kiedy puszczasz przycisk (przytrzymanie dochodzi jako polecenie
    asystenta po 2 s). Dla nich, zegarka i testu mikrofonu sygnał gra raz. W buildzie 190–192 grał
    3 razy, ale właściciel uznał, że po dodaniu nazwy sesji jeden wystarcza (2026-12-18).
  - Puck trzymany 3 s: pętla zmienia się na dźwięk routera (trzy rosnące nuty).
- Nagrywanie rusza po pierwszym dźwięku, jak wcześniej, więc słowa powiedziane w trakcie sygnału nie
  giną.
- Po sygnale Orka mówi nazwę sesji, do której pójdą słowa, w kanale rozmowy (`RemoteVoice.say` z
  `inCall`). Gdy rozpoznawanie usłyszy słowa właściciela, sygnał i nazwa milkną. Słowa, które są
  tylko nazwą sesji albo jej początkiem, to echo z mikrofonu, a nie właściciel (`SpokenName.kt`).
  Echo na początku wypowiedzi jest wycinane z wysyłanego tekstu, a samo echo znaczy „Nic nie
  usłyszałem”.
- Właściciel: nazwa sesji to obejście kłopotu z wyborem sesji i może zniknąć później.

### Po dzienniku z telefonu (build 191 i 192, 2026-12-18)

- Dziennik pilotów wskazał najpewniejszą przyczynę. O 20:01:09 słuchawki nagrały „Tak, kontynuuj” dla
  BlendSpace 3D, a o 20:01:16 wysłanie tych słów przestawiło bieżącą sesję na BlendSpace 3D, więc
  wcześniej bieżącą była inna sesja. Ta sesja (Sprawdzanie maili, na drugim komputerze) zniknęła na
  chwilę z listy pilotów (zegarek dostał 19 sesji zamiast 20). `selected()` wziął wtedy sesję, która
  odpisała ostatnia. Telefon zmieniał sieć Wi-Fi co kilka sekund („network changed — nudging
  clients”), a komputer, który nie był połączony albo nie odpowiedział, wypadał z listy ze
  wszystkimi swoimi sesjami.
- Build 190 miał tę samą lukę. Build 191 dodał dwa limity czasu (sesje komputera trzymane 2 minuty,
  usłyszana sesja 5 minut), ale właściciel uznał to za obejście („brzmi to jak hack”). Od buildu 192
  działa jedna zasada bez liczników czasu:
  - lista sesji to tylko to, co komputery odpowiedziały przy ostatnim sprawdzeniu, więc jej chwilowy
    brak nie znaczy, że sesji nie ma; `SessionHub.lastListed` pamięta każdą sesję tak, jak była
    ostatnio na liście;
  - `RemoteHub` trzyma usłyszaną sesję w całości (klucz, komputer, nazwa, czat), także po restarcie
    (`heard-session` w SharedPreferences);
  - telefon nigdy sam nie wstawia innej sesji na jej miejsce. Usłyszana sesja znika tylko wtedy, gdy
    jej komputer pokaże listę bez niej (zamknięta albo jej projekt ukryty). Dopiero wtedy przytrzymanie
    bierze sesję z zegarka, a jej nazwę właściciel słyszy przed mówieniem;
  - gdy komputera usłyszanej sesji nie ma akurat na liście, odpowiedź i tak idzie do niej. Wysyłanie
    czeka wtedy na komputer albo mówi, że nie wysłało.
- Dziennik pilotów kasuje się w całości po 64 KB, więc zdarzenia sprzed 20:01:09 przepadły.
