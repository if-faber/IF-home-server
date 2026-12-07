// tab-helper.js — karta „Ustawienia ogólne” (mods/admin). Napisy: admin.general; dymki: admin.messages.
const gT = (key, vars) => escapeHtml(t(`admin.general.${key}`, vars));

// Cztery kafle (Darek 6.12.2026): Wygląd strony, Strona, Bezpieczeństwo, Formaty i jednostki — każdy z własnym „Zapisz”.
const SITE_SIZE_DEFAULTS = { titleSize: 36, subtitleSize: 13, logoSize: 52 };
// Obraz tła strony (Darek 7.12.2026): osobno dzień i noc; wartości jak w serwerze.
const SITE_BG_DEFAULTS = { image: "", dim: 34, blur: 10, opacity: 55 };
let helperBg = { d: {}, n: {} };
let helperBgData = { d: null, n: null };
let helperBgMode = "n";

function renderHelperTab() {
  const saved = state.settings || {};
  // Na świeżej instalacji pola nie mogą być puste — podpowiadamy wartości startowe.
  const config = {
    title: saved.title || t("admin.general.default_title"),
    subtitle: saved.subtitle || t("admin.general.default_subtitle"),
    defaultHost: saved.defaultHost || window.location.hostname,
    autoLogoutMinutes: saved.autoLogoutMinutes ?? 30
  };
  const size = (key) => saved[key] ?? SITE_SIZE_DEFAULTS[key];
  const autoLogoutOption = (value, label) =>
    `<option value="${value}"${Number(config.autoLogoutMinutes) === value ? " selected" : ""}>${label}</option>`;
  const saveButton = `<menu style="margin-top: 15px;"><button class="button primary" type="submit">${uiIcon("save", 16)} ${gT("save")}</button></menu>`;
  helperBg = {
    d: { ...SITE_BG_DEFAULTS, ...(saved.background?.d || {}) },
    n: { ...SITE_BG_DEFAULTS, ...(saved.background?.n || {}) }
  };
  helperBgData = { d: null, n: null };
  helperBgMode = typeof currentAdminMode === "function" ? currentAdminMode() : "n";
  const bgRange = (id, key, min, max, unit) =>
    `<label>${gT(`bg_${key}`)}<span class="settings-range"><input id="${id}" type="range" min="${min}" max="${max}" step="1"><output data-unit="${unit}"></output></span></label>`;
  const range = (id, key, min, max, step) =>
    `<label>${gT(`size_${key}`)}<span class="settings-range"><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${size(key)}"><output>${size(key)} px</output></span></label>`;
  return `
    <div class="admin-tab-container settings-cards">
      <section class="admin-section-card">
        <h2>${uiIcon("settings", 22)} ${gT("title")}</h2>

        <form id="settingsAppearanceForm" class="admin-form-panel hp-box settings-card">
          <h3 class="hp-card-title">${uiIcon("palette", 22)} ${gT("appearance_title")}</h3>
          <div class="admin-form-grid">
            <label>${gT("appearance")}
              <select id="settingAppearance">${formatOptions(saved.appearance || "graphite-amber", [
                ["graphite-amber", gT("appearance_graphite")], ["emerald-teal", gT("appearance_emerald")], ["custom", gT("appearance_custom")]])}</select>
            </label>
            <label id="resetCustomBox"${saved.appearance === "custom" ? "" : " hidden"}><span class="field-title">${gT("reset_custom")} ${infoTip(t("admin.general.reset_custom_tip"))}</span>
              <button class="button danger" id="resetCustomButton" type="button">${uiIcon("refresh", 16)} ${gT("reset_custom")}</button>
            </label>
          </div>
          <p class="settings-note">${gT("appearance_note")}</p>
          <div class="admin-form-grid">
            <label>${gT("page_title")}<input id="settingTitle" value="${escapeHtml(config.title ?? "")}" required></label>
            <label>${gT("subtitle")}<input id="settingSubtitle" value="${escapeHtml(config.subtitle ?? "")}" required></label>
            <label>${gT("logo")}<input id="settingLogo" type="file" accept="image/png,image/jpeg,image/webp"></label>
          </div>
          <div class="settings-preview-label">${uiIcon("eye", 16)} ${gT("preview")}</div>
          <div class="settings-header-preview" id="settingsHeaderPreview">
            <div class="settings-preview-bg" id="previewBg"></div><div class="settings-preview-dim" id="previewDim"></div>
            <div class="system-title">
              <span class="system-logo"><img id="previewLogo" src="${escapeHtml(saved.logo || "/images/logo.png")}" alt=""></span>
              <div><strong id="previewTitle"></strong><p id="previewSubtitle"></p></div>
            </div>
          </div>
          <div class="admin-form-grid">
            ${range("settingTitleSize", "titleSize", 16, 52, 1)}
            ${range("settingSubtitleSize", "subtitleSize", 11, 28, 1)}
            ${range("settingLogoSize", "logoSize", 32, 260, 2)}
          </div>
          <h4 class="settings-subtitle">${uiIcon("image", 18)} ${gT("bg_title")}</h4>
          <div class="admin-form-grid">
            <label>${gT("bg_mode")}
              <select id="settingBgMode">${formatOptions(helperBgMode, [["d", gT("bg_day")], ["n", gT("bg_night")]])}</select>
            </label>
            <label>${gT("bg_image")}
              <select id="settingBgImage">${formatOptions("", [["", gT("bg_off")], ["default", gT("bg_default")], ["custom", gT("bg_custom")]])}</select>
            </label>
            <label>${gT("bg_upload")}<input id="settingBgUpload" type="file" accept="image/png,image/jpeg,image/webp"></label>
            ${bgRange("settingBgDim", "dim", 0, 85, "%")}
            ${bgRange("settingBgBlur", "blur", 0, 40, "px")}
            ${bgRange("settingBgOpacity", "opacity", 0, 100, "%")}
          </div>
          ${saveButton}
        </form>

        <form id="settingsSiteForm" class="admin-form-panel hp-box settings-card">
          <h3 class="hp-card-title">${uiIcon("globe", 22)} ${gT("site_title")}</h3>
          <div class="admin-form-grid">
            <label><span class="field-title">${gT("host")} ${infoTip(t("admin.general.host_tip"))}</span><input id="settingDefaultHost" value="${escapeHtml(config.defaultHost ?? "")}" required></label>
            <label><span class="field-title">${gT("language")} ${infoTip(t("admin.general.language_tip"))}</span>
              <select id="settingLanguage"><option value="${escapeHtml(window.IF_LANG?.code || "en")}">${gT("language_loading")}</option></select>
            </label>
          </div>
          ${saveButton}
        </form>

        <form id="settingsModulesForm" class="admin-form-panel hp-box settings-card">
          <h3 class="hp-card-title">${uiIcon("modules", 22)} ${gT("modules_title")}</h3>
          <div class="admin-form-grid">
            <label><span class="field-title">${gT("translator")} ${infoTip(t("admin.general.translator_tip"))}</span>
              <span class="checkbox-row"><input id="settingTranslator" type="checkbox"${saved.translatorEnabled ? " checked" : ""}> ${gT("translator_on")}</span>
            </label>
            <label><span class="field-title">${escapeHtml(t("mods.notes.switch_label"))} ${infoTip(t("mods.notes.switch_tip"))}</span>
              <span class="checkbox-row"><input id="settingNotes" type="checkbox"${saved.notesEnabled ? " checked" : ""}> ${gT("translator_on")}</span>
            </label>
          </div>
          ${saveButton}
        </form>

        <form id="settingsSecurityForm" class="admin-form-panel hp-box settings-card">
          <h3 class="hp-card-title">${uiIcon("shield", 22)} ${gT("security_title")}</h3>
          <div class="admin-form-grid">
            <label>${gT("new_pin")}<input id="settingNewPin" type="password" inputmode="numeric" autocomplete="new-password" placeholder="${gT("new_pin_placeholder")}"></label>
            <label><span class="field-title">${gT("auto_logout")} ${infoTip(t("admin.general.auto_logout_tip"))}</span>
              <select id="settingAutoLogout">
                ${[5, 15, 30, 60].map((n) => autoLogoutOption(n, gT("after_minutes", { n }))).join("")}
                ${autoLogoutOption(0, gT("never"))}
              </select>
            </label>
          </div>
          ${saveButton}
        </form>

        <form id="settingsFormatsForm" class="admin-form-panel hp-box settings-card">
          <h3 class="hp-card-title">${uiIcon("calendar-clock", 22)} ${gT("formats_title")}</h3>
          <p class="settings-note">${gT("formats_note")}</p>
          <div class="admin-form-grid">
            <label>${gT("time_zone")}
              <select id="settingTimeZone">${timeZoneOptions(saved.timeZone)}</select>
            </label>
            <label>${gT("date_format")}
              <select id="settingDateFormat">${formatOptions(saved.dateFormat || "auto", [
                ["auto", gT("by_language")], ["pl", "31.12.2026, 19:27"], ["en-GB", "31/12/2026, 19:27"], ["en-US", "12/31/2026, 07:27 PM"], ["iso", "2026-12-31 19:27"]])}</select>
            </label>
            <label>${gT("decimal")}
              <select id="settingDecimal">${formatOptions(saved.decimal || "auto", [
                ["auto", gT("by_language")], ["comma", gT("decimal_comma")], ["dot", gT("decimal_dot")]])}</select>
            </label>
            <label>${gT("temperature")}
              <select id="settingTemperature">${formatOptions(saved.temperatureUnit || "c", [
                ["c", gT("temp_c")], ["f", gT("temp_f")]])}</select>
            </label>
          </div>
          <p class="settings-note">${gT("formats_now", { example: formatsExample() })}</p>
          ${saveButton}
        </form>
      </section>
    </div>
  `;
}

