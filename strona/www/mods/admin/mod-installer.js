// mod-installer.js — Instalator Modułów i moduły zainstalowane (Zaplecze → Moduły), Darek 9.12.2026.
// Strona robi wszystko, co wspólne (kafel, włączniki, karta z „Wróć”, PIN, menu, napisy z langs/);
// moduł w module.js tylko wypełnia swoją kartę: IFModules.add("<moduł>", { card(box, ctx) { … } }).

let installedModules = null;          // lista z /api/mods/installed (null = jeszcze nie wczytana)
let installedModulesLoading = false;
let modulesHubOpenMod = new URLSearchParams(window.location.search).get("mod") || null;
let modInstallPayload = null;         // { zip } albo { url } — ostatnio sprawdzona paczka
let modInstallResult = null;

// ─── Rejestr modułów (module.js woła IFModules.add) ──────────────────────────────
const IF_MODULE_DEFS = {};
const IF_MODULE_WAITING = {};
window.IFModules = {
  add(id, def) {
    IF_MODULE_DEFS[id] = def || {};
    (IF_MODULE_WAITING[id] || []).forEach((resolve) => resolve(IF_MODULE_DEFS[id]));
    delete IF_MODULE_WAITING[id];
  }
};

function loadInstalledModuleScript(mod) {
  if (IF_MODULE_DEFS[mod.id]) return Promise.resolve(IF_MODULE_DEFS[mod.id]);
  return new Promise((resolve, reject) => {
    (IF_MODULE_WAITING[mod.id] = IF_MODULE_WAITING[mod.id] || []).push(resolve);
    if (document.querySelector(`script[data-installed-module="${mod.id}"]`)) return;
    const script = document.createElement("script");
    script.src = `/mods/${encodeURIComponent(mod.id)}/module.js?v=${encodeURIComponent(mod.version || "0")}`;
    script.dataset.installedModule = mod.id;
    script.onerror = () => reject(new Error(t("admin.modules.inst_load_failed")));
    document.head.appendChild(script);
    // module.js bez IFModules.add — po chwili zgłaszamy błąd zamiast czekać bez końca.
    setTimeout(() => { if (!IF_MODULE_DEFS[mod.id]) reject(new Error(t("admin.modules.inst_no_register", { id: mod.id }))); }, 8000);
  });
}

// Narzędzia strony dla modułu (ctx) — moduł nie pisze własnych.
function moduleContext(mod) {
  return {
    id: mod.id,
    t(key, vars) {
      const full = `mods.${mod.id}.${key}`;
      return IF_I18N.has(full) ? t(full, vars) : key;
    },
    icon(name, size = 18) {
      const value = String(name || "");
      if (/\.(png|svg|webp|jpe?g|gif)$/i.test(value)) {
        return `<img src="/icons/${encodeURIComponent(value)}" alt="" width="${size}" height="${size}" style="object-fit: contain; vertical-align: middle;">`;
      }
      return uiIcon(value, size);
    },
    load: () => request(`/api/mods/${encodeURIComponent(mod.id)}/data`),
    save: (data) => request(`/api/mods/${encodeURIComponent(mod.id)}/data`, { method: "PUT", body: JSON.stringify(data || {}) }),
    // Hasło albo klucz modułu: zapis na serwerze, bez odczytu (secretInfo mówi tylko, które są zapisane); status — wynik zadania serwera.
    secretInfo: () => request(`/api/mods/${encodeURIComponent(mod.id)}/secret`),
    saveSecret: (name, value) => request(`/api/mods/${encodeURIComponent(mod.id)}/secret/${encodeURIComponent(name)}`, { method: "PUT", body: JSON.stringify({ value }) }),
    removeSecret: (name) => request(`/api/mods/${encodeURIComponent(mod.id)}/secret/${encodeURIComponent(name)}`, { method: "DELETE" }),
    status: () => request(`/api/mods/${encodeURIComponent(mod.id)}/status`),
    toast: (text) => showToast(text),
    confirm: (text, options) => ifConfirm(text, options)
  };
}

