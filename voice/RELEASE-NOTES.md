# Release notes

Co nowego w kolejnych buildach Orki na telefon, od najnowszego. Każdy nowy wpis dopisuje
`voice/release.ps1` z argumentu `-Notes` (zasada od 2026-11-30). Wpisy są krótkie, po polsku i
opisują to, co widać na telefonie. Szczegóły techniczne są w [README.md](README.md).

## Build 194 (2026-12-21)

- Pod każdym projektem widać tylko sesje, w większych wierszach: bez nazw obszarów, gałęzi, PR i
  innych znaczków, jak w OrcaNext.
- Liczba przy nazwie projektu pokazuje, ile ma otwartych sesji, także gdy projekt jest zwinięty.

## Build 193 (2026-12-18)

- Przy słuchawkach sygnał nagrywania gra raz, a zaraz po nim słychać nazwę sesji.
- Puck dalej powtarza sygnał, dopóki go trzymasz. Po puszczeniu sygnał kończy się czysto, bez
  urwanego dźwięku.

## Build 192 (2026-12-18)

- Słuchawki i Puck trzymają się sesji, którą ostatnio słyszałeś, bez żadnego limitu czasu. Telefon
  nie podmienia jej sam; ustępuje dopiero, gdy komputer pokaże, że tej sesji już nie ma.

## Build 191 (2026-12-18)

- Gdy telefon na chwilę traci połączenie z komputerem, jego sesje zostają na liście, więc słowa ze
  słuchawek nie trafiają już do innej sesji.

## Build 190 (2026-12-18)

- Słuchawki i Puck wysyłają do sesji, którą ostatnio słyszałeś, także po restarcie Orki. Zegarek i
  nowe wiadomości z komputera już jej nie przestawiają.
- Sygnał nagrywania powtarza się, dopóki trzymasz Pucka. Przy słuchawkach i zegarku gra trzy razy.
- Po sygnale Orka mówi nazwę sesji, do której pójdą słowa. Gdy zaczniesz mówić, milknie.

## Build 189 (2026-12-15)

- Pauza czytania automatycznego zostaje po restarcie Orki. Wznawia je przycisk w powiadomieniu albo
  kafelek w aucie.

## Build 188 (2026-12-13)

- Wiadomość, którą czytnik zaczął czytać po twojej wypowiedzi, zostaje bieżącą sesją, więc następna
  odpowiedź idzie do niej.
- Po „Wysłałem do …” jest krótka pauza przed treścią, nazwa sesji nie zlewa się już z wiadomością.

## Build 187 (2026-12-13)

- Słowo „Orka” tylko otwiera polecenie dla routera, drugie „Orka” niczego już nie zamyka.
- Nowa sesja w dwóch krokach: „Orka, nowa sesja w projekcie …”, telefon pyta o pierwszą wiadomość, a
  następne nagranie bez „Orka” zakłada sesję i ją wysyła. „Anuluj” rezygnuje.

## Build 186 (2026-12-13)

- Nazwa projektu z „Orka”, na przykład „Orka Next”, nie zamyka już polecenia dla routera, więc
  router wie, w którym projekcie założyć sesję.

## Build 185 (2026-12-13)

- Router sesji wie, na którym komputerze jest każda sesja i projekt. Możesz powiedzieć na przykład
  „Orka, nowa sesja w Random na laptopie”.
- Bez nazwy komputera router wybiera ten, na którym jest bieżąca sesja.

## Build 184 (2026-12-13)

- Przytrzymanie słuchawek wysyła słowa do bieżącej sesji. Do routera idzie tylko to, co zaczniesz od
  „Orka”.
- Drugie „Orka” zamyka polecenie, a dalsze słowa to wiadomość, np. „Orka, nowa sesja w Random, Orka,
  napisz wiersz”. Bez drugiego „Orka” całość jest poleceniem.
- Odpowiedź na pytanie routera oraz „tak” albo „nie” mówisz bez „Orka”.

## Build 183 (2026-12-11)

