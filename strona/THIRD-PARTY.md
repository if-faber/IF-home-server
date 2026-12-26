# Materiały osób trzecich

## Ikony usług — `www/icons/`

Ikony usług (np. Immich, Home Assistant, Jellyfin) pochodzą z projektu
[dashboard-icons](https://github.com/homarr-labs/dashboard-icons)
(homarr-labs, wcześniej walkxcode), udostępnianego na licencji Apache 2.0.

Logotypy są znakami towarowymi swoich właścicieli i służą wyłącznie do
oznaczenia kafelków prowadzących do tych usług.

## Przełącznik dzień / noc

Ikona przełącznika trybu (wariant „classic”) pochodzi z projektu
[theme-toggles](https://toggles.dev) (Alfie Jones), licencja MIT.

## Ikony interfejsu

Ikony menu i przycisków (`www/ui-icons.js`) oraz pełny zestaw ikon Lucide dla stron
i linków (`www/lucide-sprite.svg`, z paczki `lucide-static` 1.56.0) pochodzą z projektu
[Lucide](https://lucide.dev), licencja ISC (treść: `www/lucide-LICENSE.txt` i nagłówek
`www/ui-icons.js`).

## Biblioteki

- [Express](https://expressjs.com/) — licencja MIT.
- [yaml](https://eemeli.org/yaml/) (Eemeli Aro) — licencja ISC. Instalator aplikacji: czytanie i zmiana compose z zachowaniem komentarzy.
- [CodeMirror 6](https://codemirror.net) (Marijn Haverbeke i współautorzy) — licencja MIT (treść: `www/mods/pliki/edytor/LICENSE-codemirror.txt`).
  Edytor tekstu w IF-Plikach.
- [Plyr](https://plyr.io) 3.8.5 (Sam Potts i współautorzy) — licencja MIT (treść: `www/mods/pliki/odtwarzacz/LICENSE-plyr.txt`). Odtwarzacz filmów i muzyki w IF-Plikach.
- [File Viewer](https://github.com/flyfish-dev/file-viewer) (flyfishdev) — licencja Apache 2.0 (treść: `viewer/LICENSE-file-viewer.txt`).
  Podgląd plików w IF-Plikach, wersja 3.4.3. Pliki programu bez zmian; usunięta strona pokazowa, przykłady i starsze wersje części CAD, a strona
  wejściowa, `ramka.js` i czytnik EPUB są nasze. Licencje jego składników: `/viewer/THIRD_PARTY_LICENSES.assets.json` w działającej stronie.
  Podgląd rysunków DWG używa LibreDWG (licencja GPL-3.0); licencja i kod źródłowy są obok programu, w `/viewer/wasm/cad/`.
- Obraz bazowy [node](https://hub.docker.com/_/node) oraz CLI z obrazu
  [docker](https://hub.docker.com/_/docker).

Dziękujemy autorom.