// ─── Lista zainstalowanych ────────────────────────────────────────────────────────
function ensureInstalledModulesLoaded() {
  if (installedModules || installedModulesLoading) return;
  installedModulesLoading = true;
  request("/api/mods/installed")
    .then((data) => { installedModules = Array.isArray(data.modules) ? data.modules : []; })
    .catch(() => { installedModules = []; })
    .finally(() => {
      installedModulesLoading = false;
      if (state.activeTab === "modules" && typeof switchTab === "function") switchTab("modules");
    });
}

function installedModuleById(id) {
  return (installedModules || []).find((mod) => mod.id === id) || null;
}

// Nazwa i opis: w języku ojczystym autora, gdy strona działa w tym języku; inaczej angielskie (puste → ojczyste).
function installedModuleText(mod, field) {
  const native = mod[`${field}_native`];
  if (native && mod.native_language && IF_I18N.language === mod.native_language) return native;
  return mod[field] || native || mod.id;
}

function installedModuleIsOff(id) {
  return Array.isArray(state.settings?.modulesOff) && state.settings.modulesOff.includes(id);
}

async function setInstalledModuleOn(id, on) {
  const list = (Array.isArray(state.settings?.modulesOff) ? state.settings.modulesOff : []).filter((item) => item !== id);
  if (!on) list.push(id);
  await putSettings({ modulesOff: list });
}

// „modal: false” w install.txt — moduł nie otwiera się w okienku na stronie głównej (Darek 9.12.2026).
function installedModuleNoModal(mod) {
  return /^(false|no|nie|0)$/i.test(String(mod?.modal ?? "").trim());
}

// Kafle zainstalowanych modułów ({ id, html }) — te same zasady co wbudowanych (Reguła modułów 7.12, „PIN” i „+menu” 9.12).
function renderInstalledModuleTiles() {
  return (installedModules || []).map((mod) => {
    const off = installedModuleIsOff(mod.id);
    const inMenu = moduleInList("menuModules", mod.id);
    const withPin = moduleInList("pinModules", mod.id);
    // „Okienko” (Darek 9.12.2026): zablokowane, gdy install.txt modułu ma „modal: false”.
    const modalBlocked = installedModuleNoModal(mod);
    const inModal = !modalBlocked && moduleInList("modalModules", mod.id);
    const modalTip = modalBlocked ? "admin.modules.modal_blocked" : off ? "admin.modules.pin_off_module" : inModal ? "admin.modules.modal_on" : "admin.modules.modal_off";
    const html = `
    <div class="module-tile-wrap${off ? " is-off" : " is-on"}" data-module-tile="${escapeHtml(mod.id)}">
    <label class="module-tile-switch" title="${escapeHtml(t(off ? "admin.modules.switch_off" : "admin.modules.switch_on"))}">
      <span class="sr-only">${escapeHtml(t("admin.modules.switch_on"))}</span>
      <input type="checkbox" role="switch" data-installed-switch="${escapeHtml(mod.id)}"${off ? "" : " checked"}>
      <span class="module-switch-track" aria-hidden="true"></span>
    </label>
    <div class="module-tile-options">
    <label class="module-tile-menu${off ? " is-disabled" : ""}" title="${escapeHtml(t(off ? "admin.modules.pin_off_module" : withPin ? "admin.modules.pin_on" : "admin.modules.pin_off"))}">
      <span class="module-tile-menu-text">${escapeHtml(t("admin.modules.pin_label"))}</span>
      <input type="checkbox" role="switch" data-module-list="pinModules" data-module-id="${escapeHtml(mod.id)}"${withPin ? " checked" : ""}${off ? " disabled" : ""}>
      <span class="module-switch-track" aria-hidden="true"></span>
    </label>
    <label class="module-tile-menu${off ? " is-disabled" : ""}" title="${escapeHtml(t(off ? "admin.modules.menu_off_module" : inMenu ? "admin.modules.menu_on" : "admin.modules.menu_off"))}">
      <span class="module-tile-menu-text">${escapeHtml(t("admin.modules.menu_label"))}</span>
      <input type="checkbox" role="switch" data-module-list="menuModules" data-module-id="${escapeHtml(mod.id)}"${inMenu ? " checked" : ""}${off ? " disabled" : ""}>
      <span class="module-switch-track" aria-hidden="true"></span>
    </label>
    <label class="module-tile-menu${off || modalBlocked ? " is-disabled" : ""}" title="${escapeHtml(t(modalTip))}">
      <span class="module-tile-menu-text">${escapeHtml(t("admin.modules.modal_label"))}</span>
      <input type="checkbox" role="switch" data-module-list="modalModules" data-module-id="${escapeHtml(mod.id)}"${inModal ? " checked" : ""}${off || modalBlocked ? " disabled" : ""}>
      <span class="module-switch-track" aria-hidden="true"></span>
    </label>
    </div>
    <button type="button" class="module-tile" data-installed-module="${escapeHtml(mod.id)}">
      <span class="module-tile-icon">${uiIcon(mod.icon || "puzzle", 28)}</span>
      <span class="module-tile-name">${escapeHtml(installedModuleText(mod, "name"))}</span>
      <span class="module-tile-desc">${escapeHtml(installedModuleText(mod, "description"))}</span>
      ${off ? `<span class="backup-badge">${escapeHtml(t("admin.modules.off"))}</span>` : ""}
    </button>
    </div>`;
    return { id: mod.id, html };
  });
}

