// mods/siec/tab-siec.js — Zaplecze → Konfiguracje → Samba i sieć lokalna (Darek 10.12.2026). Dwie zakładki:
//   Samba        — kafel Użytkownicy SMB: konta Samby tego serwera (dodaj, zmień hasło, usuń — konto w systemie zostaje);
//                  kafel Udziały SMB: udziały Samby tego serwera (jak w Cockpit), włącz/wyłącz, usuń — folder zostaje.
//                  Udział jest własnością Samby; w Quantum zostają tylko linki i ich zamiana w udział (Darek 10.12.2026).
//                  Zmiany robi zadanie serwera if-aplikacje (karteczka); odczyt: GET /api/samba, POST /api/quantum/samba/*.
//   Sieć lokalna — kafel „Krąg”: domowe serwery, z którymi pracuje ten serwer (z nich udziały sieciowe do Quantum);
//                  kafel „Urządzenia w sieci”: [Przeszukaj sieć] → adres, nazwa, co ma → [Dodaj do kręgu].
//                  Dane: GET /api/siec, POST /api/siec/scan, /api/siec/krag/add, /api/siec/krag/remove.

const sT = (key, vars) => escapeHtml(t(`mods.siec.${key}`, vars));
const SIEC_WHAT = { smb: "what_smb", cockpit: "what_cockpit", ssh: "what_ssh", www: "what_www" };
const SIEC_TABS = [{ id: "samba", label: "tab_samba" }, { id: "lan", label: "tab_lan" }];
const SIEC_SAMBA_JOBS = ["quantum_samba_konto_dodaj", "quantum_samba_konto_haslo", "quantum_samba_konto_usun",
  "quantum_samba_udzial_wlacz", "quantum_samba_udzial_usun"];
const SIEC_SAMBA_MAX_AGE = 5 * 60 * 1000;
const adminSiec = { tab: "samba", data: null, error: "", timer: null, busy: false,
  samba: null, sambaError: "", sambaScanning: false, jobBusy: false, jobTimer: null, smbPassword: "" };

function renderSiecTab() {
  return `<div id="adminSiecRoot">
    <div class="admin-tab-container">
      ${configsBackLinkHtml()}
      <section class="admin-section-card">
        <nav class="siec-tabs" role="tablist">${SIEC_TABS.map((tab) =>
          `<button type="button" class="siec-tab" role="tab" data-siec-tab="${tab.id}">${sT(tab.label)}</button>`).join("")}</nav>
        <div id="siecJob"></div>
        <div id="siecBody"><div class="empty">${sT("loading")}</div></div>
        <div id="smbNet"></div>
      </section>
    </div>
  </div>`;
}

function bindSiecTabEvents() {
  const root = document.querySelector("#adminSiecRoot");
  if (!root) return;
  bindConfigsBackLink();
  root.addEventListener("change", (event) => {
    const toggle = event.target.closest("[data-smb-toggle]");
    if (toggle) startSambaJob("/api/quantum/samba/share/toggle", { name: toggle.dataset.smbToggle, enabled: toggle.checked });
  });
  root.addEventListener("click", (event) => {
    const shareRemove = event.target.closest("[data-smb-share-remove]");
    if (shareRemove) removeSambaShare(shareRemove.dataset.smbShareRemove);
    if (event.target.closest("[data-smb-refresh]")) scanSamba(true);
    const tabButton = event.target.closest("[data-siec-tab]");
    if (tabButton) { adminSiec.tab = tabButton.dataset.siecTab; renderSiecBody(); }
    const pwOpen = event.target.closest("[data-smb-pw]");
    if (pwOpen) { adminSiec.smbPassword = pwOpen.dataset.smbPw; renderSiecBody(); }
    if (event.target.closest("[data-smb-pw-cancel]")) { adminSiec.smbPassword = ""; renderSiecBody(); }
    const pwSave = event.target.closest("[data-smb-pw-save]");
    if (pwSave) changeSambaPassword(pwSave.dataset.smbPwSave);
    const userRemove = event.target.closest("[data-smb-remove]");
    if (userRemove) removeSambaUser(userRemove.dataset.smbRemove);
    if (event.target.closest("[data-smb-add]")) addSambaUser();
    if (event.target.closest("[data-apps-cancel]")) appsCancelRequest().then(() => { adminSiec.sambaError = ""; watchSambaJob(false); loadSamba(false); });
    if (event.target.closest("[data-siec-scan]")) startSiecScan();
    const add = event.target.closest("[data-siec-add]");
    if (add) changeSiecKrag("add", add.dataset.siecAdd);
    const remove = event.target.closest("[data-siec-remove]");
    if (remove) changeSiecKrag("remove", remove.dataset.siecRemove);
  });
  window.__activeTabCleanup = () => { clearTimeout(adminSiec.timer); clearTimeout(adminSiec.jobTimer); };
  smbNetMount();
  loadSiec();
  loadSamba(true);
  watchSambaJob(true);
}

