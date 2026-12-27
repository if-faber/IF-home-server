// mods/widgets/tab-widgets.js — karta modułu „Tablica widżetów” w Zaplecze → Moduły (Darek 9.12.2026).
// Kafel przypięty na pierwszym miejscu (tab-modules.js). Zakładki (Darek 9.12.2026):
//   Widżety  — kafle sztuk na tablicy (jak kafle modułów): włącznik „Na tablicy”, kliknięcie → okienko z opcjami
//              (rozmiar w kratkach, kolejność, ustawienia widżetu, usunięcie z tablicy);
//   Ustawienia — włącznik modułu (Reguła modułów 7.12.2026);
//   Instalator — wgrywanie paczek widżetów (krok 2);
//   Magazyn  — rodzaje widżetów (wbudowane i zainstalowane) i „Dodaj na tablicę” — kilka sztuk tego samego rodzaju.
// Zapis w danych modułu: /api/mods/widgets/data → { version: 2, widgets: [ sztuki ] } (widgets-common.js).

let widgetsSubTab = "widgets";
let widgetsConfig = null;          // sztuki (ifWidgetsNormalize), null = jeszcze nie wczytane
let widgetsInfo = {};              // nagłówki install.txt rodzajów: { rodzaj: { name, version, author, … } }
let widgetsOpenUid = new URLSearchParams(window.location.search).get("widget");   // z ołówka na tablicy
const widgetsOptionState = {};     // stan okienka opcji sztuki (np. wyniki wyszukiwania miejsca)
const wgT = (key, vars) => escapeHtml(t(`mods.widgets.${key}`, vars));

function renderWidgetsTab() {
  const tabs = [["widgets", "columns", "tab_widgets"], ["settings", "settings", "tab_settings"], ["store", "package", "tab_store"]].map(([id, icon, label]) => `
    <button type="button" class="button${id === widgetsSubTab ? " active" : ""}" role="tab" aria-selected="${id === widgetsSubTab}" data-widgets-subtab="${id}">${uiIcon(icon, 16)} ${wgT(label)}</button>`).join("");
  let body;
  if (widgetsSubTab === "settings") body = moduleSwitchHtml("widgetsEnabled", t("mods.widgets.module_desc"), true);
  else if (!widgetsConfig) body = `<div class="empty">${wgT("loading")}</div>`;
  else if (widgetsSubTab === "store") body = renderWidgetsStore();
  else body = renderWidgetTiles();
  return `
    <div class="admin-tab-container">
      <a href="#" class="button module-back-link" data-modules-back>${escapeHtml(t("mods.language.back"))}</a>
      <section class="admin-section-card">
        <h2>${uiIcon("columns", 22)} ${wgT("title")}</h2>
        <div class="modules-hub-tabs" role="tablist">${tabs}</div>
        ${body}
      </section>
    </div>`;
}

function widgetLabel(wg) {
  const def = IFWidgets.types[wg.type];
  let extra = "";
  try { extra = def?.label ? def.label(wg) : ""; } catch {}
  return [extra, `${wg.w}x${wg.h}`].filter(Boolean).join(" · ");
}

// Kafle sztuk — ten sam wygląd co kafle modułów (Darek 9.12.2026); włącznik w rogu = „Na tablicy”.
function renderWidgetTiles() {
  if (!widgetsConfig.length) return `<p class="settings-note">${wgT("tiles_empty")}</p>`;
  const tiles = widgetsConfig.map((wg) => {
    const def = IFWidgets.types[wg.type];
    const off = !wg.on;
    return `
    <div class="module-tile-wrap${off ? " is-off" : " is-on"}">
      <label class="module-tile-switch" title="${wgT(off ? "tile_off" : "tile_on")}">
        <span class="sr-only">${wgT("tile_on")}</span>
        <input type="checkbox" role="switch" data-widget-on="${escapeHtml(wg.uid)}"${off ? "" : " checked"}>
        <span class="module-switch-track" aria-hidden="true"></span>
      </label>
      <button type="button" class="module-tile" data-widget-open="${escapeHtml(wg.uid)}">
        <span class="module-tile-icon">${uiIcon(def?.icon || "package", 28)}</span>
        <span class="module-tile-name">${escapeHtml(ifWidgetName(wg.type))}</span>
        <span class="module-tile-desc">${escapeHtml(def ? widgetLabel(wg) : t("mods.widgets.type_missing"))}</span>
        ${off ? `<span class="backup-badge">${wgT("tile_off_badge")}</span>` : ""}
      </button>
    </div>`;
  }).join("");
  return `<p class="settings-note">${wgT("tiles_intro")}</p>
    <div class="modules-hub-grid" style="margin-top: 18px;">${tiles}</div>`;
}