- Przy dodawaniu do czatu jest teraz „Camera”, pod „Photos”: od razu robisz zdjęcie aparatem i
  trafia do wiadomości.
- W terminalu, w panelu z „Photo” i „File”, jest też przycisk „Camera”.

## Build 182 (2026-12-10)

- W aucie przy dyktowaniu „Orka zamknij sesję” od razu zamyka tę sesję i wraca do listy.
- W aucie komputery są ułożone od tego, na którym agenci pracowali najwięcej w ostatnim tygodniu.
  Kolejność ustala się w ciągu pierwszych dni.

## Build 181 (2026-12-09)

- Aktualizacja instaluje się już tylko przez Shizuku. Gdy Shizuku nie działa, Orka nic nie
  instaluje, tylko prosi o włączenie Shizuku i otwiera je.
- Po powrocie do Orki z włączonym Shizuku aktualizacja rusza sama.

## Build 180 (2026-12-09)

- Bez zmian w działaniu. Nowy numer, żeby zainstalować Orkę jeszcze raz przez Shizuku i odzyskać
  pełny ekran w aucie.

## Build 179 (2026-12-08)

- Orka w wersji 1.4.299.
- Z nowej Orki: podpowiedzi następnej wiadomości (przesunięcie w prawo przyjmuje) i łatwiej dostępne
  „Edytuj i wyślij ponownie”.
- Na liście agentów przy projekcie widać też komputer, na którym agent działa.

## Build 178 (2026-12-08)

- W Android Auto widok sesji pokazuje tylko Twoje wiadomości i odpowiedzi, które czytnik czyta na
  głos: bez pośrednich komentarzy agenta i bez rozmów z innymi sesjami.

## Build 177 (2026-12-08)

- Android Auto: na kafelkach projektów zamiast „sesje: 5 · aktywne: 2” jest krótko „5 / 2”; druga
  liczba to aktywne sesje, na niebiesko.
- Android Auto: nowo utworzona sesja od razu jest na liście sesji, w projekcie i w zakładce Sesje,
  także gdy założył ją router albo zegarek.
- Android Auto: „Orka skasuj” i „Orka usuń” kasują słowa jak „Orka cofnij”, np. „Orka usuń trzy
  słowa” albo „Orka skasuj dwa ostatnie wyrazy”.

## Build 176 (2026-12-06)

- Gdy komputer nie odpowiada, pod jego nazwą jest przycisk Wake. Otwiera HAL, który budzi komputer i
  wraca do Orki.
- Po budzeniu Orca sama łączy się ponownie przez 2 minuty.

## Build 175 (2026-12-05)

- Android Auto: gdy Orka nie ma zgody na mikrofon (np. na nowym telefonie), sama o nią prosi przy
  pierwszym dyktowaniu; zamiast „błąd 9” pisze, gdzie ją włączyć.
- Ustawienia → Android Auto: nowy wiersz „Microphone for the car” pokazuje, czy jest zgoda na
  mikrofon, i po dotknięciu o nią prosi.

## Build 174 (2026-12-04)

- Orka w wersji 1.4.290.
- Własną wysłaną wiadomość w czacie można skopiować.
- Przesunięcie tytułu sesji przełącza karty.
- Przycisk Read stoi za kopiowaniem i trzema kropkami.

## Build 173 (2026-12-03)

- Nowej sesji z routera możesz nadać tytuł, na przykład „Random, nowa sesja o tytule Pogoda, sprawdź
  prognozę”; sesja sama nada sobie tę nazwę.

## Build 172 (2026-12-03)

- W aucie odpowiedzi routera, czyli dokąd wysłał, jego pytania i przeczytane wiadomości, są czytane
  na głos, a nie tylko pokazywane na ekranie.
- Jedno naciśnięcie Pucka przy wybranym routerze czyta ostatnią odpowiedź sesji, a nie techniczną
  odpowiedź routera.
- Router tylko kieruje wiadomości i nigdy sam nie odpowiada na ich treść.

## Build 171 (2026-12-03)

