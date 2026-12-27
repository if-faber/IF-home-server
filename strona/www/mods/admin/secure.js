// secure.js — Logowanie i autoryzacja Zaplecza IF-startpage (mods/admin)

async function unlockAdmin(e) {
  if (e && e.preventDefault) e.preventDefault();
  const input = document.querySelector("#adminPinInput");
  const pin = String(input?.value || "").trim();
  
  if (!pin) {
    return showToast(t("admin.messages.login_enter_pin"));
  }

  try {
    const opened = await request("/api/admin/unlock", {
      method: "POST",
      body: JSON.stringify({ pin, admin: pinAdminOnly })
    });
    if (opened.user) {
      await accountLoad();
      if (!state.userMode) await enterUserMode();
      else hidePinDialog();
      return;
    }
    leaveUserMode();

    setStoredAdminPin(pin);

    const [settingsData, themeData, adminThemeData] = await Promise.all([
      request("/api/dashboard/settings").catch(() => ({ settings: {} })),
      request("/api/dashboard/theme").catch(() => ({ theme: {} })),
      request("/api/admin/theme").catch(() => ({ theme: {} }))
    ]);

    state.settings = settingsData.settings || {};
    state.theme = themeData.theme || {};
    if (typeof useAdminThemes === "function") useAdminThemes(adminThemeData);

    hidePinDialog();
    document.querySelector("#adminDashboard").style.display = "grid";

    const savedTab = sessionStorage.getItem("homedash.admin.activeTab") || state.activeTab || "homepage";
    if (typeof switchTab === "function") {
      switchTab(savedTab);
    }
    showToast(t("admin.messages.login_ok"));
  } catch (error) {
    clearStoredAdminPin(true);
    if (input) {
      input.value = "";
      input.focus();
    }
    showToast(error.message || t("admin.messages.login_bad_pin"));
  }
}

// Zaplecze użytkownika (Darek 25.12.2026): zwykłemu użytkownikowi logowanie albo własny PIN otwiera tylko Profil. To jedynie widok —
// resztę Zaplecza chroni serwer, który bez PIN-u administratora odrzuca zapytania.
let pinAdminOnly = false;

async function enterUserMode() {
  state.userMode = true;
  idleTouch();
  document.body.classList.add("is-user-mode");
  const [settingsData, adminThemeData] = await Promise.all([
    request("/api/dashboard/settings").catch(() => ({ settings: {} })),
    request("/api/admin/theme").catch(() => ({ theme: {} }))
  ]);
  state.settings = settingsData.settings || {};
  if (typeof useAdminThemes === "function") useAdminThemes(adminThemeData);
  hidePinDialog();
  document.querySelector("#adminDashboard").style.display = "grid";
  switchTab("users");
}

function leaveUserMode() {
  state.userMode = false;
  document.body.classList.remove("is-user-mode");
}

document.querySelector("#userModeUnlock")?.addEventListener("click", () => showPinDialog(true));

// Pod polem PIN: kto jest zalogowany i czyj PIN podać, a gdy go nie ma albo nie pamięta — hasło.
function renderPinHelp() {
  let box = document.querySelector("#pinHelp");
  if (!box) {
    document.querySelector("#pinForm menu").insertAdjacentHTML("beforebegin", `<div id="pinHelp" class="account-note"></div>`);
    box = document.querySelector("#pinHelp");
    box.addEventListener("click", (event) => { if (event.target.closest("[data-pin-login]")) accountOpen("", true); });
  }
  const user = account.user;
  const label = !user ? "pin_login" : user.hasPin ? "pin_forgot" : "pin_password";
  box.innerHTML = pinAdminOnly && !(user?.admin && user.hasPin) ? `<p>${acT("pin_help_admin")}</p>`
    : `<p>${user ? acT(user.hasPin ? "pin_help_user" : "pin_help_none", { name: user.name }) : acT("pin_help")}</p>
      <p><button type="button" class="button" data-pin-login>${acT(label)}</button></p>`;
}

