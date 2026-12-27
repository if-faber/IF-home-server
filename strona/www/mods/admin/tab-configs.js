// mods/admin/tab-configs.js — Zaplecze → Konfiguracje (Darek 10.12.2026).
// Strona z kafelkami aplikacji serwera; kafelek otwiera stronę konfiguracji tej aplikacji
// (IF-Pliki → foldery i udostępnianie; potem np. Dokumenty domowe itd.).
// Nowa aplikacja: wpis w CONFIG_APPS + jej zakładka w admin.js (TAB_IDS, CONFIG_SUBTAB_IDS, switchTab).

const CONFIG_APPS = [
  { id: "if-pliki", icon: "folder-open", name: "mods.pliki.title", desc: "mods.pliki.config_desc", settingKey: "filesEnabled" },
  { id: "siec", icon: "monitor", name: "mods.siec.title", desc: "mods.siec.config_desc" }
];

function renderConfigsTab() {
  // settingKey — aplikacja z włącznikiem w swoim panelu; wyłączona ma na kaflu dopisek „Wyłączony”.
  const isOff = (app) => Boolean(app.settingKey) && !moduleIsOn(app.settingKey);
  const tiles = CONFIG_APPS.map((app) => `
    <div class="module-tile-wrap ${isOff(app) ? "is-off" : "is-on"}">
      <button type="button" class="module-tile" data-config-app="${escapeHtml(app.id)}">
        <span class="module-tile-icon">${uiIcon(app.icon, 28)}</span>
        <span class="module-tile-name">${escapeHtml(t(app.name))}</span>
        <span class="module-tile-desc">${escapeHtml(t(app.desc))}</span>
        ${isOff(app) ? `<span class="backup-badge">${escapeHtml(t("admin.modules.off"))}</span>` : ""}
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

// [Przerwij] (Darek 10.12.2026): zdejmuje zlecenie dla serwera, którego zadanie if-aplikacje jeszcze nie odebrało.
// Zwraca true, gdy coś zdjęto. Zadania, które już ruszyło, nie przerywamy — serwer odpowie, że trzeba poczekać.
async function appsCancelRequest() {
  try {
    const data = await request("/api/apps/request/cancel", { method: "POST", body: "{}" });
    showToast(t(data.nothing ? "admin.configs.cancel_nothing" : "admin.configs.cancel_done"));
    return !data.nothing;
  } catch (error) {
    showToast(error.message);
    return false;
  }
}

// „Trwa inna praca” przy kliknięciu → pytanie, czy przerwać czekające zlecenie. True = obsłużone.
async function appsBusyOffer(error) {
  if (!["apps_busy", "apps_busy_install"].includes(error?.code)) return false;
  const ok = await ifConfirm(t("admin.configs.cancel_question"), { okLabel: t("admin.configs.cancel"), danger: true });
  if (ok) await appsCancelRequest();
  return true;
}

function appsCancelButtonHtml() {
  return `<button type="button" class="button" data-apps-cancel>${escapeHtml(t("admin.configs.cancel"))}</button>`;
}
