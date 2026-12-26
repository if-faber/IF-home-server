# shellcheck shell=bash disable=SC2034  # NAZWA i WERSJA czyta if-server.sh
# Składnik: Docker (install-myhome.sh, krok „Docker”)
#
# WERSJA 2: stałe serwery DNS dla aplikacji w /etc/docker/daemon.json. Bez tego po restarcie
# serwera Docker potrafi uruchomić aplikacje, zanim serwer dostanie adresy DNS od routera —
# aplikacje działają w sieci domowej, ale nie widzą internetu (IF-startpage: „nieznana” wersja).
NAZWA="Docker"
WERSJA=2

DOCKER_DAEMON_JSON=/etc/docker/daemon.json

# Serwery DNS, które serwer dostał od routera (z /etc/resolv.conf), bez adresów lokalnych
# (127.x, ::1) — tych z wnętrza kontenera nie da się użyć. Najwyżej trzy, po jednym w linii.
# Z systemd-resolved (np. gotowe obrazy Debiana) w /etc/resolv.conf jest tylko 127.0.0.53, a prawdziwe
# adresy leżą w /run/systemd/resolve/resolv.conf.
dns_z_routera() {
    local plik adresy
    for plik in /etc/resolv.conf /run/systemd/resolve/resolv.conf; do
        [ -r "$plik" ] || continue
        adresy="$(awk '$1 == "nameserver" && $2 !~ /^127\./ && $2 != "::1" && $2 !~ /%/ { print $2 }' "$plik" | head -n 3)"
        if [ -n "$adresy" ]; then
            printf '%s\n' "$adresy"
            return 0
        fi
    done
}

sprawdz() {
    pakiet_jest docker-ce || return 1
    brak_pakietow docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    grep -qs '"dns"' "$DOCKER_DAEMON_JSON" || printf '%s\n' "$(t 'stałe DNS dla aplikacji (daemon.json)')"
}

# Wpisuje DNS do daemon.json i uruchamia Dockera ponownie. Istniejącego pliku bez DNS
# nie nadpisuje (mogą tam być inne ustawienia) — podaje, co dopisać.
ustaw_dns_dockera() {
    local adresy lista adres
    if grep -qs '"dns"' "$DOCKER_DAEMON_JSON"; then
        info "$(t 'DNS dla aplikacji już jest w %s' "${DOCKER_DAEMON_JSON}")"
        return 0
    fi
    adresy="$(dns_z_routera)"
    if [ -z "$adresy" ]; then
        warn "$(t 'Nie znalazłem serwerów DNS od routera w /etc/resolv.conf — pomijam (aplikacje użyją ustawień Dockera)')"
        return 0
    fi
    lista=""
    while IFS= read -r adres; do
        lista="${lista}\"${adres}\", "
    done <<< "$adresy"
    lista="[${lista%, }]"
    if [ -f "$DOCKER_DAEMON_JSON" ]; then
        warn "$(t '%s już istnieje (inne ustawienia) — nie nadpisuję. Dopisz w nim: "dns": %s' "${DOCKER_DAEMON_JSON}" "${lista}")"
        return 0
    fi
    install -m 0755 -d /etc/docker
    printf '{ "dns": %s }\n' "$lista" > "$DOCKER_DAEMON_JSON"
    chmod 644 "$DOCKER_DAEMON_JSON"
    info "$(t 'DNS dla aplikacji: %s' "${lista}")"
    warn "$(t 'Ponowne uruchomienie Dockera — aplikacje znikną na kilkanaście sekund')"
    run "$(t 'Ponowne uruchomienie Dockera')" systemctl restart docker
}

zainstaluj() {
    run "$(t 'Zależności (ca-certificates, gnupg...)')" apt-get install -y ca-certificates curl gnupg
    install -m 0755 -d /etc/apt/keyrings

    if [ ! -f /etc/apt/keyrings/docker.gpg ]; then
        run_sh "$(t 'Klucz GPG Dockera')" \
            "curl -fsSL https://download.docker.com/linux/debian/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg"
    fi
    chmod a+r /etc/apt/keyrings/docker.gpg

    # shellcheck disable=SC1091  # /etc/os-release jest dopiero na serwerze
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
        > /etc/apt/sources.list.d/docker.list

    run "$(t 'Aktualizacja listy pakietów')" apt-get update
    run "$(t 'Instalacja silnika Docker')" apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

    usermod -aG docker "$TARGET_USER"
    info "$(t "Dodano '%s' do grupy docker" "${TARGET_USER}")"

    ustaw_dns_dockera
}
