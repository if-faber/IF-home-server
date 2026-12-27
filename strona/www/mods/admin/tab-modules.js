// tab-modules.js — Zakładka "Moduły": hub z kafelkami modułów IF-startpage (mods/admin)
// Wprowadzone w v0.4.2. Każdy kafelek to nakładka na usługę self-hosted, opisana
// w Claude-Docs/WIZJA-ARCHITEKTURA-MYHOME.md. Kliknięcie kafelka otwiera pełne
// ustawienia danego modułu (istniejący routing switchTab), z przyciskiem powrotu.

// Rejestr modułów widocznych w hubie. Nowe moduły (Mój Garaż, HomeOffice, ...)
// dopisujemy tutaj dopiero gdy faktycznie powstaną w kodzie — do tego czasu
// nie pokazujemy dla nich kafelków/placeholderów (ustalone z użytkownikiem).
const MODULES_REGISTRY = [
  {
    // Tablica widżetów (Darek 9.12.2026): przypięta na pierwszym miejscu — może zostać wbudowana w stronę.
    // Otwiera się chwytakiem na stronie głównej, więc bez „PIN” i „+menu”.
    id: "widgets",
    icon: "columns",
    name: "Tablica widżetów",
    desc: "Ciemna szyba na widżety, wysuwana z prawej krawędzi strony głównej chwytakiem.",
    settingKey: "widgetsEnabled",
    isOff: () => !moduleIsOn("widgetsEnabled"),
    noMenu: true
  },
  {
    id: "language",
    icon: "languages",
    name: "Tłumacz",
    desc: "Tłumaczenie strony i Zaplecza, nowe języki, eksport i wgrywanie plików języka.",
    // Włącznik u góry karty modułu (Darek 7.12.2026); wyłączony — kafel z dopiskiem „Wyłączony”.
    settingKey: "translatorEnabled",
    isOff: () => !state.settings?.translatorEnabled
  },
  {
    id: "notes",
    icon: "sticky-note",
    name: "Szybkie notatki",
    desc: "Krótkie notatki z tagiem i flagą „Ważne” — lista z wyszukiwarką i ustawienia (limit, czas życia).",
    // Włącznik u góry karty modułu (Darek 7.12.2026).
    settingKey: "notesEnabled",
    isOff: () => !state.settings?.notesEnabled
  },
  {
    // Proxy (Darek 26.12.2026): nazwy aplikacji zamiast numerów, przez Guarda.
    id: "proxy",
    icon: "route",
    name: "Proxy",
    desc: "Otwieraj aplikacje po nazwie zamiast po numerach.",
    settingKey: "proxyEnabled",
    isOff: () => !state.settings?.proxyEnabled
  }
  // IF-Pliki nie są modułem (Darek 27.12.2026): część strony, ustawienia w Konfiguracjach (tab-configs.js).
  // Tester portów od 9.12.2026 jest paczką (ports.zip) — instaluje się Instalatorem Modułów.
];

// Strona Moduły w zakładkach (Darek 9.12.2026): 1 — moduły (kafle), 2 — Instalator, 3 — Instrukcja i paczka-wzór.
let modulesHubSubTab = "list";
const MODULES_HUB_TABS = [
  { id: "list", icon: "modules", label: "admin.modules.tab_list" },
  { id: "installer", icon: "download", label: "admin.modules.tab_installer" },
  { id: "guide", icon: "book-open", label: "admin.modules.tab_guide" }
];

// Moduły pokazane w menu strony (włącznik „+menu”) i otwierane z menu za PIN-em Zaplecza (przełącznik „PIN”) — Darek 9.12.2026.
function moduleInList(key, id) {
  return Array.isArray(state.settings?.[key]) && state.settings[key].includes(id);
}
function moduleInMenu(id) {
  return moduleInList("menuModules", id);
}

