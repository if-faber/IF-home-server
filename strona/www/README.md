# IF-startpage — Strona Główna

Interfejs Strony Głównej SPA projektu **IF-startpage** — samodzielnej strony startowej serwera domowego.

Sekcje i linki są obsługiwane i trwale zapisywane przez API helpera (`www-helper`, w kontenerze port 3010,
na serwerze port 80):

```text
http://<adres-serwera>/api/services
```

Struktura:

```text
index.html
404.html        strona „Nie ma takiej strony” / „Moduł jest wyłączony”
app.js
styles.css
shared.js
langs/          napisy strony i Zaplecza (en, pl)
images/
icons/
mods/
  admin/        Zaplecze (/mods/admin/)
  top/          Status serwera (Top)
  kiosk/        moduł Kiosk (/mods/kiosk/)
  ports/        moduł Tester portów
  language/     moduł Tłumacz
  notes/        moduł Szybkie notatki
```

Moduł ma własny folder z kodem, stylami i napisami (`langs/en.json`, `langs/pl.json`).

Nazwę pliku ikony, np. `proxmox.png`, wpisuje się w formularzu linku. Pliki ikon trafiają do `icons/`.

Tester portów korzysta z `/api/ports/check`, Szybkie notatki z `/api/notes`, Tłumacz z `/api/languages`.
Diagnostyka systemu korzysta z `/api/system/stats`, `/api/system/top` oraz `/api/alerts/summary`.

Kolejność sekcji jest zapisywana przez helper. Menu można całkowicie schować przyciskiem `☰`.

