# Historia zmian — IF-startpage

Nowe wpisy dopisujemy na górze. Od v0.3.0 strona jest częścią IF-home-server (folder `strona/`);
druga cyfra wersji jest wspólna z serwerem, trzecia — poprawki samej strony.

---

## v0.8.10 — 2026-12-31

- Naprawa v0.8.9: w serwerze strony brakowało części tras (m.in. gadżety, moduły, własny wygląd). Kto ma 0.8.9, powinien zrobić Upgrade.

## v0.8.9 — 2026-12-31

- **IF-Pliki: miniaturki modeli `.stl`** (do 60 MB), rysowane w przeglądarce i zapamiętywane na urządzeniu.
- **IF-Pliki: własna kolejność dysków w menu** — każda osoba ma swoją, na każdym urządzeniu.
- **Strona główna:** pod imieniem adres serwera; szukajka otwiera się lupą.
- **Zaplecze:** działy menu się zwijają; pod wersją strony widać wersję if-server.
- **Kopia zapasowa:** z dysków w `/mnt` można brać sam układ folderów, bez plików; Panel Agentów kopiuje się jak aplikacja (gdy jest na serwerze).
- **Świeży serwer:** pierwsze konto dostaje jasną informację o PIN-ie, konta Samby odczytują się same.
- **Narzędzia (pierwsza wersja):** nowa strona `/narzedzia` w menu Zaplecza — biblioteka promptów, galeria obrazków i nowa prezentacja.

---

## v0.8.8 — 2026-12-28

- **Menu strony:** na górze imię zalogowanej osoby.
- **IF-Pliki: dyski w działach** — Mój serwer, Moje dyski USB, Dyski sieciowe, Udziały sieciowe, każdy w ramce; udziały jednej maszyny razem.
- **IF-Pliki: podłączone dyski pokazują się same**, po odłączeniu zostają wyszarzone.
- **IF-Pliki: dodawanie folderów w drzewie**, bez dodawania drugi raz tego samego.
- **IF-Pliki: superadmin zmienia pliki także na dyskach USB i udziałach sieciowych** (o ile udział pozwala na zapis).
- **Upgrade:** resztki po Quantum przenoszone do `~/backups/usuniete`.

## v0.8.7 — 2026-12-28

- **Proxy: jedno logowanie do Guarda.** Ten sam e-mail i hasło dla Nginx Proxy Managera i AdGuarda; gdy AdGuard ma inne konto, strona zapyta o nie osobno.
- **Proxy: „Dodaj adres”** — nazwa dla programu spoza Dockera (sam port) albo innego urządzenia w domu (IP:port).
- **Proxy: porty przekierowujące na https** (np. Cockpit) są rozpoznawane jako https.

## v0.8.6 — 2026-12-28

- **Widżety: przycisk „Zapisz” i komunikaty w okienku.** Wcześniej „Zapisano” i błędy chowały się pod okienkiem, a wpisane, niewybrane miasto przepadało.
- **Ołówek na kaflu widżetu** otwiera od razu jego ustawienia w Zapleczu (za PIN-em).
- **Własny widżet** (Magazyn): wklej kod ze strony, kliknij „Dostosuj”, popraw i zapisz. Działa w zamkniętej ramce, bez dostępu do strony.
- **Radar pogodowy: przybliżenie 5–12** (domyślnie 9 dla wybranego miejsca, 5 dla całej Polski).
- **Notatki z flagą „Administracja”** trafiają do powiadomień administratora, z podpisem zalogowanej osoby.
- **Rola „Superadmin” nazywa się teraz „Admin”.** Pierwsze konto jest domyślnie Adminem, ostatniego Admina nie da się usunąć.
- **Okienko PIN** pokazuje się, gdy sesja wygaśnie; konto bez roli Admin może przyciskiem przejść do całego Zaplecza po podaniu PIN-u.

## v0.8.5 — 2026-12-27

- **Nowe logo MyHome na ekranie logowania Cockpita.**
- **Radar pogodowy na tablicy widżetów** (Windy), obok radia; kliknięcie otwiera pełną mapę.
- **Radio na tablicy widżetów** (RMF FM, Eska, Radio ZET). Gra dopiero po naciśnięciu stacji. Dodajesz je w Zapleczu → Moduły → Tablica widżetów.
- **Radio jest osobnym modułem** (`mods/radio`) i zniknęło z Kiosku Serwera.
- **IF-Pliki: podgląd po polsku** (napisy w `viewer/napisy-pl.js`).
- **IF-Pliki: „Drukuj” w menu pliku**, obok „Edytuj”.
- **IF-Pliki: Aktywność** (filtry i plik CSV), **zasady dostępu** do folderów i plików (superadmin) oraz przeglądarka ikon Lucide.
- **IF-Pliki: Szukaj, Rozmiary i Duplikaty** (lupa u góry, Ctrl+F). Spis plików buduje się sam co 6 godzin, bez dysków sieciowych.
- **IF-Pliki: menu pod prawym przyciskiem** ma u góry „+” (Nowy folder, Nowy plik, Wgraj) z licznikiem zaznaczonych, a niżej m.in. Informacje i Zaznacz wszystko.
- **IF-Pliki: foldery po usuniętych kontach** w „pliki” superadmin może usunąć sam. Foldery istniejących kont są chronione.
- **IF-Pliki: superadmin zmienia pliki na całych dyskach** wpisanych w `PLIKI_ZAPIS_ADMIN` (compose). Usunięte idzie do kosza na tym dysku.
  Kopie zapasowe, foldery użytkowników jako całość i dyski sieciowe zostają jak były.
- **IF-Pliki: wgrywanie plików i folderów.** Przycisk „Wgraj” albo przeciągnięcie na listę, tam gdzie masz prawo zapisu. Pasek postępu, „Przerwij” i „Ponów”,
  po zerwaniu sieci ciąg dalszy od ostatniego kawałka. Gdy nazwa jest zajęta: Zastąp (stary plik idzie do kosza), Zostaw oba albo Pomiń.
- **IF-Pliki: drugie otwarcie tego samego pliku w podglądzie** nie musi go pobierać od nowa.
- **Moduł Proxy: aplikacje pod nazwą zamiast numerów** (np. `trilium.serwer.lan`). Zaplecze → Moduły → Proxy. Działa Guard na osobnym
  urządzeniu oraz „bez proxy”; Guard na tym samym serwerze jest w przygotowaniu.
- **IF-Pliki są częścią Startpage, a nie modułem.** Kafelek zniknął z Modułów. Foldery, Udostępnianie, Dziennik i włącznik są w jednym miejscu:
  Zaplecze → Konfiguracje → IF-Pliki. Włączone zostają włączone, a foldery i prawa się nie zmieniają. Stary adres prowadzi w nowe miejsce.
- **Cockpit wygląda jak Startpage.** Logowanie, menu i Docker Compose mają kolory i logo MyHome, w dzień i w nocy. Zakłada to `sudo if-server`
  (Instalacja albo Upgrade). Oryginalne pliki Debiana zostają obok.
- **IF-Pliki: „Foldery użytkowników” tylko wtedy, gdy jest ich dla kogo pokazać.** Superadmin widzi tę pozycję, gdy oprócz niego jest inna
  zatwierdzona i aktywna osoba. Jest jedna dla wszystkich dysków, a w środku są same osoby, bez niego samego. Folderów po dawnych kontach tam nie ma.
- **IF-Pliki → Foldery: wybór dysku** nie pokazuje już miejsca na foldery osób (`<dysk>/pliki`). Nie da się go wybrać, a kliknięcie kończyło się
  komunikatem „Nie ma takiego pliku ani folderu”.
- **Foldery z innych urządzeń: nowy układ i jeden krok.** Jedna ramka na urządzenie, jeden wiersz na folder i przełącznik po prawej. Włączenie
  podłącza folder i od razu dodaje go do „Pliki”, wyłączenie zabiera go stamtąd i odłącza. Urządzenia bez podanego hasła są na dole, pod „Wymagają zalogowania”.
- **Lista urządzeń nadąża za adresami z routera.** „Sprawdź ponownie” usuwa martwe adresy i przenosi urządzenie na nowy. Hasło i włączone foldery
  przechodzą same, gdy serwer rozpozna tę samą kartę sieciową; w innym razie trzeba zalogować się do urządzenia jeszcze raz.

