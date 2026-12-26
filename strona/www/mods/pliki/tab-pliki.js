// mods/pliki/tab-pliki.js — Zaplecze → Konfiguracje → IF-Browser (także z Modułów), Darek 25.12.2026. Zastąpił panel Quantum.
// Zakładki: Foldery (włącznik i foldery widoczne w IF-Browser), Udostępnianie (tab-udostepnianie.js), Dziennik (tab-dziennik.js).

const apT = (key, vars) => escapeHtml(t(`mods.pliki.${key}`, vars));
const apError = (error) => (window.IF_I18N?.has?.(`mods.pliki.err_${error?.code}`) ? t(`mods.pliki.err_${error.code}`) : error.message);
const AP_ICONS = { disk: "hard-drive", usb: "usb", network: "globe" };
let apPath = "";
let apTab = "folders";

function renderPlikiTab(fromConfigs = false) {
  const tabs = [["folders", "tab_folders"], ["sharing", "tab_sharing"], ["log", "tab_log"]].map(([id, label]) =>
    `<button type="button" class="ap-tab${apTab === id ? " active" : ""}" role="tab" aria-selected="${apTab === id}" data-ap-tab="${id}">${apT(label)}</button>`).join("");
  return `<div class="admin-tab-container">
    ${fromConfigs ? configsBackLinkHtml() : `<a href="#" class="button module-back-link" data-modules-back>${escapeHtml(t("mods.language.back"))}</a>`}
    <nav class="ap-tabs" role="tablist">${tabs}</nav>
    ${apTab === "sharing" ? auHtml() : apTab === "log" ? alHtml() : apFoldersHtml()}
  </div>`;
}

function apFoldersHtml() {
  const on = moduleIsOn("filesEnabled");
  return `<div id="plikiAdmin">
    ${moduleSwitchHtml("filesEnabled", t("mods.pliki.switch_tip"))}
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

async function apLoad(path = apPath) {
  const picker = document.querySelector("#apPicker");
  try {
    const data = await request(`/api/pliki/wybor?p=${encodeURIComponent(path)}`);
    if (!document.querySelector("#apPicker")) return;       // w międzyczasie otwarto inną zakładkę
    apPath = data.path || "";
    document.querySelector("#apChosen").innerHTML = data.chosen.length
      ? data.chosen.map((f) => `<div class="pl-adm-row" ${apRow(f, `<button type="button" class="button danger" data-ap-remove="${f.id}" data-ap-name="${escapeHtml(f.path)}">${uiIcon("close", 16)} ${apT("adm_remove")}</button>`)}</div>`).join("")
      : `<p class="empty">${apT("adm_none")}</p>`;
    if (data.disks) {
      picker.innerHTML = data.disks.length
        ? data.disks.map((d) => `<button type="button" class="pl-adm-row" data-ap-go="${escapeHtml(d.path)}" ${apRow(d, uiIcon("chevron-right", 18))}</button>`).join("")
        : `<p class="empty">${apT("adm_no_disks")}</p>`;
      return;
    }
    const listed = data.chosen.some((f) => f.path === apPath);
    picker.innerHTML = `
      <div class="pl-adm-bar">
        <button type="button" class="button" data-ap-up>${uiIcon("arrow-left", 16)} ${apT("up")}</button>
        <code>${escapeHtml(apPath)}</code>
        <button type="button" class="button primary" data-ap-add${listed ? " disabled" : ""}>${uiIcon("plus", 16)} ${apT(listed ? "adm_already" : "adm_add_this")}</button>
      </div>
      <div class="pl-adm-list">${data.dirs.length ? data.dirs.map((name) => `<button type="button" class="pl-adm-row" data-ap-go="${escapeHtml(`${apPath}/${name}`)}">${uiIcon("folder", 18)}<span>${escapeHtml(name)}</span>${uiIcon("chevron-right", 18)}</button>`).join("") : `<p class="empty">${apT("adm_no_dirs")}</p>`}</div>`;
  } catch (error) {
    showToast(apError(error));
    if (path) return apLoad("");
    if (picker) picker.innerHTML = `<p class="empty">${escapeHtml(apError(error))}</p>`;
  }
}

function bindPlikiTabEvents(fromConfigs = false) {
  if (fromConfigs) bindConfigsBackLink(); else bindModulesBackLink();
  document.querySelectorAll("[data-ap-tab]").forEach((button) => button.addEventListener("click", () => {
    apTab = button.dataset.apTab;
    switchTab(fromConfigs ? "if-browser" : "pliki");
  }));
  if (apTab === "sharing") return auBind();
  if (apTab === "log") return alBind();
  bindModuleSwitches();
  apPath = "";
  apLoad();
  document.querySelector("#plikiAdmin").addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.apGo) return apLoad(button.dataset.apGo);
    if ("apUp" in button.dataset) {
      const up = apPath.split("/").slice(0, -1).join("/");
      return apLoad(/^\/mnt(\/siec)?$/.test(up) ? "" : up);
    }
    try {
      if ("apAdd" in button.dataset) {
        button.disabled = true;
        await request("/api/pliki/wybor", { method: "POST", body: JSON.stringify({ add: apPath }) });
        showToast(t("mods.pliki.adm_added"));
        return apLoad();
      }
      if (button.dataset.apRemove) {
        if (!(await ifConfirm(t("mods.pliki.adm_remove_ask", { path: button.dataset.apName }), { okLabel: t("mods.pliki.adm_remove"), danger: true }))) return;
        await request("/api/pliki/wybor", { method: "POST", body: JSON.stringify({ remove: button.dataset.apRemove }) });
        showToast(t("mods.pliki.adm_removed"));
        return apLoad();
      }
    } catch (error) { button.disabled = false; showToast(apError(error)); }
  });
}
