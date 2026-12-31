# IF-home-server

**Polski** · [English](README.md)

Domowy serwer na Debianie 13 dla osób nietechnicznych: **program serwera `if-server`
i strona startowa IF-startpage — jedna całość, instalowana razem i poprawnie.**
Część pakietu **IdeaForge**.

**Główne aplikacje instalowane w paczce:** strona startowa IF-startpage ze wszystkimi dodatkami,
w tym IF-Pliki (pliki serwera w przeglądarce, z podglądem). Od 0.8.0 paczka nie instaluje Dockge ani FileBrowser Quantum;
tam, gdzie już działają, `if-server` ich nie usuwa. Stosami aplikacji zarządza się w Cockpit (Docker Compose).

- `if-server` — program, który zostaje na serwerze (`sudo if-server`): instaluje, uzupełnia
  i aktualizuje wszystkie składniki (podobnie jak KIAUH dla Klippera).
- [`strona/`](strona/) — strona startowa serwera w przeglądarce (`http://<adres-serwera>`),
  z Zapleczem (PIN), stanem serwera, alertami i powiadomieniami, aktualizacjami, Instalatorem aplikacji,
  kopią zapasową, Konfiguracjami (IF-Pliki, Samba i sieć lokalna) i modułami włączanymi na kaflach
  (Kiosk, Tester portów, Tłumacz, Szybkie notatki).

**Języki:** program `if-server` mówi po polsku albo po angielsku (wybór na pierwszym ekranie).
Od 0.6 strona startowa i Zaplecze też są po polsku albo po angielsku (Zaplecze → Ustawienia
ogólne → Język / Language); inne języki dodasz w module Tłumacz, bez programowania. Data, godzina,
liczby i °C / °F — według Ustawień ogólnych → Formaty i jednostki.

**Wersje (od 0.3.0):** druga cyfra jest wspólna dla serwera i strony (0.3, 0.4…). Drobne
poprawki mają trzecią cyfrę (v0.4.1, v0.4.2…); stronę aktualizuje Upgrade albo przycisk
„Aktualizuj” w Zapleczu → Aplikacje.

## Funkcje

- **Stan serwera** — każdy składnik: jest / niepełny (czego brakuje) / brak.
- **Upgrade** — instaluje nowe składniki, uzupełnia niepełne, aktualizuje te, których
  przepis się zmienił. Na czystym Debianie to pełna instalacja.
- **Aktualizacja programu** — przy starcie sprawdza nowszą wersję, pokazuje „Co nowego”,
  pyta: aktualizuj / zostań na obecnej.
- **Rozpoznanie istniejącej instalacji** — serwer postawiony starym skryptem
  (`install-myhome.sh`) jest rozpoznawany bez instalowania czegokolwiek od nowa.
- **Kopia zapasowa i przywracanie** — według ustawień ze strony startowej (dysk, jak często,
  ile kopii); kolejne kopie zajmują tylko zmiany; przywracanie wszystkich aplikacji albo jednej.
  Od 0.7.11 także pliki osobiste (`~/pliki`) oraz nazwy dysków i udziałów.
  Od 0.7.12 sprawdza wolne miejsce przed kopią i w trakcie, ma przyciski „Przerwij kopię” i „Wyczyść”, a plików z udziałów
  sieciowych nie kopiuje. **Ważne:** nowa pełna kopia usuwa wcześniejsze kopie pojedynczych aplikacji; potrzebną pobierz w inne miejsce.
- **IF-Pliki i użytkownicy** (od 0.7.12, włączane w Zaplecze → Konfiguracje → IF-Pliki) — pliki serwera na stronie startowej: podgląd dokumentów, filmy i muzyka,
  edytor tekstu, kopiowanie, przenoszenie, kosz i udostępnianie folderu w domu (Samba). Od 0.8.5: wgrywanie plików i folderów, szukanie, rozmiary i duplikaty,
  drukowanie, dziennik aktywności z eksportem, zasady dostępu do folderów i plików, podgląd po polsku; superadmin zmienia pliki na dyskach serwera. Domownik loguje się kontem Samby; administrator zatwierdza konto i wybiera, które foldery ono widzi.
