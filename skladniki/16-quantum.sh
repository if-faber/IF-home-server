# shellcheck shell=bash disable=SC2034  # NAZWA i WERSJA czyta if-server.sh
# Składnik: FileBrowser Quantum — stos „quantum” w Dockge (v0.7.6, Darek 10.12.2026:
# główne aplikacje paczki to strona startowa ze wszystkimi dodatkami, Dockge i Quantum).
#
# Instalacja fabryczna, jak na iflab 9.12.2026 (dziennik 2026-12-09-filebrowser-quantum.md):
#   - obraz 2.2.1-beta (Darek 25.12.2026: od 2.2 Quantum ma wejście na podgląd dokumentów), port 5002 (pula Administracja & Narzędzia 5000–5099),
#   - data/config.yaml = fabryczny plik z obrazu, bez zmian,
#   - fabryczne źródło /srv = pusty folder app-data/quantum/files (Quantum nie widzi danych serwera).
# Folder Home, dyski i udziały ustawia potem strona: Zaplecze → Konfiguracje → Quantum.
# Stos, który już jest, zostaje bez zmian (mógł być zmieniony w Zapleczu albo w Dockge).
NAZWA="FileBrowser Quantum"
WERSJA=1

QUANTUM_OBRAZ="gtstef/filebrowser:2.2.1-beta"

# Komunikat w Zaplecze → Powiadomienia → Administracyjne (Darek 10.12.2026): dane pierwszego logowania, na czerwono
# jako ważne. Quantum przy pierwszym starcie losuje hasło admina i wypisuje je raz w logach, np.:
#   Generated initial admin password for user "admin" (set auth.methods.password.adminPassword …): słowo-xxxxx-xx
# Zaraz po starcie linia na pewno tam jest; później może zniknąć (np. po przebudowie kontenera).
# Plik komunikatu ma prawa 600 — X przy komunikacie w Zapleczu go usuwa.
quantum_komunikat() {
    local folder="${USER_HOME}/docker/app-data/if-startpage/config/komunikaty"
    local plik="${folder}/quantum-instalacja.json"
    local linia="" login="" haslo="" i
    for i in $(seq 1 30); do
        linia="$(docker logs quantum 2>&1 | grep 'initial admin password for user' | tail -n1 || true)"
        [ -n "$linia" ] && break
        sleep 2
    done
    login="$(printf '%s\n' "$linia" | sed -n 's/.*initial admin password for user "\([A-Za-z0-9._-]*\)".*/\1/p')"
    haslo="$(printf '%s\n' "$linia" | sed -n 's/.*: \([A-Za-z0-9._-]*\)[[:space:]]*$/\1/p')"
    mkdir -p "$folder"
    if [ -n "$login" ] && [ -n "$haslo" ]; then
        printf '{ "kod": "quantum_installed", "zmienne": { "login": "%s", "password": "%s", "port": "5002" }, "wazne": true, "czas": "%s" }\n' \
            "$login" "$haslo" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$plik"
        info "$(t 'Dane pierwszego logowania do Quantum: Zaplecze → Powiadomienia → Administracyjne')"
    else
        # Hasła nie ma w logach (np. Quantum miał już konto admina) — komunikat bez hasła.
        printf '{ "kod": "quantum_installed_nopass", "zmienne": { "port": "5002" }, "wazne": true, "czas": "%s" }\n' \
            "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$plik"
        warn "$(t 'Nie znalazłem hasła pierwszego logowania w logach Quantum')"
    fi
    chown "${TARGET_USER}:${TARGET_USER}" "$folder" "$plik"
    chmod 600 "$plik"
}

sprawdz() {
    [ -f "$USER_HOME/docker/app/quantum/compose.yaml" ] || return 1
    [ "$(docker inspect -f '{{.State.Running}}' quantum 2>/dev/null)" = "true" ] \
        || printf '%s\n' "$(t 'działający kontener quantum')"
}

zainstaluj() {
    local stos="${USER_HOME}/docker/app/quantum"
    local dane="${USER_HOME}/docker/app-data/quantum"
    local compose="${stos}/compose.yaml"
    local uid gid nowy=""
    uid="$(id -u "$TARGET_USER")"
    gid="$(id -g "$TARGET_USER")"

    mkdir -p "$stos" "${dane}/data" "${dane}/files"

    if [ ! -f "$compose" ]; then
        # Fabryczny config.yaml z obrazu — musi być przed startem (inaczej Docker zrobi w jego miejscu folder).
        if [ ! -s "${dane}/data/config.yaml" ]; then
            pobierz_obraz "$QUANTUM_OBRAZ"
            docker run --rm --entrypoint cat "$QUANTUM_OBRAZ" /home/filebrowser/data/config.yaml \
                > "${dane}/data/config.yaml"
        fi
        printf '%s\n' \
            '# FileBrowser Quantum — instalacja fabryczna (if-server). Folder Home, dyski i udziały:' \
            '# Zaplecze → Konfiguracje → Quantum. Hasło admina: Zaplecze → Powiadomienia → Administracyjne.' \
            'services:' \
            '  quantum:' \
            "    image: ${QUANTUM_OBRAZ}" \
            '    container_name: quantum' \
            '    restart: unless-stopped' \
            "    user: \"${uid}:${gid}\"" \
            '    ports:' \
            '      - 5002:80' \
            '    volumes:' \
            "      - ${dane}/data:/home/filebrowser/data" \
            "      - ${dane}/files:/srv" \
            '    environment:' \
            "      TZ: $(cat /etc/timezone 2>/dev/null || echo Europe/Warsaw)" \
            'networks: {}' \
            > "$compose"
        nowy=1
        info "$(t 'Utworzono compose.yaml dla Quantum')"
    else
        info "$(t 'compose.yaml dla Quantum już jest — zostawiam bez zmian')"
    fi

    chown -R "${TARGET_USER}:${TARGET_USER}" "${USER_HOME}/docker/app/quantum" "$dane"
    pobierz_obrazy "$compose"
    run "$(t 'Uruchomienie Quantum')" docker compose -f "$compose" up -d
    info "$(t 'Quantum: http://<adres-serwera>:5002')"
    # Komunikat tylko przy pierwszej instalacji — stos, który już był, ma swoje konto admina.
    [ -z "$nowy" ] || quantum_komunikat
}