function bindInstalledModuleTiles() {
  document.querySelectorAll("[data-installed-switch]").forEach((input) => {
    input.addEventListener("change", async () => {
      input.disabled = true;
      try {
        await setInstalledModuleOn(input.dataset.installedSwitch, input.checked);
        showToast(t(input.checked ? "admin.modules.switched_on" : "admin.modules.switched_off"));
        switchTab(state.activeTab);
      } catch (error) {
        input.checked = !input.checked;
        input.disabled = false;
        showToast(error.message);
      }
    });
  });
  document.querySelectorAll("[data-installed-module]").forEach((tile) => {
    tile.addEventListener("click", () => {
      modulesHubOpenMod = tile.dataset.installedModule;
      switchTab("modules");
    });
  });
}

// ─── Karta zainstalowanego modułu: ramka strony + treść z module.js ──────────────
function renderInstalledModuleCard() {
  const mod = installedModuleById(modulesHubOpenMod);
  if (!mod) {
    return `<div class="admin-tab-container"><div class="empty">${escapeHtml(t(installedModules ? "admin.modules.inst_not_found" : "admin.modules.inst_loading"))}</div></div>`;
  }
  const off = installedModuleIsOff(mod.id);
  return `
    <div class="admin-tab-container">
      <a href="#" class="button module-back-link" data-installed-back>${escapeHtml(t("mods.language.back"))}</a>
      <section class="admin-section-card module-switch-card${off ? "" : " is-on"}">
        <label class="module-switch">
          <span class="module-switch-text">
            <strong>${escapeHtml(t(off ? "admin.modules.switch_off" : "admin.modules.switch_on"))}</strong>
            <small>${escapeHtml(t(off ? "admin.modules.switch_off_hint" : "admin.modules.switch_on_hint"))}</small>
          </span>
          <input type="checkbox" role="switch" data-installed-switch="${escapeHtml(mod.id)}"${off ? "" : " checked"}>
          <span class="module-switch-track" aria-hidden="true"></span>
        </label>
      </section>
      <section class="admin-section-card">
        <h2>${uiIcon(mod.icon || "puzzle", 22)} ${escapeHtml(installedModuleText(mod, "name"))}</h2>
        ${off ? `<p class="settings-note">${escapeHtml(t("admin.modules.disabled_note"))}</p>`
              : `<div id="installedModuleBox"><div class="empty">${escapeHtml(t("admin.modules.inst_loading"))}</div></div>`}
      </section>
    </div>`;
}

function bindInstalledModuleCard() {
  document.querySelector("[data-installed-back]")?.addEventListener("click", (event) => {
    event.preventDefault();
    modulesHubOpenMod = null;
    switchTab("modules");
  });
  bindInstalledModuleTiles();
  const mod = installedModuleById(modulesHubOpenMod);
  const box = document.querySelector("#installedModuleBox");
  if (!mod || !box) return;
  loadInstalledModuleScript(mod)
    .then((def) => {
      if (!document.body.contains(box)) return;
      box.innerHTML = "";
      // card() może być async — błąd modułu pokazujemy w karcie, zamiast zostawić ją pustą.
      if (typeof def.card === "function") return def.card(box, moduleContext(mod));
    })
    .catch((error) => {
      box.innerHTML = `<p class="settings-note">${escapeHtml(error.message)}</p>`;
    });
}