- Router sesji działa znowu w aucie, na zegarku i z Pucka; projekt SessionRouter jest ukryty w Orce,
  żeby nie zamknąć go przez pomyłkę.

## Build 170 (2026-12-03)

- Android Auto: podczas dyktowania Orka naprawdę przestaje czytać, także gdy w trakcie przyjdzie
  nowa wiadomość.
- Android Auto: kafelek Auto-czytanie w zakładce Czytanie działa i od razu pokazuje stan; Następna
  jest aktywna, gdy coś czeka.

## Build 169 (2026-12-03)

- Android Auto: podczas dyktowania muzyka i filmy (np. YouTube) się wstrzymują i wracają po
  zakończeniu słuchania.

## Build 168 (2026-12-03)

- Android Auto: w zakładce Projekty znowu pięć kafelków w rzędzie (cztery się nie da, trzy były za
  duże).

## Build 167 (2026-12-03)

- Router mówi, co się dzieje: zapytaj „co się dzieje?”, a usłyszysz, które sesje czekają na zgodę,
  które na ciebie, a które pracują.
- Router czyta ostatnią odpowiedź wybranej sesji, na przykład „co odpisał Garmin?”.
- Router odpowiada na prośby agentów o zgodę: przeczyta, o co chodzi, i zapyta „Zatwierdzić?”;
  powiedz „tak” albo „nie”.
- Router zatrzymuje sesję („zatrzymaj Garmina”), przełącza model („przełącz Android Auto na Opusa”)
  i uruchamia skille; „zaraz, co?” albo „nie rozumiem” wywołuje wait-what.

## Build 166 (2026-12-03)

- Przyciski Pauza i Stop mają teraz stały pasek na samej górze ekranu i nie zasłaniają już nagłówka
  czatu.

## Build 165 (2026-12-02)

- Auto, zegarek i Puck pokazują tylko projekty widoczne w Orce: pomijają też te, które odfiltrowałeś
  filtrem projektów.

## Build 164 (2026-12-02)

- Zegarek dostaje też projekty bez sesji, więc w „Projektach” możesz w nich założyć nową sesję.

## Build 163 (2026-12-02)

- Android Auto: ekrany nie przebudowują się już same, więc auto nie blokuje ekranu po nowej
  wiadomości.
- Android Auto: w widoku sesji nowa wiadomość wskakuje na górę, a starsze przesuwają się w dół, bez
  zmiany ekranu.
- Android Auto: niebieski przycisk przy czytaniu to Następna, gdy coś czeka, albo Stop przy
  ostatniej wiadomości.

## Build 162 (2026-12-02)

- Android Auto: zakładki Sesje, Projekty i Czytanie; Komputery zniknęły (Projekty pokazują komputery
  jako nagłówki).
- Android Auto: zakładka Czytanie zawsze pokazuje, ile wiadomości czeka.
- Android Auto: „Orka cofnij trzy” albo „Orka cofnij 5 słów” kasuje tyle słów.

## Build 161 (2026-12-02)

- Android Auto: podczas dyktowania Orka nic nie czyta; auto-czytanie wraca po zakończeniu słuchania.
- Android Auto: w zakładce Projekty cztery kafelki w rzędzie, jak w Komputerach.

## Build 160 (2026-12-02)

- Android Auto: przy dyktowaniu „Orka cofnij” kasuje ostatnie słowo; „Orka cofnij cofnij” dwa.
- Android Auto: eksperymentalna czwarta zakładka Projekty: komputery jako nagłówki, pod nimi kafelki
  projektów, dotknięcie otwiera sesje.

## Build 159 (2026-12-01)

- Zegarek dostaje nazwę komputera przy każdej sesji, więc w „Projektach” najpierw wybierasz komputer
  (przy jednym od razu projekty).

## Build 158 (2026-12-01)

- Gdy powiesz Rozdzielaczowi „przełącz na …”, zegarek, Puck i słuchawki od razu przechodzą na tę
  sesję.

## Build 157 (2026-12-01)

