# IF-mods (mods/)

Modules for **IF-startpage** — install them in *Back office → Modules → Installer* (from your computer or by pasting the address of a ZIP file).
Moduły do **IF-startpage** — instalujesz je w *Zaplecze → Moduły → Instalator* (z komputera albo wklejając adres pliku ZIP).

| Module / Moduł | Package / Paczka | Description / Opis |
|---|---|---|
| Server kiosk / Kiosk Serwera | `paczki/kiosk.zip` | Tablet with server status, container view / Tablet ze statusem serwera i podglądem kontenerów |
| Radio | `paczki/radio.zip` | Internet radio on its own page / Radio internetowe na własnej stronie |
| Port tester / Tester portów | `paczki/ports.zip` | Port ranges by app type and a port check / Pule portów według rodzaju aplikacji i sprawdzenie portu |
| My module (sample) / Mój moduł (wzór) | `paczki/if-module-sample.zip` | Empty sample to build your own module — read `install.txt` and `AGENTS.md` / Pusty wzór do budowy własnego modułu |

- `<module>/` — module source / źródła modułu
- `paczki/` — ready ZIP packages / gotowe paczki ZIP
- `./build-zip.sh <module>` — builds the package / buduje paczkę

Every module says in `install.txt` whether it is public: `access: pub` (may go into the startpage image and onto GitHub) or `access: priv` (private — never in any image on GitHub; such modules are not here, they live in a private repository). The marker keeps modules made only for yourself from being published by accident; other programs and AI agents should treat `priv` as STOP and never add such a module to anything public. / Każdy moduł mówi w `install.txt`, czy jest publiczny: `access: pub` (może trafić do obrazu strony i na GitHub) albo `access: priv` (prywatny — nigdy w żadnym obrazie na GitHubie; takich modułów tu nie ma, leżą w prywatnym repozytorium). Znacznik pilnuje, żeby moduł zrobiony tylko dla siebie nie wyszedł przypadkiem do sieci; inne programy i agenty AI mają traktować `priv` jak STOP i nie dołączać takiego modułu do niczego publicznego.

License: MIT unless the module's `install.txt` says otherwise. / Licencja: MIT, chyba że `install.txt` modułu mówi inaczej.