// ─── Zakładka Instalator ─────────────────────────────────────────────────────────
function renderModulesInstaller() {
  const builtIn = MODULES_REGISTRY.map((mod) => `
    <tr>
      <td>${uiIcon(mod.icon, 18)}</td>
      <td><strong>${escapeHtml(IF_I18N.has(`admin.modules.${mod.id}_name`) ? t(`admin.modules.${mod.id}_name`) : IF_I18N.has(`mods.${mod.id}.title`) ? t(`mods.${mod.id}.title`) : mod.name)}</strong></td>
      <td>—</td><td>Idea Forge</td>
      <td><span class="backup-badge">${escapeHtml(t("admin.modules.inst_builtin"))}</span></td>
    </tr>`).join("");
  const installed = (installedModules || []).map((mod) => `
    <tr>
      <td>${uiIcon(mod.icon || "puzzle", 18)}</td>
      <td><strong>${escapeHtml(installedModuleText(mod, "name"))}</strong></td>
      <td>${escapeHtml(mod.version || "")}</td>
      <td>${mod.author_url && /^https?:\/\//i.test(mod.author_url) ? `<a href="${escapeHtml(mod.author_url)}" target="_blank" rel="noopener">${escapeHtml(mod.author || "")}</a>` : escapeHtml(mod.author || "")}</td>
      <td><button type="button" class="button danger" data-module-uninstall="${escapeHtml(mod.id)}">${uiIcon("trash", 14)} ${escapeHtml(t("admin.modules.inst_uninstall"))}</button></td>
    </tr>`).join("");
  return `
    <h3 class="hp-card-title">${uiIcon("download", 20)} ${escapeHtml(t("admin.modules.inst_title"))}</h3>
    <p class="settings-note">${escapeHtml(t("admin.modules.inst_intro"))}</p>
    <div class="mod-install-sources">
      <div class="hp-box">
        <strong>${escapeHtml(t("admin.modules.inst_from_file"))}</strong>
        <input type="file" id="modInstallFile" accept=".zip,application/zip">
        <button type="button" class="button" id="modCheckFile">${uiIcon("search", 16)} ${escapeHtml(t("admin.modules.inst_check"))}</button>
      </div>
      <div class="hp-box">
        <strong>${escapeHtml(t("admin.modules.inst_from_url"))}</strong>
        <input type="url" id="modInstallUrl" placeholder="https://github.com/…/releases/download/…/module.zip">
        <button type="button" class="button" id="modCheckUrl">${uiIcon("search", 16)} ${escapeHtml(t("admin.modules.inst_check"))}</button>
      </div>
    </div>
    <p class="settings-note">${escapeHtml(t("admin.modules.inst_trust"))}</p>
    <div id="modInstallResult">${renderModInstallResult()}</div>
    <h3 class="hp-card-title">${uiIcon("modules", 20)} ${escapeHtml(t("admin.modules.inst_list_title"))}</h3>
    <table class="modules-guide-table mod-installed-table">
      <thead><tr><th></th><th>${escapeHtml(t("admin.modules.inst_col_name"))}</th><th>${escapeHtml(t("admin.modules.inst_col_version"))}</th><th>${escapeHtml(t("admin.modules.inst_col_author"))}</th><th></th></tr></thead>
      <tbody>${builtIn}${installed}</tbody>
    </table>`;
}