## v0.8.2 — 2026-12-26

- **Upgrade aktualizuje Startpage także z obrazu próbnego** (`…-proba`): nic nie trzeba zmieniać ręcznie w compose.
- **Wrócił przycisk aktualizacji Startpage** w Zaplecze → Aplikacje → Aktualizacje (w v0.8.1 znikał, gdy było nowe wydanie).

## v0.8.1 — 2026-12-26

- **Nowa wersja instalatora i Startpage** jest widoczna w dzwonku, w Powiadomieniach → Administracyjne i jako pierwszy wiersz w Zaplecze →
  Aplikacje → Aktualizacje: z numerem i poleceniem `sudo if-server`. Po aktualizacji programu wpisy znikają od razu.
- Strona sprawdza nowe wydania co godzinę, a nie raz na dobę.
- Gdy jest nowe wydanie, Startpage nie aktualizuje się osobnym przyciskiem: strona i zadania serwera muszą mieć ten sam numer.

## v0.8.0 — 2026-12-26

Duża zmiana całości: pliki serwera obsługują IF-Pliki, a Dockge i FileBrowser Quantum odchodzą z paczki.

**Nowe**

- **IF-Pliki** (po angielsku IF-Files) — nowa nazwa dodatku IF-Browser; w menu strony po prostu **Pliki** (Files).
- **Podgląd plików w stronie.** File Viewer jest w obrazie strony i działa spod jej adresu (`/viewer/`), bez osobnego kontenera i portu 5003:
  dokumenty, PDF, zdjęcia, modele 3D, rysunki, archiwa, książki EPUB. Działa w zamkniętej ramce, więc otwierany plik nie widzi strony ani logowania.
  Obraz strony jest większy o około 340 MB.
- **Filmy i muzyka** w odtwarzaczu Plyr: grają od razu, bez pobierania całego pliku; przewijanie, prędkość, pełny ekran, napisy `.srt` i `.vtt`
  z tego samego folderu.
- **„Usuń” i kosz.** „Usuń” w menu i klawisz Delete przenoszą do kosza; „Kosz” w menu pustego miejsca i pod plusem: przywróć, usuń na stałe, opróżnij.
  Kosz nie opróżnia się sam.
- **„Udostępnij”** w menu folderu. **Dom** — folder widzą wszyscy domownicy, na swoje konto albo na wspólne konto `dom`.
  **Prywatny** — otwiera go właściciel na swoje konto w Windowsie, inni go nie widzą. Superadmin ma dostęp do wszystkich. To zwykłe udziały
  Samby, widać je też w Cockpit → File Sharing. Hasło konta `dom`: Zaplecze → Konfiguracje → IF-Pliki → Udostępnianie.
- **Instalator aplikacji sam pobiera i uruchamia aplikację.** Na końcu „Otwórz aplikację”; przy błędzie powód, „Spróbuj ponownie” i odnośnik
  do Docker Compose. Pasek postępu wraca po odświeżeniu strony. „Cofnij” w aktualizacjach od razu uruchamia poprzednią wersję.
- **Udziały sieciowe z innych urządzeń** — „Podłącz”, „Odłącz” i „Podłącz ponownie” w Samba i sieć lokalna oraz w IF-Pliki → Udostępnianie.
  Podłączony udział wybiera się w IF-Pliki → Foldery; po restarcie serwera wraca sam.

**Zmienione**

- **Logowanie:** login i hasło obowiązują 12 godzin, także po odświeżeniu i po nowej wersji strony. Superadminowi zalogowanie otwiera też Zaplecze,
  a po czasie bezczynności z Ustawień ogólnych wraca się do niego własnym PIN-em. PIN administratora działa nadal.
- **Stosy aplikacji** otwierają się w Cockpit → Docker Compose (Centrum Alertów, Aplikacje, Informator).
- **Dyski:** nazwy i kolory dysków leżą teraz w ustawieniach strony (`config/dyski.json`), więc obejmuje je kopia zapasowa. Spis z panelu Quantum
  przenosi się sam. Nowy dysk nie dostanie koloru zapamiętanego dla innego, chwilowo odłączonego.
- **Powiadomienia → Administracyjne:** ostrzeżenie o odłączonym dysku pojawia się tylko wtedy, gdy korzysta z niego IF-Pliki.
- **Program serwera:** instalacja nie zatrzymuje się już na Dockerze tam, gdzie adresy DNS podaje systemd-resolved (np. gotowe obrazy Debiana
  w hostingu). Seria szybkich zleceń ze strony nie zatrzymuje już zadania na serwerze.
- Gdy zadanie na serwerze jest starsze niż strona, strona mówi, co zrobić (`sudo if-server` → Upgrade), zamiast czekać bez końca.

**Usunięte**

- **Dockge** — `if-server` już go nie instaluje. **FileBrowser Quantum** — nieinstalowany od 0.7.15; teraz znika też panel Quantum w Zapleczu:
  źródła, linki Quantum i ich zamiana w udział, użytkownicy i hasło Quantum. Tam, gdzie Dockge albo Quantum działają, `if-server` ich nie usuwa.
- Wtyczka Cockpita **Identities** (45Drives): na Debianie 13 jej historia logowań nie działa (brak programu `lastb`). Konta są w Cockpicie („Konta”),
  hasła Samby w File Sharing. Tam, gdzie wtyczka już jest, zostaje.
- Osobny kontener File Viewer (port 5003), strona pokazowa autora i nieużywane ikony.

**Po aktualizacji strony** trzeba też zaktualizować serwer: `sudo if-server` → Upgrade (nowe zadanie `if-aplikacje`).

---

## v0.7.15 — 2026-12-26

- **Program serwera (`if-server`):** nie instaluje już FileBrowser Quantum. Tam, gdzie Quantum działa, zostaje bez zmian, a zakładka
  Quantum w Zapleczu dalej go obsługuje. Koniec fałszywego „Przerwano na: FileBrowser Quantum”. Sama strona bez zmian.
- Numer 0.7.14 pominięty.

---

## v0.7.13 — 2026-12-26

- **Program serwera (`if-server`):** nowa wtyczka Cockpita **Docker Compose** (cockpit-compose 1.0.1) — podgląd, uruchamianie i edycja
  stosów aplikacji w Cockpit. Dockge zostaje. Sama strona bez zmian.

---

## v0.7.12 — 2026-12-26

- **IF-Browser** (nowy, włącza się w Zapleczu → Moduły): pliki serwera na stronie startowej — dyski i foldery, podgląd dokumentów,
  zdjęć i filmów (File Viewer), edytor tekstu z 20 poprzednimi wersjami, kopiowanie, przenoszenie i zmiana nazwy. Usuwania nie ma.
  Miniaturki filmów i dużych zdjęć wymagają własnego programu ffmpeg (nie ma go w obrazie).
- **Logowanie domownika** kontem Samby i **Zaplecze → Użytkownicy**: superadmin zatwierdza konta, wybiera dysk na folder użytkownika
  i foldery, które ma widzieć. Każdy ma swój profil i PIN. PIN administratora działa jak dawniej.
- **Centrum Alertów:** dwie zakładki — Zgłoszenia i Ustawienia progów; przy zgłoszeniach „Odśwież” i „Zamknij”; progi zajętości dysków.
- **Kopia zapasowa nie zapełni dysku:** serwer przed startem sprawdza, czy nowe dane się zmieszczą, w trakcie pilnuje wolnego miejsca
  i ostrzega o nietypowo dużej kopii. Nowe przyciski „Przerwij kopię” i „Wyczyść”.
- **Kopia zapasowa bez plików z udziałów sieciowych** (z nich zostają nazwy i puste foldery). W v0.7.11 kopiowała także pliki z innych urządzeń.
- **WAŻNE!** Nowa pełna kopia usuwa wcześniejsze kopie pojedynczych aplikacji, bo ma ich najnowszą wersję. Kopię jednej aplikacji
  zrobioną w konkretnym celu pobierz z folderu `IF-kopie` w inne miejsce.
- **Program serwera (`if-server`):** przygotowuje foldery użytkowników na wewnętrznych dyskach z `/mnt`, a gdy ich nie ma — w `/mnt/system/pliki`.