async function loadSiec() {
  clearTimeout(adminSiec.timer);
  try {
    adminSiec.data = await request("/api/siec");
    adminSiec.error = adminSiec.data.scanError || "";
  } catch (error) {
    adminSiec.error = error.message;
  }
  renderSiecBody();
  // Przeszukiwanie trwa w tle (ok. 15 s) — co 2 s pytamy, czy już jest wynik.
  if (adminSiec.data?.scanning) adminSiec.timer = setTimeout(loadSiec, 2000);
}

async function startSiecScan() {
  if (adminSiec.data?.scanning) return;
  try {
    await request("/api/siec/scan", { method: "POST", body: "{}" });
    adminSiec.error = "";
  } catch (error) {
    adminSiec.error = error.message;
  }
  loadSiec();
}

async function changeSiecKrag(action, ip) {
  if (adminSiec.busy) return;
  adminSiec.busy = true;
  try {
    const data = await request(`/api/siec/krag/${action}`, { method: "POST", body: JSON.stringify({ ip }) });
    adminSiec.data = { ...adminSiec.data, krag: data.krag, skan: data.skan };
    adminSiec.error = "";
  } catch (error) {
    adminSiec.error = error.message;
  }
  adminSiec.busy = false;
  renderSiecBody();
}

function siecTags(co) {
  return (co || []).map((what) => `<span class="siec-tag ${what === "smb" ? "smb" : ""}">${sT(SIEC_WHAT[what] || "what_www")}</span>`).join("");
}

function siecName(name) {
  return name ? escapeHtml(name) : "—";
}

