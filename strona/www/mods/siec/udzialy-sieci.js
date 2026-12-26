// mods/siec/udzialy-sieci.js — udziały Samby z innych serwerów i komputerów w domu (Darek 25.12.2026).
// Wspólne dla „Samba i sieć lokalna” oraz IF-Browser → Udostępnianie. Dane: GET /api/samba (devices); sprawdza zadanie serwera.
// Login urządzenia zostaje na serwerze (tylko root): POST /api/quantum/net/connect. Napisy: mods.siec (net_*).

const smbNet = { devices: null, open: "", busy: false, timer: null };
const smbT = (key, vars) => escapeHtml(t(`mods.siec.${key}`, vars));

// Stan udziału: działa albo co jest nie tak. Bez stanu (stara wersja zadania serwera) — nic.
function smbStateHtml(state) {
  if (!state) return "";
  const good = state === "ok";
  return `<span class="${good ? "siec-me" : "smb-bad"}">${uiIcon(good ? "ok" : "warning", 14)} ${smbT(`net_state_${["ok", "odmowa", "brak_dysku", "brak_folderu"].includes(state) ? state : "blad"}`)}</span>`;
}

// Foldery domowe tego serwera: Samba pokazuje każdemu tylko jego własny.
function smbHomesHtml(homes) {
  return homes?.length ? `<p class="settings-note"><b>${smbT("homes_title")}</b> ${homes.map((h) => escapeHtml(h.name)).join(", ")}. ${smbT("homes_note")}</p>` : "";
}

function smbNetDevice(d) {
  const busy = smbNet.busy ? "disabled" : "";
  const form = smbNet.open === d.ip ? `<form class="smb-add" data-net-form="${escapeHtml(d.ip)}">
      <label>${smbT("net_login")} <input name="login" autocomplete="off" autocapitalize="none" maxlength="64" required value="${escapeHtml(d.login)}"></label>
      <label>${smbT("smb_password")} <input name="password" type="password" autocomplete="new-password" maxlength="128" required></label>
      <button class="button primary" ${busy}>${smbT("net_connect")}</button>
      <button type="button" class="button" data-net-cancel>${smbT("smb_cancel")}</button></form>` : "";
  const error = d.errorCode ? `<p class="smb-bad">${uiIcon("warning", 14)} ${smbT(d.errorCode === "net_unreachable" ? (d.shares.length ? "net_off" : "net_off_empty") : d.errorCode === "net_logon_failed" ? "net_bad_password" : "net_failed")}</p>` : "";
  const list = d.shares.length ? `<ul class="smb-net-list">${d.shares.map((s) => `<li><b>${escapeHtml(s.name)}</b> ${d.errorCode ? "" : smbStateHtml(s.state)}</li>`).join("")}</ul>`
    : d.errorCode ? "" : `<p class="settings-note">${smbT(d.checkedAt ? "net_empty" : "net_needs_login")}</p>`;
  return `<div class="smb-net-device">
    <div class="siec-line"><b>${escapeHtml(d.name)}</b> <code>${escapeHtml(d.ip)}</code>
      ${d.checkedAt ? `<span class="siec-me">${smbT("net_as", { login: d.login, date: IF_FORMAT.dateTime(new Date(d.checkedAt).toISOString()) })}</span>` : ""}
      ${form ? "" : `<button type="button" class="button" data-net-open="${escapeHtml(d.ip)}" ${busy}>${smbT(d.login || d.errorCode ? "net_change" : "net_give")}</button>`}</div>
    ${error}${form}${list}</div>`;
}

function smbNetRender() {
  const box = document.querySelector("#smbNet");
  if (!box) return;
  const list = smbNet.devices;
  box.innerHTML = `<div class="siec-card">
    <h3 class="hp-card-subtitle">${uiIcon("globe", 18)} ${smbT("net_title")}</h3>
    <p class="settings-note">${smbT("net_note")}</p>
    ${smbNet.busy ? `<p class="settings-note">${uiIcon("refresh", 14)} ${smbT("net_working")}</p>` : ""}
    ${!list ? `<p class="settings-note">${smbT("loading")}</p>` : list.map(smbNetDevice).join("") || `<p class="settings-note">${smbT("net_none")}</p>`}
  </div>`;
}

// Odświeżenie danych. Otwartego formularza z wpisanym hasłem nie przerysowujemy.
async function smbNetLoad() {
  try { smbNet.devices = (await request("/api/samba")).devices || []; } catch (error) { showToast(error.message); }
  if (!smbNet.open || smbNet.busy) smbNetRender();
}

async function smbNetConnect(ip, login, password) {
  const device = smbNet.devices.find((d) => d.ip === ip);
  smbNet.busy = true;
  try {
    if (!device.circle) await request("/api/siec/krag/add", { method: "POST", body: JSON.stringify({ ip }) });
    await request("/api/quantum/net/connect", { method: "POST", body: JSON.stringify({ ip, login, password }) });
    smbNet.open = "";
    smbNetRender();
    smbNetWatch();
  } catch (error) {
    smbNet.busy = false;
    smbNetRender();
    if (!(await appsBusyOffer(error))) showToast(error.message);
  }
}

async function smbNetWatch() {
  clearTimeout(smbNet.timer);
  if (!document.querySelector("#smbNet")) return;
  let s;
  try { s = await request("/api/apps/installer/status"); } catch { s = null; }
  if (!s || (s.stan === "trwa" && s.rodzaj === "quantum_siec_polacz")) {
    smbNet.timer = setTimeout(smbNetWatch, 1500);
    return;
  }
  smbNet.busy = false;
  await smbNetLoad();
  const key = `mods.siec.job_${s.komunikat_kod}`;
  if (s.rodzaj === "quantum_siec_polacz") await ifAlert(IF_I18N.has(key) ? t(key, s.zmienne || {}) : s.komunikat || "", { title: t(`mods.siec.${s.stan === "gotowe" ? "job_done" : "job_failed"}`) });
}

// Ręczne „Sprawdź ponownie”: najpierw szukamy maszyn w sieci (ok. 15 s), żeby lista objęła też nowe.
async function smbNetDiscover() {
  try {
    await request("/api/siec/scan", { method: "POST", body: "{}" });
    for (let i = 0; i < 20; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      if (!(await request("/api/siec")).scanning) return;
    }
  } catch { /* bez przeszukania zostaje poprzednia lista maszyn */ }
}

function smbNetMount() {
  const box = document.querySelector("#smbNet");
  smbNet.open = "";
  smbNet.busy = false;
  box.addEventListener("click", (event) => {
    const open = event.target.closest("[data-net-open]");
    if (open) { smbNet.open = open.dataset.netOpen; smbNetRender(); box.querySelector("[data-net-form] input")?.focus(); }
    if (event.target.closest("[data-net-cancel]")) { smbNet.open = ""; smbNetRender(); }
  });
  box.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    if (!smbNet.busy) smbNetConnect(form.dataset.netForm, form.elements.login.value.trim(), form.elements.password.value);
  });
  smbNetRender();
  smbNetLoad();
}