---

## v0.7.11 — 2026-12-25

- **Konfiguracje → Quantum → Podgląd** (nowa zakładka): dokumenty Worda, Excela i PowerPointa otwierają się w przeglądarce
  po kliknięciu w Quantum (File Viewer, tylko do oglądania). Przyciski: Zaktualizuj Quantum, Połącz, Połącz ponownie, Rozłącz,
  Sprawdź połączenie. Podgląd wymaga Quantum 2.2, dziś w wersji próbnej (2.2.1-beta): istniejący Quantum zmienia się dopiero
  po kliknięciu, z kopią bazy i powrotem przy błędzie; nowe serwery dostają 2.2.1-beta od razu.
- **Udziały sieciowe w Quantum:** gdy nie podłączyły się po starcie serwera, serwer sam próbuje ponownie co 5 minut
  (`if-udzialy.timer`); jest też przycisk „Podłącz ponownie” i znak przy udziale, który nie działa.
- **Powiadomienia → Administracyjne:** zmiany i awarie dysków, udziałów i podglądu; fioletowe „Udziały Quantum” — aktywne linki
  z datą wygaśnięcia, na liście aż do wygaśnięcia albo usunięcia.
- **Kopia zapasowa:** „Twoje pliki” to teraz także pliki osobiste z Quantum (`~/pliki`) i cały `/mnt` z udziałami sieciowymi; błąd na jednym
  udziale nie przerywa kopii. Nowe: przywracanie nazw dysków i udziałów z `/mnt`.
- **Statystyki Live:** wolne miejsce na dyskach serwera.
- **Kolory w Quantum:** jeden dysk fizyczny — jeden kolor, także dla dysków w sieci; kolor się nie zmienia.
- **Zakładka Home:** poprawiony opis — folder osobisty powstaje przy założeniu konta, nie przy logowaniu.
- **Program serwera (`if-server`):** przy Podstawach systemu wyjaśnienie, dlaczego serwer nie zasypia, także laptop z zamkniętą klapą.

---

## v0.7.10 — 2026-12-24

- **Tablica widżetów:** usunięte widżety Kamera (razem z połączeniem z Home Assistantem) i Strona WordPress
  (ideaforge.pl). Zostają Zegar, Pogoda i Kursy walut. Sztuki zapisane na tablicy znikają same.
- **Język po instalacji:** nowa strona startuje w języku wybranym w instalatorze (wcześniej zawsze po angielsku).
- **Po angielsku** Zaplecze nazywa się wszędzie „Admin panel” (w Powiadomieniach zostało „Back office”).
- **Zakładki w Powiadomieniach i Konfiguracjach** bez zbędnego małego suwaka.
- **Program serwera (`if-server`):** karta Wi-Fi nie zasypia (składnik Podstawy systemu, wersja 3) — serwer na Wi-Fi
  gubił połączenia i ładował strony po kilka sekund; obrazy aplikacji pobierają się do 3 razy, a po przerwanej
  instalacji jest podpowiedź, co zrobić.

---

## v0.7.9 — 2026-12-24

Wydanie zbiera też zmiany z roboczych v0.7.6 i v0.7.7 (były tylko w Gitei).

**Logowanie do Zaplecza kluczem sesji; poprawki z audytu bezpieczeństwa (10.12.2026).**

- **Klucz sesji zamiast PIN-u w przeglądarce:** po poprawnym PIN-ie serwer daje losowy klucz w ciasteczku `ifs_sesja`
  (HttpOnly — kod strony i modułów go nie odczyta; SameSite=Strict — nie działa w obcej stronie ani ramce).
  PIN nie jest już zapisywany w przeglądarce, zostaje tylko znacznik „zalogowany”. Sesja trwa tyle, ile zamek czasowy;
  „Restartuj” liczy od nowa (nowy klucz), „Wyloguj”, zmiana PIN-u i „Wyzeruj stronę” kończą sesje. Po aktualizacji
  i po restarcie strony trzeba raz wpisać PIN. Dla użytkownika bez zmian: to samo okienko PIN, zamek i „Wyloguj”.
- **Zaplecze nie w obcej ramce** (`X-Frame-Options` / `frame-ancestors 'self'` dla `/mods/admin`).
- **Linki:** adres zaczynający się od `javascript:`, `data:` albo `vbscript:` jest odrzucany.
- **Plik z PIN-em** (`config/dashboard.env`) tylko dla właściciela (600), także ten sprzed aktualizacji.
- **Znacznik dostępu modułu** (11.12.2026): w nagłówku `install.txt` pole `access: pub` (moduł publiczny — może trafić
  do obrazu strony i na GitHub) albo `access: priv` (moduł prywatny — nie trafia do żadnego obrazu na GitHubie).
  Pole nieobowiązkowe — Instalator przyjmuje paczkę i bez niego. Opis w instrukcji `install.txt` (EN i PL),
  w `AGENTS.md` paczek, w `mods/README.md` i w Zaplecze → Moduły → Instrukcja (krok 2). `access: pub` dostały
  Kiosk (1.0.2), Tester portów (1.0.3), paczka-wzór (1.0.1) i widżety Tablicy.
  Instrukcje mówią też, po co znacznik powstał i że inne programy oraz agenty AI mają traktować `priv` jak STOP (13.12.2026).
- **Tablica widżetów na telefonie** (13.12.2026): na telefonie i tablecie widżet, który się nie mieści, bierze tyle
  kratek, ile potrzebuje (wcześniej ucinało zegar, pogodę i kursy). Na telefonie staje wtedy po 2 w rzędzie
  zamiast 3, a gdy to za mało — na całą szerokość. Rozmiar z ustawień jest najmniejszym; na komputerze bez zmian.
- **Sortowanie modułów** (13.12.2026): przycisk „Sortuj” na stronie Moduły — kafel przeciąga się myszą albo palcem,
  na końcu „Zapisz”. Kolejność w ustawieniach strony (`modulesOrder`); nowy moduł staje na końcu.
- **Schowek na hasło modułu** (13.12.2026): `ctx.saveSecret(nazwa, hasło)`, `ctx.secretInfo()`, `ctx.removeSecret(nazwa)` — hasła albo klucze
  leżą tylko na serwerze (`config/mods/<moduł>/secret.json`, 600), zapis za PIN-em, do przeglądarki nie wracają.
  `ctx.status()` — wynik zadania serwera danego modułu (`status.json`).

---

## v0.7.6 — robocza, wydana razem z v0.7.9

**Quantum w paczce, komunikaty serwera w Powiadomieniach.**

- **Główne aplikacje instalowane w paczce:** strona startowa ze wszystkimi dodatkami, Dockge i FileBrowser Quantum.
  `if-server` stawia Quantum fabrycznie (stos `quantum`, port 5002); folder Home, dyski i udziały ustawia się w
  Zaplecze → Konfiguracje → Quantum.
- **Komunikaty serwera** w Zaplecze → Powiadomienia → Administracyjne: pliki `config/komunikaty/<nazwa>.json` dopisywane
  przez serwer (koniec instalacji, później aktualizacje, skanowanie zdjęć, OCR…). Ważne — na czerwono z etykietą „Ważne”.
  X usuwa komunikat razem z jego plikiem.
- **Quantum — dane pierwszego logowania:** po instalacji ważny komunikat z adresem, loginem i hasłem pierwszego
  logowania; kolejność: zaloguj się w Quantum i ustaw własne hasło → wróć do Konfiguracje → Quantum → Dyski i wpisz
  dane admina → usuń komunikat.

---

## v0.7.5 — 2026-12-10

**Powiadomienia (samolocik), Samba i sieć lokalna, Udziały sieciowe w Quantum, przycisk Przerwij.**

- **Powiadomienia**: samolocik obok dzwonka z liczbą powiadomień; okienko pokazuje rodzaj i liczbę (Poczta, Administracyjne).
  Zaplecze → Powiadomienia: zakładki Poczta i Administracyjne, w każdej licznik, przełącznik resetu licznika
  (ręczny — domyślnie, auto — wyjście z zakładki kasuje licznik), „Wyczyść wszystkie” i X przy wpisie
  (znika tylko wpis — link i udział zostają). Administracyjne: nowe linki z Quantum (plik; folder do decyzji)
  i stałe udziały Samby, z przejściem do właściwej karty. Poczta: przycisk do Cypht.
