# IF-startpage

Samodzielna, lekka strona startowa domowego serwera: Strona Główna z kafelkami usług,
Zaplecze administracyjne chronione PIN-em i moduły (Kiosk statusu serwera, Tester portów, Tłumacz,
Szybkie notatki).
Część pakietu **Idea Forge** dla serwerów domowych.

> **Nazwa:** projekt nazywa się `IF-startpage`, a nie „Homepage”, żeby nie mylić go
> z istniejącym projektem open source o tej nazwie (gethomepage.dev) ani z innymi
> dashboardami tej niszy (Homarr, Heimdall, Dashy, Homer, Flame).

## Część IF-home-server

Od wersji 0.3.0 strona startowa jest częścią projektu
[`IF-home-server`](https://github.com/if-faber/IF-home-server) (ten folder: `strona/`).
Serwer (program `if-server`) i strona instalują się razem i poprawnie — bez ręcznego
łączenia. Druga cyfra wersji jest wspólna z serwerem (np. 0.3), trzecia to poprawki samej
strony (0.3.1, 0.3.2…).

## Funkcje

- **Strona Główna** — własne strony w menu (Home + dowolne, np. Ulubione), na nich sekcje
  z kafelkami linków, stała strona serwera (Status serwera z aktualizacjami i procesami — Top; alerty w dzwonku; tester portów w Zapleczu → Moduły), tryb dzień/noc
  (przełącznik ☀️/🌙 na dole paska bocznego), menu ⚙️ w pasku bocznym (wygląd na żywo,
  Zaplecze, blokada edycji), menu ⚙️ na dole strony (dodaj link, dodaj sekcję, Zarządzanie),
  chowany pasek boczny, kafelki CPU i RAM w nagłówku (kolor wg progów) i dzwonek alertów.
  Awarie i przekroczone progi temperatur pokazuje pasek na górze strony (zamykany ✕).
  Ikonka **?** w pasku bocznym — **Informator**: skrócona obsługa, gdzie co jest, na dole odnośnik
  do instrukcji na [wiki IdeaForge](https://ideaforge.pl/wiki/).
  Ikonka tłumacza <img src="docs/ikony/tlumacz.svg" alt="ikonka tłumacza" height="16"> (gdy włączony Tłumacz) — tłumaczenie strony.
  Ikonka **Szybkich notatek** (gdy włączone) — Dodaj i Notatki.
- **Zaplecze** (chronione PIN-em, tryb dzień/noc wspólny ze Stroną Główną):
  - Ustawienia ogólne — m.in. wygląd strony (paleta, obraz tła dzień/noc), **język strony** (angielski,
    polski, własne), PIN, formaty i jednostki,
  - Centrum Alertów — stan kontenerów, temperatury, RAM, dyski, logi kontenerów;
    progi temperatur dla każdego czujnika i progi obciążenia CPU/RAM,
  - Statystyki Live — CPU, temperatury wszystkich czujników, RAM, dyski, sieć, procesy,
  - Strony i sekcje — dodawanie, nazwy, kolejność i usuwanie stron, sekcji i linków,
  - Aplikacje → Aktualizacje — wersje aplikacji i „Aktualizuj” (robi serwer: kopia, nowa wersja,
    sprawdzenie, przy błędzie powrót z danymi),
  - Aplikacje → Instalator — dostosowuje compose aplikacji do serwera i zakłada ją,
  - Kopia zapasowa i przywracanie,
  - Moduły (Kiosk, Tester portów, Tłumacz, Szybkie notatki) — każdy z włącznikiem, opis niżej,
  - edytor wyglądu Zaplecza (osobno dzień i noc, przy palecie „Własny”).
- **Kiosk statusu serwera** (`http://adres-serwera/mods/kiosk/`) — Status serwera, Live (zużycie
  per kontener), Status kontenerów, Radio.
- **Strona 404** w kolorach strony — przy złym adresie („Nie ma takiej strony”) i przy stronie
  wyłączonego modułu („Moduł jest wyłączony”), z przyciskiem „Strona główna”.

## Wymagania

Serwer postawiony programem `if-server` (Debian 13). Instalator zakłada wszystko, czego strona
potrzebuje: Docker, Cockpit z Docker Compose, foldery `docker/app/` i `docker/app-data/`, zadanie z listą
aktualizacji Debiana.

## Bezpieczeństwo — przeczytaj przed instalacją

Dostęp do `docker.sock` i zapis do `docker/app/` daje kontenerowi praktycznie pełną
kontrolę nad serwerem. Dlatego:

- **PIN** ustawiasz przy instalacji (`if-server` o niego pyta), później w Zapleczu
  (Ustawienia ogólne). PIN ustawiony w Zapleczu ma pierwszeństwo przed tym z `compose.yaml`.
- **Nie wystawiaj strony do internetu.** Jest przeznaczona do sieci domowej
  (z zewnątrz — przez VPN).
- Po 5 błędnych próbach PIN-u z jednego adresu Zaplecze blokuje się na minutę,
  przy kolejnych seriach coraz dłużej (maks. 15 minut).
- Bez PIN-u działa tylko podgląd: kafelki, statystyki serwera, lista kontenerów
  i alerty (tego potrzebuje Kiosk). Edycja kafelków, logi kontenerów, sprawdzanie
  portów i zmiany ustawień wymagają PIN-u.

## Obraz kontenera

Obraz buduje GitHub Actions (`.github/workflows/strona-obraz.yml` w IF-home-server) przy
wydaniu `vX.Y.Z` (serwer i strona razem) albo `strona-vX.Y.Z` (sama poprawka strony):

```text
ghcr.io/if-faber/if-startpage:vX.Y.Z
```

## Instalacja i aktualizacja

**Instalacja:** stronę stawia `if-server` — w terminalu serwera `sudo if-server` → **Upgrade**.
Program pyta o PIN, zakłada stos `if-startpage` z właściwymi ścieżkami i uruchamia
stronę pod adresem `http://adres-serwera/`. Instrukcja całości: README projektu IF-home-server.

**Aktualizacja strony:** Zaplecze → Aplikacje → Aktualizacje → przy `if-startpage` „Aktualizuj do …”
(strona na chwilę zniknie i wróci w nowej wersji). Przy aktualizacji serwera (`sudo if-server` → aktualizuj → Upgrade)
strona starsza niż wersja wydana razem z serwerem jest aktualizowana sama; nowszej nie rusza.

Strona postawiona wcześniej ręcznie z niepodmienionym `{user}` w ścieżkach jest przy Upgrade
przenoszona na właściwe miejsce — po pytaniu na ekranie; stare dane zostają jako kopia.

### Ustawienia opcjonalne (zmienne środowiskowe)

- `DOCKER_VERSION_EXCLUDE` — kontenery pomijane przy sprawdzaniu wersji, po przecinku
  (np. obrazy budowane lokalnie).
- `DOCKER_STACK_OVERRIDES` — zwykle niepotrzebne (stos i serwis strona bierze z etykiet Docker
  Compose); tylko gdy kontener nie ma tych etykiet, a jego nazwa różni się od nazwy stosu lub serwisu,
  w formacie JSON, np. `{"wordpress_db":{"stack":"wordpress","service":"db"}}`.

## Wygląd strony: dzień i noc

Wygląd startowy jest w `www/styles.css` (część obrazu, nie zmieniasz go).
Twoje zmiany z edytora wyglądu (menu ⚙️ w pasku bocznym → Wygląd) trafiają do dwóch zwykłych
plików CSS w katalogu konfiguracji:

- `config/custom-d.css` — tryb **dzień**,
- `config/custom-n.css` — tryb **noc**.

Na górze edytora wybierasz, który tryb edytujesz; „Zapisz wygląd” zapisuje plik tego trybu.
W plikach są tylko właściwości, dla których edytor ma kontrolki — każda z opisem po polsku.
Plik można poprawić ręcznie, ale kolejny zapis z edytora nadpisze go w całości.
„Wygląd startowy trybu” usuwa plik danego trybu. Tryb wybrany przełącznikiem zapamiętuje
przeglądarka.

Zaplecze używa tego samego trybu (przełącznik ☀️/🌙 jest też w menu Zaplecza). Jego wygląd
ustawia się w Zaplecze → Wygląd Zaplecza, osobno dla dnia i nocy — zapis trafia do
`config/admin-theme.json`. Kiosk ma jeden wygląd.

## Ikony aplikacji na kafelkach

W oknie linku w polu „Ikona” wpisujesz nazwę pliku, np. `immich.png`, `jellyfin.png`.

- Obraz zawiera ok. 160 popularnych ikon: aplikacje serwera domowego (Immich, Jellyfin,
  Home Assistant, Nextcloud, Dockge, Pi-hole, Vaultwarden i inne), popularne serwisy
  (Google, YouTube, Facebook, WhatsApp, Netflix, Amazon… — pełna lista w Zapleczu)
  i druk 3D (Printables, Prusa, OctoPrint, Klipper, Mainsail, Fluidd, OrcaSlicer, Cura, Spoolman).
  Logo Idea Forge: `idea-forge.webp`.
- Własne ikony przesyłasz w Zaplecze → Strony i sekcje → **Ikony aplikacji** („Prześlij ikony”)
  albo kopiujesz do folderu `~/docker/app-data/if-startpage/icons` na serwerze
  (PNG, SVG, WebP, JPG, ICO). Ikona o tej samej nazwie co wbudowana — zastępuje ją.
- **„Lista ikon”** w tym samym miejscu pokazuje wszystkie dostępne ikony z wyszukiwarką
  i przyciskiem „Kopiuj nazwę”.
- Wystarczy rozmiar ok. 128 × 128 px — na kafelku ikona ma 30 px.

W polu „Ikona” można też wpisać jedną literę albo adres obrazka z internetu.

### Ikony z Lucide — dla stron i linków (gdy nie ma logo aplikacji)

Do menu stron i do kafelków bez logo możesz wpisać ikonę z zestawu **Lucide** —
ponad 1800 prostych ikon (drukarka, serce, koszyk, kamera, router…). Ikony są w obrazie,
działają bez internetu.

1. Otwórz **https://lucide.dev/icons** i wpisz w wyszukiwarkę, czego szukasz — po angielsku,
   np. `printer` (drukarka), `heart` (serce), `cart` (koszyk), `camera`, `router`.
2. Kliknij ikonę — nazwa jest pod nią, np. `shopping-cart`. Skopiuj ją albo przepisz.
3. Wpisz tę nazwę:
   - **strona w menu:** Zaplecze → Strony i sekcje → pole „ikona” obok nazwy strony → **Zapisz**,
   - **link (kafelek):** w oknie linku w polu „Ikona”.

Nazwę wpisujesz **bez rozszerzenia** (`printer`, a nie `printer.png`). Z rozszerzeniem
(`immich.png`) to plik z folderu `icons` — logo aplikacji. Zła nazwa? Strona napisze,
że takiej ikony nie ma.

### Gdzie szukać ikon

| Źródło | Licencja | Co zawiera |
|---|---|---|
| [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) (Homarr) | Apache 2.0 | ponad 2500 kolorowych ikon aplikacji i serwisów — z tego pakietu pochodzą ikony wbudowane |
| [selfh.st/icons](https://selfh.st/icons-about/) | CC BY 4.0 (podaj autora) | ponad 7000 kolorowych ikon, PNG / WebP / SVG, wersje jasne i ciemne |
| [Simple Icons](https://simpleicons.org) | CC0 | ponad 3300 marek, jednokolorowe SVG (m.in. Allegro, Creality) |
| [SVG Logos](https://github.com/gilbarbara/logos) (Gil Barbara) | CC0 | ok. 1900 kolorowych logo, głównie technologie |
| Ikona samej strony | — | strony udostępniają ikonę dla telefonów (`apple-touch-icon`, zwykle 180 × 180 px) — dobre źródło dla polskich serwisów, których nie ma w pakietach |

Logotypy są znakami towarowymi swoich właścicieli — używaj ich tylko do oznaczenia kafelków
prowadzących do tych usług.

**Pamiętaj o podziękowaniu i licencji.** Każdy zestaw ikon ma swoją licencję i niektóre
wymagają podania autora (np. CC BY przy selfh.st/icons). Gdy dokładasz ikony z innego
źródła, zapisz w folderze `icons` zwykły plik tekstowy, np. `ZRODLA.txt`, a w nim
dla każdego źródła:

```text
Źródło:   selfh.st/icons — https://selfh.st/icons
Autor:    selfh.st
Licencja: CC BY 4.0 (wymaga podania autora)
Ikony:    np. jellyseerr.png, immich.png
```

Licencje ikon dołączonych do IF-startpage (dashboard-icons, Lucide) są w
[THIRD-PARTY.md](THIRD-PARTY.md).

## Aktualizacje w Statusie serwera

Na Stronie Głównej → Status serwera trzy kafle, tylko do czytania: **Debian** (ile pakietów czeka,
odnośnik do Cockpit), **IF-home-server** (wersja i jak zaktualizować), **Aplikacje** (ile poprawek
i większych zmian, odnośnik do Zaplecza).

## Aktualizacje aplikacji (Zaplecze → Aplikacje → Aktualizacje)

Tabela pokazuje dla każdej aplikacji (kontenera) zainstalowaną i najnowszą wersję.

- **Sprawdzanie raz dziennie** — IF-startpage sam sprawdza nowe wersje raz na dobę i zapamiętuje
  wynik. Przycisk **„Sprawdź teraz”** sprawdza od razu.
- **„Poprawka”** — nowa wersja w tej samej linii (np. 11.8.9 → 11.8.10). Zwykle bezpieczna.
- **„Większa zmiana” ⚠** — nowa wersja w innej linii (np. 11.8 → 13.0). Przeczytaj **„Co nowego”**,
  a przy aplikacjach z danymi (bazy danych!) zrób najpierw kopię danych.
- **„Obraz lokalny (tester)”** — obraz zbudowany na Twoim serwerze; nie ma czego sprawdzać.
- Gdy są nowe wersje, w dzwonku pojawia się informacja **„Dostępne aktualizacje: N”**.

Jak zaktualizować aplikację — przycisk **„Aktualizuj do …”**. Resztę robi serwer (zadanie `if-aplikacje`):

1. pobiera nową wersję (aplikacja działa dalej; gdy się nie da — nic nie zmienia),
2. robi kopię tej aplikacji (gdy kopia zapasowa jest ustawiona),
3. zapisuje nową wersję w compose (poprzedni plik — w `~/docker/app/<aplikacja>/backup/`) i uruchamia ją,
4. sprawdza, czy aplikacja działa — jeśli nie, wraca do poprzedniej wersji razem z danymi z kopii.

Postęp widać nad tabelą, na końcu okienko z wynikiem. **„Cofnij”** przywraca plik compose
z ostatniej kopii i uruchamia tamtą wersję (dla zaawansowanych).

**WordPress:** sam WordPress, wtyczki i motywy aktualizujesz w panelu WordPressa
(Kokpit → Aktualizacje). Nowy obraz `wordpress` zmienia tylko PHP i serwer Apache.

### Aktualizacje Debiana (pakiety systemowe)

Kontener IF-startpage nie widzi pakietów serwera. Dlatego serwer raz dziennie zapisuje
listę oczekujących aktualizacji do pliku, a IF-startpage ją pokazuje (Status serwera
i dzwonek: „Aktualizacje systemu: N”). **Instalujesz je w Cockpit** (Aktualizacje oprogramowania).
Po każdej instalacji lub aktualizacji pakietów lista odświeża się sama w ciągu minuty (plik
`99if-system-updates` w ustawieniach apt) — nie trzeba czekać do następnego dnia.

Zadanie ustawia `if-server` (składnik „Narzędzia dla IF-startpage”). Gdy w Zapleczu widzisz
„Serwer nie zapisuje jeszcze listy aktualizacji” — w terminalu serwera `sudo if-server` → Upgrade.
Pliki zadania: `strona/extras/system-updates/`.

### Program serwera (IF-home-server)

Kafel **IF-home-server** w Statusie serwera: zainstalowana
i najnowsza wersja programu serwera. Nowszą instalujesz w terminalu: `sudo if-server` → aktualizuj.

## Instalator aplikacji (Zaplecze → Aplikacje → Instalator)

Wklejasz compose z repozytorium aplikacji (i jej `.env`, jeśli ma). **„Dostosuj”** pokazuje compose
dla serwera z listą zmian: dane w `~/docker/app-data/<nazwa>` (obejmie je kopia zapasowa), stała
wersja zamiast `latest`, wolne porty z puli wybranego rodzaju aplikacji, automatyczny start,
strefa czasowa (z Ustawień ogólnych; przy „automatycznej” — strefa przeglądarki, z której instalujesz). **„Zatwierdź”** — serwer (zadanie `if-aplikacje`, ustawia je `if-server`) zakłada
foldery z prawami użytkownika, zapisuje compose, sprawdza go, pobiera aplikację i ją uruchamia.
Na końcu „Otwórz aplikację”, a przy błędzie „Spróbuj ponownie” i odnośnik do Docker Compose w Cockpit.
Nazwa, która już jest, jest odrzucana — nic nie jest nadpisywane.

## Kopia zapasowa (Zaplecze → Kopia zapasowa)

Kopie robi serwer (zadanie `if-backup`, ustawia je `if-server`) według Twoich ustawień:

- **Konfiguracja** — dysk dla kopii (zalecany zewnętrzny USB), jak często i ile kopii trzymać
  (liczba dotyczy kopii „Wszystko”). Nic nie jest formatowane.
- **Wykonaj kopię** — „Wszystko” (aplikacje i ich dane, Twoje pliki `/mnt`, ustawienia serwera) albo wybrana aplikacja.
  Na wybranym dysku folder `IF-kopie`, kopie w folderach z datą; kolejne zajmują tylko zmiany.

  > **WAŻNE!** Kopia całego serwera („Wszystko”, także automatyczna) usuwa wcześniejsze kopie pojedynczych aplikacji,
  > bo ma ich najnowszą wersję. Jeśli w jakimś celu robisz kopię jednej aplikacji, pobierz ją z folderu `IF-kopie`
  > do innej lokalizacji.

- **Przywracanie** — wszystkie aplikacje albo wybrana; obecne dane trafiają do `~/backups/przed-przywroceniem`.

Brak kopii, kopia za stara albo nieudana — alert w Centrum Alertów.

## IF-Pliki i użytkownicy (od v0.7.12)

Pliki serwera na stronie startowej. IF-Pliki włącza się jak moduł i na początku są wyłączone.

**Nie ma „Pliki” w menu strony? Najpierw sprawdź, czy IF-Pliki są włączone:** Zaplecze → Konfiguracje → IF-Pliki, przełącznik na górze.

1. Zaplecze → Konfiguracje → IF-Pliki → włącz przełącznikiem.
2. Zaplecze → **Użytkownicy** — zatwierdź swoje konto (konto Samby) jako superadmina i wybierz dysk na folder użytkownika.
   Pierwszego superadmina wybiera się samym PIN-em, więc zrób to od razu.
3. Zaplecze → Konfiguracje → IF-Pliki → **Foldery** — wskaż foldery, które można komuś pokazać.
4. Domownik loguje się na stronie kontem Samby, a superadmin zatwierdza jego konto i zaznacza foldery.

Użytkownik zmienia pliki tylko w swoim folderze (`<dysk>/pliki/<login>`), z pozostałych ogląda i pobiera. Usunięte rzeczy idą do kosza, skąd można je przywrócić; kosz opróżnia się ręcznie.
Podgląd plików (dokumenty, PDF, zdjęcia, modele 3D, rysunki, archiwa, książki) jest częścią strony: bez osobnego kontenera i portu.
Działa w zamkniętej ramce, więc otwierany plik nie ma dostępu do strony ani do logowania.

Dyski na foldery użytkowników przygotowuje `if-server`: wewnętrzne dyski z `/mnt`, a gdy ich nie ma — `/mnt/system/pliki`.
Dysk USB można dopisać samemu w compose strony: folder `pliki` na dysku, ścieżka w `PLIKI_UZYTKOWNICY` (po przecinku) i linia w `volumes`.
Miniaturki filmów i dużych zdjęć są opcjonalne: własny program ffmpeg 6.1 albo nowszy (`PLIKI_FFMPEG`) i folder na gotowe (`PLIKI_MINIATURY`).

## Moduły (Zaplecze → Moduły)

Każdy moduł ma swój folder `www/mods/<moduł>/` (kod, style, napisy w `langs/`), swój kafel w Zapleczu → Moduły
i włącznik on/off — na kaflu i w ustawieniach modułu. Kafel włączonego modułu ma zieloną ramkę, wyłączonego —
bursztynową i czerwony napis „Wyłączony”. Ustawienie zapisuje się w `config/dashboard.json`.

| Moduł | Folder | Włącznik (`dashboard.json`) | Po włączeniu | Fabrycznie |
|---|---|---|---|---|
| Kiosk | `mods/kiosk/` | `kioskEnabled` | strona `/mods/kiosk/` (wyłączony — strona 404) | włączony |
| Tester portów | `mods/ports/` | `portsEnabled` | karta w Zapleczu → Moduły | włączony |
| Tłumacz | `mods/language/` | `translatorEnabled` | ikonka tłumacza na stronie i karta w Modułach | wyłączony |
| Szybkie notatki | `mods/notes/` | `notesEnabled` | ikonka notatek na stronie i karta w Modułach | wyłączony |

**Szybkie notatki** — ikonka w menu strony: **Dodaj** i **Notatki**. Notatka ma treść, tag i flagę „ważne”;
lista z wyszukiwarką, kopiowaniem, edycją i usuwaniem (✕). Przeglądanie i dodawanie bez PIN-u.
Ustawienia (maks. znaków, maks. notatek, życie notatki do 90 dni) — Zaplecze → Moduły → Szybkie notatki.
Po przekroczeniu limitu znika najstarsza notatka bez flagi; notatki z flagą usuwa się tylko ręcznie.
Notatki leżą w `config/notatki.json`, więc obejmuje je kopia zapasowa.

## Języki i Tłumacz (Zaplecze → Ustawienia ogólne, Moduły → Tłumacz)

Strona i Zaplecze są **po angielsku albo po polsku** — wybór w Ustawieniach ogólnych → Język / Language
(jeden dla całości). Angielski jest językiem bazowym: napis bez tłumaczenia pokazuje się po angielsku.
Tego, co wpisujesz sam (tytuł, nazwy stron, sekcji i linków), nie tłumaczymy.

Inne języki dodajesz w module **Tłumacz** (włącznik na jego kaflu w Zapleczu → Moduły; po włączeniu karta
w Modułach i ikonka tłumacza <img src="docs/ikony/tlumacz.svg" alt="ikonka tłumacza" height="16"> na Stronie Głównej):

- **lista języków** z postępem tłumaczenia, **eksport** i **usuwanie** (do `config/langs/deleted`, da się odzyskać),
- **nowy język** (kod i nazwa), **wgranie pliku** języka, **wzór angielski** (`en.json`) do tłumaczenia poza stroną,
- **edytor**: angielski | tłumaczenie, filtry (sekcja — Strona / Zaplecze / Moduły, tylko nieprzetłumaczone,
  wyszukiwarka), formy liczby mnogiej Twojego języka, ostrzeżenie o brakującej wartości `{…}`.

Ten sam tekst w dwóch miejscach strony to dwa osobne wpisy — każde miejsce tłumaczysz osobno.
Twoje tłumaczenia leżą w danych strony (`config/langs/<kod>.json`) — aktualizacja ich nie rusza,
kopia zapasowa je obejmuje.

Napisy modułów leżą w ich folderach: `www/mods/<moduł>/langs/<kod>.json` (np. `mods/ports/langs/en.json`)
— jeden płaski plik na język: napisy i opis miejsca `_desc`. Strona dokłada je do grupy „Moduły” w Tłumaczu
pod nazwą folderu modułu, więc moduł nie nadpisze napisów strony ani innego modułu. Twoje tłumaczenia modułów
zapisują się w tym samym pliku języka co reszta (`config/langs/<kod>.json`).

### Formaty i jednostki (Zaplecze → Ustawienia ogólne)

Strefa czasowa (domyślnie strefa przeglądarki), wzór daty i godziny („Według języka” albo wybrany, np. 31.12.2026
albo 12/31/2026), przecinek lub kropka w liczbach oraz °C albo °F. Przy °F wszystko jest w °F — także progi
w Centrum alertów (serwer liczy w °C i przelicza przy zapisie). Pod polami podgląd „Teraz: …”.

## Progi alarmów

W Zaplecze → Centrum alertów:

- **Progi temperatur** — dla każdego czujnika próg „Uwaga” (pomarańczowy) i „Alarm”
  (czerwony). Każdy komputer ma inne normy, więc progi ustawia się dla swojego serwera
  (`config/temperature-thresholds.json`). Przekroczenie progu pokazuje pasek na Stronie Głównej,
  dzwonek i Centrum alertów.
- **Progi obciążenia** — CPU i RAM zmieniają tylko kolor kafelków w nagłówku. Wysokie
  obciążenie to zwykle praca (np. OCR, galeria zdjęć), a nie awaria, więc bez paska.
  RAM powyżej 95 % trafia dodatkowo do dzwonka (`config/load-thresholds.json`).

- **Dyski i kopia zapasowa** (od v0.7.12) — zajętość dysku: uwaga i alarm (na start 90 i 95 %); sprawdzanie miejsca przed kopią (włączone),
  ile zostawić wolnego na dysku kopii (10 GB) i kiedy ostrzec o nietypowo dużej kopii (20 GB nowych danych) (`config/progi-dyskow.json`).

Od v0.7.12 progi są w drugiej zakładce Centrum Alertów, „Ustawienia progów”. Zgłoszenia są w pierwszej, z przyciskami „Odśwież” i „Zamknij”.

## Znane ograniczenia

- **Aktualizacje pakietów systemowych (apt)** — kontener nie widzi pakietów serwera: listę zapisuje
  serwer (zadanie `if-system-updates`), a instalujesz je w Cockpit (port 9090).
- **Dyski** w Diagnostyce pokazują to, co widzi kontener — zwykle dysk systemowy.
- **Procesy** w Top / Statystykach Live to procesy kontenera, nie całego serwera
  (kontener ma własną przestrzeń procesów).

## Dokumentacja i pytania

Instrukcje krok po kroku, ze zdjęciami, powstają na [wiki IdeaForge](https://ideaforge.pl/wiki/).
Coś jest niejasne albo nie działa? Zgłoś to w [Issues](https://github.com/if-faber/IF-home-server/issues).
Odpowiadam zwykle raz w tygodniu.

## Podziękowania

Ikony usług pochodzą z projektu
[dashboard-icons](https://github.com/homarr-labs/dashboard-icons).
Szczegóły i licencje materiałów osób trzecich: [THIRD-PARTY.md](THIRD-PARTY.md).

## Licencja

MIT — zobacz [LICENSE](LICENSE).

## Historia zmian

[version-changelog.md](version-changelog.md)
