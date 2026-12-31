# shellcheck shell=bash disable=SC2034  # NAZWA i WERSJA czyta if-server.sh
# Składnik: strona startowa IF-startpage — stos „if-startpage”.
#
# Strona jest częścią tego repozytorium (folder strona/). Instalator:
#   - nie ma strony            → stawia ją (compose ze strona/compose.yaml, PIN z pytania),
#   - strona starsza niż porównawcza (IFSTARTPAGE_TAG) → zmienia wersję w jej compose i uruchamia,
#   - taka sama albo nowsza    → nic nie robi (nowsze poprawki strony zostają),
#   - strona postawiona z niepodmienionym {user} w ścieżkach → po pytaniu przenosi ją na
#     właściwe miejsce (stare dane i stary stos zostają w kopii, nic nie kasujemy).
# Wersja porównawcza = najnowsza wersja strony w chwili wydania serwera (USTALENIA home-server).
NAZWA="$(t 'IF-startpage (strona startowa)')"
WERSJA=11
# 10 (27.12.2026): superadmin IF-Plików zmienia pliki na całych dyskach (PLIKI_ZAPIS_ADMIN).
# 9 (26.12.2026): dyski na foldery użytkowników IF-Plików (PLIKI_UZYTKOWNICY w compose strony).

IFSTARTPAGE_TAG="v0.8.10"

ifstartpage_compose() {
    printf '%s\n' "${USER_HOME}/docker/app/if-startpage/compose.yaml"
}

ifstartpage_kontener_jest() {
    docker inspect if-startpage >/dev/null 2>&1
}

# Wersja działającej strony (z nazwy obrazu), np. v0.1.7.2; pusto, gdy nie da się odczytać.
# Obraz próbny ma dopisek (v0.8.0-proba) — liczy się sam numer.
ifstartpage_wersja() {
    docker inspect -f '{{.Config.Image}}' if-startpage 2>/dev/null | sed -nE 's/.*:(v[0-9][0-9.]*)(-[A-Za-z0-9._-]+)?$/\1/p'
}

# Prawda, gdy strona działa z obrazu próbnego: zbudowanego na serwerze (if-startpage:…) albo z dopiskiem po numerze.
ifstartpage_probna() {
    docker inspect -f '{{.Config.Image}}' if-startpage 2>/dev/null | grep -qE '^if-startpage:|:v[0-9][0-9.]*-'
}

# Prawda, gdy strona jest starsza niż porównawcza. Próbna z tym samym numerem też: wydana wersja ją zastępuje.
ifstartpage_starsza() {
    local obecna
    obecna="$(ifstartpage_wersja)"
    if [ "$obecna" = "$IFSTARTPAGE_TAG" ]; then
        ifstartpage_probna
        return
    fi
    [ -n "$obecna" ] \
        && [ "$(printf '%s\n%s\n' "$obecna" "$IFSTARTPAGE_TAG" | sort -V | head -n 1)" = "$obecna" ]
}

# Ścieżki z dosłownym „{user}” (compose wklejony ręcznie bez podmiany nazwy użytkownika).
ifstartpage_zle_sciezki() {
    docker inspect -f '{{range .Mounts}}{{.Source}} {{end}}' if-startpage 2>/dev/null | grep -qF '{user}'
}

ifstartpage_etykieta() {
    docker inspect -f "{{index .Config.Labels \"$1\"}}" if-startpage 2>/dev/null
}

# Resztki po odinstalowanym Quantum (i jego dawnym podglądzie na 5003): foldery zostały w docker/app, więc kopia
# zapasowa dalej je zabierała. Gdy kontener FileBrowser Quantum jest (także zatrzymany), nic nie ruszamy.
ifstartpage_resztki_quantum() {
    local compose="${USER_HOME}/docker/app/quantum/compose.yaml" obrazy
    [ -f "$compose" ] && grep -qE '^ *image: *["'"'"']?(gtstef/filebrowser|flyfishdev/file-viewer)' "$compose" || return 1
    obrazy="$(docker ps -a --format '{{.Image}}' 2>/dev/null)" || return 1
    ! grep -q 'gtstef/filebrowser' <<< "$obrazy"
}

