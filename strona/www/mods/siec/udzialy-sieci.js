// mods/siec/udzialy-sieci.js — udziały Samby z innych serwerów i komputerów w domu (Darek 25.12.2026).
// Wspólne dla „Samba i sieć lokalna” oraz IF-Pliki → Udostępnianie. Dane: GET /api/samba (devices); sprawdza zadanie serwera.
// Login urządzenia zostaje na serwerze (tylko root): POST /api/siec/udzialy/connect. Napisy: mods.siec (net_*).

const smbNet = { devices: null, attached: [], filesOn: true, open: "", busy: false, turn: null, timer: null };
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

const smbNetKey = (ip, share) => `${ip}/${share}`;

// Jeden folder = jeden wiersz: nazwa, stan i przełącznik zawsze po prawej (Darek 26.12.2026: poprzedni układ był nieczytelny).
function smbNetRow(d, share) {
  const a = smbNet.attached.find((x) => x.ip === d.ip && x.share === share.name), on = Boolean(a?.shown), key = smbNetKey(d.ip, share.name);
  const refused = !a && share.state && share.state !== "ok";
  let text = on ? "net_on" : "net_off_row", look = on ? " is-on" : "";
  if (smbNet.turn?.key === key) { text = smbNet.turn.on ? "net_turning_on" : "net_turning_off"; look = ""; }
  else if (on && a.health && a.health !== "ok") { text = "net_silent"; look = " is-bad"; }
  const state = refused ? smbStateHtml(share.state) : `<span class="net-state${look}">${smbT(text)}</span>`;
  const checked = smbNet.turn?.key === key ? smbNet.turn.on : on;
  const off = smbNet.busy || (!a && d.errorCode);
  return `<li class="net-row">${uiIcon("folder", 18)}<span class="net-name">${escapeHtml(share.name)}</span>${state}
    ${refused ? "" : `<label class="net-switch"><input type="checkbox" role="switch" data-net-switch="${escapeHtml(key)}" data-net-ip="${escapeHtml(d.ip)}" data-net-share="${escapeHtml(share.name)}"
      aria-label="${escapeHtml(`${d.name}: ${share.name}`)}" ${checked ? "checked" : ""} ${off ? "disabled" : ""}><span class="module-switch-track" aria-hidden="true"></span></label>`}</li>`;
}

function smbNetForm(d) {
  const busy = smbNet.busy ? "disabled" : "";
  return smbNet.open !== d.ip ? "" : `<form class="smb-add" data-net-form="${escapeHtml(d.ip)}">
      <label>${smbT("net_login")} <input name="login" autocomplete="off" autocapitalize="none" maxlength="64" required value="${escapeHtml(d.login)}"></label>
      <label>${smbT("smb_password")} <input name="password" type="password" autocomplete="new-password" maxlength="128" required></label>
      <button class="button primary" ${busy}>${smbT("net_sign_in")}</button>
      <button type="button" class="button" data-net-cancel ${busy}>${smbT("smb_cancel")}</button></form>`;
}

// Adres pokazujemy tylko wtedy, gdy dwa urządzenia mają tę samą nazwę.
function smbNetHead(d, list, icon, note, button) {
  const twin = list.filter((x) => x.name === d.name).length > 1;
  return `<div class="net-head">${uiIcon(icon, 20)}<span class="net-name"><b>${escapeHtml(d.name)}</b>${twin ? ` <small>${escapeHtml(d.ip)}</small>` : ""}${note ? `<small class="net-as">${note}</small>` : ""}</span>
    ${smbNet.open === d.ip ? "" : `<button type="button" class="button" data-net-open="${escapeHtml(d.ip)}" ${smbNet.busy ? "disabled" : ""}>${smbT(button)}</button>`}</div>`;
}

