// mods/siec/tab-siec.js — Zaplecze → Konfiguracje → Sieć domowa (Darek 10.12.2026).
// Kafel „Krąg”: domowe serwery, z którymi pracuje ten serwer (z nich bierzemy udziały sieciowe do Quantum).
// Kafel „Urządzenia w sieci”: [Przeszukaj sieć] → adres, nazwa, co ma (SMB, Cockpit, SSH, strona www) → [Dodaj do kręgu].
// Dane: GET /api/siec (krąg + ostatnie przeszukanie), POST /api/siec/scan, /api/siec/krag/add, /api/siec/krag/remove.

const sT = (key, vars) => escapeHtml(t(`mods.siec.${key}`, vars));
const SIEC_WHAT = { smb: "what_smb", cockpit: "what_cockpit", ssh: "what_ssh", www: "what_www" };
const adminSiec = { data: null, error: "", timer: null, busy: false };

function renderSiecTab() {
  return `<div id="adminSiecRoot">
    <div class="admin-tab-container">
      ${configsBackLinkHtml()}
      <section class="admin-section-card" id="siecBody"><div class="empty">${sT("loading")}</div></section>
    </div>
  </div>`;
}

function bindSiecTabEvents() {
  const root = document.querySelector("#adminSiecRoot");
  if (!root) return;
  bindConfigsBackLink();
  root.addEventListener("click", (event) => {
    if (event.target.closest("[data-siec-scan]")) startSiecScan();
    const add = event.target.closest("[data-siec-add]");
    if (add) changeSiecKrag("add", add.dataset.siecAdd);
    const remove = event.target.closest("[data-siec-remove]");
    if (remove) changeSiecKrag("remove", remove.dataset.siecRemove);
  });
  window.__activeTabCleanup = () => clearTimeout(adminSiec.timer);
  loadSiec();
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
  const body = document.querySelector("#siecBody");
  if (!body) return;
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