- **Samba i sieć lokalna** (dawniej Sieć domowa): zakładka Samba — Użytkownicy SMB i Udziały SMB (przeniesione z Quantum),
  zakładka Sieć lokalna — Krąg i Urządzenia w sieci. W Quantum zostaje Udostępnianie (linki i zamiana w udział).
- **Quantum → Udziały sieciowe**: udział SMB z urządzenia w Kręgu podłączany na serwerze i dodawany jako źródło w Quantum
  dla wybranego konta; w Dyskach dyski serwera na zielono, sieciowe na niebiesko. if-server doinstalowuje smbclient i cifs-utils.
- **Przerwij**: zlecenie, którego serwer jeszcze nie odebrał, można przerwać; odświeżanie w tle nie blokuje pracy admina.

---

## v0.7.4 — 2026-12-10

**Quantum w Konfiguracjach (udostępnianie i udziały SMB), Sieć domowa, Instalator Modułów, nowa Tablica widżetów.**

- **Konfiguracje** (Zaplecze → Konfiguracje): nowa strona z kafelkami aplikacji serwera.
- **Quantum** (FileBrowser Quantum): panel z zakładkami Home, Dyski, Udostępnianie i Udziały SMB.
  - Udostępnianie: lista wszystkich linków z Quantum (kto, co); folder z linku można zamienić w stały udział SMB
    (nazwa udziału, konto Samby, zapis i odczyt, tylko sieć domowa) — link w Quantum jest wtedy usuwany.
  - Udziały SMB: udziały Samby tego serwera (nazwa, właściciel, gdzie), włącz/wyłącz i usuń — folder i pliki zostają.
  - Home: kafel Użytkownicy SMB — dodanie konta Samby, zmiana hasła, usunięcie (konto w systemie zostaje).
- **Sieć domowa** (Konfiguracje): „Przeszukaj sieć” pokazuje urządzenia w sieci (SMB, Cockpit, SSH, strona www, nazwa);
  wybrane domowe serwery trafiają do „Kręgu” — z nich później udziały sieciowe w Quantum.
- **Moduły**: zakładki Moduły / Instalator / Instrukcja; Instalator Modułów — paczka z komputera albo adresu,
  sprawdzenie, instalacja, aktualizacja, odinstalowanie; Kiosk i Tester portów jako paczki; przełączniki „PIN”
  i „+menu” na kaflach, przycisk „Moduły” w menu strony.
- **Tablica widżetów**: widżety w folderach `www/mods/widgets/types/` (Zegar, Pogoda, Kursy walut, Kamera,
  Strona WordPress); Zaplecze — zakładki Widżety, Ustawienia, Magazyn; kilka sztuk tego samego widżetu; stary zapis
  przenoszony sam. Kamera prosto z adresu obrazu, Strona WordPress 3x3 (wpisy i komentarze, co godzinę).
- Sesja Zaplecza wygasa po stałym czasie (10–60 min) z paskiem „Restartuj” minutę przed końcem.

---

## v0.7.3 — 2026-12-07

**Włączniki modułów na kaflach, strona 404.**

- **Moduły** (Zaplecze → Moduły): każdy moduł — Kiosk, Tester portów, Tłumacz, Szybkie notatki — ma włącznik on/off
  na swoim kaflu i w swoich ustawieniach (karta bez zakładek — u góry karty, Szybkie notatki — zakładka Ustawienia).
  Kafel uruchomionego modułu: zielona ramka i poświata; wyłączonego: bursztynowa, z czerwonym napisem „Wyłączony”.
  Kafel „Moduły” w Ustawieniach ogólnych usunięty — wszystko, co dotyczy modułów, jest w Modułach.
- Kiosk i Tester portów można wyłączyć (dotąd działały zawsze; po aktualizacji zostają włączone).
- **Strona 404** w kolorach strony: zły adres — „Nie ma takiej strony”, strona wyłączonego modułu
  (np. `/mods/kiosk/`) — „Moduł jest wyłączony”, z przyciskiem „Strona główna”.
- Tester portów w swoim folderze `www/mods/ports/` (karta i style).
- Pomoc (okienko ❓): aktualne wpisy Menu, Strony i sekcje, Moduły, Ustawienia ogólne; na dole link do wiki IdeaForge.

---

## v0.7.2 — 2026-12-07

**Szybkie notatki, kafel „Moduły” i obraz tła strony w Ustawieniach ogólnych.**

- **Szybkie notatki** — nowy moduł (folder `www/mods/notes/`). Ikonka w menu strony obok Tłumacza: **Dodaj**
  i **Notatki**. Notatka ma treść, tag i flagę „ważne”; lista z wyszukiwarką (LP, data, treść, tag, flaga),
  kopiowanie, edycja i usuwanie, „Wklej ze schowka” przy dodawaniu. Przeglądanie i dodawanie bez PIN-u.
  Ustawienia (maks. znaków, maks. notatek, życie notatki do 90 dni) tylko w Zaplecze → Moduły → Szybkie notatki.
  Po przekroczeniu limitu znika najstarsza notatka bez flagi; notatki z flagą usuwa się tylko ręcznie.
- **Kafel „Moduły”** w Ustawieniach ogólnych — wszystkie włączniki modułów w jednym miejscu (Tłumacz, Szybkie notatki).
  Reguła: każdy moduł ma swój folder `www/mods/<moduł>/`, swój kafel w Zaplecze → Moduły i włącznik w tym kaflu.
- **Obraz tła strony** przeniesiony z „Wygląd (na żywo)” do kafla **Wygląd strony** — osobno dzień i noc,
  z przyciemnieniem, rozmyciem i przezroczystością. Zaplecze bez obrazu tła (poza paletą „Własny”).
- **„Własny”** wygląd zaczyna się od palety Graphite / Amber, potem pamięta własne kolory;
  nowy przycisk **„Wyzeruj własny”** (poprzednie pliki wyglądu trafiają do kopii w `config/wyglad-kopie/`).
- **Kiosk** przeniesiony do `www/mods/kiosk/` — nowy adres **`/mods/kiosk/`**; karta Kiosku w Zapleczu pokazuje
  adres z przyciskami „Kopiuj” i „Otwórz”.
- Aplikacje: zlecenie instalacji / aktualizacji, którego zadanie serwera nie odebrało w 2 minuty, jest odkładane
  do `config/aplikacje-kopie/` z komunikatem — panel nie blokuje się już na „trwa”.
- „Wygląd Zaplecza” ukryty przy paletach (był widoczny mimo ukrycia).

---

## v0.7.1 — 2026-12-07

**Wygląd strony i porządek w Ustawieniach ogólnych.**

- **Wygląd strony** (Zaplecze → Ustawienia ogólne): paleta **Graphite / Amber** (fabrycznie), **Emerald / Teal**
  albo **Własny**. Paleta koloruje stronę i Zaplecze, w dzień i w nocy. „Wygląd (na żywo)” w menu strony
  i „Wygląd Zaplecza” w Zapleczu pokazują się tylko przy „Własny”; własne kolory zostają zapamiętane.
  Instalacja z własnym wyglądem sprzed tej wersji zostaje przy „Własny”.
- Ustawienia ogólne w czterech kaflach, każdy z własnym „Zapisz”: **Wygląd strony** (paleta, tytuł, opis, logo,
  podgląd nagłówka na żywo, wielkość tytułu, sloganu i logo), **Strona** (adres, język, Tłumacz),
  **Bezpieczeństwo** (PIN, wylogowanie), **Formaty i jednostki**.
- Suwaki wielkości przeniesione z „Wygląd (na żywo)” do kafla „Wygląd strony”; suwak „Wysokość kafelków” usunięty
  (wysokość wynika z wielkości S / M / L).
- Nowe logo startowe (koło zębate z domem, „Home Server”) i nowe ikony strony i aplikacji.
- Strony, sekcje i linki: jeden kafel „Strony - Wygląd i zawartość”, wyraźne tytuły kafli.

---

## v0.7.0 — 2026-12-06

**Wielkość kafelków S / M / L** — Zaplecze → Strony, sekcje i linki.