- Orca rozpoznaje prywatną betę Orca Remote ze sklepu Garmina (zegarek aktualizuje się bez kabla).

## Build 156 (2026-12-01)

- Router zamyka sesje: powiedz „zamknij sesję …”, a gdy zapyta „Zamknąć sesję …?”, odpowiedz „tak”.
- Router zmienia rozumowanie sesji, na przykład „w sesji Android Auto ustaw rozumowanie na wysokie”
  (niskie, średnie, wysokie, bardzo wysokie, maksymalne).

## Build 155 (2026-12-01)

- Android Auto: przy dyktowaniu powiedz na końcu „Orka wyślij”, żeby wysłać (bez tych słów), albo
  „Orka anuluj”, żeby nic nie wysyłać i zamknąć ekran. Przyciski działają jak dotąd.

## Build 154 (2026-12-01)

- Android Auto: model i effort tylko w widoku sesji, jako model | effort; listy sesji bez nich.
- Android Auto: dotknięcie nakładki mikrofonu zatrzymuje dyktowanie (tekst zostaje), potem Wyślij
  albo Mów dalej; wcześniej mikrofon od razu się otwierał i nic nie dało się nacisnąć.
- Android Auto: środkowy przycisk dyktowania to Pauza, gdy słucha.

## Build 153 (2026-12-01)

- Android Auto: jasne kolory statusów, zielony Wyślij i zielony mikrofon (auto brało dotąd ciemny
  wariant kolorów).
- Android Auto: model i effort przy sesjach czatu.
- Android Auto: zakładka Czytanie po polsku: Czyta albo Pauza i ile wiadomości czeka w kolejce.

## Build 152 (2026-12-01)

- Android Auto: przy stanie sesji widać model i effort (np. pracuje · Opus 5.5 high).
- Android Auto: ekran dyktowania od razu słucha, bez naciskania Zacznij.
- Android Auto: przy twoich wiadomościach sylwetka postaci, przy wiadomościach agenta robot.

## Build 151 (2026-12-01)

- Android Auto: dyktowanie słucha mikrofonu auta i nie kończy się po krótkiej pauzie (wcześniej
  brakowało biblioteki do mikrofonu auta, więc słuchał telefon i przerywał po pierwszej pauzie).
- Android Auto: ekran główny nie przeskakuje już sam do ostatniej sesji.

## Build 150 (2026-12-01)

- Android Auto: pierwszy ekran nie przeskakuje już między zakładkami; przyciski czytania nie
  otwierają przypadkiem sesji.
- Android Auto: listy odświeżają się tylko przy nowej, usuniętej albo przemianowanej sesji, nie co
  chwilę.
- Android Auto: zielony mikrofon i niebieski przycisk czytania na każdej liście; bez opcji Czytaj
  nowe wiadomości tej sesji.
- Android Auto: zakładka Czytanie pokazuje, ile wiadomości czeka; Poprzednia i Następna szarzeją,
  gdy nie ma dokąd przejść.
- Android Auto: dyktowanie wznawia się, gdy auto zamknie mikrofon; gdy jednak stanie, ekran mówi
  dlaczego.

## Build 149 (2026-12-01)

- Android Auto: listy odświeżają się same co pół minuty, gdy coś się zmieniło (kolejność, nowe
  sesje, nowe wiadomości).
- Android Auto: dyktowanie nie kończy się, gdy auto zamknie mikrofon po pauzie; Orka otwiera go
  ponownie aż do Wyślij.
- Dziennik pilotów zapisuje każde zamknięcie mikrofonu w aucie, żeby sprawdzić, skąd przerwy.

## Build 148 (2026-12-01)

- Router zakłada nowe sesje: powiedz na przykład „PrivateChat, nowa sesja” albo „Stwórz nową sesję w
  PrivateChat” i treść, a treść pójdzie jako pierwsza wiadomość.
- Bez treści router tylko zakłada sesję i prosi o pierwszą wiadomość; następne nagranie trafi do
  niej.

## Build 147 (2026-12-01)

