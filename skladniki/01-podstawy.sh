# shellcheck shell=bash disable=SC2034  # NAZWA i WERSJA czyta if-server.sh
# Składnik: podstawy systemu (install-myhome.sh, krok „sudo, curl, git, lsb-release”)
#
# Każdy składnik ustawia:
#   NAZWA   — nazwa na ekranie
#   WERSJA  — wersja przepisu instalacji (rośnie, gdy zmieniamy, co instalujemy)
# i ma funkcje:
#   sprawdz    — wypisuje brakujące elementy (po jednym w linii; linia „info: ...”
#                to dodatkowa informacja). Kod 1 = składnika nie ma wcale.
#   pytania    — (nieobowiązkowa) pyta o ustawienia przed instalacją i dopisuje
#                je do pliku "$ODPOWIEDZI" jako linie ZMIENNA=wartość (nie na
#                ekran — tam rysują się okna whiptail). Kod różny od 0 = anulowano.
#   zainstaluj — instaluje albo uzupełnia składnik (polecenia przez run/run_sh).
NAZWA="$(t 'Podstawy systemu')"
# WERSJA 2: serwer nigdy sam nie zasypia (uśpienie i hibernacja wyłączone, zamknięcie
# klapy laptopa nic nie robi) — 15.10.2026 testowy serwer zahibernował się w trakcie instalacji.
# WERSJA 3: karta Wi-Fi nie zasypia (oszczędzanie energii wyłączone na stałe) — 24.12.2026 serwer
# MyHome na Wi-Fi gubił połączenia i ładował strony po kilka sekund („Power save: on”).
WERSJA=3

LOGIND_IF=/etc/systemd/logind.conf.d/if-server.conf
WIFI_UDEV=/etc/udev/rules.d/70-if-server-wifi.rules
WIFI_IFUP=/etc/network/if-up.d/if-server-wifi
WIFI_NM=/etc/NetworkManager/conf.d/if-server-wifi.conf