// ─── Formaty i jednostki (plan „Język”, Etap 7) ──────────────────────────────
function formatOptions(current, list) {
  return list.map(([value, label]) => `<option value="${value}"${value === current ? " selected" : ""}>${label}</option>`).join("");
}

function timeZoneOptions(current) {
  let zones = [];
  try { zones = Intl.supportedValuesOf("timeZone"); } catch {}
  if (current && !zones.includes(current)) zones.unshift(current);
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  return `<option value="">${gT("time_zone_browser", { zone: browserZone })}</option>`
    + zones.map((zone) => `<option value="${escapeHtml(zone)}"${zone === current ? " selected" : ""}>${escapeHtml(zone)}</option>`).join("");
}

// Jak wyglądają teraz data, liczba i temperatura (według zapisanych ustawień).
function formatsExample() {
  const f = window.IF_FORMAT;
  if (!f) return "";
  return `${f.dateTime(new Date())} · ${f.number(1234.5, 1)} GB · ${f.temp(45)}`;
}

const FORMAT_KEYS = ["timeZone", "dateFormat", "decimal", "temperatureUnit"];

function bindHelperEvents() {
  document.querySelector("#settingsAppearanceForm")?.addEventListener("submit", saveAppearanceCard);
  document.querySelector("#settingsSiteForm")?.addEventListener("submit", saveSiteCard);
  document.querySelector("#settingsModulesForm")?.addEventListener("submit", saveModulesCard);
  document.querySelector("#settingsSecurityForm")?.addEventListener("submit", saveSecurityCard);
  document.querySelector("#settingsFormatsForm")?.addEventListener("submit", saveFormatsCard);
  // Podgląd nagłówka na żywo: tytuł, slogan, logo i ich wielkości.
  ["#settingTitle", "#settingSubtitle", "#settingTitleSize", "#settingSubtitleSize", "#settingLogoSize"].forEach((id) =>
    document.querySelector(id)?.addEventListener("input", updateHeaderPreview));
  // Obraz tła: przełącznik Dzień / Noc pokazuje ustawienia wybranego trybu; podgląd za nagłówkiem.
  ["#settingBgImage", "#settingBgDim", "#settingBgBlur", "#settingBgOpacity"].forEach((id) =>
    document.querySelector(id)?.addEventListener("input", () => { storeBgInputs(); updateBgPreview(); }));
  document.querySelector("#settingBgMode")?.addEventListener("change", (event) => {
    storeBgInputs();
    helperBgMode = event.target.value === "d" ? "d" : "n";
    fillBgInputs();
  });
  document.querySelector("#settingBgUpload")?.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      helperBgData[helperBgMode] = await fileToDataUrl(file);
      document.querySelector("#settingBgImage").value = "custom";
      storeBgInputs();
      updateBgPreview();
    } catch {
      showToast(t("page.messages.bg_read_failed"));
    }
  });
  document.querySelector("#settingAppearance")?.addEventListener("change", (event) => {
    const box = document.querySelector("#resetCustomBox");
    if (box) box.hidden = !(event.target.value === "custom" && (state.settings?.appearance || "") === "custom");
  });
  document.querySelector("#resetCustomButton")?.addEventListener("click", resetCustomLook);
  fillBgInputs();
  document.querySelector("#settingLogo")?.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (file) document.querySelector("#previewLogo").src = await fileToDataUrl(file);
  });
  updateHeaderPreview();
  loadLanguageChoices();
}

