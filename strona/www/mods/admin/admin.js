// admin.js — Główne Zaplecze Administracyjne IF-startpage (Router i Inicjalizacja: mods/admin)

const state = {
  adminPin: null,
  activeTab: "homepage", // helper, alerts, homepage, modules, apps, admin-theme
  theme: {},
  settings: {},

  // Admin Theme State (Uproszczony - pojedynczy motyw)
  adminTheme: {}
};

window.state = state;

const TAB_IDS = ["helper", "alerts", "notifications", "live", "homepage", "modules", "widgets", "language", "notes", "proxy", "apps", "backup", "configs", "if-pliki", "siec", "users", "admin-theme"];

// Zakładki-moduły dostępne wyłącznie przez hub "Moduły" (tab-modules.js) —
// nie mają własnego przycisku w sidebarze, więc podświetlają przycisk "tab-modules".
const MODULE_SUBTAB_IDS = ["widgets", "language", "notes", "proxy"];

// Moduł „Tłumacz” (mods/language) — skrypt wczytywany dopiero przy otwarciu karty i tylko gdy moduł jest włączony.
const TRANSLATOR_SCRIPT = "../language/language.js?v=0.7-m1";
let translatorLoading = null;

function loadTranslatorModule() {
  if (typeof renderLanguageTab === "function") return Promise.resolve();
  if (!translatorLoading) {
    translatorLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = TRANSLATOR_SCRIPT;
      script.onload = resolve;
      script.onerror = () => { translatorLoading = null; reject(new Error(t("mods.language.load_failed"))); };
      document.head.appendChild(script);
    });
  }
  return translatorLoading;
}

function renderLanguageDisabled() {
  return `
    <div class="admin-tab-container">
      <a href="#" class="button module-back-link" data-modules-back>${escapeHtml(t("mods.language.back"))}</a>
      ${moduleSwitchHtml("translatorEnabled", t("admin.general.translator_tip"))}
      <section class="admin-section-card">
        <h2>${uiIcon("languages", 22)} ${escapeHtml(t("admin.sidebar.title_language"))}</h2>
        <p class="settings-note">${escapeHtml(t("mods.language.disabled"))}</p>
      </section>
    </div>`;
}

