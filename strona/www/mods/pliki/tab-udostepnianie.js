// mods/pliki/tab-udostepnianie.js — Zaplecze → Konfiguracje → IF-Pliki → Udostępnianie (Darek 25.12.2026).
// Udziały tego serwera z rejestru Samby (te same co w Cockpit): kto ma dostęp, gdzie, wyłącz, usuń. Folder i pliki zostają.
// Odczyt: GET /api/samba. Zmiany robi zadanie serwera if-aplikacje; jego komunikaty są w napisach mods.siec.

const AU_JOBS = ["samba_udzial_wlacz", "samba_udzial_usun", "samba_konto_dodaj", "samba_konto_haslo"];
const AU_HOME = "dom";                        // wspólne konto domowników (www-helper/pliki-udzialy.js)
const auKind = (u) => /^IF-Pliki: (dom|wlasny) /.exec(u.note || "")?.[1] || "";
const AU_MAX_AGE = 5 * 60 * 1000;
const auState = { samba: null, error: "", scanning: false, busy: false, timer: null };
const auOpen = () => Boolean(document.querySelector("#auBody"));
const auSiec = (key, vars) => (IF_I18N.has(`mods.siec.${key}`) ? t(`mods.siec.${key}`, vars) : "");

function auTable(list) {
  if (!list.length) return `<p class="settings-note">${apT("shares_none")}</p>`;
  const busy = auState.busy ? "disabled" : "";
  const rows = list.map((u) => `
    <tr class="${u.enabled ? "" : "au-off"}">
      <td data-label="${apT("shares_col_name")}"><b>${escapeHtml(u.name)}</b></td>
      <td data-label="${apT("shares_col_who")}">${auKind(u) ? `<b>${apT(`share_${auKind(u)}`)}</b><br>` : ""}${u.accounts.length ? escapeHtml(u.accounts.join(", "))
        : `<span class="au-warn">${uiIcon("triangle-alert", 14)} ${apT("shares_everyone")}</span>`}</td>
      <td data-label="${apT("shares_col_where")}"><span class="au-path">${escapeHtml(u.path)}${u.state && u.state !== "ok" ? `<br>${smbStateHtml(u.state)}` : ""}</span></td>
      <td data-label="${apT("shares_col_state")}"><label class="au-switch"><input type="checkbox" data-au-toggle="${escapeHtml(u.name)}" ${u.enabled ? "checked" : ""} ${busy}>
        ${apT(u.enabled ? "shares_on" : "shares_off")}</label></td>
      <td><button type="button" class="button" data-au-remove="${escapeHtml(u.name)}" ${busy}>${apT("shares_remove")}</button></td>
    </tr>`).join("");
  return `<table class="au-table"><thead><tr><th>${apT("shares_col_name")}</th><th>${apT("shares_col_who")}</th>
      <th>${apT("shares_col_where")}</th><th>${apT("shares_col_state")}</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    ${list.some((u) => u.enabled && !u.accounts.length) ? `<p class="settings-note">${apT("shares_everyone_note")}</p>` : ""}`;
}

// Wspólne konto domowników: login „dom”, hasło ustawia administrator.
function auHomeHtml(samba) {
  const ready = samba.accounts.includes(AU_HOME), busy = auState.busy ? "disabled" : "";
  return `<div class="au-home"><h3>${uiIcon("house", 18)} ${apT("home_title")}</h3>
    <p class="settings-note">${apT(ready ? "home_ready" : "home_missing")}</p>
    <form data-au-home><label>${escapeHtml(t(`mods.pliki.home_password${ready ? "_new" : ""}`))}<input type="password" name="password" autocomplete="new-password" maxlength="128" required ${busy}></label>
      <label>${apT("home_repeat")}<input type="password" name="again" autocomplete="new-password" maxlength="128" required ${busy}></label>
      <button class="button primary" ${busy}>${apT(ready ? "home_change" : "home_create")}</button></form></div>`;
}

function auHomeSave(form) {
  const { password, again } = form.elements, ready = auState.samba.accounts.includes(AU_HOME);
  if (password.value !== again.value) return showToast(t("mods.pliki.home_differ"));
  auStart(`/api/samba/user/${ready ? "password" : "add"}`, { login: AU_HOME, password: password.value });
}

function auRender() {
  const body = document.querySelector("#auBody");
  if (!body) return;
  const samba = auState.samba;
  const error = auState.error || samba?.error || "";
  body.innerHTML = `
    ${error ? `<p class="form-error">${escapeHtml(error)}</p>` : ""}
    ${samba?.checkedAt && !samba.running ? `<p class="au-warn">${uiIcon("triangle-alert", 16)} ${escapeHtml(auSiec("samba_stopped"))}</p>` : ""}
    ${samba?.checkedAt ? auTable(samba.registry || []) + smbHomesHtml((samba.homes || []).filter((h) => h.name !== AU_HOME)) + auHomeHtml(samba) : `<p class="settings-note">${escapeHtml(auSiec(auState.scanning ? "samba_scanning" : "samba_unknown"))}</p>`}
    <p><button type="button" class="button" data-au-refresh ${auState.scanning || auState.busy ? "disabled" : ""}>${uiIcon("refresh", 16)} ${escapeHtml(auSiec("refresh"))}</button></p>`;
}