function renderModulesHubTab() {
  // Karta zainstalowanego modułu (mod-installer.js) — ramka strony i treść z module.js.
  if (modulesHubOpenMod) return renderInstalledModuleCard();
  const tabs = MODULES_HUB_TABS.map((tab) => `
    <button type="button" class="button${tab.id === modulesHubSubTab ? " active" : ""}" role="tab" aria-selected="${tab.id === modulesHubSubTab}" data-modules-subtab="${tab.id}">${uiIcon(tab.icon, 16)} ${escapeHtml(t(tab.label))}</button>`).join("");
  let body = "";
  if (modulesHubSubTab === "installer") {
    body = renderModulesInstaller();
  } else if (modulesHubSubTab === "guide") {
    body = renderModulesGuide();
  } else {
    body = `<p class="settings-note">${escapeHtml(t("admin.modules.intro"))}</p>
        <div class="modules-sort-bar">
          <p class="settings-note" id="modulesSortHint" hidden>${escapeHtml(t("admin.modules.sort_hint"))}</p>
          <button type="button" class="button" id="modulesSort"${installedModules ? "" : " disabled"}>${uiIcon("move", 16)} ${escapeHtml(t("admin.modules.sort"))}</button>
          <button type="button" class="button" id="modulesSortCancel" hidden>${escapeHtml(t("admin.modules.sort_cancel"))}</button>
          <button type="button" class="button primary" id="modulesSortSave" hidden>${uiIcon("save", 16)} ${escapeHtml(t("admin.modules.sort_save"))}</button>
        </div>
        <div class="modules-hub-grid" id="modulesGrid">
          ${orderedModuleTiles()}
        </div>`;
  }
  return `
    <div class="admin-tab-container">
      <section class="admin-section-card">
        <h2>${uiIcon("modules", 22)} ${escapeHtml(t("admin.modules.title"))}</h2>
        <div class="modules-hub-tabs" role="tablist">${tabs}</div>
        ${body}
      </section>
    </div>
  `;
}

// Zakładka Instrukcja (Darek 9.12.2026): jak zrobić moduł i paczka-wzór do pobrania jako całość.
// Pełna instrukcja (EN i PL) jest w install.txt w paczce — tu skrót.
const MODULE_SAMPLE_URL = "/downloads/if-module-sample.zip";
const MODULE_MAIN_FILES = [["install.txt", true], ["module.js", true], ["module.html", false], ["module.css", false], ["AGENTS.md", false]];
const MODULE_FOLDERS = ["langs", "assets", "images", "icons", "pages", "css", "js", "fonts", "sounds", "data", "docs", "vendor", "custom"];

function renderModulesGuide() {
  const g = (key, vars) => escapeHtml(t(`admin.modules.guide_${key}`, vars));
  const files = MODULE_MAIN_FILES.map(([name, required]) => `
    <tr><td><code>${name}</code></td><td>${required ? `<strong>${g("required")}</strong>` : g("optional")}</td><td>${g(`file_${name.replace(/\W/g, "_")}`)}</td></tr>`).join("");
  const folders = MODULE_FOLDERS.map((name) => `
    <tr><td><code>${name}/</code></td><td>${g(`folder_${name}`)}</td></tr>`).join("");
  return `
    <p class="settings-note">${g("intro")}</p>
    <p><a class="button primary" href="${MODULE_SAMPLE_URL}" download>${uiIcon("download", 16)} ${g("download")}</a></p>
    <h3 class="hp-card-title">${g("steps_title")}</h3>
    <ol class="modules-guide-steps">
      <li>${g("step_1")}</li>
      <li>${g("step_2")}</li>
      <li>${g("step_3")}</li>
      <li>${g("step_4")}</li>
    </ol>
    <h3 class="hp-card-title">${g("files_title")}</h3>
    <table class="modules-guide-table"><tbody>${files}</tbody></table>
    <h3 class="hp-card-title">${g("folders_title")}</h3>
    <p class="settings-note">${g("folders_note")}</p>
    <table class="modules-guide-table"><tbody>${folders}</tbody></table>
    <p class="settings-note">${g("full_guide")}</p>`;
}

// Kolejność kafli: zapisana przyciskiem „Sortuj”; moduł spoza listy (nowy) staje na końcu.
function orderedModuleTiles() {
  const order = Array.isArray(state.settings?.modulesOrder) ? state.settings.modulesOrder : [];
  const place = (id) => { const at = order.indexOf(id); return at < 0 ? order.length : at; };
  return [...renderModuleTiles(), ...renderInstalledModuleTiles()].sort((a, b) => place(a.id) - place(b.id)).map((tile) => tile.html).join("");
}

