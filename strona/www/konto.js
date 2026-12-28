// konto.js — ikonka logowania w stopce menu i okienko logowania (Darek 25.12.2026). Wspólne dla strony i Zaplecza (Profil).
// Domownik loguje się kontem Samby tego serwera na 12 godzin. Superadminowi otwiera to też Zaplecze; po bezczynności wraca się PIN-em (Darek 26.12.2026).
// Serwer: www-helper/konto.js. Napisy: page.account.

const account = { user: null };
const acT = (key, vars) => escapeHtml(t(`page.account.${key}`, vars));
const acError = (error) => (IF_I18N.has(`page.account.err_${error.code}`) ? t(`page.account.err_${error.code}`, error.vars || {}) : error.message);
const accountChanged = (detail) => window.dispatchEvent(new CustomEvent("if-account", { detail }));   // "login" = właśnie podano hasło

function accountAvatar(user, big = false) {
  const color = /^#[0-9a-f]{6}$/i.test(user.color) ? user.color : "#64748b";
  return `<span class="account-avatar${big ? " is-big" : ""}" style="--account-color:${color}" aria-hidden="true">${user.avatar ? `<img src="${escapeHtml(user.avatar)}" alt="">` : escapeHtml([...user.name][0].toUpperCase())}</span>`;
}

function accountButtonHtml() {
  return `<button type="button" class="sidebar-icon-btn" id="accountButton">${uiIcon("user", 20)}</button>`;
}

function accountPaint() {
  // Góra menu: imię zalogowanej osoby, bez logowania nazwa serwera (Darek 28.12.2026).
  const brand = document.querySelector(".shell .brand strong");
  if (brand) brand.textContent = account.user?.name || state.data.title;
  const button = document.querySelector("#accountButton");
  if (!button) return;
  const user = account.user;
  const label = user ? t("page.account.button_user", { name: user.name }) : t("page.account.button_login");
  button.innerHTML = user ? accountAvatar(user) : uiIcon("user", 20);
  button.title = label;
  button.setAttribute("aria-label", label);
}

async function accountLoad() {
  try {
    const data = await request("/api/user/session");
    account.user = data.loggedIn ? data : null;
  } catch { account.user = null; }
  accountPaint();
  accountChanged();
}

// Okienko: niezalogowany widzi login i hasło, zalogowany swoje konto.
function accountOpen(profileLink = "/mods/admin/?tab=users", login = false) {
  document.querySelector("#accountDialog")?.remove();
  const user = login ? null : account.user;   // login: ponowne podanie hasła (zapomniany PIN)
  const dialog = document.createElement("dialog");
  dialog.id = "accountDialog";
  dialog.innerHTML = `<form class="modal-panel">
    <header class="modal-heading">
      <div><span class="eyebrow">${acT("eyebrow")}</span><h2>${user ? escapeHtml(user.name) : acT("title")}</h2></div>
      <button type="button" data-account-close aria-label="${acT("close")}">×</button>
    </header>
    ${user ? `<div class="account-row">${accountAvatar(user, true)}<div><strong>${escapeHtml(user.login)}</strong>
        <p>${acT("until", { date: IF_FORMAT.dateTime(user.expiresAt) })}</p></div></div>
      <menu><button type="button" data-account-logout>${acT("logout")}</button>${profileLink ? `<a class="button primary" href="${profileLink}">${acT(user.admin ? "users" : "profile")}</a>` : ""}</menu>`
    : `<p class="account-note">${acT("note")}</p>
      <label>${acT("login")}<input name="login" autofocus autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required></label>
      <label>${acT("password")}<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label>
      <p class="form-error" role="alert" hidden></p>
      <menu><button type="button" data-account-close>${acT("cancel")}</button><button class="primary">${acT("submit")}</button></menu>`}
  </form>`;
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", async (event) => {
    if (event.target === dialog || event.target.closest("[data-account-close]")) return dialog.close();
    if (event.target.closest("[data-account-logout]")) { await accountLogout(); dialog.close(); }
  });
  dialog.querySelector("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (user) return;
    const form = event.target, button = form.querySelector("button.primary"), message = form.querySelector(".form-error");
    button.disabled = true;
    message.hidden = true;
    try {
      account.user = await request("/api/user/login", { method: "POST", body: JSON.stringify({ login: form.elements.login.value, password: form.elements.password.value }) });
      if (account.user.admin) setStoredAdminPin("1");
      dialog.close();
      showToast(t("page.account.welcome", { name: account.user.name }));
      accountPaint();
      accountChanged("login");
    } catch (error) {
      message.textContent = acError(error);
      message.hidden = false;
      form.elements.password.value = "";
      form.elements.password.focus();
      button.disabled = false;
    }
  });
  dialog.showModal();
}

async function accountLogout() {
  try { await request("/api/user/logout", { method: "POST", body: "{}" }); } catch (error) { showToast(acError(error)); return; }
  account.user = null;
  clearStoredAdminPin();                       // „Wyloguj” kończy też otwarte Zaplecze
  accountPaint();
  accountChanged();
  showToast(t("page.account.logged_out"));
}

function bindAccount() {
  document.querySelector("#accountButton")?.addEventListener("click", () => accountOpen());
  accountPaint();
  accountLoad();
}