# Przenosi, nie kasuje. Stary podgląd (kontener quantum-podglad) najpierw zdejmuje: strona ma podgląd w sobie.
ifstartpage_przenies_quantum() {
    ifstartpage_resztki_quantum || return 0
    local cel folder
    if docker ps -a --format '{{.Names}}' | grep -qx quantum-podglad; then
        run "$(t 'Zdejmuję stary podgląd plików')" docker compose -f "${USER_HOME}/docker/app/quantum/compose.yaml" down || return 0
    fi
    cel="${USER_HOME}/backups/usuniete/quantum-$(date +%Y-%m-%d-%H%M%S)"
    mkdir -p "$cel"
    for folder in app app-data; do
        [ ! -d "${USER_HOME}/docker/${folder}/quantum" ] || mv "${USER_HOME}/docker/${folder}/quantum" "${cel}/${folder}"
    done
    chown "${TARGET_USER}:${TARGET_USER}" "${USER_HOME}/backups" "${USER_HOME}/backups/usuniete" "$cel"
    info "$(t 'Resztki po Quantum przeniesione do %s' "$cel")"
}

sprawdz() {
    if ! ifstartpage_kontener_jest; then
        [ -f "$(ifstartpage_compose)" ] || return 1
        printf '%s\n' "$(t 'działający kontener if-startpage')"
        return 0
    fi
    if ifstartpage_resztki_quantum; then
        printf '%s\n' "$(t 'resztki po Quantum do przeniesienia')"
    fi
    if ifstartpage_zle_sciezki; then
        printf '%s\n' "$(t 'strona zapisuje dane w złym folderze (/home/{user}) — przeniesienie')"
    fi
    if ifstartpage_starsza; then
        printf '%s\n' "$(t 'nowa wersja strony: %s (jest %s)' "${IFSTARTPAGE_TAG}" "$(ifstartpage_wersja)")"
    fi
    if ifstartpage_bez_dyskow; then
        printf '%s\n' "$(t 'dysk na foldery użytkowników (IF-Pliki)')"
    elif ifstartpage_bez_zapisu; then
        printf '%s\n' "$(t 'zapis superadmina na dyskach (IF-Pliki)')"
    elif ifstartpage_bez_zapisu_sieci; then
        printf '%s\n' "$(t 'zapis superadmina na dyskach USB i udziałach (IF-Pliki)')"
    fi
    [ "$(docker inspect -f '{{.State.Running}}' if-startpage 2>/dev/null)" = "true" ] \
        || printf '%s\n' "$(t 'działający kontener if-startpage')"
}

pytania() {
    local pin1 pin2
    if ifstartpage_kontener_jest; then
        # Przeniesienie strony tylko za zgodą — na ekranie, przed instalacją.
        if ifstartpage_zle_sciezki; then
            whiptail --title "$(t 'Strona startowa (IF-startpage)')" --yes-button "$(t 'Przenieś')" --no-button "$(t 'Anuluj')" \
                --yesno "$(t 'Strona startowa zapisuje dane w złym folderze:

%s

Przenieść ją na właściwe miejsce (%s/docker/app-data/if-startpage)?
Strona zniknie na chwilę. Stare dane i stary stos zostaną jako kopia — nic nie kasujemy.' "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/app/config"}}{{.Source}}{{end}}{{end}}' if-startpage 2>/dev/null)" "${USER_HOME}")" 17 74 || return 1
        fi
        return 0
    fi
    [ -f "$(ifstartpage_compose)" ] && return 0
    while true; do
        pin1=$(whiptail --title "$(t 'Strona startowa (IF-startpage)')" \
            --passwordbox "$(t 'Ustaw PIN do Zaplecza strony startowej (4–8 cyfr).

Strona startowa to panel serwera w przeglądarce: http://<adres-serwera>
PIN chroni ustawienia i zmiany. Później zmienisz go w Zapleczu → Użytkownicy.')" \
            14 70 3>&1 1>&2 2>&3) || return 1
        pin2=$(whiptail --title "$(t 'Strona startowa (IF-startpage)')" \
            --passwordbox "$(t 'Wpisz PIN jeszcze raz, żeby go potwierdzić.')" \
            10 70 3>&1 1>&2 2>&3) || return 1
        if [[ "$pin1" =~ ^[0-9]{4,8}$ ]] && [ "$pin1" = "$pin2" ]; then
            break
        fi
        whiptail --title "$(t 'Strona startowa (IF-startpage)')" \
            --msgbox "$(t 'PIN musi mieć 4–8 cyfr i oba wpisy muszą być takie same — spróbuj ponownie.')" 8 70
    done
    printf 'IFSTARTPAGE_PIN=%q\n' "$pin1" >> "$ODPOWIEDZI"
}

