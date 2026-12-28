// mods/pliki/tab-pliki.js — Zaplecze → Konfiguracje → IF-Pliki, Darek 25.12.2026. Zastąpił panel Quantum.
// Zakładki: Foldery (włącznik i foldery widoczne w IF-Plikach), Udostępnianie (tab-udostepnianie.js), Dziennik (tab-dziennik.js).

const apT = (key, vars) => escapeHtml(t(`mods.pliki.${key}`, vars));
const apError = (error) => (window.IF_I18N?.has?.(`mods.pliki.err_${error?.code}`) ? t(`mods.pliki.err_${error.code}`) : error.message);
const AP_ICONS = { disk: "hard-drive", usb: "usb", network: "globe" };
const apOpen = new Set();               // rozwinięte gałęzie drzewa
const apDirs = new Map();               // ścieżka → podfoldery
let apChosen = [];
let apTab = "folders";

function renderPlikiTab() {
  const tabs = [["folders", "tab_folders"], ["sharing", "tab_sharing"], ["log", "tab_log"]].map(([id, label]) =>
    `<button type="button" class="ap-tab${apTab === id ? " active" : ""}" role="tab" aria-selected="${apTab === id}" data-ap-tab="${id}">${apT(label)}</button>`).join("");
  return `<div class="admin-tab-container">
    ${configsBackLinkHtml()}
    <nav class="ap-tabs" role="tablist">${tabs}</nav>
    ${apTab === "sharing" ? auHtml() : apTab === "log" ? alHtml() : apFoldersHtml()}
  </div>`;
}

function apFoldersHtml() {
  const on = moduleIsOn("filesEnabled");
  return `<div id="plikiAdmin">
    ${moduleSwitchHtml("filesEnabled", t("mods.pliki.switch_tip"), false, "mods.pliki")}
    <section class="admin-section-card">
      <h2>${uiIcon("folder-open", 22)} ${apT("adm_chosen")}</h2>
      <p class="settings-note">${apT("adm_intro")}</p>
      <div id="apChosen"></div>
      ${on ? `<p><a class="button" href="/mods/pliki/">${uiIcon("folder-open", 16)} ${apT("adm_open")}</a></p>` : ""}
    </section>
    <section class="admin-section-card">
      <h2>${uiIcon("folder-plus", 22)} ${apT("adm_add_title")}</h2>
      <p class="settings-note">${apT("adm_hidden")}</p>
      <div id="apPicker"></div>
    </section>
  </div>`;
}

const apRow = (item, inner) => `style="--pl-color:${item.color || "var(--line)"}">${uiIcon(AP_ICONS[item.kind] || "hard-drive", 18)}<span><strong>${escapeHtml(item.disk)}</strong><br><small>${escapeHtml(item.path)}${item.connected === false ? ` · ${apT("offline")}` : ""}</small></span>${inner}`;

const apBase = (path) => path.split("/").pop();
const apParent = (path) => apChosen.find((f) => path.startsWith(`${f.path}/`));

function apNode(path, name) {
  const own = apChosen.find((f) => f.path === path), parent = apParent(path), open = apOpen.has(path), dirs = apDirs.get(path);
  return `<div class="pl-tree-row">
      <button type="button" class="pl-tree-toggle" data-ap-open="${escapeHtml(path)}" aria-expanded="${open}" aria-label="${escapeHtml(name)}">${uiIcon(open ? "chevron-down" : "chevron-right", 16)}</button>
      <input type="checkbox" data-ap-check="${escapeHtml(path)}" aria-label="${escapeHtml(path)}"${own || parent ? " checked" : ""}${parent && !own ? " disabled" : ""}>
      <span>${escapeHtml(name)}${parent ? ` <small>${apT("adm_inside", { name: apBase(parent.path) })}</small>` : ""}</span>
    </div>${open ? `<div class="pl-tree-children">${!dirs ? "…" : dirs.length ? dirs.map((d) => apNode(`${path}/${d}`, d)).join("") : `<small>${apT("adm_no_dirs")}</small>`}</div>` : ""}`;
}

function apDrawTree(disks) {
  const sections = [["sec_server", "disk"], ["sec_usb", "usb"], ["sec_network", "network"]];
  return sections.map(([label, kind]) => {
    const list = disks.filter((d) => d.kind === kind);
    if (!list.length) return "";
    const devices = [...new Set(list.map((d) => d.device))];
    return `<h3 class="pl-section">${apT(label)}</h3>${devices.map((device) => {
      const group = list.filter((d) => d.device === device);
      return `<div class="pl-tree-disk" style="--pl-color:${group[0].color || "var(--line)"}">${group.map((d) => apNode(d.path, d.disk)).join("")}</div>`;
    }).join("")}`;
  }).join("");
}