function renderModInstallResult() {
  const r = modInstallResult;
  if (!r) return "";
  const info = r.info || {};
  const head = info.name ? `
    <div class="mod-install-head">
      <span class="module-tile-icon">${uiIcon(info.icon || "puzzle", 28)}</span>
      <div>
        <strong>${escapeHtml(installedModuleText({ ...info, id: r.id }, "name"))}</strong> <small>${escapeHtml(info.version || "")}</small><br>
        <small>${escapeHtml(installedModuleText({ ...info, id: r.id }, "description"))}</small><br>
        <small>${escapeHtml(t("admin.modules.inst_author_line", { author: info.author || "?", license: info.license || "?" }))}</small>
      </div>
    </div>` : "";
  if (r.problems && r.problems.length) {
    const items = r.problems.map((p) => `<li>${escapeHtml(t(`admin.modules.inst_p_${p.code}`, p))}</li>`).join("");
    return `<section class="hp-box mod-install-box is-bad">${head}
      <p><strong>${escapeHtml(t("admin.modules.inst_refused"))}</strong></p><ul>${items}</ul></section>`;
  }
  let action = "";
  if (r.status === "new") action = `<button type="button" class="button primary" id="modInstallGo">${uiIcon("download", 16)} ${escapeHtml(t("admin.modules.inst_install"))}</button>`;
  else if (r.status === "update") action = `<button type="button" class="button primary" id="modInstallGo">${uiIcon("refresh", 16)} ${escapeHtml(t("admin.modules.inst_update", { from: r.installedVersion || "?", to: info.version || "?" }))}</button>`;
  else if (r.status === "same") action = `<p>${escapeHtml(t("admin.modules.inst_same"))}</p>`;
  else if (r.status === "older") action = `<p>${escapeHtml(t("admin.modules.inst_older", { have: r.installedVersion || "?" }))}</p>`;
  const tester = r.tester ? `<p class="settings-note">${escapeHtml(t("admin.modules.inst_tester"))}</p>` : "";
  return `<section class="hp-box mod-install-box is-ok">${head}<p>${escapeHtml(t("admin.modules.inst_ok"))}</p>${tester}${action}</section>`;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || "").replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(new Error(t("admin.modules.inst_read_failed")));
    reader.readAsDataURL(file);
  });
}

async function checkModulePackage(payload, button) {
  button.disabled = true;
  try {
    modInstallResult = await request("/api/mods/check", { method: "POST", body: JSON.stringify(payload) });
    modInstallPayload = payload;
  } catch (error) {
    modInstallResult = null;
    modInstallPayload = null;
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
  const box = document.querySelector("#modInstallResult");
  if (box) box.innerHTML = renderModInstallResult();
  bindModInstallGo();
}

function bindModInstallGo() {
  document.querySelector("#modInstallGo")?.addEventListener("click", async (event) => {
    const r = modInstallResult;
    if (!r || !modInstallPayload) return;
    if (r.status === "update" && !(await ifConfirm(t("admin.modules.inst_update_confirm", { from: r.installedVersion || "?", to: r.info?.version || "?" })))) return;
    event.currentTarget.disabled = true;
    try {
      await request("/api/mods/install", { method: "POST", body: JSON.stringify(modInstallPayload) });
      showToast(t(r.status === "update" ? "admin.modules.inst_updated" : "admin.modules.inst_installed"));
      // Nowe napisy modułu wczytuje strona przy starcie — wracamy na kafle po przeładowaniu.
      setTimeout(() => { window.location.href = "?tab=modules"; }, 700);
    } catch (error) {
      event.currentTarget.disabled = false;
      showToast(error.message);
    }
  });
}

function bindModulesInstaller() {
  document.querySelector("#modCheckFile")?.addEventListener("click", async (event) => {
    const file = document.querySelector("#modInstallFile")?.files?.[0];
    if (!file) return showToast(t("admin.modules.inst_pick_file"));
    const button = event.currentTarget;
    try {
      await checkModulePackage({ zip: await readFileAsBase64(file) }, button);
    } catch (error) {
      showToast(error.message);
    }
  });
  document.querySelector("#modCheckUrl")?.addEventListener("click", (event) => {
    const url = document.querySelector("#modInstallUrl")?.value.trim();
    if (!url) return showToast(t("admin.modules.inst_pick_url"));
    checkModulePackage({ url }, event.currentTarget);
  });
  bindModInstallGo();
  document.querySelectorAll("[data-module-uninstall]").forEach((button) => {
    button.addEventListener("click", async () => {
      const mod = installedModuleById(button.dataset.moduleUninstall);
      if (!mod) return;
      const name = installedModuleText(mod, "name");
      if (!(await ifConfirm(t("admin.modules.inst_uninstall_confirm", { name }), { okLabel: t("admin.modules.inst_uninstall"), danger: true }))) return;
      button.disabled = true;
      try {
        await request(`/api/mods/installed/${encodeURIComponent(mod.id)}`, { method: "DELETE" });
        showToast(t("admin.modules.inst_uninstalled", { name }));
        setTimeout(() => { window.location.href = "?tab=modules"; }, 700);
      } catch (error) {
        button.disabled = false;
        showToast(error.message);
      }
    });
  });
}