// Tab Switching Router
function switchTab(tabId) {
  // Dawna zakładka „Aktualizacje” → Aplikacje (Darek 9.11.2026).
  if (tabId === "updates") tabId = "apps";
  if (tabId === "pliki") tabId = "if-pliki";   // dawny moduł IF-Pliki (Darek 27.12.2026)
  if (tabId === "profile" || state.userMode) tabId = "users";   // dawny Profil; własny PIN otwiera tylko tę zakładkę (secure.js)
  // Zakładki mogą uruchamiać własne odpytywanie na żywo (np. Statystyki Live);
  // sprzątamy po poprzedniej zakładce, zanim podmienimy #tabContent.
  if (typeof window.__activeTabCleanup === "function") {
    window.__activeTabCleanup();
  }
  window.__activeTabCleanup = null;

  // „Wygląd Zaplecza” tylko przy wyglądzie „Własny” (Ustawienia ogólne → Wygląd strony).
  const customLook = (state.settings?.appearance || "custom") === "custom";
  const adminThemeButton = document.querySelector("#tab-admin-theme");
  if (adminThemeButton) adminThemeButton.hidden = !customLook;
  if (tabId === "admin-theme" && !customLook) tabId = "helper";

  state.activeTab = tabId;
  sessionStorage.setItem("homedash.admin.activeTab", tabId);

  // Strony konfiguracji aplikacji (IF-Pliki…) podświetlają w menu „Konfiguracje”.
  const CONFIG_SUBTAB_IDS = ["if-pliki", "siec"];
  const activeNavId = MODULE_SUBTAB_IDS.includes(tabId) ? "modules" : CONFIG_SUBTAB_IDS.includes(tabId) ? "configs" : tabId;
  TAB_IDS.forEach((id) => {
    const btn = document.querySelector(`#tab-${id}`);
    if (btn) btn.classList.toggle("active", id === activeNavId);
  });

  const content = document.querySelector("#tabContent");
  const title = document.querySelector("#tabTitle");
  // Tytuł zakładki z ikoną Lucide — ta sama, co przy przycisku w menu.
  const setTabTitle = (icon, text) => {
    title.innerHTML = `${typeof uiIcon === "function" ? uiIcon(icon, 24) : ""}<span>${escapeHtml(text)}</span>`;
  };

  if (tabId === "helper") {
    setTabTitle("settings", t("admin.sidebar.title_general"));
    content.innerHTML = renderHelperTab();
    bindHelperEvents();
  } else if (tabId === "alerts") {
    setTabTitle("alerts", t("admin.sidebar.title_alerts"));
    content.innerHTML = renderAlertsTab();
    bindAlertsEvents();
  } else if (tabId === "notifications") {
    // Powiadomienia (Darek 10.12.2026): samolocik obok dzwonka — mods/admin/tab-notifications.js.
    setTabTitle("send", t("admin.sidebar.title_notifications"));
    content.innerHTML = renderNotificationsTab();
    bindNotificationsTabEvents();
  } else if (tabId === "live") {
    setTabTitle("status", t("admin.sidebar.title_live"));
    content.innerHTML = renderLiveTab();
    bindLiveEvents();
  } else if (tabId === "homepage") {
    setTabTitle("page", t("admin.sidebar.title_homepage"));
    content.innerHTML = renderHomepageTab();
    bindHomepageEvents();
  } else if (tabId === "modules") {
    setTabTitle("modules", t("admin.sidebar.title_modules"));
    content.innerHTML = renderModulesHubTab();
    bindModulesHubEvents();
  } else if (tabId === "widgets") {
    // Tablica widżetów (mods/widgets, Darek 9.12.2026): zakładki Widżety i Ustawienia.
    setTabTitle("columns", t("mods.widgets.title"));
    content.innerHTML = renderWidgetsTab();
    bindWidgetsTabEvents();
  } else if (tabId === "notes") {
    // Szybkie notatki (Darek 7.12.2026): włącznik, lista i ustawienia; wyłączony moduł — sam włącznik.
    setTabTitle("sticky-note", t("mods.notes.title"));
    if (!state.settings?.notesEnabled) {
      content.innerHTML = renderNotesDisabled();
      if (typeof bindModulesBackLink === "function") bindModulesBackLink();
    } else {
      content.innerHTML = renderNotesTab();
      bindNotesTabEvents();
    }
    bindModuleSwitches();
  } else if (tabId === "proxy") {
    // Proxy (Darek 26.12.2026): nazwy aplikacji zamiast numerów (mods/proxy/tab-proxy.js).
    setTabTitle("route", t("mods.proxy.title"));
    if (!state.settings?.proxyEnabled) {
      content.innerHTML = renderModuleDisabled("route", t("mods.proxy.title"), "proxyEnabled", t("mods.proxy.module_desc"), t("mods.proxy.disabled"));
      if (typeof bindModulesBackLink === "function") bindModulesBackLink();
      bindModuleSwitches();
    } else {
      content.innerHTML = renderProxyTab();
      bindProxyTabEvents();
    }
  } else if (tabId === "language") {
    setTabTitle("languages", t("admin.sidebar.title_language"));
    if (!state.settings?.translatorEnabled) {
      content.innerHTML = renderLanguageDisabled();
      if (typeof bindModulesBackLink === "function") bindModulesBackLink();
      bindModuleSwitches();
    } else if (typeof renderLanguageTab === "function") {
      content.innerHTML = renderLanguageTab();
      bindLanguageEvents();
      bindModuleSwitches();
    } else {
      content.innerHTML = `<div class="admin-tab-container"><div class="empty">${escapeHtml(t("mods.language.loading"))}</div></div>`;
      loadTranslatorModule()
        .then(() => { if (state.activeTab === "language") switchTab("language"); })
        .catch((error) => showToast(error.message));
    }
  } else if (tabId === "apps") {
    setTabTitle("package", t("admin.sidebar.title_apps"));
    content.innerHTML = renderAppsTab();
    bindAppsEvents();
  } else if (tabId === "backup") {
    setTabTitle("save", t("admin.sidebar.title_backup"));
    content.innerHTML = renderBackupTab();
    bindBackupEvents();
  } else if (tabId === "configs") {
    // Konfiguracje (Darek 10.12.2026): kafelki aplikacji serwera (mods/admin/tab-configs.js).
    setTabTitle("sliders-horizontal", t("admin.sidebar.title_configs"));
    content.innerHTML = renderConfigsTab();
    bindConfigsTabEvents();
  } else if (tabId === "if-pliki") {
    // Konfiguracje → kafelek IF-Pliki: foldery i udostępnianie (mods/pliki), w miejscu dawnego panelu Quantum.
    setTabTitle("folder-open", t("mods.pliki.title"));
    content.innerHTML = renderPlikiTab();
    bindPlikiTabEvents();
  } else if (tabId === "siec") {
    // Konfiguracje → kafelek Sieć domowa: krąg domowych serwerów (mods/siec).
    setTabTitle("monitor", t("mods.siec.title"));
    content.innerHTML = renderSiecTab();
    bindSiecTabEvents();
  } else if (tabId === "users") {
    setTabTitle("users", t("page.account.users"));
    content.innerHTML = renderUsersTab();
    bindUsersTabEvents();
  } else if (tabId === "admin-theme") {
    setTabTitle("appearance", t("admin.sidebar.title_admin_theme"));
    content.innerHTML = renderAdminThemeTab();
    bindAdminThemeEvents();
  }
}