function updateHeaderPreview() {
  const preview = document.querySelector("#settingsHeaderPreview");
  if (!preview) return;
  document.querySelector("#previewTitle").textContent = document.querySelector("#settingTitle").value;
  document.querySelector("#previewSubtitle").textContent = document.querySelector("#settingSubtitle").value;
  [["#settingTitleSize", "--title-size"], ["#settingSubtitleSize", "--subtitle-size"], ["#settingLogoSize", "--logo-size"]].forEach(([id, cssVar]) => {
    const input = document.querySelector(id);
    preview.style.setProperty(cssVar, `${input.value}px`);
    input.nextElementSibling.textContent = `${input.value} px`;
  });
}

function storeBgInputs() {
  const bg = helperBg[helperBgMode];
  bg.image = document.querySelector("#settingBgImage").value;
  bg.dim = Number(document.querySelector("#settingBgDim").value);
  bg.blur = Number(document.querySelector("#settingBgBlur").value);
  bg.opacity = Number(document.querySelector("#settingBgOpacity").value);
}

function fillBgInputs() {
  const bg = helperBg[helperBgMode];
  if (!document.querySelector("#settingBgImage")) return;
  document.querySelector("#settingBgImage").value = bg.image || "";
  document.querySelector("#settingBgDim").value = bg.dim;
  document.querySelector("#settingBgBlur").value = bg.blur;
  document.querySelector("#settingBgOpacity").value = bg.opacity;
  document.querySelector("#settingBgUpload").value = "";
  updateBgPreview();
}