# Przenosi stronę z błędnymi ścieżkami: zatrzymuje ją, kopiuje dane, stary stos odkłada do ~/backups.
ifstartpage_przenies() {
    local stary_compose stary_folder stare_dane d stamp
    stary_compose="$(ifstartpage_etykieta com.docker.compose.project.config_files)"
    stary_folder="$(ifstartpage_etykieta com.docker.compose.project.working_dir)"
    stare_dane="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/app/config"}}{{.Source}}{{end}}{{end}}' if-startpage)"
    stare_dane="$(dirname "$stare_dane")"
    IFSTARTPAGE_PIN="$(sed -n 's/.*DASHBOARD_PIN=\([0-9][0-9]*\).*/\1/p' "$stary_compose" 2>/dev/null | head -n 1)"
    stamp="$(date +%Y%m%d-%H%M)"

    info "$(t 'Przenoszę stronę z %s' "${stare_dane}")"
    run "$(t 'Zatrzymanie strony startowej')" docker compose -f "$stary_compose" down
    for d in config backups icons; do
        mkdir -p "${data}/${d}"
        if [ -d "${stare_dane}/${d}" ] && [ -z "$(ls -A "${data}/${d}")" ]; then
            cp -a "${stare_dane}/${d}/." "${data}/${d}/"
        fi
    done
    info "$(t 'Dane strony skopiowane do %s' "${data}")"
    mkdir -p "${USER_HOME}/backups"
    if [ "$stary_folder" != "$dir" ] && [ -d "$stary_folder" ]; then
        mv "$stary_folder" "${USER_HOME}/backups/stos-$(basename "$stary_folder")-przed-przeniesieniem-${stamp}"
        info "$(t 'Stary stos odłożony do %s/backups/stos-%s-przed-przeniesieniem-%s' "${USER_HOME}" "$(basename "$stary_folder")" "${stamp}")"
    elif [ -f "$compose" ]; then
        mv "$compose" "${USER_HOME}/backups/if-startpage-compose-przed-przeniesieniem-${stamp}.yaml"
    fi
    info "$(t 'Stare dane zostały w %s — po sprawdzeniu strony można je usunąć' "${stare_dane}")"
}

# Strony postawione wcześniej nie widzą dysków z /mnt (Statystyki Live) — dopisuje ten wolumen, reszta bez zmian.
ifstartpage_dopisz_mnt() {
    grep -q ':/host/mnt' "$1" && return 0
    sed -i 's#^\( *- \)[^ ]*:/host-apps *$#&\n\1/mnt:/host/mnt:ro,rslave#' "$1"
}

# Prawda, gdy compose działającej strony nie ma jeszcze dysków na foldery użytkowników.
ifstartpage_bez_dyskow() {
    local plik
    plik="$(ifstartpage_etykieta com.docker.compose.project.config_files)"
    [ -f "$plik" ] && grep -qE '^ *- HOST_APPS_DIR=' "$plik" && ! grep -q 'PLIKI_UZYTKOWNICY=' "$plik"
}

# Prawda, gdy strona ma dyski użytkowników, ale superadmin nie może jeszcze zmieniać plików poza ich folderami.
ifstartpage_bez_zapisu() {
    local plik
    plik="$(ifstartpage_etykieta com.docker.compose.project.config_files)"
    [ -f "$plik" ] && grep -qE '^ *- PLIKI_UZYTKOWNICY=/mnt/' "$plik" && ! grep -q 'PLIKI_ZAPIS_ADMIN=' "$plik"
}