function smbNetDevice(d, list) {
  const mine = smbNet.attached.filter((a) => a.ip === d.ip), lost = mine.some((a) => a.health && a.health !== "ok");
  // Podłączony folder, którego urządzenie już nie pokazuje, też musi mieć wiersz — inaczej nie dałoby się go wyłączyć.
  const shares = [...d.shares, ...mine.filter((a) => !d.shares.some((s) => s.name === a.share)).map((a) => ({ name: a.share, state: "" }))];
  const problem = d.errorCode === "net_logon_failed" ? "net_bad_password" : d.errorCode === "net_unreachable" || mine.some((a) => a.health === "offline") ? "net_device_off" : d.errorCode ? "net_failed" : lost ? "net_not_attached" : "";
  const again = problem && problem !== "net_bad_password" && d.login;
  return `<section class="net-device">
    ${smbNetHead(d, list, "server", d.login ? smbT("net_signed_in", { login: d.login }) : "", problem === "net_bad_password" ? "net_sign_again" : "net_change")}
    ${problem ? `<div class="net-problem"><span class="smb-bad">${uiIcon("warning", 14)} ${smbT(problem, { name: d.name })}</span>
      ${again ? `<button type="button" class="button" data-net-again="${escapeHtml(d.ip)}" ${smbNet.busy ? "disabled" : ""}>${uiIcon("refresh", 14)} ${smbT("net_again")}</button>` : ""}</div>` : ""}
    ${smbNetForm(d)}
    ${shares.length ? `<ul class="net-rows">${shares.map((s) => smbNetRow(d, s)).join("")}</ul>` : problem ? "" : `<p class="settings-note net-none">${smbT("net_empty")}</p>`}</section>`;
}

function smbNetLocked(d, list) {
  return `<div class="net-locked">${smbNetHead(d, list, "lock", "", "net_sign_in")}${smbNetForm(d)}</div>`;
}

function smbNetRender() {
  const box = document.querySelector("#smbNet");
  if (!box) return;
  const focus = document.activeElement?.dataset?.netSwitch;
  // Podłączone foldery z urządzenia, którego nie ma już na liście (np. zmieniło adres).
  const gone = [...new Map(smbNet.attached.filter((a) => !smbNet.devices?.some((d) => d.ip === a.ip)).map((a) => [a.ip, { ip: a.ip, name: a.device || a.ip, login: "", shares: [], errorCode: "" }])).values()];
  const list = smbNet.devices && [...smbNet.devices, ...gone];
  const open = (d) => Boolean(d.login) || smbNet.attached.some((a) => a.ip === d.ip);
  const ready = (list || []).filter(open), locked = (list || []).filter((d) => !open(d));
  box.innerHTML = `<div class="siec-card">
    <h3 class="hp-card-subtitle">${uiIcon("globe", 18)} ${smbT("net_title")}</h3>
    <p class="settings-note">${smbT("net_note")}</p>
    ${smbNet.devices && !smbNet.filesOn ? `<p class="net-problem"><span class="smb-bad">${uiIcon("warning", 14)} ${smbT("net_files_off")}</span></p>` : ""}
    ${!list ? `<p class="settings-note">${smbT("loading")}</p>` : !list.length ? `<p class="settings-note">${smbT("net_none")}</p>` : ready.map((d) => smbNetDevice(d, list)).join("")}
    ${locked.length ? `<h4 class="smb-net-sub">${smbT("net_locked_title")}</h4><section class="net-device">${locked.map((d) => smbNetLocked(d, list)).join("")}</section>` : ""}
    <p class="settings-note" aria-live="polite">${smbNet.busy && !smbNet.turn ? smbT("net_working") : ""}</p>
  </div>`;
  if (focus) [...box.querySelectorAll("[data-net-switch]")].find((el) => el.dataset.netSwitch === focus)?.focus();
}

// Odświeżenie danych. Otwartego formularza z wpisanym hasłem nie przerysowujemy.
async function smbNetLoad() {
  try {
    const data = await request("/api/samba");
    smbNet.devices = data.devices || [];
    smbNet.attached = data.attached || [];
    smbNet.filesOn = data.filesOn !== false;
  } catch (error) { showToast(error.message); }
  if (!smbNet.open || smbNet.busy) smbNetRender();
}

async function smbNetConnect(ip, login, password) {
  const device = smbNet.devices.find((d) => d.ip === ip);
  smbNet.busy = true;
  try {
    if (!device.circle) await request("/api/siec/krag/add", { method: "POST", body: JSON.stringify({ ip }) });
    await request("/api/siec/udzialy/connect", { method: "POST", body: JSON.stringify({ ip, login, password }) });
    smbNet.open = "";
    smbNetRender();
    smbNetWatch();
  } catch (error) {
    smbNet.busy = false;
    smbNetRender();
    if (!(await appsBusyOffer(error))) showToast(error.message);
  }
}

