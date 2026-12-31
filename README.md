# IF-home-server

[Polski](README.pl.md) · **English**

A home server on Debian 13 for non-technical people: **the `if-server` program
and the IF-startpage start page — one whole, installed together and correctly.**
Part of the **IdeaForge** package.

**Main apps installed in the package:** the IF-startpage start page with all its add-ons,
including IF-Files (the server's files in the browser, with preview). Since 0.8.0 the package installs neither Dockge nor FileBrowser
Quantum; where they already run, `if-server` does not remove them. App stacks are managed in Cockpit (Docker Compose).

- `if-server` — a program that stays on the server (`sudo if-server`): it installs, completes
  and updates all components (similar to KIAUH for Klipper).
- [`strona/`](strona/) — the server's start page in the browser (`http://<server-address>`),
  with a PIN-protected Admin panel, server status, alerts and notifications, updates, an app installer,
  backup, Configurations (IF-Files, Samba and local network) and modules switched on their tiles
  (Server kiosk, Port tester, Translator, Quick notes).

**Languages:** the `if-server` program speaks English or Polish (chosen on the first screen).
Since 0.6 the start page and Admin panel are in English or Polish too (Admin panel → General
settings → Język / Language); other languages can be added in the Translator module, without
programming. Date, time, numbers and °C / °F follow General settings → Formats and units.

**Versions (since 0.3.0):** the second digit is shared by the server and the page (0.3, 0.4…).
Small fixes get the third digit (v0.4.1, v0.4.2…); the page is updated by Upgrade or by the
“Update” button in Admin panel → Apps.

## Features

- **Server status** — each component: present / incomplete (what is missing) / not installed.
- **Upgrade** — installs new components, completes incomplete ones, updates those whose
  recipe has changed. On a clean Debian it is a full installation.
- **Program updates** — on start it checks for a newer version, shows “What is new”
  and asks: update / keep current.
- **Recognizing an existing installation** — a server set up with the old script
  (`install-myhome.sh`) is recognized without reinstalling anything.
- **Backup and restore** — following the settings on the start page (disk, how often,
  how many copies); later copies take only the changes; restore all apps or just one.
  Since 0.7.11 also personal files (`~/pliki`) and the names of disks and shares.
  Since 0.7.12 it checks free space before and during a backup, has “Stop backup” and “Clean up” buttons, and does not copy files from
  network shares. **Important:** a new full backup deletes earlier backups of single apps; download one you need to another place.
- **IF-Files and users** (since 0.7.12, switched on in Admin panel → Configurations → IF-Files) — the server's files on the start page: document preview, video and music,
  text editor, copying, moving, a bin and sharing a folder at home (Samba). Since 0.8.5: file and folder upload, search, sizes and duplicates,
  printing, an activity log with export, access rules for folders and files; the superadmin can change files on the server's disks. A household member logs in with a Samba account; the administrator approves it and picks the folders it can see.
- **Tools** (since 0.8.9, `/narzedzia`, Polish only for now) — a prompt library, an image gallery and a presentation starter; since 0.8.9 IF-Files also shows thumbnails of `.stl` models.
- **Proxy** (since 0.8.5, a module switched on in Admin panel → Modules) — apps by name instead of port numbers, through a Guard on a separate device.
- **Widget board** — clock, weather, exchange rates, radio and radar; since 0.8.6 a pencil on a tile opens its settings, and a “Custom widget” takes embed code from a website and runs it in a closed frame.
- **Apps** — an installer (the compose file from the app's repository, adjusted to the server:
  data in `app-data`, a fixed version, free ports; since 0.8.0 it also downloads and starts the app) and one-click updates: a copy, the new version,
  a check, and if something goes wrong, a return to the previous version together with its data.
- **Configurations** (since 0.7.4) — IF-Files: folders, users and sharing; Samba and local network: this server's Samba accounts
  and shares, network devices, a Circle of home servers and network shares from them (Connect / Disconnect; they come back after a restart).
- **Notifications** (since 0.7.5) — a paper plane next to the bell with the number of notifications; in the Admin
  panel Mail and Administrative tabs (new Samba shares, server messages), a counter with manual or automatic reset.
  Since 0.7.11 warnings about disconnected disks and shares.
- **Server always at hand** — the server does not sleep, and since 0.7.10 neither does the Wi-Fi card
  (when the server connects over Wi-Fi, Server status suggests a cable: faster and more reliable).
- **Root account password** — optional, for emergency mode (when installing Debian we leave
  the root password empty — Debian then sets up `sudo` by itself).

## Installed components

| Component | What it contains |
|---|---|
| System basics | sudo, curl, git, lsb-release |
| Quiet boot | quiet boot (GRUB) and kernel logs |
| System packages | SSH, avahi (`.local`), smartmontools, lm-sensors, sysstat, htop, cifs-utils, nfs-common, Node.js, Python (pip, venv) |
| Printing and scanning | CUPS (server or client), sane-utils |
| Docker | Docker from the official repository, Docker Compose |
| Server folders | `~/docker/app`, `~/docker/app-data` and working folders |
| Samba | file sharing on the home network; smbclient and cifs-utils (shares from other devices) |
| Cockpit and plugins | server panel (port 9090), disk modules, sosreport, 45Drives (Navigator, File Sharing), Explorer, Docker Manager, Docker Compose (since 0.7.13), CTOP |
| Charts in Cockpit | PCP — load history |
| Unneeded services off | colord, nfs-blkmap |
| Tools for IF-startpage | ShellCheck, the Debian update list for the start page (daily and right after every update) |
| Backup | the `if-backup` task: copies and restore following the settings on the page (Zaplecze → Kopia zapasowa), schedule |
| App installer | the `if-aplikacje` task: sets up an app prepared on the page (Zaplecze → Aplikacje → Instalator) — folders with user rights, compose check, download and start; Samba shares and network shares from Configurations |
| IF-startpage (start page) | server panel in the browser (`http://<server-address>`), the `if-startpage` stack (`~/docker/app/if-startpage`); Upgrade updates a page older than the one released with the server |

The 45Drives and Docker Manager plugins come from outside the Debian repositories (45Drives — a
`curl | bash` script run as root, Docker Manager — a repository without signature checking).
The Docker Compose plugin ([cockpit-compose](https://github.com/RXTX4816/cockpit-compose), AGPL-3.0) is a package from its author's
GitHub in a fixed version, with a checksum check. It manages the stacks from `~/docker/app` in Cockpit.

## Installation

Debian 13 (netinst) with “SSH server”, empty root password, preferably on a network cable. Then:

```sh
sudo apt install -y git
sudo git clone https://github.com/if-faber/IF-home-server.git /opt/if-home-server
sudo /opt/if-home-server/if-server.sh
```

The first screen asks for the language (English / Polski). In the menu: **Upgrade** — the program asks, among other things, for a file sharing password and
a PIN for the start page. After that, `sudo if-server` is enough — the language is remembered.
Change the language: menu → Język / Language. Start page: `http://<server-address>`.

## Tests

| Test | Hardware | Result |
|---|---|---|
| Clean Debian 13 installation and Upgrade of all components | HP t730 Thin Client | 12 of 12, Cockpit and Dockge work after restart |
| Server installed with the old script: recognition and completion | HP t730 Thin Client | 10 components recognized, 2 completed |
| Recognition, program updates, root password | Fujitsu Esprimo Q920 | no errors |
| 0.4: backup (4.5 GB in 45 s) and app restore | test server, USB disk | copies and restore without errors |
| 0.4: Installer (LubeLogger from a compose file on GitHub) | test server | the app works after Deploy in Dockge |
| 0.4.1: app update — successful, non-existent version, crashing version | test server | return to the previous version with data |
| 0.5.0: clean Debian 13 installation in English — every window and step | Dell Wyse | 15 of 15, start page and Dockge work |
| 0.6.0: update from 0.5.0 with `sudo if-server` → Upgrade; start page in English — backup, app installer, °F, Translator | Dell Wyse | 3 of 3 updated, 15 of 15, all checks passed |
| 0.7.9: start page in a browser (computer and phone) — PIN login, module installation, sorting, widgets | test server | no errors |
| 0.7.9: clean Debian 13 installation of all components, with FileBrowser Quantum | Lenovo ThinkCentre | 16 of 16 in two runs (an image download failed once; running Upgrade again finished the job) |
| 0.8.0: clean Debian 13 installation and restart; app installer | virtual machine | 14 of 14, everything comes back after the restart, an app installed and started |
| 0.8.0: update from 0.7.15 (with Dockge) via “What is new” → Upgrade, in English | virtual machine | 2 of 2 updated, Dockge and the page settings untouched |
| 0.8.6: Upgrade from 0.8.5, widgets kept after the update | test server | Upgrade without errors, widgets in place |

## Project history

Up to version 0.2.5 the server and the page were separate projects (page: the
[if-startpage](https://github.com/if-faber/if-startpage) repository, last separate version v0.1.7.2).
Merged in v0.3.0: small mismatches when combining two projects required knowledge
and the terminal — as one whole they install correctly. Page change history (in Polish):
[strona/version-changelog.md](strona/version-changelog.md).

## License

MIT — see [LICENSE](LICENSE).