# Całe dyski zamiast samych folderów „pliki”: jedno podłączenie, żeby kosz i przenoszenie działały na całym dysku.
# Dyski bierze z PLIKI_UZYTKOWNICY. Linie zmienione ręcznie (inne niż wpisane przez instalator) zostają.
ifstartpage_dopisz_zapis() {
    local plik="$1" wpis dysk cel lista="" wciecie
    grep -q 'PLIKI_ZAPIS_ADMIN=' "$plik" && return 0
    wpis="$(sed -n 's#^ *- PLIKI_UZYTKOWNICY=##p' "$plik" | head -n 1)"
    wciecie="$(sed -n 's#^\( *\)- /mnt:/host/mnt.*#\1#p' "$plik" | head -n 1)"
    [ -n "$wpis" ] || return 0
    while IFS= read -r dysk; do
        dysk="${dysk%/pliki}"
        [[ "$dysk" =~ ^/mnt/[A-Za-z0-9._-]+$ ]] || continue
        cel="/host/mnt${dysk#/mnt}"
        grep -qE "^ *- ${dysk}/pliki:${cel}/pliki *\$" "$plik" || continue
        sed -i -e "\#^ *- ${dysk}:${cel}:ro *\$#d" -e "s#^ *- ${dysk}/pliki:${cel}/pliki *\$#${wciecie}- ${dysk}:${cel}:rslave#" "$plik"
        lista="${lista:+${lista},}${dysk}"
    done < <(tr ',' '\n' <<< "$wpis")
    [ -n "$lista" ] || { warn "$(t 'Nie dopisałem zapisu superadmina na dyskach: compose strony był zmieniony ręcznie')"; return 0; }
    sed -i "s#^\( *\)- PLIKI_UZYTKOWNICY=.*#&\n\1\# Całe dyski, na których zmienia superadmin IF-Plików (każdy także w volumes, bez ro).\n\1- PLIKI_ZAPIS_ADMIN=${lista}#" "$plik"
    info "$(t 'Superadmin IF-Plików zmienia pliki na: %s' "$lista")"
}

# Prawda, gdy superadmin nie ma jeszcze zapisu na udziałach sieciowych (a więc i na dyskach USB).
ifstartpage_bez_zapisu_sieci() {
    local plik
    plik="$(ifstartpage_etykieta com.docker.compose.project.config_files)"
    [ -f "$plik" ] && grep -q 'PLIKI_ZAPIS_ADMIN=' "$plik" && ! grep -q 'PLIKI_ZAPIS_ADMIN=.*/mnt/siec/\*' "$plik"
}

# Superadmin zmienia też pliki na dyskach USB i udziałach sieciowych: dopisuje brakujące dyski i /mnt/siec/*.
ifstartpage_dopisz_zapis_wszedzie() {
    local plik="$1" cel zrodlo typ lista wciecie
    grep -qE '^ *- PLIKI_ZAPIS_ADMIN=' "$plik" || return 0
    lista="$(sed -n 's#^ *- PLIKI_ZAPIS_ADMIN=##p' "$plik" | head -n 1)"
    wciecie="$(sed -n 's#^\( *\)- /mnt:/host/mnt.*#\1#p' "$plik" | head -n 1)"
    grep -qE '^ *- /mnt:/host/mnt(:|$)' "$plik" || return 0
    while read -r cel zrodlo typ; do
        [[ "$cel" =~ ^/mnt/[A-Za-z0-9._-]+$ ]] || continue
        case "$typ" in ext4 | xfs | btrfs) ;; *) continue ;; esac
        # Linia dysku wpisana ręcznie (np. z „ro”) zostaje, jak jest.
        if ! grep -qE "^ *- ${cel//./\\.}:" "$plik"; then
            sed -i "s#^ *- /mnt:/host/mnt.*#&\n${wciecie}- ${cel}:/host/mnt${cel#/mnt}:rslave#" "$plik"
        fi
        [[ ",${lista}," == *",${cel},"* ]] || lista="${lista},${cel}"
    done < <(findmnt -rn -o TARGET,SOURCE,FSTYPE)
    if ! grep -qE '^ *- /mnt/siec:' "$plik"; then
        mkdir -p /mnt/siec
        sed -i "s#^ *- /mnt:/host/mnt.*#&\n${wciecie}- /mnt/siec:/host/mnt/siec:rslave#" "$plik"
    fi
    [[ ",${lista}," == *",/mnt/siec/*,"* ]] || lista="${lista},/mnt/siec/*"
    sed -i "s#^\( *\)- PLIKI_ZAPIS_ADMIN=.*#\1- PLIKI_ZAPIS_ADMIN=${lista}#" "$plik"
    info "$(t 'Superadmin IF-Plików zmienia pliki na: %s' "$lista")"
}

