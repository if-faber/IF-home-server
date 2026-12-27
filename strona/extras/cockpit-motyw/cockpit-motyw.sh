#!/usr/bin/env bash
# Wygląd Cockpita jak na stronie startowej (paleta Graphite / Amber).
#   sudo bash cockpit-motyw.sh zaloz    — zakłada motyw
#   sudo bash cockpit-motyw.sh cofnij   — przywraca oryginalny wygląd
# Oryginalne pliki Debiana zostają obok (*.oryginal), a aktualizacja Cockpita nie nadpisze motywu (dpkg-divert).
set -euo pipefail
cel=/usr/share/cockpit/branding/debian
tu="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ "$(id -u)" -eq 0 ] || { echo "Uruchom przez sudo."; exit 1; }
[ -d "$cel" ] || { echo "Nie ma folderu $cel — czy Cockpit jest zainstalowany?"; exit 1; }
case "${1:-}" in
    zaloz)
        for p in branding.css logo.png; do
            dpkg-divert --local --quiet --rename --divert "$cel/$p.oryginal" --add "$cel/$p"
            install -m 644 "$tu/$p" "$cel/$p"
        done
        echo "Motyw założony. Odśwież Cockpit w przeglądarce (Ctrl+F5)." ;;
    cofnij)
        for p in branding.css logo.png; do
            [ -e "$cel/$p.oryginal" ] || continue
            rm -f "$cel/$p"
            dpkg-divert --local --quiet --rename --remove "$cel/$p"
        done
        echo "Przywrócony oryginalny wygląd Cockpita." ;;
    *) echo "Użycie: sudo bash $0 zaloz | cofnij"; exit 1 ;;
esac
