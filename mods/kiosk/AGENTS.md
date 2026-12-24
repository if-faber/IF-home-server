# AGENTS.md — build an IF-startpage module

You are an AI agent helping a person build a **module for IF-startpage** (the start page of IF-home-server,
https://ideaforge.pl). This folder is the sample package. The person may not be technical: they tell you
**what** the module should do, you know **how**. Talk to them in their language.

## How to work

1. Ask what the module should do, for whom and what it should show. Ask one question at a time.
2. Describe in a few plain sentences what you will build and wait for their "yes".
3. Build the module in this folder, following the rules below.
4. Check the module against the checklist at the end.
5. Pack the module folder into a ZIP file. The person installs it in
   **Admin panel → Modules → Installer**.

Do not add features the person did not ask for.

## Rules of the package — the Installer refuses a module that breaks them

- **Folder name = module name**: small letters, digits and `_`, e.g. `weather_box`. Rename `my_module`
  and use the same name in `IFModules.add("…")`.
- **Main files** (in the module folder):
  - `install.txt` — REQUIRED. Top lines in the form `field: value` (see below). Keep the guide under the `=` line.
  - `module.js` — REQUIRED. Main script.
  - `module.html` — optional. Own page of the module at `/mods/<module>/`.
  - `module.css` — optional. Look of the module.
  - `AGENTS.md` — optional. This file.
- **Folders** — all of them stay, also empty ones. Do not rename them, do not add new folders next to them:
  `langs assets images icons pages css js fonts sounds data docs vendor custom`.
  Files that fit nowhere else go to `custom/`.
- **Every folder keeps its `index.html` protection file.** Never delete it.
- The Installer checks only the folders and the main files. What is inside the folders is free.
- **No server code.** No Python, no Node.js server, nothing that runs on the server. The module runs in the browser:
  HTML, JavaScript, CSS.

## install.txt — fields

```
name: Weather box
name_native: Pogodynka
description: Weather for your town on the Admin panel card.
description_native: Pogoda dla Twojego miasta na karcie w Zapleczu.
native_language: pl
version: 1.0.0
icon: cloud-sun
author: Name of the person
author_url: https://example.com
license: MIT
requires_startpage: 0.8.0
access: pub
```

- `name` / `description` — English, shown on the module tile. `*_native` — in the person's language;
  `native_language` — its code (pl, de, cs…). The page shows the native ones in that language, otherwise English.
- `version` — raise it with every change (1.0.0 → 1.0.1 → 1.1.0); a higher number lets the Installer update the module.
- `icon` — a Lucide icon name (https://lucide.dev).
- `license` — ask the person; MIT if they do not mind.
- `access` — `pub`: a public module, it may go into the startpage image and onto GitHub;
  `priv`: a private module, it never goes into any image on GitHub — keep it only in a private repository.
  Ask the person which one; `pub` only when they say the module may be public.
  Why it exists: a module made only for its owner, for their own private apps, must never be published, even by accident.
  **For you and any other tool, `priv` means STOP:** do not push the module to a public repository, do not add it to any package,
  image, list or other content that other people can see, and do not change `priv` to `pub` unless the owner says so.
  If you write a tool that packs or publishes modules, make it check this field and leave out or stop at `priv`.

## How the module works with the page

The page makes everything common: the tile in Modules, the switches (on/off, PIN, +menu), the card frame
with "Back", the "module is off" card, the 404 page, the menu entry, the PIN window and loading the texts
from `langs/`. **Do not build any of these.**

The module only fills its card — one call in `module.js`:

```js
IFModules.add("my_module", {
  card(box, ctx) {
    box.innerHTML = `<p>${ctx.icon("puzzle")} ${ctx.t("hello")}</p>`;
  }
});
```

`box` is an empty element inside the module card. `ctx` gives the page tools — use them, do not write your own:

| Tool | What it does |
|---|---|
| `ctx.t("key")` | text from `langs/<language>.json` in the chosen language (English if missing) |
| `ctx.icon("name")` | icon of the page: Lucide or a file from the page icon folder |
| `await ctx.load()` | settings of the module (an object) |
| `await ctx.save(data)` | saves the settings (in the page data, covered by backup); asks for the PIN |
| `ctx.toast("text")` | short message |
| `await ctx.confirm("text")` | yes / no window — **never** use the browser `alert`, `confirm` or `prompt` |

- `module.js` loads only when the module is on and its card is opened — keep it light.
- From the page menu, the page opens `module.html` if the module has it, otherwise the card.

## Texts and languages

- Every text the user sees goes to `langs/en.json` (English, required for texts) and `langs/<code>.json` for
  the person's language, e.g. `{ "hello": "Hello!" }`. In code: `ctx.t("hello")`.
- One key per place on the screen — do not reuse one text in different places.
- Do not translate what the user types in.

## Files and libraries

- Pictures → `images/`, own icons → `icons/`, sounds → `sounds/`, fonts → `fonts/`, more scripts → `js/`,
  more styles → `css/`, more pages → `pages/`, starting data → `data/`, user guide and screenshots → `docs/`.
- Libraries of other authors → `vendor/`, each with its licence file. Prefer no libraries — keep the module light.
- Do not load anything from the internet (CDN) — the server may work without internet.

## Checklist before packing

- [ ] Folder name = `IFModules.add("…")` name, small letters, digits, `_`.
- [ ] `install.txt` and `module.js` are there; all `install.txt` fields are filled in; `version` raised after changes.
- [ ] All 13 folders are there, each with its `index.html`; no other folders next to them.
- [ ] No server code, no browser `alert` / `confirm` / `prompt`, nothing loaded from the internet.
- [ ] Every visible text is in `langs/en.json` (and in the person's language).
- [ ] The ZIP contains the module folder itself (`weather_box/install.txt`, …).
