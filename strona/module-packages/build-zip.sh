#!/usr/bin/env bash
# Pakuje moduł z module-packages/<moduł>/ do module-packages/dist/<moduł>.zip (do instalacji w Zaplecze → Moduły → Instalator).
# Użycie: ./build-zip.sh kiosk
set -euo pipefail

name="${1:?Podaj nazwę modułu, np. kiosk}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ -f "$here/$name/install.txt" ]] || { echo "Brak $name/install.txt" >&2; exit 1; }
mkdir -p "$here/dist"
out="$here/dist/$name.zip"
rm -f "$out"
cd "$here"
zip -X -r -D -q "$out" "$name"
echo "Zapisano: $out"
