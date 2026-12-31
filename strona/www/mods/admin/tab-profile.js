// mods/admin/tab-profile.js — Zaplecze → Ustawienia → Użytkownicy (Darek 25.12.2026). Zawartość zależy od tego, kto jest zalogowany:
// superadmin widzi listę wszystkich kont (mods/pliki/tab-uzytkownicy.js) i pod nią swój profil,
// użytkownik tylko swój profil z przyciskami „Edytuj” i „Zapisz”. Logowanie: /konto.js, hasło ustawia zadanie serwera.

const prState = { timer: null, busy: false, edit: false, photo: null };   // photo: null bez zmian, "" usuń, "data:…" nowe

function renderUsersTab() {
  return `<div class="admin-tab-container" id="usersRoot"><div class="empty">${acT("loading")}</div></div>`;
}

function prRender() {
  const root = document.querySelector("#usersRoot");
  if (!root) return;
  const user = account.user;
  if (!user) prState.edit = false;
  root.innerHTML = `${state.userMode ? prWaitingHtml(user) : awHtml()}${user ? prSelfHtml(user) : `<section class="admin-section-card"><h2>${uiIcon("user", 22)} ${acT("not_logged")}</h2>
      <p class="settings-note">${acT("note")}</p>
      <p><button type="button" class="button primary" data-pr-login>${acT("submit")}</button></p></section>`}${prPinHtml(user)}`;
  if (!state.userMode) awLoad();
}

// Konto czeka na zatwierdzenie: mówimy o tym, a dopóki nie ma Admina, dajemy wejście PIN-em administratora (Darek 29.12.2026).
function prWaitingHtml(user) {
  if (user?.state !== "waiting") return "";
  return `
    <section class="admin-section-card">
      <h2>${uiIcon("triangle-alert", 22)} ${acT("state_waiting")}</h2>
      <p class="settings-note">${acT(user.first ? "waiting_first" : "waiting_note")}</p>
      ${user.first ? `<p><button type="button" class="button primary" data-pr-admin>${acT("waiting_pin")}</button></p>` : ""}
    </section>`;
}

function prSelfHtml(user) {
  const secret = (name, key, complete, extra = "") => `<label>${acT(key)}<input name="${name}" type="password" autocomplete="${complete}" ${extra}></label>`;
  const pin = 'inputmode="numeric" minlength="4" maxlength="64"', pass = 'minlength="6" maxlength="128"';
  const face = { ...user, avatar: prState.edit && prState.photo !== null ? prState.photo : user.avatar };
  return `
    <section class="admin-section-card" id="prSelf">
      <div class="account-row"><span id="prFace">${accountAvatar(face, true)}</span><div><h2>${escapeHtml(user.name)}</h2>
        <p class="settings-note">${acT("account", { login: user.login })} · ${acT(user.admin ? "role_admin" : "role_user")} · ${acT(`state_${user.state}`)}${user.place ? `<br>${acT("home", { path: user.place })}` : ""}</p></div></div>
      <div id="prJob"></div>
      <form id="prForm" class="account-form">
        <input type="text" name="username" autocomplete="username" value="${escapeHtml(user.login)}" hidden>
        ${prState.edit ? `
        <div class="account-actions">
          <label class="button account-file">${acT(face.avatar ? "avatar_change" : "avatar_add")}<input type="file" accept="image/*" data-pr-avatar></label>
          <button type="button" class="button" data-pr-avatar-remove ${face.avatar ? "" : "hidden"}>${acT("avatar_remove")}</button>
        </div>
        <label>${acT("name")}<input name="name" maxlength="40" required value="${escapeHtml(user.name)}"></label>
        <fieldset class="account-colors"><legend>${acT("color")}</legend>${user.colors.map((c, i) => `<label style="--account-color:${c}"><input type="radio" name="color" value="${c}" aria-label="${acT("color")} ${i + 1}" ${c === user.color ? "checked" : ""}><span></span></label>`).join("")}</fieldset>
        <h3>${acT("password_title")}</h3>
        <p class="settings-note">${acT("password_note")} ${acT("keep_empty")}</p>
        ${secret("now", "password_now", "current-password", 'maxlength="128"')}${secret("next", "password_new", "new-password", pass)}${secret("again", "password_repeat", "new-password", pass)}
        <h3>${acT("pin_own_title")}</h3>
        <p class="settings-note">${acT(user.admin ? (user.hasPin ? "pin_own_note" : "pin_own_none") : "pin_own_user")} ${acT("keep_empty")}</p>
        ${secret("pin", "pin_new", "off", pin)}${secret("pinAgain", "pin_repeat", "off", pin)}` : ""}
        <p class="form-error" role="alert" hidden></p>
        <div class="account-actions"><button type="button" class="button" data-pr-edit ${prState.edit ? "disabled" : ""}>${acT("edit")}</button><button class="button primary" ${prState.edit ? "" : "disabled"}>${acT("save")}</button></div>
      </form>
    </section>`;
}