// „Sortuj” (Darek 13.12.2026): kursor z czterema strzałkami, przeciągnij kafel i puść, na końcu „Zapisz”.
// Zdarzenia pointer* — tak samo myszą i palcem; z klawiatury: kafel i strzałki.
function bindModulesSort() {
  const grid = document.querySelector("#modulesGrid");
  const start = document.querySelector("#modulesSort");
  if (!grid || !start) return;
  const save = document.querySelector("#modulesSortSave");
  const cancel = document.querySelector("#modulesSortCancel");
  const tiles = () => [...grid.querySelectorAll("[data-module-tile]")];
  let drag = null;   // { tile, ghost, dx, dy, x, y, over }

  const follow = () => {
    drag.ghost.style.left = `${drag.x - drag.dx}px`;
    drag.ghost.style.top = `${drag.y - drag.dy}px`;
    const over = document.elementFromPoint(drag.x, drag.y)?.closest("#modulesGrid [data-module-tile]") || null;
    // Jeden ruch na jedno wejście nad kafel — bez przeskakiwania tam i z powrotem przy kaflach różnej wielkości.
    if (over === drag.over) return;
    drag.over = over;
    if (!over || over === drag.tile) return;
    const list = tiles();
    if (list.indexOf(over) > list.indexOf(drag.tile)) over.after(drag.tile);
    else over.before(drag.tile);
  };
  // Przy górnej i dolnej krawędzi ekranu strona przewija się sama.
  const scroll = () => {
    if (!drag) return;
    if (!document.body.contains(grid)) return drop();
    const step = drag.y < 70 ? -10 : drag.y > window.innerHeight - 70 ? 10 : 0;
    if (step) { window.scrollBy(0, step); follow(); }
    requestAnimationFrame(scroll);
  };
  const drop = () => {
    if (!drag) return;
    drag.tile.classList.remove("is-dragged");
    drag.ghost.remove();
    drag = null;
  };

  start.addEventListener("click", () => {
    grid.classList.add("is-sorting");
    start.hidden = true;
    for (const el of [save, cancel, document.querySelector("#modulesSortHint")]) el.hidden = false;
    tiles().forEach((tile) => {
      [...tile.children].forEach((child) => { child.inert = true; });   // w trakcie sortowania kafel się nie otwiera
      tile.tabIndex = 0;
    });
  });
  grid.addEventListener("pointerdown", (event) => {
    const tile = event.target.closest("[data-module-tile]");
    if (!grid.classList.contains("is-sorting") || drag || !tile || event.button !== 0) return;
    event.preventDefault();
    const box = tile.getBoundingClientRect();
    const ghost = tile.cloneNode(true);
    ghost.removeAttribute("data-module-tile");
    ghost.classList.add("module-tile-ghost");
    ghost.style.width = `${box.width}px`;
    ghost.style.height = `${box.height}px`;
    document.body.appendChild(ghost);
    drag = { tile, ghost, id: event.pointerId, dx: event.clientX - box.left, dy: event.clientY - box.top, x: event.clientX, y: event.clientY, over: tile };
    tile.classList.add("is-dragged");
    grid.setPointerCapture(event.pointerId);
    follow();
    requestAnimationFrame(scroll);
  });
  grid.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    follow();
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    grid.addEventListener(name, (event) => { if (drag?.id === event.pointerId) drop(); });
  }
  grid.addEventListener("keydown", (event) => {
    const tile = event.target;
    if (!grid.classList.contains("is-sorting") || !tile.matches("[data-module-tile]")) return;
    const back = ["ArrowLeft", "ArrowUp"].includes(event.key);
    if (!back && !["ArrowRight", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    if (back) tile.previousElementSibling?.before(tile);
    else tile.nextElementSibling?.after(tile);
    tile.focus();
  });
  cancel.addEventListener("click", () => switchTab("modules"));
  save.addEventListener("click", async () => {
    save.disabled = true;
    try {
      await putSettings({ modulesOrder: tiles().map((tile) => tile.dataset.moduleTile) });
      showToast(t("admin.modules.sort_saved"));
      switchTab("modules");
    } catch (error) {
      save.disabled = false;
      showToast(error.message);
    }
  });
}

function renderModuleTiles() {
  // Kafel modułu z włącznikiem (Darek 7.12.2026): przełącznik on/off w rogu kafla, obok — nie w środku przycisku.
  // Na dole kafla (Darek 9.12.2026): „PIN” — wejście z menu strony za PIN-em Zaplecza; „+menu” — moduł w menu strony. Włącznik modułu jest nadrzędny —
  // przy wyłączonym module „+menu” jest nieaktywny, a moduł znika z menu.
  return MODULES_REGISTRY.map((mod) => {
    const off = !!mod.isOff?.();
    const inMenu = moduleInMenu(mod.id);
    const withPin = moduleInList("pinModules", mod.id);
    const html = `
    <div class="module-tile-wrap${off ? " is-off" : " is-on"}" data-module-tile="${escapeHtml(mod.id)}">
    ${mod.settingKey ? `<label class="module-tile-switch" title="${escapeHtml(t(off ? "admin.modules.switch_off" : "admin.modules.switch_on"))}">
      <span class="sr-only">${escapeHtml(t("admin.modules.switch_on"))}</span>
      <input type="checkbox" role="switch" data-module-switch="${escapeHtml(mod.settingKey)}"${off ? "" : " checked"}>
      <span class="module-switch-track" aria-hidden="true"></span>
    </label>` : ""}
    ${mod.noMenu ? "" : `<div class="module-tile-options">
    <label class="module-tile-menu${off ? " is-disabled" : ""}" title="${escapeHtml(t(off ? "admin.modules.pin_off_module" : withPin ? "admin.modules.pin_on" : "admin.modules.pin_off"))}">
      <span class="module-tile-menu-text">${escapeHtml(t("admin.modules.pin_label"))}</span>
      <input type="checkbox" role="switch" data-module-list="pinModules" data-module-id="${escapeHtml(mod.id)}"${withPin ? " checked" : ""}${off ? " disabled" : ""}>
      <span class="module-switch-track" aria-hidden="true"></span>
    </label>
    <label class="module-tile-menu${off ? " is-disabled" : ""}" title="${escapeHtml(t(off ? "admin.modules.menu_off_module" : inMenu ? "admin.modules.menu_on" : "admin.modules.menu_off"))}">
      <span class="module-tile-menu-text">${escapeHtml(t("admin.modules.menu_label"))}</span>
      <input type="checkbox" role="switch" data-module-list="menuModules" data-module-id="${escapeHtml(mod.id)}"${inMenu ? " checked" : ""}${off ? " disabled" : ""}>
      <span class="module-switch-track" aria-hidden="true"></span>
    </label>
    </div>`}
    <button type="button" class="module-tile" data-module="${escapeHtml(mod.id)}">
      <span class="module-tile-icon">${uiIcon(mod.icon, 28)}</span>
      <span class="module-tile-name">${escapeHtml(IF_I18N.has(`admin.modules.${mod.id}_name`) ? t(`admin.modules.${mod.id}_name`) : IF_I18N.has(`mods.${mod.id}.title`) ? t(`mods.${mod.id}.title`) : mod.name)}</span>
      <span class="module-tile-desc">${escapeHtml(IF_I18N.has(`admin.modules.${mod.id}_desc`) ? t(`admin.modules.${mod.id}_desc`) : IF_I18N.has(`mods.${mod.id}.module_desc`) ? t(`mods.${mod.id}.module_desc`) : mod.desc)}</span>
      ${off ? `<span class="backup-badge">${escapeHtml(t("admin.modules.off"))}</span>` : ""}
    </button>
    </div>
  `;
    return { id: mod.id, html };
  });
}

function bindModulesHubEvents() {
  ensureInstalledModulesLoaded();
  if (modulesHubOpenMod) return bindInstalledModuleCard();
  bindModuleSwitches();
  bindInstalledModuleTiles();
  bindModulesInstaller();
  bindModulesSort();
  document.querySelectorAll("[data-modules-subtab]").forEach((button) => {
    button.addEventListener("click", () => {
      modulesHubSubTab = button.dataset.modulesSubtab;
      if (typeof switchTab === "function") switchTab("modules");
    });
  });
  // „+menu”, „PIN” i „Okienko” zapisują od razu (z PIN-em Zaplecza), tak jak włącznik modułu.
  const messages = { menuModules: ["admin.modules.menu_added", "admin.modules.menu_removed"], pinModules: ["admin.modules.pin_added", "admin.modules.pin_removed"], modalModules: ["admin.modules.modal_added", "admin.modules.modal_removed"] };
  document.querySelectorAll("[data-module-list]").forEach((input) => {
    input.addEventListener("change", async () => {
      const key = input.dataset.moduleList;
      const id = input.dataset.moduleId;
      const list = (Array.isArray(state.settings?.[key]) ? state.settings[key] : []).filter((item) => item !== id);
      if (input.checked) list.push(id);
      input.disabled = true;
      try {
        await putSettings({ [key]: list });
        showToast(t(messages[key][input.checked ? 0 : 1]));
        if (typeof switchTab === "function") switchTab(state.activeTab);
      } catch (error) {
        input.checked = !input.checked;
        input.disabled = false;
        showToast(error.message);
      }
    });
  });
  document.querySelectorAll(".module-tile").forEach((tile) => {
    tile.addEventListener("click", () => {
      const moduleId = tile.dataset.module;
      if (moduleId && typeof switchTab === "function") {
        switchTab(moduleId);
      }
    });
  });
}

// Wywoływane przez zakładki modułów aby wrócić do huba.
function bindModulesBackLink() {
  document.querySelectorAll("[data-modules-back]").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      if (typeof switchTab === "function") {
        switchTab("modules");
      }
    });
  });
}