function updateBgPreview() {
  const bg = helperBg[helperBgMode];
  ["#settingBgDim", "#settingBgBlur", "#settingBgOpacity"].forEach((id) => {
    const input = document.querySelector(id);
    const output = input?.nextElementSibling;
    if (output) output.textContent = `${input.value} ${output.dataset.unit}`;
  });
  const layer = document.querySelector("#previewBg");
  const dim = document.querySelector("#previewDim");
  if (!layer || !dim) return;
  const url = bg.image === "default" ? "/images/background.jpg" : bg.image === "custom" ? (helperBgData[helperBgMode] || bg.url || "") : "";
  layer.style.backgroundImage = url ? `url("${url}")` : "none";
  layer.style.filter = `blur(${url ? bg.blur : 0}px)`;
  layer.style.opacity = url ? String(bg.opacity / 100) : "0";
  dim.style.background = `rgb(0 0 0 / ${url ? bg.dim / 100 : 0})`;
}

// „Wyzeruj własny”: własny wygląd strony i Zaplecza do kopii, „Własny” wraca do Graphite / Amber.
async function resetCustomLook() {
  if (!(await ifConfirm(t("admin.general.reset_custom_confirm"), { okLabel: t("admin.general.reset_custom"), danger: true }))) return;
  try {
    await request("/api/dashboard/appearance/reset-custom", { method: "POST", body: "{}" });
    reloadAfter("admin.messages.custom_reset");
  } catch (error) {
    showToast(error.message);
  }
}

// Lista języków (plan „Język”, Etap 4): angielski, dostarczone ze stroną i własne tłumaczenia.
async function loadLanguageChoices() {
  const select = document.querySelector("#settingLanguage");
  if (!select) return;
  try {
    const data = await request("/api/languages");
    select.innerHTML = (data.languages || []).map((lang) =>
      `<option value="${escapeHtml(lang.code)}"${lang.code === data.current ? " selected" : ""}>${escapeHtml(lang.name)} (${escapeHtml(lang.code)})</option>`).join("");
    select.dataset.current = data.current;
  } catch (error) {
    showToast(error.message);
  }
}

// Zapis jednego kafla: serwer trzyma ustawienia w jednym pliku, więc wysyłamy całość z podmienionymi polami kafla.
async function putSettings(changes) {
  const { newPin, logoData, backgroundData, ...fields } = changes;
  const body = { ...state.settings, ...fields };
  if (newPin) body.newPin = newPin;
  if (logoData) body.logoData = logoData;
  if (backgroundData) body.backgroundData = backgroundData;
  const data = await request("/api/dashboard/settings", { method: "PUT", body: JSON.stringify(body) });
  const previous = state.settings;
  state.settings = { ...(data.settings || body), appearance: body.appearance };
  return previous;
}

function reloadAfter(messageKey) {
  showToast(t(messageKey));
  setTimeout(() => window.location.reload(), 800);
}

