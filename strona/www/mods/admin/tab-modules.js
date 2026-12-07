// tab-modules.js — Zakładka "Moduły": hub z kafelkami modułów IF-startpage (mods/admin)
// Wprowadzone w v0.4.2. Każdy kafelek to nakładka na usługę self-hosted, opisana
// w Claude-Docs/WIZJA-ARCHITEKTURA-MYHOME.md. Kliknięcie kafelka otwiera pełne
// ustawienia danego modułu (istniejący routing switchTab), z przyciskiem powrotu.

// Rejestr modułów widocznych w hubie. Nowe moduły (Mój Garaż, HomeOffice, ...)
// dopisujemy tutaj dopiero gdy faktycznie powstaną w kodzie — do tego czasu
// nie pokazujemy dla nich kafelków/placeholderów (ustalone z użytkownikiem).
const MODULES_REGISTRY = [
  {
    id: "kiosk",
    icon: "monitor",
    settingKey: "kioskEnabled",
    isOff: () => !moduleIsOn("kioskEnabled"),
    name: "Kiosk Serwera",   // zapas; napis z admin.modules.kiosk_name / _desc
    desc: "Tablet ze statusem serwera — temperatury, dyski, alerty, żywy podgląd kontenerów (styl ctop), status kontenerów i radio internetowe."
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
    id: "ports",
    icon: "search",
    settingKey: "portsEnabled",
    isOff: () => !moduleIsOn("portsEnabled"),
    name: "Tester portów",
    desc: "Pule portów według rodzaju aplikacji i sprawdzenie, czy port na serwerze jest wolny."
  }
];

function renderModulesHubTab() {
  // Kafel modułu z włącznikiem (Darek 7.12.2026): przełącznik on/off w rogu kafla, obok — nie w środku przycisku.
  const tiles = MODULES_REGISTRY.map((mod) => `
    <div class="module-tile-wrap${mod.isOff?.() ? " is-off" : " is-on"}">
    ${mod.settingKey ? `<label class="module-tile-switch" title="${escapeHtml(t(mod.isOff() ? "admin.modules.switch_off" : "admin.modules.switch_on"))}">
      <span class="sr-only">${escapeHtml(t("admin.modules.switch_on"))}</span>
      <input type="checkbox" role="switch" data-module-switch="${escapeHtml(mod.settingKey)}"${mod.isOff() ? "" : " checked"}>
      <span class="module-switch-track" aria-hidden="true"></span>
    </label>` : ""}
    <button type="button" class="module-tile" data-module="${escapeHtml(mod.id)}">
      <span class="module-tile-icon">${uiIcon(mod.icon, 28)}</span>
      <span class="module-tile-name">${escapeHtml(IF_I18N.has(`admin.modules.${mod.id}_name`) ? t(`admin.modules.${mod.id}_name`) : IF_I18N.has(`mods.${mod.id}.title`) ? t(`mods.${mod.id}.title`) : mod.name)}</span>
      <span class="module-tile-desc">${escapeHtml(IF_I18N.has(`admin.modules.${mod.id}_desc`) ? t(`admin.modules.${mod.id}_desc`) : IF_I18N.has(`mods.${mod.id}.module_desc`) ? t(`mods.${mod.id}.module_desc`) : mod.desc)}</span>
      ${mod.isOff?.() ? `<span class="backup-badge">${escapeHtml(t("admin.modules.off"))}</span>` : ""}
    </button>
    </div>
  `).join("");

  return `
    <div class="admin-tab-container">
      <section class="admin-section-card">
        <h2>${uiIcon("modules", 22)} ${escapeHtml(t("admin.modules.title"))}</h2>
        <p class="settings-note">${escapeHtml(t("admin.modules.intro"))}</p>
        <div class="modules-hub-grid" style="margin-top: 18px;">
          ${tiles}
        </div>
      </section>
    </div>
  `;
}

function bindModulesHubEvents() {
  bindModuleSwitches();
  document.querySelectorAll(".module-tile").forEach((tile) => {
    tile.addEventListener("click", () => {
      const moduleId = tile.dataset.module;
      if (moduleId && typeof switchTab === "function") {
        switchTab(moduleId);
      }
    });
  });
}

// Wywoływane przez zakładki modułów (np. Kiosk) aby wrócić do huba.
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
// inBox — włącznik w zakładce Ustawienia modułu (ramka zamiast osobnej karty).
// Kiosk i Tester portów działały zawsze — u nich brak wpisu w ustawieniach = włączony.
const MODULES_DEFAULT_ON = new Set(["kioskEnabled", "portsEnabled"]);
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

function moduleSwitchHtml(settingKey, tip, inBox = false) {
  const on = moduleIsOn(settingKey);
  return `
    <section class="${inBox ? "hp-box" : "admin-section-card"} module-switch-card${on ? " is-on" : ""}">
      <label class="module-switch">
        <span class="module-switch-text">
          <strong>${escapeHtml(t(on ? "admin.modules.switch_on" : "admin.modules.switch_off"))} ${tip ? infoTip(tip) : ""}</strong>
          <small>${escapeHtml(t(on ? "admin.modules.switch_on_hint" : "admin.modules.switch_off_hint"))}</small>
        </span>
        <input type="checkbox" role="switch" data-module-switch="${escapeHtml(settingKey)}"${on ? " checked" : ""}>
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
        showToast(t(input.checked ? "admin.modules.switched_on" : "admin.modules.switched_off"));
        if (typeof switchTab === "function") switchTab(state.activeTab);
      } catch (error) {
        input.checked = !input.checked;
        input.disabled = false;
        showToast(error.message);
      }
    });
  });
}