- **Narzędzia** (od 0.8.9, `/narzedzia`) — biblioteka promptów, galeria obrazków i nowa prezentacja; IF-Pliki od 0.8.9 pokazują też miniaturki modeli `.stl`.
- **Proxy** (od 0.8.5, moduł włączany w Zapleczu → Moduły) — aplikacje pod nazwą zamiast numerów, przez Guarda na osobnym urządzeniu.
- **Tablica widżetów** — zegar, pogoda, kursy, radio i radar; od 0.8.6 ołówek na kaflu otwiera ustawienia, a „Własny widżet” przyjmuje kod ze strony internetowej i uruchamia go w zamkniętej ramce.
- **Aplikacje** — Instalator (compose z repozytorium aplikacji dopasowany do serwera: dane
  w `app-data`, stała wersja, wolne porty; od 0.8.0 sam pobiera i uruchamia aplikację) i aktualizacje jednym przyciskiem: kopia, nowa wersja,
  sprawdzenie, a przy błędzie powrót do poprzedniej wersji razem z danymi.
- **Konfiguracje** (od 0.7.4) — IF-Pliki: foldery, użytkownicy i udostępnianie; Samba i sieć lokalna: konta i udziały Samby
  tego serwera, urządzenia w sieci, Krąg domowych serwerów i udziały sieciowe z nich (Podłącz / Odłącz; po restarcie wracają same).
- **Powiadomienia** (od 0.7.5) — samolocik obok dzwonka z liczbą powiadomień; w Zapleczu zakładki
  Poczta i Administracyjne (nowe udziały Samby, komunikaty serwera), licznik z resetem ręcznym albo automatycznym.
  Od 0.7.11 ostrzeżenia o odłączonych dyskach i udziałach.
- **Serwer zawsze pod ręką** — serwer nie zasypia, a od 0.7.10 nie zasypia też karta Wi-Fi
  (gdy serwer łączy się przez Wi-Fi, Stan serwera radzi kabel: szybszy i pewniejszy).
- **Hasło konta root** — opcjonalnie, na tryb awaryjny (przy instalacji Debiana
  hasło roota zostawiamy puste — Debian sam daje wtedy `sudo`).

## Instalowane aplikacje (składniki)

| Składnik | Co zawiera |
|---|---|
| Podstawy systemu | sudo, curl, git, lsb-release |
| Cichy start | wyciszony rozruch (GRUB) i logi jądra |
| Pakiety systemowe | SSH, avahi (`.local`), smartmontools, lm-sensors, sysstat, htop, cifs-utils, nfs-common, Node.js, Python (pip, venv) |
| Druk i skanowanie | CUPS (serwer albo klient), sane-utils |
| Docker | Docker z oficjalnego repozytorium, Docker Compose |
| Katalogi serwera | `~/docker/app`, `~/docker/app-data` i foldery robocze |
| Samba | udostępnianie plików w sieci domowej; smbclient i cifs-utils (udziały z innych urządzeń) |
| Cockpit i wtyczki | panel serwera (port 9090), moduły dysków, sosreport, 45Drives (Navigator, File Sharing), Explorer, Docker Manager, Docker Compose (od 0.7.13), CTOP |
| Wykresy w Cockpit | PCP — historia obciążenia |
| Wyłączenie zbędnych usług | colord, nfs-blkmap |
| Narzędzia dla IF-startpage | ShellCheck, lista aktualizacji Debiana dla strony startowej (codziennie i od razu po każdej aktualizacji) |
| Kopia zapasowa | zadanie `if-backup`: kopie i przywracanie według ustawień ze strony (Zaplecze → Kopia zapasowa), harmonogram |
| Instalator aplikacji | zadanie `if-aplikacje`: zakłada aplikację przygotowaną na stronie (Zaplecze → Aplikacje → Instalator) — foldery z prawami użytkownika, sprawdzenie compose, pobranie i uruchomienie; udziały Samby i udziały sieciowe z Konfiguracji |
| IF-startpage (strona startowa) | panel serwera w przeglądarce (`http://<adres-serwera>`), stos `if-startpage` (`~/docker/app/if-startpage`); przy Upgrade aktualizuje stronę starszą niż wydana z serwerem |

