#!/bin/sh
# Przy budowaniu obrazu: z File Viewera zostaje sam podgląd, z naszą stroną wejściową. Licencje i kod źródłowy LibreDWG (GPL) zostają.
# $1 — folder z plikami File Viewera, $2 — nasz folder viewer/.
set -eu
cd "$1"
skrypty=$(grep -oE '<script type="module"[^>]*></script>' iframe.html)
[ -n "$skrypty" ] || { echo "Nowy File Viewer ma inną stronę wejściową — sprawdź iframe.html" >&2; exit 1; }
# Strona pokazowa autora, przykłady i pliki dla wyszukiwarek.
rm -rf example sample-previews index.html iframe.html compare.html slideshow-test.html 404.html 50x.html social-preview.png robots.txt \
    sitemap.xml llms.txt github-stars.json _headers _redirects logo.png [0-9A-F]*-*-*-*-*.txt
# Podgląd rysunków CAD jest w kilku wersjach naraz, używana jest jedna.
cad=$(grep -hoE 'wasm/cad/[0-9.]+[0-9]' -r assets | sort -u)
[ -n "$cad" ] || cad="wasm/cad/$(cd wasm/cad && printf '%s\n' * | grep -E '^[0-9.]+$' | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)"
for wersja in wasm/cad/[0-9]*; do
    case " $(echo $cad) " in *" $wersja "*) ;; *) rm -rf "$wersja" ;; esac
done
cat > index.html <<HTML
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>IF-Pliki</title>
    <style>html, body, #app { width: 100%; height: 100%; margin: 0; overflow: hidden; }</style>
    <script src="./napisy-pl.js"></script>
    <script src="./ramka.js"></script>
    $skrypty
  </head>
  <body><div id="app"></div></body>
</html>
HTML
cp "$2/ramka.js" "$2/epub.html" "$2/epub.js" "$2/LICENSE-file-viewer.txt" "$2/napisy-pl.js" .
# Polskie napisy: program bierze własne napisy z ustawień, a ramka nie ma jak mu ich podać — dokładamy to jedno miejsce w jego kodzie.
miejsce='i=pg(e),a=typeof i=='
plik=$(grep -lF "$miejsce" assets/*.js) || { echo "Nowy File Viewer: nie ma miejsca na własne napisy (przygotuj.sh)" >&2; exit 1; }
sed -i 's/i=pg(e),a=typeof i==/i=window.IF_MESSAGES??pg(e),a=typeof i==/' $plik
# Drugi, mały słownik („ui.…”) ma tylko kilka języków na sztywno.
for klucz in $(grep -oE '"ui\.[A-Za-z0-9_.-]+":' "$2/napisy-pl.js" | tr -d '":'); do
    wzor=$(printf '%s' "$klucz" | sed 's/\./\\./g')
    sed -i "s/\(\"$wzor\":{\(\"[a-zA-Z-]*\":\`[^\`]*\`,\)*\"en-US\":\)/\1window.IF_MESSAGES?.[\"$klucz\"]??/" $plik
done
# Nowa nazwa: przeglądarka trzyma pliki „assets” przez rok i inaczej nie zobaczyłaby zmiany.
stara=$(basename "$plik" .js)
grep -rlF "$stara" . | xargs sed -i "s/$stara\\.js/$stara-pl.js/g"
mv "$plik" "assets/$stara-pl.js"