const SMB_NET_JOBS = ["siec_polacz", "siec_dodaj", "siec_usun", "siec_ponow"];

async function smbNetJob(path, body, turn = null) {
  smbNet.busy = true;
  smbNet.turn = turn;
  smbNetRender();
  try {
    await request(`/api/siec/udzialy/${path}`, { method: "POST", body: JSON.stringify(body) });
    smbNetWatch();
  } catch (error) {
    smbNet.busy = false;
    smbNet.turn = null;
    smbNetRender();
    if (!(await appsBusyOffer(error))) showToast(error.message);
  }
}

// Przełącznik: włączenie podłącza folder i dodaje go do „Pliki”, wyłączenie zabiera go stamtąd i odłącza.
async function smbNetSwitch(input) {
  const { netIp: ip, netShare: share, netSwitch: key } = input.dataset, on = input.checked;
  const a = smbNet.attached.find((x) => x.ip === ip && x.share === share);
  if (!on) {
    const used = a.used?.length ? ` ${t("mods.siec.net_turn_off_used", { names: a.used.join(", ") })}` : "";
    if (!(await ifConfirm(t("mods.siec.net_turn_off_ask", { name: share }) + used, { okLabel: t("mods.siec.net_turn_off"), danger: true }))) return smbNetRender();
    return smbNetJob("remove", { id: a.id }, { key, on });
  }
  if (!a) {
    try {
      if (!smbNet.devices.find((d) => d.ip === ip)?.circle) await request("/api/siec/krag/add", { method: "POST", body: JSON.stringify({ ip }) });
    } catch (error) { showToast(error.message); return smbNetRender(); }
    return smbNetJob("add", { ip, share }, { key, on });
  }
  // Podłączony wcześniej, ale nie ma go w „Pliki”: wystarczy dodać.
  try { await request("/api/siec/udzialy/show", { method: "POST", body: JSON.stringify({ id: a.id }) }); } catch (error) { showToast(error.message); }
  smbNetLoad();
}

function smbNetAgain(ip) {
  const lost = smbNet.attached.some((a) => a.ip === ip && a.health === "missing"), known = smbNet.devices.find((d) => d.ip === ip);
  return lost ? smbNetJob("retry", {}) : known?.circle ? smbNetJob("connect", { ip }) : smbNetLoad();
}

async function smbNetWatch() {
  clearTimeout(smbNet.timer);
  if (!document.querySelector("#smbNet")) return;
  let s;
  try { s = await request("/api/apps/installer/status"); } catch { s = null; }
  if (!s || (s.stan === "trwa" && SMB_NET_JOBS.includes(s.rodzaj))) {
    smbNet.timer = setTimeout(smbNetWatch, 1500);
    return;
  }
  smbNet.busy = false;
  smbNet.turn = null;
  await smbNetLoad();
  if (!SMB_NET_JOBS.includes(s.rodzaj)) return;
  const key = `mods.siec.job_${s.komunikat_kod}`, text = IF_I18N.has(key) ? t(key, s.zmienne || {}) : s.komunikat || "";
  if (s.stan === "gotowe") showToast(text); else await ifAlert(text, { title: t("mods.siec.job_failed") });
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
  smbNet.turn = null;
  box.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button?.dataset.netAgain) return smbNetAgain(button.dataset.netAgain);
    const open = event.target.closest("[data-net-open]");
    if (open) { smbNet.open = open.dataset.netOpen; smbNetRender(); box.querySelector("[data-net-form] input")?.focus(); }
    if (event.target.closest("[data-net-cancel]")) { smbNet.open = ""; smbNetRender(); }
  });
  box.addEventListener("change", (event) => { if (event.target.dataset.netSwitch) smbNetSwitch(event.target); });
  box.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    if (!smbNet.busy) smbNetConnect(form.dataset.netForm, form.elements.login.value.trim(), form.elements.password.value);
  });
  smbNetRender();
  smbNetLoad();
}
