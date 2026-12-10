// mods/quantum/tab-quantum.js — Zaplecze → Konfiguracje → Quantum (FileBrowser Quantum, Darek 9–10.12.2026).
// Panel konfiguracji Quantum pod IF-home-server: zakładki podkreślone Home, Dyski, Udostępnianie
// Bez zakładki Prawa (Darek 10.12): prawa plików Quantum są stałe
// (fabryczne 644 / 755) — w Home tylko informacja z odnośnikiem do Cockpit.
//   Home  — użytkownik świadomie zakłada folder na pliki osobiste ~/pliki/<login> (każdy widzi tylko swój).
//   Dyski — zamontowane dyski do Quantum; admin widzi każdy dodany dysk, innym daje dostęp jednym przełącznikiem:
//           cały dysk tylko do oglądania i pobierania + własny folder <dysk>/pliki/<login> z pełnymi prawami.
//   Udziały SMB — udziały Samby tego serwera (jak w Cockpit): włącz/wyłącz, usuń; kafel Użytkownicy SMB w Home.
//   Udostępnianie — każdy link z Quantum (kto co udostępnia); folder → „Zmień w stały udział SMB” (net conf, jak Cockpit),
//           potem link w Quantum znika. Pojedyncze pliki zostają tylko linkami.
// Zmiany z restartem Quantum robi zadanie if-aplikacje (akcje quantum_*), dostęp kont — strona przez API Quantum.
// Napisy: mods/quantum/langs (grupa mods.quantum). Opis: pamiec/projekty/home-server/zadania/2026-12-09-modul-quantum.md

const qT = (key, vars) => escapeHtml(t(`mods.quantum.${key}`, vars));

const QUANTUM_TABS = [
  { id: "home", label: "tab_home" },
  { id: "disks", label: "tab_disks" },
  { id: "sharing", label: "tab_sharing" },
  { id: "smb", label: "tab_smb" }
];
const QUANTUM_JOBS = ["quantum_home", "quantum_dysk_dodaj", "quantum_dysk_usun", "quantum_udzial", "quantum_samba_konto_dodaj",
  "quantum_samba_konto_haslo", "quantum_samba_konto_usun", "quantum_samba_udzial_wlacz", "quantum_samba_udzial_usun"];
const QUANTUM_SCAN_MAX_AGE = 5 * 60 * 1000;

const adminQuantum = { tab: "home", status: null, busy: false, timer: null, scanning: false, shares: null, sambaScanning: false };

function renderQuantumTab() {
  const tabs = QUANTUM_TABS.map((tab) =>
    `<button type="button" class="quantum-tab" role="tab" data-q-tab="${tab.id}">${qT(tab.label)}</button>`).join("");
  return `<div id="adminQuantumRoot">
    <div class="admin-tab-container">
      ${configsBackLinkHtml()}
      <section class="admin-section-card">
        <nav class="quantum-tabs" role="tablist">${tabs}</nav>
        <div id="quantumBody"><div class="empty">${qT("loading")}</div></div>
      </section>
    </div>
  </div>`;
}

function bindQuantumTabEvents() {
  const root = document.querySelector("#adminQuantumRoot");
  if (!root) return;
  bindConfigsBackLink();
  root.addEventListener("change", (event) => {
    const toggle = event.target.closest("[data-q-smb-toggle]");
    if (toggle) toggleSambaShare(toggle.dataset.qSmbToggle, toggle.checked);
  });
  root.addEventListener("click", (event) => {
    const tabButton = event.target.closest("[data-q-tab]");
    if (tabButton) {
      adminQuantum.tab = tabButton.dataset.qTab;
      renderQuantumBody();
      if (adminQuantum.tab === "disks") scanQuantumDisksIfOld();
      if (["home", "sharing", "smb"].includes(adminQuantum.tab)) loadQuantumShares(true);
      return;
    }
    if (event.target.closest("[data-q-create-home]")) createQuantumHome();
    if (event.target.closest("[data-q-refresh]")) loadQuantumStatus();
    if (event.target.closest("[data-q-scan]")) scanQuantumDisks();
    const add = event.target.closest("[data-q-add]");
    if (add) addQuantumDisk(add.dataset.qAdd);
    const remove = event.target.closest("[data-q-remove]");
    if (remove) removeQuantumDisk(remove.dataset.qRemove);
    const access = event.target.closest("[data-q-access]");
    if (access) saveQuantumAccess(access.dataset.qAccess);
    if (event.target.closest("[data-q-password]")) saveQuantumPassword();
    const convert = event.target.closest("[data-q-convert]");
    if (convert) convertQuantumLink(convert.dataset.qConvert);
    if (event.target.closest("[data-q-shares-refresh]")) loadQuantumShares(false, true);
    const pwOpen = event.target.closest("[data-q-smb-pw]");
    if (pwOpen) { adminQuantum.smbPassword = pwOpen.dataset.qSmbPw; renderQuantumBody(); }
    if (event.target.closest("[data-q-smb-pw-cancel]")) { adminQuantum.smbPassword = ""; renderQuantumBody(); }
    const pwSave = event.target.closest("[data-q-smb-pw-save]");
    if (pwSave) changeSambaPassword(pwSave.dataset.qSmbPwSave);
    const userRemove = event.target.closest("[data-q-smb-remove]");
    if (userRemove) removeSambaUser(userRemove.dataset.qSmbRemove);
    if (event.target.closest("[data-q-smb-add]")) addSambaUser();
    const shareRemove = event.target.closest("[data-q-smb-share-remove]");
    if (shareRemove) removeSambaShare(shareRemove.dataset.qSmbShareRemove);
    if (event.target.closest("[data-q-password-change]")) {
      adminQuantum.changePassword = true;
      renderQuantumBody();
    }
  });
  // Wyjście z karty zatrzymuje śledzenie pracy serwera.
  window.__activeTabCleanup = () => clearTimeout(adminQuantum.timer);
  loadQuantumStatus();
  loadQuantumShares(true);
  // Praca mogła trwać, gdy karta była zamknięta — pokaż jej postęp.
  watchQuantumJob(true);
}

