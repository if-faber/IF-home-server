# IF-mods (mods/)

Modules for **IF-startpage** — install them in *Back office → Modules → Installer* (from your computer or by pasting the address of a ZIP file).
Moduły do **IF-startpage** — instalujesz je w *Zaplecze → Moduły → Instalator* (z komputera albo wklejając adres pliku ZIP).

| Module / Moduł | Package / Paczka | Description / Opis |
|---|---|---|
| Server kiosk / Kiosk Serwera | `paczki/kiosk.zip` | Tablet with server status, container view and internet radio / Tablet ze statusem serwera, podglądem kontenerów i radiem |
| Port tester / Tester portów | `paczki/ports.zip` | Port ranges by app type and a port check / Pule portów według rodzaju aplikacji i sprawdzenie portu |
| My module (sample) / Mój moduł (wzór) | `paczki/if-module-sample.zip` | Empty sample to build your own module — read `install.txt` and `AGENTS.md` / Pusty wzór do budowy własnego modułu |

- `<module>/` — module source / źródła modułu
- `paczki/` — ready ZIP packages / gotowe paczki ZIP
- `./build-zip.sh <module>` — builds the package / buduje paczkę

License: MIT unless the module's `install.txt` says otherwise. / Licencja: MIT, chyba że `install.txt` modułu mówi inaczej.
