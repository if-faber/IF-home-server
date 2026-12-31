// mods/pliki/tab-uzytkownicy.js — Zaplecze → Użytkownicy: lista kont dla superadmina (Darek 25.12.2026).
// W wierszu: użytkownik, aktywny albo nie, dysk na jego folder, „Zatwierdź”; pod spodem rola i dostęp do folderów z listy.
// Zakładkę składa mods/admin/tab-profile.js. Dane i zasady: www-helper/pliki-prawa.js.

function awHtml() {
  return `<section class="admin-section-card" id="awRoot" hidden></section>`;
}

const awSize = (bytes) => (bytes == null ? "?" : `${new Intl.NumberFormat(document.documentElement.lang || "pl", { maximumFractionDigits: 1 }).format(bytes / 1024 ** 3)} GB`);

function awRow(user, data) {
  const admin = user.admin || data.first;                                   // pierwsze konto to Admin (Darek 27.12.2026)
  const waiting = user.state === "waiting";
  const disks = data.disks.map((d) => `<option value="${escapeHtml(d.place)}"${d.place === user.place ? " selected" : ""}${d.connected || d.place === user.place ? "" : " disabled"}>${escapeHtml(d.name)} · ${d.connected ? apT("users_free", { size: awSize(d.free) }) : apT("offline")}</option>`).join("");
  return `
    <form class="aw-user" data-aw-user="${escapeHtml(user.login)}">
      <div class="account-row">${accountAvatar(user, true)}<div><h3>${escapeHtml(user.name)}${user.me ? ` (${apT("users_me")})` : ""}</h3>
        <p class="settings-note">${escapeHtml(user.login)}${user.account ? "" : ` · ${apT("users_no_account")}`}</p></div></div>
      <label>${apT("users_state")}${waiting ? `<span class="au-warn aw-waiting">${uiIcon("triangle-alert", 14)} ${apT("users_waiting")}</span>`
        : `<select name="active"><option value="yes">${apT("users_active")}</option><option value="no"${user.state === "inactive" ? " selected" : ""}>${apT("users_inactive")}</option></select>`}</label>
      <label>${apT("users_disk")}<select name="place" required><option value="">${apT("users_pick_disk")}</option>${disks}</select></label>
      <button class="button primary">${apT("users_approve")}</button>
      <details><summary>${apT("users_more")}: ${apT(admin ? "users_role_admin" : "users_role_user")}</summary>
        <label>${apT("users_role")}<select name="role"><option value="user">${apT("users_role_user")}</option><option value="admin"${admin ? " selected" : ""}>${apT("users_role_admin")}</option></select></label>
        <fieldset class="aw-folders" data-aw-folders${admin ? " hidden" : ""}><legend>${apT("users_access")}</legend>
          ${data.folders.map((f) => `<label><input type="checkbox" name="access" value="${f.id}"${user.access.includes(f.id) ? " checked" : ""}> <span>${escapeHtml(f.path)}</span></label>`).join("") || `<p class="empty">${apT("adm_none")}</p>`}
        </fieldset>
      </details>
    </form>`;
}

// Listę oddaje serwer tylko superadminowi (albo po PIN-ie, dopóki superadmina nie ma). Dla innych karta zostaje schowana.
async function awLoad(tries = 0) {
  let html, again = false;
  try {
    const data = await request("/api/pliki/uzytkownicy");
    const list = [...data.users].sort((a, b) => Number(b.state === "waiting") - Number(a.state === "waiting"));      // czekające na górze
    html = `<p class="settings-note">${apT("users_note")}</p>${data.first ? `<p class="settings-note"><b>${apT("users_first")}</b></p>` : ""}${data.disks.length ? "" : `<p class="form-error">${apT("users_no_home")}</p>`}
      ${list.map((user) => awRow(user, data)).join("") || `<p class="empty">${apT(data.reading && tries < 30 ? "users_reading" : "users_none")}</p>`}`;
    again = data.reading && !list.length && tries < 30;
  } catch (error) {
    if (error.code === "files_only_admin") return;
    html = `<p class="form-error">${escapeHtml(apError(error))}</p>`;
  }
  const root = document.querySelector("#awRoot");
  if (!root) return;
  root.innerHTML = html;
  root.hidden = false;
  if (again) setTimeout(() => { if (root.isConnected) awLoad(tries + 1); }, 2000);
}

function awRole(form) {
  form.querySelector("[data-aw-folders]").hidden = form.elements.role.value === "admin";
}

async function awSave(form) {
  const f = form.elements, login = form.dataset.awUser, button = form.querySelector("button.primary");
  button.disabled = true;
  try {
    await request("/api/pliki/uzytkownicy", { method: "POST", body: JSON.stringify({ login, admin: f.role.value === "admin", active: f.active?.value !== "no", place: f.place.value,
      access: [...form.querySelectorAll('[name="access"]:checked')].map((box) => box.value) }) });
    showToast(t("mods.pliki.users_saved", { login }));
    if (login === account.user?.login) await accountLoad();   // własna rola mogła się zmienić
    await awLoad();
  } catch (error) { showToast(apError(error)); button.disabled = false; }
}
