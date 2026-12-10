#!/usr/bin/env bash
# Pakuje moduł z <moduł>/ do paczki/<moduł>.zip (do instalacji w IF-startpage: Zaplecze → Moduły → Instalator).
# Packs <module>/ into paczki/<module>.zip. Usage: ./build-zip.sh kiosk
set -euo pipefail
name="${1:?Podaj nazwę modułu, np. kiosk / give a module name}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ -f "$here/$name/install.txt" ]] || { echo "Brak $name/install.txt" >&2; exit 1; }
out="$here/paczki/$name.zip"
rm -f "$out"
cd "$here"
zip -X -r -D -q "$out" "$name"
echo "Zapisano: $out"