function prPinForm(id) {
  const field = (name, key) => `<label>${acT(key)}<input name="${name}" type="password" inputmode="numeric" autocomplete="off" minlength="4" maxlength="64" required></label>`;
  return `<form id="${id}" class="account-form">${field("next", "pin_new")}${field("again", "pin_repeat")}
      <p class="form-error" role="alert" hidden></p>
      <div class="account-actions"><button class="button primary">${acT("pin_save")}</button></div></form>`;
}

// PIN administratora (całe Zaplecze), bez pytania o stary. Zwykły użytkownik widzi w tej zakładce tylko swój profil.
function prPinHtml(user) {
  if (state.userMode || (user && !user.admin)) return "";
  return `
    <section class="admin-section-card">
      <h2>${uiIcon("admin", 22)} ${acT("pin_title")}</h2>
      <p class="settings-note">${acT("pin_note")}</p>
      ${prPinForm("prPin")}
    </section>`;
}

// Zamknięty Profil (minął czas) → okienko PIN; koniec zalogowania → odświeżenie.
function prExpired(error) {
  if (error.code === "user_pin_needed") showPinDialog();
  if (error.code === "user_logged_out") accountLoad();
}

async function prPin(form) {
  const message = form.querySelector(".form-error"), button = form.querySelector("button");
  const fail = (text) => { message.textContent = text; message.hidden = false; button.disabled = false; };
  message.hidden = true;
  if (form.elements.next.value !== form.elements.again.value) return fail(t("page.account.pin_mismatch"));
  button.disabled = true;
  try {
    await request("/api/admin/pin", { method: "POST", body: JSON.stringify({ next: form.elements.next.value }) });
    form.reset();
    button.disabled = false;
    clearStoredAdminPin(true);
    showToast(t("admin.messages.pin_changed"));
    showPinDialog(true);
  } catch (error) { fail(acError(error)); }
}

// „Zapisz” zapisuje wszystko naraz. Najpierw hasło: gdy obecne jest złe, nic innego się nie zmienia.
async function prSave(form) {
  const f = form.elements, message = form.querySelector(".form-error"), button = form.querySelector("button.primary");
  const fail = (text) => { message.textContent = text; message.hidden = false; button.disabled = false; };
  const send = async (url, method, body) => { account.user = await request(url, { method, body: body && JSON.stringify(body) }); };
  message.hidden = true;
  const password = f.now.value || f.next.value || f.again.value;
  if (password && !(f.now.value && f.next.value)) return fail(t("page.account.password_all"));
  if (f.next.value !== f.again.value) return fail(t("page.account.password_mismatch"));
  if (f.pin.value !== f.pinAgain.value) return fail(t("page.account.pin_mismatch"));
  button.disabled = true;
  try {
    if (password) {
      await request("/api/user/password", { method: "POST", body: JSON.stringify({ password: f.now.value, next: f.next.value }) });
      f.now.value = f.next.value = f.again.value = "";
      prState.busy = true;
    }
    await send("/api/user/profile", "PUT", { name: f.name.value, color: f.color.value });
    if (prState.photo) await send("/api/user/avatar", "PUT", { image: prState.photo });
    if (prState.photo === "") await send("/api/user/avatar", "DELETE");
    prState.photo = null;
    if (f.pin.value) await send("/api/user/pin", "PUT", { pin: f.pin.value });
    prState.edit = false;
    showToast(t("page.account.saved"));
    accountPaint();
    prRender();
  } catch (error) { fail(acError(error)); prExpired(error); }
  if (prState.busy) prWatch();
}