async function auLoad(scanIfOld) {
  try {
    auState.samba = (await request("/api/samba")).samba;
    auState.error = "";
  } catch (error) { auState.error = error.message; }
  auRender();
  const checked = auState.samba?.checkedAt;
  if (scanIfOld && (!checked || Date.now() - checked > AU_MAX_AGE)) auScan(true);   // z przeszukaniem sieci: adresy mogły się zmienić
}

// Świeżą listę robi zadanie serwera — czekamy na nowy odczyt do 30 s.
async function auScan(discover = false) {
  if (auState.scanning || auState.busy) return;
  const before = auState.samba?.checkedAt || 0;
  auState.scanning = true;
  auRender();
  try {
    if (discover) await smbNetDiscover();
    await request("/api/samba/scan", { method: "POST", body: "{}" });
    for (let i = 0; i < 40 && auOpen(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const { samba } = await request("/api/samba");
      if ((samba?.checkedAt || 0) > before) { auState.samba = samba; break; }
    }
  } catch (error) { if (!(await appsBusyOffer(error))) auState.error = error.message; }
  auState.scanning = false;
  auRender();
  if (auOpen()) smbNetLoad();
}

async function auStart(url, body) {
  auState.busy = true;
  auRender();
  try {
    await request(url, { method: "POST", body: JSON.stringify(body) });
    auWatch(false);
  } catch (error) {
    auState.busy = false;
    auRender();
    if (!(await appsBusyOffer(error))) showToast(error.message);
  }
}

async function auWatch(quiet) {
  clearTimeout(auState.timer);
  let s;
  try { s = await request("/api/apps/installer/status"); } catch { return; }
  const box = document.querySelector("#auJob");
  if (!box || !AU_JOBS.includes(s.rodzaj)) return;
  if (s.stan === "trwa") {
    auState.busy = true;
    const percent = Number(s.procent) || 0;
    box.innerHTML = `<div class="sys-upd-box apps-update-progress">
      <strong>${escapeHtml(auSiec(`job_progress_${s.rodzaj}`, { percent }))}</strong>
      ${s.serwerNieOdpowiada ? `<span>${escapeHtml(auSiec("job_no_answer"))}</span>` : ""}
      <span class="backup-progress"><span style="width:${percent}%"></span></span>
      ${s.czekaNaSerwer ? `<span>${appsCancelButtonHtml()}</span>` : ""}</div>`;
    auState.timer = setTimeout(() => auWatch(quiet), 2000);
    return;
  }
  box.innerHTML = "";
  const wasBusy = auState.busy;
  auState.busy = false;
  await auLoad(false);
  if (quiet && !wasBusy) return;
  await ifAlert(auSiec(`job_${s.komunikat_kod}`, s.zmienne || {}) || s.komunikat || "", { title: auSiec(s.stan === "gotowe" ? "job_done" : "job_failed") });
}

function auHtml() {
  return `<section class="admin-section-card" id="auRoot">
    <h2>${uiIcon("link", 22)} ${apT("shares_title")}</h2>
    <p class="settings-note">${apT("shares_note")}</p>
    <div id="auJob"></div>
    <div id="auBody"></div>
    <div id="smbNet"></div>
  </section>`;
}

function auBind() {
  const root = document.querySelector("#auRoot");
  root.addEventListener("change", (event) => {
    const input = event.target.closest("[data-au-toggle]");
    if (input) auStart("/api/samba/share/toggle", { name: input.dataset.auToggle, enabled: input.checked });
  });
  root.addEventListener("submit", (event) => {
    if (!event.target.matches("[data-au-home]")) return;
    event.preventDefault();
    auHomeSave(event.target);
  });
  root.addEventListener("click", async (event) => {
    if (event.target.closest("[data-au-refresh]")) return auScan(true);
    if (event.target.closest("[data-apps-cancel]")) return appsCancelRequest().then(() => auWatch(false));
    const button = event.target.closest("[data-au-remove]");
    if (!button || auState.busy) return;
    const name = button.dataset.auRemove;
    const share = (auState.samba?.registry || []).find((u) => u.name === name);
    const ok = share && await ifConfirm(auSiec("smb_remove_share_confirm", { nazwa: name, sciezka: share.path }), { okLabel: t("mods.pliki.shares_remove"), danger: true });
    if (ok) auStart("/api/samba/share/remove", { name });
  });
  window.__activeTabCleanup = () => clearTimeout(auState.timer);
  auState.busy = false;
  auRender();
  smbNetMount();
  auLoad(true);
  auWatch(true);
}
