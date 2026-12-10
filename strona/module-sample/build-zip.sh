#!/usr/bin/env bash
# Pakuje paczkę-wzór modułu (my_module/) do strona/www/downloads/if-module-sample.zip.
# Uruchamiać po każdej zmianie w my_module/ — ZIP trafia do obrazu strony razem z www/.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out_dir="$here/../www/downloads"
out="$out_dir/if-module-sample.zip"

mkdir -p "$out_dir"
rm -f "$out"
cd "$here"
# -X bez dodatkowych atrybutów, -r cały folder, -D bez osobnych wpisów katalogów — puste foldery trzyma index.html.
zip -X -r -D -q "$out" my_module
echo "Zapisano: $out"
