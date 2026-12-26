# shellcheck shell=bash disable=SC2034  # NAZWA i WERSJA czyta if-server.sh
# Składnik: Instalator aplikacji — zadanie if-aplikacje, które zakłada aplikację przygotowaną na stronie.
#
# Strona (Zaplecze → Aplikacje → Instalator) dostosowuje compose i zostawia „karteczkę”
# aplikacje-zlecenie.json w swoim folderze config; if-aplikacje.path ją zauważa i uruchamia
# if-aplikacje.service (foldery z prawami użytkownika, sprawdzenie compose, pobranie i start). Pliki: strona/extras/aplikacje/.
NAZWA="$(t 'Instalator aplikacji')"
# WERSJA 2: if-udzialy.timer — udziały sieciowe, które nie podłączyły się przy starcie serwera, podłączają się same.
# WERSJA 3: aplikacja z Instalatora sama się pobiera i uruchamia (v0.8.0, bez Dockge).
WERSJA=3

sprawdz() {
    local brak
    brak="$(
        brak_pakietow python3
        [ -x /usr/local/bin/if-aplikacje ] || printf '%s\n' "$(t 'skrypt if-aplikacje')"
        [ "$(systemctl is-enabled if-aplikacje.path 2>/dev/null)" = "enabled" ] || printf '%s\n' "$(t 'zadanie if-aplikacje.path')"
        [ "$(systemctl is-enabled if-udzialy.timer 2>/dev/null)" = "enabled" ] || printf '%s\n' "$(t 'zadanie if-udzialy.timer')"
    )"
    [ "$(printf '%s\n' "$brak" | grep -c .)" -lt 3 ] || return 1
    if [ -x /usr/local/bin/if-aplikacje ] \
        && ! cmp -s "$APP_DIR/strona/extras/aplikacje/if-aplikacje" /usr/local/bin/if-aplikacje; then
        brak="${brak:+$brak
}$(t 'nowa wersja zadania %s' if-aplikacje)"
    fi
    [ -z "$brak" ] || printf '%s\n' "$brak"
}

zainstaluj() {
    local src="$APP_DIR/strona/extras/aplikacje"
    local plik

    run "$(t 'Python (dla Instalatora aplikacji)')" apt-get install -y python3
    install -m 755 "$src/if-aplikacje" /usr/local/bin/if-aplikacje
    for plik in if-aplikacje.service if-aplikacje.path if-udzialy.service if-udzialy.timer; do
        if [ ! -f "/etc/systemd/system/$plik" ]; then
            sed "s#/home/{user}/#${USER_HOME}/#" "$src/$plik" > "/etc/systemd/system/$plik"
            chmod 644 "/etc/systemd/system/$plik"
        else
            # Mógł być poprawiony ręcznie (np. folder wersji testowej) — nie nadpisujemy.
            info "$(t '%s już jest — zostawiam bez zmian' "$plik")"
        fi
    done

    # Usługa sprzed v0.8.0 ma domyślny limit (5 uruchomień na 10 s); po jego przekroczeniu systemd przestaje
    # odbierać zlecenia ze strony (iflab 26.12.2026). Dopisujemy sam limit, reszta pliku bez zmian.
    if ! grep -q '^StartLimitBurst=' /etc/systemd/system/if-aplikacje.service; then
        sed -i '/^\[Unit\]/a StartLimitIntervalSec=10\nStartLimitBurst=30' /etc/systemd/system/if-aplikacje.service
    fi

    run "$(t 'Przeładowanie systemd')" systemctl daemon-reload
    run "$(t 'Instalator aplikacji: czekanie na zlecenia ze strony (if-aplikacje.path)')" systemctl enable --now if-aplikacje.path
    run "$(t 'Udziały sieciowe: podłączanie po starcie serwera (if-udzialy.timer)')" systemctl enable --now if-udzialy.timer
    info "$(t 'Instalator: strona startowa → Zaplecze → Aplikacje → Instalator')"
}