- Android Auto: zakładka Sesje pokazuje wszystkie sesje, od ostatnio aktywnej; sesja, do której
  właśnie odpowiedziałeś, wskakuje na górę.
- Android Auto: jaśniejsze kolory stanów, czytelne na ciemnym ekranie.
- Android Auto: projekty komputera jako okrągłe kafelki, sesje projektu z kolorowymi kółkami i
  przyciskami odtwórz i odpowiedz.
- Android Auto: w widoku sesji kolorowe kółka i przycisk odtwórz przy każdej wiadomości.
- Android Auto: przy dyktowaniu zielony przycisk Wyślij i czerwona kropka, gdy słucham.

## Build 146 (2026-11-30)

- Android Auto: nowy pierwszy ekran z zakładkami Sesje, Komputery i Czytanie.
- Sesje mają kolorowe kółka z inicjałami, kolorowy stan (pracuje, czeka, skończyła) i przycisk ▶ do
  czytania.
- Zielony pływający mikrofon dyktuje do routera sesji, niebieski przycisk włącza i wstrzymuje
  czytanie.
- Zakładka Czytanie ma duże okrągłe przyciski: poprzednia, odtwórz/pauza, następna, stop,
  auto-czytanie.
- Ustawienia → Android Auto pokazują poziom Android Auto w aucie.

## Build 145 (2026-11-30)

- Zegarek przełącza się na sesję, do której właśnie napisałeś: na telefonie, na komputerze albo
  pilotem, także w nowej sesji.
- Po aktualizacji instalator zamyka się sam, bez ekranu „Otwórz”.

## Build 144 (2026-11-30)

- Nowa wersja pobiera się sama w tle. Gdy jest gotowa, wystarczy jedno dotknięcie: w powiadomieniu,
  na karcie na ekranie głównym albo w Ustawieniach.
- Numer buildu jest znowu na pierwszym ekranie ustawień, w wierszu „Orca build”.
- Wiadomość wysłana z czatu na telefonie i przycisk Read też ustawiają swoją sesję jako bieżącą dla
  pilotów.

## Build 143 (2026-11-30)

- Auto: dyktowanie zaczyna się dopiero po „Zacznij” i trwa aż do „Wyślij”; zająknięcie ani pauza go
  nie przerywają.
- Auto: tekst odpowiedzi w dwóch blokach zamiast trzech, z mniejszymi przerwami.

## Build 142 (2026-11-30)

- Auto: przy dyktowaniu zawsze trzy przyciski: Od nowa, Mów dalej i Wyślij.

## Build 141 (2026-11-30)

- Auto: widok sesji pokazuje przy każdej wiadomości, kto mówił i o której, a pod spodem treść; bez
  „Najnowsza/Poprzednia”.
- Auto: wszystkie wiadomości są od razu w sesji, więc nic się już nie blokuje głęboko w menu.
- Auto: przycisk „Czytanie” na pierwszym ekranie: poprzednia, odtwórz/pauza, następna, stop i
  auto-czytanie.
- Auto: dyktowany tekst w szerszych wierszach i w całości na ekranie.

## Build 140 (2026-11-30)

- Wysłana odpowiedź z zegarka, Pucka, słuchawek albo auta ustawia swoją sesję jako bieżącą dla
  pilotów.
- Wiadomość czytana na głos też ustawia swoją sesję jako bieżącą, więc od razu możesz do niej
  odpowiedzieć.
- Puck: kliknięcie trwa najwyżej 0,4 s, przytrzymanie zaczyna się od 0,7 s, a pomiędzy nic się nie
  dzieje. To zmiana w programie Pucka, wgrywanym osobno z komputera.

## Build 139 (2026-11-30)

- Auto: pierwszy ekran bez wierszy „Ostatnia sesja”, „Poprzednia” i „Wcześniejsza”.
- Auto: „Ostatnie wiadomości” to lista sesji od najnowszej; dotknięcie otwiera sesję.

## Build 138 (2026-11-30)