Wtyczki 45Drives i Docker Manager pochodzą spoza repozytoriów Debiana (45Drives — skrypt
`curl | bash` z uprawnieniami roota, Docker Manager — repozytorium bez sprawdzania podpisu).
Wtyczka Docker Compose ([cockpit-compose](https://github.com/RXTX4816/cockpit-compose), AGPL-3.0) to pakiet z GitHuba autora
w stałej wersji, ze sprawdzeniem sumy kontrolnej. Zarządza w Cockpit stosami z `~/docker/app`.

## Instalacja

Debian 13 (netinst) z „SSH server”, hasło roota puste, najlepiej na kablu sieciowym. Potem:

```sh
sudo apt install -y git
sudo git clone https://github.com/if-faber/IF-home-server.git /opt/if-home-server
sudo /opt/if-home-server/if-server.sh
```

Pierwszy ekran pyta o język (English / Polski). W menu: **Upgrade** — program zapyta m.in. o hasło do udostępniania plików i PIN do strony
startowej. Później wystarczy `sudo if-server` — język zostaje zapamiętany.
Zmiana języka: menu → Język / Language. Strona startowa: `http://<adres-serwera>`.

## Testy

| Test | Sprzęt | Wynik |
|---|---|---|
| Czysta instalacja Debiana 13 i Upgrade wszystkich składników | HP t730 Thin Client | 12 z 12, Cockpit i Dockge działają po restarcie |
| Serwer zainstalowany starym skryptem: rozpoznanie i uzupełnienie | HP t730 Thin Client | rozpoznane 10 składników, uzupełnione 2 |
| Rozpoznanie, aktualizacje programu, hasło roota | Fujitsu Esprimo Q920 | bez błędów |
| 0.4: kopia zapasowa (4,5 GB w 45 s) i przywracanie aplikacji | serwer testowy, dysk USB | kopie i przywracanie bez błędów |
| 0.4: Instalator (LubeLogger z compose z GitHuba) | serwer testowy | aplikacja działa po Deploy w Dockge |
| 0.4.1: aktualizacja aplikacji — udana, nieistniejąca wersja, wersja padająca | serwer testowy | powrót do poprzedniej wersji z danymi |
| 0.5.0: czysta instalacja Debiana 13 po angielsku — każde okno i krok | Dell Wyse | 15 z 15, strona startowa i Dockge działają |
| 0.6.0: aktualizacja z 0.5.0 przez `sudo if-server` → Upgrade; strona po angielsku — kopia zapasowa, Instalator aplikacji, °F, Tłumacz | Dell Wyse | zaktualizowane 3 z 3, 15 z 15, wszystko zaliczone |
| 0.7.9: strona w przeglądarce (komputer i telefon) — logowanie PIN-em, instalacja modułów, sortowanie, widżety | serwer testowy | bez błędów |
| 0.7.9: czysta instalacja Debiana 13 i wszystkich składników, z FileBrowser Quantum | Lenovo ThinkCentre | 16 z 16 w dwóch podejściach (raz nie pobrał się obraz; ponowny Upgrade dokończył instalację) |
| 0.8.0: czysta instalacja Debiana 13 i restart; Instalator aplikacji | maszyna wirtualna | 14 z 14, wszystko wstaje po restarcie, aplikacja zainstalowana i uruchomiona |
| 0.8.0: aktualizacja z 0.7.15 (z Dockge) przez „Co nowego” → Upgrade, po angielsku | maszyna wirtualna | zaktualizowane 2 z 2, Dockge i ustawienia strony nietknięte |
| 0.8.6: Upgrade z 0.8.5, widżety po aktualizacji zostają | serwer testowy | Upgrade bez błędów, widżety na miejscu |

## Historia projektu

Do wersji 0.2.5 serwer i strona były osobnymi projektami (strona: repozytorium
[if-startpage](https://github.com/if-faber/if-startpage), ostatnia osobna wersja v0.1.7.2).
Połączone w v0.3.0: drobne niezgodności przy łączeniu dwóch projektów wymagały wiedzy
i terminala — jako jedna całość instalują się poprawnie. Historia zmian strony:
[strona/version-changelog.md](strona/version-changelog.md).

## Licencja

MIT — zobacz [LICENSE](LICENSE).