- **L** — ikona, nazwa, opis, edycja i usuwanie (do 3 w rzędzie); **M** — ikona i nazwa (do 6, fabrycznie);
  **S** — sama ikona, nazwa w dymku (do 9). Kafelki rozciągają się na szerokość; na węższym ekranie mniej w rzędzie.
- Wielkość dla **każdej strony osobno**; **sekcja** — „jak strona” albo własna. Pozycja **„Wszystkie”** na liście stron
  ustawia jedną wielkość wszystkim stronom (sekcje wracają do „jak strona”). Zapis przyciskiem „Zapisz” przy zmianie.
- **Wyzeruj stronę** (Zaplecze → Kopie i przywracanie): kafelek z ostrzeżeniem; okienko **Kopia** (zwykła kopia zapasowa) /
  **Kasuj** (usuwa wszystkie dane strony — jak po świeżej instalacji; PIN wraca do tego z instalacji) / **Anuluj**.
- Suwak „Wysokość kafelków” w „Dostosuj wygląd strony”: skala 88–260 px (kafelki linków biorą już wysokość z wielkości S/M/L).
- Poprawki: błąd zapisu linku widoczny w okienku linku; nazwa ikony bez końcówki bierze plik z folderu ikon
  (np. `printables` → `printables.png`); widoczny pasek postępu kopii zapasowej.

---

## v0.6.0 — 2026-11-11

**Strona po angielsku i po polsku** — wybór w Zaplecze → Ustawienia ogólne → Język / Language.

- **Angielski jest językiem bazowym**, polski dostarczany ze stroną. Nowa instalacja startuje po angielsku;
  strony już działające po aktualizacji zostają po polsku. Napis bez tłumaczenia pokazuje się po angielsku.
- **Moduł Tłumacz** (włącznik w Ustawieniach ogólnych, kafel w Modułach, ikonka tłumacza <img src="docs/ikony/tlumacz.svg" alt="ikonka tłumacza" height="16">): lista języków z postępem,
  edytor (angielski | tłumaczenie, filtry sekcji i nieprzetłumaczonych, wyszukiwarka, formy liczby mnogiej),
  nowy język, wgrywanie pliku, wzór angielski do pobrania, eksport, usuwanie (do `config/langs/deleted`).
- **Moduły mają własne pliki języka** (`www/mods/<moduł>/langs/`); tłumaczenia użytkownika — w jednym pliku języka.
- **Komunikaty serwera** (błędy, kopia zapasowa, Instalator aplikacji, alerty) w wybranym języku — serwer wysyła kody.
- **Formaty i jednostki** w Ustawieniach ogólnych: strefa czasowa, data i godzina, przecinek / kropka, °C / °F
  (także progi w Centrum alertów). Instalator aplikacji wpisuje aplikacjom wybraną strefę czasową.
- **Logowanie do Zaplecza:** jedno okienko PIN; „Wyloguj” i „Wróć do strony (zostajesz zalogowany)”;
  **wylogowanie po braku aktywności** (domyślnie 30 min, do zmiany w Ustawieniach ogólnych).
- Zaplecze i strona lepiej mieszczą się na telefonie; usunięte nieużywane okienka i kod.
- Kiosk — jeszcze po polsku (moduł odłożony).
- Wymaga zaktualizowanych zadań serwera `if-backup` i `if-aplikacje`: `sudo if-server` → aktualizuj → Upgrade.

---

## v0.4.1 — 2026-11-09

- **Aktualizacja aplikacji jednym przyciskiem** (Zaplecze → Aplikacje → Aktualizacje, „Aktualizuj do …”). Robi to serwer: pobiera nową wersję (aplikacja działa dalej), robi kopię aplikacji (gdy kopia zapasowa jest ustawiona), uruchamia nową wersję i sprawdza, czy działa. Jeśli nie — wraca do poprzedniej wersji razem z danymi z kopii. Postęp nad tabelą, na końcu okienko z wynikiem. Bez Dockge.
- **Informator** — ikonka **?** w pasku bocznym: skrócona obsługa, gdzie co jest, z odnośnikami prosto do miejsc.
- Wymaga zaktualizowanego zadania serwera `if-aplikacje`: `sudo if-server` → aktualizuj → Upgrade.

---

## v0.4.0 — 2026-11-09

Wersja stabilna: **kopia zapasowa i przywracanie** (od v0.3.5) oraz **Instalator aplikacji** (od v0.3.6), sprawdzone na serwerze.

- **Ustawienia:** jedno pole **„Adres strony startowej (nazwa serwera)”** — jak domena strony (np. `iflab`); używają go odnośniki do Dockge, Cockpit i aplikacji. Zastępuje „Adres helpera” i „Domyślny host”. Strona zawsze rozmawia z serwerem pod adresem, pod którym ją otwarto — wpisana nazwa nie blokuje już startu strony przy wejściu przez numer IP. Dawny adres helpera z nazwą jest przejmowany sam.
- Pole „Nazwa” → **„Tytuł strony”**.
- `if-server` przy pierwszej instalacji wpisuje nazwę serwera jako adres strony startowej.

---

## v0.3.6 — 2026-11-09

**Instalator aplikacji** i porządki na stronie — wersja do testów; po ukończeniu aktualizacji: v0.4.0.

- **Zaplecze → Aplikacje → Instalator:** wklejasz compose aplikacji (i `.env`), „Dostosuj” pokazuje wersję dla serwera z listą zmian — dane w `app-data/<nazwa>` (obejmie je kopia zapasowa), stała wersja zamiast `latest`, wolne porty z puli, automatyczny start, strefa czasowa. „Zatwierdź” — serwer zakłada foldery i sprawdza compose (zadanie `if-aplikacje`, ustawia je `if-server`), potem Deploy w Dockge.
- **Status serwera:** kafle aktualizacji (Debian, IF-home-server, aplikacje) — tylko informacja z odnośnikami; pod nimi Top (procesy). Zakładki Top, Alerty i Narzędzia usunięte (alerty w dzwonku).
- **Zaplecze:** zakładka Aktualizacje → **Aplikacje** (podmenu Aktualizacje i Instalator); **Tester portów** jako moduł (Zaplecze → Moduły).
- **Aktualizacje — poprawki:** aplikacje z bazą w tym samym compose (np. poczta, WordPress) i Dockge (`docker-compose.yml`) są znajdowane; nie jest już proponowana starsza wersja, gdy obraz podaje zamiast numeru kod „sha-…”; zrozumiały komunikat zamiast „Błąd serwera (kod 404)”; wersje z ghcr.io czytane z całej listy (wcześniej np. Immich v1.91.1 zamiast v3.x).
- **Czytelność:** jedna, większa czcionka w panelu Top i w Centrum Alertów.
- Nowa biblioteka: `yaml` 2.9.1 (ISC) — czytanie i zmiana compose z zachowaniem komentarzy.

---

## v0.3.5 — 2026-11-09

**Kopia zapasowa i przywracanie** (Zaplecze → Kopia zapasowa) — wersja do testów; po testach i ostatnich poprawkach: v0.4.0.

- **Konfiguracja:** wybór dysku dla kopii (zalecany dysk zewnętrzny USB; dysk systemu i dyski wewnętrzne z ostrzeżeniem, dysków w formacie Windows i pustych nie da się wybrać — nic nie jest formatowane), jak często (codziennie / co tydzień / tylko ręcznie) i ile kopii trzymać — osobno dla kopii „Wszystko” i dla kopii każdej aplikacji.
- **Wykonaj kopię zapasową:** „Wszystko” (aplikacje i ich dane, Twoje pliki, ustawienia serwera — z szacowaną wielkością) albo wybrana aplikacja. Kolejne kopie zajmują tylko to, co się zmieniło. Aplikacje zatrzymywane na czas kopii, po jednej.
- **Przywracanie:** wszystkie aplikacje albo wybrana, ze stanu z wybranej kopii. Obecne dane nie są kasowane — trafiają do `~/backups/przed-przywroceniem`.
- Postęp w panelu i w pasku na górze strony; po zakończeniu okienko z podsumowaniem albo opisem błędu.
- **Centrum Alertów:** kopia nieustawiona, brak kopii, brak kopii od X dni, ostatnia kopia nieudana.
- Kopię robi serwer (zadanie `if-backup`, ustawia je `if-server`); harmonogram — `if-backup-harmonogram.timer`.
- Strona Narzędzia — sam tester portów. Menu ⚙️: „Odblokuj”.