# Dyski na foldery użytkowników: wewnętrzne, podłączone wprost w /mnt. USB nie wybieramy sami — bywa odłączany
# (można go dopisać w compose). Gdy innego dysku nie ma: /mnt/system na dysku systemowym.
ifstartpage_dyski() {
    local cel zrodlo typ jest=""
    while read -r cel zrodlo typ; do
        [[ "$cel" =~ ^/mnt/[A-Za-z0-9._-]+$ ]] || continue
        case "$typ" in ext4 | xfs | btrfs) ;; *) continue ;; esac
        # btrfs podaje też podwolumen: /dev/sda1[/nazwa]
        if lsblk -nso TRAN "${zrodlo%%\[*}" 2>/dev/null | grep -q usb; then continue; fi
        printf '%s\n' "$cel"
        jest=1
    done < <(findmnt -rn -o TARGET,SOURCE,FSTYPE)
    [ -n "$jest" ] || printf '/mnt/system\n'
}

# Dopisuje do compose dyski na foldery użytkowników i zakłada na nich folder „pliki”. Reszta compose bez zmian.
ifstartpage_dopisz_dyski() {
    local plik="$1" dysk lista="" wolumeny="" wciecie
    grep -q 'PLIKI_UZYTKOWNICY=' "$plik" && return 0
    # Obie linie, przy których dopisujemy, muszą być; compose zmieniony ręcznie zostaje bez zmian.
    if ! grep -qE '^ *- HOST_APPS_DIR=' "$plik" || ! grep -qE '^ *- /mnt:/host/mnt(:|$)' "$plik"; then
        warn "$(t 'Nie dopisałem dysków na foldery użytkowników: compose strony był zmieniony ręcznie')"
        return 0
    fi
    wciecie="$(sed -n 's#^\( *\)- /mnt:/host/mnt.*#\1#p' "$plik" | head -n 1)"
    while IFS= read -r dysk; do
        if [ ! -d "${dysk}/pliki" ]; then
            mkdir -p "${dysk}/pliki"
            chown "${TARGET_USER}:${TARGET_USER}" "${dysk}/pliki"
            chmod 770 "${dysk}/pliki"
        fi
        lista="${lista:+${lista},}${dysk}/pliki"
        # Folder na dysku systemowym nie jest osobnym dyskiem — strona musi go zobaczyć jako podłączone miejsce.
        [ "$dysk" != "/mnt/system" ] || wolumeny+="\\n${wciecie}- /mnt/system:/host/mnt/system:ro"
        wolumeny+="\\n${wciecie}- ${dysk}/pliki:/host/mnt${dysk#/mnt}/pliki"
    done < <(ifstartpage_dyski)
    sed -i -e "s#^\( *\)- HOST_APPS_DIR=.*#&\n\1\# Dyski na foldery użytkowników IF-Plików (każdy także niżej, w volumes).\n\1- PLIKI_UZYTKOWNICY=${lista}#" \
        -e "s#^ *- /mnt:/host/mnt.*#&${wolumeny}#" "$plik"
    info "$(t 'Foldery użytkowników IF-Plików: %s' "$lista")"
}