let apDisks = [];
async function apLoad() {
  const picker = document.querySelector("#apPicker");
  try {
    const data = await request("/api/pliki/wybor?p=");
    if (!document.querySelector("#apPicker")) return;       // w międzyczasie otwarto inną zakładkę
    apChosen = data.chosen;
    apDisks = data.disks || [];
    document.querySelector("#apChosen").innerHTML = data.chosen.length
      ? data.chosen.map((f) => `<div class="pl-adm-row" ${apRow(f, `${f.kind === "network" ? `<select data-ap-whole="${f.id}" aria-label="${apT("adm_kind")}"><option value="0"${f.whole ? "" : " selected"}>${apT("share_only")}</option><option value="1"${f.whole ? " selected" : ""}>${apT("whole_disk")}</option></select>` : ""}<button type="button" class="button danger" data-ap-remove="${f.id}" data-ap-name="${escapeHtml(f.path)}">${uiIcon("close", 16)} ${apT("adm_remove")}</button>`)}</div>`).join("")
      : `<p class="empty">${apT("adm_none")}</p>`;
    picker.innerHTML = apDisks.length ? apDrawTree(apDisks) : `<p class="empty">${apT("adm_no_disks")}</p>`;
  } catch (error) {
    showToast(apError(error));
    if (picker) picker.innerHTML = `<p class="empty">${escapeHtml(apError(error))}</p>`;
  }
}

async function apToggle(path) {
  if (apOpen.has(path)) apOpen.delete(path);
  else {
    apOpen.add(path);
    if (!apDirs.has(path)) {
      document.querySelector("#apPicker").innerHTML = apDrawTree(apDisks);
      try {
        const data = await request(`/api/pliki/wybor?p=${encodeURIComponent(path)}`);
        apDirs.set(path, data.dirs || []);
      } catch (error) { apOpen.delete(path); showToast(apError(error)); }
    }
  }
  document.querySelector("#apPicker").innerHTML = apDrawTree(apDisks);
}

async function apCheck(box) {
  const path = box.dataset.apCheck, own = apChosen.find((f) => f.path === path);
  try {
    if (box.checked) {
      const inner = apChosen.filter((f) => f.path.startsWith(`${path}/`));
      if (inner.length && !(await ifConfirm(t("mods.pliki.adm_replace_ask", { list: inner.map((f) => f.path).join(", ") }), { okLabel: t("mods.pliki.adm_add_this") }))) return apLoad();
      await request("/api/pliki/wybor", { method: "POST", body: JSON.stringify({ add: path }) });
      showToast(t("mods.pliki.adm_added"));
    } else if (own) {
      if (!(await ifConfirm(t("mods.pliki.adm_remove_ask", { path }), { okLabel: t("mods.pliki.adm_remove"), danger: true }))) return apLoad();
      await request("/api/pliki/wybor", { method: "POST", body: JSON.stringify({ remove: own.id }) });
      showToast(t("mods.pliki.adm_removed"));
    }
  } catch (error) { showToast(apError(error)); }
  return apLoad();
}

function bindPlikiTabEvents() {
  bindConfigsBackLink();
  document.querySelectorAll("[data-ap-tab]").forEach((button) => button.addEventListener("click", () => {
    apTab = button.dataset.apTab;
    switchTab("if-pliki");
  }));
  if (apTab === "sharing") return auBind();
  if (apTab === "log") return alBind();
  bindModuleSwitches();
  apLoad();
  const root = document.querySelector("#plikiAdmin");
  root.addEventListener("change", async (event) => {
    if (event.target.dataset.apCheck) return apCheck(event.target);
    if (event.target.dataset.apWhole) {
      try { await request("/api/pliki/wybor", { method: "POST", body: JSON.stringify({ whole: event.target.dataset.apWhole, value: event.target.value === "1" }) }); }
      catch (error) { showToast(apError(error)); }
      return apLoad();
    }
  });
  root.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.apOpen) return apToggle(button.dataset.apOpen);
    try {
      if (button.dataset.apRemove) {
        if (!(await ifConfirm(t("mods.pliki.adm_remove_ask", { path: button.dataset.apName }), { okLabel: t("mods.pliki.adm_remove"), danger: true }))) return;
        await request("/api/pliki/wybor", { method: "POST", body: JSON.stringify({ remove: button.dataset.apRemove }) });
        showToast(t("mods.pliki.adm_removed"));
        return apLoad();
      }
    } catch (error) { button.disabled = false; showToast(apError(error)); }
  });
}