// Zmiana zalogowania: „Wyloguj” zamyka Zaplecze, a hasło podane w okienku PIN otwiera je: superadminowi całe, użytkownikowi Profil.
window.addEventListener("if-account", (event) => {
  const dashboard = document.querySelector("#adminDashboard"), shown = dashboard.style.display === "grid";
  if (shown && !account.user && !getStoredAdminPin()) {
    leaveUserMode();
    dashboard.style.display = "none";
    showPinDialog();
  } else if (event.detail === "login" && !shown && account.user?.open) {
    if (account.user.admin) {
      if (!account.user.hasPin) sessionStorage.setItem("homedash.admin.activeTab", "users");   // tam ustawia się własny PIN
      autoUnlockIfStored();
    } else if (!pinAdminOnly) enterUserMode();
  }
});

// Serwer odrzucił zapytanie z otwartego Zaplecza: gdy nie zna już sesji (np. restart strony), wraca okienko PIN.
// Sesję sprawdzamy, bo tym samym kodem serwer odpowiada na błędny PIN wpisany w formularzu.
window.addEventListener("if-pin-rejected", async () => {
  const dashboard = document.querySelector("#adminDashboard");
  if (dashboard.style.display !== "grid" || state.userMode) return;
  try {
    if ((await request("/api/admin/session")).loggedIn) return setStoredAdminPin("1");
  } catch { return; }
  if (dashboard.style.display !== "grid") return;   // inne zapytanie już zablokowało
  dashboard.style.display = "none";
  showPinDialog();
});

// Okienko PIN Zaplecza (wspólne ze stroną): pokazanie i schowanie. adminOnly — liczy się tylko PIN administratora.
async function showPinDialog(adminOnly = false) {
  pinAdminOnly = adminOnly === true;
  if (!pinAdminOnly) await accountLoad();
  renderPinHelp();
  const dialog = document.querySelector("#pinDialog");
  const input = document.querySelector("#adminPinInput");
  if (input) input.value = "";
  if (dialog && !dialog.open) dialog.showModal();
  input?.focus();
}

function hidePinDialog() {
  const dialog = document.querySelector("#pinDialog");
  if (dialog?.open) dialog.close();
}

// Wejście do Zaplecza: czy serwer zna sesję tej przeglądarki (v0.7.7 — klucz w ciasteczku, PIN nie jest zapisany).
async function autoUnlockIfStored() {
  if (!getStoredAdminPin()) {
    await accountLoad();
    // Użytkownik bez uprawnień do Zaplecza widzi od razu swój Profil; superadmin podaje PIN.
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (account.user?.open && !account.user.admin && (tab === "users" || tab === "profile")) return enterUserMode();
    return showPinDialog();
  }

  try {
    const session = await request("/api/admin/session");
    if (!session.loggedIn) throw new Error("no_session");

    const [settingsData, themeData, adminThemeData] = await Promise.all([
      request("/api/dashboard/settings").catch(() => ({ settings: {} })),
      request("/api/dashboard/theme").catch(() => ({ theme: {} })),
      request("/api/admin/theme").catch(() => ({ theme: {} }))
    ]);

    state.settings = settingsData.settings || {};
    state.theme = themeData.theme || {};
    if (typeof useAdminThemes === "function") useAdminThemes(adminThemeData);

    hidePinDialog();
    document.querySelector("#adminDashboard").style.display = "grid";

    const savedTab = sessionStorage.getItem("homedash.admin.activeTab") || state.activeTab || "homepage";
    if (typeof switchTab === "function") {
      switchTab(savedTab);
    }
  } catch {
    clearStoredAdminPin(true);
    showPinDialog();
  }
}

function logoutAdmin() {
  if (state.userMode) return accountLogout();
  clearStoredAdminPin();
  document.querySelector("#adminDashboard").style.display = "none";
  showPinDialog();
  showToast(t("admin.messages.logged_out"));
}

window.unlockAdmin = unlockAdmin;
window.autoUnlockIfStored = autoUnlockIfStored;
window.logoutAdmin = logoutAdmin;