async function saveAppearanceCard(e) {
  e.preventDefault();
  const changes = {
    appearance: document.querySelector("#settingAppearance").value,
    title: document.querySelector("#settingTitle").value.trim(),
    subtitle: document.querySelector("#settingSubtitle").value.trim(),
    titleSize: Number(document.querySelector("#settingTitleSize").value),
    subtitleSize: Number(document.querySelector("#settingSubtitleSize").value),
    logoSize: Number(document.querySelector("#settingLogoSize").value)
  };
  const logoFile = document.querySelector("#settingLogo").files[0];
  if (logoFile) changes.logoData = await fileToDataUrl(logoFile);
  storeBgInputs();
  for (const mode of ["d", "n"]) {
    if (helperBg[mode].image === "custom" && !helperBg[mode].url && !helperBgData[mode]) {
      helperBgMode = mode;
      document.querySelector("#settingBgMode").value = mode;
      fillBgInputs();
      return showToast(t("page.messages.bg_choose"));
    }
  }
  changes.background = { d: { ...helperBg.d }, n: { ...helperBg.n } };
  if (helperBgData.d || helperBgData.n) changes.backgroundData = { ...helperBgData };
  try {
    const previous = await putSettings(changes);
    helperBgData = { d: null, n: null };
    for (const mode of ["d", "n"]) helperBg[mode] = { ...SITE_BG_DEFAULTS, ...(state.settings.background?.[mode] || {}) };
    // Zmiana palety: nowe kolory i menu (Wygląd Zaplecza) — wczytanie od nowa.
    if ((previous.appearance || "graphite-amber") !== changes.appearance) return reloadAfter("admin.messages.appearance_changed");
    showToast(t("admin.messages.settings_saved"));
  } catch (error) {
    showToast(error.message);
  }
}

async function saveSiteCard(e) {
  e.preventDefault();
  const changes = {
    defaultHost: document.querySelector("#settingDefaultHost").value.trim()
  };
  try {
    await putSettings(changes);
    // Zmiana języka: zapis wyboru i ponowne wczytanie (napisy przychodzą z /lang.js przy wczytaniu strony).
    const language = document.querySelector("#settingLanguage");
    if (language?.dataset.current && language.value !== language.dataset.current) {
      await request("/api/language", { method: "PUT", body: JSON.stringify({ code: language.value }) });
      return reloadAfter("admin.messages.language_changed");
    }
    showToast(t("admin.messages.settings_saved"));
  } catch (error) {
    showToast(error.message);
  }
}

// Kafel „Moduły” (Darek 7.12.2026): wszystkie włączniki modułów w jednym miejscu.
async function saveModulesCard(e) {
  e.preventDefault();
  const changes = {
    translatorEnabled: document.querySelector("#settingTranslator").checked,
    notesEnabled: document.querySelector("#settingNotes").checked
  };
  try {
    const previous = await putSettings(changes);
    // Włączenie / wyłączenie modułu zmienia menu strony (ikonki) i Zaplecze — wczytanie od nowa.
    if (Boolean(previous.translatorEnabled) !== changes.translatorEnabled || Boolean(previous.notesEnabled) !== changes.notesEnabled) {
      return reloadAfter("admin.messages.translator_changed");
    }
    showToast(t("admin.messages.settings_saved"));
  } catch (error) {
    showToast(error.message);
  }
}

async function saveSecurityCard(e) {
  e.preventDefault();
  const changes = {
    newPin: document.querySelector("#settingNewPin").value.trim(),
    autoLogoutMinutes: Number(document.querySelector("#settingAutoLogout").value)
  };
  try {
    await putSettings(changes);
    try { localStorage.setItem("ifs.autoLogoutMinutes", String(changes.autoLogoutMinutes)); } catch {}
    // Po zmianie PIN-u wylogowanie — logujesz się od nowa nowym PIN-em. Inaczej
    // przeglądarka wysyłałaby stary PIN i serwer odrzucałby kolejne zapisy.
    if (changes.newPin) {
      logoutAdmin();
      showToast(t("admin.messages.pin_changed"));
      return;
    }
    showToast(t("admin.messages.settings_saved"));
  } catch (error) {
    showToast(error.message);
  }
}

async function saveFormatsCard(e) {
  e.preventDefault();
  const changes = {
    timeZone: document.querySelector("#settingTimeZone").value,
    dateFormat: document.querySelector("#settingDateFormat").value,
    decimal: document.querySelector("#settingDecimal").value,
    temperatureUnit: document.querySelector("#settingTemperature").value
  };
  const defaults = { timeZone: "", dateFormat: "auto", decimal: "auto", temperatureUnit: "c" };
  try {
    const previous = await putSettings(changes);
    if (FORMAT_KEYS.some((key) => (previous[key] || defaults[key]) !== (changes[key] || defaults[key]))) {
      return reloadAfter("admin.messages.translator_changed");
    }
    showToast(t("admin.messages.settings_saved"));
  } catch (error) {
    showToast(error.message);
  }
}