// Magazyn: rodzaje widżetów z install.txt; „Dodaj na tablicę” tworzy nową sztukę.
function renderWidgetsStore() {
  const rows = IF_WIDGET_BUILTIN.filter((type) => IFWidgets.types[type]).map((type) => {
    const def = IFWidgets.types[type];
    const info = widgetsInfo[type] || {};
    const count = widgetsConfig.filter((wg) => wg.type === type).length;
    const desc = (window.IF_I18N?.language || "").startsWith(info.native_language || "pl") ? info.description_native || info.description : info.description || info.description_native;
    return `
      <div class="hp-box" style="display: flex; gap: 14px; align-items: center; flex-wrap: wrap;">
        <span class="module-tile-icon">${uiIcon(def.icon || "package", 24)}</span>
        <span style="flex: 1 1 260px; display: grid; gap: 3px;">
          <strong>${escapeHtml(ifWidgetName(type))} <small style="color: var(--muted);">${escapeHtml(info.version ? `v${info.version}` : "")}</small></strong>
          <small style="color: var(--muted);">${escapeHtml(desc || "")}</small>
          <small style="color: var(--muted);">${wgT("store_meta", { author: info.author || "—", license: info.license || "—", count })}</small>
        </span>
        <button type="button" class="button" data-widget-add="${escapeHtml(type)}">${uiIcon("plus", 16)} ${wgT("store_add")}</button>
      </div>`;
  }).join("");
  return `<p class="settings-note">${wgT("store_intro")}</p><div style="display: grid; gap: 10px; margin-top: 14px;">${rows}</div>`;
}

function parseWidgetInstallTxt(text) {
  const info = {};
  for (const line of String(text).split(/\r?\n/)) {
    if (/^={3,}/.test(line.trim())) break;
    const match = line.match(/^([a-z_]+):\s*(.*)$/);
    if (match) info[match[1]] = match[2].trim();
  }
  return info;
}

async function loadWidgetsConfig() {
  await ifWidgetsLoadTypes("../widgets");
  try {
    widgetsConfig = ifWidgetsNormalize(await request("/api/mods/widgets/data"));
  } catch (error) {
    widgetsConfig = ifWidgetsNormalize({});
    widgetsNotify(error.message, true);
  }
  await Promise.all(IF_WIDGET_BUILTIN.map(async (type) => {
    try { widgetsInfo[type] = parseWidgetInstallTxt(await (await fetch(`../widgets/types/${type}/install.txt`, { cache: "no-store" })).text()); } catch {}
  }));
  if (state.activeTab === "widgets") switchTab("widgets");
  openRequestedWidget();
}

// Wejście z ołówka: okienko otwieramy dopiero po PIN-ie, żeby go nie zasłonić.
function openRequestedWidget() {
  if (!widgetsOpenUid) return;
  if (document.querySelector("#pinDialog")?.open) return void setTimeout(openRequestedWidget, 500);
  const uid = widgetsOpenUid;
  widgetsOpenUid = null;
  widgetsSubTab = "widgets";
  openWidgetDialog(uid);
}

async function saveWidgetsConfig() {
  await request("/api/mods/widgets/data", { method: "PUT", body: JSON.stringify({ version: 2, widgets: widgetsConfig }) });
}

// Komunikat: przy otwartym okienku opcji — w okienku (dymek strony chowa się pod nim), inaczej zwykły dymek.
function widgetsNotify(text, isError = false) {
  const dialog = document.querySelector("#widgetOptionsDialog");
  if (!dialog?.open) return showToast(text);
  const line = dialog.querySelector('[data-wd="message"]');
  line.textContent = text;
  line.style.color = isError ? "var(--danger)" : "var(--accent)";
  line.hidden = !text;
}