---

## v0.3.0 — 2026-10-15

Pierwsza połączona wersja: serwer (if-server), Dockge i strona startowa jako jedna całość.

- **Aktualizacje: linijka „IF-home-server (program serwera)”** — zainstalowana i najnowsza wersja programu serwera, z podpowiedzią, jak zaktualizować. Wersję zainstalowaną podaje serwer (zadanie `if-system-updates`), najnowszą strona sprawdza na GitHubie.
- Stronę instaluje i aktualizuje if-server — bez ręcznego wklejania compose do Dockge.
- „Co nowego” strony prowadzi do tej historii zmian w IF-home-server.
- Komunikat o braku listy Debiana podpowiada `sudo if-server` → Upgrade zamiast instrukcji z README.

---

## v0.1.7.2 — 2026-10-15

- **Aktualizacje: koniec z „nieznaną” wersją kontenerów po chwilowym braku internetu.** Sprawdzenia wszystkich kontenerów zapisywały wyniki jednocześnie i nadpisywały się nawzajem — w pamięci zostawały stare błędy. Teraz każde dopisuje swój wynik, a nieudane sprawdzenie (np. zaraz po restarcie serwera) jest ponawiane po 10 minutach, nie po dniu, bez gubienia ostatniej znanej listy wersji.

---

## v0.1.7.1 — 2026-10-15