- Aplikacja jest na najnowszej Orce 1.4.282 (wcześniej 1.4.265).
- Ustawienia mają nowy układ w trzech grupach. Read aloud, Android Auto i Remote controls są w nich
  dalej.

## Build 137 (2026-11-30)

- Aktualizacja w aplikacji nie korzysta już z UnknownAuto. Bez Shizuku otwiera się zwykły instalator
  Androida.
- Wydania na GitHubie mają krótkie notatki po polsku, a wszystkie od buildu 120 są w jednym pliku.

## Build 136 (2026-11-29)

- Ekran pilotów ma sekcję gestów. Ustawiasz w niej, co robią naciśnięcia i przytrzymanie Pucka oraz
  przytrzymanie słuchawek. Dopóki nic nie zmienisz, wszystko działa jak dotąd.

## Build 135 (2026-11-29)

- Auto wysyła polecenia przez wspólny rdzeń pilotów, tak jak Puck, zegarek i słuchawki.
- Ekran pilotów ma zakładkę Car. Poza tym działanie bez zmian.

## Build 134 (2026-11-29)

- Nie wydany osobno, wszedł do 135. Piloty dowiadują się z rdzenia o nowych sesjach i odpowiedziach.
  Działanie bez zmian.

## Build 133 (2026-11-29)

- Wybrana sesja, dziennik, głos pilotów i tryb testu są we wspólnym rdzeniu. Działanie bez zmian.
- Wydania z komputera instalują się tylko przez Orkę, bez UnknownAuto i bez adb.

## Build 132 (2026-11-29)

- Wydanie z komputera trafia prosto do Orki: wystarczy nacisnąć Aktualizuj.

## Build 131 (2026-11-29)

- Puck, zegarek i słuchawki wysyłają polecenia do wspólnego rdzenia pilotów. Dziennik pokazuje każde
  polecenie. Działanie bez zmian.

## Build 130 (2026-11-29)

- Wydanie do sprawdzenia aktualizacji z samej Orki. W aplikacji bez zmian.

## Build 129 (2026-11-29)

- Orka instaluje swoje aktualizacje sama przez Shizuku, więc pełny ekran w aucie zostaje. Wystarczy
  nacisnąć Aktualizuj.

## Build 128 (2026-11-29)

- Odpowiedzi na wiadomości od innych czatów i na zadania w tle nie są czytane na głos.
- Każde wydanie samo instaluje się na telefonie, gdy telefon jest w sieci.

## Build 127 (2026-11-29)

- Dziennik pilotów nazywa gesty Pucka słowami, na przykład „dwa naciśnięcia”.

## Build 126 (2026-11-29)

- Pierwszy wiersz ekranu auta to router sesji: dyktujesz polecenie, a router oddaje je właściwej sesji.
- Ostatnie wiadomości w aucie pokazują nazwę sesji.

## Build 125 (2026-11-29)

- Nowa nazwa: Orca. Odtwarzacz podpisuje czytanie „Orca”, a aktualizacje idą z tomaszklin/orca.
- Odpowiedź w aucie działa podczas jazdy, bez „Tego zadania nie można wykonać podczas jazdy”.
- Pierwszy ekran auta pokazuje ostatnie sesje.

## Build 124 (2026-11-29)

- Dyktowanie odpowiedzi w aucie nie urywa się na pauzach, a na ekranie widać cały tekst.
- Router to projekt SessionRouter, a telefon nazywa go jak projekt.

## Build 123 (2026-11-29)

- Prostsze teksty na ekranie pilotów.

## Build 122 (2026-11-29)

- Odpowiedź nagrywa się w rozmowie Orki, więc klik słuchawek ją kończy i wysyła.
- Minuta bez słów też kończy nagranie.

## Build 121 (2026-11-29)

- Pełny ekran w aucie już się nie wywraca po wejściu w komputer. Przycisk czytania jest ikoną.

## Build 120 (2026-11-29)

- Nowy ekran pilotów w ustawieniach (Remote controls): wspólny dziennik Pucka, zegarka i słuchawek
  oraz tryb testu.