// Zapis zmiany sztuki; przy błędzie przywraca poprzednie wartości. Zwraca true/false.
async function updateWidget(uid, patch, message) {
  const wg = widgetsConfig.find((item) => item.uid === uid);
  if (!wg) return false;
  const before = Object.fromEntries(Object.keys(patch).map((key) => [key, wg[key]]));
  Object.assign(wg, patch);
  try {
    await saveWidgetsConfig();
    if (message !== null) widgetsNotify(message || t("mods.widgets.saved"));
    return true;
  } catch (error) {
    Object.assign(wg, before);
    widgetsNotify(error.message, true);
    return false;
  }
}

// ── Okienko opcji sztuki ────────────────────────────────────────────────────────────────────────
function widgetDialog() {
  let dialog = document.querySelector("#widgetOptionsDialog");
  if (!dialog) {
    document.body.insertAdjacentHTML("beforeend", `
      <dialog id="widgetOptionsDialog" class="wide-dialog">
        <div class="modal-panel">
          <header class="modal-heading">
            <div><span class="eyebrow">${wgT("dialog_eyebrow")}</span><h2 data-wd="title"></h2></div>
            <button type="button" data-wd="close" aria-label="${wgT("dialog_close")}">×</button>
          </header>
          <div data-wd="body" style="display: grid; gap: 14px;"></div>
          <p data-wd="message" role="status" style="margin: 14px 0 0; font-weight: 700;" hidden></p>
        </div>
      </dialog>`);
    dialog = document.querySelector("#widgetOptionsDialog");
    dialog.querySelector('[data-wd="close"]').addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => switchTab("widgets"));
  }
  return dialog;
}

