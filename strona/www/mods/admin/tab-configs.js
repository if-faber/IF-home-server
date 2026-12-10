// mods/admin/tab-configs.js — Zaplecze → Konfiguracje (Darek 10.12.2026).
// Strona z kafelkami aplikacji serwera; kafelek otwiera stronę konfiguracji tej aplikacji
// (Quantum → panel Quantum z zakładkami; potem np. Dokumenty domowe itd.).
// Nowa aplikacja: wpis w CONFIG_APPS + jej zakładka w admin.js (TAB_IDS, CONFIG_SUBTAB_IDS, switchTab).

const CONFIG_APPS = [
  { id: "quantum", icon: "folder-open", name: "mods.quantum.title", desc: "mods.quantum.config_desc" },
  { id: "siec", icon: "monitor", name: "mods.siec.title", desc: "mods.siec.config_desc" }
];

function renderConfigsTab() {
  const tiles = CONFIG_APPS.map((app) => `
    <div class="module-tile-wrap is-on">
      <button type="button" class="module-tile" data-config-app="${escapeHtml(app.id)}">
        <span class="module-tile-icon">${uiIcon(app.icon, 28)}</span>
        <span class="module-tile-name">${escapeHtml(t(app.name))}</span>
        <span class="module-tile-desc">${escapeHtml(t(app.desc))}</span>
      </button>
    </div>`).join("");
  return `
    <div class="admin-tab-container">
      <section class="admin-section-card">
        <p class="settings-note">${escapeHtml(t("admin.configs.intro"))}</p>
        <div class="modules-hub-grid" style="margin-top: 18px;">${tiles}</div>
      </section>
    </div>`;
}

function bindConfigsTabEvents() {
  document.querySelectorAll("[data-config-app]").forEach((tile) => {
    tile.addEventListener("click", () => {
      if (typeof switchTab === "function") switchTab(tile.dataset.configApp);
    });
  });
}

// Strony konfiguracji aplikacji: „← Wróć do Konfiguracji”.
function configsBackLinkHtml() {
  return `<a href="#" class="button module-back-link" data-configs-back>${escapeHtml(t("admin.configs.back"))}</a>`;
}

function bindConfigsBackLink() {
  document.querySelectorAll("[data-configs-back]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      if (typeof switchTab === "function") switchTab("configs");
    });
  });
}