// Włącznik modułu u góry jego karty (Darek 7.12.2026: „wszystko, co dotyczy modułów, będzie w modułach”).
// settingKey — pole w ustawieniach strony (np. notesEnabled), tip — opis modułu w podpowiedzi „i”,
// inBox — włącznik w zakładce Ustawienia modułu (ramka zamiast osobnej karty),
// texts — skąd napisy włącznika (IF-Pliki mają własne, bo nie są modułem).
// Moduły, u których brak wpisu w ustawieniach = włączony: Tablica widżetów (od 9.12.2026). Był tu Tester portów (teraz paczka ports.zip).
const MODULES_DEFAULT_ON = new Set(["widgetsEnabled"]);
function moduleIsOn(settingKey) {
  const value = state.settings?.[settingKey];
  return MODULES_DEFAULT_ON.has(settingKey) ? value !== false : value === true;
}

// Karta wyłączonego modułu: włącznik i krótka informacja (wspólna dla modułów bez własnej).
function renderModuleDisabled(icon, title, settingKey, tip, note) {
  return `
    <div class="admin-tab-container">
      <a href="#" class="button module-back-link" data-modules-back>${escapeHtml(t("mods.language.back"))}</a>
      ${moduleSwitchHtml(settingKey, tip)}
      <section class="admin-section-card">
        <h2>${uiIcon(icon, 22)} ${escapeHtml(title)}</h2>
        <p class="settings-note">${escapeHtml(note || t("admin.modules.disabled_note"))}</p>
      </section>
    </div>`;
}