function renderSiecBody() {
  document.querySelectorAll("[data-siec-tab]").forEach((button) => {
    const active = button.dataset.siecTab === adminSiec.tab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  const body = document.querySelector("#siecBody");
  if (!body) return;
  document.querySelector("#smbNet").hidden = adminSiec.tab !== "samba";
  if (adminSiec.tab === "samba") {
    body.innerHTML = renderSambaUsers() + renderSambaShares();
    return;
  }
  const data = adminSiec.data;
  if (!data) {
    body.innerHTML = adminSiec.error ? `<p class="form-error">${escapeHtml(adminSiec.error)}</p>` : `<div class="empty">${sT("loading")}</div>`;
    return;
  }
  const krag = data.krag || [];
  const skan = data.skan;
  const inKrag = (ip) => krag.some((u) => u.ip === ip);
  const kragHtml = krag.length
    ? `<table class="siec-table"><thead><tr><th>${sT("col_name")}</th><th>${sT("col_address")}</th><th>${sT("col_has")}</th><th></th></tr></thead><tbody>${
      krag.map((u) => `<tr><td><b>${siecName(u.nazwa)}</b></td><td><code>${escapeHtml(u.ip)}</code></td><td>${siecTags(u.co)}</td>
        <td><button type="button" class="button" data-siec-remove="${escapeHtml(u.ip)}" ${adminSiec.busy ? "disabled" : ""}>${sT("remove")}</button></td></tr>`).join("")
    }</tbody></table>`
    : `<p class="settings-note">${sT("krag_empty")}</p>`;
  let list;
  if (data.scanning) {
    list = `<p class="settings-note">${uiIcon("refresh", 14)} ${sT("scanning")}</p>`;
  } else if (!skan) {
    list = `<p class="settings-note">${sT("not_scanned")}</p>`;
  } else {
    const rows = skan.urzadzenia.map((u) => `<tr><td><code>${escapeHtml(u.ip)}</code></td><td>${siecName(u.nazwa)}</td><td>${siecTags(u.co)}</td><td>${
      u.ten ? `<span class="siec-me">${sT("this_server")}</span>`
        : inKrag(u.ip) ? `<span class="siec-me">${uiIcon("ok", 14)} ${sT("in_krag")}</span>`
          : `<button type="button" class="button primary" data-siec-add="${escapeHtml(u.ip)}" ${adminSiec.busy ? "disabled" : ""}>${uiIcon("plus", 16)} ${sT("add")}</button>`
    }</td></tr>`).join("");
    const when = new Date(skan.czas).toLocaleString(document.documentElement.lang || undefined, { dateStyle: "short", timeStyle: "short" });
    list = `<table class="siec-table"><thead><tr><th>${sT("col_address")}</th><th>${sT("col_name")}</th><th>${sT("col_has")}</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <p class="settings-note">${sT("found", { count: skan.urzadzenia.length, siec: skan.siec, czas: when })}</p>`;
  }
  body.innerHTML = `
    ${adminSiec.error ? `<p class="form-error">${escapeHtml(adminSiec.error)}</p>` : ""}
    <div class="siec-card">
      <h3 class="hp-card-subtitle">${uiIcon("target", 18)} ${sT("krag_title")}</h3>
      <p class="settings-note">${sT("krag_note")}</p>
      ${kragHtml}
    </div>
    <div class="siec-card">
      <h3 class="hp-card-subtitle">${uiIcon("search", 18)} ${sT("devices_title")}</h3>
      ${list}
      <div class="siec-line"><button type="button" class="button" data-siec-scan ${data.scanning ? "disabled" : ""}>${uiIcon("refresh", 16)} ${sT("scan")}</button></div>
      <p class="settings-note">${sT("scan_note")}</p>
    </div>`;
}

// ─── Zakładka Samba: Użytkownicy SMB (przeniesione z Quantum → Home, Darek 10.12.2026) ─────────────────

async function loadSamba(scanIfOld) {
  try {
    adminSiec.samba = (await request("/api/samba")).samba;
    adminSiec.sambaError = "";
    adminSiec.sambaErrorCode = "";
  } catch (error) {
    adminSiec.sambaError = error.message;
  }
  renderSiecBody();
  const checked = adminSiec.samba?.checkedAt;
  if (scanIfOld && (!checked || Date.now() - checked > SIEC_SAMBA_MAX_AGE)) scanSamba();
}

// Odświeżenie listy kont robi zadanie serwera (pdbedit) — czekamy na nowy odczyt do 30 s.
async function scanSamba(discover = false) {
  if (adminSiec.sambaScanning || adminSiec.jobBusy) return;
  const before = adminSiec.samba?.checkedAt || 0;
  adminSiec.sambaScanning = true;
  renderSiecBody();
  try {
    if (discover) await smbNetDiscover();
    await request("/api/quantum/samba/scan", { method: "POST", body: "{}" });
    for (let i = 0; i < 40; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const data = await request("/api/samba");
      if ((data.samba?.checkedAt || 0) > before) { adminSiec.samba = data.samba; break; }
    }
  } catch (error) {
    adminSiec.sambaError = error.message;
    adminSiec.sambaErrorCode = error.code || "";
  }
  adminSiec.sambaScanning = false;
  renderSiecBody();
  smbNetLoad();
}

function renderSambaUsers() {
  const samba = adminSiec.samba;
  let body;
  if (!samba?.checkedAt) {
    body = `<p class="settings-note">${sT(adminSiec.sambaScanning ? "samba_scanning" : "samba_unknown")}</p>`;
  } else {
    const busy = adminSiec.jobBusy ? "disabled" : "";
    const rows = samba.accounts.map((login) => {
      if (adminSiec.smbPassword === login) {
        return `<div class="smb-user smb-user-pw">${uiIcon("lock", 16)}<b>${escapeHtml(login)}</b>
          <label>${sT("smb_new_password")} <input type="password" autocomplete="new-password" data-smb-pw1></label>
          <label>${sT("smb_repeat_password")} <input type="password" autocomplete="new-password" data-smb-pw2></label>
          <button type="button" class="button primary" data-smb-pw-save="${escapeHtml(login)}" ${busy}>${sT("smb_change_password")}</button>
          <button type="button" class="button" data-smb-pw-cancel>${sT("smb_cancel")}</button></div>`;
      }
      return `<div class="smb-user">${uiIcon("lock", 16)}<b>${escapeHtml(login)}</b>
        <button type="button" class="button" data-smb-pw="${escapeHtml(login)}">${sT("smb_change_password")}</button>
        <button type="button" class="button" data-smb-remove="${escapeHtml(login)}" ${busy}>${sT("smb_remove")}</button></div>`;
    }).join("") || `<p class="settings-note">${sT("smb_no_users")}</p>`;
    body = `<div class="smb-users">${rows}</div>
      <div class="smb-add">
        <label>${sT("smb_new_user")} <input type="text" maxlength="32" autocomplete="off" placeholder="${sT("smb_new_user_hint")}" data-smb-login></label>
        <label>${sT("smb_password")} <input type="password" autocomplete="new-password" data-smb-new1></label>
        <label>${sT("smb_repeat_password")} <input type="password" autocomplete="new-password" data-smb-new2></label>
        <button type="button" class="button primary" data-smb-add ${busy}>${uiIcon("plus", 16)} ${sT("smb_add")}</button>
      </div>`;
  }
  return `<div class="siec-card">
    <h3 class="hp-card-subtitle">${uiIcon("lock", 18)} ${sT("smb_users_title")}</h3>
    <p class="settings-note">${sT("smb_users_note")}</p>
    ${adminSiec.sambaError ? `<p class="form-error">${escapeHtml(adminSiec.sambaError)}</p>
      ${adminSiec.sambaErrorCode === "apps_busy" ? `<p>${appsCancelButtonHtml()}</p>` : ""}` : ""}
    ${samba?.error ? `<p class="form-error">${escapeHtml(samba.error)}</p>` : ""}
    ${body}
  </div>`;
}

function renderSambaShares() {
  const samba = adminSiec.samba;
  const list = samba?.registry || [];
  const busy = adminSiec.jobBusy ? "disabled" : "";
  const rows = list.map((u) => `
    <tr class="${u.enabled ? "" : "smb-off"}">
      <td><b>${escapeHtml(u.name)}</b></td>
      <td>${u.accounts.length ? escapeHtml(u.accounts.join(", ")) : "—*"}</td>
      <td class="smb-where" title="${escapeHtml(u.path)}">${escapeHtml(u.where || u.path)}${u.state && u.state !== "ok" ? `<br>${smbStateHtml(u.state)}` : ""}</td>
      <td><label class="smb-switch"><input type="checkbox" data-smb-toggle="${escapeHtml(u.name)}" ${u.enabled ? "checked" : ""} ${busy}>
        ${sT(u.enabled ? "smb_on" : "smb_off")}</label></td>
      <td><button type="button" class="button" data-smb-share-remove="${escapeHtml(u.name)}" ${busy}>${sT("smb_remove")}</button></td>
    </tr>`).join("");
  const state = !samba?.checkedAt ? ""
    : samba.running ? `<span class="siec-me">${uiIcon("ok", 14)} ${sT("samba_running")}</span>`
      : `<span class="form-error">${uiIcon("warning", 14)} ${sT("samba_stopped")}</span>`;
  const table = !samba?.checkedAt ? `<p class="settings-note">${sT(adminSiec.sambaScanning ? "samba_scanning" : "samba_unknown")}</p>`
    : list.length ? `<table class="smb-table"><thead><tr><th>${sT("smb_col_name")}</th><th>${sT("smb_col_owner")}</th><th>${sT("smb_col_where")}</th>
        <th>${sT("smb_col_enabled")}</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="settings-note">${sT("smb_no_shares")}</p>`;
  return `<div class="siec-card">
    <h3 class="hp-card-subtitle">${uiIcon("folder", 18)} ${sT("smb_shares_title")} ${state}</h3>
    ${table}
    ${smbHomesHtml(samba?.homes)}
    ${list.some((u) => !u.accounts.length) ? `<p class="settings-note">${sT("smb_owner_all")}</p>` : ""}
    <p class="settings-note">${sT("smb_shares_note")}</p>
    <div class="siec-line"><button type="button" class="button" data-smb-refresh ${adminSiec.sambaScanning || adminSiec.jobBusy ? "disabled" : ""}>${uiIcon("refresh", 16)} ${sT("refresh")}</button></div>
  </div>`;
}

async function removeSambaShare(name) {
  if (adminSiec.jobBusy) return;
  const share = (adminSiec.samba?.registry || []).find((u) => u.name === name);
  const ok = await ifConfirm(t("mods.siec.smb_remove_share_confirm", { nazwa: name, sciezka: share?.path || "" }),
    { okLabel: t("mods.siec.smb_remove"), danger: true });
  if (!ok) return;
  await startSambaJob("/api/quantum/samba/share/remove", { name });
}

function sambaPasswordPair(first, second) {
  const a = document.querySelector(first)?.value || "";
  const b = document.querySelector(second)?.value || "";
  if (!a) { showToast(t("mods.siec.smb_password_missing")); return null; }
  if (a !== b) { showToast(t("mods.siec.smb_password_mismatch")); return null; }
  return a;
}

async function startSambaJob(url, body) {
  if (adminSiec.jobBusy) return;
  adminSiec.jobBusy = true;
  renderSiecBody();
  try {
    await request(url, { method: "POST", body: JSON.stringify(body) });
    watchSambaJob(false);
  } catch (error) {
    adminSiec.jobBusy = false;
    renderSiecBody();
    if (!(await appsBusyOffer(error))) showToast(error.message);
  }
}

async function addSambaUser() {
  if (adminSiec.jobBusy) return;
  const login = (document.querySelector("[data-smb-login]")?.value || "").trim();
  if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(login)) { showToast(t("mods.siec.job_samba_bad_login")); return; }
  const password = sambaPasswordPair("[data-smb-new1]", "[data-smb-new2]");
  if (password === null) return;
  await startSambaJob("/api/quantum/samba/user/add", { login, password });
}

async function changeSambaPassword(login) {
  if (adminSiec.jobBusy) return;
  const password = sambaPasswordPair("[data-smb-pw1]", "[data-smb-pw2]");
  if (password === null) return;
  adminSiec.smbPassword = "";
  await startSambaJob("/api/quantum/samba/user/password", { login, password });
}

async function removeSambaUser(login) {
  if (adminSiec.jobBusy) return;
  const ok = await ifConfirm(t("mods.siec.smb_remove_user_confirm", { login }), { okLabel: t("mods.siec.smb_remove"), danger: true });
  if (!ok) return;
  await startSambaJob("/api/quantum/samba/user/remove", { login });
}

function sambaJobText(s, prefix, fallback) {
  const key = `mods.siec.${prefix}${s?.[prefix === "job_" ? "komunikat_kod" : "etap_kod"] || ""}`;
  const vars = (prefix === "job_" ? s?.zmienne : s?.etap_zmienne) || {};
  return IF_I18N.has(key) && !key.endsWith("_") ? t(key, vars) : fallback || "";
}

// Postęp pracy serwera na górze karty (wspólny plik stanu zadania if-aplikacje).
async function watchSambaJob(quiet) {
  clearTimeout(adminSiec.jobTimer);
  let s;
  try { s = await request("/api/apps/installer/status"); } catch { return; }
  if (!SIEC_SAMBA_JOBS.includes(s.rodzaj)) return;
  const box = document.querySelector("#siecJob");
  if (s.stan === "trwa") {
    adminSiec.jobBusy = true;
    if (box) {
      box.innerHTML = `
        <div class="sys-upd-box apps-update-progress">
          <strong>${sT(`job_progress_${s.rodzaj}`, { percent: Number(s.procent) || 0 })}</strong>
          <span>${escapeHtml(s.serwerNieOdpowiada ? t("mods.siec.job_no_answer") : sambaJobText(s, "stage_", s.etap))}</span>
          <span class="backup-progress"><span style="width:${Number(s.procent) || 0}%"></span></span>
          ${s.czekaNaSerwer ? `<span>${appsCancelButtonHtml()}</span>` : ""}
        </div>`;
    }
    adminSiec.jobTimer = setTimeout(() => watchSambaJob(quiet), 2000);
    return;
  }
  if (box) box.innerHTML = "";
  const wasBusy = adminSiec.jobBusy;
  adminSiec.jobBusy = false;
  await loadSamba(false);
  if (quiet && !wasBusy) return;
  await ifAlert(sambaJobText(s, "job_", s.komunikat), { title: t(s.stan === "gotowe" ? "mods.siec.job_done" : "mods.siec.job_failed") });
}