- **Ikona sekcji wyświetla się na stronie głównej** (w v0.1.7 była widoczna tylko w Zapleczu).
- **Lista aktualizacji Debiana odświeża się od razu po każdej instalacji pakietów** (Cockpit, apt) — nowy plik `extras/system-updates/99if-system-updates` dla apt; instrukcja w README. Na serwerze z [IF-home-server](https://github.com/if-faber/IF-home-server) ustawia go składnik „Narzędzia dla IF-startpage”.
- Opisy w Aktualizacjach mówią, kiedy lista się odświeża.

---

## v0.1.7 — 2026-10-15

Koniec prac nad wyglądem (wersje 0.1.6.x).

- **Napisy na tle strony mają własne kolory.** W edytorze wyglądu część „Nagłówek i napisy na tle”: doszedł **kolor tytułu strony** oraz **kolor, wielkość i cień tytułów sekcji**. „Kolor nagłówków (Akcent 2)” działa już tylko na kafelkach i w okienkach — jasne tło i jasne kafelki nie gryzą się ze sobą. Bez nowych ustawień wygląd się nie zmienia.
- **Ikony sekcji (Lucide).** W Zapleczu → Strony i sekcje: „Wybierz ikonę” → lista ikon Lucide → **„Zastosuj”**. Ikona stoi przed nazwą sekcji na stronie. Szybkie „Dodaj sekcję” na stronie głównej bez zmian.
- **Lista ikon z ikonami Lucide.** Pod obrazkami aplikacji wszystkie ikony Lucide z serwera (ok. 1900), jedna wyszukiwarka dla obu, odnośnik „Pełna lista ikonek Lucide”. Przycisk „Lista ikon” także w kafelku „Strony, sekcje i linki”.
- **Strona Narzędzia:** obok testera portów kafelek **„Narzędzia Pomocnicze”** — miejsce na kolejne narzędzia (na razie pusty).
- **Centrum Alertów:** stan ogólny **Stabilny / Wymaga uwagi / Awaria** — informacja o aktualizacjach nie włącza już „Awarii”; w kafelku „Aktywne alerty” także liczba informacji. Nazwy kontenerów oraz „Cockpit Linux” i „Dockge Stacks” widoczne w trybie dziennym (były białe na białym).
- **Nasze okienka zamiast okienek przeglądarki** — pytania („Usunąć…?”) i komunikaty wyglądają jak reszta okien (ustawienia „Okna modalne”), przycisk mówi, co robi („Usuń”, „Przywróć”), a na starcie zaznaczone jest „Anuluj”.
- **Budowanie obrazu na GitHubie:** Ubuntu 24.04 zamiast „latest” i akcje na Node.js 24.

---

## v0.1.6.11 — 2026-10-13

Aktualizacje aplikacji i Debiana w Zapleczu.

- **Aktualizacje aplikacji:** sprawdzanie nowych wersji raz dziennie (wynik zapamiętany) i przycisk **„Sprawdź teraz”**.
- **„Poprawka” albo „Większa zmiana” ⚠** — nowa wersja w tej samej linii (np. 11.8.9 → 11.8.10) albo w innej (np. 11.8 → 13.0); przy większej zmianie ostrzeżenie i potwierdzenie „zrób kopię danych”.
- **„Co nowego”** przy wersji — lista zmian (aplikacje Idea Forge) albo strona obrazu; notka przy WordPressie.
- **Kopie `compose.yaml`** przed zmianą wersji w `docker/app/<aplikacja>/backup/` (ostatnie 5) i przycisk **„Cofnij”**.
- **Obraz lokalny (tester)** — obraz zbudowany na serwerze oznaczony, bez szukania wersji i błędów w logach.
- **Dzwonek:** „Dostępne aktualizacje: N” — informacja, nie alarm.
- **Aktualizacje Debiana:** lista oczekujących pakietów (z oznaczeniem aktualizacji bezpieczeństwa) od serwera — zadanie `if-system-updates` (ustawia je [IF-home-server](https://github.com/if-faber/IF-home-server) albo polecenia z README); w dzwonku „Aktualizacje systemu: N”. Instalacja — w Cockpit.
- **Wersja IF-startpage widoczna w Zapleczu.**
- **Grzeczne wyłączanie** — aktualizacja w Dockge nie czeka już 10 s i nie kończy się „exited with code 137”.

---

## v0.1.6.10 — 2026-10-13

- **Menu Zaplecza w logicznym porządku**, w trzech grupach z podpisami: **Treść strony** (Strony i sekcje), **Serwer** (Centrum Alertów, Statystyki Live, Aktualizacje), **Ustawienia** (Moduły, Wygląd Zaplecza, Ustawienia ogólne) — od najczęściej używanych. Zaplecze otwiera się na „Stronach i sekcjach”.
- **Stopka menu Zaplecza jak na Stronie Głównej:** trzy ikonki w rzędzie — tryb dzień/noc, powrót do serwisu, wylogowanie (pełne nazwy w podpowiedziach). Menu mieści się bez paska przewijania.

---

## v0.1.6.9 — 2026-10-13

Nowe menu, ikony Lucide dla stron i linków, porządki w edytorach wyglądu.

- **Menu stron — prosta lista:** ikona i nazwa w jednej linii, aktywna pozycja w zaokrąglonym, półprzezroczystym tle (zamiast przycisków „lizak”). Nic się nie rozjeżdża przy żadnej szerokości ani wielkości ikon.
- **Ikony stron z Lucide:** Zaplecze → Strony i sekcje — pole „ikona” przy każdej stronie i przy dodawaniu, z podglądem na żywo. Nazwę wyszukujesz na lucide.dev/icons (np. `printer`, `heart`). Pełny zestaw Lucide (`lucide-static` 1.56.0, 1879 ikon) jest w obrazie — działa bez internetu.
- **Ikony linków z Lucide:** w polu „Ikona” linku można wpisać nazwę z Lucide (bez rozszerzenia); logo aplikacji (`immich.png`), litera i adres obrazka działają jak dotąd. Zła nazwa — serwer nie zapisze i powie, gdzie szukać.
- **Dymki ⓘ** przy kontrolkach edytorów wyglądu — co dana kontrolka zmienia (działa myszą i dotykiem).
- **Wygląd (na żywo):**
  - „Kolor nagłówków (Akcent 2)” — wszystkie nagłówki (h2, tytuły okien, kart Status i sekcji z kafelkami) jedną kontrolką; drobiazgi, które wcześniej brały Akcent 2, biorą Akcent albo stały kolor (wykresy Top).
  - „Kolor tekstu w polach” — tekst w polach formularzy i podpowiedzi.
  - Pasek boczny: „Glass” i „Blur paska z nazwą” (najechanie i aktywna pozycja dziedziczą szkło), „Menu: kolor napisów”, „Menu: ikona po najechaniu”, „Aktywna pozycja: tło / ikona”; „Kolor / Wielkość ikon menu” steruje ikonami menu, ☰ i stopki.
  - Przycisk ☰ wygląda jak ⚙️ w stopce menu; ikony stopki (☀️/🌙, ⚙️) w kolorach menu.
- **Wygląd Zaplecza:** „Kolor nagłówków (Akcent pomocniczy)” i „Kolor tekstu w polach”.
- **Zaplecze → Strony i sekcje (tryb dzień):** pola i bloki w kolorach motywu (wcześniej ciemne plamy), plakietka „Strona główna ⓘ”, „+ Dodaj sekcję”.
- **README:** instrukcja „Ikony z Lucide — dla stron i linków” oraz przypomnienie o podziękowaniach i licencjach przy dokładaniu cudzych ikon (wzór pliku `ZRODLA.txt`).
- Naprawione: wartość suwaka nachodziła na ⓘ; dymki ściskane do wąskiego paska w Zapleczu; poziomy pasek przewijania w menu.
- Porządki: usunięte nieużywane style po starym oknie „Strony i sekcje” i przycisku „Dodaj stronę” w menu.

---

## v0.1.6.8 — 2026-10-12

- **Po zmianie PIN-u wylogowanie.** Zmiana PIN-u w Zapleczu → Ustawienia ogólne wylogowuje z Zaplecza; na Stronie Głównej przeglądarka zapomina zapisany PIN i przy następnej edycji pyta o nowy. Wcześniej przeglądarka wysyłała dalej stary PIN — kolejne zapisy (np. wygląd dnia) były odrzucane, a każda próba liczyła się do blokady PIN-u.

---

## v0.1.6.7 — 2026-10-12

Przesyłanie ikon, lista ikon i więcej ikon wbudowanych.

- **Zaplecze → Strony i sekcje → Ikony aplikacji:** „Prześlij ikony” — wybór plików z komputera (PNG, SVG, WebP, JPG, ICO, do 2 MB, kilka naraz), zapis do folderu `icons`. Nazwa pliku porządkowana (małe litery, „-” zamiast spacji, polskie litery bez ogonków). Gdy ikona już jest — pytanie, czy zastąpić. Plik dostaje prawa `644` i właściciela folderu `icons` (nie root), więc wyświetla się na stronie i da się go edytować na serwerze. Wymaga PIN-u.
- **„Lista ikon”** — okno z tabelą Ikona | Nazwa | „Kopiuj nazwę”, wyszukiwarka i podsumowanie. Plakietka „Twoja” — ikona dodana albo podmieniona; „Wbudowana” — ikona z obrazu (także jej identyczna kopia w folderze `icons`). Kopiowanie działa też na zwykłym `http://` w sieci domowej.
- **Ikony wbudowane:** ok. 160 — doszły popularne serwisy (Facebook, WhatsApp, Telegram, Discord, Amazon, PayPal, usługi Google, Microsoft 365…), druk 3D (Printables, Prusa, OctoPrint, Klipper, Mainsail, Fluidd, Obico, OrcaSlicer, Cura, Spoolman) i logo Idea Forge (`idea-forge.webp`).
- **README:** sekcja „Gdzie szukać ikon” (dashboard-icons, selfh.st/icons, Simple Icons, SVG Logos, ikona samej strony) z licencjami.
- **Okna (modale) Zaplecza** wyglądają jak na Stronie Głównej — biorą ustawienia okien z pliku trybu dzień / noc Strony Głównej.
- SVG z folderu `icons` wysyłany z blokadą skryptów.
- Naprawione: na dole Strony Głównej tło strony zasłaniało pas tapety (pozostałość po pasku z trzema przyciskami).

---

## v0.1.6.6 — 2026-10-12

Ikony aplikacji w osobnym folderze.

- **Wolumen `icons`** (`/home/{user}/docker/app-data/if-startpage/icons` → `/app/icons`) na własne ikony aplikacji do kafelków. W oknie linku (Strona Główna i Zaplecze) w polu „Ikona” wpisujesz nazwę pliku, np. `immich.png`. Ikony w tym folderze są w backupie i przeżywają aktualizację obrazu.
- **Obraz zawiera ok. 100 najpopularniejszych ikon** zamiast całego pakietu (2546) — obraz mniejszy o ok. 85 MB. Ikona z folderu `icons` o tej samej nazwie zastępuje wbudowaną.
- Pełny pakiet ikon: [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) — pojedyncze pliki można skopiować do folderu `icons`.

---

## v0.1.6.5 — 2026-10-12

Porządki w menu, progi alarmów, ikony Lucide i tryb dzień / noc w Zapleczu.

- **Menu ⚙️ na dole strony** zamiast trzech przycisków: „Dodaj link”, „Dodaj sekcję” (małe okno z jednym polem, sekcja trafia na bieżącą stronę) i „Zarządzanie” (Zaplecze → Strony i sekcje, od razu na bieżącej stronie).
- **Okno „Strony i sekcje” usunięte** ze Strony Głównej, razem z przyciskiem „Dodaj stronę” w menu i systemowym okienkiem `prompt()`. Strony dodaje się, przemianowuje, sortuje i usuwa w Zapleczu → **Strony i sekcje** (dawniej „Homepage”).
- **Pasek awarii** (`incident-bar`) — jedna klasa dla paska na Stronie Głównej, okienka dzwonka, widoku Alerty i Centrum alertów; pełne kolory niezależne od motywu (czerwony — alarm, pomarańczowy — uwaga). Przycisk ✕ chowa pasek; wraca przy nowym zgłoszeniu albo zmianie z „uwagi” na „alarm”. Alert zostaje w dzwonku.
- **Progi temperatur** (Zaplecze → Centrum alertów): tabela wszystkich czujników — obecna temperatura, próg „Uwaga” i „Alarm”, „Resetuj do domyślnych” i „Zapisz”. Domyślne progi wg rodzaju czujnika; własne w `config/temperature-thresholds.json`. Przekroczenie progu → alarm w pasku, dzwonku i Centrum alertów (wcześniej stały próg 78/85 °C tylko dla procesora).
- **Progi obciążenia CPU i RAM** (domyślnie 70/90 % i 80/95 %, `config/load-thresholds.json`) — kolor kafelków CPU i RAM w nagłówku, bez paska alarmowego. Kafelek TEMP usunięty z nagłówka.
- **Temperatury:** kafelek procesora bierze ogólną temperaturę CPU (Intel „Package id”, AMD „Tctl”), a nie pierwszy znaleziony czujnik (płyta główna). Statystyki Live mają kafelek „Temperatury” ze wszystkimi czujnikami; kolory wg progów.
- **Top:** naprawiona tabela procesów (kolumny czytane wg nagłówka `top`, nie wg stałych pozycji); kolory ramek zależne od motywu — czytelne w trybie dziennym.
- **Ikony Lucide zamiast emoji** w całym interfejsie Strony Głównej i Zaplecza (menu, tytuły, przyciski, nagłówki kafelków). Menu Zaplecza: „Helper & System” → **Ustawienia ogólne**, „Homepage” → **Strony i sekcje**; nazwy wyrównane do lewej.
- **Tryb dzień / noc w Zapleczu** — przełącznik w menu Zaplecza, tryb wspólny ze Stroną Główną. Wygląd Zaplecza zapisywany osobno dla dnia i nocy (`config/admin-theme.json`: `{ themes: { d, n } }`; dotychczasowy wygląd staje się nocnym). Jasny wygląd startowy dnia w `admin.css`; edytor „Wygląd Zaplecza” ma na górze wybór trybu.
- Naprawione: przyciski „Pauza” / „Odśwież” w panelu Top na Stronie Głównej nie miały stylu.

---

## v0.1.6.4 — 2026-10-12

- **Zaplecze → Homepage zna strony:** na górze wybór strony; sekcje i linki tej strony, ich kolejność strzałkami, dodawanie sekcji na wybraną stronę.
- **„Przenieś na stronę…”** przy każdej sekcji — przenosi sekcję z linkami na inną stronę (na jej koniec).

---

## v0.1.6.3 — 2026-10-12

Strony w menu i ikony zamiast emoji.

- **Strony:** w menu na górze Home i dodane strony. „+ Dodaj stronę” pyta tylko o nazwę, strona od razu pojawia się w menu. Sekcje są nagłówkami grup kafelków na stronie.
- **Home** można przemianować; nie można go usunąć. Usunięcie innej strony nie kasuje kafelków — jej sekcje przechodzą na Home. Obecne sekcje trafiają automatycznie na Home.
- **Stałe strony serwera** pod kreską: Status serwera, Top (procesy), Narzędzia (test portów), Alerty — wcześniej wszystko było na jednym widoku.
- **Przyciski menu w stylu „lizak”** (jak w Kiosku): okrągła główka z ikoną i patyczek z nazwą.
- **Ikony Lucide** (licencja ISC) zamiast emoji w menu, przy dzwonku i ⚙️.
- Okno „Strona i sekcje” (przycisk na dole i w menu ⚙️): nazwa strony, kolejność stron, usuwanie, sekcje tej strony.
- Edycja i usuwanie kafelka bez odblokowania najpierw pyta o PIN.
- Sekcje dodane w Zapleczu (zakładka Homepage) trafiają na Home.

---

## v0.1.6.2 — 2026-10-12

Nowa ikona i uporządkowane menu Strony Głównej.

- **Ikona IF-startpage** (dom z kafelkami w kolorach Idea Forge): logo w nagłówku, favicon, ikona na telefonie. Źródło: `www/images/if-startpage.svg`.
- **Menu na dole paska bocznego:** zamiast pięciu ikon bez podpisów — przełącznik ☀️/🌙 i jeden przycisk ⚙️ z rozwijanym menu z podpisami: Wygląd (na żywo), Sekcje i kafelki, Zaplecze, Zablokuj/Odblokuj edycję.
- **Dzwonek alertów** przeniesiony do nagłówka, obok wyszukiwarki.
- **Stopka** „created by Idea Forge” pod menu.
- **Przyciski „+ Dodaj sekcję” i „+ Dodaj link”** zawsze na samym dole widoku (przyklejone do dołu przy przewijaniu). Bez odblokowanej edycji najpierw pytają o PIN.
- Podpowiedź na pustej stronie wskazuje przycisk „+ Dodaj sekcję”.
- Naprawione: manifest aplikacji odsyłał do nieistniejącego pliku `logo-512.png`.

---

## v0.1.6.1 — 2026-10-12

Tryb dzień / noc na Stronie Głównej.

- **Przełącznik ☀️/🌙** na dole paska bocznego (ikona z projektu theme-toggles, MIT). Wybór zapamiętuje przeglądarka; domyślnie noc.
- **Wygląd w plikach CSS:** zmiany z edytora 🎨 zapisują się do `config/custom-d.css` (dzień) albo `config/custom-n.css` (noc). Wygląd startowy zostaje w `styles.css`.
- **Wybór trybu na górze edytora** — edytor wie, który plik zmienia; „Zapisz wygląd” zapisuje plik wybranego trybu, „Wygląd startowy trybu” go usuwa.
- **Wygląd startowy dnia i nocy** w `custom-defaults/custom-d.css` i `custom-n.css` — dopracowane kolory, niższe kafelki, spokojniejsze ramki.
- Nowe kontrolki: kolor tekstu, kolor tekstu pomocniczego, tekst na przyciskach w kolorze akcentu.
- **Naprawione:** „Anuluj” w edytorze strony zostawiał niezapisane zmiany na ekranie do przeładowania.
- Zgodność: dotychczasowy zapis wyglądu (`theme.json`) działa w trybie noc do pierwszego zapisu nocy, potem zostaje jako `theme.json.old`.

---

## v0.1.6 — 2026-10-12

Wygląd startowy i naprawiony edytor wyglądu Zaplecza.

- **Naprawione:** dotknięcie dowolnej kontrolki w edytorze „Wygląd Zaplecza” zmieniało wygląd całego Zaplecza (np. panele robiły się białe). Formularz czyta teraz aktualne wartości z CSS, a zapisuje tylko to, co zmieniono.
- **Naprawione:** ustawienia przycisków (kolory, najechanie, ramka, poświata) działały tylko na podglądzie — teraz zmieniają prawdziwe przyciski Zaplecza.
- **Naprawione:** „Przywróć domyślne” nie cofało zmian do czasu przeładowania strony; kolor ramki przycisków był zawsze czarny; nie dało się ustawić wartości 0 (np. bez zaokrąglenia, bez poświaty).
- **Naprawione:** przy każdym zapisie wygląd z wgraną tapetą zapisywał cały obraz w pliku ustawień.
- **Naprawione:** wgrane logo i tapety znikały po aktualizacji obrazu kontenera — teraz trafiają do wolumenu z konfiguracją (`config/uploads`).
- Nowy przycisk **„Cofnij zmiany”** w edytorze wyglądu Zaplecza.
- **Wygląd startowy Zaplecza:** ciemne panele, spokojne przyciski menu (aktywny bez jaskrawego wypełnienia), wyraźny przycisk główny, czytelny przycisk ostrzegawczy, bez pustego pasa pod tytułem.
- **Wygląd startowy strony:** lżejszy pasek boczny, wyraźny przycisk główny, podpowiedź na pustej stronie, jak dodać pierwsze kafelki.
- Zakładka Helper na świeżej instalacji podpowiada nazwę serwera, adres API i host zamiast pustych pól.
- Serwer sprawdza ustawienia wyglądu Zaplecza przed zapisem (tylko znane pola, bez znaków spoza wartości CSS).

---

## v0.1.5 — 2026-10-12

Porządki i bezpieczeństwo po audycie.

- **PIN wymagany** do edycji kafelków i sekcji, logów kontenerów i sprawdzania portów (wcześniej działały bez PIN-u).
- **Blokada zgadywania PIN-u:** po 5 błędnych próbach blokada na minutę, kolejne serie coraz dłużej (maks. 15 min). Porównanie PIN-u odporne na pomiar czasu.
- **Bez otwartego CORS:** obce strony otwarte w przeglądarce nie mogą wywoływać API serwera.
- Domyślny PIN ujednolicony z przykładem w `compose.yaml` (`1234`); nowy PIN musi mieć min. 4 znaki.
- Aktualizacje: walidacja nazwy stosu przed zapisem `compose.yaml`; wykluczenia i wyjątki nazw konfigurowane zmiennymi `DOCKER_VERSION_EXCLUDE` i `DOCKER_STACK_OVERRIDES` zamiast wpisanych na sztywno.
- Zakładka pakietów apt uczciwie informuje, że kontener nie widzi pakietów serwera, i odsyła do Cockpit.
- Usunięte martwe pliki (`mods/alerts/alerts.js`, `alerts.css`) i odwołania do nieistniejącego `storm-alert` w Kiosku.
- Nazwy „MyHome” i „Homelab NAS” w interfejsie zastąpione nazwą IF-startpage.
- `compose.yaml` na pełnych ścieżkach z `{user}`, zgodnie z README; przypięta wersja obrazu `docker:27-cli`.
- Dodany `THIRD-PARTY.md` (ikony z projektu dashboard-icons) i sekcja Podziękowania w README.

---

## v0.1.4 — 2026-09-18

Pierwsza publiczna wersja IF-startpage: samodzielna strona startowa serwera domowego, działająca w kontenerze Docker.

- **Strona Główna:** kafelki linków w sekcjach, motyw dzień/noc, chowany pasek boczny, widżet CPU/RAM/temperatury w nagłówku.
- **Zaplecze (chronione PIN-em):** Centrum Alertów, Diagnostyka Serwera (Top), Statystyki Live, Aktualizacje kontenerów, Helper & System, edytor wyglądu.
- **Kiosk statusu serwera:** Status serwera, Live (zużycie per kontener), Status kontenerów, Radio.
- **Obraz kontenera** budowany automatycznie przez GitHub Actions i publikowany w `ghcr.io/if-faber/if-startpage`.
- Konfiguracja użytkownika (kafelki, wygląd, PIN) trzymana wyłącznie w zamontowanym wolumenie, nigdy w repo ani w obrazie.