// Zdjęcie przycinamy do kwadratu ze środka i zmniejszamy w przeglądarce; na serwer idzie po „Zapisz” tylko mały JPEG (bez danych aparatu).
async function prAvatar(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height), canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const draw = canvas.getContext("2d");
    draw.fillStyle = "#fff";
    draw.fillRect(0, 0, 256, 256);
    draw.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
    bitmap.close();
    prPhoto(canvas.toDataURL("image/jpeg", 0.88));
  } catch { showToast(t("page.account.err_user_bad_avatar")); }
}

// Podgląd wybranego zdjęcia bez przerysowania formularza (wpisane pola zostają).
function prPhoto(image) {
  prState.photo = image;
  const face = document.querySelector("#prFace"), remove = document.querySelector("[data-pr-avatar-remove]");
  if (face) face.innerHTML = accountAvatar({ ...account.user, avatar: image }, true);
  if (remove) remove.hidden = !image;
}

// Hasło ustawia zadanie serwera; komunikaty te same co w „Samba i sieć lokalna”.
async function prWatch() {
  clearTimeout(prState.timer);
  const box = document.querySelector("#prJob");
  let s;
  try { s = await request("/api/user/password/status"); } catch { s = null; }
  if (!box?.isConnected) return;
  if (!s || (s.stan === "trwa" && s.rodzaj === "samba_konto_haslo")) {
    box.innerHTML = `<p class="settings-note">${s?.serwerNieOdpowiada ? escapeHtml(t("mods.siec.job_no_answer")) : acT("password_working")}</p>`;
    prState.timer = setTimeout(prWatch, 1500);
    return;
  }
  prState.busy = false;
  box.innerHTML = "";
  const key = `mods.siec.job_${s.komunikat_kod}`;
  await ifAlert(IF_I18N.has(key) ? t(key, s.zmienne || {}) : s.komunikat || "", { title: t(`mods.siec.${s.stan === "gotowe" ? "job_done" : "job_failed"}`) });
}

// Odświeżenie sesji nie kasuje rozpoczętej edycji tej samej osoby.
function prAccountChanged() {
  const shown = document.querySelector("#prForm")?.elements.username.value;
  if (prState.edit && shown && shown === account.user?.login) return;
  prState.edit = false;
  prState.photo = null;
  prRender();
}

function bindUsersTabEvents() {
  const root = document.querySelector("#usersRoot");
  prState.edit = false;
  prState.photo = null;
  root.addEventListener("click", (event) => {
    if (event.target.closest("[data-pr-login]")) accountOpen("");
    if (event.target.closest("[data-pr-admin]")) showPinDialog(true);
    if (event.target.closest("[data-pr-edit]")) { prState.edit = true; prState.photo = null; document.querySelector("#prSelf").outerHTML = prSelfHtml(account.user); document.querySelector("#prForm [name=name]").focus(); }
    if (event.target.closest("[data-pr-avatar-remove]")) prPhoto("");
  });
  root.addEventListener("change", (event) => {
    if (event.target.matches("[data-pr-avatar]") && event.target.files[0]) prAvatar(event.target.files[0]);
    if (event.target.name === "role") awRole(event.target.form);
  });
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    if (event.target.id === "prForm" && prState.edit) prSave(event.target);
    if (event.target.id === "prPin") prPin(event.target);
    if (event.target.matches("[data-aw-user]")) awSave(event.target);
  });
  window.addEventListener("if-account", prAccountChanged);
  window.__activeTabCleanup = () => { window.removeEventListener("if-account", prAccountChanged); clearTimeout(prState.timer); prState.busy = false; };
  accountLoad();
}