// ─── ☰ Chowanie menu Zaplecza (jak na stronie głównej) ───────────────────────
// Komputer: wybór zapamiętany. Telefon / wąski ekran: menu startuje schowane, ☰ je otwiera,
// a wybranie karty chowa je z powrotem (Darek 11.11.2026: „na telefonie nic nie widać”).
const NARROW_SCREEN = "(max-width: 900px)";

function isNarrowScreen() {
  return window.matchMedia(NARROW_SCREEN).matches;
}

function setAdminSidebarHidden(hidden) {
  document.querySelector("#adminDashboard")?.classList.toggle("sidebar-hidden", hidden);
  if (!isNarrowScreen()) {
    try { localStorage.setItem("ifs.adminSidebarHidden", hidden ? "1" : "0"); } catch {}
  }
}

function bindAdminMenuToggle() {
  const button = document.querySelector("#adminMenuToggle");
  if (!button) return;
  if (typeof uiIcon === "function") button.innerHTML = uiIcon("menu", 22);
  let saved = false;
  try { saved = localStorage.getItem("ifs.adminSidebarHidden") === "1"; } catch {}
  setAdminSidebarHidden(isNarrowScreen() || saved);
  button.addEventListener("click", () => {
    const dashboard = document.querySelector("#adminDashboard");
    setAdminSidebarHidden(!dashboard.classList.contains("sidebar-hidden"));
  });
}

// Ikony Lucide w menu Zaplecza (atrybut data-icon przy przycisku).
function renderNavIcons() {
  if (typeof uiIcon !== "function") return;
  document.querySelectorAll(".admin-sidebar [data-icon]").forEach((el) => {
    if (el.querySelector(".ui-icon")) return;
    el.insertAdjacentHTML("afterbegin", uiIcon(el.dataset.icon, 18));
  });
}

// Wersja IF-startpage pod nazwą „Zaplecze” (numer obrazu; obraz lokalny = „tester”).
function loadAppVersion() {
  request("/api/app/version").then((data) => {
    const el = document.querySelector("#adminAppVersion");
    if (!el || !data?.version) return;
    el.textContent = data.local ? `${t("admin.sidebar.version_tester")} (${data.version})` : data.version;
    el.title = data.local ? t("admin.sidebar.version_tester_tip") : t("admin.sidebar.version_tip");
  }).catch(() => {});
}

// Wersja if-server pod wersją strony (Darek 31.12.2026).
function loadServerVersion() {
  request("/api/system/if-server").then((data) => {
    const el = document.querySelector("#adminServerVersion");
    if (el && data?.installed) el.textContent = data.installed;
  }).catch(() => {});
}