zainstaluj() {
    local compose dir data stary
    compose="$(ifstartpage_compose)"
    dir="$(dirname "$compose")"
    data="${USER_HOME}/docker/app-data/if-startpage"
    ifstartpage_przenies_quantum

    if ifstartpage_kontener_jest && ifstartpage_zle_sciezki; then
        ifstartpage_przenies
    fi

    if ifstartpage_kontener_jest; then
        # Strona jest (także postawiona wcześniej w innym miejscu): tylko wersja, gdy starsza.
        if ifstartpage_starsza; then
            stary="$(ifstartpage_etykieta com.docker.compose.project.config_files)"
            info "$(t 'Strona startowa: %s → %s' "$(ifstartpage_wersja)" "${IFSTARTPAGE_TAG}")"
            # Także z obrazu próbnego; „pull_policy: never” dotyczyło tylko obrazu z tego serwera.
            sed -i -E -e "s#^( *image: *)(ghcr\.io/if-faber/)?if-startpage:[A-Za-z0-9._-]+#\1ghcr.io/if-faber/if-startpage:${IFSTARTPAGE_TAG}#" \
                -e '/^ *pull_policy: *never *$/d' "$stary"
            ifstartpage_dopisz_mnt "$stary"
            ifstartpage_dopisz_dyski "$stary"
            ifstartpage_dopisz_zapis "$stary"
            ifstartpage_dopisz_zapis_wszedzie "$stary"
            pobierz_obrazy "$stary"
            run "$(t 'Aktualizacja strony startowej')" docker compose -f "$stary" up -d
        elif ifstartpage_bez_dyskow || ifstartpage_bez_zapisu || ifstartpage_bez_zapisu_sieci; then
            stary="$(ifstartpage_etykieta com.docker.compose.project.config_files)"
            ifstartpage_dopisz_mnt "$stary"
            ifstartpage_dopisz_dyski "$stary"
            ifstartpage_dopisz_zapis "$stary"
            ifstartpage_dopisz_zapis_wszedzie "$stary"
            run "$(t 'Uruchomienie strony startowej')" docker compose -f "$stary" up -d
        else
            info "$(t 'Strona startowa %s — aktualna, zostawiam bez zmian' "$(ifstartpage_wersja)")"
        fi
    else
        if [ ! -f "$compose" ]; then
            if ss -ltnH 'sport = :80' 2>/dev/null | grep -q .; then
                warn "$(t 'Port 80 jest zajęty przez inny program — strony startowej nie instaluję')"
                return 1
            fi
            mkdir -p "$dir"
            sed -e "s#/home/{user}#${USER_HOME}#g" \
                -e "s#{user}#${TARGET_USER}#g" \
                -e "s#DASHBOARD_PIN=[0-9]*#DASHBOARD_PIN=${IFSTARTPAGE_PIN:-1234}#" \
                -e "s#\(image: *ghcr.io/if-faber/if-startpage:\)v[0-9.]*#\1${IFSTARTPAGE_TAG}#" \
                "$APP_DIR/strona/compose.yaml" > "$compose"
            ifstartpage_dopisz_dyski "$compose"
            ifstartpage_dopisz_zapis "$compose"
            ifstartpage_dopisz_zapis_wszedzie "$compose"
            chmod 600 "$compose"
            info "$(t 'Utworzono compose.yaml dla strony startowej %s' "${IFSTARTPAGE_TAG}")"
        fi
        mkdir -p "${data}/config" "${data}/backups" "${data}/icons"
        # Nazwa serwera jako „domena” strony startowej (odnośniki do Cockpit i aplikacji).
        if [ ! -f "${data}/config/dashboard.json" ]; then
            printf '{\n  "defaultHost": "%s"\n}\n' "$(hostname -s)" > "${data}/config/dashboard.json"
        fi
        # Strona startuje w języku wybranym w instalatorze (Darek 24.12.2026) — tylko nowa; zapisany wybór i dane strony zostają.
        if [ ! -f "${data}/config/language.json" ] && [ ! -f "${data}/config/services.json" ]; then
            printf '{\n  "language": "%s"\n}\n' "$IF_LANG" > "${data}/config/language.json"
        fi
        chown -R "${TARGET_USER}:${TARGET_USER}" "$dir" "$data"
        pobierz_obrazy "$compose"
        run "$(t 'Uruchomienie strony startowej')" docker compose -f "$compose" up -d
    fi

    # Lista aktualizacji Debiana i wersja serwera od razu (zadanie z „Narzędzi dla IF-startpage”).
    if systemctl cat if-system-updates.service >/dev/null 2>&1; then
        run "$(t 'Lista aktualizacji Debiana dla strony')" systemctl start --no-block if-system-updates.service
    fi
    info "$(t 'Strona startowa: http://%s (albo http://<adres IP serwera>)' "$(hostname -s)")"
}