# Karty Wi-Fi w serwerze (nazwy, po jednej w linii); pusto = brak Wi-Fi.
karty_wifi() {
    local k
    for k in /sys/class/net/*/wireless; do
        [ -d "$k" ] && basename "$(dirname "$k")"
    done
}

# Czy któraś karta Wi-Fi ma jeszcze włączone oszczędzanie energii.
wifi_zasypia() {
    local k
    for k in $(karty_wifi); do
        iw dev "$k" get power_save 2>/dev/null | grep -q ': on' && return 0
    done
    return 1
}

# Czy serwer łączy się z siecią przez Wi-Fi (trasa domyślna idzie przez kartę Wi-Fi).
polaczenie_przez_wifi() {
    local dev
    dev="$(ip route show default 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "dev") { print $(i + 1); exit }}')"
    [ -n "$dev" ] && [ -d "/sys/class/net/$dev/wireless" ]
}

sprawdz() {
    pakiet_jest sudo || return 1
    brak_pakietow curl git lsb-release
    [ "$(systemctl is-enabled sleep.target 2>/dev/null)" = "masked" ] && [ -f "$LOGIND_IF" ] \
        || printf '%s\n' "$(t 'serwer nie zasypia (uśpienie i hibernacja wyłączone)')"
    if [ -n "$(karty_wifi)" ]; then
        if ! pakiet_jest iw || [ ! -f "$WIFI_UDEV" ] || wifi_zasypia; then
            printf '%s\n' "$(t 'Wi-Fi nie zasypia (oszczędzanie energii karty wyłączone)')"
        fi
        if polaczenie_przez_wifi; then
            printf 'info: %s\n' "$(t 'serwer łączy się przez Wi-Fi — kabel będzie szybszy i pewniejszy')"
        fi
    fi
}

pytania() {
    local mode
    # sudo z hasłem czy bez (decyzja 11.10.2026: domyślnie z hasłem)
    if whiptail --title "$(t 'Uprawnienia administratora (sudo)')" \
        --yes-button "$(t 'Z hasłem (zalecane)')" --no-button "$(t 'Bez hasła')" \
        --yesno "$(t "Czy przy poleceniach administratora (sudo) serwer ma pytać o hasło użytkownika '%s'?

Z hasłem (zalecane): ktoś, kto przejmie Twoje konto, nie dostanie od razu pełnej władzy nad serwerem.

Bez hasła: wygodniej, ale przejęcie konta = przejęcie całego serwera." "${TARGET_USER}")" 16 70; then
        mode="password"
    else
        mode="nopasswd"
    fi
    printf 'SUDO_MODE=%q\n' "$mode" >> "$ODPOWIEDZI"
}

zainstaluj() {
    run "$(t 'Instalacja sudo/curl/git/lsb-release')" apt-get install -y sudo curl git lsb-release

    local sudoers_file="/etc/sudoers.d/${TARGET_USER}"
    local nopasswd_line="${TARGET_USER} ALL=(ALL) NOPASSWD: ALL"
    usermod -aG sudo "$TARGET_USER"
    if [ "${SUDO_MODE:-password}" = "nopasswd" ]; then
        echo "$nopasswd_line" > "$sudoers_file"
        chmod 0440 "$sudoers_file"
        if ! visudo -cf "$sudoers_file" >>"$LOG_FILE" 2>&1; then
            rm -f "$sudoers_file"
            warn "$(t 'Wpis sudo bez hasła był błędny — usunięty, zostaje sudo z hasłem')"
        else
            info "$(t "Dodano '%s' do sudo (BEZ hasła — Twój wybór)" "${TARGET_USER}")"
        fi
    else
        # Usuwamy wpis bez hasła zostawiony wcześniej.
        if [ -f "$sudoers_file" ] && grep -qx "$nopasswd_line" "$sudoers_file"; then
            rm -f "$sudoers_file"
            info "$(t 'Usunięto stary wpis sudo bez hasła')"
        fi
        info "$(t "'%s' w sudo (z hasłem użytkownika)" "${TARGET_USER}")"
    fi

    # Serwer ma działać cały czas: bez uśpienia i hibernacji (także po zamknięciu klapy).
    run "$(t 'Wyłączenie uśpienia i hibernacji')" \
        systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
    install -m 0755 -d "$(dirname "$LOGIND_IF")"
    printf '%s\n' "# if-server: serwer nie zasypia (klapa laptopa, bezczynność)" "[Login]" \
        "HandleLidSwitch=ignore" "HandleLidSwitchExternalPower=ignore" "HandleLidSwitchDocked=ignore" \
        "HandleSuspendKey=ignore" "HandleHibernateKey=ignore" "IdleAction=ignore" > "$LOGIND_IF"
    chmod 644 "$LOGIND_IF"
    info "$(t 'Ustawienia klapy i bezczynności zadziałają po najbliższym ponownym uruchomieniu')"

    info "$(t 'Dlaczego serwer nie zasypia: śpiący nie otworzy strony, nie poda plików i nie zrobi kopii')"
    info "$(t 'Laptop jako serwer: po zamknięciu klapy pracuje dalej. Zostaw go podłączonego do prądu')"

    # Karta Wi-Fi też ma nie zasypiać: z włączonym oszczędzaniem energii serwer gubi
    # połączenia, a strony ładują się po kilka sekund. Na stałe (także po restarcie
    # i po ponownym połączeniu z siecią) i od razu.
    [ -n "$(karty_wifi)" ] || return 0
    run "$(t 'Instalacja iw (ustawienia karty Wi-Fi)')" apt-get install -y iw
    printf '%s\n' "# if-server: karta Wi-Fi nie zasypia (oszczędzanie energii wyłączone)" \
        'ACTION=="add", SUBSYSTEM=="net", KERNEL=="wl*", RUN+="/usr/sbin/iw dev %k set power_save off"' \
        > "$WIFI_UDEV"
    chmod 644 "$WIFI_UDEV"
    if [ -d "$(dirname "$WIFI_IFUP")" ]; then
        # shellcheck disable=SC2016  # $IFACE ma się rozwinąć przy połączeniu, nie tutaj
        printf '%s\n' '#!/bin/sh' "# if-server: karta Wi-Fi nie zasypia po każdym połączeniu z siecią" \
            '[ -d "/sys/class/net/$IFACE/wireless" ] && /usr/sbin/iw dev "$IFACE" set power_save off' \
            'exit 0' > "$WIFI_IFUP"
        chmod 755 "$WIFI_IFUP"
    fi
    if [ -d /etc/NetworkManager ]; then
        install -m 0755 -d "$(dirname "$WIFI_NM")"
        printf '%s\n' "# if-server: karta Wi-Fi nie zasypia" "[connection]" "wifi.powersave = 2" > "$WIFI_NM"
        chmod 644 "$WIFI_NM"
    fi
    local k
    for k in $(karty_wifi); do
        run "$(t "Wyłączenie oszczędzania energii karty Wi-Fi %s" "$k")" iw dev "$k" set power_save off
    done
    if polaczenie_przez_wifi; then
        info "$(t 'Serwer łączy się przez Wi-Fi. Jeśli możesz, podłącz go kablem — będzie szybszy i pewniejszy')"
    fi
}