function openWidgetDialog(uid) {
  const wg = widgetsConfig.find((item) => item.uid === uid);
  if (!wg) return;
  const def = IFWidgets.types[wg.type];
  const dialog = widgetDialog();
  if (!dialog.open) {
    widgetsOptionState[uid] = {};
    dialog.querySelector('[data-wd="message"]').hidden = true;
  }
  const index = widgetsConfig.indexOf(wg);
  dialog.querySelector('[data-wd="title"]').innerHTML = `${uiIcon(def?.icon || "package", 20)} ${escapeHtml(ifWidgetName(wg.type))}`;
  const sizes = (def ? ifWidgetSizesOf(def) : IF_WIDGET_SIZES).map((size) => `<option value="${size}"${size === `${wg.w}x${wg.h}` ? " selected" : ""}>${size}</option>`).join("");
  const body = dialog.querySelector('[data-wd="body"]');
  body.innerHTML = `
    <div class="admin-form-grid">
      <label>${wgT("size")}<select data-wd="size">${sizes}</select></label>
      <label>${wgT("order")}
        <span style="display: flex; gap: 8px;">
          <button type="button" class="button" data-wd="up"${index === 0 ? " disabled" : ""}>${uiIcon("arrow-left", 16)} ${wgT("order_up")}</button>
          <button type="button" class="button" data-wd="down"${index === widgetsConfig.length - 1 ? " disabled" : ""}>${wgT("order_down")} ${uiIcon("arrow-right", 16)}</button>
        </span>
      </label>
    </div>
    <div data-wd="options" style="display: grid; gap: 12px;"></div>
    <menu style="display: flex; justify-content: space-between; gap: 8px; padding: 0; margin: 0;">
      <button type="button" class="button danger" data-wd="remove">${uiIcon("trash", 16)} ${wgT("remove")}</button>
      <span style="display: flex; gap: 8px;">
        <button type="button" class="button" data-wd="done">${wgT("dialog_close")}</button>
        <button type="button" class="button active" data-wd="save">${uiIcon("check", 16)} ${wgT("dialog_save")}</button>
      </span>
    </menu>`;
  body.querySelector('[data-wd="done"]').addEventListener("click", () => dialog.close());
  // „Zapisz”: najpierw to, co wpisane, a jeszcze niewybrane (commit z options widżetu), potem zapis i zamknięcie.
  body.querySelector('[data-wd="save"]').addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const commit = widgetsOptionState[uid]?.commit;
    const ready = typeof commit === "function" ? await commit() : true;
    if (ready && await updateWidget(uid, {}, null)) {
      dialog.close();
      widgetsNotify(t("mods.widgets.saved"));
    }
    button.disabled = false;
  });
  body.querySelector('[data-wd="size"]').addEventListener("change", async (event) => {
    const [w, h] = event.target.value.split("x").map(Number);
    if (!(await updateWidget(uid, { w, h }))) openWidgetDialog(uid);
  });
  const move = async (step) => {
    const from = widgetsConfig.indexOf(wg);
    const to = from + step;
    if (to < 0 || to >= widgetsConfig.length) return;
    widgetsConfig.splice(from, 1);
    widgetsConfig.splice(to, 0, wg);
    try { await saveWidgetsConfig(); widgetsNotify(t("mods.widgets.order_saved")); }
    catch (error) { widgetsConfig.splice(to, 1); widgetsConfig.splice(from, 0, wg); widgetsNotify(error.message, true); }
    openWidgetDialog(uid);
  };
  body.querySelector('[data-wd="up"]').addEventListener("click", () => move(-1));
  body.querySelector('[data-wd="down"]').addEventListener("click", () => move(1));
  body.querySelector('[data-wd="remove"]').addEventListener("click", async () => {
    const ok = await ifConfirm(t("mods.widgets.remove_confirm", { name: ifWidgetName(wg.type) }), { danger: true });
    if (!ok) return;
    const at = widgetsConfig.indexOf(wg);
    widgetsConfig.splice(at, 1);
    try { await saveWidgetsConfig(); dialog.close(); widgetsNotify(t("mods.widgets.removed")); }
    catch (error) { widgetsConfig.splice(at, 0, wg); widgetsNotify(error.message, true); }
  });

  // Ustawienia widżetu — rysuje sam widget.js (options), z kontekstem do zapisu tej sztuki.
  const optionsBox = body.querySelector('[data-wd="options"]');
  const draw = () => {
    if (typeof def?.options !== "function") { optionsBox.innerHTML = ""; return; }
    widgetsOptionState[uid] = widgetsOptionState[uid] || {};
    const ctx = ifWidgetContext(wg, {
      state: widgetsOptionState[uid],
      save: (patch, message) => updateWidget(uid, patch, message),
      request: (url, options) => request(url, options),
      toast: (text, isError) => widgetsNotify(text, isError),
      rerender: () => draw()
    });
    Promise.resolve(def.options(optionsBox, ctx)).catch((error) => { console.error("widget options", wg.type, error); });
  };
  draw();
  if (!dialog.open) dialog.showModal();
}

function bindWidgetsTabEvents() {
  bindModulesBackLink();
  bindModuleSwitches();
  document.querySelectorAll("[data-widgets-subtab]").forEach((button) => {
    button.addEventListener("click", () => {
      widgetsSubTab = button.dataset.widgetsSubtab;
      switchTab("widgets");
    });
  });
  if (widgetsSubTab === "settings") return;
  if (!widgetsConfig) { loadWidgetsConfig(); return; }

  document.querySelectorAll("[data-widget-on]").forEach((input) => {
    input.addEventListener("change", async () => {
      input.disabled = true;
      await updateWidget(input.dataset.widgetOn, { on: input.checked }, t(input.checked ? "mods.widgets.on_board" : "mods.widgets.off_board"));
      switchTab("widgets");
    });
  });
  document.querySelectorAll("[data-widget-open]").forEach((button) => {
    button.addEventListener("click", () => openWidgetDialog(button.dataset.widgetOpen));
  });
  document.querySelectorAll("[data-widget-add]").forEach((button) => {
    button.addEventListener("click", async () => {
      const wg = ifWidgetNewInstance(button.dataset.widgetAdd, widgetsConfig);
      widgetsConfig.push(wg);
      try {
        await saveWidgetsConfig();
        widgetsNotify(t("mods.widgets.added", { name: ifWidgetName(wg.type) }));
        widgetsSubTab = "widgets";
        switchTab("widgets");
        openWidgetDialog(wg.uid);
      } catch (error) {
        widgetsConfig.pop();
        widgetsNotify(error.message, true);
      }
    });
  });
}