function init() {
  renderNavIcons();
  loadAppVersion();
  loadServerVersion();
  if (typeof bindAdminModeToggle === "function") bindAdminModeToggle();
  // Okienko PIN — to samo co na stronie głównej. Zamknięcie bez odblokowania (Anuluj, ×, Esc) = powrót na stronę.
  document.querySelector("#adminApp").insertAdjacentHTML("beforeend", pinDialogHtml());
  const pinDialog = document.querySelector("#pinDialog");
  pinDialog.addEventListener("close", () => {
    if (!getStoredAdminPin() && !state.userMode) window.location.href = "../../";
  });
  document.querySelector("#pinForm")?.addEventListener("submit", unlockAdmin);

  TAB_IDS.forEach((id) => {
    document.querySelector(`#tab-${id}`)?.addEventListener("click", () => {
      switchTab(id);
      // Na telefonie po wybraniu karty menu się chowa, żeby było widać treść.
      if (isNarrowScreen()) setAdminSidebarHidden(true);
    });
  });
  bindAdminMenuToggle();

  // Globalna obsługa zamykania modali
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.closest("dialog")?.close();
    });
  });

  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
  });

  // Obsługa bezpośredniego przejścia z URL np. ?tab=alerts lub #alerts
  const urlParams = new URLSearchParams(window.location.search);
  let requestedTab = urlParams.get("tab") || window.location.hash.replace("#", "");
  if (requestedTab === "profile") requestedTab = "users";   // dawny adres Profilu
  if (requestedTab && (TAB_IDS.includes(requestedTab) || ["updates", "pliki"].includes(requestedTab))) {
    state.activeTab = requestedTab;
    sessionStorage.setItem("homedash.admin.activeTab", requestedTab);
  }

  // Wczytanie motywu dla spójnego wyglądu ekranu blokady i modali
  Promise.all([
    request("/api/dashboard/theme").catch(() => ({ theme: {} })),
    request("/api/admin/theme").catch(() => ({ theme: {} }))
  ]).then(([themeData, adminThemeData]) => {
    state.theme = themeData.theme || {};
    if (typeof useAdminThemes === "function") useAdminThemes(adminThemeData);
  }).catch(() => {});

  if (typeof autoUnlockIfStored === "function") {
    autoUnlockIfStored();
  }

  // Zamek czasowy (Ustawienia ogólne): po braku aktywności — wylogowanie i okienko PIN.
  initIdleLock((minutes) => {
    if (state.userMode) { leaveUserMode(); fetch("/api/admin/logout", { method: "POST", keepalive: true }).catch(() => {}); }
    document.querySelector("#adminDashboard").style.display = "none";
    showPinDialog();
    showToast(t("admin.messages.idle_logged_out", { minutes }));
  });
}

window.addEventListener("DOMContentLoaded", init);

// Działy menu zwijane kliknięciem w nazwę (Darek 30.12.2026): „Serwer” i „Ustawienia”, rozwinięty jeden naraz.
// „Treść strony” ze „Stronami i sekcjami” jest zawsze widoczna.
(() => {
  const nav = document.querySelector(".admin-nav");
  if (!nav) return;
  const KEY = "if-admin-menu-dzial";
  const groups = [...nav.querySelectorAll(".admin-nav-group")].filter((g) => g.dataset.t !== "admin.sidebar.group_content");
  const items = (group) => {
    const list = [];
    for (let el = group.nextElementSibling; el && !el.classList.contains("admin-nav-group"); el = el.nextElementSibling) list.push(el);
    return list;
  };
  const active = () => groups.find((g) => items(g).some((el) => el.classList.contains("active")))?.dataset.t || "";
  let opened = null;
  try { opened = localStorage.getItem(KEY); } catch {}
  if (opened === null) opened = groups[0]?.dataset.t || "";
  let last = "";
  const render = () => {
    const current = active();
    if (current && current !== last) opened = current;   // po przejściu do pozycji jej dział się otwiera
    last = current;
    groups.forEach((group) => {
      const open = group.dataset.t === opened;
      group.setAttribute("aria-expanded", String(open));
      items(group).forEach((el) => el.classList.toggle("is-folded", !open));
    });
    try { localStorage.setItem(KEY, opened); } catch {}
  };
  const flip = (group) => {
    opened = opened === group.dataset.t ? "" : group.dataset.t;
    render();
  };
  groups.forEach((group) => {
    group.setAttribute("role", "button");
    group.tabIndex = 0;
    group.addEventListener("click", () => flip(group));
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); flip(group); }
    });
  });
  new MutationObserver(render).observe(nav, { subtree: true, attributes: true, attributeFilter: ["class"] });
  render();
})();

// „Narzędzia” — strona laboratorium w nowej karcie (tylko gdy serwer ją zgłasza).
fetch("/api/lab").then((r) => (r.ok ? r.json() : null)).then((lab) => {
  const button = document.querySelector("#navLabTools");
  if (!button || !lab?.narzedziaAdres) return;
  button.addEventListener("click", () => window.open(lab.narzedziaAdres, "_blank", "noopener"));
  button.hidden = false;
}).catch(() => {});