function moduleSwitchHtml(settingKey, tip, inBox = false, texts = "admin.modules") {
  const on = moduleIsOn(settingKey);
  return `
    <section class="${inBox ? "hp-box" : "admin-section-card"} module-switch-card${on ? " is-on" : ""}">
      <label class="module-switch">
        <span class="module-switch-text">
          <strong>${escapeHtml(t(`${texts}.${on ? "switch_on" : "switch_off"}`))} ${tip ? infoTip(tip) : ""}</strong>
          <small>${escapeHtml(t(`${texts}.${on ? "switch_on_hint" : "switch_off_hint"}`))}</small>
        </span>
        <input type="checkbox" role="switch" data-module-switch="${escapeHtml(settingKey)}" data-switch-texts="${escapeHtml(texts)}"${on ? " checked" : ""}>
        <span class="module-switch-track" aria-hidden="true"></span>
      </label>
    </section>`;
}

// Przełączenie zapisuje od razu (zapis ustawień wymaga PIN-u Zaplecza) i rysuje kartę od nowa.
function bindModuleSwitches() {
  document.querySelectorAll("[data-module-switch]").forEach((input) => {
    input.addEventListener("change", async () => {
      const key = input.dataset.moduleSwitch;
      input.disabled = true;
      try {
        await putSettings({ [key]: input.checked });
        showToast(t(`${input.dataset.switchTexts || "admin.modules"}.${input.checked ? "switched_on" : "switched_off"}`));
        if (typeof switchTab === "function") switchTab(state.activeTab);
      } catch (error) {
        input.checked = !input.checked;
        input.disabled = false;
        showToast(error.message);
      }
    });
  });
}
