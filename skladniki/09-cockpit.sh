# shellcheck shell=bash disable=SC2034  # NAZWA i WERSJA czyta if-server.sh
# Składnik: Cockpit i wtyczki (install-myhome.sh, krok „Cockpit i wtyczki”)
#
# Świadomie pominięte (opis w install-myhome.sh): Sensors (tylko Fahrenheity,
# CTOP pokazuje temperatury).
# Identities (45Drives) usunięta 26.12.2026: woła lastb, którego Debian 13 nie ma, więc historia
# logowań nie działa. Konta są w Cockpicie (Konta), hasła Samby w File Sharing i IF-Pliki.
# Na serwerach, które już ją mają, zostaje — instalator jej nie odinstalowuje.
#
# WERSJA 2: wtyczka Docker Compose (RXTX4816/cockpit-compose) — stosy aplikacji w Cockpit (od v0.8.0 zamiast Dockge).
# Gotowy pakiet .deb z GitHuba (Node.js niepotrzebny), konkretna wersja z sumą kontrolną.
# WERSJA 3: wygląd Cockpita jak na stronie startowej (logowanie, menu, Docker Compose). Pliki: strona/extras/cockpit-motyw/.
# WERSJA 4: logo MyHome (IF, dom i serwery) na ekranie logowania.
# Oryginał Debiana zostaje obok (*.oryginal); powrót: cockpit-motyw.sh cofnij.
NAZWA="$(t 'Cockpit i wtyczki')"
WERSJA=4

COCKPIT_COMPOSE_WERSJA="1.0.1"
COCKPIT_COMPOSE_SHA256="1d195ef2204974822f29e5346a55a9811e13f717cb6391a4cdad819821c84a08"

COCKPIT_WYGLAD="/usr/share/cockpit/branding/debian"

# Prawda, gdy Cockpit ma nasz wygląd albo nie ma folderu Debiana, w którym się go zakłada.
cockpit_ma_wyglad() {
    local p
    [ -d "$COCKPIT_WYGLAD" ] || return 0
    for p in branding.css logo.png; do
        cmp -s "$APP_DIR/strona/extras/cockpit-motyw/$p" "$COCKPIT_WYGLAD/$p" || return 1
    done
}

sprawdz() {
    local p
    pakiet_jest cockpit || return 1
    brak_pakietow udisks2-lvm2 udisks2-btrfs cockpit-sosreport \
        cockpit-navigator cockpit-file-sharing dockermanager cockpit-compose
    for p in explorer ctop; do
        [ -d "/usr/share/cockpit/$p" ] || printf '%s\n' "$(t 'wtyczka %s' "$p")"
    done
    cockpit_ma_wyglad || printf '%s\n' "$(t 'wygląd Cockpita (motyw MyHome)')"
}

# Pobiera pakiet wtyczki Docker Compose, sprawdza sumę kontrolną i dopiero wtedy instaluje.
zainstaluj_cockpit_compose() {
    local plik="cockpit-compose_${COCKPIT_COMPOSE_WERSJA}-1_all.deb" katalog rc=0
    katalog="$(mktemp -d)"
    chmod 755 "$katalog"   # apt czyta pakiet jako użytkownik _apt
    {
        run "$(t 'Wtyczka: Docker Compose — pobieranie')" curl -fsSL --retry 3 -o "$katalog/$plik" \
            "https://github.com/RXTX4816/cockpit-compose/releases/download/v${COCKPIT_COMPOSE_WERSJA}/$plik" \
        && run_sh "$(t 'Wtyczka: Docker Compose — suma kontrolna')" \
            "echo '$COCKPIT_COMPOSE_SHA256  $katalog/$plik' | sha256sum -c -" \
        && run "$(t 'Wtyczka: Docker Compose')" apt-get install -y "$katalog/$plik"
    } || rc=1
    rm -rf "$katalog"
    return "$rc"
}

zainstaluj() {
    run "$(t 'Instalacja Cockpit')" apt-get install -y cockpit
    run "$(t 'Włączenie cockpit.socket')" systemctl enable --now cockpit.socket

    # Bez tych modułów strona „Pamięć masowa” pokazuje czerwone „Ups!” (test 11.10.2026).
    run "$(t 'Moduły dysków dla Cockpit (LVM, Btrfs)')" apt-get install -y udisks2-lvm2 udisks2-btrfs
    run "$(t 'Oficjalny dodatek: diagnostyka (sosreport)')" apt-get install -y cockpit-sosreport

    # Wtyczki 45Drives — skrypt z internetu dodaje ich repozytorium (opis w README).
    run_sh "$(t 'Repozytorium 45Drives')" "curl -sSL https://repo.45drives.com/setup | bash"
    run "$(t 'Aktualizacja listy pakietów')" apt-get update
    run "$(t 'Wtyczki 45Drives')" apt-get install -y cockpit-navigator cockpit-file-sharing

    rm -rf /usr/share/cockpit/explorer
    run "$(t 'Wtyczka: Explorer')" git clone --depth 1 https://github.com/ismetozalp/explorer.git /usr/share/cockpit/explorer

    echo "deb [trusted=yes arch=all] https://chrisjbawden.github.io/cockpit-dockermanager stable main" \
        > /etc/apt/sources.list.d/cockpit-dockermanager.list
    run "$(t 'Aktualizacja listy pakietów')" apt-get update
    run "$(t 'Wtyczka: Docker Manager')" apt-get install -y dockermanager

    zainstaluj_cockpit_compose

    rm -rf /usr/share/cockpit/ctop
    run "$(t 'Wtyczka: CTOP')" git clone --depth 1 https://github.com/ismetozalp/ctop.git /usr/share/cockpit/ctop

    find /usr/share/cockpit/ -type d -name ".git" -exec rm -rf {} +
    chmod -R 755 /usr/share/cockpit/

    if ! cockpit_ma_wyglad; then
        run "$(t 'Wygląd Cockpita: motyw MyHome')" bash "$APP_DIR/strona/extras/cockpit-motyw/cockpit-motyw.sh" zaloz
    fi

    run "$(t 'Restart Cockpit')" systemctl restart cockpit
}