async function loadQuantumStatus() {
  try {
    adminQuantum.status = await request("/api/quantum");
  } catch (error) {
    adminQuantum.status = { ok: false, error: error.message };
  }
  renderQuantumBody();
}

function quantumStateLine(s) {
  if (s.running) return `<span class="quantum-ok">${uiIcon("check", 16)} ${qT("app_running", { port: s.port || "" })}</span>`;
  return `<span class="quantum-bad">${uiIcon("triangle-alert", 16)} ${qT("app_stopped", { state: s.containerState || "—" })}</span>`;
}

function renderQuantumBody() {
  document.querySelectorAll("[data-q-tab]").forEach((button) => {
    const active = button.dataset.qTab === adminQuantum.tab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  const body = document.querySelector("#quantumBody");
  if (!body) return;
  const s = adminQuantum.status;
  if (!s) {
    body.innerHTML = `<div class="empty">${qT("loading")}</div>`;
    return;
  }
  if (s.ok === false) {
    body.innerHTML = `<p class="form-error">${escapeHtml(s.error || "")}</p>
      <button type="button" class="button" data-q-refresh>${uiIcon("refresh", 16)} ${qT("refresh")}</button>`;
    return;
  }
  if (!s.installed) {
    body.innerHTML = `<p class="settings-note">${qT("not_installed")}</p>`;
    return;
  }
  const content = adminQuantum.tab === "disks" ? renderQuantumDisks(s)
    : adminQuantum.tab === "home" ? renderQuantumHome(s)
      : adminQuantum.tab === "sharing" ? renderQuantumSharing(s)
        : adminQuantum.tab === "smb" ? renderQuantumSmb()
          : `<p class="settings-note">${qT("tab_soon")}</p>`;
  // Postęp pracy serwera na górze karty — widać go od razu, bez przewijania (Darek 10.12).
  body.innerHTML = `<div id="quantumJob"></div>` + content;
}

// ─── Home ────────────────────────────────────────────────────────────────────────────

function renderQuantumHome(s) {
  const userPath = `${s.homePath}/<login>`;
  if (s.homeSet) {
    const users = (s.users || []).length
      ? `<ul class="quantum-users">${s.users.map((name) =>
          `<li><code>${escapeHtml(name)}</code> → <code>${escapeHtml(`${s.homeDirName}/${name}`)}</code></li>`).join("")}</ul>`
      : `<p class="settings-note">${qT("home_no_users")}</p>`;
    return `
      <p class="quantum-state">${qT("state_label")} ${uiIcon("check", 16)} ${qT("home_state_set", { path: userPath })} · ${quantumStateLine(s)}</p>
      <h3 class="hp-card-subtitle">${uiIcon("users", 18)} ${qT("home_users_title")}</h3>
      ${users}
      <p class="settings-note">${qT("home_users_note")}</p>
      ${quantumRightsNote()}
      ${renderSambaUsers()}`;
  }
  const factory = s.factorySource ? qT("home_state_factory", { path: s.factoryTarget || "/srv" }) : qT("home_state_other");
  return `
    <p class="quantum-state">${qT("state_label")} ${factory} · ${quantumStateLine(s)}</p>
    <div class="hp-box quantum-home-box">
      <h3 class="hp-card-subtitle">${uiIcon("folder-open", 18)} ${qT("home_title")}</h3>
      <p><code class="quantum-path">${escapeHtml(userPath)}</code></p>
      <ul class="quantum-points">
        <li>${qT("home_point_own")}</li>
        <li>${qT("home_point_auto")}</li>
        <li>${qT("home_point_hidden")}</li>
      </ul>
      <div class="quantum-actions">
        <button type="button" class="button primary" data-q-create-home ${adminQuantum.busy ? "disabled" : ""}>${uiIcon("folder-plus", 16)} ${qT("home_create")}</button>
      </div>
    </div>
    ${quantumRightsNote()}
    ${renderSambaUsers()}`;
}

// Prawa plików: stałe, fabryczne Quantum (Darek 10.12) — zmiana tylko narzędziami administracyjnymi.
function quantumRightsNote() {
  const host = window.location.hostname || "127.0.0.1";
  return `<h3 class="hp-card-subtitle">${uiIcon("key", 18)} ${qT("rights_title")}</h3>
      <p class="settings-note">${qT("rights_fixed")}</p>
      <p class="settings-note">${qT("rights_change")}
        <a href="https://${escapeHtml(host)}:9090" target="_blank" rel="noopener">Cockpit ${uiIcon("external", 13)}</a></p>`;
}

async function createQuantumHome() {
  if (adminQuantum.busy) return;
  const ok = await ifConfirm(t("mods.quantum.home_confirm"), { okLabel: t("mods.quantum.home_create") });
  if (!ok) return;
  await startQuantumJob("/api/quantum/home", {});
}

// ─── Dyski ───────────────────────────────────────────────────────────────────────────

function quantumSize(bytes) {
  const gb = Number(bytes) / 1024 ** 3;
  if (!Number.isFinite(gb) || gb <= 0) return "—";
  return gb >= 1000 ? `${(gb / 1024).toFixed(1)} TB` : `${Math.round(gb)} GB`;
}

function quantumUsage(d) {
  const size = Number(d.rozmiar) || 0;
  const free = Number(d.wolne);
  if (!size || !Number.isFinite(free)) return "";
  return `${Math.round(((size - free) / size) * 100)}%`;
}

function renderQuantumDisks(s) {
  if (!s.homeSet) return `<p class="settings-note">${qT("disks_home_first")}</p>`;
  const disks = s.disks || [];
  const state = disks.length
    ? qT("disks_state_some", { n: disks.length, names: disks.map((d) => d.source).join(", ") })
    : qT("disks_state_none");
  return `
    <p class="quantum-state">${qT("state_label")} ${state} · ${quantumStateLine(s)}</p>
    ${renderQuantumPassword(s)}
    ${disks.map((d) => renderQuantumAddedDisk(s, d)).join("")}
    ${renderQuantumMounted(s)}`;
}

function renderQuantumPassword(s) {
  const bad = s.accessErrorCode === "quantum_bad_password";
  if (s.passwordSet && !bad && !adminQuantum.changePassword) {
    return `<p class="settings-note quantum-password-set">${uiIcon("key", 14)} ${qT("password_set", { user: s.adminLogin || "admin" })}
      <button type="button" class="button" data-q-password-change>${qT("password_change")}</button></p>
      ${s.accessError ? `<p class="form-error">${escapeHtml(s.accessError)}</p>` : ""}`;
  }
  return `
    <div class="hp-box quantum-password-box">
      <h3 class="hp-card-subtitle">${uiIcon("key", 18)} ${qT("password_title")}</h3>
      <p class="settings-note">${qT("password_note")}</p>
      ${bad ? `<p class="form-error">${qT("password_bad")}</p>` : ""}
      <div class="quantum-password-row">
        <label>${qT("password_user")} <input type="text" id="quantumAdminUser" value="${escapeHtml(s.adminLogin || "admin")}" autocomplete="off"></label>
        <label>${qT("password_label")} <input type="password" id="quantumAdminPassword" autocomplete="new-password"></label>
        <button type="button" class="button primary" data-q-password>${qT("password_save")}</button>
      </div>
    </div>`;
}

function renderQuantumAddedDisk(s, d) {
  const users = (s.access || []).filter((u) => !u.admin);
  const admins = (s.access || []).filter((u) => u.admin).map((u) => u.login);
  let access;
  if (!s.passwordSet || !s.access) {
    access = `<p class="settings-note">${qT(s.passwordSet ? "access_unavailable" : "access_need_password")}</p>`;
  } else {
    const rows = users.map((u) => `
      <label class="quantum-access-row">
        <input type="checkbox" data-q-user="${escapeHtml(u.login)}" ${u.disks.includes(d.id) ? "checked" : ""}>
        <code>${escapeHtml(u.login)}</code>
      </label>`).join("");
    access = `
      <p class="quantum-access-admin">${qT("access_admins", { names: admins.join(", ") || "admin" })}</p>
      ${users.length ? `<div class="quantum-access-list" data-q-disk-users="${escapeHtml(d.id)}">${rows}</div>
        <div class="quantum-actions"><button type="button" class="button primary" data-q-access="${escapeHtml(d.id)}">${qT("access_save")}</button></div>`
        : `<p class="settings-note">${qT("access_no_users")}</p>`}`;
  }
  return `
    <div class="hp-box quantum-disk-box">
      <div class="quantum-disk-head">
        <span>${uiIcon("check", 16)} <strong>${escapeHtml(d.source)}</strong> = <code>${escapeHtml(d.path)}</code></span>
        <button type="button" class="button" data-q-remove="${escapeHtml(d.id)}" ${adminQuantum.busy ? "disabled" : ""}>${qT("disk_remove")}</button>
      </div>
      <h4 class="quantum-subtitle">${qT("access_title")}</h4>
      ${access}
      <p class="settings-note">${qT("access_note", { path: `${d.path}/pliki/<login>` })}</p>
    </div>`;
}

function renderQuantumMounted(s) {
  const scan = s.scan || {};
  const added = new Set((s.disks || []).map((d) => d.path));
  const rows = (scan.mounted || []).filter((d) => !added.has(d.sciezka)).map((d, i) => {
    const folders = [`<option value="">${qT("disk_whole")}</option>`]
      .concat((d.foldery || []).filter((f) => !added.has(`${d.sciezka}/${f}`))
        .map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(`${d.sciezka}/${f}`)}</option>`)).join("");
    const suggested = d.etykieta || d.sciezka.split("/").pop();
    const usage = quantumUsage(d);
    return `
      <div class="quantum-mount" data-q-mount="${i}" data-q-path="${escapeHtml(d.sciezka)}">
        <div class="quantum-mount-head">
          <code>${escapeHtml(d.sciezka)}</code>
          <span>${escapeHtml(d.etykieta || "")}</span>
          <span>${escapeHtml(quantumSize(d.rozmiar))}${usage ? ` (${escapeHtml(usage)})` : ""}${d.usb ? " · USB" : ""}</span>
        </div>
        <div class="quantum-mount-form">
          <label>${qT("disk_folder")} <select data-q-folder>${folders}</select></label>
          <label>${qT("disk_name")} <input type="text" maxlength="40" data-q-name value="${escapeHtml(suggested)}"></label>
          <button type="button" class="button primary" data-q-add="${i}" ${adminQuantum.busy ? "disabled" : ""}>${uiIcon("plus", 16)} ${qT("disk_add")}</button>
        </div>
      </div>`;
  }).join("");
  const unmounted = (scan.unmounted || []).map((d) =>
    `${escapeHtml(d.etykieta || d.urzadzenie)} (${escapeHtml(quantumSize(d.rozmiar))})`).join(", ");
  const checked = scan.checkedAt ? new Date(scan.checkedAt).toLocaleString() : "";
  return `
    <h3 class="hp-card-subtitle">${uiIcon("hard-drive", 18)} ${qT("mounted_title")}</h3>
    ${scan.error ? `<p class="form-error">${escapeHtml(scan.error)}</p>` : ""}
    ${adminQuantum.scanning ? `<p class="settings-note">${qT("scan_running")}</p>` : ""}
    ${rows || (scan.checkedAt ? `<p class="settings-note">${qT("mounted_none")}</p>` : "")}
    ${unmounted ? `<p class="settings-note">${qT("unmounted", { list: "" })}<strong>${unmounted}</strong><br>${qT("unmounted_hint")}</p>` : ""}
    <p class="quantum-scan-line">
      <button type="button" class="button" data-q-scan ${adminQuantum.scanning ? "disabled" : ""}>${uiIcon("refresh", 16)} ${qT("scan")}</button>
      ${checked ? `<span class="settings-note">${qT("scan_checked", { when: checked })}</span>` : ""}
    </p>`;
}

function scanQuantumDisksIfOld() {
  const checked = adminQuantum.status?.scan?.checkedAt;
  if (!checked || Date.now() - checked > QUANTUM_SCAN_MAX_AGE) scanQuantumDisks();
}

async function scanQuantumDisks() {
  if (adminQuantum.scanning || adminQuantum.busy) return;
  const before = adminQuantum.status?.scan?.checkedAt || 0;
  adminQuantum.scanning = true;
  renderQuantumBody();
  try {
    await request("/api/quantum/disks/scan", { method: "POST", body: "{}" });
    for (let i = 0; i < 20; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const s = await request("/api/quantum");
      if ((s.scan?.checkedAt || 0) > before) {
        adminQuantum.status = s;
        break;
      }
    }
  } catch (error) {
    showToast(error.message);
  }
  adminQuantum.scanning = false;
  renderQuantumBody();
}

async function addQuantumDisk(index) {
  if (adminQuantum.busy) return;
  const box = document.querySelector(`[data-q-mount="${CSS.escape(index)}"]`);
  if (!box) return;
  const mount = box.dataset.qPath;
  const folder = box.querySelector("[data-q-folder]")?.value || "";
  const name = (box.querySelector("[data-q-name]")?.value || "").trim();
  if (!name) {
    showToast(t("mods.quantum.disk_name_missing"));
    return;
  }
  const where = folder ? `${mount}/${folder}` : mount;
  const ok = await ifConfirm(t("mods.quantum.disk_add_confirm", { path: where, name }), { okLabel: t("mods.quantum.disk_add") });
  if (!ok) return;
  await startQuantumJob("/api/quantum/disks/add", { mount, folder, name });
}

async function removeQuantumDisk(id) {
  if (adminQuantum.busy) return;
  const disk = (adminQuantum.status?.disks || []).find((d) => d.id === id);
  if (!disk) return;
  const ok = await ifConfirm(t("mods.quantum.disk_remove_confirm", { name: disk.source, path: disk.path }),
    { okLabel: t("mods.quantum.disk_remove"), danger: true });
  if (!ok) return;
  await startQuantumJob("/api/quantum/disks/remove", { id });
}

async function saveQuantumPassword() {
  const user = document.querySelector("#quantumAdminUser")?.value.trim() || "admin";
  const password = document.querySelector("#quantumAdminPassword")?.value || "";
  if (!password) return;
  try {
    await request("/api/quantum/password", { method: "POST", body: JSON.stringify({ user, password }) });
    adminQuantum.changePassword = false;
    showToast(t("mods.quantum.password_saved"));
    await loadQuantumStatus();
  } catch (error) {
    showToast(error.message);
  }
}

async function saveQuantumAccess(id) {
  const list = document.querySelector(`[data-q-disk-users="${CSS.escape(id)}"]`);
  if (!list) return;
  const users = {};
  list.querySelectorAll("[data-q-user]").forEach((box) => { users[box.dataset.qUser] = box.checked; });
  try {
    await request("/api/quantum/access", { method: "POST", body: JSON.stringify({ disk: id, users }) });
    showToast(t("mods.quantum.access_saved"));
    await loadQuantumStatus();
  } catch (error) {
    showToast(error.message);
  }
}

// ─── Udostępnianie (link Quantum → stały udział SMB, Darek 10.12.2026) ─────────────────────

const QUANTUM_SAMBA_MAX_AGE = 5 * 60 * 1000;

// Linki z Quantum; przy wejściu w zakładkę także świeża lista kont i udziałów Samby (robi ją serwer).
async function loadQuantumShares(scanIfOld, forceScan) {
  try {
    adminQuantum.shares = await request("/api/quantum/shares");
  } catch (error) {
    adminQuantum.shares = { ok: false, error: error.message };
  }
  renderQuantumBody();
  const checked = adminQuantum.shares?.samba?.checkedAt;
  if (forceScan || (scanIfOld && (!checked || Date.now() - checked > QUANTUM_SAMBA_MAX_AGE))) scanQuantumSamba();
}

async function scanQuantumSamba() {
  if (adminQuantum.sambaScanning || adminQuantum.busy) return;
  const before = adminQuantum.shares?.samba?.checkedAt || 0;
  adminQuantum.sambaScanning = true;
  renderQuantumBody();
  try {
    await request("/api/quantum/samba/scan", { method: "POST", body: "{}" });
    for (let i = 0; i < 20; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const s = await request("/api/quantum/shares");
      if ((s.samba?.checkedAt || 0) > before) {
        adminQuantum.shares = s;
        break;
      }
    }
  } catch (error) {
    showToast(error.message);
  }
  adminQuantum.sambaScanning = false;
  renderQuantumBody();
}

function quantumSambaLine(samba) {
  if (!samba?.checkedAt) return `<span class="settings-note">${qT("samba_unknown")}</span>`;
  if (samba.running) return `<span class="quantum-ok">${uiIcon("check", 16)} ${qT("samba_running")}</span>`;
  return `<span class="quantum-bad">${uiIcon("triangle-alert", 16)} ${qT("samba_stopped")}</span>`;
}

function quantumAccountField(samba, link) {
  const accounts = samba?.accounts || [];
  if (!accounts.length) return `<span class="quantum-share-fixed">${qT("share_no_accounts")}</span>`;
  if (accounts.length === 1) {
    return `<span class="quantum-share-fixed" data-q-account="${escapeHtml(accounts[0])}">${qT("share_account_only", { konto: accounts[0] })}</span>`;
  }
  // Kilka kont Samby: wybór (Darek 10.12); na start konto o loginie twórcy linku, jeśli jest.
  const options = accounts.map((a) => `<option value="${escapeHtml(a)}" ${a === link.user ? "selected" : ""}>${escapeHtml(a)}</option>`).join("");
  return `<label>${qT("share_account")} <select data-q-account-select>${options}</select></label>`;
}

function renderQuantumLink(link, samba) {
  const where = link.hostPath || `${link.source}${link.path}`;
  const head = `
    <div class="quantum-share-head">
      ${uiIcon(link.folder ? "folder" : "file", 18)}<code>${escapeHtml(where)}</code>
      <span>${qT("share_by")} <b>${escapeHtml(link.user || "—")}</b></span>
      <span>${escapeHtml(link.source)}${link.title ? ` · „${escapeHtml(link.title)}”` : ""}</span>
    </div>`;
  if (!link.folder) {
    // Pojedyncze pliki zostają tylko linkami (Darek 10.12) — widoczne, bez przycisku.
    return `<div class="quantum-share">${head}
      <p class="settings-note quantum-share-note">${uiIcon("info", 14)} ${qT("share_file_only")}</p></div>`;
  }
  const suggested = where.split("/").filter(Boolean).pop() || "";
  const canConvert = (samba?.accounts || []).length > 0 && !adminQuantum.busy;
  return `<div class="quantum-share" data-q-link="${escapeHtml(link.hash)}">${head}
    <div class="quantum-share-form">
      <label>${qT("share_name")} <input type="text" maxlength="40" data-q-share-name value="${escapeHtml(suggested)}"></label>
      ${quantumAccountField(samba, link)}
      <button type="button" class="button primary" data-q-convert="${escapeHtml(link.hash)}" ${canConvert ? "" : "disabled"}>${uiIcon("link", 16)} ${qT("share_convert")}</button>
    </div></div>`;
}

function renderQuantumSharing(s) {
  const data = adminQuantum.shares;
  if (!data) return `<div class="empty">${qT("loading")}</div>`;
  if (data.ok === false) return `<p class="form-error">${escapeHtml(data.error || "")}</p>`;
  const samba = data.samba || {};
  let links;
  if (!data.passwordSet) {
    links = `<p class="settings-note">${qT("share_need_password")}</p>`;
  } else if (data.linksError) {
    links = `<p class="form-error">${escapeHtml(data.linksError)}</p>`;
  } else if (!data.links.length) {
    links = `<p class="settings-note">${qT("share_no_links")}</p>`;
  } else {
    links = data.links.map((link) => renderQuantumLink(link, samba)).join("");
  }
  return `
    <p class="quantum-state">${qT("state_label")} ${quantumStateLine(s)} · ${quantumSambaLine(samba)}</p>
    ${samba.error ? `<p class="form-error">${escapeHtml(samba.error)}</p>` : ""}
    <h3 class="hp-card-subtitle">${uiIcon("link", 18)} ${qT("share_links_title")}</h3>
    <p class="settings-note">${qT("share_links_note")}</p>
    ${adminQuantum.sambaScanning ? `<p class="settings-note">${qT("samba_scanning")}</p>` : ""}
    ${links}
    <p class="settings-note">${qT("share_smb_tab_note")}</p>
    <p class="quantum-scan-line">
      <button type="button" class="button" data-q-shares-refresh ${adminQuantum.sambaScanning ? "disabled" : ""}>${uiIcon("refresh", 16)} ${qT("refresh")}</button>
    </p>`;
}

async function convertQuantumLink(hash) {
  if (adminQuantum.busy) return;
  const box = document.querySelector(`[data-q-link="${CSS.escape(hash)}"]`);
  if (!box) return;
  const name = (box.querySelector("[data-q-share-name]")?.value || "").replace(/\s+/g, " ").trim();
  const account = box.querySelector("[data-q-account-select]")?.value || box.querySelector("[data-q-account]")?.dataset.qAccount || "";
  if (!name) {
    showToast(t("mods.quantum.share_name_missing"));
    return;
  }
  const ok = await ifConfirm(t("mods.quantum.share_confirm", { nazwa: name, konto: account }), { okLabel: t("mods.quantum.share_convert_ok") });
  if (!ok) return;
  await startQuantumJob("/api/quantum/shares/convert", { hash, name, account });
}

// ─── Użytkownicy SMB (kafel w Home) i Udziały SMB (Darek 10.12.2026) — Samba tego serwera ─────

function renderSambaUsers() {
  const samba = adminQuantum.shares?.samba;
  let body;
  if (!samba?.checkedAt) {
    body = `<p class="settings-note">${qT(adminQuantum.sambaScanning ? "samba_scanning" : "samba_unknown")}</p>`;
  } else {
    const rows = samba.accounts.map((login) => {
      if (adminQuantum.smbPassword === login) {
        return `<div class="smb-user smb-user-pw">${uiIcon("lock", 16)}<b>${escapeHtml(login)}</b>
          <label>${qT("smb_new_password")} <input type="password" autocomplete="new-password" data-q-smb-pw1></label>
          <label>${qT("smb_repeat_password")} <input type="password" autocomplete="new-password" data-q-smb-pw2></label>
          <button type="button" class="button primary" data-q-smb-pw-save="${escapeHtml(login)}" ${adminQuantum.busy ? "disabled" : ""}>${qT("smb_change_password")}</button>
          <button type="button" class="button" data-q-smb-pw-cancel>${qT("smb_cancel")}</button></div>`;
      }
      return `<div class="smb-user">${uiIcon("lock", 16)}<b>${escapeHtml(login)}</b>
        <button type="button" class="button" data-q-smb-pw="${escapeHtml(login)}">${qT("smb_change_password")}</button>
        <button type="button" class="button" data-q-smb-remove="${escapeHtml(login)}" ${adminQuantum.busy ? "disabled" : ""}>${qT("smb_remove")}</button></div>`;
    }).join("") || `<p class="settings-note">${qT("smb_no_users")}</p>`;
    body = `<div class="smb-users">${rows}</div>
      <div class="smb-add">
        <label>${qT("smb_new_user")} <input type="text" maxlength="32" autocomplete="off" placeholder="${qT("smb_new_user_hint")}" data-q-smb-login></label>
        <label>${qT("smb_password")} <input type="password" autocomplete="new-password" data-q-smb-new1></label>
        <label>${qT("smb_repeat_password")} <input type="password" autocomplete="new-password" data-q-smb-new2></label>
        <button type="button" class="button primary" data-q-smb-add ${adminQuantum.busy ? "disabled" : ""}>${uiIcon("plus", 16)} ${qT("smb_add")}</button>
      </div>`;
  }
  return `<div class="hp-box smb-card">
    <h3 class="hp-card-subtitle">${uiIcon("lock", 18)} ${qT("smb_users_title")}</h3>
    <p class="settings-note">${qT("smb_users_note")}</p>
    ${samba?.error ? `<p class="form-error">${escapeHtml(samba.error)}</p>` : ""}
    ${body}
  </div>`;
}

function renderQuantumSmb() {
  const data = adminQuantum.shares;
  if (!data) return `<div class="empty">${qT("loading")}</div>`;
  if (data.ok === false) return `<p class="form-error">${escapeHtml(data.error || "")}</p>`;
  const samba = data.samba || {};
  const list = samba.registry || [];
  const rows = list.map((u) => `
    <tr class="${u.enabled ? "" : "smb-off"}">
      <td><b>${escapeHtml(u.name)}</b></td>
      <td>${u.accounts.length ? escapeHtml(u.accounts.join(", ")) : "—*"}</td>
      <td class="smb-where" title="${escapeHtml(u.path)}">${escapeHtml(u.where || u.path)}</td>
      <td><label class="smb-switch"><input type="checkbox" data-q-smb-toggle="${escapeHtml(u.name)}" ${u.enabled ? "checked" : ""} ${adminQuantum.busy ? "disabled" : ""}>
        ${qT(u.enabled ? "smb_on" : "smb_off")}</label></td>
      <td><button type="button" class="button" data-q-smb-share-remove="${escapeHtml(u.name)}" ${adminQuantum.busy ? "disabled" : ""}>${qT("smb_remove")}</button></td>
    </tr>`).join("");
  const table = !samba.checkedAt ? `<p class="settings-note">${qT(adminQuantum.sambaScanning ? "samba_scanning" : "samba_unknown")}</p>`
    : list.length ? `<table class="smb-table"><thead><tr><th>${qT("smb_col_name")}</th><th>${qT("smb_col_owner")}</th><th>${qT("smb_col_where")}</th>
        <th>${qT("smb_col_enabled")}</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="settings-note">${qT("smb_no_shares")}</p>`;
  return `
    <p class="quantum-state">${qT("state_label")} ${quantumSambaLine(samba)}</p>
    ${samba.error ? `<p class="form-error">${escapeHtml(samba.error)}</p>` : ""}
    <div class="hp-box smb-card">
      <h3 class="hp-card-subtitle">${uiIcon("folder", 18)} ${qT("smb_shares_title")}</h3>
      ${table}
      ${list.some((u) => !u.accounts.length) ? `<p class="settings-note">${qT("smb_owner_all")}</p>` : ""}
      <p class="settings-note">${qT("smb_shares_note")}</p>
    </div>
    <p class="quantum-scan-line">
      <button type="button" class="button" data-q-shares-refresh ${adminQuantum.sambaScanning ? "disabled" : ""}>${uiIcon("refresh", 16)} ${qT("refresh")}</button>
    </p>`;
}

function sambaPasswordPair(first, second) {
  const a = document.querySelector(first)?.value || "";
  const b = document.querySelector(second)?.value || "";
  if (!a) { showToast(t("mods.quantum.smb_password_missing")); return null; }
  if (a !== b) { showToast(t("mods.quantum.smb_password_mismatch")); return null; }
  return a;
}

async function addSambaUser() {
  if (adminQuantum.busy) return;
  const login = (document.querySelector("[data-q-smb-login]")?.value || "").trim();
  if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(login)) { showToast(t("mods.quantum.job_samba_bad_login")); return; }
  const password = sambaPasswordPair("[data-q-smb-new1]", "[data-q-smb-new2]");
  if (password === null) return;
  await startQuantumJob("/api/quantum/samba/user/add", { login, password });
}

async function changeSambaPassword(login) {
  if (adminQuantum.busy) return;
  const password = sambaPasswordPair("[data-q-smb-pw1]", "[data-q-smb-pw2]");
  if (password === null) return;
  adminQuantum.smbPassword = "";
  await startQuantumJob("/api/quantum/samba/user/password", { login, password });
}

async function removeSambaUser(login) {
  if (adminQuantum.busy) return;
  const ok = await ifConfirm(t("mods.quantum.smb_remove_user_confirm", { login }), { okLabel: t("mods.quantum.smb_remove"), danger: true });
  if (!ok) return;
  await startQuantumJob("/api/quantum/samba/user/remove", { login });
}

async function toggleSambaShare(name, enabled) {
  if (adminQuantum.busy) return;
  await startQuantumJob("/api/quantum/samba/share/toggle", { name, enabled });
}

async function removeSambaShare(name) {
  if (adminQuantum.busy) return;
  const share = (adminQuantum.shares?.samba?.registry || []).find((u) => u.name === name);
  const ok = await ifConfirm(t("mods.quantum.smb_remove_share_confirm", { nazwa: name, sciezka: share?.path || "" }),
    { okLabel: t("mods.quantum.smb_remove"), danger: true });
  if (!ok) return;
  await startQuantumJob("/api/quantum/samba/share/remove", { name });
}

// ─── Praca serwera (wspólny plik stanu zadania if-aplikacje) ──────────────────────────────

async function startQuantumJob(url, body) {
  adminQuantum.busy = true;
  renderQuantumBody();
  try {
    await request(url, { method: "POST", body: JSON.stringify(body) });
    watchQuantumJob(false);
  } catch (error) {
    adminQuantum.busy = false;
    renderQuantumBody();
    showToast(error.message);
  }
}

function quantumJobText(s) {
  const code = s?.komunikat_kod;
  if (code && IF_I18N.has(`mods.quantum.job_${code}`)) return t(`mods.quantum.job_${code}`, s.zmienne || {});
  return s?.komunikat || "";
}

function quantumStageText(s) {
  if (s?.etap_kod && IF_I18N.has(`mods.quantum.stage_${s.etap_kod}`)) return t(`mods.quantum.stage_${s.etap_kod}`, s.etap_zmienne || {});
  return s?.etap || "";
}

async function watchQuantumJob(quiet) {
  clearTimeout(adminQuantum.timer);
  let s;
  try { s = await request("/api/apps/installer/status"); } catch { return; }
  if (!QUANTUM_JOBS.includes(s.rodzaj)) return;
  const box = document.querySelector("#quantumJob");
  if (s.stan === "trwa") {
    adminQuantum.busy = true;
    if (box) {
      box.innerHTML = `
        <div class="sys-upd-box apps-update-progress">
          <strong>${qT(`job_progress_${s.rodzaj}`, { percent: Number(s.procent) || 0 })}</strong>
          <span>${escapeHtml(s.serwerNieOdpowiada ? t("mods.quantum.job_no_answer") : quantumStageText(s))}</span>
          <span class="backup-progress"><span style="width:${Number(s.procent) || 0}%"></span></span>
        </div>`;
    }
    adminQuantum.timer = setTimeout(() => watchQuantumJob(quiet), 2000);
    return;
  }
  const wasBusy = adminQuantum.busy;
  adminQuantum.busy = false;
  // Nowy dysk: admin widzi w „mój folder” tylko swój folder (każdy swój) — poprawka przez API Quantum.
  if (wasBusy && s.stan === "gotowe" && s.rodzaj === "quantum_dysk_dodaj" && s.zmienne?.id && adminQuantum.status?.passwordSet) {
    try {
      await request("/api/quantum/access", { method: "POST", body: JSON.stringify({ disk: s.zmienne.id, users: {} }) });
    } catch (error) {
      showToast(error.message);
    }
  }
  await loadQuantumStatus();
  if (s.rodzaj === "quantum_udzial" || String(s.rodzaj).startsWith("quantum_samba_")) await loadQuantumShares(false);
  if (quiet && !wasBusy) return;
  await ifAlert(quantumJobText(s), { title: t(s.stan === "gotowe" ? "mods.quantum.job_done" : "mods.quantum.job_failed") });
}
