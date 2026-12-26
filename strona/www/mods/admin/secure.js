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

// Zaplecze użytkownika (Darek 25.12.2026): własny PIN albo hasło otwiera tylko Profil tej osoby. To jedynie widok —
// resztę Zaplecza chroni serwer, który bez PIN-u administratora odrzuca zapytania.
let pinAdminOnly = false;

async function enterUserMode() {
  state.userMode = true;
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

// Pod polem PIN: droga dla osoby bez PIN-u administratora (hasło, a gdy Profil jest już otwarty — od razu Profil).
function renderPinHelp() {
  let box = document.querySelector("#pinHelp");
  if (!box) {
    document.querySelector("#pinForm menu").insertAdjacentHTML("beforebegin", `<div id="pinHelp" class="account-note"></div>`);
    box = document.querySelector("#pinHelp");
    box.addEventListener("click", (event) => {
      if (event.target.closest("[data-pin-profile]")) enterUserMode();
      if (event.target.closest("[data-pin-login]")) accountOpen("", true);
    });
  }
  const user = account.user;
  box.innerHTML = pinAdminOnly ? `<p>${acT("pin_help_admin")}</p>`
    : `<p>${acT("pin_help")}</p><p>${user?.open ? `<button type="button" class="button" data-pin-profile>${acT("pin_open_profile", { name: user.name })}</button>`
      : `<button type="button" class="button" data-pin-login>${acT(user ? "pin_forgot" : "pin_login")}</button>`}</p>`;
}

window.addEventListener("if-account", () => {
  if (state.userMode && !account.user) {
    leaveUserMode();
    document.querySelector("#adminDashboard").style.display = "none";
    showPinDialog();
  } else if (document.querySelector("#pinDialog")?.open && !pinAdminOnly && account.user?.open) enterUserMode();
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
    if (state.activeTab === "users" && account.user?.open && !account.user.admin) return enterUserMode();   // superadmin: lista po PIN-ie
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
