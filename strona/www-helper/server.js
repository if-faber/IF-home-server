const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const net = require("net");
const os = require("os");
const zlib = require("zlib");
const { execFile } = require("child_process");
const { promisify } = require("util");
const YAML = require("yaml");

const execFileAsync = promisify(execFile);

function loadEnvironmentFile(filename) {
  if (!fs.existsSync(filename)) return;

  const lines = fs.readFileSync(filename, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

const APP_BASE_DIR = process.env.APP_BASE_DIR || path.join(__dirname, "..");
const CONFIG_DIR = process.env.CONFIG_DIR || path.join(APP_BASE_DIR, "config");
const WWW_DIR = process.env.WWW_DIR || path.join(APP_BASE_DIR, "www");
const HELPER_DIR = process.env.HELPER_DIR || path.join(APP_BASE_DIR, "www-helper");

loadEnvironmentFile(process.env.DASHBOARD_ENV_FILE || path.join(CONFIG_DIR, "dashboard.env"));
// PIN z instalacji (compose) — po „Wyzeruj stronę” wraca ten PIN (zmienne z compose mają pierwszeństwo przed dashboard.env).
const INSTALL_PIN = String(process.env.DASHBOARD_PIN || process.env.ADMIN_PIN || "").trim();

const app = express();
const PORT = Number(process.env.PORT || 3010);

const DATA_FILE = process.env.DATA_FILE || path.join(CONFIG_DIR, "services.json");
const DASHBOARD_FILE = process.env.DASHBOARD_FILE || path.join(CONFIG_DIR, "dashboard.json");
const THEME_FILE = process.env.THEME_FILE || path.join(CONFIG_DIR, "theme.json");
const ADMIN_THEME_FILE = process.env.ADMIN_THEME_FILE || path.join(CONFIG_DIR, "admin-theme.json");
// Dane modułów (Darek 9.12.2026): każdy moduł zapisuje swoje ustawienia przez stronę (ctx.save) w config/mods/<moduł>/data.json —
// w danych strony, więc obejmuje je kopia zapasowa i „Wyzeruj stronę”.
const MODS_DATA_DIR = path.join(CONFIG_DIR, "mods");
const MODULE_ID_RE = /^[a-z][a-z0-9_]*$/;
// Moduły zainstalowane Instalatorem Modułów (Darek 9.12.2026): kod w danych strony (config/installed-mods/<moduł>/) —
// aktualizacja strony ich nie rusza, kopia zapasowa je obejmuje. Adres jak wbudowanych: /mods/<moduł>/.
const INSTALLED_MODS_DIR = path.join(CONFIG_DIR, "installed-mods");
// Kiosk przed odpięciem od strony (9.12.2026) trzymał ustawienia w config/kiosk.json — plik zostaje, kopia idzie do modułu.
const LEGACY_KIOSK_FILE = path.join(CONFIG_DIR, "kiosk.json");
// Pliki wgrane w UI (logo, tapety) trzymamy w wolumenie z konfiguracją, a nie w obrazie
// kontenera — inaczej znikałyby po każdej aktualizacji obrazu.
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(CONFIG_DIR, "uploads");
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(HELPER_DIR, "backups");
// Ikony aplikacji do kafelków: najpierw własne z wolumenu (ICONS_DIR), potem ok. 100
// najpopularniejszych wbudowanych w obraz (www/icons). Własna o tej samej nazwie wygrywa.
const ICONS_DIR = process.env.ICONS_DIR || path.join(APP_BASE_DIR, "icons");
// PIN domyślny, gdy nie ustawiono DASHBOARD_PIN ani nie zmieniono go w UI.
// Taki sam jak w przykładzie compose.yaml — trzeba go zmienić po instalacji.
const DEFAULT_PIN = "1234";

// Katalog docker/app/ hosta (stosy aplikacji) zamontowany pod tą ścieżką w kontenerze
// if-startpage — do odczytu i zapisu compose.yaml innych stosów (zakładka Aktualizacje).
// Wymaga wolumenu "/home/{user}/docker/app:/host-apps" w compose.yaml.
const HOST_APPS_DIR = process.env.HOST_APPS_DIR || "/host-apps";

// Brak nagłówków CORS celowo: strona i API działają pod tym samym adresem,
// więc obce strony otwarte w przeglądarce nie mogą wywoływać tego API.
app.disable("x-powered-by");
// Zaplecze tylko na tej stronie, nie w ramce obcej strony (audyt 10.12.2026). Strona główna może być
// osadzana dalej (np. w Home Assistancie) — bez zalogowania nic tam nie zmienisz, a ciasteczko sesji
// (SameSite=Strict) w obcej stronie nie działa.
app.use("/mods/admin", (req, res, next) => {
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
  next();
});
// Przed express.json: Narzędzia same czytają treść zapytań (także obrazki).
app.use("/api/narzedzia", require("./narzedzia")(path.join(CONFIG_DIR, "narzedzia")));
app.use(express.json({ limit: "20mb" }));
app.use("/uploads", express.static(UPLOAD_DIR, {
  setHeaders: (res) => {
    res.setHeader("Cache-Control", "no-cache");
  }
}));
app.use("/icons", express.static(ICONS_DIR, {
  setHeaders: (res, filePath) => {
    res.setHeader("Cache-Control", "no-cache");
    // SVG wgrany przez użytkownika może zawierać skrypt — przy otwarciu wprost nic się nie wykona.
    if (/\.svg$/i.test(filePath)) res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  }
}));
// Strona 404 (Darek 7.12.2026): zły adres albo wyłączony moduł — www/404.html w kolorach strony.
function sendNotFoundPage(res, reason = "not-found") {
  let html = "";
  try { html = fs.readFileSync(path.join(WWW_DIR, "404.html"), "utf8"); } catch {}
  if (!html) return res.status(404).type("text").send("404");
  res.status(404).set("Cache-Control", "no-store").type("html").send(html.replace('data-reason="not-found"', `data-reason="${reason}"`));
}

app.use(express.static(WWW_DIR, {
  setHeaders: (res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  }
}));
// Zainstalowane moduły pod /mods/<moduł>/ (po wbudowanych z www/mods). Strona modułu to module.html.
// Wyłączony moduł: strony (adres folderu, .html) dają 404 „Moduł jest wyłączony”; skrypty zostają dla karty w Zapleczu.
const installedModsStatic = express.static(INSTALLED_MODS_DIR, {
  index: ["module.html", "index.html"],
  setHeaders: (res) => res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate")
});
app.use("/mods", (req, res, next) => {
  const id = req.path.split("/")[1] || "";
  if (!MODULE_ID_RE.test(id) || !fs.existsSync(path.join(INSTALLED_MODS_DIR, id, "install.txt"))) return next();
  const off = (loadDashboardSettings().modulesOff || []).includes(id);
  if (off && (/\/$|\.html$/i.test(req.path) || req.path === `/${id}`)) return sendNotFoundPage(res, "module-off");
  installedModsStatic(req, res, next);
});

app.get("/", (req, res) => {
  res.sendFile(path.join(WWW_DIR, "index.html"));
});

function ensureDataFile() {
  const dir = path.dirname(DATA_FILE);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ sections: [] }, null, 2), "utf8");
  }

  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

function loadServices() {
  ensureDataFile();

  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));

    return normalizeServices(data);
  } catch (error) {
    console.error("Load services error:", error);
    return normalizeServices({});
  }
}

// Strony (pages) → sekcje → linki. Strona "home" istnieje zawsze.
// Starsze pliki bez stron: wszystkie sekcje trafiają na Home.
const HOME_PAGE_ID = "home";
// Wielkość kafelków (Darek 6.12.2026): strona — S / M / L, brak wpisu = M (fabrycznie);
// sekcja — S / M / L albo brak wpisu = jak jej strona.
const GRID_SIZES = ["s", "m", "l"];

function normalizeServices(data) {
  const out = data && typeof data === "object" ? data : {};
  if (!Array.isArray(out.sections)) out.sections = [];
  if (!Array.isArray(out.pages)) out.pages = [];
  out.pages = out.pages.filter((page) => page && page.id && normalizeText(page.name));
  if (!out.pages.some((page) => page.id === HOME_PAGE_ID)) {
    out.pages.unshift({ id: HOME_PAGE_ID, name: "Home" });
  }
  const pageIds = new Set(out.pages.map((page) => page.id));
  out.sections.forEach((section) => {
    if (!section.pageId || !pageIds.has(section.pageId)) section.pageId = HOME_PAGE_ID;
  });
  return out;
}

function backupServices() {
  ensureDataFile();

  if (!fs.existsSync(DATA_FILE)) return;

  const timestamp = new Date()
    .toISOString()
    .replaceAll(":", "-")
    .replaceAll(".", "-");

  const backupFile = path.join(BACKUP_DIR, `services-${timestamp}.json`);

  fs.copyFileSync(DATA_FILE, backupFile);

  const backups = fs
    .readdirSync(BACKUP_DIR)
    .filter(file => file.endsWith(".json"))
    .sort()
    .reverse();

  backups.slice(20).forEach(file => {
    fs.unlinkSync(path.join(BACKUP_DIR, file));
  });
}

function saveServices(data) {
  ensureDataFile();

  try {
    backupServices();
  } catch (error) {
    console.error("Backup error:", error);
  }

  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

function createId() {
  return "id-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function normalizeText(value) {
  return String(value || "").trim();
}

function ensureConfigDir(filename) {
  const dir = path.dirname(filename);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadDashboardSettings() {
  ensureConfigDir(DASHBOARD_FILE);
  if (!fs.existsSync(DASHBOARD_FILE)) return {};

  try {
    const data = JSON.parse(fs.readFileSync(DASHBOARD_FILE, "utf8"));
    // Dawne pole „Adres helpera” (np. http://iflab) z nazwą serwera → adres strony startowej,
    // gdy ten jest pusty albo jest numerem IP.
    try {
      const fromApi = data.apiUrl ? new URL(data.apiUrl).hostname : "";
      const isIp = /^[\d.]+$/.test(String(data.defaultHost || ""));
      if (fromApi && !/^[\d.]+$/.test(fromApi) && (!data.defaultHost || isIp)) data.defaultHost = fromApi;
    } catch {}
    return sanitizeDashboardSettings(data);
  } catch (error) {
    console.error("Load dashboard settings error:", error);
    return {};
  }
}

// Bez „apiUrl”: strona zawsze rozmawia z serwerem pod adresem, pod którym ją otwarto. Inny adres
// (np. http://iflab przy wejściu przez IP) blokuje przeglądarka i strona się nie uruchamia
// (Darek 9.11.2026). Nazwę serwera („domenę” strony, np. iflab) trzyma defaultHost — używają jej
// odnośniki do Cockpit i aplikacji.
// Sesja Zaplecza wygasa po stałym czasie (Darek 9.12.2026): od 10 minut do godziny, bez „nigdy”.
const AUTO_LOGOUT_CHOICES = [10, 15, 30, 45, 60];

// Formaty i jednostki (plan „Język”, Etap 7) — Ustawienia ogólne.
const DATE_FORMATS = ["auto", "pl", "en-GB", "en-US", "iso"];
const DECIMAL_FORMATS = ["auto", "comma", "dot"];
const TEMPERATURE_UNITS = ["c", "f"];

// Wygląd strony (Darek 6.12.2026): dwie stałe palety albo „Własny” (edytor 🎨 i „Wygląd Zaplecza”).
// Palety leżą w www/palettes/<nazwa>/ i kolorują stronę oraz Zaplecze.
const PALETTES = ["graphite-amber", "emerald-teal"];
const APPEARANCES = [...PALETTES, "custom"];
const SITE_SIZE_LIMITS = { titleSize: [16, 52], subtitleSize: [11, 28], logoSize: [32, 260] };
// Obraz tła strony (Darek 7.12.2026): kafel „Wygląd strony”, osobno dzień (d) i noc (n), przy każdej palecie.
const SITE_BACKGROUND_LIMITS = { dim: [0, 85], blur: [0, 40], opacity: [0, 100] };
const SITE_BACKGROUND_DEFAULTS = { dim: 34, blur: 10, opacity: 55 };

function sanitizeSiteBackground(input) {
  const output = {};
  for (const mode of ["d", "n"]) {
    const source = input?.[mode];
    if (!source || typeof source !== "object") continue;
    const entry = { image: ["default", "custom"].includes(source.image) ? source.image : "" };
    for (const [key, [min, max]] of Object.entries(SITE_BACKGROUND_LIMITS)) {
      const value = Number(source[key]);
      if (source[key] !== undefined && source[key] !== "" && Number.isInteger(value) && value >= min && value <= max) entry[key] = value;
    }
    if (typeof source.url === "string" && /^\/uploads\/background-site-[dn]\.(png|jpg|webp)(\?v=\d+)?$/.test(source.url)) entry.url = source.url;
    output[mode] = entry;
  }
  return output;
}

function validTimeZone(zone) {
  if (!zone) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch { return false; }
}


function sanitizeDashboardSettings(input) {
  const allowed = ["title", "subtitle", "defaultHost", "logo"];
  const output = {};

  for (const key of allowed) {
    const value = normalizeText(input?.[key]);
    if (value) output[key] = value;
  }

  // Zamek czasowy Zaplecza (Darek 10.11.2026): wylogowanie po tylu minutach bez aktywności, 0 = nigdy.
  // Brak wpisu = domyślne 30 minut (liczy przeglądarka, ui-icons.js).
  // Formaty i jednostki (Etap 7); brak wpisu / „auto” = według języka strony, strefa — przeglądarki.
  if (DATE_FORMATS.includes(input?.dateFormat) && input.dateFormat !== "auto") output.dateFormat = input.dateFormat;
  if (DECIMAL_FORMATS.includes(input?.decimal) && input.decimal !== "auto") output.decimal = input.decimal;
  if (TEMPERATURE_UNITS.includes(input?.temperatureUnit) && input.temperatureUnit !== "c") output.temperatureUnit = input.temperatureUnit;
  if (validTimeZone(normalizeText(input?.timeZone))) output.timeZone = normalizeText(input.timeZone);

  // Moduł „Tłumacz” (plan „Język”, Etap 4): włącznik w Ustawieniach ogólnych; brak wpisu = wyłączony.
  if (typeof input?.translatorEnabled === "boolean") output.translatorEnabled = input.translatorEnabled;
  // Moduł „Szybkie notatki” (Darek 7.12.2026): włącznik w kaflu „Moduły”; brak wpisu = wyłączony.
  if (typeof input?.notesEnabled === "boolean") output.notesEnabled = input.notesEnabled;
  // IF-Pliki (Darek 25.12.2026): włącznik w Konfiguracje → IF-Pliki; brak wpisu = wyłączony.
  if (typeof input?.filesEnabled === "boolean") output.filesEnabled = input.filesEnabled;
  // Moduł „Proxy” (Darek 26.12.2026): włącznik na kaflu; brak wpisu = wyłączony.
  if (typeof input?.proxyEnabled === "boolean") output.proxyEnabled = input.proxyEnabled;
  // Moduł „Tablica widżetów” (Darek 9.12.2026): włącznik na kaflu i w Ustawieniach modułu; brak wpisu = włączony.
  if (typeof input?.widgetsEnabled === "boolean") output.widgetsEnabled = input.widgetsEnabled;
  // Włącznik „+menu” na kaflu modułu (Darek 9.12.2026): lista modułów pokazanych w menu strony pod przyciskiem „Moduły”.
  // Nadrzędny jest włącznik modułu — wyłączony moduł nie pokazuje się w menu (pilnuje tego strona).
  // Przełącznik „PIN” na kaflu (Darek 9.12.2026): moduły, które z menu strony otwierają się dopiero po PIN-ie Zaplecza.
  // „modulesOff” — zainstalowane moduły wyłączone włącznikiem na kaflu (Darek 9.12.2026; po instalacji moduł jest włączony).
  // „modalModules” — przełącznik „Okienko” na kaflu (Darek 9.12.2026): moduł z menu strony otwiera się w okienku
  // na stronie głównej. Moduł może to zablokować w install.txt linią „modal: false” (np. Kiosk — dużo ustawień).
  // „modulesOrder” — kolejność kafli na stronie Moduły (Darek 13.12.2026, przycisk „Sortuj”); brak na liście = na końcu.
  for (const key of ["menuModules", "pinModules", "modulesOff", "modalModules", "modulesOrder"]) {
    if (Array.isArray(input?.[key])) {
      output[key] = [...new Set(input[key].filter((id) => typeof id === "string" && /^[a-z][a-z0-9_]*$/.test(id)))].slice(0, 50);
    }
  }

  if (APPEARANCES.includes(input?.appearance)) output.appearance = input.appearance;
  if (input?.background && typeof input.background === "object") output.background = sanitizeSiteBackground(input.background);
  // Znacznik: „Własny” był już wybrany (pierwszy raz zaczyna od Graphite / Amber).
  if (input?.customStarted === true) output.customStarted = true;

  // Wielkość nazwy serwisu, sloganu i logo (px) — kafel „Wygląd strony”, przy każdej palecie.
  for (const [key, [min, max]] of Object.entries(SITE_SIZE_LIMITS)) {
    const value = Number(input?.[key]);
    if (input?.[key] !== undefined && input?.[key] !== "" && Number.isInteger(value) && value >= min && value <= max) output[key] = value;
  }

  const minutes = Number(input?.autoLogoutMinutes);
  if (input?.autoLogoutMinutes !== undefined && input?.autoLogoutMinutes !== "" && AUTO_LOGOUT_CHOICES.includes(minutes)) {
    output.autoLogoutMinutes = minutes;
  }

  return output;
}

function saveDashboardSettings(settings) {
  ensureConfigDir(DASHBOARD_FILE);
  fs.writeFileSync(DASHBOARD_FILE, JSON.stringify(sanitizeDashboardSettings(settings), null, 2), "utf8");
}

function sanitizeThemeSettings(input) {
  const allowed = ["accent", "accentAlt", "surfaceColor", "fontMenu", "fontCard", "fontDescription", "bg", "backgroundImage", "backgroundUrl", "backgroundBlur", "backgroundOpacity", "backgroundDim", "sidebarWidth", "sidebarPanelColor", "sidebarPanelAlpha", "sidebarToggleColor", "sidebarToggleSize", "titleSize", "titleColor", "titleShadowBlur", "subtitleSize", "subtitleColor", "subtitleShadowBlur", "pageTitleSize", "pageTitleShadowBlur", "pageTitleColor", "sectionTitleColor", "sectionTitleSize", "sectionTitleShadowBlur", "cardRadius", "cardGap", "tileHeight", "logoSize", "panelColor", "panelAlpha", "glassBlur", "glassSaturation", "borderAlpha", "adminPanelColor", "adminPanelAlpha", "modalBg", "modalAlpha", "modalGlassBlur", "modalBackdropBlur", "modalBackdropAlpha", "modalRadius"];
  const output = {};

  for (const key of allowed) {
    const value = normalizeText(input?.[key]);
    if (value) output[key] = value;
  }

  return output;
}

function loadThemeSettings() {
  ensureConfigDir(THEME_FILE);
  if (!fs.existsSync(THEME_FILE)) return {};

  try {
    return sanitizeThemeSettings(JSON.parse(fs.readFileSync(THEME_FILE, "utf8")));
  } catch (error) {
    console.error("Load theme settings error:", error);
    return {};
  }
}

function saveThemeSettings(theme) {
  ensureConfigDir(THEME_FILE);
  fs.writeFileSync(THEME_FILE, JSON.stringify(sanitizeThemeSettings(theme), null, 2), "utf8");
}

// Zapisuje obraz z formularza (data URL) do UPLOAD_DIR i zwraca jego adres /uploads/...
function saveUploadedImage(dataUrl, baseName, errorMessage) {
  const match = String(dataUrl || "").match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!match) {
    throw new Error(errorMessage);
  }
  const extension = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  // Usuń poprzednią wersję w innym formacie, żeby nie zostawały śmieci.
  for (const ext of ["png", "jpg", "webp"]) {
    const old = path.join(UPLOAD_DIR, `${baseName}.${ext}`);
    if (ext !== extension && fs.existsSync(old)) fs.unlinkSync(old);
  }
  const targetFile = path.join(UPLOAD_DIR, `${baseName}.${extension}`);
  fs.writeFileSync(targetFile, Buffer.from(match[2], "base64"));
  return `/uploads/${baseName}.${extension}?v=${Date.now()}`;
}

function saveDashboardLogo(dataUrl) {
  return saveUploadedImage(dataUrl, "dashboard-logo", "Niepoprawny format logo.");
}

function saveDashboardBackground(dataUrl) {
  return saveUploadedImage(dataUrl, "background-custom", "Niepoprawny format obrazu tła.");
}

function saveAdminBackground(dataUrl) {
  return saveUploadedImage(dataUrl, "background-admin", "Niepoprawny format obrazu tła.");
}

function getDashboardPin() {
  const targetEnv = process.env.DASHBOARD_ENV_FILE || path.join(CONFIG_DIR, "dashboard.env");
  if (fs.existsSync(targetEnv)) {
    try {
      const content = fs.readFileSync(targetEnv, "utf8");
      const match = content.match(/^DASHBOARD_PIN=(.*)$/m);
      if (match && match[1].trim()) return match[1].trim();
    } catch {}
  }
  return String(process.env.DASHBOARD_PIN || process.env.ADMIN_PIN || DEFAULT_PIN).trim();
}

// Plik z PIN-em tylko dla właściciela — także zapisany przez wersję sprzed v0.7.7 (był czytelny dla wszystkich kont).
(function lockDashboardEnv() {
  try {
    const envFile = process.env.DASHBOARD_ENV_FILE || path.join(CONFIG_DIR, "dashboard.env");
    if (fs.existsSync(envFile)) fs.chmodSync(envFile, 0o600);
  } catch {}
})();

function saveDashboardPin(pin) {
  const cleanPin = String(pin).replace(/\r?\n/g, "").trim();
  const targetEnv = process.env.DASHBOARD_ENV_FILE || path.join(CONFIG_DIR, "dashboard.env");
  ensureConfigDir(targetEnv);
  fs.writeFileSync(
    targetEnv,
    `DASHBOARD_PIN=${cleanPin}\n`,
    { encoding: "utf8", mode: 0o600 }
  );
  try { fs.chmodSync(targetEnv, 0o600); } catch {}   // także plik sprzed v0.7.7 (był czytelny dla wszystkich kont)
  process.env.DASHBOARD_PIN = cleanPin;
}

// Ochrona przed zgadywaniem PIN-u: po 5 błędnych próbach z jednego adresu
// blokada na 1 minutę, każda kolejna seria podwaja czas (maks. 15 minut).
const PIN_MAX_FAILS = 5;
const PIN_BASE_LOCK_MS = 60 * 1000;
const PIN_MAX_LOCK_MS = 15 * 60 * 1000;
const pinAttempts = new Map();

function clientKey(req) {
  return String(req.ip || req.socket?.remoteAddress || "unknown");
}

function pinLockRemainingMs(req) {
  const entry = pinAttempts.get(clientKey(req));
  if (!entry || !entry.lockedUntil) return 0;
  return Math.max(0, entry.lockedUntil - Date.now());
}

function registerPinResult(req, ok) {
  const key = clientKey(req);
  if (ok) {
    pinAttempts.delete(key);
    return;
  }
  const entry = pinAttempts.get(key) || { fails: 0, locks: 0, lockedUntil: 0 };
  entry.fails += 1;
  if (entry.fails >= PIN_MAX_FAILS) {
    entry.locks += 1;
    entry.fails = 0;
    entry.lockedUntil = Date.now() + Math.min(PIN_MAX_LOCK_MS, PIN_BASE_LOCK_MS * 2 ** (entry.locks - 1));
  }
  pinAttempts.set(key, entry);
}

function pinsEqual(a, b) {
  const bufA = crypto.createHash("sha256").update(String(a)).digest();
  const bufB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

// ─── Klucz sesji Zaplecza (v0.7.7, Darek 11.12.2026: „No to koniecznie zmieniamy”) ──────────────────
// PIN wpisany raz (POST /api/admin/unlock) → serwer daje losowy klucz w ciasteczku „ifs_sesja”:
// HttpOnly (kod strony i modułów go nie odczyta), SameSite=Strict (nie działa w obcej stronie ani ramce).
// PIN nie jest już zapisywany w przeglądarce. Zaplecze blokuje się po czasie bezczynności (Ustawienia ogólne, domyślnie 30 min;
// Darek 26.12.2026). Czynności zgłasza przeglądarka (/api/admin/renew), samo odświeżanie wykresów się nie liczy.
// Superadmin wchodzi swoim kontem i PIN-em, bez tej sesji (konto.js → adminOpen). Sesje z samego PIN-u są w pamięci serwera.
const SESSION_COOKIE = "ifs_sesja";
const SESSION_MAX_AGE_S = 61 * 60;            // ciasteczko żyje najwyżej godzinę (najdłuższy zamek) — resztę pilnuje serwer
const SESSION_LIMIT = 200;
const adminSessions = new Map();               // skrót klucza → { start }

function sessionMinutes() {
  const minutes = Number(loadDashboardSettings().autoLogoutMinutes);
  return AUTO_LOGOUT_CHOICES.includes(minutes) ? minutes : 30;
}

// Pół minuty zapasu: przeglądarka zgłasza czynności co 20 s, więc zablokować ma ona, a nie serwer w środku pracy.
const sessionMs = () => sessionMinutes() * 60000 + 30000;

function sessionHash(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function sessionToken(req) {
  const header = String(req.get("cookie") || "");
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=");
  }
  return "";
}

// Otwarte Zaplecze: sesja z PIN-u administratora albo zalogowany superadmin, zanim zablokuje je bezczynność.
const currentSession = (req) => pinSession(req) || kontoModule.adminOpen(req);

// Sesja z PIN-u: { key, start, expiresAt } albo null (wygasłe sprzątane od razu).
function pinSession(req) {
  const token = sessionToken(req);
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const key = sessionHash(token);
  const entry = adminSessions.get(key);
  if (!entry) return null;
  const expiresAt = entry.start + sessionMs();
  if (Date.now() >= expiresAt) {
    adminSessions.delete(key);
    return null;
  }
  return { key, start: entry.start, expiresAt };
}

function sessionCookie(res, token, maxAge) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`);
}

function startSession(res) {
  const now = Date.now();
  for (const [key, entry] of adminSessions) {
    if (now >= entry.start + 61 * 60000) adminSessions.delete(key);
  }
  while (adminSessions.size >= SESSION_LIMIT) adminSessions.delete(adminSessions.keys().next().value);
  const token = crypto.randomBytes(32).toString("base64url");
  adminSessions.set(sessionHash(token), { start: now });
  sessionCookie(res, token, SESSION_MAX_AGE_S);
  return now + sessionMs();
}

function endSession(req, res) {
  const session = pinSession(req);
  if (session) adminSessions.delete(session.key);
  sessionCookie(res, "", 0);
}

// Adres linku z kodem zamiast strony (audyt 10.12.2026): javascript:, data:, vbscript: — odrzucane.
// Przeglądarka pomija przy tym spacje i znaki sterujące na początku, a w środku nazwy tab i nową linię.
function isUnsafeLinkUrl(url) {
  const clean = String(url || "").replace(/^[\u0000-\u0020]+/, "").replace(/[\t\n\r]/g, "").toLowerCase();
  return /^(javascript|data|vbscript):/.test(clean);
}

function hasValidPin(req) {
  if (currentSession(req)) return true;
  if (pinLockRemainingMs(req) > 0) return false;
  const provided = String(req.body?.pin || req.get("x-admin-pin") || "").trim();
  if (!provided) return false;
  const ok = pinsEqual(provided, getDashboardPin());
  registerPinResult(req, ok);
  return ok;
}

// Middleware dla endpointów, które coś zmieniają albo pokazują wrażliwe dane.
// Błąd z kodem dla tłumaczeń (plan „Język”, Darek 11.11.2026: „Robimy kody błędów”): polski tekst
// zostaje w „error” (zapas i zgodność), strona dobiera tekst po „code” z pliku języka.
function apiError(res, status, code, text, vars = {}, extra = {}) {
  return res.status(status).json({ ok: false, error: text, code, vars, ...extra });
}

// Błąd z kodem rzucany w środku funkcji (np. instalator) — apiError odeśle go z kodem.
function codedError(code, text, vars = {}) {
  const error = new Error(text);
  error.code = code;
  error.vars = vars;
  return error;
}

function requirePin(req, res, next) {
  const remaining = pinLockRemainingMs(req);
  if (remaining > 0) {
    const seconds = Math.ceil(remaining / 1000);
    return apiError(res, 429, "pin_locked", `Za dużo błędnych prób PIN-u. Spróbuj za ${seconds} s.`, { seconds });
  }
  if (!hasValidPin(req)) {
    return apiError(res, 403, "pin_invalid", "Niepoprawny PIN");
  }
  next();
}

function isValidPort(port) {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function checkTcpPort(host, port, timeoutMs = 1500) {
  return new Promise(resolve => {
    const socket = new net.Socket();
    let finished = false;

    function finish(result) {
      if (finished) return;

      finished = true;
      socket.destroy();
      resolve(result);
    }

    socket.setTimeout(timeoutMs);

    socket.once("connect", () => {
      finish({
        ok: true,
        status: "busy",
        open: true,
        busy: true,
        message: `Port ${port} jest zajęty. Coś odpowiada na ${host}:${port}.`
      });
    });

    socket.once("timeout", () => {
      finish({
        ok: true,
        status: "unknown",
        open: null,
        busy: null,
        message: `Nie udało się jednoznacznie sprawdzić ${host}:${port}. Timeout.`
      });
    });

    socket.once("error", () => {
      finish({
        ok: true,
        status: "free",
        open: false,
        busy: false,
        message: `Port ${port} wygląda na wolny na hoście ${host}.`
      });
    });

    socket.connect(port, host);
  });
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(5000)
  });
  const data = await response.json();

  if (!response.ok) {
    const message = data?.message || data?.error || `HTTP ${response.status}`;
    throw new Error(message);
  }

  return data;
}

// ─── Sprawdzanie wersji obrazów Docker (tylko wersje stabilne) ────────────────

// Kontenery pomijane przy sprawdzaniu wersji, np. obrazy budowane lokalnie,
// dla których "najnowsza wersja" nie ma sensu. Lista po przecinku w zmiennej
// DOCKER_VERSION_EXCLUDE, np. "moj-kontener,inny-kontener".
const DOCKER_VERSION_EXCLUDE = new Set(
  String(process.env.DOCKER_VERSION_EXCLUDE || "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
);

// Wyjątki, gdy nazwa kontenera nie pokrywa się z nazwą folderu stosu i/lub
// kluczem serwisu w compose.yaml (konwencja domyślna: stack === service === nazwa kontenera).
// Opcjonalnie w zmiennej DOCKER_STACK_OVERRIDES jako JSON, np.
// {"wordpress_db":{"stack":"wordpress","service":"db"}}
const DOCKER_STACK_OVERRIDES = (() => {
  try {
    const parsed = JSON.parse(process.env.DOCKER_STACK_OVERRIDES || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    console.error("DOCKER_STACK_OVERRIDES: niepoprawny JSON — pomijam.");
    return {};
  }
})();

// Nazwa stosu/serwisu trafia do ścieżki pliku — tylko bezpieczne znaki.
function isSafeName(value) {
  return /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(String(value || "")) && !String(value).includes("..");
}

function resolveStackAndService(containerName) {
  return DOCKER_STACK_OVERRIDES[containerName] || { stack: containerName, service: containerName };
}

// Stos i serwis z etykiet Compose (folder stosu i nazwa serwisu) — nazwa kontenera bywa inna
// niż stos (np. kontener „omnivoice-studio” w stosie „omnivoices”, serwis „omnivoice”).
async function containerStackAndService(containerName) {
  if (DOCKER_STACK_OVERRIDES[containerName]) return DOCKER_STACK_OVERRIDES[containerName];
  if (isSafeName(containerName)) {
    try {
      const { stdout } = await execFileAsync("docker", [
        "inspect", "--format",
        '{{index .Config.Labels "com.docker.compose.project.working_dir"}}|{{index .Config.Labels "com.docker.compose.service"}}',
        containerName
      ], { timeout: 4000 });
      const [dir, service] = stdout.trim().split("|");
      if (dir && service && !stdout.includes("<no value>")) return { stack: path.basename(dir), service };
    } catch {}
  }
  return resolveStackAndService(containerName);
}

const UNSTABLE_TAG_HINTS = /(alpha|beta|rc\d*|dev|nightly|edge|preview|snapshot|canary|insider|unstable|master|testing)/i;
const STABLE_TAG_RE = /^v?\d+(\.\d+){0,3}$/;

function isStableTag(tag) {
  if (!tag || tag === "latest") return false;
  if (UNSTABLE_TAG_HINTS.test(tag)) return false;
  return STABLE_TAG_RE.test(tag);
}

function compareVersionTags(a, b) {
  const partsA = String(a).replace(/^v/, "").split(".").map(Number);
  const partsB = String(b).replace(/^v/, "").split(".").map(Number);
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const diff = (partsA[i] || 0) - (partsB[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function parseImageRef(image) {
  const clean = String(image).split("@")[0]; // odetnij ewentualny digest (@sha256:...)

  // Tag odcinamy tylko z ostatniego segmentu ścieżki, żeby nie pomylić portu
  // hosta rejestru (np. "localhost:3000/...") z separatorem taga.
  const lastSlashIdx = clean.lastIndexOf("/");
  const lastSegment = lastSlashIdx === -1 ? clean : clean.slice(lastSlashIdx + 1);
  const nameWithoutTag = lastSegment.includes(":")
    ? clean.slice(0, lastSlashIdx + 1) + lastSegment.split(":")[0]
    : clean;

  const segments = nameWithoutTag.split("/");
  const looksLikeHost = segments.length >= 2 && (segments[0].includes(".") || segments[0].includes(":") || segments[0] === "localhost");

  if (looksLikeHost) {
    return { host: segments[0], repository: segments.slice(1).join("/") };
  }

  const repository = segments.length === 1 ? `library/${segments[0]}` : nameWithoutTag;
  return { host: null, repository };
}

async function fetchDockerHubStableTags(repository) {
  const url = `https://hub.docker.com/v2/repositories/${repository}/tags?page_size=100&ordering=last_updated`;
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`Docker Hub HTTP ${response.status}`);
  const data = await response.json();
  const tags = (data.results || []).map(t => t.name).filter(isStableTag);
  return tags.sort(compareVersionTags);
}

async function fetchOciRegistryToken(host, repository) {
  const pingRes = await fetch(`https://${host}/v2/`, { signal: AbortSignal.timeout(5000) });
  if (pingRes.status === 200) return null;

  const authHeader = pingRes.headers.get("www-authenticate") || "";
  const realmMatch = authHeader.match(/realm="([^"]+)"/);
  const serviceMatch = authHeader.match(/service="([^"]+)"/);
  if (!realmMatch) return null;

  const tokenUrl = new URL(realmMatch[1]);
  if (serviceMatch) tokenUrl.searchParams.set("service", serviceMatch[1]);
  tokenUrl.searchParams.set("scope", `repository:${repository}:pull`);

  const tokenRes = await fetch(tokenUrl.toString(), { signal: AbortSignal.timeout(5000) });
  if (!tokenRes.ok) return null;
  const tokenData = await tokenRes.json();
  return tokenData.token || tokenData.access_token || null;
}

async function fetchOciStableTags(host, repository) {
  const token = await fetchOciRegistryToken(host, repository);
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  // Rejestr podaje wersje stronami (np. ghcr.io) — bez kolejnych stron najnowsze wersje
  // nie były widoczne (Immich: v1.91.1 zamiast v2.x). Następna strona: nagłówek Link.
  const all = [];
  let url = `https://${host}/v2/${repository}/tags/list?n=1000`;
  for (let page = 0; url && page < 30; page++) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`Registry HTTP ${res.status}`);
    const data = await res.json();
    all.push(...(data.tags || []));
    const next = (res.headers.get("link") || "").match(/<([^>]+)>\s*;\s*rel="?next"?/);
    url = next ? new URL(next[1], `https://${host}`).toString() : null;
  }
  const tags = all.filter(isStableTag);
  return tags.sort(compareVersionTags);
}

// ─── Sprawdzanie wersji: raz dziennie (wynik w config/versions-cache.json) albo „Sprawdź teraz” ───
const VERSIONS_CACHE_FILE = path.join(CONFIG_DIR, "versions-cache.json");
const VERSIONS_CACHE_MS = 24 * 60 * 60 * 1000;

function imageWithoutTag(image) {
  const { host, repository } = parseImageRef(image);
  return host ? `${host}/${repository}` : repository;
}

function loadVersionsCache() {
  try {
    const data = JSON.parse(fs.readFileSync(VERSIONS_CACHE_FILE, "utf8"));
    return data && typeof data.images === "object" ? data : { images: {} };
  } catch {
    return { images: {} };
  }
}

function saveVersionsCache(cache) {
  try {
    ensureConfigDir(VERSIONS_CACHE_FILE);
    fs.writeFileSync(VERSIONS_CACHE_FILE, JSON.stringify(cache, null, 2), "utf8");
  } catch (error) {
    console.error("Zapis versions-cache.json nie powiódł się:", error.message);
  }
}

// Lista stabilnych wersji obrazu (z pamięci, jeśli świeża — chyba że force).
// Nieudane sprawdzenie (np. chwilowy brak internetu po restarcie) ponawiamy po 10 minutach,
// a nie po dniu — i nie gubimy wtedy ostatniej znanej listy wersji.
const VERSIONS_RETRY_MS = 10 * 60 * 1000;

async function getStableTags(image, { force = false } = {}) {
  const key = imageWithoutTag(image);
  const entry = loadVersionsCache().images[key];
  const maxAge = entry?.error ? VERSIONS_RETRY_MS : VERSIONS_CACHE_MS;
  if (!force && entry && Date.now() - entry.checkedAt < maxAge) return entry;
  const { host, repository } = parseImageRef(image);
  let tags = null;
  let error = null;
  try {
    tags = host ? await fetchOciStableTags(host, repository) : await fetchDockerHubStableTags(repository);
  } catch (err) {
    error = err.message;
    console.error(`Sprawdzanie wersji nie powiodło się dla ${image}:`, err.message);
  }
  const fresh = { tags: tags ?? entry?.tags ?? null, error, checkedAt: Date.now() };
  // Plik czytamy na nowo tuż przed zapisem (bez await pomiędzy): sprawdzenia wszystkich
  // kontenerów biegną naraz i każde dopisuje tylko swój wynik — inaczej ostatnie
  // nadpisywało wyniki pozostałych starą zawartością pliku.
  const cache = loadVersionsCache();
  cache.images[key] = fresh;
  saveVersionsCache(cache);
  return fresh;
}

// Obraz lokalny = zbudowany na serwerze, nigdy nie pobrany z rejestru (brak RepoDigests).
async function isLocalImage(image) {
  try {
    const { stdout } = await execFileAsync("docker", ["image", "inspect", image, "--format", "{{json .RepoDigests}}"], { timeout: 3000 });
    const digests = JSON.parse(stdout.trim() || "[]");
    return !Array.isArray(digests) || digests.length === 0;
  } catch {
    return false;
  }
}

// „Linia” wersji: przy wersjach 1+ — główna.podrzędna (11.8), przy 0.x — 0.podrzędna (0.1).
// Poprawka = nowsza wersja w tej samej linii; nowa główna wersja = nowsza w innej linii.
function versionLine(tag) {
  const parts = String(tag).replace(/^v/, "").split(".").map(Number);
  return `${parts[0] || 0}.${parts[1] || 0}`;
}

function classifyUpdates(installed, tags) {
  if (!installed || !Array.isArray(tags) || !tags.length) return { latestStable: tags?.length ? tags[tags.length - 1] : null, latestPatch: null, latestMajor: null };
  const newer = tags.filter((tag) => compareVersionTags(tag, installed) > 0);
  const line = versionLine(installed);
  const patches = newer.filter((tag) => versionLine(tag) === line);
  const majors = newer.filter((tag) => versionLine(tag) !== line);
  return {
    latestStable: tags[tags.length - 1],
    latestPatch: patches.length ? patches[patches.length - 1] : null,
    latestMajor: majors.length ? majors[majors.length - 1] : null
  };
}

// „Co nowego”: lista zmian / strona obrazu.
function changelogUrl(image) {
  const { host, repository } = parseImageRef(image);
  if (host === "ghcr.io") {
    const [owner, name] = repository.split("/");
    // Strona startowa jest od v0.3.0 częścią IF-home-server (folder strona/).
    if (owner === "if-faber" && name === "if-startpage") return "https://github.com/if-faber/IF-home-server/blob/main/strona/version-changelog.md";
    if (owner === "if-faber") return `https://github.com/if-faber/${name}/blob/main/version-changelog.md`;
    return `https://github.com/${owner}/${name}/releases`;
  }
  if (!host) {
    return repository.startsWith("library/")
      ? `https://hub.docker.com/_/${repository.slice(8)}`
      : `https://hub.docker.com/r/${repository}`;
  }
  return null;
}

// Uwagi przy wybranych obrazach (pokazywane pod nazwą kontenera).
function imageNote(image) {
  const { host, repository } = parseImageRef(image);
  if (!host && repository === "library/wordpress") {
    return "Sam WordPress, wtyczki i motywy aktualizujesz w panelu WordPressa (Kokpit → Aktualizacje). Nowy obraz zmienia tylko PHP i serwer Apache.";
  }
  if (!host && (repository === "library/mariadb" || repository === "library/mysql" || repository === "library/postgres")) {
    return "Baza danych — przed nową główną wersją zrób kopię bazy.";
  }
  return "";
}

// Kod notatki dla tłumaczeń (plan „Język”): wordpress / database / "".
function imageNoteCode(image) {
  const { host, repository } = parseImageRef(image);
  if (!host && repository === "library/wordpress") return "wordpress";
  if (!host && ["library/mariadb", "library/mysql", "library/postgres"].includes(repository)) return "database";
  return "";
}

async function getInstalledVersionLabel(containerName) {
  try {
    const { stdout } = await execFileAsync("docker", [
      "inspect", containerName,
      "--format", '{{index .Config.Labels "org.opencontainers.image.version"}}'
    ], { timeout: 3000 });
    const label = stdout.trim();
    return label && label !== "<no value>" ? label : null;
  } catch {
    return null;
  }
}

function readAllCoresStat() {
  try {
    const content = fs.readFileSync("/proc/stat", "utf8");
    const lines = content.split(/\r?\n/);
    const cores = {};
    for (const line of lines) {
      const match = line.match(/^(cpu\d*)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/);
      if (match) {
        const id = match[1];
        const user = Number(match[2]);
        const nice = Number(match[3]);
        const system = Number(match[4]);
        const idle = Number(match[5]);
        const iowait = Number(match[6]);
        const irq = Number(match[7]);
        const softirq = Number(match[8]);
        const total = user + nice + system + idle + iowait + irq + softirq;
        const idleTotal = idle + iowait;
        cores[id] = { idle: idleTotal, total };
      }
    }
    return cores;
  } catch {
    return null;
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readCpuUsage() {
  try {
    const first = readAllCoresStat();
    await delay(140);
    const second = readAllCoresStat();
    if (!first || !second || !first.cpu || !second.cpu) return null;
    const total = second.cpu.total - first.cpu.total;
    const idle = second.cpu.idle - first.cpu.idle;
    if (total <= 0) return null;
    return Math.max(0, Math.min(100, ((total - idle) / total) * 100));
  } catch {
    return null;
  }
}

async function readPerCoreCpuUsage() {
  try {
    const first = readAllCoresStat();
    await delay(140);
    const second = readAllCoresStat();
    if (!first || !second) return [];

    const keys = Object.keys(second)
      .filter((k) => /^cpu\d+$/.test(k))
      .sort((a, b) => Number(a.replace("cpu", "")) - Number(b.replace("cpu", "")));

    const results = [];
    for (const key of keys) {
      const f = first[key];
      const s = second[key];
      if (f && s) {
        const totalDelta = s.total - f.total;
        const idleDelta = s.idle - f.idle;
        const usage = totalDelta > 0
          ? Math.max(0, Math.min(100, ((totalDelta - idleDelta) / totalDelta) * 100))
          : 0;
        const coreIndex = Number(key.replace("cpu", ""));
        results.push({
          core: coreIndex,
          name: `Core ${coreIndex}`,
          usage: Math.round(usage * 10) / 10
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

function readMemInfo() {
  const output = fs.readFileSync("/proc/meminfo", "utf8");
  const data = {};
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^([^:]+):\s+(\d+)/);
    if (match) data[match[1]] = Number(match[2]) * 1024;
  }
  const memoryTotal = data.MemTotal || 0;
  const memoryFree = data.MemFree || 0;
  const memoryAvailable = data.MemAvailable ?? memoryFree;
  const buffers = data.Buffers || 0;
  const cached = data.Cached || 0;
  const sReclaimable = data.SReclaimable || 0;
  const cacheTotal = buffers + cached + sReclaimable;
  const memoryUsed = Math.max(0, memoryTotal - memoryAvailable);

  const swapTotal = data.SwapTotal || 0;
  const swapFree = data.SwapFree || 0;
  const swapUsed = Math.max(0, swapTotal - swapFree);

  return {
    memory: {
      total: memoryTotal,
      free: memoryFree,
      available: memoryAvailable,
      cache: cacheTotal,
      buffers,
      cached,
      used: memoryUsed,
      percent: memoryTotal ? (memoryUsed / memoryTotal) * 100 : null
    },
    swap: {
      total: swapTotal,
      available: swapFree,
      used: swapUsed,
      percent: swapTotal ? (swapUsed / swapTotal) * 100 : null
    }
  };
}

function readTemperature() {
  const candidates = [];
  for (const base of ["/sys/class/thermal", "/sys/class/hwmon"]) {
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base)) {
      const dir = path.join(base, entry);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const file of fs.readdirSync(dir)) {
        if (/^temp\d*_input$/.test(file) || file === "temp") {
          candidates.push(path.join(dir, file));
        }
      }
    }
  }

  for (const file of candidates) {
    try {
      const raw = Number(fs.readFileSync(file, "utf8").trim());
      if (!Number.isFinite(raw) || raw <= 0) continue;
      const value = raw > 1000 ? raw / 1000 : raw;
      if (value > 0 && value < 130) return value;
    } catch {
      // Try next sensor.
    }
  }
  return null;
}

// Wszystkie czujniki temperatury z /sys/class/hwmon (nazwa układu + etykieta),
// z czytelną nazwą po polsku. Gdy hwmon jest pusty — strefy z /sys/class/thermal.
const SENSOR_NAMES = [
  [/^coretemp$|^k10temp$|^zenpower$/, "Procesor", "cpu"],
  [/^acpitz$/, "Płyta główna (ACPI)", "acpi"],
  [/^pch_/, "Chipset", "chipset"],
  [/^nvme$/, "Dysk NVMe", "nvme"],
  [/^drivetemp$/, "Dysk", "disk"],
  [/^amdgpu$|^nouveau$|^radeon$|^i915$/, "Karta graficzna", "gpu"],
  [/^iwlwifi/, "Wi-Fi", "wifi"]
];

function sensorFriendlyName(chip, label) {
  const group = SENSOR_NAMES.find(([re]) => re.test(chip))?.[1] || chip;
  if (/^Package id \d+$/i.test(label) || /^Tctl$/i.test(label)) return `${group} — całość`;
  const core = label.match(/^Core\s*(\d+)$/i);
  if (core) return `${group} — rdzeń ${core[1]}`;
  return label ? `${group} — ${label}` : group;
}

// Części nazwy czujnika dla tłumaczeń (plan „Język”, Darek 11.11.2026): strona składa nazwę w wybranym
// języku. group — rodzaj układu (cpu, acpi, …) albo null i wtedy groupRaw; part — package / core / sensor / label.
function sensorNameParts(chip, label, sensorIndex) {
  const group = SENSOR_NAMES.find(([re]) => re.test(chip))?.[2] || null;
  const parts = { group, groupRaw: group ? "" : chip, part: null, index: null, label: "" };
  if (/^Package id \d+$/i.test(label) || /^Tctl$/i.test(label)) parts.part = "package";
  else if (/^Core\s*(\d+)$/i.test(label)) { parts.part = "core"; parts.index = Number(label.match(/^Core\s*(\d+)$/i)[1]); }
  else if (label) { parts.part = "label"; parts.label = label; }
  else if (sensorIndex) { parts.part = "sensor"; parts.index = Number(sensorIndex); }
  return parts;
}

function readAllTemperatures() {
  const sensors = [];
  const readTemp = (file) => {
    const raw = Number(fs.readFileSync(file, "utf8").trim());
    if (!Number.isFinite(raw) || raw <= 0) return null;
    const value = raw > 1000 ? raw / 1000 : raw;
    return value > 0 && value < 130 ? value : null;
  };
  try {
    const hwmonDir = "/sys/class/hwmon";
    for (const entry of fs.existsSync(hwmonDir) ? fs.readdirSync(hwmonDir).sort() : []) {
      const dir = path.join(hwmonDir, entry);
      let chip = "";
      try { chip = fs.readFileSync(path.join(dir, "name"), "utf8").trim(); } catch {}
      const inputs = fs.readdirSync(dir)
        .map((file) => file.match(/^temp(\d+)_input$/))
        .filter(Boolean)
        .sort((a, b) => Number(a[1]) - Number(b[1]));
      for (const [file, idx] of inputs) {
        let label = "";
        try { label = fs.readFileSync(path.join(dir, `temp${idx}_label`), "utf8").trim(); } catch {}
        try {
          const temp = readTemp(path.join(dir, file));
          if (temp !== null) sensors.push({ id: `${chip || entry}:${label || `temp${idx}`}`, chip, label, name: sensorFriendlyName(chip, label || (inputs.length > 1 ? `czujnik ${idx}` : "")), nameParts: sensorNameParts(chip, label, label ? null : (inputs.length > 1 ? idx : null)), temp });
        } catch {}
      }
    }
    if (!sensors.length) {
      const thermalDir = "/sys/class/thermal";
      for (const entry of fs.existsSync(thermalDir) ? fs.readdirSync(thermalDir).sort() : []) {
        if (!entry.startsWith("thermal_zone")) continue;
        const dir = path.join(thermalDir, entry);
        let type = entry;
        try { type = fs.readFileSync(path.join(dir, "type"), "utf8").trim(); } catch {}
        try {
          const temp = readTemp(path.join(dir, "temp"));
          if (temp !== null) sensors.push({ id: `${type}:${entry}`, chip: type, label: "", name: type === "x86_pkg_temp" ? "Procesor — całość" : sensorFriendlyName(type, ""), nameParts: type === "x86_pkg_temp" ? { group: "cpu", groupRaw: "", part: "package", index: null, label: "" } : sensorNameParts(type, "", null), temp });
        } catch {}
      }
    }
  } catch {}
  // Dwa układy o tej samej nazwie (np. dwa dyski NVMe) — numer w identyfikatorze.
  const seen = {};
  for (const sensor of sensors) {
    seen[sensor.id] = (seen[sensor.id] || 0) + 1;
    if (seen[sensor.id] > 1) sensor.id = `${sensor.id}#${seen[sensor.id]}`;
    Object.assign(sensor, defaultTempThresholds(sensor.chip));
  }
  return sensors;
}

// ─── Progi temperatur (Zaplecze → Centrum alertów) ───
// Domyślne wg rodzaju czujnika; własne progi danego serwera w config/temperature-thresholds.json.
const TEMP_THRESHOLDS_FILE = path.join(CONFIG_DIR, "temperature-thresholds.json");
const TEMP_DEFAULTS = [
  [/^(coretemp|k10temp|zenpower|x86_pkg_temp)$/, 70, 85],
  [/^pch_/, 70, 85],
  [/^acpitz$/, 60, 75],
  [/^(nvme|drivetemp)$/, 55, 65],
  [/^(amdgpu|nouveau|radeon|i915)$/, 75, 90]
];

function defaultTempThresholds(chip) {
  const [, warn, alarm] = TEMP_DEFAULTS.find(([re]) => re.test(chip)) || [null, 70, 85];
  return { defaultWarn: warn, defaultAlarm: alarm };
}

function loadTempThresholds() {
  try {
    const data = JSON.parse(fs.readFileSync(TEMP_THRESHOLDS_FILE, "utf8"));
    return data && typeof data.sensors === "object" ? data.sensors : {};
  } catch {
    return {};
  }
}

// ─── Progi obciążenia CPU i RAM (kolor kafelków w nagłówku; bez alarmu w pasku) ───
const LOAD_THRESHOLDS_FILE = path.join(CONFIG_DIR, "load-thresholds.json");
const LOAD_DEFAULTS = { cpu: { warn: 70, alarm: 90 }, ram: { warn: 80, alarm: 95 } };

function loadLoadThresholds() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(LOAD_THRESHOLDS_FILE, "utf8")) || {}; } catch {}
  const result = {};
  for (const key of Object.keys(LOAD_DEFAULTS)) {
    result[key] = {
      warn: saved[key]?.warn ?? LOAD_DEFAULTS[key].warn,
      alarm: saved[key]?.alarm ?? LOAD_DEFAULTS[key].alarm,
      defaultWarn: LOAD_DEFAULTS[key].warn,
      defaultAlarm: LOAD_DEFAULTS[key].alarm
    };
  }
  return result;
}

// Czujniki z progami: własne, jeśli zapisane, inaczej domyślne.
function readTemperaturesWithThresholds() {
  const saved = loadTempThresholds();
  return readAllTemperatures().map((sensor) => ({
    ...sensor,
    warn: saved[sensor.id]?.warn ?? sensor.defaultWarn,
    alarm: saved[sensor.id]?.alarm ?? sensor.defaultAlarm
  }));
}

// Ogólna temperatura procesora (kafelek TEMP w nagłówku): Intel „Package id”,
// AMD „Tctl”, strefa x86_pkg_temp; gdy żadnej nie ma — pierwszy czujnik jak dotąd.
function readCpuTemperature() {
  const sensors = readAllTemperatures();
  const cpu = sensors.find((s) => /^(coretemp|k10temp|zenpower)$/.test(s.chip) && /^(Package id \d+|Tctl)$/i.test(s.label))
    || sensors.find((s) => s.chip === "x86_pkg_temp");
  if (cpu) return cpu.temp;
  try {
    const thermalDir = "/sys/class/thermal";
    for (const entry of fs.existsSync(thermalDir) ? fs.readdirSync(thermalDir) : []) {
      const dir = path.join(thermalDir, entry);
      try {
        if (fs.readFileSync(path.join(dir, "type"), "utf8").trim() !== "x86_pkg_temp") continue;
        const raw = Number(fs.readFileSync(path.join(dir, "temp"), "utf8").trim());
        if (Number.isFinite(raw) && raw > 0) return raw > 1000 ? raw / 1000 : raw;
      } catch {}
    }
  } catch {}
  return readTemperature();
}

function readCoreTemperatures() {
  const coreTemps = {};
  let packageTemp = null;
  try {
    const hwmonDir = "/sys/class/hwmon";
    if (fs.existsSync(hwmonDir)) {
      for (const entry of fs.readdirSync(hwmonDir)) {
        const dir = path.join(hwmonDir, entry);
        let name = "";
        try { name = fs.readFileSync(path.join(dir, "name"), "utf8").trim(); } catch {}
        const files = fs.readdirSync(dir);
        for (const file of files) {
          const match = file.match(/^temp(\d+)_input$/);
          if (match) {
            const idx = match[1];
            let label = "";
            try { label = fs.readFileSync(path.join(dir, `temp${idx}_label`), "utf8").trim(); } catch {}
            const raw = Number(fs.readFileSync(path.join(dir, file), "utf8").trim());
            if (Number.isFinite(raw) && raw > 0) {
              const temp = raw > 1000 ? raw / 1000 : raw;
              if (temp > 0 && temp < 130) {
                if (/Package/i.test(label) || /pkg/i.test(label)) {
                  packageTemp = temp;
                } else if (/Core\s*(\d+)/i.test(label)) {
                  const coreNum = label.match(/Core\s*(\d+)/i)[1];
                  coreTemps[coreNum] = temp;
                } else if (/coretemp/i.test(name)) {
                  if (idx === "1" && !packageTemp) packageTemp = temp;
                  else if (Number(idx) > 1) {
                    const cNum = String(Number(idx) - 2);
                    if (!coreTemps[cNum]) coreTemps[cNum] = temp;
                  }
                }
              }
            }
          }
        }
      }
    }
  } catch {}
  return { packageTemp: packageTemp || readTemperature(), coreTemps };
}

let lastNetSample = null;

function readNetDev() {
  try {
    const content = fs.readFileSync("/proc/net/dev", "utf8");
    const lines = content.split(/\r?\n/);
    let rxTotal = 0;
    let txTotal = 0;
    const interfaces = [];
    for (const line of lines) {
      const parts = line.trim().split(/[:\s]+/);
      if (parts.length >= 10 && !line.includes("Inter-|") && !line.includes("face |")) {
        const iface = parts[0];
        if (iface === "lo") continue;
        const rxBytes = Number(parts[1]) || 0;
        const txBytes = Number(parts[9]) || 0;
        rxTotal += rxBytes;
        txTotal += txBytes;
        interfaces.push({ iface, rxBytes, txBytes });
      }
    }
    return { timestamp: Date.now(), rxTotal, txTotal, interfaces };
  } catch {
    return null;
  }
}

async function getNetworkSpeed() {
  const current = readNetDev();
  if (!current) return { rxSpeed: 0, txSpeed: 0, rxTotal: 0, txTotal: 0, interfaces: [] };

  if (!lastNetSample) {
    lastNetSample = current;
    await delay(150);
    const next = readNetDev();
    if (!next) return { rxSpeed: 0, txSpeed: 0, rxTotal: current.rxTotal, txTotal: current.txTotal, interfaces: current.interfaces };
    const dt = (next.timestamp - current.timestamp) / 1000 || 0.15;
    const rxSpeed = Math.max(0, (next.rxTotal - current.rxTotal) / dt);
    const txSpeed = Math.max(0, (next.txTotal - current.txTotal) / dt);
    lastNetSample = next;
    return { rxSpeed, txSpeed, rxTotal: next.rxTotal, txTotal: next.txTotal, interfaces: next.interfaces };
  }

  const dt = (current.timestamp - lastNetSample.timestamp) / 1000;
  const rxSpeed = dt > 0 ? Math.max(0, (current.rxTotal - lastNetSample.rxTotal) / dt) : 0;
  const txSpeed = dt > 0 ? Math.max(0, (current.txTotal - lastNetSample.txTotal) / dt) : 0;
  lastNetSample = current;
  return { rxSpeed, txSpeed, rxTotal: current.rxTotal, txTotal: current.txTotal, interfaces: current.interfaces };
}

function formatMountName(target) {
  if (target === "/" || target === "/host/root") return "/ (Dysk główny)";
  if (target.startsWith("/host/mnt/")) return target.replace("/host/mnt/", "/mnt/");
  return target || "—";
}

// Dyski serwera: systemowy („/” kontenera leży na nim) i te z /mnt (wolumen „/mnt:/host/mnt:ro,rslave”).
// Każdy dysk raz (Darek 25.12.2026: Statystyki Live pokazywały dysk systemowy dwa razy, a innych wcale).
// Udziałów sieciowych nie pytamy o miejsce — wyłączony komputer zatrzymałby całą listę.
const DISK_NET_FS = /^(cifs|smb3?|nfs4?|sshfs|fuse\.sshfs|fuse\.rclone|autofs)$/;

async function readDisks() {
  let mounts;
  try {
    mounts = fs.readFileSync("/proc/mounts", "utf8").trim().split("\n").map((line) => {
      const [device, mount, type] = line.split(" ").map((part) => part.replace(/\\([0-7]{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8))));
      return { device, mount, type };
    });
  } catch {
    return [];
  }
  const wanted = mounts.filter((m) => m.mount === "/"
    || (m.mount.startsWith("/host/mnt/") && m.device.startsWith("/dev/") && !DISK_NET_FS.test(m.type)));
  // Folder na dysku systemowym podpięty w /mnt to nie osobny dysk.
  const system = mounts.find((m) => m.mount === HOST_APPS_DIR || m.mount === "/host/mnt")?.device;
  const seen = new Set(system ? [system] : []);
  const unique = wanted.filter((m) => m.mount === "/" || (!seen.has(m.device) && seen.add(m.device)));

  const rows = await Promise.all(unique.map(async (m) => {
    try {
      const s = await Promise.race([
        fs.promises.statfs(m.mount),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000).unref())
      ]);
      const total = s.blocks * s.bsize;
      const used = (s.blocks - s.bfree) * s.bsize;
      const available = s.bavail * s.bsize;
      if (!total) return null;
      return {
        filesystem: m.device,
        mount: formatMountName(m.mount),
        mountRoot: m.mount === "/",
        total,
        used,
        available,
        percent: used + available > 0 ? Math.ceil((used / (used + available)) * 100) : 0
      };
    } catch {
      return null; // dysk odłączony albo nie odpowiada — reszta listy zostaje
    }
  }));
  return rows.filter(Boolean).sort((x, y) => Number(y.mountRoot) - Number(x.mountRoot) || x.mount.localeCompare(y.mount));
}

async function readTopProcesses() {
  const processes = [];
  try {
    const { stdout } = await execFileAsync("top", ["-b", "-n", "1"], { timeout: 2000 });
    const lines = stdout.trim().split(/\r?\n/);
    // Kolumny wg nagłówka (procps: PID USER PR NI VIRT RES SHR S %CPU %MEM TIME+ COMMAND;
    // busybox ma inną kolejność) — nie wg stałych pozycji.
    let header = null;
    for (const line of lines) {
      if (!header) {
        if (/^\s*PID\s+/i.test(line)) header = line.trim().split(/\s+/).map((name) => name.toUpperCase());
        continue;
      }
      if (!line.trim()) continue;
      const cols = line.trim().split(/\s+/);
      const at = (...names) => {
        const idx = header.findIndex((name) => names.includes(name));
        return idx === -1 ? undefined : cols[idx];
      };
      const commandIdx = header.findIndex((name) => name === "COMMAND" || name === "CMD");
      if (cols.length < header.length - 1) continue;
      processes.push({
        pid: Number(at("PID")) || at("PID"),
        user: at("USER") || "—",
        cpu: Number(String(at("%CPU", "CPU%", "CPU") ?? "0").replace("%", "").replace(",", ".")) || 0,
        mem: Number(String(at("%MEM", "MEM%", "%VSZ") ?? "0").replace("%", "").replace(",", ".")) || 0,
        command: commandIdx === -1 ? cols[cols.length - 1] : cols.slice(commandIdx).join(" ")
      });
    }
  } catch {}

  let containers = [];
  try {
    const { stdout } = await execFileAsync("docker", [
      "stats",
      "--no-stream",
      "--format",
      '{"name":"{{.Name}}","cpu":"{{.CPUPerc}}","mem":"{{.MemUsage}}","pids":"{{.PIDs}}"}'
    ], { timeout: 3000 });
    containers = stdout
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => {
        try { return JSON.parse(l); } catch { return null; }
      })
      .filter(Boolean);
  } catch {}

  return { processes: processes.slice(0, 15), containers };
}

async function loadSystemStats() {
  const [cpuUsage, disks] = await Promise.all([readCpuUsage(), readDisks()]);
  const memory = readMemInfo();
  const load = os.loadavg();
  return {
    updated: new Date().toISOString(),
    cpu: {
      count: os.cpus().length,
      usage: cpuUsage,
      load1: load[0],
      load5: load[1],
      load15: load[2],
      temperature: readCpuTemperature()
    },
    ...memory,
    disks,
    thresholds: loadLoadThresholds()
  };
}

async function loadSystemTopStats() {
  const [coresCpu, disks, netSpeed, topData] = await Promise.all([
    readPerCoreCpuUsage(),
    readDisks(),
    getNetworkSpeed(),
    readTopProcesses()
  ]);
  const memory = readMemInfo();
  const temperatures = readCoreTemperatures();
  const load = os.loadavg();
  const uptime = os.uptime();

  const cores = coresCpu.map((c) => ({
    ...c,
    temperature: temperatures.coreTemps[String(c.core)] ?? temperatures.packageTemp ?? null
  }));

  const cpuOverall = {
    count: os.cpus().length,
    load1: load[0],
    load5: load[1],
    load15: load[2],
    packageTemp: temperatures.packageTemp,
    cores
  };

  return {
    updated: new Date().toISOString(),
    uptime,
    cpu: cpuOverall,
    memory: memory.memory,
    swap: memory.swap,
    network: netSpeed,
    disks,
    temperatures: readTemperaturesWithThresholds(),
    processes: topData.processes,
    containers: topData.containers
  };
}

app.get("/api/services", (req, res) => {
  res.json(loadServices());
});

// Logowanie: PIN z okienka → nowa sesja (klucz w ciasteczku). Sama ważna sesja nie wystarczy — liczy się PIN.
app.post("/api/admin/unlock", (req, res) => {
  const remaining = pinLockRemainingMs(req);
  if (remaining > 0) {
    const seconds = Math.ceil(remaining / 1000);
    return apiError(res, 429, "pin_locked", `Za dużo błędnych prób PIN-u. Spróbuj za ${seconds} s.`, { seconds });
  }
  const provided = String(req.body?.pin || "").trim();
  // Własny PIN zalogowanej osoby: superadminowi otwiera całe Zaplecze, użytkownikowi tylko Profil. Nie zeruje licznika pomyłek —
  // inaczej między zgadywaniem PIN-u administratora wystarczyłoby podawać swój. „admin” = Profil nie wystarczy.
  // PIN administratora ma pierwszeństwo (27.12.2026): własny PIN taki sam jak on nie może zawężać wejścia do Profilu.
  const ok = Boolean(provided) && pinsEqual(provided, getDashboardPin());
  if (!ok) {
    const own = kontoModule.openWithPin(req, provided, Boolean(req.body?.admin));
    if (own) return res.set("Cache-Control", "no-store").json({ success: true, user: own === "user" });
  }
  registerPinResult(req, ok);
  if (!ok) return apiError(res, 403, "pin_invalid", "Niepoprawny PIN");
  const old = pinSession(req);
  if (old) adminSessions.delete(old.key);
  res.set("Cache-Control", "no-store").json({ success: true, expiresAt: startSession(res) });
});

// Czy ta przeglądarka jest zalogowana (Zaplecze przy wczytaniu, strona przy sprawdzaniu stanu).
app.get("/api/admin/session", (req, res) => {
  const session = currentSession(req);
  res.set("Cache-Control", "no-store").json({ loggedIn: Boolean(session), expiresAt: session?.expiresAt || null });
});

// Ktoś coś robi na stronie (albo „Zostaję” na pasku): bezczynność liczy się od nowa. Klucz zostaje ten sam, bo inne zapytania są w drodze.
app.post("/api/admin/renew", (req, res) => {
  const session = pinSession(req), person = kontoModule.touch(req);
  if (session) {
    adminSessions.get(session.key).start = Date.now();
    sessionCookie(res, sessionToken(req), SESSION_MAX_AGE_S);
  }
  if (!session && !person) return apiError(res, 403, "pin_invalid", "Zaplecze jest zablokowane — wpisz PIN.");
  res.set("Cache-Control", "no-store").json({ success: true });
});

// Zmiana PIN-u administratora z Zaplecze → Profil (Darek 25.12.2026): bez podawania starego, wystarczy sesja administratora.
// Zapomniany PIN: config/dashboard.env, plik tylko dla konta administratora serwera.
app.post("/api/admin/pin", requirePin, (req, res) => {
  const next = String(req.body?.next || "").trim();
  if (next.length < 4) return apiError(res, 400, "pin_too_short", "Nowy PIN musi mieć co najmniej 4 znaki.");
  if (next.length > 64 || /[\u0000-\u001f\u007f]/.test(next)) return apiError(res, 400, "pin_bad_format", "PIN: od 4 do 64 znaków.");
  saveDashboardPin(next);
  kontoModule.lockAll();
  adminSessions.clear();                      // ustalenie 12.10.2026: po zmianie PIN-u logujesz się od nowa
  sessionCookie(res, "", 0);
  res.set("Cache-Control", "no-store").json({ success: true });
});

// Zablokowanie Zaplecza: koniec czasu bezczynności i „Wyloguj” w Zapleczu. Zalogowanie osoby zostaje (kończy je /api/user/logout).
app.post("/api/admin/logout", (req, res) => {
  kontoModule.lock(req);
  endSession(req, res);
  res.set("Cache-Control", "no-store").json({ success: true });
});

app.get("/api/dashboard/settings", (req, res) => {
  res.json({ settings: { ...loadDashboardSettings(), appearance: currentAppearance() } });
});

app.put("/api/dashboard/settings", (req, res) => {
  if (!hasValidPin(req)) {
    return apiError(res, 403, "pin_invalid", "Niepoprawny PIN");
  }

  const previous = loadDashboardSettings();
  const appearanceBefore = currentAppearance();
  const settings = sanitizeDashboardSettings(req.body || {});
  const logoData = normalizeText(req.body?.logoData);

  // Obraz tła wgrany w kaflu „Wygląd strony” — osobny plik dla dnia i nocy.
  for (const mode of ["d", "n"]) {
    const data = normalizeText(req.body?.backgroundData?.[mode]);
    if (!data) continue;
    try {
      const url = saveUploadedImage(data, `background-site-${mode}`, "Niepoprawny format obrazu tła.");
      settings.background = settings.background || {};
      settings.background[mode] = { ...(settings.background[mode] || {}), image: "custom", url };
    } catch (error) {
      return apiError(res, 400, "bg_bad_format", error.message);
    }
  }

  // Pierwszy „Własny” zaczyna od Graphite / Amber (Darek 7.12.2026): wcześniejszy własny wygląd
  // (np. sprzed palet) idzie do kopii w config/wyglad-kopie/. Potem „Własny” pamięta to, co ustawisz.
  if (previous.customStarted) settings.customStarted = true;
  else delete settings.customStarted;
  if (settings.appearance === "custom" && appearanceBefore !== "custom" && !previous.customStarted) {
    archiveOwnLook("pierwszy-wlasny");
    settings.customStarted = true;
  }

  if (logoData) {
    try {
      settings.logo = saveDashboardLogo(logoData);
    } catch (error) {
      return apiError(res, 400, "logo_bad_format", error.message);
    }
  }

  saveDashboardSettings(settings);

  res.json({ success: true, settings });
});

// ─── Szybkie notatki (Darek 7.12.2026) ───────────────────────────────────────────────────────
// Ikonka w menu strony (Dodaj / Notatki / Ustawienia). Notatka: treść, tag, flaga „ważne”.
// Bez flagi: umiera po „życiu” (dni) albo gdy notatek jest więcej niż limit (najpierw najstarsza).
// Z flagą: tylko ręcznie. Dodawanie, przeglądanie i edycja bez PIN-u; ustawienia z PIN-em.
const NOTES_FILE = path.join(CONFIG_DIR, "notatki.json");
const NOTES_LIFE_CHOICES = [1, 3, 7, 14, 30, 60, 90];
const NOTES_SETTINGS_DEFAULTS = { maxChars: 500, maxNotes: 100, lifeDays: 30 };
const NOTES_SETTINGS_LIMITS = { maxChars: [20, 5000], maxNotes: [5, 1000] };
const NOTE_TAG_MAX = 40;

function sanitizeNotesSettings(input) {
  const output = { ...NOTES_SETTINGS_DEFAULTS };
  for (const [key, [min, max]] of Object.entries(NOTES_SETTINGS_LIMITS)) {
    const value = Number(input?.[key]);
    if (Number.isInteger(value) && value >= min && value <= max) output[key] = value;
  }
  const life = Number(input?.lifeDays);
  if (NOTES_LIFE_CHOICES.includes(life)) output.lifeDays = life;
  return output;
}

function loadNotes() {
  const data = readJsonFile(NOTES_FILE) || {};
  const notes = Array.isArray(data.notes) ? data.notes.filter((note) => note && typeof note.id === "string" && typeof note.text === "string") : [];
  return { notes, settings: sanitizeNotesSettings(data.settings) };
}

function saveNotes(data) {
  writeJsonFile(NOTES_FILE, { notes: data.notes, settings: data.settings });
  notifCache.at = 0;   // prośba do administratora ma być w powiadomieniach od razu
}

// Usuwa notatki bez flagi: po czasie życia, potem najstarsze ponad limit (oprócz właśnie dodanej).
function pruneNotes(data, keepId = null) {
  const deadline = Date.now() - data.settings.lifeDays * 24 * 60 * 60 * 1000;
  let notes = data.notes.filter((note) => note.flag || note.admin || note.id === keepId || Date.parse(note.created) >= deadline);
  const oldestFirst = notes.filter((note) => !note.flag && !note.admin && note.id !== keepId).sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
  while (notes.length > data.settings.maxNotes && oldestFirst.length) {
    const victim = oldestFirst.shift();
    notes = notes.filter((note) => note.id !== victim.id);
  }
  const changed = notes.length !== data.notes.length;
  data.notes = notes;
  return changed;
}

function notesModuleOn(res) {
  if (loadDashboardSettings().notesEnabled === true) return true;
  apiError(res, 403, "notes_off", "Moduł „Szybkie notatki” jest wyłączony (Ustawienia ogólne → Moduły).");
  return false;
}

function noteFields(body, settings) {
  const text = String(body?.text ?? "").trim();
  const tag = String(body?.tag ?? "").trim().replace(/[\u0000-\u001f]/g, "");
  if (!text) return { error: ["note_empty", "Notatka jest pusta."] };
  if (text.length > settings.maxChars) return { error: ["note_too_long", `Notatka ma ${text.length} znaków — można najwyżej ${settings.maxChars}.`, { length: text.length, max: settings.maxChars }] };
  if (tag.length > NOTE_TAG_MAX) return { error: ["note_tag_too_long", `Tag może mieć najwyżej ${NOTE_TAG_MAX} znaków.`, { max: NOTE_TAG_MAX }] };
  return { text, tag, flag: body?.flag === true, admin: body?.admin === true };
}

app.get("/api/notes", (req, res) => {
  if (!notesModuleOn(res)) return;
  const data = loadNotes();
  if (pruneNotes(data)) saveNotes(data);
  res.set("cache-control", "no-store");
  res.json({ notes: data.notes, settings: data.settings, lifeChoices: NOTES_LIFE_CHOICES, limits: NOTES_SETTINGS_LIMITS });
});

app.post("/api/notes", (req, res) => {
  if (!notesModuleOn(res)) return;
  const data = loadNotes();
  const fields = noteFields(req.body, data.settings);
  if (fields.error) return apiError(res, 400, ...fields.error);
  // Podpis bierze serwer z zalogowanego konta, nigdy z przeglądarki (Darek 27.12.2026); bez logowania notatka jest bez podpisu.
  const note = { id: crypto.randomUUID(), created: new Date().toISOString(), ...fields, author: kontoModule.login(req) };
  data.notes.push(note);
  pruneNotes(data, note.id);
  if (data.notes.length > data.settings.maxNotes) {
    return apiError(res, 409, "notes_full", "Limit notatek osiągnięty, a zostały same notatki z flagą — usuń którąś ręcznie albo zwiększ limit.");
  }
  saveNotes(data);
  res.json({ ok: true, note });
});

app.put("/api/notes/settings", requirePin, (req, res) => {
  const data = loadNotes();
  data.settings = sanitizeNotesSettings(req.body);
  pruneNotes(data);
  saveNotes(data);
  res.json({ ok: true, settings: data.settings, count: data.notes.length });
});

app.put("/api/notes/:id", (req, res) => {
  if (!notesModuleOn(res)) return;
  const data = loadNotes();
  const note = data.notes.find((item) => item.id === req.params.id);
  if (!note) return apiError(res, 404, "note_not_found", "Nie ma takiej notatki (mogła już zniknąć).");
  const fields = noteFields(req.body, data.settings);
  if (fields.error) return apiError(res, 400, ...fields.error);
  Object.assign(note, fields, { updated: new Date().toISOString() });
  saveNotes(data);
  res.json({ ok: true, note });
});

app.delete("/api/notes/:id", (req, res) => {
  if (!notesModuleOn(res)) return;
  const data = loadNotes();
  const before = data.notes.length;
  data.notes = data.notes.filter((item) => item.id !== req.params.id);
  if (data.notes.length === before) return apiError(res, 404, "note_not_found", "Nie ma takiej notatki (mogła już zniknąć).");
  saveNotes(data);
  res.json({ ok: true });
});

app.get("/api/dashboard/theme", (req, res) => {
  res.json({ theme: loadThemeSettings() });
});

app.put("/api/dashboard/theme", (req, res) => {
  if (!hasValidPin(req)) {
    return apiError(res, 403, "pin_invalid", "Niepoprawny PIN");
  }

  const theme = req.body?.reset ? {} : sanitizeThemeSettings(req.body || {});
  const backgroundData = normalizeText(req.body?.backgroundData);
  if (!req.body?.reset && backgroundData) {
    theme.backgroundImage = "custom";
    theme.backgroundUrl = saveDashboardBackground(backgroundData);
  }
  saveThemeSettings(theme);

  res.json({ success: true, theme });
});

// ─── Wygląd strony: tryb dzień / noc (custom-d.css, custom-n.css) ────────────
//
// Wygląd startowy jest w www/styles.css (w obrazie, nie zmieniamy go).
// Zmiany z edytora 🎨 trafiają do dwóch zwykłych plików CSS w CONFIG_DIR:
//   custom-d.css — tryb dzień,  custom-n.css — tryb noc.
// Pliki zawierają tylko właściwości, dla których edytor ma kontrolki.
// Gdy pliku nie ma, strona używa pliku domyślnego z www/custom-defaults/.

const CUSTOM_MODES = { d: "dzień", n: "noc" };
const CUSTOM_DEFAULTS_DIR = path.join(WWW_DIR, "custom-defaults");

// Zmienne, które edytor może zapisać, z opisem do komentarza w pliku.
const CUSTOM_CSS_VARS = {
  "--accent": "Akcent",
  "--accent-alt": "Kolor nagłówków na kafelkach (Akcent 2)",
  "--accent-soft": "Akcent — tło przycisków (z akcentu)",
  "--glow-start": "Poświata tła (z akcentu)",
  "--glow-end": "Poświata tła (z akcentu)",
  "--on-accent": "Tekst na przyciskach w kolorze akcentu",
  "--text": "Kolor tekstu",
  "--muted": "Kolor tekstu pomocniczego",
  "--page-bg": "Tło strony",
  "--surface-base-rgb": "Kolor motywu",
  "--panel-strong": "Kolor przycisku menu i powiadomień (z koloru motywu)",
  "--background-image": "Obraz tła",
  "--background-image-opacity": "Widoczność obrazu",
  "--background-image-blur": "Rozmycie obrazu",
  "--background-image-dim": "Przyciemnienie tła",
  "--title-color": "Kolor nazwy serwisu",
  "--title-size": "Wielkość nazwy serwisu",
  "--title-shadow": "Cień nazwy serwisu",
  "--title-shadow-blur": "Cień nazwy serwisu (rozmycie)",
  "--subtitle-color": "Kolor sloganu",
  "--subtitle-size": "Wielkość sloganu",
  "--subtitle-shadow": "Cień sloganu",
  "--subtitle-shadow-blur": "Cień sloganu (rozmycie)",
  "--logo-size": "Rozmiar logo",
  "--page-title-size": "Wielkość tytułu strony",
  "--page-title-shadow": "Cień tytułu strony",
  "--page-title-shadow-blur": "Cień tytułu strony (rozmycie)",
  "--page-title-color": "Kolor tytułu strony",
  "--section-title-color": "Kolor tytułów sekcji",
  "--section-title-size": "Wielkość tytułów sekcji",
  "--section-title-shadow": "Cień tytułów sekcji",
  "--section-title-shadow-blur": "Cień tytułów sekcji (rozmycie)",
  "--sidebar-panel-rgb": "Kolor tła menu",
  "--sidebar-panel-alpha": "Krycie menu",
  "--sidebar-width": "Szerokość menu",
  "--sidebar-toggle-color": "Kolor ikon menu (przyciski menu i ☰)",
  "--sidebar-toggle-size": "Wielkość ikon menu (przyciski menu i ☰)",
  "--lolli-glass": "Menu: glass paska z nazwą",
  "--lolli-blur": "Menu: blur paska z nazwą",
  "--lolli-text": "Menu: kolor napisów",
  "--lolli-hover": "Menu: po najechaniu",
  "--lolli-active-bg": "Aktywna pozycja: tło",
  "--lolli-active-icon": "Aktywna pozycja: ikona",
  "--input-text": "Kolor tekstu w polach",
  "--font-menu": "Czcionka menu",
  "--font-card": "Czcionka kafelków",
  "--font-description": "Czcionka opisów",
  "--tile-panel-rgb": "Kolor kafelków",
  "--tile-panel-alpha": "Krycie kafelków",
  "--tile-height": "Wysokość kafelków",
  "--admin-panel-rgb": "Kolor kart statusu",
  "--admin-panel-alpha": "Krycie kart statusu",
  "--border-alpha": "Obramowanie kart",
  "--line": "Kolor linii i ramek (z koloru tekstu)",
  "--card-radius": "Zaokrąglenie kart",
  "--card-gap": "Odstęp kart",
  "--glass-blur": "Rozmycie szkła",
  "--glass-saturation": "Nasycenie szkła",
  "--modal-bg-rgb": "Kolor okien",
  "--modal-alpha": "Krycie okien",
  "--modal-glass-blur": "Rozmycie okien",
  "--modal-radius": "Zaokrąglenie okien",
  "--modal-backdrop-alpha": "Przyciemnienie pod oknem",
  "--modal-backdrop-blur": "Rozmycie pod oknem"
};

function customCssPath(mode) {
  return path.join(CONFIG_DIR, `custom-${mode}.css`);
}

function isSafeCssValue(name, value) {
  if (!value || value.length > 300) return false;
  if (/[;{}<>\\]/.test(value)) return false;
  if (/url\(/i.test(value)) {
    if (name !== "--background-image") return false;
    return /^url\("(\/uploads\/[\w.-]+(\?v=\d+)?|\.?\/images\/background\.jpg)"\)$/.test(value);
  }
  return true;
}

function buildCustomCss(mode, vars) {
  const lines = Object.keys(CUSTOM_CSS_VARS)
    .filter((name) => vars[name] != null)
    .map((name) => `  ${name}: ${vars[name]}; /* ${CUSTOM_CSS_VARS[name]} */`);
  const scheme = mode === "d" ? "  color-scheme: light;\n" : "  color-scheme: dark;\n";
  return `/* IF-startpage — wygląd strony, tryb: ${CUSTOM_MODES[mode].toUpperCase()} (custom-${mode}.css)
   Ten plik zapisuje edytor wyglądu (🎨). Możesz go też poprawić ręcznie —
   ale kolejny zapis z edytora nadpisze cały plik.
   Wygląd startowy jest w styles.css; tu są tylko zmiany. Usuń plik,
   żeby wrócić do wyglądu startowego tego trybu. */

html[data-mode="${mode}"] body {
${scheme}${lines.join("\n")}
}
`;
}

// Odczyt zmiennych z pliku (także poprawionego ręcznie) — tylko znane i bezpieczne.
function parseCustomCss(text) {
  const vars = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match;
  while ((match = re.exec(String(text || "")))) {
    const name = match[1].toLowerCase();
    const value = match[2].trim();
    if (CUSTOM_CSS_VARS[name] && isSafeCssValue(name, value)) vars[name] = value;
  }
  return vars;
}

// ─── Rdzeń tłumaczeń (plan „Język”, Etap 1) ──────────────────────────────────
// Język bazowy: angielski, wbudowany w kod strony (www/langs/en.json), nie do nadpisania.
// Tłumaczenia dostarczone ze stroną: www/langs/<kod>.json (np. pl.json).
// Tłumaczenia użytkownika: CONFIG_DIR/langs/<kod>.json — w danych strony, aktualizacja ich nie rusza.
// Wybór języka (jeden dla całej strony): CONFIG_DIR/language.json.
// Brak frazy w tłumaczeniu → napis angielski (robi to www/i18n.js).
const LANG_BASE = "en";
const LANG_DEFAULTS_DIR = path.join(WWW_DIR, "langs");
const LANG_USER_DIR = path.join(CONFIG_DIR, "langs");
const LANG_CHOICE_FILE = path.join(CONFIG_DIR, "language.json");
const LANG_CODE_RE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;

function readJsonOrEmpty(filename) {
  try {
    if (!fs.existsSync(filename)) return {};
    const data = JSON.parse(fs.readFileSync(filename, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch (error) {
    console.error(`Język: nie da się odczytać ${filename}:`, error.message);
    return {};
  }
}

// Napisy modułów (plan „Język”, Etap 5): każdy moduł przynosi własne pliki języka w swoim folderze,
// www/mods/<moduł>/langs/<kod>.json — płaski plik jednej sekcji: napisy i opis miejsca `_desc`
// (np. www/mods/ports/langs/en.json). Strona dokłada je do grupy `mods` pod nazwą folderu modułu,
// więc moduł nie nadpisze napisów strony ani innego modułu. Angielski bazowy = en.json strony
// + en.json modułów; tłumaczenia użytkownika zostają w jednym pliku języka (część `mods`).
const LANG_MODS_DIR = path.join(WWW_DIR, "mods");
const LANG_MODULE_RE = /^[a-z][a-z0-9_]*$/;

function moduleLanguageSections(code) {
  // Napisy modułów wbudowanych (www/mods/<moduł>/langs/) i zainstalowanych (config/installed-mods/<moduł>/langs/).
  const out = {};
  for (const base of [LANG_MODS_DIR, INSTALLED_MODS_DIR]) {
    let dirs = [];
    try {
      dirs = fs.readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const dir of dirs) {
      if (!dir.isDirectory() || !LANG_MODULE_RE.test(dir.name) || out[dir.name]) continue;
      const file = path.join(base, dir.name, "langs", `${code}.json`);
      if (!fs.existsSync(file)) continue;
      const section = {};
      for (const [name, text] of Object.entries(readJsonOrEmpty(file))) {
        if (typeof text === "string") section[name] = text;   // napisy i _desc; zagnieżdżenia i _meta pomijane
      }
      if (Object.keys(section).length) out[dir.name] = section;
    }
  }
  return out;
}

// Warstwa języka z kodu: plik strony www/langs/<kod>.json razem z plikami modułów.
function languageLayer(code) {
  const layer = readJsonOrEmpty(path.join(LANG_DEFAULTS_DIR, `${code}.json`));
  const mods = moduleLanguageSections(code);
  if (Object.keys(mods).length) {
    const own = layer.mods && typeof layer.mods === "object" && !Array.isArray(layer.mods) ? layer.mods : {};
    layer.mods = { ...own, ...mods };
  }
  return layer;
}

// Wybór języka zapisywany raz, przy pierwszym uruchomieniu wersji z tłumaczeniami
// (Darek, 10.11.2026): serwer, który ma już dane strony (services.json), zostaje po polsku;
// nowa instalacja startuje po angielsku. Dzieje się to przy starcie, zanim strona utworzy services.json.
function ensureLanguageChoice() {
  if (fs.existsSync(LANG_CHOICE_FILE)) return;
  const language = fs.existsSync(DATA_FILE) ? "pl" : LANG_BASE;
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(LANG_CHOICE_FILE, JSON.stringify({ language }, null, 2), "utf8");
    console.log(`Język strony ustawiony na „${language}” (pierwsze uruchomienie z tłumaczeniami).`);
  } catch (error) {
    console.error("Język: nie da się zapisać wyboru:", error.message);
  }
}
ensureLanguageChoice();

function currentLanguage() {
  const code = String(readJsonOrEmpty(LANG_CHOICE_FILE).language || "").trim();
  return LANG_CODE_RE.test(code) ? code : LANG_BASE;
}

// Formaty i jednostki (Etap 7) — podawane stronie w /lang.js (stałe wyżej, przy AUTO_LOGOUT_CHOICES).
function dashboardFormats() {
  const settings = loadDashboardSettings();
  return {
    dateFormat: settings.dateFormat || "auto",
    decimal: settings.decimal || "auto",
    temperatureUnit: settings.temperatureUnit || "c",
    timeZone: settings.timeZone || ""
  };
}

// Skrypt z napisami wczytywany przed resztą strony (index.html, Zaplecze) — bez czekania i mignięcia.
app.get("/lang.js", (req, res) => {
  const code = currentLanguage();
  const payload = {
    code,
    formats: dashboardFormats(),
    base: languageLayer(LANG_BASE),
    shipped: code === LANG_BASE ? {} : languageLayer(code),
    user: code === LANG_BASE ? {} : readJsonOrEmpty(path.join(LANG_USER_DIR, `${code}.json`))
  };
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.type("application/javascript");
  // "<" zamieniane, żeby tekst tłumaczenia nie mógł zamknąć znacznika <script>.
  res.send(`window.IF_LANG = ${JSON.stringify(payload).replace(/</g, "\\u003c")};\n`);
});

// Wzór angielski do pobrania (moduł „Tłumacz” → „Pobierz wzór — English”): napisy strony i modułów razem.
app.get("/lang-en.json", (req, res) => {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Content-Disposition", 'attachment; filename="en.json"');
  res.type("application/json");
  res.send(JSON.stringify(languageLayer(LANG_BASE), null, 2) + "\n");
});

// Lista języków do wyboru (Ustawienia ogólne): angielski bazowy, dostarczone ze stroną, własne użytkownika.
// Nazwa języka z `_meta.name` pliku (w tym języku, np. „Polski”), inaczej kod.
function languageFiles(dir) {
  try {
    return fs.readdirSync(dir)
      .filter((file) => file.endsWith(".json"))
      .map((file) => file.slice(0, -5))
      .filter((code) => LANG_CODE_RE.test(code));
  } catch {
    return [];
  }
}

function availableLanguages() {
  const list = new Map();
  const add = (code, file, kind) => {
    const name = String(readJsonOrEmpty(file)?._meta?.name || "").trim();
    const known = list.get(code);
    if (known) {
      if (!known.name && name) known.name = name;
      known.user = known.user || kind === "user";
      return;
    }
    list.set(code, { code, name: name || code, base: code === LANG_BASE, shipped: kind === "shipped", user: kind === "user" });
  };
  add(LANG_BASE, path.join(LANG_DEFAULTS_DIR, `${LANG_BASE}.json`), "base");
  languageFiles(LANG_DEFAULTS_DIR).forEach((code) => add(code, path.join(LANG_DEFAULTS_DIR, `${code}.json`), "shipped"));
  languageFiles(LANG_USER_DIR).forEach((code) => add(code, path.join(LANG_USER_DIR, `${code}.json`), "user"));
  return [...list.values()];
}

app.get("/api/languages", requirePin, (req, res) => {
  res.json({ ok: true, current: currentLanguage(), languages: availableLanguages() });
});

// Treść jednego języka dla modułu „Tłumacz”: dostarczona ze stroną i własna użytkownika (osobno).
app.get("/api/languages/:code", requirePin, (req, res) => {
  const code = String(req.params.code || "");
  if (!availableLanguages().some((lang) => lang.code === code)) {
    return apiError(res, 404, "language_unknown", `Nie ma takiego języka: ${code || "—"}.`, { code: code || "—" });
  }
  res.json({
    ok: true,
    code,
    shipped: code === LANG_BASE ? {} : languageLayer(code),
    user: code === LANG_BASE ? {} : readJsonOrEmpty(path.join(LANG_USER_DIR, `${code}.json`))
  });
});

// Zapis tłumaczeń z edytora (moduł „Tłumacz”) do CONFIG_DIR/langs/<kod>.json — dane strony, aktualizacja
// ich nie rusza. Przychodzą tylko zmiany: { changes: { "grupa.sekcja.nazwa": "tekst" | null } }.
// Pusty tekst albo null usuwa własne tłumaczenie (wraca tłumaczenie dostarczone, a bez niego angielski);
// tekst taki sam jak dostarczony też nie jest zapisywany. Dozwolone tylko etykiety z angielskiego
// pliku bazowego oraz formy liczby mnogiej napisów, które mają ją w angielskim (np. _few, _many po polsku).
const PLURAL_FORMS = ["zero", "one", "two", "few", "many", "other"];

function languageKeyAllowed(base, key) {
  const match = /^([a-z]+)\.([a-z0-9_]+)\.([a-z0-9_]+)$/.exec(key);
  if (!match || match[2].startsWith("_") || match[3].startsWith("_")) return false;
  const section = base?.[match[1]]?.[match[2]];
  if (!section || typeof section !== "object") return false;
  if (typeof section[match[3]] === "string") return true;
  const plural = /^(.+)_(zero|one|two|few|many|other)$/.exec(match[3]);
  return Boolean(plural && typeof section[`${plural[1]}_other`] === "string");
}

app.put("/api/languages/:code", requirePin, (req, res) => {
  const code = String(req.params.code || "");
  if (code === LANG_BASE) {
    return apiError(res, 400, "language_base_locked", "Angielski jest językiem bazowym — nie można go zmieniać.");
  }
  if (!availableLanguages().some((lang) => lang.code === code)) {
    return apiError(res, 404, "language_unknown", `Nie ma takiego języka: ${code || "—"}.`, { code: code || "—" });
  }
  const changes = req.body?.changes;
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    return apiError(res, 400, "language_no_changes", "Brak zmian do zapisania.");
  }
  const base = languageLayer(LANG_BASE);
  const shipped = languageLayer(code);
  const file = path.join(LANG_USER_DIR, `${code}.json`);
  const user = readJsonOrEmpty(file);
  let saved = 0;
  for (const [key, value] of Object.entries(changes)) {
    if (!languageKeyAllowed(base, key)) {
      return apiError(res, 400, "language_bad_key", `Nieznany napis: ${key}.`, { key });
    }
    // Bez obcinania spacji: niektóre napisy zaczynają się nią celowo (np. „ | Przykłady…”).
    const text = typeof value === "string" && value.trim() ? value : "";
    if (text.length > 4000) {
      return apiError(res, 400, "language_text_too_long", `Za długi tekst: ${key}.`, { key });
    }
    const [group, section, name] = key.split(".");
    const shippedText = shipped?.[group]?.[section]?.[name];
    if (!text || text === shippedText) {
      if (user?.[group]?.[section]) delete user[group][section][name];
    } else {
      user[group] ||= {};
      user[group][section] ||= {};
      user[group][section][name] = text;
    }
    saved++;
  }
  // Puste sekcje i grupy nie zostają w pliku.
  for (const group of Object.keys(user)) {
    if (group.startsWith("_") || !user[group] || typeof user[group] !== "object") continue;
    for (const section of Object.keys(user[group])) {
      if (user[group][section] && typeof user[group][section] === "object" && !Object.keys(user[group][section]).length) delete user[group][section];
    }
    if (!Object.keys(user[group]).length) delete user[group];
  }
  user._meta = { ...(user._meta || {}), code, name: user._meta?.name || shipped?._meta?.name || code };
  try {
    fs.mkdirSync(LANG_USER_DIR, { recursive: true });
    const hasTexts = Object.keys(user).some((key) => !key.startsWith("_"));
    // Język dostarczony ze stroną bez żadnej Twojej zmiany — pusty plik zmian nie jest potrzebny.
    if (!hasTexts && Object.keys(shipped).length) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      return res.json({ ok: true, code, saved, user: {} });
    }
    fs.writeFileSync(file, JSON.stringify(user, null, 2) + "\n", "utf8");
  } catch (error) {
    console.error("Język: nie da się zapisać tłumaczenia:", error.message);
    return apiError(res, 500, "language_save_failed", "Nie udało się zapisać tłumaczenia.");
  }
  res.json({ ok: true, code, saved, user });
});

// Nowy język (moduł „Tłumacz”): pusty plik CONFIG_DIR/langs/<kod>.json z nazwą — napisy dopisuje edytor
// albo wgrany plik. Kod: 2–3 małe litery, opcjonalnie odmiana (np. de, pt-BR).
app.post("/api/languages", requirePin, (req, res) => {
  const code = String(req.body?.code || "").trim();
  const name = normalizeText(req.body?.name).slice(0, 60);
  if (!LANG_CODE_RE.test(code)) {
    return apiError(res, 400, "language_bad_code", "Kod języka: 2–3 małe litery, np. de albo pt-BR.");
  }
  if (!name) return apiError(res, 400, "language_no_name", "Wpisz nazwę języka.");
  if (availableLanguages().some((lang) => lang.code === code)) {
    return apiError(res, 400, "language_exists", `Język ${code} już jest.`, { code });
  }
  try {
    fs.mkdirSync(LANG_USER_DIR, { recursive: true });
    fs.writeFileSync(path.join(LANG_USER_DIR, `${code}.json`), JSON.stringify({ _meta: { code, name } }, null, 2) + "\n", "utf8");
  } catch (error) {
    console.error("Język: nie da się utworzyć pliku:", error.message);
    return apiError(res, 500, "language_save_failed", "Nie udało się zapisać tłumaczenia.");
  }
  res.json({ ok: true, code });
});

// Wgranie pliku języka (np. przetłumaczonego poza stroną wzoru en.json). Kod i nazwa z `_meta`
// pliku albo z formularza. Brane są tylko znane napisy (jak w edytorze); reszta pomijana i liczona.
// Plik zastępuje własne tłumaczenie tego języka; przy języku dostarczonym ze stroną zostają tylko
// napisy różne od dostarczonych.
app.post("/api/languages/import", requirePin, (req, res) => {
  const content = req.body?.content;
  if (!content || typeof content !== "object" || Array.isArray(content)) {
    return apiError(res, 400, "language_bad_file", "To nie jest plik języka (JSON z grupami page, admin, mods).");
  }
  const code = String(req.body?.code || content._meta?.code || "").trim();
  if (!LANG_CODE_RE.test(code)) {
    return apiError(res, 400, "language_bad_code", "Kod języka: 2–3 małe litery, np. de albo pt-BR.");
  }
  if (code === LANG_BASE) {
    return apiError(res, 400, "language_base_locked", "Angielski jest językiem bazowym — nie można go zmieniać.");
  }
  const base = languageLayer(LANG_BASE);
  const shipped = languageLayer(code);
  const user = {};
  let imported = 0;
  let skipped = 0;
  let untranslated = 0;   // tekst taki sam jak angielski (np. nieprzetłumaczony wiersz wzoru) — strona i tak pokaże angielski
  for (const [group, sections] of Object.entries(content)) {
    if (group.startsWith("_") || !sections || typeof sections !== "object") continue;
    for (const [section, entries] of Object.entries(sections)) {
      if (section.startsWith("_") || !entries || typeof entries !== "object") continue;
      for (const [name, value] of Object.entries(entries)) {
        if (name.startsWith("_")) continue;
        const key = `${group}.${section}.${name}`;
        const text = typeof value === "string" && value.trim() ? value : "";
        if (!languageKeyAllowed(base, key) || !text || text.length > 4000) { skipped++; continue; }
        if (text === shipped?.[group]?.[section]?.[name]) continue;
        if (text === base?.[group]?.[section]?.[name]) { untranslated++; continue; }
        user[group] ||= {};
        user[group][section] ||= {};
        user[group][section][name] = text;
        imported++;
      }
    }
  }
  const name = normalizeText(req.body?.name || content._meta?.name).slice(0, 60) || shipped?._meta?.name || code;
  user._meta = { code, name };
  try {
    fs.mkdirSync(LANG_USER_DIR, { recursive: true });
    const file = path.join(LANG_USER_DIR, `${code}.json`);
    if (fs.existsSync(file)) moveLanguageToDeleted(code);   // poprzednia wersja nie przepada
    fs.writeFileSync(file, JSON.stringify(user, null, 2) + "\n", "utf8");
  } catch (error) {
    console.error("Język: nie da się zapisać wgranego pliku:", error.message);
    return apiError(res, 500, "language_save_failed", "Nie udało się zapisać tłumaczenia.");
  }
  res.json({ ok: true, code, imported, skipped, untranslated });
});

function moveLanguageToDeleted(code) {
  const trash = path.join(LANG_USER_DIR, "deleted");
  fs.mkdirSync(trash, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  fs.renameSync(path.join(LANG_USER_DIR, `${code}.json`), path.join(trash, `${code}-${stamp}.json`));
}

// Usunięcie własnego tłumaczenia: plik nie znika, tylko trafia do CONFIG_DIR/langs/deleted/
// (z datą w nazwie). Przy języku dostarczonym ze stroną usuwa tylko Twoje zmiany.
// Usunięty wybrany język bez wersji dostarczonej → strona wraca do angielskiego.
app.delete("/api/languages/:code", requirePin, (req, res) => {
  const code = String(req.params.code || "");
  const file = path.join(LANG_USER_DIR, `${code}.json`);
  if (!LANG_CODE_RE.test(code) || code === LANG_BASE || !fs.existsSync(file)) {
    return apiError(res, 404, "language_nothing_to_delete", "Ten język nie ma własnego tłumaczenia do usunięcia.");
  }
  try {
    moveLanguageToDeleted(code);
    if (currentLanguage() === code && !fs.existsSync(path.join(LANG_DEFAULTS_DIR, `${code}.json`))) {
      fs.writeFileSync(LANG_CHOICE_FILE, JSON.stringify({ language: LANG_BASE }, null, 2), "utf8");
    }
  } catch (error) {
    console.error("Język: nie da się usunąć tłumaczenia:", error.message);
    return apiError(res, 500, "language_delete_failed", "Nie udało się usunąć tłumaczenia.");
  }
  res.json({ ok: true, code, current: currentLanguage() });
});

app.put("/api/language", requirePin, (req, res) => {
  const code = String(req.body?.code || "").trim();
  if (!availableLanguages().some((lang) => lang.code === code)) {
    return apiError(res, 400, "language_unknown", `Nie ma takiego języka: ${code || "—"}.`, { code: code || "—" });
  }
  try {
    fs.writeFileSync(LANG_CHOICE_FILE, JSON.stringify({ language: code }, null, 2), "utf8");
  } catch (error) {
    console.error("Język: nie da się zapisać wyboru:", error.message);
    return apiError(res, 500, "language_save_failed", "Nie udało się zapisać wyboru języka.");
  }
  res.json({ ok: true, current: code });
});

// Wybrany wygląd strony. Brak wyboru (także instalacja sprzed palet): Graphite / Amber (Darek 7.12.2026).
function currentAppearance() {
  const chosen = loadDashboardSettings().appearance;
  return APPEARANCES.includes(chosen) ? chosen : PALETTES[0];
}

// Odkłada własny wygląd (pliki trybów strony, stary theme.json, wygląd Zaplecza) do kopii
// config/wyglad-kopie/<data>-<powód>/ — niczego nie kasuje. Zwraca folder kopii albo null.
function archiveOwnLook(reason) {
  const files = [customCssPath("d"), customCssPath("n"), THEME_FILE, ADMIN_THEME_FILE].filter((file) => fs.existsSync(file));
  if (!files.length) return null;
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  let dir = path.join(CONFIG_DIR, "wyglad-kopie", `${stamp}-${reason}`);
  for (let n = 2; fs.existsSync(dir); n += 1) dir = path.join(CONFIG_DIR, "wyglad-kopie", `${stamp}-${reason}-${n}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const file of files) fs.renameSync(file, path.join(dir, path.basename(file)));
  return dir;
}

// Obraz tła z ustawień — doklejany na końcu pliku trybu, więc ważniejszy od palety i od edytora 🎨.
function siteBackgroundCss(mode) {
  const bg = { ...SITE_BACKGROUND_DEFAULTS, ...(loadDashboardSettings().background?.[mode] || {}) };
  const url = bg.image === "default" ? "/images/background.jpg" : bg.image === "custom" ? bg.url : "";
  const vars = url
    ? `--background-image: url("${url}"); --background-image-opacity: ${bg.opacity / 100}; --background-image-blur: ${bg.blur}px; --background-image-dim: ${bg.dim / 100};`
    : "--background-image: none; --background-image-opacity: 0; --background-image-blur: 0px; --background-image-dim: 0;";
  return `\n/* Obraz tła — Ustawienia ogólne → Wygląd strony */\nhtml[data-mode="${mode}"] body { ${vars} }\n`;
}

function paletteFile(name) {
  const appearance = currentAppearance();
  return PALETTES.includes(appearance) ? path.join(WWW_DIR, "palettes", appearance, name) : null;
}

// Pliki CSS trybów: przy palecie — plik palety; przy „Własny” — wersja użytkownika z CONFIG_DIR, inaczej domyślna.
// „Narzędzia” w menu Zaplecza. Plik laboratorium.json w CONFIG_DIR, np. {"narzedziaAdres": "http://serwer.lan/narzedzia"},
// wskazuje inne miejsce; bez niego otwiera się strona wbudowana.
app.get("/api/lab", (req, res) => {
  let adres = "";
  try { adres = String(JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, "laboratorium.json"), "utf8")).narzedziaAdres || ""); } catch {}
  res.json({ narzedziaAdres: /^https?:\/\//.test(adres) ? adres : "/narzedzia/" });
});

app.get("/custom/:file", (req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  res.type("text/css");
  if (req.params.file === "palette-admin.css") {
    // Przy „Własny” podstawą Zaplecza jest Graphite / Amber; „Wygląd Zaplecza” nakłada się na nią.
    const adminFile = paletteFile("admin.css") || path.join(WWW_DIR, "palettes", PALETTES[0], "admin.css");
    return res.send(fs.existsSync(adminFile) ? fs.readFileSync(adminFile, "utf8") : "");
  }
  const match = /^custom-(d|n)\.css$/.exec(req.params.file);
  if (!match) return res.status(404).end();
  const mode = match[1];
  const palette = paletteFile(`custom-${mode}.css`);
  const userFile = customCssPath(mode);
  const defaultFile = path.join(CUSTOM_DEFAULTS_DIR, `custom-${mode}.css`);
  const source = [palette, userFile, defaultFile].find((file) => file && fs.existsSync(file));
  res.send((source ? fs.readFileSync(source, "utf8") : "") + siteBackgroundCss(mode));
});

// „Wyzeruj własny” (kafel Wygląd strony): własny wygląd do kopii, „Własny” wraca do Graphite / Amber.
app.post("/api/dashboard/appearance/reset-custom", requirePin, (req, res) => {
  const dir = archiveOwnLook("wyzeruj-wlasny");
  res.json({ success: true, archived: dir ? path.relative(CONFIG_DIR, dir) : null });
});

// Czy użytkownik ma już własne pliki trybów (strona używa tego do zgodności ze starym theme.json).
app.get("/api/dashboard/custom-css", (req, res) => {
  res.json({
    d: fs.existsSync(customCssPath("d")),
    n: fs.existsSync(customCssPath("n")),
    legacyTheme: currentAppearance() === "custom" && fs.existsSync(THEME_FILE)
  });
});

app.put("/api/dashboard/custom-css", requirePin, (req, res) => {
  const mode = req.body?.mode;
  if (!CUSTOM_MODES[mode]) {
    return apiError(res, 400, "mode_unknown", "Nieznany tryb (dozwolone: d, n).");
  }

  if (req.body?.reset) {
    if (fs.existsSync(customCssPath(mode))) fs.unlinkSync(customCssPath(mode));
    return res.json({ success: true, mode, reset: true });
  }

  const input = req.body?.vars && typeof req.body.vars === "object" ? req.body.vars : {};
  const vars = {};
  for (const [name, raw] of Object.entries(input)) {
    const value = normalizeText(raw);
    if (CUSTOM_CSS_VARS[name] && isSafeCssValue(name, value)) vars[name] = value;
  }

  const backgroundData = normalizeText(req.body?.backgroundData);
  try {
    if (backgroundData) {
      const url = saveUploadedImage(backgroundData, `background-custom-${mode}`, "Niepoprawny format obrazu tła.");
      vars["--background-image"] = `url("${url}")`;
    }
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  ensureConfigDir(customCssPath(mode));
  fs.writeFileSync(customCssPath(mode), buildCustomCss(mode, vars), "utf8");

  // Stary zapis wyglądu (theme.json) przestaje być potrzebny po pierwszym zapisie trybu noc.
  if (mode === "n" && fs.existsSync(THEME_FILE)) {
    fs.renameSync(THEME_FILE, `${THEME_FILE}.old`);
  }

  res.json({ success: true, mode, vars });
});

// Klucze motywu Zaplecza, które przyjmujemy (zgodne z tab-admin-theme.js).
const ADMIN_THEME_KEYS = [
  "accent", "accentAlt", "inputText", "surfaceColor", "bg", "fontMenu", "fontCard", "fontDescription",
  "cardRadius", "cardGap", "panelColor", "panelAlpha", "glassBlur",
  "sidebarColor", "sidebarAlpha", "menuTextColor", "sidebarWidth",
  "menuBtnBg", "menuBtnText", "menuBtnActiveBg", "menuBtnActiveText", "menuBtnHoverBg", "menuBtnHoverText",
  "btnRadius", "btnBorderWidth", "btnBorderColor", "btnGlow", "btnGlowColor", "btnDangerGlowColor",
  "btnNormalBg", "btnNormalText", "btnNormalHoverBg", "btnNormalHoverText",
  "btnDangerBg", "btnDangerText", "btnDangerHoverBg", "btnDangerHoverText",
  "backgroundImage", "backgroundDim", "backgroundBlur", "backgroundOpacity", "backgroundUrl"
];

function sanitizeAdminTheme(input) {
  let source = input && typeof input === "object" ? input : {};
  if (source.themeSettings && typeof source.themeSettings === "object") source = source.themeSettings;
  if (source.theme && typeof source.theme === "object") source = source.theme;

  const output = {};
  for (const key of ADMIN_THEME_KEYS) {
    const value = normalizeText(source[key]);
    if (!value || value.length > 300) continue;
    // Do CSS nie wpuszczamy znaków, które pozwalałyby wyjść poza wartość.
    if (/[;{}<>"]/.test(value)) continue;
    if (key === "backgroundUrl" && !/^\/(uploads|images)\/[\w.-]+(\?v=\d+)?$/.test(value)) continue;
    output[key] = value;
  }
  return output;
}

// Wygląd Zaplecza osobno dla trybu dzień (d) i noc (n): { themes: { d: {...}, n: {...} } }.
// Stary zapis { theme: {...} } (sprzed trybów) to wygląd nocny.
function adminThemeMode(value) {
  return value === "d" ? "d" : "n";
}

function loadAdminThemes() {
  ensureConfigDir(ADMIN_THEME_FILE);
  if (!fs.existsSync(ADMIN_THEME_FILE)) return { d: {}, n: {} };
  try {
    const data = JSON.parse(fs.readFileSync(ADMIN_THEME_FILE, "utf8"));
    if (data && data.themes && typeof data.themes === "object") {
      return { d: sanitizeAdminTheme(data.themes.d), n: sanitizeAdminTheme(data.themes.n) };
    }
    return { d: {}, n: sanitizeAdminTheme(data) };
  } catch (error) {
    return { d: {}, n: {} };
  }
}

function saveAdminTheme(mode, theme) {
  const themes = loadAdminThemes();
  themes[adminThemeMode(mode)] = theme;
  ensureConfigDir(ADMIN_THEME_FILE);
  fs.writeFileSync(ADMIN_THEME_FILE, JSON.stringify({ themes }, null, 2), "utf8");
}

app.get("/api/admin/theme", (req, res) => {
  // Przy palecie Zaplecze bierze kolory z pliku palety; własny wygląd czeka na powrót do „Własny”.
  const themes = currentAppearance() === "custom" ? loadAdminThemes() : { d: {}, n: {} };
  res.json({ themes, theme: themes[adminThemeMode(req.query.mode)] });
});

app.put("/api/admin/theme", (req, res) => {
  if (!hasValidPin(req)) {
    return apiError(res, 403, "pin_invalid", "Niepoprawny PIN");
  }
  const mode = adminThemeMode(req.body?.mode);
  if (req.body?.reset) {
    saveAdminTheme(mode, {});
    return res.json({ success: true, mode, theme: {} });
  }

  const theme = sanitizeAdminTheme(req.body?.themeSettings || req.body?.theme || {});
  const backgroundData = normalizeText(req.body?.backgroundData);
  try {
    if (backgroundData) {
      theme.backgroundImage = "custom";
      theme.backgroundUrl = saveAdminBackground(backgroundData);
    }
  } catch (error) {
    return apiError(res, 400, "bg_bad_format", error.message);
  }
  saveAdminTheme(mode, theme);
  res.json({ success: true, mode, theme });
});

// --- Dane modułów (ctx.load / ctx.save w module.js, fetch w stronie modułu) — Darek 9.12.2026 ---
// Odczyt bez PIN-u (np. Kiosk na tablecie), zapis z PIN-em Zaplecza. Zapisany obiekt jest danymi samego modułu.
function moduleDataFile(id) {
  return path.join(MODS_DATA_DIR, id, "data.json");
}

// Jednorazowo: ustawienia Kiosku sprzed odpięcia (config/kiosk.json) do danych modułu — stary plik zostaje.
(function migrateLegacyKioskData() {
  try {
    const target = moduleDataFile("kiosk");
    if (!fs.existsSync(LEGACY_KIOSK_FILE) || fs.existsSync(target)) return;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(LEGACY_KIOSK_FILE, target);
  } catch (error) {
    console.error("Kiosk data migration error:", error);
  }
})();

app.get("/api/mods/:id/data", (req, res) => {
  if (!MODULE_ID_RE.test(req.params.id)) return apiError(res, 400, "module_bad_id", "Niepoprawna nazwa modułu.");
  res.set("Cache-Control", "no-store").json(readJsonFile(moduleDataFile(req.params.id)) || {});
});

app.put("/api/mods/:id/data", requirePin, (req, res) => {
  if (!MODULE_ID_RE.test(req.params.id)) return apiError(res, 400, "module_bad_id", "Niepoprawna nazwa modułu.");
  const data = req.body;
  if (!data || typeof data !== "object" || Array.isArray(data)) return apiError(res, 400, "module_bad_data", "Dane modułu muszą być obiektem.");
  const text = JSON.stringify(data, null, 2);
  if (text.length > 1024 * 1024) return apiError(res, 413, "module_data_too_big", "Dane modułu są za duże (najwyżej 1 MB).");
  const file = moduleDataFile(req.params.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
  res.json({ success: true });
});

// --- Schowek na hasło modułu i stan zadania serwera (Darek 13.12.2026) ---
// Hasło albo klucz wpisany w module: config/mods/<moduł>/secret.json, prawa 600. Nigdy nie wraca do przeglądarki —
// strona mówi tylko, czy jest zapisany. Używa go zadanie serwera danego modułu; swój wynik zostawia w status.json.
const MODULE_SECRET_MAX = 4096;

function moduleOwnFile(id, name) {
  return path.join(MODS_DATA_DIR, id, name);
}

// Właściciel jak folder config — zadanie serwera działa na koncie użytkownika, a kontener jako root.
function giveToConfigOwner(target) {
  try {
    const { uid, gid } = fs.statSync(CONFIG_DIR);
    fs.chownSync(target, uid, gid);
  } catch {}
}

function installedModuleOr404(req, res, next) {
  const id = req.params.id;
  if (!MODULE_ID_RE.test(id) || !installedModuleInfo(id)) return apiError(res, 404, "module_not_installed", "Nie ma takiego zainstalowanego modułu.");
  next();
}

// Moduł może mieć kilka haseł — każde pod swoją nazwą (np. osobny klucz dla każdej strony WordPress).
function moduleSecrets(id) {
  const values = readJsonFile(moduleOwnFile(id, "secret.json"))?.values;
  return values && typeof values === "object" && !Array.isArray(values) ? values : {};
}

function saveModuleSecrets(id, values) {
  const file = moduleOwnFile(id, "secret.json");
  if (!Object.keys(values).length) return fs.rmSync(file, { force: true });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  giveToConfigOwner(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, JSON.stringify({ values }), { encoding: "utf8", mode: 0o600 });
  giveToConfigOwner(tmp);
  fs.renameSync(tmp, file);
}

app.get("/api/mods/:id/secret", requirePin, installedModuleOr404, (req, res) => {
  const names = Object.fromEntries(Object.entries(moduleSecrets(req.params.id)).map(([name, saved]) => [name, Number(saved?.savedAt) || null]));
  res.set("Cache-Control", "no-store").json({ names });
});

app.put("/api/mods/:id/secret/:name", requirePin, installedModuleOr404, (req, res) => {
  const value = req.body?.value;
  const name = req.params.name;
  const values = moduleSecrets(req.params.id);
  if (!MODULE_ID_RE.test(name) || name.length > 40 || typeof value !== "string" || !value.trim() || value.length > MODULE_SECRET_MAX
    || (!Object.hasOwn(values, name) && Object.keys(values).length >= 20)) {
    return apiError(res, 400, "module_bad_secret", "Niepoprawne hasło albo klucz modułu.");
  }
  saveModuleSecrets(req.params.id, { ...values, [name]: { value: value.trim(), savedAt: Date.now() } });
  res.json({ success: true });
});

app.delete("/api/mods/:id/secret/:name", requirePin, installedModuleOr404, (req, res) => {
  const values = Object.fromEntries(Object.entries(moduleSecrets(req.params.id)).filter(([name]) => name !== req.params.name));
  saveModuleSecrets(req.params.id, values);
  res.json({ success: true });
});

app.get("/api/mods/:id/status", requirePin, installedModuleOr404, (req, res) => {
  res.set("Cache-Control", "no-store").json(readJsonFile(moduleOwnFile(req.params.id, "status.json")) || {});
});

// ─── Instalator Modułów (Darek 9.12.2026) ─────────────────────────────────────────
// Paczka = ZIP z jednym folderem modułu. Instalator sprawdza tylko foldery i pliki główne (lista kontrolna);
// braki i rzeczy spoza listy nie przechodzą. Kod modułu działa w przeglądarce — serwer go nie uruchamia.
const MODULE_FOLDERS = ["langs", "assets", "images", "icons", "pages", "css", "js", "fonts", "sounds", "data", "docs", "vendor", "custom"];
const MODULE_MAIN_REQUIRED = ["install.txt", "module.js"];
const MODULE_MAIN_OPTIONAL = ["module.html", "module.css", "AGENTS.md"];
const MODULE_INFO_REQUIRED = ["name", "description", "version", "icon", "author", "license", "requires_startpage"];
const MODULE_MAX_FILES = 3000;
const MODULE_MAX_BYTES = 100 * 1024 * 1024;
const MODULE_MAX_ZIP_BYTES = 50 * 1024 * 1024;
const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;

function builtInModuleIds() {
  try {
    return new Set(fs.readdirSync(path.join(WWW_DIR, "mods"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name));
  } catch {
    return new Set();
  }
}

function compareVersions(a, b) {
  const x = VERSION_RE.exec(String(a || "").trim());
  const y = VERSION_RE.exec(String(b || "").trim());
  if (!x || !y) return null;
  for (let i = 1; i <= 3; i += 1) {
    const d = Number(x[i]) - Number(y[i]);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

// Prosty czytnik ZIP (bez dodatkowych bibliotek): zwykłe ZIP-y z Windowsa, macOS, Linuksa i GitHuba (metody 0 i 8).
function readZipEntries(buffer) {
  const minEnd = Math.max(0, buffer.length - 65557);
  let end = -1;
  for (let i = buffer.length - 22; i >= minEnd; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("not_zip");
  const count = buffer.readUInt16LE(end + 10);
  let ptr = buffer.readUInt32LE(end + 16);
  if (count === 0xffff || ptr === 0xffffffff) throw new Error("zip64");
  const entries = [];
  for (let n = 0; n < count; n += 1) {
    if (ptr + 46 > buffer.length || buffer.readUInt32LE(ptr) !== 0x02014b50) throw new Error("not_zip");
    const flags = buffer.readUInt16LE(ptr + 8);
    const method = buffer.readUInt16LE(ptr + 10);
    const compSize = buffer.readUInt32LE(ptr + 20);
    const size = buffer.readUInt32LE(ptr + 24);
    const nameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const external = buffer.readUInt32LE(ptr + 38);
    const local = buffer.readUInt32LE(ptr + 42);
    const name = buffer.slice(ptr + 46, ptr + 46 + nameLen).toString("utf8").replace(/\\/g, "/");
    entries.push({ name, flags, method, compSize, size, local, symlink: ((external >>> 16) & 0o170000) === 0o120000 });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readZipFile(buffer, entry) {
  if (entry.flags & 1) throw new Error("zip_encrypted");
  const at = entry.local;
  if (buffer.readUInt32LE(at) !== 0x04034b50) throw new Error("not_zip");
  const start = at + 30 + buffer.readUInt16LE(at + 26) + buffer.readUInt16LE(at + 28);
  const raw = buffer.slice(start, start + entry.compSize);
  if (entry.method === 0) return raw;
  if (entry.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: MODULE_MAX_BYTES });
  throw new Error("zip_method");
}

// Górne linijki install.txt („pole: wartość”) do linii ze znaków „=”.
function parseInstallTxt(text) {
  const info = {};
  for (const line of String(text || "").replace(/^﻿/, "").split(/\r?\n/)) {
    if (/^\s*={3,}/.test(line)) break;
    const m = /^\s*([a-z_]+)\s*:\s*(.*?)\s*$/i.exec(line);
    if (m) info[m[1].toLowerCase()] = m[2];
  }
  return info;
}

let ownVersionCache = null;
async function ownStartpageVersion() {
  if (ownVersionCache) return ownVersionCache;
  try {
    const { stdout } = await execFileAsync("docker", ["inspect", os.hostname(), "--format", "{{.Config.Image}}"], { timeout: 3000 });
    const tag = stdout.trim().split("/").pop().split(":")[1] || "";
    ownVersionCache = { version: VERSION_RE.test(tag) ? tag.replace(/^v/, "") : null, local: await isLocalImage(stdout.trim()) };
  } catch {
    ownVersionCache = { version: null, local: false };
  }
  return ownVersionCache;
}

function installedModuleInfo(id) {
  const file = path.join(INSTALLED_MODS_DIR, id, "install.txt");
  if (!fs.existsSync(file)) return null;
  const info = parseInstallTxt(fs.readFileSync(file, "utf8"));
  return { id, ...info, hasHtml: fs.existsSync(path.join(INSTALLED_MODS_DIR, id, "module.html")) };
}

function listInstalledModules() {
  let dirs = [];
  try { dirs = fs.readdirSync(INSTALLED_MODS_DIR, { withFileTypes: true }); } catch { return []; }
  return dirs.filter((d) => d.isDirectory() && MODULE_ID_RE.test(d.name)).map((d) => installedModuleInfo(d.name)).filter(Boolean)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

// Sprawdzenie paczki: problemy (kod + wartości, napis po stronie Zaplecza) i stan wobec zainstalowanej wersji.
async function analyzeModulePackage(buffer) {
  const problems = [];
  const add = (code, vars = {}) => problems.push({ code, ...vars });
  let entries;
  try {
    entries = readZipEntries(buffer);
  } catch (error) {
    add(error.message === "zip64" ? "zip_too_big" : "not_zip");
    return { problems };
  }
  const files = new Map();
  const roots = new Set();
  const topDirs = new Set();
  let total = 0;
  for (const entry of entries) {
    const name = entry.name;
    if (!name || name.startsWith("__MACOSX/") || /(^|\/)\.DS_Store$/.test(name)) continue;
    if (name.startsWith("/") || /^[a-zA-Z]:/.test(name) || name.split("/").includes("..")) { add("bad_path", { path: name }); continue; }
    if (entry.symlink) { add("bad_path", { path: name }); continue; }
    const parts = name.split("/").filter(Boolean);
    const isDir = name.endsWith("/");
    roots.add(parts[0]);
    if (parts.length === 1) {
      if (!isDir) add("outside_folder", { path: name });
      continue;
    }
    if (parts.length === 2 && !isDir) {
      if (![...MODULE_MAIN_REQUIRED, ...MODULE_MAIN_OPTIONAL].includes(parts[1])) add("not_allowed", { path: parts[1] });
    } else {
      if (!MODULE_FOLDERS.includes(parts[1])) { add("not_allowed", { path: `${parts[1]}/` }); continue; }
      topDirs.add(parts[1]);
    }
    if (isDir) continue;
    total += entry.size;
    if (files.size >= MODULE_MAX_FILES || total > MODULE_MAX_BYTES) { add("too_big"); break; }
    files.set(parts.slice(1).join("/"), entry);
  }
  // Te same „nie na swoim miejscu” tylko raz.
  const seen = new Set();
  for (let i = problems.length - 1; i >= 0; i -= 1) {
    const key = `${problems[i].code}:${problems[i].path || ""}`;
    if (seen.has(key)) problems.splice(i, 1); else seen.add(key);
  }
  if (roots.size !== 1) {
    add("one_folder");
    return { problems };
  }
  const id = [...roots][0];
  if (!MODULE_ID_RE.test(id)) add("bad_id", { id });
  if (builtInModuleIds().has(id)) add("builtin_id", { id });
  for (const main of MODULE_MAIN_REQUIRED) if (!files.has(main)) add("missing_file", { path: main });
  for (const folder of MODULE_FOLDERS) if (!topDirs.has(folder)) add("missing_folder", { path: `${folder}/` });

  let info = {};
  if (files.has("install.txt")) {
    try {
      info = parseInstallTxt(readZipFile(buffer, files.get("install.txt")).toString("utf8"));
    } catch {
      add("not_zip");
    }
    for (const field of MODULE_INFO_REQUIRED) if (!info[field]) add("missing_field", { field });
    if (info.version && !VERSION_RE.test(info.version)) add("bad_version", { field: "version", value: info.version });
    if (info.requires_startpage && !VERSION_RE.test(info.requires_startpage)) add("bad_version", { field: "requires_startpage", value: info.requires_startpage });
    if ((info.name_native || info.description_native) && !info.native_language) add("missing_field", { field: "native_language" });
  }
  const own = await ownStartpageVersion();
  if (own.version && info.requires_startpage && compareVersions(info.requires_startpage, own.version) > 0) {
    add("needs_newer_startpage", { need: info.requires_startpage, have: own.version });
  }
  let status = "new";
  let installedVersion = null;
  const installed = MODULE_ID_RE.test(id) ? installedModuleInfo(id) : null;
  if (installed) {
    installedVersion = installed.version || null;
    const cmp = compareVersions(info.version, installed.version);
    status = cmp > 0 ? "update" : cmp === 0 ? "same" : cmp < 0 ? "older" : "update";
  }
  return { id, info, problems, status, installedVersion, files, startpageVersion: own.version, tester: own.local };
}

// Paczka z pliku (base64 w JSON) albo z adresu w internecie (np. plik ZIP z wydania na GitHubie).
async function modulePackageFromRequest(req) {
  const url = normalizeText(req.body?.url);
  if (url) {
    if (!/^https?:\/\//i.test(url)) throw Object.assign(new Error("Adres musi zaczynać się od http:// albo https://."), { code: "module_bad_url" });
    let response;
    try {
      response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30000) });
    } catch {
      throw Object.assign(new Error("Nie udało się pobrać paczki z tego adresu."), { code: "module_download_failed" });
    }
    if (!response.ok) throw Object.assign(new Error(`Serwer z paczką odpowiedział: ${response.status}.`), { code: "module_download_failed" });
    if (Number(response.headers.get("content-length") || 0) > MODULE_MAX_ZIP_BYTES) throw Object.assign(new Error("Paczka jest za duża."), { code: "module_too_big" });
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MODULE_MAX_ZIP_BYTES) throw Object.assign(new Error("Paczka jest za duża."), { code: "module_too_big" });
    return buffer;
  }
  const data = normalizeText(req.body?.zip).replace(/^data:[^,]*,/, "");
  if (!data) throw Object.assign(new Error("Wybierz plik ZIP albo podaj adres."), { code: "module_no_package" });
  return Buffer.from(data, "base64");
}

function publicAnalysis(result) {
  const { files, ...rest } = result;
  return rest;
}

app.get("/api/mods/installed", (req, res) => {
  res.set("Cache-Control", "no-store").json({ modules: listInstalledModules() });
});

app.post("/api/mods/check", requirePin, async (req, res) => {
  try {
    const buffer = await modulePackageFromRequest(req);
    res.json(publicAnalysis(await analyzeModulePackage(buffer)));
  } catch (error) {
    apiError(res, 400, error.code || "module_check_failed", error.message);
  }
});

app.post("/api/mods/install", requirePin, async (req, res) => {
  let tmp = "";
  try {
    const buffer = await modulePackageFromRequest(req);
    const result = await analyzeModulePackage(buffer);
    if (result.problems.length) return res.status(400).json({ ...publicAnalysis(result), code: "module_has_problems" });
    if (result.status === "same") return apiError(res, 409, "module_same_version", "Ten moduł jest już zainstalowany.");
    if (result.status === "older") return apiError(res, 409, "module_older_version", "Zainstalowana jest nowsza wersja.");
    const target = path.join(INSTALLED_MODS_DIR, result.id);
    tmp = path.join(INSTALLED_MODS_DIR, `.tmp-${result.id}-${Date.now()}`);
    for (const [rel, entry] of result.files) {
      const dest = path.join(tmp, rel);
      if (!dest.startsWith(tmp + path.sep)) throw new Error("bad_path");
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, readZipFile(buffer, entry));
    }
    for (const folder of MODULE_FOLDERS) fs.mkdirSync(path.join(tmp, folder), { recursive: true });
    // Aktualizacja: stary kod znika, dane modułu (config/mods/<moduł>/) zostają.
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(tmp, target);
    tmp = "";
    res.json({ success: true, id: result.id, status: result.status, info: result.info });
  } catch (error) {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
    apiError(res, 400, error.code || "module_install_failed", error.message || "Instalacja się nie udała.");
  }
});

// Odinstalowanie (Darek 9.12.2026): moduł i jego dane znikają na zawsze — ostrzeżenie pokazuje Zaplecze.
app.delete("/api/mods/installed/:id", requirePin, (req, res) => {
  const id = req.params.id;
  if (!MODULE_ID_RE.test(id) || !installedModuleInfo(id)) return apiError(res, 404, "module_not_installed", "Nie ma takiego zainstalowanego modułu.");
  fs.rmSync(path.join(INSTALLED_MODS_DIR, id), { recursive: true, force: true });
  fs.rmSync(path.join(MODS_DATA_DIR, id), { recursive: true, force: true });
  const settings = loadDashboardSettings();
  for (const key of ["menuModules", "pinModules", "modulesOff", "modalModules", "modulesOrder"]) {
    if (Array.isArray(settings[key])) settings[key] = settings[key].filter((item) => item !== id);
  }
  saveDashboardSettings(settings);
  res.json({ success: true });
});

// ─── Strony ──────────────────────────────────────────────────────────────────

// ─── Ikony Lucide (www/lucide-sprite.svg, ISC) — strony i linki ───
// Nazwa ikony jak na lucide.dev/icons (np. „printer”, „shopping-cart”).
let lucideNames = null;
function lucideIconNames() {
  if (!lucideNames) {
    try {
      const sprite = fs.readFileSync(path.join(WWW_DIR, "lucide-sprite.svg"), "utf8");
      lucideNames = new Set([...sprite.matchAll(/<symbol id="([a-z0-9-]+)"/g)].map((m) => m[1]));
    } catch {
      lucideNames = new Set();
    }
  }
  return lucideNames;
}

// Wygląda jak nazwa ikony Lucide (bez kropki, ukośnika, co najmniej 2 znaki)?
function looksLikeLucideName(value) {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length > 1;
}

function lucideIconError(value) {
  return `Nie ma ikony „${value}” w Lucide. Wyszukaj nazwę na lucide.dev/icons i wpisz ją dokładnie (np. printer, shopping-cart).`;
}

// Plik z folderu ikon o tej nazwie bez końcówki (np. „printables” → „printables.png”):
// najpierw własne (ICONS_DIR), potem wbudowane (www/icons). Nazwa sprawdzona przez
// looksLikeLucideName, więc bez kropek i ukośników.
function iconFileByBaseName(base) {
  for (const dir of [ICONS_DIR, path.join(WWW_DIR, "icons")]) {
    const found = listIconFiles(dir).find((file) => file.toLowerCase().replace(ICON_EXTENSIONS, "") === base);
    if (found) return found;
  }
  return "";
}

// Ikona linku: nazwa Lucide; gdy takiej w Lucide nie ma — plik z folderu ikon o tej nazwie;
// inaczej błąd. Plik, adres i litera przechodzą bez zmian.
function cleanLinkIcon(raw) {
  const icon = normalizeText(raw);
  const lower = icon.toLowerCase();
  if (!looksLikeLucideName(lower)) return { icon };
  if (lucideIconNames().has(lower)) return { icon: lower };
  const file = iconFileByBaseName(lower);
  if (file) return { icon: file };
  return { error: `Nie ma ikony „${lower}” w Lucide ani pliku „${lower}” w folderze ikon. Wpisz nazwę z lucide.dev/icons (np. printer) albo nazwę pliku z końcówką (np. immich.png).` };
}

// Ikona strony: pusta (domyślna) albo nazwa z Lucide.
function cleanPageIcon(raw) {
  const value = normalizeText(raw).toLowerCase().slice(0, 60);
  if (!value) return { icon: "" };
  if (!lucideIconNames().has(value)) return { error: lucideIconError(value) };
  return { icon: value };
}

app.post("/api/services/page", requirePin, (req, res) => {
  const data = loadServices();
  const name = normalizeText(req.body?.name).slice(0, 60);
  if (!name) return apiError(res, 400, "page_name_missing", "Podaj nazwę strony.");
  const pageIcon = cleanPageIcon(req.body?.icon);
  if (pageIcon.error) return res.status(400).json({ error: pageIcon.error });
  const page = { id: createId(), name };
  if (pageIcon.icon) page.icon = pageIcon.icon;
  data.pages.push(page);
  saveServices(data);
  res.json({ success: true, page, pages: data.pages });
});

app.put("/api/services/page/:id", requirePin, (req, res) => {
  const data = loadServices();
  const page = data.pages.find((item) => item.id === req.params.id);
  const name = normalizeText(req.body?.name).slice(0, 60);
  if (!page) return apiError(res, 404, "page_not_found", "Strona nie istnieje.");
  if (!name) return apiError(res, 400, "page_name_missing", "Podaj nazwę strony.");
  if (req.body && Object.prototype.hasOwnProperty.call(req.body, "icon")) {
    const pageIcon = cleanPageIcon(req.body.icon);
    if (pageIcon.error) return res.status(400).json({ error: pageIcon.error });
    if (pageIcon.icon) page.icon = pageIcon.icon;
    else delete page.icon;
  }
  if (req.body && Object.prototype.hasOwnProperty.call(req.body, "gridSize")) {
    if (req.body.gridSize === "s" || req.body.gridSize === "l") page.gridSize = req.body.gridSize;
    else delete page.gridSize;
  }
  page.name = name;
  saveServices(data);
  res.json({ success: true, page, pages: data.pages });
});

// „Wszystkie” (Darek 6.12.2026): jedna wielkość kafelków dla wszystkich stron; sekcje wracają do „jak strona”.
app.put("/api/services/grid-all", requirePin, (req, res) => {
  const size = req.body?.gridSize;
  if (!GRID_SIZES.includes(size)) return apiError(res, 400, "grid_size_invalid", "Nieznana wielkość kafelków.");
  const data = loadServices();
  data.pages.forEach((page) => {
    if (size === "m") delete page.gridSize;
    else page.gridSize = size;
  });
  data.sections.forEach((section) => { delete section.gridSize; });
  saveServices(data);
  res.json({ success: true, pages: data.pages, sections: data.sections });
});

app.put("/api/services/page/:id/move", requirePin, (req, res) => {
  const data = loadServices();
  const index = data.pages.findIndex((item) => item.id === req.params.id);
  const direction = normalizeText(req.body?.direction);
  if (index === -1) return apiError(res, 404, "page_not_found", "Strona nie istnieje.");
  if (!["up", "down"].includes(direction)) return apiError(res, 400, "direction_invalid", "Niepoprawny kierunek");
  const target = direction === "up" ? index - 1 : index + 1;
  // Home zostaje zawsze na górze.
  if (target >= 1 && target < data.pages.length && index >= 1) {
    [data.pages[index], data.pages[target]] = [data.pages[target], data.pages[index]];
    saveServices(data);
  }
  res.json({ success: true, pages: data.pages });
});

// Usunięcie strony nie usuwa kafelków — jej sekcje przechodzą na Home.
app.delete("/api/services/page/:id", requirePin, (req, res) => {
  if (req.params.id === HOME_PAGE_ID) {
    return apiError(res, 400, "page_home_delete", "Strony Home nie można usunąć (można zmienić jej nazwę).");
  }
  const data = loadServices();
  const before = data.pages.length;
  data.pages = data.pages.filter((item) => item.id !== req.params.id);
  if (data.pages.length === before) return apiError(res, 404, "page_not_found", "Strona nie istnieje.");
  let moved = 0;
  data.sections.forEach((section) => {
    if (section.pageId === req.params.id) {
      section.pageId = HOME_PAGE_ID;
      moved += 1;
    }
  });
  saveServices(data);
  res.json({ success: true, pages: data.pages, movedSections: moved });
});

app.post("/api/services/section", requirePin, (req, res) => {
  const data = loadServices();
  const name = normalizeText(req.body.name);

  if (!name) {
    return apiError(res, 400, "section_name_missing", "Brak nazwy sekcji");
  }

  // Ikona sekcji (Lucide, opcjonalna) — ta sama kontrola co ikona strony.
  const sectionIcon = cleanPageIcon(req.body.icon);
  if (sectionIcon.error) return res.status(400).json({ error: sectionIcon.error });

  const requestedPage = normalizeText(req.body.pageId);
  const pageId = data.pages.some((page) => page.id === requestedPage) ? requestedPage : HOME_PAGE_ID;

  const section = {
    id: createId(),
    name,
    ...(sectionIcon.icon ? { icon: sectionIcon.icon } : {}),
    pageId,
    groups: [
      {
        name: "Linki",
        items: []
      }
    ]
  };

  data.sections.push(section);
  saveServices(data);

  res.json({ success: true, section });
});

app.put("/api/services/section/:id", requirePin, (req, res) => {
  const data = loadServices();
  const section = data.sections.find(item => item.id === req.params.id);
  const name = normalizeText(req.body.name);

  if (!section) {
    return apiError(res, 404, "section_not_found", "Sekcja nie istnieje");
  }

  if (!name) {
    return apiError(res, 400, "section_name_missing", "Brak nazwy sekcji");
  }

  // Ikona zmienia się tylko, gdy przyszła w zapytaniu (przeniesienie na inną stronę jej nie wysyła).
  if (Object.prototype.hasOwnProperty.call(req.body, "icon")) {
    const sectionIcon = cleanPageIcon(req.body.icon);
    if (sectionIcon.error) return res.status(400).json({ error: sectionIcon.error });
    if (sectionIcon.icon) section.icon = sectionIcon.icon;
    else delete section.icon;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "gridSize")) {
    if (GRID_SIZES.includes(req.body.gridSize)) section.gridSize = req.body.gridSize;
    else delete section.gridSize;
  }

  section.name = name;
  // Opcjonalnie: przeniesienie sekcji na inną stronę (na koniec tej strony).
  const pageId = normalizeText(req.body.pageId);
  if (pageId && pageId !== section.pageId && data.pages.some((page) => page.id === pageId)) {
    section.pageId = pageId;
    data.sections = data.sections.filter((item) => item !== section).concat(section);
  }
  saveServices(data);

  res.json({ success: true, section });
});

app.put("/api/services/section/:id/move", requirePin, (req, res) => {
  const data = loadServices();
  const sectionIndex = data.sections.findIndex(section => section.id === req.params.id);
  const direction = normalizeText(req.body.direction);

  if (sectionIndex === -1) {
    return apiError(res, 404, "section_not_found", "Sekcja nie istnieje");
  }

  if (!["up", "down"].includes(direction)) {
    return apiError(res, 400, "direction_invalid", "Niepoprawny kierunek");
  }

  // Zamiana z sąsiednią sekcją na tej samej stronie.
  const pageId = data.sections[sectionIndex].pageId;
  const samePage = data.sections
    .map((section, index) => ({ section, index }))
    .filter((item) => item.section.pageId === pageId)
    .map((item) => item.index);
  const position = samePage.indexOf(sectionIndex);
  const targetIndex = samePage[direction === "up" ? position - 1 : position + 1];

  if (targetIndex === undefined) {
    return res.json({ success: true, sections: data.sections });
  }

  [data.sections[sectionIndex], data.sections[targetIndex]] = [
    data.sections[targetIndex],
    data.sections[sectionIndex]
  ];
  saveServices(data);

  res.json({ success: true, sections: data.sections });
});

app.put("/api/services/link/:id/move", requirePin, (req, res) => {
  const data = loadServices();
  const linkId = req.params.id;
  const direction = normalizeText(req.body.direction);

  if (!["up", "down"].includes(direction)) {
    return apiError(res, 400, "direction_invalid", "Niepoprawny kierunek (dozwolone: up, down)");
  }

  let found = false;
  for (const section of (data.sections || [])) {
    if (!Array.isArray(section.groups)) continue;
    for (const group of section.groups) {
      if (!Array.isArray(group.items)) continue;
      const index = group.items.findIndex(item => item.id === linkId);
      if (index !== -1) {
        const targetIndex = direction === "up" ? index - 1 : index + 1;
        if (targetIndex >= 0 && targetIndex < group.items.length) {
          [group.items[index], group.items[targetIndex]] = [
            group.items[targetIndex],
            group.items[index]
          ];
          saveServices(data);
        }
        found = true;
        break;
      }
    }
    if (found) break;
  }

  if (!found) {
    return apiError(res, 404, "link_not_found", "Link nie istnieje");
  }

  res.json({ success: true, sections: data.sections });
});

app.post("/api/services/link", requirePin, (req, res) => {
  const data = loadServices();

  const sectionId = normalizeText(req.body.sectionId);
  const name = normalizeText(req.body.name);
  const url = normalizeText(req.body.url);
  // Ikona: nazwa Lucide albo plik z folderu ikon (także podany bez końcówki).
  const iconCheck = cleanLinkIcon(req.body.icon);
  if (iconCheck.error) return res.status(400).json({ error: iconCheck.error });
  const icon = iconCheck.icon;
  const description = normalizeText(req.body.description);

  if (!sectionId || !name || !url) {
    return apiError(res, 400, "link_data_missing", "Brakuje danych linku");
  }
  if (isUnsafeLinkUrl(url)) {
    return apiError(res, 400, "link_bad_url", "Adres linku nie może zaczynać się od javascript:, data: ani vbscript:.");
  }

  const section = data.sections.find(item => item.id === sectionId);

  if (!section) {
    return apiError(res, 404, "section_not_found", "Sekcja nie istnieje");
  }

  if (!Array.isArray(section.groups)) {
    section.groups = [];
  }

  let group = section.groups.find(item => item.name === "Linki");

  if (!group) {
    group = {
      name: "Linki",
      items: []
    };

    section.groups.push(group);
  }

  group.items.push({
    id: createId(),
    name,
    description,
    icon,
    url,
    kind: "link"
  });

  saveServices(data);

  res.json({ success: true });
});

app.put("/api/services/link/:id", requirePin, (req, res) => {
  const data = loadServices();

  const linkId = req.params.id;
  const sectionId = normalizeText(req.body.sectionId);
  const name = normalizeText(req.body.name);
  const url = normalizeText(req.body.url);
  // Ikona: nazwa Lucide albo plik z folderu ikon (także podany bez końcówki).
  const iconCheck = cleanLinkIcon(req.body.icon);
  if (iconCheck.error) return res.status(400).json({ error: iconCheck.error });
  const icon = iconCheck.icon;
  const description = normalizeText(req.body.description);

  if (!sectionId || !name || !url) {
    return apiError(res, 400, "link_data_missing", "Brakuje danych linku");
  }
  if (isUnsafeLinkUrl(url)) {
    return apiError(res, 400, "link_bad_url", "Adres linku nie może zaczynać się od javascript:, data: ani vbscript:.");
  }

  let foundLink = null;

  data.sections.forEach(section => {
    if (!Array.isArray(section.groups)) return;

    section.groups.forEach(group => {
      if (!Array.isArray(group.items)) return;

      const index = group.items.findIndex(item => item.id === linkId);

      if (index !== -1) {
        foundLink = group.items[index];
        group.items.splice(index, 1);
      }
    });
  });

  if (!foundLink) {
    return apiError(res, 404, "link_not_found", "Link nie istnieje");
  }

  const targetSection = data.sections.find(section => section.id === sectionId);

  if (!targetSection) {
    return apiError(res, 404, "section_not_found", "Sekcja nie istnieje");
  }

  if (!Array.isArray(targetSection.groups)) {
    targetSection.groups = [];
  }

  let targetGroup = targetSection.groups.find(group => group.name === "Linki");

  if (!targetGroup) {
    targetGroup = {
      name: "Linki",
      items: []
    };

    targetSection.groups.push(targetGroup);
  }

  targetGroup.items.push({
    id: linkId,
    name,
    description,
    icon,
    url,
    kind: "link"
  });

  saveServices(data);

  res.json({ success: true });
});

app.delete("/api/services/section/:id", requirePin, (req, res) => {
  const data = loadServices();

  data.sections = data.sections.filter(section => section.id !== req.params.id);

  saveServices(data);

  res.json({ success: true });
});

app.delete("/api/services/link/:id", requirePin, (req, res) => {
  const data = loadServices();

  data.sections.forEach(section => {
    if (!Array.isArray(section.groups)) return;

    section.groups.forEach(group => {
      if (!Array.isArray(group.items)) return;

      group.items = group.items.filter(item => item.id !== req.params.id);
    });
  });

  saveServices(data);

  res.json({ success: true });
});

app.post("/api/ports/check", requirePin, async (req, res) => {
  const host = normalizeText(req.body.host);
  const port = Number(req.body.port);

  if (!host || !isValidPort(port)) {
    const text = "Brakuje hosta albo poprawnego portu z zakresu 1-65535.";
    return apiError(res, 400, "port_invalid", text, {}, { status: "invalid-data", message: text });
  }

  try {
    const result = await checkTcpPort(host, port);

    return res.json({
      ...result,
      host,
      port
    });
  } catch (error) {
    console.error("Port check error:", error);

    const text = "Nie udało się sprawdzić portu.";
    return apiError(res, 500, "port_check_failed", text, {}, { status: "check-error", host, port, message: text });
  }
});

// Adres serwera w sieci domowej — nagłówek i menu strony (Darek 31.12.2026).
app.get("/api/system/address", async (req, res) => {
  const host = String(req.headers.host || "").replace(/:\d+$/, "");
  const ip = siecValidIp(host) ? host : (await siecHostLanIp()) || (await siecServerIp(req));
  res.json({ ok: true, ip: ip || "" });
});

app.get("/api/system/stats", async (req, res) => {
  try {
    const stats = await loadSystemStats();
    res.set("cache-control", "no-store");
    return res.json({ ok: true, ...stats });
  } catch (error) {
    console.error("System stats error:", error.message);
    return res.status(500).json({
      ok: false,
      message: "Nie udało się pobrać statystyk systemu.",
      code: "stats_failed", vars: {}
    });
  }
});

app.get("/api/system/top", async (req, res) => {
  try {
    const stats = await loadSystemTopStats();
    res.set("cache-control", "no-store");
    return res.json({ ok: true, ...stats });
  } catch (error) {
    console.error("System top stats error:", error.message);
    return res.status(500).json({
      ok: false,
      message: "Nie udało się pobrać szczegółowych statystyk systemu.",
      code: "top_failed", vars: {}
    });
  }
});

app.get("/api/docker/containers", async (req, res) => {
  try {
    const { stdout } = await execFileAsync("docker", [
      "ps",
      "-a",
      "--format",
      '{"id":"{{.ID}}","name":"{{.Names}}","state":"{{.State}}","status":"{{.Status}}"}'
    ], { timeout: 4000 });
    const containers = stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        try { return JSON.parse(line); } catch { return null; }
      })
      .filter(Boolean);
    res.set("cache-control", "no-store");
    return res.json({ ok: true, containers });
  } catch (error) {
    return res.status(500).json({ ok: false, containers: [], message: error.message });
  }
});

// Wersje działających kontenerów (zakładka Aktualizacje, sprawdzanie raz dziennie, dzwonek).
async function collectVersions({ force = false } = {}) {
  const { stdout } = await execFileAsync("docker", [
    "ps",
    "--format",
    '{"name":"{{.Names}}","image":"{{.Image}}"}'
  ], { timeout: 4000 });

  const running = stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    })
    .filter(Boolean)
    .filter((c) => !DOCKER_VERSION_EXCLUDE.has(c.name));

  return Promise.all(running.map(async (c) => {
    const { stack, service } = await containerStackAndService(c.name);
    const lastSegment = c.image.split("/").pop();
    const installedTag = lastSegment.includes(":") ? lastSegment.split(":").pop() : "latest";
    const [installedLabel, local] = await Promise.all([getInstalledVersionLabel(c.name), isLocalImage(c.image)]);
    // Etykieta wersji obrazu tylko, gdy to numer (np. „sha-beeaae0” nim nie jest — wtedy numer z tagu).
    const installedVersion = (isStableTag(installedLabel) ? installedLabel : null) || (isStableTag(installedTag) ? installedTag : null);
    const base = {
      container: c.name,
      stack,
      service,
      image: c.image,
      installedTag,
      installedVersion,
      local,
      note: imageNote(c.image),
      noteCode: imageNoteCode(c.image),
      changelogUrl: local ? null : changelogUrl(c.image),
      backups: listComposeBackups(stack).length
    };
    // Obraz lokalny (np. wersja testowa) — nie ma czego szukać w rejestrach.
    if (local) return { ...base, latestStable: null, latestPatch: null, latestMajor: null, checkedAt: null };
    const found = await getStableTags(c.image, { force });
    return { ...base, ...classifyUpdates(installedVersion, found.tags), checkedAt: found.checkedAt, checkError: found.error || null };
  }));
}

app.get("/api/docker/versions", async (req, res) => {
  try {
    const versions = await collectVersions({ force: req.query.refresh === "1" });
    res.set("cache-control", "no-store");
    res.json({ ok: true, versions });
  } catch (error) {
    res.status(500).json({ ok: false, versions: [], message: error.message });
  }
});

// Sprawdzanie raz dziennie w tle (pierwsze 2 minuty po starcie, potem co 24 h).
setTimeout(() => collectVersions({ force: true }).catch(() => {}), 2 * 60 * 1000);
setInterval(() => collectVersions({ force: true }).catch(() => {}), VERSIONS_CACHE_MS);

// ─── Kopie compose: docker/app/<aplikacja>/backup/compose.yaml.<data>, ostatnie 5 ───
const COMPOSE_BACKUPS_KEEP = 5;

function composeBackupDir(stack) {
  return path.join(HOST_APPS_DIR, stack, "backup");
}

function listComposeBackups(stack) {
  if (!isSafeName(stack)) return [];
  try {
    return fs.readdirSync(composeBackupDir(stack))
      .filter((name) => /^compose\.yaml\.\d{8}-\d{6}$/.test(name))
      .sort();
  } catch {
    return [];
  }
}

// Właściciel jak folderu stosu (nie root) — kopie da się normalnie oglądać i usuwać na serwerze.
function chownLike(target, reference) {
  try {
    const ref = fs.statSync(reference);
    fs.chownSync(target, ref.uid, ref.gid);
  } catch {}
}

function backupStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function backupCompose(stack, composePath) {
  const dir = composeBackupDir(stack);
  const stackDir = path.dirname(composePath);
  fs.mkdirSync(dir, { recursive: true });
  chownLike(dir, stackDir);
  // Stare kopie „compose.yaml.bak-<ms>” obok compose.yaml przenosimy do backup/.
  for (const name of fs.readdirSync(stackDir)) {
    const legacy = name.match(/^compose\.yaml\.bak-(\d+)$/);
    if (!legacy) continue;
    const target = path.join(dir, `compose.yaml.${backupStamp(new Date(Number(legacy[1])))}`);
    if (!fs.existsSync(target)) fs.renameSync(path.join(stackDir, name), target);
  }
  const target = path.join(dir, `compose.yaml.${backupStamp()}`);
  fs.copyFileSync(composePath, target);
  chownLike(target, composePath);
  const all = listComposeBackups(stack);
  for (const old of all.slice(0, Math.max(0, all.length - COMPOSE_BACKUPS_KEEP))) {
    fs.unlinkSync(path.join(dir, old));
  }
  return target;
}

// Plik compose stosu — te same nazwy, które czyta Docker Compose.
const COMPOSE_FILE_NAMES = ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"];

function findComposeFile(stack) {
  for (const name of COMPOSE_FILE_NAMES) {
    const file = path.join(HOST_APPS_DIR, stack, name);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

// Nowy tag obrazu dla jednego serwisu w compose — także gdy w stosie jest kilka serwisów
// (np. aplikacja + baza „db”). Wcięcia dowolne (2 lub 4 spacje), komentarze i cudzysłowy zostają.
function setServiceImageTag(original, service, newTag) {
  const lines = original.split("\n");
  const indentOf = (line) => line.match(/^\s*/)[0].length;
  const isContent = (line) => line.trim() && !line.trim().startsWith("#");
  let inServices = false;
  let serviceIndent = null;
  let inTarget = false;
  let updated = false;

  const out = lines.map((line) => {
    if (!isContent(line)) return line;
    const indent = indentOf(line);
    if (indent === 0) {
      inServices = /^services:\s*(#.*)?\r?$/.test(line);
      inTarget = false;
      return line;
    }
    if (!inServices) return line;
    if (serviceIndent === null) serviceIndent = indent;
    if (indent <= serviceIndent) {
      const key = line.match(/^\s*["']?([^"'\s#:]+)["']?\s*:\s*(#.*)?\r?$/);
      inTarget = Boolean(key) && key[1] === service;
      return line;
    }
    if (!inTarget || updated) return line;
    const image = line.match(/^(\s*image:\s*)(["']?)([^"'\s#]+)\2([\s\S]*)$/);
    if (!image) return line;
    const ref = image[3].split("@")[0];
    const colon = ref.indexOf(":", ref.lastIndexOf("/") + 1);
    const repo = colon >= 0 ? ref.slice(0, colon) : ref;
    updated = true;
    return `${image[1]}${image[2]}${repo}:${newTag}${image[2]}${image[4]}`;
  });
  return { text: out.join("\n"), updated };
}

// „Cofnij” — przywraca compose.yaml z ostatniej kopii (kopia znika, więc kolejne „Cofnij” idzie dalej wstecz)
// i zleca serwerowi uruchomienie tej wersji (Darek 26.12.2026).
app.post("/api/docker/compose-restore", requirePin, async (req, res) => {
  try {
    const container = normalizeText(req.body?.container);
    const { stack } = await containerStackAndService(container);
    if (!isSafeName(stack)) return apiError(res, 400, "stack_bad_name", "Niepoprawna nazwa stosu.");
    const composePath = findComposeFile(stack);
    if (!composePath) return apiError(res, 404, "compose_not_found", `Nie znaleziono pliku compose w ${path.join(HOST_APPS_DIR, stack)}.`, { path: path.join(HOST_APPS_DIR, stack) });
    const backups = listComposeBackups(stack);
    if (!backups.length) return apiError(res, 404, "compose_no_backup", `Brak kopii compose.yaml dla „${stack}”.`, { stack });
    releaseUnpickedAppsRequest();
    if (appsBusy()) return apiError(res, 409, "apps_busy", "Trwa inna praca z aplikacjami — poczekaj na jej koniec.");
    const latest = path.join(composeBackupDir(stack), backups[backups.length - 1]);
    const restored = fs.readFileSync(latest, "utf8");
    const imageLine = (restored.match(/^\s*image:\s*(\S+)/m) || [])[1] || "";
    fs.writeFileSync(composePath, restored, "utf8");
    fs.unlinkSync(latest);
    requestAppStart(stack);
    res.json({
      ok: true, started: true,
      message: `Przywrócono compose.yaml stosu „${stack}” z kopii ${backups[backups.length - 1].slice(13)}${imageLine ? ` (obraz ${imageLine})` : ""}. Serwer uruchamia tę wersję.`,
      code: imageLine ? "compose_restored_image" : "compose_restored",
      vars: { stack, copy: backups[backups.length - 1].slice(13), image: imageLine || "" }
    });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.get("/api/docker/container/:name/logs", requirePin, async (req, res) => {
  try {
    const name = String(req.params.name).replaceAll(/[^a-zA-Z0-9_.-]/g, "");
    const { stdout, stderr } = await execFileAsync("docker", [
      "logs",
      "--tail",
      "150",
      name
    ], { timeout: 5000 });
    res.set("cache-control", "no-store");
    return res.json({ ok: true, logs: (stdout || stderr || "Brak logów.").trim() });
  } catch (error) {
    return res.status(500).json({ ok: false, logs: `Błąd odczytu logów: ${error.message}` });
  }
});

// ─── Ikony aplikacji (Zaplecze → Strony i sekcje → Ikony aplikacji) ───
const ICON_EXTENSIONS = /\.(png|svg|webp|jpe?g|ico)$/i;
const ICON_MAX_BYTES = 2 * 1024 * 1024;

function listIconFiles(dir) {
  try {
    return fs.readdirSync(dir).filter((name) => ICON_EXTENSIONS.test(name) && fs.statSync(path.join(dir, name)).isFile());
  } catch {
    return [];
  }
}

// Bezpieczna nazwa pliku: małe litery, cyfry, „-”, „_”, „.”; bez ścieżek.
function cleanIconName(name) {
  const base = path.basename(String(name || "")).toLowerCase()
    .replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-").replace(/[^a-z0-9._-]/g, "");
  return ICON_EXTENSIONS.test(base) && !base.startsWith(".") ? base.slice(0, 120) : "";
}

// „Twoja” = ikona z folderu icons, której nie ma w obrazie albo która różni się od wbudowanej
// (podmieniona). Kopia identyczna z wbudowaną liczy się jako wbudowana.
function sameFile(a, b) {
  try {
    const statA = fs.statSync(a);
    const statB = fs.statSync(b);
    return statA.size === statB.size && fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch {
    return false;
  }
}

app.get("/api/icons", (req, res) => {
  const builtInDir = path.join(WWW_DIR, "icons");
  const builtIn = new Set(listIconFiles(builtInDir));
  const own = new Set(listIconFiles(ICONS_DIR).filter((name) =>
    !builtIn.has(name) || !sameFile(path.join(ICONS_DIR, name), path.join(builtInDir, name))));
  const names = new Set([...listIconFiles(ICONS_DIR), ...builtIn]);
  const icons = [...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ name, own: own.has(name) }));
  res.set("cache-control", "no-store");
  res.json({ icons, ownCount: own.size, builtInCount: builtIn.size });
});

app.post("/api/icons", requirePin, (req, res) => {
  const name = cleanIconName(req.body?.name);
  if (!name) return apiError(res, 400, "icon_type", "Dozwolone pliki: PNG, SVG, WebP, JPG, ICO.");
  const match = String(req.body?.data || "").match(/^data:[^;,]*;base64,(.+)$/);
  if (!match) return apiError(res, 400, "icon_bad_data", `${name}: nieprawidłowe dane pliku.`, { name });
  const buffer = Buffer.from(match[1], "base64");
  if (!buffer.length || buffer.length > ICON_MAX_BYTES) return apiError(res, 400, "icon_size", `${name}: plik pusty albo większy niż 2 MB.`, { name });
  const target = path.join(ICONS_DIR, name);
  if (fs.existsSync(target) && !req.body?.overwrite) return apiError(res, 409, "icon_exists", `${name}: taka ikona już jest.`, { name }, { exists: true, name });
  try {
    fs.mkdirSync(ICONS_DIR, { recursive: true });
    fs.writeFileSync(target, buffer, { mode: 0o644 });
    // Prawa jak dla zwykłego pliku (rw-r--r--) i właściciel jak folderu icons —
    // ikona jest widoczna na stronie, a na serwerze można ją normalnie edytować i usunąć.
    fs.chmodSync(target, 0o644);
    try {
      const dirStat = fs.statSync(ICONS_DIR);
      fs.chownSync(target, dirStat.uid, dirStat.gid);
    } catch {}
    res.json({ success: true, name });
  } catch (error) {
    apiError(res, 500, "icon_save_failed", `${name}: nie udało się zapisać (${error.message}).`, { name, error: error.message });
  }
});

// Progi dysków i zabezpieczenia kopii (Centrum Alertów → Ustawienia progów, Darek 26.12.2026).
// Część „kopia” czyta z tego pliku także zadanie serwera if-backup — te same wartości na start są w jego OCHRONA.
const STORAGE_LIMITS_FILE = path.join(CONFIG_DIR, "progi-dyskow.json");
const STORAGE_DEFAULTS = { dyski: { warn: 90, alarm: 95 }, kopia: { sprawdz: true, zostaw_gb: 10, ostrzez_gb: 20 } };

function storageLimits() {
  const saved = readJsonFile(STORAGE_LIMITS_FILE) || {};
  return { dyski: { ...STORAGE_DEFAULTS.dyski, ...saved.dyski }, kopia: { ...STORAGE_DEFAULTS.kopia, ...saved.kopia } };
}

app.get("/api/alerts/storage-limits", requirePin, async (req, res) => {
  res.set("cache-control", "no-store");
  res.json({ ok: true, limits: storageLimits(), defaults: STORAGE_DEFAULTS, disks: await readDisks().catch(() => []) });
});

app.put("/api/alerts/storage-limits", requirePin, (req, res) => {
  const warn = Number(req.body?.dyski?.warn), alarm = Number(req.body?.dyski?.alarm);
  const k = req.body?.kopia || {};
  if (![warn, alarm].every(Number.isInteger) || warn < 1 || alarm > 100) return apiError(res, 400, "disk_threshold_range", "Dyski: progi muszą być liczbami od 1 do 100 %.");
  if (alarm <= warn) return apiError(res, 400, "disk_threshold_order", "Dyski: próg alarmu musi być wyższy niż próg uwagi.");
  if (typeof k.sprawdz !== "boolean" || ![k.zostaw_gb, k.ostrzez_gb].every((n) => Number.isInteger(n) && n >= 0 && n <= 100000)) {
    return apiError(res, 400, "backup_limit_range", "Kopia: podaj liczbę całkowitą GB, od 0 do 100000.");
  }
  writeJsonFile(STORAGE_LIMITS_FILE, { dyski: { warn, alarm }, kopia: { sprawdz: k.sprawdz, zostaw_gb: k.zostaw_gb, ostrzez_gb: k.ostrzez_gb } });
  res.json({ ok: true, limits: storageLimits() });
});

app.get("/api/alerts/temperature-thresholds", (req, res) => {
  res.set("cache-control", "no-store");
  res.json({ sensors: readTemperaturesWithThresholds() });
});

app.put("/api/alerts/temperature-thresholds", requirePin, (req, res) => {
  const input = req.body?.sensors;
  if (!input || typeof input !== "object") return apiError(res, 400, "thresholds_missing", "Brak progów do zapisania.");
  const known = new Map(readAllTemperatures().map((sensor) => [sensor.id, sensor]));
  const saved = loadTempThresholds();
  for (const [id, value] of Object.entries(input)) {
    const sensor = known.get(id);
    if (!sensor) continue;
    const warn = Number(value?.warn);
    const alarm = Number(value?.alarm);
    if (!Number.isFinite(warn) || !Number.isFinite(alarm) || warn < 1 || alarm > 150) {
      return apiError(res, 400, "temp_threshold_range", `${sensor.name}: progi muszą być liczbami od 1 do 150 °C.`, { sensor: sensor.name, sensorParts: sensor.nameParts, min: "1°C", max: "150°C" });
    }
    if (alarm <= warn) {
      return apiError(res, 400, "temp_threshold_order", `${sensor.name}: próg alarmu musi być wyższy niż próg uwagi.`, { sensor: sensor.name, sensorParts: sensor.nameParts });
    }
    // Progi równe domyślnym nie są zapisywane — wtedy czujnik idzie za domyślnymi.
    if (warn === sensor.defaultWarn && alarm === sensor.defaultAlarm) delete saved[id];
    else saved[id] = { warn, alarm };
  }
  ensureConfigDir(TEMP_THRESHOLDS_FILE);
  fs.writeFileSync(TEMP_THRESHOLDS_FILE, JSON.stringify({ sensors: saved }, null, 2), "utf8");
  res.json({ success: true, sensors: readTemperaturesWithThresholds() });
});

app.get("/api/alerts/load-thresholds", async (req, res) => {
  const stats = await loadSystemStats().catch(() => null);
  res.set("cache-control", "no-store");
  res.json({
    thresholds: loadLoadThresholds(),
    current: { cpu: stats?.cpu?.usage ?? null, ram: stats?.memory?.percent ?? null }
  });
});

app.put("/api/alerts/load-thresholds", requirePin, (req, res) => {
  const names = { cpu: "CPU", ram: "RAM" };
  const saved = {};
  for (const key of Object.keys(LOAD_DEFAULTS)) {
    const warn = Number(req.body?.[key]?.warn);
    const alarm = Number(req.body?.[key]?.alarm);
    if (!Number.isFinite(warn) || !Number.isFinite(alarm) || warn < 1 || alarm > 100) {
      return apiError(res, 400, "load_threshold_range", `${names[key]}: progi muszą być liczbami od 1 do 100 %.`, { name: names[key] });
    }
    if (alarm <= warn) {
      return apiError(res, 400, "load_threshold_order", `${names[key]}: próg alarmu musi być wyższy niż próg uwagi.`, { name: names[key] });
    }
    if (warn !== LOAD_DEFAULTS[key].warn || alarm !== LOAD_DEFAULTS[key].alarm) saved[key] = { warn, alarm };
  }
  ensureConfigDir(LOAD_THRESHOLDS_FILE);
  fs.writeFileSync(LOAD_THRESHOLDS_FILE, JSON.stringify(saved, null, 2), "utf8");
  res.json({ success: true, thresholds: loadLoadThresholds() });
});

// Zgłoszenia zamknięte przyciskiem „Zamknij” (Darek 26.12.2026) — wspólne dla wszystkich urządzeń.
// Zamknięte jest konkretne zdarzenie: nowa nieudana kopia, inny stan kontenera, wyższy poziom albo nowa
// aktualizacja mają inny klucz, więc pokażą się znowu. Gdy problem minie, klucz znika z pliku i ten sam problem wróci.
const ALERTS_CLOSED_FILE = path.join(CONFIG_DIR, "alerty-zamkniete.json");

function alertKey(a) {
  const v = a.vars || {};
  const event = {
    container_problem: v.state, backup_failed: v.date, backup_no_space: v.date, backup_space_stop: v.date, backup_big: v.date, backup_old: `tydzien-${Math.floor(Number(v.n) / 7)}`,
    updates_available: v.list, if_server_update: v.latest, system_updates: v.n, system_updates_security: `${v.n}/${v.security}`
  }[a.code];
  return [a.id, a.severity, event].filter((part) => part !== undefined && part !== "").join("|");
}

function closedAlertKeys() {
  const keys = readJsonFile(ALERTS_CLOSED_FILE)?.zamkniete;
  return Array.isArray(keys) ? keys.map(String) : [];
}

app.post("/api/alerts/close", requirePin, (req, res) => {
  const key = String(req.body?.key || "");
  if (!key || key.length > 2000) return apiError(res, 400, "alert_bad_key", "Nieznane zgłoszenie.");
  writeJsonFile(ALERTS_CLOSED_FILE, { zamkniete: [...new Set([...closedAlertKeys(), key])] });
  res.json({ ok: true });
});

// „Pokaż ponownie” — wracają wszystkie zamknięte.
app.post("/api/alerts/restore", requirePin, (req, res) => {
  writeJsonFile(ALERTS_CLOSED_FILE, { zamkniete: [] });
  res.json({ ok: true });
});

app.get("/api/alerts/summary", async (req, res) => {
  try {
    let alerts = [];
    let containers = [];
    let dockerOk = true;

    // 1. Kontenery Docker
    try {
      const { stdout } = await execFileAsync("docker", [
        "ps",
        "-a",
        "--format",
        '{"id":"{{.ID}}","name":"{{.Names}}","image":"{{.Image}}","state":"{{.State}}","status":"{{.Status}}"}'
      ], { timeout: 4000 });
      containers = stdout
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          try { return JSON.parse(line); } catch { return null; }
        })
        .filter(Boolean);

      for (const c of containers) {
        const stateLower = String(c.state || "").toLowerCase();
        const statusLower = String(c.status || "").toLowerCase();
        if (stateLower !== "running" || statusLower.includes("unhealthy") || statusLower.includes("dead") || statusLower.includes("restart")) {
          let severity = "critical";
          if (stateLower === "paused" || statusLower.includes("health: starting")) {
            severity = "warning";
          }
          alerts.push({
            id: `docker-${c.id || c.name}`,
            type: "docker",
            severity,
            title: `Kontener: ${c.name}`,
            message: `Stan: ${c.state || "nieznany"} (${c.status || "brak statusu"})`,
            code: "container_problem", vars: { name: c.name, state: c.state || "", status: c.status || "" },
            resource: c.name,
            timestamp: new Date().toISOString()
          });
        }
      }
    } catch (dockerErr) {
      dockerOk = false;
      alerts.push({
        id: "docker-daemon-error",
        type: "system",
        severity: "warning",
        title: "Docker Daemon niedostępny",
        message: `Błąd komunikacji z Dockerem: ${dockerErr.message}`,
        code: "docker_unavailable", vars: { error: dockerErr.message },
        resource: "docker",
        timestamp: new Date().toISOString()
      });
    }

    // 2. Hardware / System
    try {
      const stats = await loadSystemStats();
      // Temperatury: każdy czujnik wg własnych progów (Centrum alertów → Progi temperatur).
      for (const sensor of readTemperaturesWithThresholds()) {
        if (sensor.temp < sensor.warn) continue;
        const isAlarm = sensor.temp >= sensor.alarm;
        alerts.push({
          id: `temp-${sensor.id}`,
          type: "temperature",
          severity: isAlarm ? "critical" : "warning",
          title: `Temperatura: ${sensor.name}`,
          message: `${Math.round(sensor.temp)}°C — ${isAlarm ? `alarm od ${sensor.alarm}°C` : `uwaga od ${sensor.warn}°C`}`,
          code: isAlarm ? "temp_alarm" : "temp_warn",
          vars: { temp: Math.round(sensor.temp), limit: isAlarm ? sensor.alarm : sensor.warn }, sensor: sensor.nameParts,
          resource: sensor.name,
          timestamp: new Date().toISOString()
        });
      }

      const memPct = stats.memory?.percent;
      if (memPct != null && memPct >= 95) {
        alerts.push({
          id: "hw-ram-high",
          type: "hardware",
          severity: "warning",
          title: "Wysokie zużycie pamięci RAM",
          message: `Zajętość pamięci RAM wynosi ${Math.round(memPct)}%`,
          code: "ram_high", vars: { percent: Math.round(memPct) },
          resource: "ram",
          timestamp: new Date().toISOString()
        });
      }

      const disks = Array.isArray(stats.disks) ? stats.disks : [];
      const diskLimits = storageLimits().dyski;
      for (const d of disks) {
        const diskPct = Number(d.percent || d.use || 0);
        if (diskPct >= diskLimits.warn) {
          alerts.push({
            id: `hw-disk-${d.mount || d.filesystem}`,
            type: "hardware",
            severity: diskPct >= diskLimits.alarm ? "critical" : "warning",
            title: `Brak miejsca na dysku (${d.mount || d.filesystem})`,
            message: `Zajętość partycji wynosi ${diskPct}%`,
            code: "disk_full", vars: { mount: d.mount || d.filesystem, percent: diskPct, used: d.used ?? null, size: d.total ?? null }, mountRoot: Boolean(d.mountRoot),
            resource: d.mount || "disk",
            timestamp: new Date().toISOString()
          });
        }
      }
    } catch (statsErr) {
      console.error("Alerts summary stats error:", statsErr);
    }

    // Dostępne aktualizacje — informacja w dzwonku (nie alarm), z zapamiętanego sprawdzania.
    // Program serwera i Startpage to jedno wydanie z jednym numerem, więc jedno powiadomienie z numerem (Darek 26.12.2026).
    const program = ifServerUpdate();
    if (program) {
      alerts.push({
        id: "if-server-update",
        type: "updates",
        severity: "info",
        title: `Nowa wersja instalatora i Startpage: ${program.latest}`,
        message: `Masz ${program.installed}. W terminalu serwera wpisz: sudo if-server`,
        code: "if_server_update", vars: program,
        resource: "if-server",
        timestamp: new Date().toISOString()
      });
    }

    try {
      const cache = loadVersionsCache();
      const withUpdates = [];
      for (const c of containers.filter((item) => String(item.state).toLowerCase() === "running")) {
        const image = c.image || "";
        if (!image) continue;
        if (program && imageWithoutTag(image) === "ghcr.io/if-faber/if-startpage") continue;
        const entry = cache.images[imageWithoutTag(image)];
        if (!entry || !Array.isArray(entry.tags)) continue;
        const lastSegment = image.split("/").pop();
        const installed = lastSegment.includes(":") ? lastSegment.split(":").pop() : null;
        const found = classifyUpdates(isStableTag(installed) ? installed : null, entry.tags);
        if (found.latestPatch || found.latestMajor) withUpdates.push(c.name);
      }
      if (withUpdates.length) {
        alerts.push({
          id: "updates-available",
          type: "updates",
          severity: "info",
          title: `Dostępne aktualizacje: ${withUpdates.length}`,
          message: withUpdates.join(", "),
          code: "updates_available", vars: { n: withUpdates.length, list: withUpdates.join(", ") },
          resource: "updates",
          timestamp: new Date().toISOString()
        });
      }
    } catch {}

    // Aktualizacje Debiana (z pliku od serwera) — informacja w dzwonku.
    const systemUpdates = readSystemUpdates();
    if (systemUpdates.available && systemUpdates.count) {
      alerts.push({
        id: "system-updates-available",
        type: "updates",
        severity: "info",
        title: `Aktualizacje systemu: ${systemUpdates.count}`,
        message: systemUpdates.securityCount
          ? `W tym bezpieczeństwa: ${systemUpdates.securityCount}. Instalacja w Cockpit.`
          : "Instalacja w Cockpit.",
        code: systemUpdates.securityCount ? "system_updates_security" : "system_updates",
        vars: { n: systemUpdates.count, security: systemUpdates.securityCount || 0 },
        resource: "system",
        timestamp: new Date().toISOString()
      });
    }

    // Kopia zapasowa — brak ustawień, brak kopii, kopia za stara, ostatnia kopia nieudana (Darek 9.11.2026).
    alerts.push(...backupAlerts());

    // Zamknięte: poza listą i licznikami. Klucze problemów, które minęły, wypadają z pliku.
    for (const a of alerts) a.key = alertKey(a);
    const closedKeys = closedAlertKeys();
    const current = closedKeys.filter((key) => alerts.some((a) => a.key === key) || (!dockerOk && key.startsWith("docker-")));
    if (current.length !== closedKeys.length) writeJsonFile(ALERTS_CLOSED_FILE, { zamkniete: current });
    const closed = alerts.filter((a) => current.includes(a.key)).length;
    alerts = alerts.filter((a) => !current.includes(a.key));

    const criticalCount = alerts.filter((a) => a.severity === "critical").length;
    const warningCount = alerts.filter((a) => a.severity === "warning").length;
    const infoCount = alerts.filter((a) => a.severity === "info").length;

    res.set("cache-control", "no-store");
    return res.json({
      ok: true,
      summary: {
        total: alerts.length,
        critical: criticalCount,
        warning: warningCount,
        info: infoCount,
        closed,
        // Same informacje (np. dostępne aktualizacje) nie są awarią.
        healthy: criticalCount === 0 && warningCount === 0,
        containersTotal: containers.length,
        containersRunning: containers.filter((c) => c.state === "running").length,
        timestamp: new Date().toISOString()
      },
      alerts
    });
  } catch (error) {
    console.error("Alerts summary error:", error);
    return res.status(500).json({
      ok: false,
      summary: { total: 1, critical: 1, warning: 0, healthy: false },
      alerts: [{
        id: "internal-error",
        type: "system",
        severity: "critical",
        title: "Błąd modułu alertów",
        message: error.message,
        code: "alerts_error", vars: { error: error.message },
        timestamp: new Date().toISOString()
      }]
    });
  }
});

// Pakiety systemowe serwera: kontener ich nie widzi, dlatego serwer raz dziennie zapisuje listę
// do config/system-updates.json (skrypt extras/system-updates/if-system-updates + zadanie systemd).
// IF-startpage tylko ją czyta; instalacja aktualizacji — w Cockpit.
const SYSTEM_UPDATES_FILE = path.join(CONFIG_DIR, "system-updates.json");

function readSystemUpdates() {
  try {
    const data = JSON.parse(fs.readFileSync(SYSTEM_UPDATES_FILE, "utf8"));
    const packages = Array.isArray(data.packages) ? data.packages.map((p) => ({
      name: normalizeText(p.name),
      current: normalizeText(p.current),
      available: normalizeText(p.available),
      security: p.security === true
    })).filter((p) => p.name) : [];
    const checkedAt = Date.parse(data.checkedAt) || null;
    const ifServer = /^v\d+\.\d+\.\d+$/.test(String(data.ifServerVersion || "")) ? data.ifServerVersion : null;
    return {
      available: true,
      checkedAt,
      ifServerVersion: ifServer,
      // Starsze niż 2 dni = zadanie na serwerze chyba nie działa.
      stale: checkedAt ? Date.now() - checkedAt > 2 * 24 * 60 * 60 * 1000 : true,
      count: packages.length,
      securityCount: packages.filter((p) => p.security).length,
      packages
    };
  } catch {
    return { available: false, count: 0, securityCount: 0, packages: [] };
  }
}

app.get("/api/system/updates", (req, res) => {
  const info = readSystemUpdates();
  res.set("cache-control", "no-store");
  res.json({
    ok: true,
    ...info,
    message: info.available ? "" : "Serwer nie zapisuje jeszcze listy aktualizacji. W terminalu serwera wpisz: sudo if-server → Upgrade. Do tego czasu aktualizacje sprawdzisz w Cockpit (port 9090)."
  });
});

// Program serwera IF-home-server (if-server): wersję zainstalowaną zapisuje serwer w pliku
// system-updates.json (pole ifServerVersion), najnowszą sprawdzamy na GitHubie (tagi vX.Y.Z).
const IF_SERVER_CACHE_KEY = "github:if-faber/IF-home-server";

// Nowe wydanie ma być widać tego samego dnia, a nie po dobie, więc sprawdzamy co godzinę.
const IF_SERVER_CACHE_MS = 60 * 60 * 1000;

async function getIfServerLatest({ force = false } = {}) {
  const entry = loadVersionsCache().images[IF_SERVER_CACHE_KEY];
  const maxAge = entry?.error ? VERSIONS_RETRY_MS : IF_SERVER_CACHE_MS;
  if (!force && entry && Date.now() - entry.checkedAt < maxAge) return entry;
  let tags = null;
  let error = null;
  try {
    const response = await fetch("https://api.github.com/repos/if-faber/IF-home-server/tags?per_page=100", {
      headers: { "user-agent": "IF-startpage", accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`GitHub HTTP ${response.status}`);
    tags = (await response.json())
      .map((tag) => String(tag?.name || ""))
      .filter((name) => /^v\d+\.\d+\.\d+$/.test(name))
      .sort(compareVersionTags);
  } catch (err) {
    error = err.message;
    console.error("Sprawdzanie wersji IF-home-server nie powiodło się:", err.message);
  }
  const fresh = { tags: tags ?? entry?.tags ?? null, error, checkedAt: Date.now() };
  const cache = loadVersionsCache();
  cache.images[IF_SERVER_CACHE_KEY] = fresh;
  saveVersionsCache(cache);
  return fresh;
}

// Nowsze wydanie niż zainstalowane — z pamięci, bez pytania GitHuba przy każdym odświeżeniu dzwonka.
function ifServerUpdate() {
  const installed = readSystemUpdates().ifServerVersion || null;
  const tags = loadVersionsCache().images[IF_SERVER_CACHE_KEY]?.tags;
  const latest = Array.isArray(tags) && tags.length ? tags[tags.length - 1] : null;
  return installed && latest && compareVersionTags(latest, installed) > 0 ? { latest, installed } : null;
}

// W tle: minutę po starcie i co godzinę, więc dzwonek wie o wydaniu, nawet gdy nikt nie otwiera Statusu serwera.
setTimeout(() => getIfServerLatest({ force: true }).catch(() => {}), 60 * 1000);
setInterval(() => getIfServerLatest({ force: true }).catch(() => {}), IF_SERVER_CACHE_MS);

app.get("/api/system/if-server", async (req, res) => {
  const installed = readSystemUpdates().ifServerVersion || null;
  const found = await getIfServerLatest({ force: req.query.refresh === "1" });
  const latest = Array.isArray(found.tags) && found.tags.length ? found.tags[found.tags.length - 1] : null;
  res.set("cache-control", "no-store");
  res.json({
    ok: true,
    installed,
    latest,
    upToDate: Boolean(installed && latest && compareVersionTags(installed, latest) >= 0),
    checkedAt: found.checkedAt,
    error: found.error || null
  });
});

// ─── Instalator aplikacji (Zaplecze → Aplikacje → Instalator, Darek 9.11.2026) ────────────
// Strona dostosowuje wklejony compose do serwera IF (dane w app-data/<nazwa>, wersja zamiast
// latest, wolne porty, restart, strefa czasowa) i pokazuje listę zmian. Foldery zakłada i compose
// sprawdza serwer (zadanie if-aplikacje, „karteczka” aplikacje-zlecenie.json — jak kopia zapasowa).
const APPS_REQUEST_FILE = path.join(CONFIG_DIR, "aplikacje-zlecenie.json");
const APPS_STATE_FILE = path.join(CONFIG_DIR, "aplikacje-stan.json");
const APP_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
// Zlecenie, którego zadanie if-aplikacje nie odebrało w tym czasie, nie blokuje dalej pracy (Darek 7.12.2026):
// np. kopia strony bez własnego zadania na serwerze (8090) — karteczka leżała tam od 6.12 i blokowała aktualizacje.
const APPS_REQUEST_PICKUP_MS = 2 * 60 * 1000;
// Odświeżenia w tle (lista dysków, konta i udziały Samby) nie blokują przycisków: zlecenie admina je zastępuje
// (Darek 10.12.2026). Dwa odświeżenia naraz — wystarczy jedno.
const APPS_BACKGROUND_SCANS = ["samba_skanuj"];

function appsWaitingRequest() {
  return fs.existsSync(APPS_REQUEST_FILE) ? readJsonFile(APPS_REQUEST_FILE) || {} : null;
}

// Zajęte = trwa praca albo czeka zlecenie inne niż odświeżenie w tle.
function appsBusy() {
  if ((readJsonFile(APPS_STATE_FILE) || {}).stan === "trwa") return true;
  const waiting = appsWaitingRequest();
  return Boolean(waiting && !APPS_BACKGROUND_SCANS.includes(waiting.akcja));
}

// Praca przerwana wyłączeniem serwera: stan „trwa” sprzed ostatniego startu blokowałby Aplikacje na zawsze.
function releaseInterruptedAppsJob() {
  const state = readJsonFile(APPS_STATE_FILE) || {};
  const since = Date.parse(state.czas || "");
  // Zlecenie zniknęło, a stan się nie ruszył: zadanie na serwerze jest starsze i nie zna tej pracy (przed Upgrade).
  if (state.stan === "trwa" && state.etap_kod === "waiting" && since && Date.now() - since > 60000 && !fs.existsSync(APPS_REQUEST_FILE)) {
    writeJsonFile(APPS_STATE_FILE, { ...state, stan: "blad", komunikat_kod: "old_task", zmienne: {}, czas: new Date().toISOString(),
      komunikat: "Serwer ma starszą wersję zadania „if-aplikacje”. W terminalu serwera: sudo if-server → Upgrade." });
    return;
  }
  if (state.stan !== "trwa" || !since || since > Date.now() - os.uptime() * 1000 || fs.existsSync(APPS_REQUEST_FILE)) return;
  writeJsonFile(APPS_STATE_FILE, { ...state, stan: "blad", komunikat_kod: "interrupted", zmienne: {}, zalozona: Boolean(state.nazwa && findComposeFile(state.nazwa)),
    komunikat: "Serwer uruchomił się ponownie w trakcie tej pracy, więc nie została dokończona.", czas: new Date().toISOString() });
}

function releaseUnpickedAppsRequest() {
  releaseInterruptedAppsJob();
  if (!fs.existsSync(APPS_REQUEST_FILE)) return false;
  if (Date.now() - fs.statSync(APPS_REQUEST_FILE).mtimeMs < APPS_REQUEST_PICKUP_MS) return false;
  const state = readJsonFile(APPS_STATE_FILE) || {};
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  let dir = path.join(CONFIG_DIR, "aplikacje-kopie", `${stamp}-nieodebrane`);
  for (let n = 2; fs.existsSync(dir); n += 1) dir = path.join(CONFIG_DIR, "aplikacje-kopie", `${stamp}-nieodebrane-${n}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.renameSync(APPS_REQUEST_FILE, path.join(dir, path.basename(APPS_REQUEST_FILE)));
  // Hasło konta Samby nie zostaje w kopii nieodebranego zlecenia.
  const moved = readJsonFile(path.join(dir, path.basename(APPS_REQUEST_FILE)));
  if (moved && moved.haslo !== undefined) writeJsonFile(path.join(dir, path.basename(APPS_REQUEST_FILE)), { ...moved, haslo: "(usunięte)" });
  if (fs.existsSync(APPS_STATE_FILE)) fs.copyFileSync(APPS_STATE_FILE, path.join(dir, path.basename(APPS_STATE_FILE)));
  writeJsonFile(APPS_STATE_FILE, {
    stan: "blad", rodzaj: state.rodzaj, nazwa: state.nazwa, komunikat_kod: "not_picked_up",
    komunikat: "Serwer nie odebrał zlecenia — nic nie zostało zmienione, blokada zdjęta.",
    zmienne: { folder: path.relative(CONFIG_DIR, dir) }, czas: new Date().toISOString()
  });
  return true;
}
const INSTALLER_TZ_FALLBACK = "Europe/Warsaw";

// Strefa czasowa wpisywana aplikacjom (TZ): z Ustawień ogólnych (Formaty i jednostki), a gdy tam
// „automatyczna” — strefa przeglądarki, z której instalujesz (tak jak strona pokazuje godzinę);
// bez niej — Europe/Warsaw, jak w wersjach przed ustawieniem strefy (audyt 11.11.2026).
function installerTimeZone(browserZone) {
  const chosen = normalizeText(loadDashboardSettings().timeZone);
  if (validTimeZone(chosen)) return chosen;
  const browser = normalizeText(browserZone);
  if (validTimeZone(browser)) return browser;
  return INSTALLER_TZ_FALLBACK;
}

// Folder ~/docker na serwerze: źródło wolumenu /host-apps strony (…/docker/app) bez „/app”.
let hostDockerDirCache = null;
async function hostDockerDir() {
  if (hostDockerDirCache) return hostDockerDirCache;
  const { stdout } = await execFileAsync("docker", ["inspect", os.hostname(), "--format", "{{json .Mounts}}"], { timeout: 3000 });
  const mount = (JSON.parse(stdout.trim() || "[]") || []).find((m) => m.Destination === HOST_APPS_DIR);
  if (!mount?.Source) throw new Error(`Strona nie ma wolumenu ${HOST_APPS_DIR} — sprawdź compose strony.`);
  hostDockerDirCache = path.dirname(mount.Source);
  return hostDockerDirCache;
}

// Porty hosta zajęte przez działające kontenery i zapisane w compose wszystkich aplikacji
// (także wyłączonych — po włączeniu pokłóciłyby się z nową). Wartość: kto zajmuje.
function hostPortsOfService(service) {
  const found = [];
  for (const entry of Array.isArray(service?.ports) ? service.ports : []) {
    if (entry && typeof entry === "object") {
      const published = Number(String(entry.published ?? "").split("-")[0]);
      if (published) found.push(published);
      continue;
    }
    const parsed = parsePortEntry(String(entry));
    if (parsed?.hostPort) found.push(parsed.hostPort);
  }
  return found;
}

async function collectUsedPorts() {
  const used = new Map();
  try {
    const { stdout } = await execFileAsync("docker", ["ps", "--format", "{{.Names}}\t{{.Ports}}"], { timeout: 4000 });
    for (const line of stdout.trim().split("\n").filter(Boolean)) {
      const [name, ports = ""] = line.split("\t");
      for (const m of ports.matchAll(/:(\d+)(?:-(\d+))?->/g)) {
        const from = Number(m[1]);
        const to = Number(m[2] || m[1]);
        for (let p = from; p <= to && p - from < 200; p++) used.set(p, name);
      }
    }
  } catch {}
  let stacks = [];
  try { stacks = fs.readdirSync(HOST_APPS_DIR); } catch {}
  for (const stack of stacks) {
    if (!isSafeName(stack)) continue;
    const file = findComposeFile(stack);
    if (!file) continue;
    try {
      const doc = YAML.parse(fs.readFileSync(file, "utf8")) || {};
      for (const service of Object.values(doc.services || {})) {
        for (const port of hostPortsOfService(service)) if (!used.has(port)) used.set(port, stack);
      }
    } catch {}
  }
  return used;
}

// „[ip:]host:kontener[/protokół]” → części; zakresy portów i sam port kontenera — null (bez zmian).
function parsePortEntry(text) {
  const m = String(text).trim().match(/^(?:(\[[^\]]+\]|[\d.]+):)?(\d+):(\d+)(\/(?:tcp|udp))?$/);
  if (!m) return null;
  return { ip: m[1] || "", hostPort: Number(m[2]), containerPort: m[3], proto: m[4] || "" };
}

function formatPortEntry(p) {
  return `${p.ip ? `${p.ip}:` : ""}${p.hostPort}:${p.containerPort}${p.proto}`;
}

// Wartości z .env (KLUCZ=wartość) i zamiana jednej wartości z zachowaniem reszty pliku.
function parseEnvText(text) {
  const values = {};
  for (const line of String(text || "").split("\n")) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) values[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return values;
}

function setEnvValue(text, key, value) {
  return String(text).split("\n").map((line) => {
    const m = line.match(/^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.*?)(\s*(#.*)?)$/);
    return m && m[2] === key ? `${m[1]}${m[2]}${m[3]}${value}` : line;
  }).join("\n");
}

// Ścieżka względna wyglądająca na plik (np. ./nginx.conf) — zostaje obok compose.
function looksLikeFile(rel) {
  const last = rel.replace(/\/+$/, "").split("/").pop() || "";
  return !rel.endsWith("/") && /\.[A-Za-z0-9]{1,6}$/.test(last);
}

async function adaptCompose({ name, compose, env, range, host, timeZone }) {
  const tz = installerTimeZone(timeZone);
  const changes = [];
  const changeCodes = [];
  // text — po polsku (jak dotąd); code + vars — dla tłumaczeń (Zaplecze → Aplikacje → Instalator).
  const note = (text, code, vars = {}) => { changes.push(text); changeCodes.push({ code, vars }); };
  const doc = YAML.parseDocument(String(compose || ""), { prettyErrors: true });
  if (doc.errors.length) throw codedError("compose_error", `Compose ma błąd: ${doc.errors[0].message}`, { error: doc.errors[0].message });
  const services = doc.get("services");
  if (!YAML.isMap(services) || !services.items.length) throw codedError("compose_no_services", "W compose nie ma części „services”.");

  const appData = `${await hostDockerDir()}/app-data/${name}`;
  let envText = String(env || "");
  const envValues = parseEnvText(envText);
  const topVolumes = doc.get("volumes");
  const convertedVolumes = new Set();
  const keptVolumes = new Set();

  if (doc.has("version")) {
    doc.delete("version");
    note("Usunięto przestarzałą linijkę „version” — Docker jej już nie potrzebuje.", "version_removed");
  }

  // Wolumen → pełna ścieżka w app-data/<nazwa>; null = bez zmian.
  const adaptSource = (source, serviceName) => {
    const src = String(source);
    if (src.startsWith("/") || src.startsWith("~")) return null;
    const envRef = src.match(/^\$\{?([A-Za-z_][A-Za-z0-9_]*)(?::?-[^}]*)?\}?(.*)$/);
    if (envRef) {
      const key = envRef[1];
      if (!(key in envValues)) {
        note(`${serviceName}: ścieżka danych z ${key} — wklej plik .env, żeby ją dostosować.`, "env_path_needs_env", { service: serviceName, key });
        return null;
      }
      const value = envValues[key];
      if (value.startsWith("/") || value.startsWith("~") || !value) return null;
      const clean = value.replace(/^\.\//, "").replace(/\/+$/, "");
      if (clean.includes("..")) return null;
      const target = `${appData}/${clean}`;
      envText = setEnvValue(envText, key, target);
      envValues[key] = target;
      note(`.env: ${key} = ${target} (dane w app-data, obejmie je kopia zapasowa).`, "env_path_set", { key, target });
      return null;
    }
    if (src.startsWith(".")) {
      const clean = src.replace(/^\.\//, "").replace(/\/+$/, "");
      if (!clean || clean === "." || clean.includes("..")) return null;
      if (looksLikeFile(clean)) {
        note(`${serviceName}: plik ${src} zostaje obok compose — wgraj go do folderu aplikacji (app/${name}).`, "file_stays", { service: serviceName, src, name });
        return null;
      }
      note(`${serviceName}: dane ${src} → ${appData}/${clean}`, "data_moved", { service: serviceName, src, target: `${appData}/${clean}` });
      return `${appData}/${clean}`;
    }
    // Wolumen nazwany Dockera — chyba że ma własny sterownik albo jest zewnętrzny.
    const def = YAML.isMap(topVolumes) ? topVolumes.get(src) : null;
    if (YAML.isMap(def) && (def.has("driver") || def.has("driver_opts") || def.has("external"))) {
      keptVolumes.add(src);
      return null;
    }
    convertedVolumes.add(src);
    note(`${serviceName}: dane z ukrytego wolumenu „${src}” → ${appData}/${src} (widać je w plikach, obejmie je kopia zapasowa).`, "volume_moved", { service: serviceName, src, target: `${appData}/${src}` });
    return `${appData}/${src}`;
  };

  const used = await collectUsedPorts();
  const taken = new Set();
  const [rangeFrom, rangeTo] = String(range || "3000-3099").split("-").map(Number);
  const isBusy = async (port) => used.has(port) || taken.has(port) || (host ? (await checkTcpPort(host, port, 800)).busy === true : false);
  const freePort = async () => {
    for (let p = rangeFrom; p <= rangeTo; p++) if (!(await isBusy(p))) return p;
    return null;
  };

  const multi = services.items.length > 1;
  for (const item of services.items) {
    const serviceName = String(item.key?.value ?? item.key);
    const svc = item.value;
    if (!YAML.isMap(svc)) continue;

    // Wersja obrazu zamiast „latest” (albo braku wersji).
    const image = svc.get("image");
    if (image && !String(image).includes("@")) {
      const ref = String(image);
      const colon = ref.indexOf(":", ref.lastIndexOf("/") + 1);
      const tag = colon >= 0 ? ref.slice(colon + 1) : "";
      // Wersja z .env, np. ghcr.io/immich-app/immich-server:${IMMICH_VERSION:-release}.
      const tagVar = tag.match(/^\$\{([A-Za-z_][A-Za-z0-9_]*)(?::?-([^}]*))?\}$/);
      if (tagVar) {
        const key = tagVar[1];
        const value = key in envValues ? envValues[key] : (tagVar[2] || "");
        if (!value || value === "latest" || value === "release") {
          const found = await getStableTags(ref.slice(0, colon));
          const latest = Array.isArray(found.tags) && found.tags.length ? found.tags[found.tags.length - 1] : null;
          if (latest && key in envValues) {
            envText = setEnvValue(envText, key, latest);
            envValues[key] = latest;
            note(`.env: ${key} „${value || "brak"}” → ${latest} (stała wersja — działają aktualizacje).`, "env_version", { key, old: value || "", new: latest });
          } else if (latest) {
            svc.set("image", `${ref.slice(0, colon)}:${latest}`);
            note(`${serviceName}: wersja „${value || "brak"}” → ${latest} (stała wersja — działają aktualizacje).`, "version_set", { service: serviceName, old: value || "", new: latest });
          } else {
            note(`${serviceName}: nie udało się ustalić numeru wersji obrazu — zostaje „${value || "latest"}”.`, "version_unknown", { service: serviceName, old: value || "latest" });
          }
        }
      } else if (!tag || tag === "latest") {
        const repo = colon >= 0 ? ref.slice(0, colon) : ref;
        const found = await getStableTags(repo);
        const latest = Array.isArray(found.tags) && found.tags.length ? found.tags[found.tags.length - 1] : null;
        if (latest) {
          svc.set("image", `${repo}:${latest}`);
          note(`${serviceName}: wersja „${tag || "brak"}” → ${latest} (stała wersja — działają aktualizacje i wiadomo, co jest zainstalowane).`, "version_pinned", { service: serviceName, old: tag || "", new: latest });
        } else {
          note(`${serviceName}: nie udało się ustalić numeru wersji obrazu — zostaje „${tag || "latest"}”.`, "version_unknown", { service: serviceName, old: tag || "latest" });
        }
      }
    }

    if (!svc.has("container_name")) {
      const containerName = multi ? `${name}-${serviceName}` : name;
      svc.set("container_name", containerName);
      note(`${serviceName}: nazwa kontenera „${containerName}” (czytelna w alertach i Statusie).`, "container_name", { service: serviceName, name: containerName });
    }

    if (!svc.has("restart")) {
      svc.set("restart", "unless-stopped");
      note(`${serviceName}: automatyczny start po restarcie serwera (restart: unless-stopped).`, "restart", { service: serviceName });
    }

    const environment = svc.get("environment");
    if (YAML.isMap(environment)) {
      if (!environment.has("TZ")) { environment.set("TZ", tz); note(`${serviceName}: strefa czasowa ${tz} (TZ).`, "timezone", { service: serviceName, tz }); }
    } else if (YAML.isSeq(environment)) {
      if (!environment.items.some((e) => String(e?.value ?? e).startsWith("TZ="))) { environment.add(`TZ=${tz}`); note(`${serviceName}: strefa czasowa ${tz} (TZ).`, "timezone", { service: serviceName, tz }); }
    } else if (!environment) {
      svc.set("environment", doc.createNode({ TZ: tz }));
      note(`${serviceName}: strefa czasowa ${tz} (TZ).`, "timezone", { service: serviceName, tz });
    }

    const volumes = svc.get("volumes");
    if (YAML.isSeq(volumes)) {
      volumes.items.forEach((entry, index) => {
        if (YAML.isMap(entry)) {
          const source = entry.get("source");
          if (!source) return;
          const target = adaptSource(source, serviceName);
          if (target) { entry.set("type", "bind"); entry.set("source", target); }
          return;
        }
        const text = String(entry?.value ?? entry);
        const parts = text.split(":");
        if (parts.length < 2) return;           // sam folder w kontenerze — bez zmian
        const target = adaptSource(parts[0], serviceName);
        if (target) volumes.set(index, [target, ...parts.slice(1)].join(":"));
      });
    }

    const ports = svc.get("ports");
    if (YAML.isSeq(ports)) {
      for (let index = 0; index < ports.items.length; index++) {
        const entry = ports.items[index];
        if (YAML.isMap(entry)) {
          const published = Number(entry.get("published"));
          if (!published) continue;
          if (await isBusy(published)) {
            const free = await freePort();
            if (free) { note(`${serviceName}: port ${published} zajmuje ${used.get(published) || "inna usługa"} → ${free}.`, "port_moved", { service: serviceName, port: published, by: used.get(published) || "", free }); entry.set("published", free); taken.add(free); }
            else note(`${serviceName}: port ${published} jest zajęty, a w zakresie ${range} nie ma wolnego — zmień go ręcznie.`, "port_no_free", { service: serviceName, port: published, range });
          } else taken.add(published);
          continue;
        }
        const parsed = parsePortEntry(String(entry?.value ?? entry));
        if (!parsed) continue;
        if (await isBusy(parsed.hostPort)) {
          const free = await freePort();
          if (free) {
            note(`${serviceName}: port ${parsed.hostPort} zajmuje ${used.get(parsed.hostPort) || "inna usługa"} → ${free}.`, "port_moved", { service: serviceName, port: parsed.hostPort, by: used.get(parsed.hostPort) || "", free });
            ports.set(index, formatPortEntry({ ...parsed, hostPort: free }));
            taken.add(free);
          } else note(`${serviceName}: port ${parsed.hostPort} jest zajęty, a w zakresie ${range} nie ma wolnego — zmień go ręcznie.`, "port_no_free", { service: serviceName, port: parsed.hostPort, range });
        } else taken.add(parsed.hostPort);
      }
    }
  }

  // Wolumeny nazwane zamienione na foldery — znikają z listy na dole compose.
  if (YAML.isMap(topVolumes)) {
    for (const volume of convertedVolumes) if (!keptVolumes.has(volume)) topVolumes.delete(volume);
    if (!topVolumes.items.length) doc.delete("volumes");
  }

  return {
    compose: doc.toString({ lineWidth: 0 }),
    env: envText,
    changes,
    changeCodes,
    ports: [...taken].sort((a, b) => a - b)
  };
}

function installerCheckName(name) {
  if (!APP_NAME_RE.test(name)) return codedError("app_name_invalid", "Nazwa: małe litery, cyfry, „-” lub „_” (np. immich, paperless-ngx).");
  if (fs.existsSync(path.join(HOST_APPS_DIR, name))) return codedError("app_name_exists", `Aplikacja „${name}” już jest na serwerze (folder app/${name}). Wybierz inną nazwę.`, { name });
  return null;
}

app.post("/api/apps/installer/adapt", requirePin, async (req, res) => {
  try {
    const name = normalizeText(req.body?.name).toLowerCase();
    const problem = installerCheckName(name);
    if (problem) return apiError(res, 400, problem.code, problem.message, problem.vars);
    const range = /^\d{1,5}-\d{1,5}$/.test(String(req.body?.range || "")) ? req.body.range : "3000-3099";
    const host = normalizeText(req.body?.host);
    const result = await adaptCompose({ name, compose: req.body?.compose, env: req.body?.env, range, host, timeZone: req.body?.timeZone });
    res.json({ ok: true, ...result });
  } catch (error) {
    apiError(res, 400, error.code || "apps_error", error.message, error.vars || { error: error.message });
  }
});

app.post("/api/apps/installer/commit", requirePin, (req, res) => {
  try {
    const name = normalizeText(req.body?.name).toLowerCase();
    const problem = installerCheckName(name);
    if (problem) return apiError(res, 400, problem.code, problem.message, problem.vars);
    const compose = String(req.body?.compose || "");
    const doc = YAML.parseDocument(compose);
    if (doc.errors.length) return apiError(res, 400, "compose_error", `Compose ma błąd: ${doc.errors[0].message}`, { error: doc.errors[0].message });
    releaseUnpickedAppsRequest();
    if (appsBusy()) return apiError(res, 409, "apps_busy_install", "Serwer jeszcze zakłada poprzednią aplikację — chwilę poczekaj.");
    writeJsonFile(APPS_STATE_FILE, { stan: "trwa", nazwa: name, rodzaj: "instalacja", procent: 0, etap: "Czekam na serwer…", etap_kod: "waiting", czas: new Date().toISOString() });
    writeJsonFile(APPS_REQUEST_FILE, { akcja: "zaloz", nazwa: name, compose, env: String(req.body?.env || ""), zlecono: new Date().toISOString() });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// Uruchomienie aplikacji, która ma już swój compose: „Spróbuj ponownie” po nieudanym starcie i „Cofnij”.
function requestAppStart(name) {
  writeJsonFile(APPS_STATE_FILE, { stan: "trwa", rodzaj: "uruchomienie", nazwa: name, procent: 0, etap: "Czekam na serwer…", etap_kod: "waiting", czas: new Date().toISOString() });
  writeJsonFile(APPS_REQUEST_FILE, { akcja: "uruchom", nazwa: name, zlecono: new Date().toISOString() });
}

app.post("/api/apps/start", requirePin, (req, res) => {
  try {
    const name = normalizeText(req.body?.name).toLowerCase();
    if (!APP_NAME_RE.test(name) || !findComposeFile(name)) return apiError(res, 404, "compose_not_found", `Nie znaleziono pliku compose w ${path.join(HOST_APPS_DIR, name)}.`, { path: path.join(HOST_APPS_DIR, name) });
    releaseUnpickedAppsRequest();
    if (appsBusy()) return apiError(res, 409, "apps_busy", "Trwa inna praca z aplikacjami — poczekaj na jej koniec.");
    requestAppStart(name);
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// Aktualizacja aplikacji przez serwer (krok 2, Darek 9.11.2026): kopia aplikacji → nowa wersja →
// pobranie i uruchomienie → sprawdzenie → przy błędzie powrót z danymi. Robi to zadanie if-aplikacje.
app.post("/api/apps/update", requirePin, async (req, res) => {
  try {
    const container = normalizeText(req.body?.container);
    const tag = normalizeText(req.body?.tag);
    if (DOCKER_VERSION_EXCLUDE.has(container)) return apiError(res, 400, "app_excluded", "Ten kontener jest wykluczony z aktualizacji przez ten panel.");
    if (!tag || !isStableTag(tag)) return apiError(res, 400, "app_bad_version", "Niepoprawny numer wersji.");
    const { stack, service } = await containerStackAndService(container);
    if (!APP_NAME_RE.test(stack) || !isSafeName(service)) return apiError(res, 400, "app_bad_name", "Niepoprawna nazwa kontenera lub stosu.");
    const composePath = findComposeFile(stack);
    if (!composePath) return apiError(res, 404, "compose_not_found", `Nie znaleziono pliku compose w ${path.join(HOST_APPS_DIR, stack)}.`, { path: path.join(HOST_APPS_DIR, stack) });
    releaseUnpickedAppsRequest();
    if (appsBusy()) {
      return apiError(res, 409, "apps_busy", "Trwa inna praca z aplikacjami — poczekaj na jej koniec.");
    }
    if ((readJsonFile(BACKUP_STATE_FILE) || {}).stan === "trwa") return apiError(res, 409, "backup_running", "Trwa kopia zapasowa albo przywracanie — poczekaj na jej koniec.");
    const { text, updated } = setServiceImageTag(fs.readFileSync(composePath, "utf8"), service, tag);
    if (!updated) return apiError(res, 404, "image_line_not_found", `Nie znaleziono linii "image:" dla serwisu "${service}" w ${stack}/${path.basename(composePath)}.`, { service, file: `${stack}/${path.basename(composePath)}` });
    // Kopia przed aktualizacją — gdy kopia zapasowa jest ustawiona (i użytkownik jej nie wyłączył).
    const kopia = Boolean((readJsonFile(BACKUP_SETTINGS_FILE) || {}).dysk) && req.body?.kopia !== false;
    writeJsonFile(APPS_STATE_FILE, { stan: "trwa", rodzaj: "aktualizacja", nazwa: stack, procent: 0, etap: "Czekam na serwer…", etap_kod: "waiting", czas: new Date().toISOString() });
    writeJsonFile(APPS_REQUEST_FILE, { akcja: "aktualizuj", stos: stack, kontener: container, tag, compose: text, kopia, zlecono: new Date().toISOString() });
    res.json({ ok: true, stack, kopia });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

function appsJobStatus() {
  releaseUnpickedAppsRequest();
  const state = readJsonFile(APPS_STATE_FILE) || { stan: "brak" };
  // Karteczka leży długo — zadanie if-aplikacje na serwerze nie działa.
  const waiting = fs.existsSync(APPS_REQUEST_FILE) ? Date.now() - fs.statSync(APPS_REQUEST_FILE).mtimeMs : 0;
  return { ok: true, ...state, serwerNieOdpowiada: waiting > 30000, czekaNaSerwer: waiting > 0 };
}

app.get("/api/apps/installer/status", requirePin, (req, res) => res.set("cache-control", "no-store").json(appsJobStatus()));

// [Przerwij] (Darek 10.12.2026): zdejmuje zlecenie, którego serwer jeszcze nie odebrał — nic się nie zmienia.
// Zadania, które już ruszyło, nie przerywamy (mogłoby zostawić Sambę albo aplikację w połowie zmiany).
app.post("/api/apps/request/cancel", requirePin, (req, res) => {
  const state = readJsonFile(APPS_STATE_FILE) || {};
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  let dir = path.join(CONFIG_DIR, "aplikacje-kopie", `${stamp}-przerwane`);
  for (let n = 2; fs.existsSync(dir); n += 1) dir = path.join(CONFIG_DIR, "aplikacje-kopie", `${stamp}-przerwane-${n}`);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, path.basename(APPS_REQUEST_FILE));
  try {
    fs.renameSync(APPS_REQUEST_FILE, target);
  } catch {
    try { fs.rmdirSync(dir); } catch {}
    if (state.stan === "trwa") return apiError(res, 409, "apps_cancel_started", "Serwer już wykonuje to zadanie — nie da się go przerwać, poczekaj na koniec.");
    return res.json({ ok: true, nothing: true });
  }
  const moved = readJsonFile(target);
  if (moved && moved.haslo !== undefined) writeJsonFile(target, { ...moved, haslo: "(usunięte)" });
  if (state.stan === "trwa") {
    writeJsonFile(APPS_STATE_FILE, {
      stan: "blad", rodzaj: state.rodzaj, nazwa: state.nazwa, komunikat_kod: "cancelled",
      komunikat: "Przerwane — serwer nie odebrał zlecenia, nic nie zostało zmienione.", czas: new Date().toISOString()
    });
  }
  res.json({ ok: true });
});

// ─── Dyski, udziały sieciowe i Samba (v0.8.0; do 0.7.15 był to panel Quantum) ─────────────────
// Zmiany robi serwer (root): karteczka aplikacje-zlecenie.json dla zadania if-aplikacje, wynik w aplikacje-stan.json.
// Spis dysków i udziałów z nazwami i kolorami: dyski.json (pisze zadanie). Do pierwszego odświeżenia czytamy stary spis
// panelu Quantum, żeby nazwy i kolory nie zniknęły.
const DISKS_FILE = path.join(CONFIG_DIR, "dyski.json");
const OLD_DISKS_FILE = path.join(HOST_APPS_DIR, "quantum", "if-quantum.json");
const SIEC_SHARES_FILE = path.join(CONFIG_DIR, "siec-udzialy.json");   // udziały urządzeń z kręgu (bez haseł)
const readDiskList = () => readJsonFile(fs.existsSync(DISKS_FILE) ? DISKS_FILE : OLD_DISKS_FILE) || {};

function serverDisks() {
  const list = readDiskList().dyski;
  return (Array.isArray(list) ? list : []).filter((d) => /^[a-z0-9][a-z0-9_-]{0,39}$/.test(String(d?.id || "")))
    .map((d) => ({ id: d.id, path: String(d.sciezka || ""), name: String(d.zrodlo || ""),
      net: d.siec && typeof d.siec === "object"
        ? { ip: String(d.siec.ip || ""), share: String(d.siec.udzial || ""), device: String(d.siec.urzadzenie || "") } : null }));
}

// Urządzenia z kręgu, które mają SMB, i ich udziały (po „Połącz”).
function netDevices() {
  const known = readJsonFile(SIEC_SHARES_FILE)?.urzadzenia || {};
  return siecRead().krag.filter((u) => Array.isArray(u.co) && u.co.includes("smb") && siecValidIp(String(u.ip || ""))).map((u) => {
    const k = known[u.ip] && typeof known[u.ip] === "object" ? known[u.ip] : null;
    return { ip: u.ip, name: String(u.nazwa || u.ip), login: String(k?.login || ""),
      shares: Array.isArray(k?.udzialy) ? k.udzialy.map(String) : null, checkedAt: Date.parse(k?.sprawdzono) || null };
  });
}

// Wszystkie urządzenia z Sambą: z kręgu i z ostatniego przeszukania sieci, z ich udziałami (Darek 25.12.2026:
// „ma sprawdzać wszystko, co działa z Sambą, bez względu na serwer”). Udziały zna tylko urządzenie z podanym loginem.
function sambaDevices() {
  const { krag, skan } = siecRead();
  const known = readJsonFile(SIEC_SHARES_FILE)?.urzadzenia || {};
  const own = (skan?.urzadzenia || []).filter((u) => u.ten).map((u) => u.ip);
  const all = new Map();
  for (const u of [...krag, ...(skan?.urzadzenia || [])]) {
    if (Array.isArray(u?.co) && u.co.includes("smb") && siecValidIp(String(u.ip || "")) && !own.includes(u.ip) && !all.has(u.ip)) all.set(u.ip, u);
  }
  // Bez zapisanego hasła i włączonych folderów pokazujemy tylko to, co odpowiedziało przy ostatnim przeszukaniu sieci.
  const alive = skan ? new Set((skan.urzadzenia || []).map((u) => u.ip)) : null, used = new Set(serverDisks().map((d) => d.net?.ip).filter(Boolean));
  return [...all.values()].filter((u) => !alive || alive.has(u.ip) || known[u.ip]?.login || used.has(u.ip)).map((u) => {
    const k = known[u.ip] && typeof known[u.ip] === "object" ? known[u.ip] : {};
    return { ip: u.ip, name: String(u.nazwa || u.ip), login: String(k.login || ""), circle: krag.some((m) => m.ip === u.ip),
      errorCode: String(k.blad_kod || ""), checkedAt: Date.parse(k.sprawdzono) || null,
      shares: (Array.isArray(k.udzialy) ? k.udzialy : []).map((name) => ({ name: String(name), state: String(k.stany?.[name] || "") })) };
  });
}

// Karteczka dla if-aplikacje — gdy nic innego nie trwa. Zwraca opis błędu albo null.
function serverRequest(res, job, data) {
  releaseUnpickedAppsRequest();
  // Odświeżenie, gdy już czeka inne odświeżenie — nic nie dokładamy.
  if (!job && APPS_BACKGROUND_SCANS.includes(data.akcja) && APPS_BACKGROUND_SCANS.includes(appsWaitingRequest()?.akcja)) return true;
  if (appsBusy()) {
    apiError(res, 409, "apps_busy", "Trwa inna praca z aplikacjami — poczekaj na jej koniec.");
    return false;
  }
  if ((readJsonFile(BACKUP_STATE_FILE) || {}).stan === "trwa") {
    apiError(res, 409, "backup_running", "Trwa kopia zapasowa albo przywracanie — poczekaj na jej koniec.");
    return false;
  }
  if (job) writeJsonFile(APPS_STATE_FILE, { stan: "trwa", rodzaj: job, nazwa: "serwer", procent: 0, etap: "Czekam na serwer…", etap_kod: "waiting", czas: new Date().toISOString() });
  writeJsonFile(APPS_REQUEST_FILE, { ...data, zlecono: new Date().toISOString() });
  return true;
}

// ── Udziały sieciowe (Darek 10.12.2026) ──
// „Połącz”: login i hasło do urządzenia z kręgu → zadanie serwera zapamiętuje je u siebie (tylko root)
// i zapisuje listę udziałów. Bez hasła — odświeżenie listy zapamiętanym loginem.
app.post("/api/siec/udzialy/connect", requirePin, (req, res) => {
  const ip = String(req.body?.ip || "");
  if (!netDevices().some((d) => d.ip === ip)) return apiError(res, 404, "net_not_in_circle", "Tego urządzenia nie ma w kręgu — odśwież stronę.");
  const login = String(req.body?.login || "").trim();
  const password = String(req.body?.password || "");
  if (password) {
    if (!/^[A-Za-z0-9._@-]{1,64}$/.test(login) || password.length > 128 || /[\r\n\u0000]/.test(password)) {
      return apiError(res, 400, "net_bad_login", "Podaj login (litery, cyfry, . _ @ -) i hasło do urządzenia.");
    }
    return sambaJob(res, "siec_polacz", { ip, login, haslo: password });
  }
  if (!readJsonFile(SIEC_SHARES_FILE)?.urzadzenia?.[ip]) return apiError(res, 400, "net_bad_login", "Podaj login i hasło do urządzenia.");
  sambaJob(res, "siec_polacz", { ip });
});

// Jeden krok zamiast dwóch (Darek 26.12.2026): gdy serwer skończy podłączać albo odłączać udział, lista folderów IF-Plików
// zmienia się od razu, także przy zamkniętej stronie. Nieudane zlecenie niczego na liście nie zmienia.
let netPending = null;
function netSettle() {
  if (!netPending) return;
  const state = readJsonFile(APPS_STATE_FILE) || {};
  const { job, done, until, timer } = netPending;
  if (state.stan === "trwa" && state.rodzaj === job && Date.now() < until) return;
  clearInterval(timer);
  netPending = null;
  if (state.stan !== "gotowe" || state.rodzaj !== job) return;
  try { done(); } catch (error) { console.error("Udziały sieciowe, lista folderów:", error.message); }
}
function netAfterJob(job, done) {
  if (netPending) clearInterval(netPending.timer);
  netPending = { job, done, until: Date.now() + 5 * 60 * 1000, timer: setInterval(netSettle, 1000) };
}

// Włączenie folderu: udział z listy urządzenia → /mnt/siec/<id> na serwerze i na listę folderów IF-Plików.
app.post("/api/siec/udzialy/add", requirePin, (req, res) => {
  const ip = String(req.body?.ip || ""), share = String(req.body?.share || "");
  if (!netDevices().find((d) => d.ip === ip)?.shares?.includes(share)) {
    return apiError(res, 400, "net_share_unknown", "Tego udziału nie ma na liście urządzenia — połącz się jeszcze raz.");
  }
  if (serverDisks().some((d) => d.net?.ip === ip && d.net?.share === share)) return apiError(res, 409, "net_share_exists", "Ten udział jest już podłączony.");
  if (sambaJob(res, "siec_dodaj", { ip, udzial: share })) netAfterJob("siec_dodaj", () => {
    const disk = serverDisks().find((d) => d.net?.ip === ip && d.net?.share === share);
    if (disk) plikiModule.showFolder(disk.path);
  });
});

app.post("/api/siec/udzialy/remove", requirePin, (req, res) => {
  const id = String(req.body?.id || "");
  const disk = serverDisks().find((d) => d.net && d.id === id);
  if (!disk) return apiError(res, 404, "net_share_missing", "Tego udziału nie ma już na liście — odśwież stronę.");
  if (sambaJob(res, "siec_usun", { id })) netAfterJob("siec_usun", () => plikiModule.hideFolder(disk.path));
});

// Udział podłączony wcześniej, którego nie ma w „Pliki”: sam wpis na listę, bez pracy serwera.
app.post("/api/siec/udzialy/show", requirePin, (req, res) => {
  const disk = serverDisks().find((d) => d.net && d.id === String(req.body?.id || ""));
  if (!disk) return apiError(res, 404, "net_share_missing", "Tego udziału nie ma już na liście — odśwież stronę.");
  plikiModule.showFolder(disk.path);
  res.json({ ok: true });
});

app.post("/api/siec/udzialy/retry", requirePin, (req, res) => { sambaJob(res, "siec_ponow", {}); });

// ── Samba tego serwera ──
const SAMBA_FILE = path.join(CONFIG_DIR, "samba.json");
const OLD_SAMBA_FILE = path.join(CONFIG_DIR, "quantum-samba.json");   // sprzed v0.8.0, do pierwszego odświeżenia

function sambaScan() {
  const s = readJsonFile(fs.existsSync(SAMBA_FILE) ? SAMBA_FILE : OLD_SAMBA_FILE) || {};
  return {
    checkedAt: Date.parse(s.sprawdzono) || null, running: Boolean(s.dziala),
    accounts: Array.isArray(s.konta) ? s.konta.map(String) : [],
    shares: Array.isArray(s.udzialy) ? s.udzialy.map(String) : [],
    registry: (Array.isArray(s.rejestr) ? s.rejestr : []).filter((u) => u && typeof u.nazwa === "string").map((u) => ({
      name: u.nazwa, path: String(u.sciezka || ""), accounts: Array.isArray(u.konta) ? u.konta.map(String) : [],
      enabled: u.wlaczony !== false, state: String(u.stan || ""), note: String(u.opis || ""), readOnly: u.tylko_odczyt !== false
    })),
    can: Array.isArray(s.umie) ? s.umie.map(String) : [],
    homes: (Array.isArray(s.domowe) ? s.domowe : []).map((u) => ({ name: String(u?.nazwa || ""), path: String(u?.sciezka || "") })),
    error: s.blad || "", errorCode: s.blad_kod || ""
  };
}

// „Gdzie, ale krótko” (Darek 10.12): Home · tester/kiosk, DATA120 · homelab; pełna ścieżka w podpowiedzi.
function sambaWhere(home, full) {
  const places = [...(home ? [{ root: home, label: "Home" }] : []), ...serverDisks().filter((d) => d.path).map((d) => ({ root: d.path, label: d.name }))];
  const hit = places.filter((p) => full === p.root || full.startsWith(`${p.root}/`)).sort((a, b) => b.root.length - a.root.length)[0];
  if (hit) return `${hit.label} · ${full.slice(hit.root.length + 1) || "/"}`;
  const parts = full.split("/").filter(Boolean);
  return parts.length >= 2 ? `${parts[parts.length - 2]} · ${parts[parts.length - 1]}` : full;
}

// Konta i udziały Samby czyta serwer (root) — zapisuje samba.json.
app.get("/api/samba", requirePin, async (req, res) => {
  try {
    res.set("cache-control", "no-store");
    netSettle();
    const samba = sambaScan();
    const home = await hostDockerDir().then((dir) => path.join(path.dirname(dir), "pliki")).catch(() => "");
    samba.registry = samba.registry.map((u) => ({ ...u, where: sambaWhere(home, u.path) }));
    const attached = serverDisks().filter((d) => d.net), health = await plikiModule.diskHealth(attached);
    res.json({ ok: true, samba, devices: sambaDevices(), filesOn: loadDashboardSettings().filesEnabled === true, attached: attached.map((d) => ({ id: d.id, name: d.name, ...d.net, health: health[d.id] || "",
      shown: plikiModule.isShown(d.path), used: samba.registry.filter((u) => u.path === d.path || u.path.startsWith(`${d.path}/`)).map((u) => u.name) })) });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.post("/api/samba/scan", requirePin, (req, res) => {
  if (!serverRequest(res, null, { akcja: "samba_skanuj" })) return;
  res.json({ ok: true });
});

// ── Użytkownicy SMB (kafel w Home) i Udziały SMB (Darek 10.12.2026) — Samba TEGO serwera ──
// Wszystko robi zadanie if-aplikacje (root). Hasło jedzie tylko w karteczce (plik 600), którą zadanie
// od razu kasuje; nie trafia do pliku stanu ani do kopii nieodebranych zleceń.
const SAMBA_NEW_LOGIN = /^[a-z_][a-z0-9_-]{0,31}$/;

function sambaPassword(req, res) {
  const password = String(req.body?.password || "");
  if (!password || password.length > 128 || /[\r\n\u0000]/.test(password)) {
    apiError(res, 400, "samba_bad_password", "Hasło nie może być puste (do 128 znaków).");
    return null;
  }
  return password;
}

function sambaJob(res, job, data) {
  if (!serverRequest(res, job, { akcja: job, ...data })) return false;
  if (data.haslo !== undefined) {
    try { fs.chmodSync(APPS_REQUEST_FILE, 0o600); } catch { /* zadanie mogło już odebrać */ }
  }
  res.json({ ok: true });
  return true;
}

// Świeży odczyt Samby bez czekania (IF-Pliki). Najwyżej raz na 5 s: systemd zatrzymuje zadanie uruchomione więcej niż 5 razy
// w 10 s i wtedy nie działa już żadne zlecenie ze strony (iflab, 26.12.2026). Prośba w trakcie przerwy albo innej pracy czeka na swoją kolej.
const SAMBA_RESCAN_MS = 5000;
let sambaRescanAt = 0, sambaRescanTimer = null;
function sambaRescan() {
  if (sambaRescanTimer) return;
  const busy = appsBusy() || (readJsonFile(BACKUP_STATE_FILE) || {}).stan === "trwa";
  const wait = busy ? 10000 : sambaRescanAt + SAMBA_RESCAN_MS - Date.now();
  if (wait > 0) {
    sambaRescanTimer = setTimeout(() => { sambaRescanTimer = null; sambaRescan(); }, wait);
    sambaRescanTimer.unref();
    return;
  }
  sambaRescanAt = Date.now();
  if (!fs.existsSync(APPS_REQUEST_FILE)) writeJsonFile(APPS_REQUEST_FILE, { akcja: "samba_skanuj", zlecono: new Date().toISOString() });
}

app.post("/api/samba/user/add", requirePin, (req, res) => {
  const login = String(req.body?.login || "").trim();
  if (!SAMBA_NEW_LOGIN.test(login) || ["root", "default"].includes(login)) {   // default = wzór profilu
    return apiError(res, 400, "samba_bad_login", "Nazwa konta: małe litery, cyfry, „-” i „_”, do 32 znaków, na początku litera.");
  }
  if (sambaScan().accounts.includes(login)) return apiError(res, 409, "samba_account_exists", `Konto Samby „${login}” już jest.`, { login });
  const password = sambaPassword(req, res);
  if (password === null) return;
  // Profil z wzoru i bez dawnych praw, zanim konto powstanie. Gdy się nie uda, konta nie zakładamy.
  try { plikiModule.newAccount(login); kontoModule.newAccount(login); } catch (error) {
    console.error("Konto: nie udało się przygotować profilu:", error.message);
    return apiError(res, 500, "user_error", "Nie udało się. Spróbuj jeszcze raz.");
  }
  sambaJob(res, "samba_konto_dodaj", { login, haslo: password });
});

app.post("/api/samba/user/password", requirePin, (req, res) => {
  const login = String(req.body?.login || "");
  if (!sambaScan().accounts.includes(login)) return apiError(res, 404, "samba_share_account", `Nie ma konta Samby „${login}” — odśwież stronę.`, { konto: login });
  const password = sambaPassword(req, res);
  if (password === null) return;
  if (sambaJob(res, "samba_konto_haslo", { login, haslo: password })) kontoModule.endLogin(login, req);
});

app.post("/api/samba/user/remove", requirePin, (req, res) => {
  const login = String(req.body?.login || "");
  if (!sambaScan().accounts.includes(login)) return apiError(res, 404, "samba_share_account", `Nie ma konta Samby „${login}” — odśwież stronę.`, { konto: login });
  if (plikiModule.lastAdmin(login)) return apiError(res, 409, "files_last_admin", "Musi zostać co najmniej jeden Admin.");
  if (sambaJob(res, "samba_konto_usun", { login })) kontoModule.endLogin(login, req);
});

app.post("/api/samba/share/toggle", requirePin, (req, res) => {
  const name = String(req.body?.name || "");
  if (!sambaScan().registry.some((u) => u.name === name)) return apiError(res, 404, "samba_share_missing", `Nie ma udziału „${name}” — odśwież stronę.`, { nazwa: name });
  sambaJob(res, "samba_udzial_wlacz", { nazwa: name, wlaczony: Boolean(req.body?.enabled) });
});

app.post("/api/samba/share/remove", requirePin, (req, res) => {
  const name = String(req.body?.name || "");
  if (!sambaScan().registry.some((u) => u.name === name)) return apiError(res, 404, "samba_share_missing", `Nie ma udziału „${name}” — odśwież stronę.`, { nazwa: name });
  sambaJob(res, "samba_udzial_usun", { nazwa: name });
});

// ─── Kopia zapasowa (robi ją serwer: zadanie if-backup, uruchamiane przez if-backup.path) ─────
// Strona zostawia w CONFIG_DIR „karteczkę” backup-zlecenie.json; serwer odpowiada plikami
// backup-dyski.json (dyski i szacunek wielkości) — strona tylko czyta i zapisuje ustawienia.
// ── Powiadomienia — samolocik obok dzwonka (Darek 10.12.2026) ──────────────────────────────────
// Dwa rodzaje (zakładki w Zapleczu): „poczta” (konta z kafla Poczta w Konfiguracjach — jeszcze nie ma)
// i „admin”: komunikaty serwera i stałe udziały Samby tego serwera.
// Powiadomienie jest na liście, dopóki jest udział albo dopóki admin go nie skasuje (X, „Wyczyść wszystkie” —
// znika tylko wpis, udział zostaje). Każda zakładka ma swój tryb (Darek 10.12.2026, domyślnie ręczny):
//   ręczny — licznik = cała lista; spada tylko po skasowaniu wpisów;
//   auto   — licznik = jeszcze niewidziane; wyjście z zakładki zapisuje je jako widziane.
// Stan: powiadomienia.json — { tryb: { admin: "reczny"|"auto" }, widziane: { admin: [id] }, usuniete: { admin: [id] },
//   pierwszy: { id: data pierwszego zauważenia } }.
const NOTIF_FILE = path.join(CONFIG_DIR, "powiadomienia.json");
const NOTIF_KINDS = ["mail", "admin", "files"];   // files — zmiany i błędy w IF-Plikach (pliki-dziennik.js), Darek 25.12.2026
const NOTIF_MODES = ["reczny", "auto"];
const NOTIF_CACHE_MS = 60 * 1000;
const NOTIF_ID = /^(udzial|komunikat|stan|plik|notatka):[^\u0000-\u001f]{1,200}$/;
// Komunikaty serwera (v0.7.6, Darek 10.12.2026): koniec instalacji, koniec aktualizacji, później skanowanie zdjęć, OCR…
// Każdy komunikat to plik config/komunikaty/<nazwa>.json, który dopisuje if-server (albo inna praca serwera):
//   { "kod": "storage_done", "zmienne": { "nazwa": "…" }, "wazne": true, "czas": "2026-12-10T…" }
// Tekst strona bierze z pliku języka (admin.notifications.msg.<kod>), więc komunikat jest po polsku i po angielsku.
// Ważne (wazne: true) są na czerwono. X przy komunikacie usuwa jego plik (np. z hasłem pierwszego logowania).
const NOTIF_MSG_DIR = path.join(CONFIG_DIR, "komunikaty");
const NOTIF_MSG_FILE = /^[a-z0-9][a-z0-9_-]{0,79}\.json$/;
const NOTIF_MSG_CODE = /^[a-z][a-z0-9_]{0,59}$/;

function notifMessages() {
  let files = [];
  try { files = fs.readdirSync(NOTIF_MSG_DIR).filter((f) => NOTIF_MSG_FILE.test(f)); } catch { return []; }
  const list = [];
  for (const file of files.slice(0, 200)) {
    const data = readJsonFile(path.join(NOTIF_MSG_DIR, file));
    if (!data || !NOTIF_MSG_CODE.test(String(data.kod || ""))) continue;
    data.kod = data.kod.replace(/^quantum_storage_/, "storage_");   // wpisy sprzed v0.8.0
    if (data.kod.startsWith("quantum_")) continue;                  // komunikaty usuniętego panelu Quantum
    const vars = {};
    for (const [key, value] of Object.entries(data.zmienne && typeof data.zmienne === "object" ? data.zmienne : {}).slice(0, 20)) {
      if (/^[a-z][a-z0-9_]{0,39}$/i.test(key) && ["string", "number"].includes(typeof value)) vars[key] = String(value).slice(0, 300);
    }
    list.push({ id: `komunikat:${file.slice(0, -5)}`, kind: "message", code: data.kod, vars,
      important: data.wazne === true, time: typeof data.czas === "string" ? data.czas : "" });
  }
  // Ważne na górze, w każdej grupie najnowsze pierwsze.
  return list.sort((a, b) => (b.important - a.important) || String(b.time).localeCompare(String(a.time)));
}

// X przy komunikacie: jego plik znika (tylko pliki z folderu komunikatów, nazwa sprawdzona jak przy odczycie).
function notifRemoveMessages(ids) {
  for (const id of ids) {
    if (!id.startsWith("komunikat:")) continue;
    const file = `${id.slice("komunikat:".length)}.json`;
    if (!NOTIF_MSG_FILE.test(file)) continue;
    try { fs.rmSync(path.join(NOTIF_MSG_DIR, file), { force: true }); } catch {}
  }
}
const notifCache = { at: 0, data: null, pending: null };

function notifState() {
  const s = readJsonFile(NOTIF_FILE);
  if (!s || typeof s !== "object") return null;
  const lists = (o) => Object.fromEntries(NOTIF_KINDS.map((k) => [k, Array.isArray(o?.[k]) ? o[k].map(String) : []]));
  const modes = s.tryb && typeof s.tryb === "object" ? s.tryb : {};
  return {
    tryb: Object.fromEntries(NOTIF_KINDS.map((k) => [k, NOTIF_MODES.includes(modes[k]) ? modes[k] : "reczny"])),
    widziane: lists(s.widziane),
    usuniete: lists(s.usuniete),
    pierwszy: s.pierwszy && typeof s.pierwszy === "object" ? s.pierwszy : {}
  };
}

// Ostrzeżenie „na żywo” (bez pliku): udział sieciowy albo dysk używany w IF-Plikach, który nie jest podłączony. Znika samo.
async function notifDisksLost() {
  if ((readJsonFile(APPS_STATE_FILE) || {}).stan === "trwa") return [];
  const disks = serverDisks().filter((d) => d.net || plikiModule.usesDisk(d.path));
  const health = await plikiModule.diskHealth(disks);
  return disks.filter((d) => ["missing", "offline"].includes(health[d.id])).map((d) => ({
    id: `stan:dysk-${d.id}`, kind: "message", important: true, time: "",
    code: !d.net ? "disk_lost" : health[d.id] === "offline" ? "net_share_offline" : "net_share_lost",
    vars: { nazwa: d.name, miejsce: d.net ? `//${d.net.device || d.net.ip}/${d.net.share}` : d.path }
  }));
}

// Lista z serwera; sprawdzanie dysków trwa, więc pamiętane 60 s.
async function notifCollect() {
  const admin = [...await notifDisksLost().catch(() => []), ...notifMessages()];
  // Nowe wydanie instalatora i Startpage: jeden wpis na numer, znika sam po aktualizacji (Darek 26.12.2026).
  const program = ifServerUpdate();
  if (program) admin.unshift({ id: `stan:wydanie-${program.latest}`, kind: "message", code: "program_new", vars: program, important: false, time: "" });
  for (const u of sambaScan().registry) {
    admin.push({ id: `udzial:${u.name.toLowerCase()}`, kind: "share", name: u.name, path: u.path, accounts: u.accounts });
  }
  // Szybkie notatki z flagą „Administracja” — prośby domowników (Darek 27.12.2026). X chowa powiadomienie, notatka zostaje.
  if (loadDashboardSettings().notesEnabled === true) {
    for (const note of loadNotes().notes.filter((n) => n.admin)) {
      admin.unshift({ id: `notatka:${note.id}`, kind: "message", code: note.author ? "note_request" : "note_request_anon",
        vars: { autor: note.author || "", tekst: note.text }, important: false, time: note.created });
    }
  }
  return { admin, mail: [], errors: [] };
}

async function notifData(fresh = false) {
  let data = notifCache.data;
  if (fresh || !data || Date.now() - notifCache.at >= NOTIF_CACHE_MS) {
    if (!notifCache.pending) {
      notifCache.pending = notifCollect().then((collected) => {
        notifCache.data = collected;
        notifCache.at = Date.now();
        return collected;
      }).finally(() => { notifCache.pending = null; });
    }
    data = await notifCache.pending;
  }
  // Pliki są zawsze świeże (lista jest w pamięci strony).
  data = { ...data, files: plikiModule.notifications() };
  // Pierwsze uruchomienie: to, co już jest, liczy się jako widziane — licznik nie zaczyna od starych linków.
  // Przy każdym odczycie: data pierwszego zauważenia nowych, sprzątanie po tych, których już nie ma.
  const now = new Date().toISOString();
  const ids = Object.fromEntries(NOTIF_KINDS.map((k) => [k, data[k].map((n) => n.id)]));
  const old = notifState();
  const state = old || { ...notifEmpty(), widziane: Object.fromEntries(NOTIF_KINDS.map((k) => [k, [...ids[k]]])) };
  const all = NOTIF_KINDS.flatMap((k) => ids[k]);
  const pierwszy = Object.fromEntries(all.map((id) => [id, typeof state.pierwszy[id] === "string" ? state.pierwszy[id] : now]));
  const keep = (lists) => Object.fromEntries(NOTIF_KINDS.map((k) => [k, lists[k].filter((id) => ids[k].includes(id))]));
  const next = { tryb: state.tryb, widziane: keep(state.widziane), usuniete: keep(state.usuniete), pierwszy };
  if (!old || JSON.stringify(next) !== JSON.stringify(old)) writeJsonFile(NOTIF_FILE, next);
  // Skasowane wpisy nie wracają na listę (udział może dalej istnieć).
  const shown = Object.fromEntries(NOTIF_KINDS.map((k) => [k, data[k].filter((n) => !next.usuniete[k].includes(n.id))]));
  return { ...data, ...shown, state: next };
}

function notifCounts(data) {
  return Object.fromEntries(NOTIF_KINDS.map((k) => [k, data.state.tryb[k] === "auto"
    ? data[k].filter((n) => !data.state.widziane[k].includes(n.id)).length
      : data[k].length]));
}

function notifEmpty() {
  const each = (value) => Object.fromEntries(NOTIF_KINDS.map((k) => [k, value()]));
  return { tryb: each(() => "reczny"), widziane: each(() => []), usuniete: each(() => []), pierwszy: {} };
}

function notifStateOrNew() {
  return notifState() || notifEmpty();
}

function notifIds(req) {
  return Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 500).map(String).filter((id) => NOTIF_ID.test(id)) : [];
}

// Adres Cypht (poczta): stos z obrazem cypht/cypht i jego port na serwerze; strona składa adres z nazwy serwera.
function cyphtPort() {
  try {
    for (const stack of fs.readdirSync(HOST_APPS_DIR)) {
      if (!isSafeName(stack)) continue;
      const file = findComposeFile(stack);
      if (!file) continue;
      const services = YAML.parse(fs.readFileSync(file, "utf8"))?.services || {};
      for (const s of Object.values(services)) {
        if (!/(^|\/)cypht\/cypht(:|$)/.test(String(s?.image || ""))) continue;
        const port = (Array.isArray(s.ports) ? s.ports : [])
          .map((p) => (p && typeof p === "object" ? p.published : parsePortEntry(String(p))?.hostPort)).find(Boolean);
        if (/^\d{1,5}$/.test(String(port || "")) && isValidPort(Number(port))) return String(port);
      }
    }
  } catch { /* bez Cypht — przycisk się nie pokaże */ }
  return "";
}

// Liczby dla samolocika na stronie głównej — bez szczegółów (jak liczba w dzwonku), bez PIN-u.
app.get("/api/notifications/summary", async (req, res) => {
  try {
    res.set("cache-control", "no-store");
    res.json({ ok: true, counts: notifCounts(await notifData()) });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// Zaplecze → Powiadomienia: listy ze szczegółami. ?fresh=1 — bez pamiętanych 60 s (przycisk Odśwież).
app.get("/api/notifications", requirePin, async (req, res) => {
  try {
    res.set("cache-control", "no-store");
    const data = await notifData(req.query.fresh === "1");
    const mark = (k) => data[k].map((n) => ({ ...n, isNew: !data.state.widziane[k].includes(n.id), since: data.state.pierwszy[n.id] || "" }));
    res.json({ ok: true, counts: notifCounts(data), modes: data.state.tryb, mail: mark("mail"), admin: mark("admin"), files: mark("files"),
      errors: data.errors, cyphtPort: cyphtPort() });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

// Wyjście z zakładki: powiadomienia, które admin miał przed oczami, są widziane (licznik tej zakładki maleje).
app.post("/api/notifications/seen", requirePin, (req, res) => {
  const kind = String(req.body?.kind || "");
  if (!NOTIF_KINDS.includes(kind)) return apiError(res, 400, "notif_bad_kind", "Nieznany rodzaj powiadomień.");
  const state = notifStateOrNew();
  state.widziane[kind] = [...new Set([...state.widziane[kind], ...notifIds(req)])];
  writeJsonFile(NOTIF_FILE, state);
  res.json({ ok: true });
});

// X przy wpisie / „Wyczyść wszystkie”: znika wpis z listy (udział Samby zostaje).
app.post("/api/notifications/dismiss", requirePin, (req, res) => {
  const kind = String(req.body?.kind || "");
  if (!NOTIF_KINDS.includes(kind)) return apiError(res, 400, "notif_bad_kind", "Nieznany rodzaj powiadomień.");
  const state = notifStateOrNew();
  const ids = notifIds(req);
  state.usuniete[kind] = [...new Set([...state.usuniete[kind], ...ids])];
  writeJsonFile(NOTIF_FILE, state);
  if (kind === "admin") notifRemoveMessages(ids);
  res.json({ ok: true });
});

// Przełącznik zakładki: reset licznika „auto” (wyjście z zakładki) albo „reczny” (licznik = cała lista).
app.post("/api/notifications/mode", requirePin, (req, res) => {
  const kind = String(req.body?.kind || "");
  const mode = String(req.body?.mode || "");
  if (!NOTIF_KINDS.includes(kind) || !NOTIF_MODES.includes(mode)) return apiError(res, 400, "notif_bad_kind", "Nieznany rodzaj powiadomień.");
  const state = notifStateOrNew();
  state.tryb[kind] = mode;
  writeJsonFile(NOTIF_FILE, state);
  res.json({ ok: true });
});

const BACKUP_DISKS_FILE = path.join(CONFIG_DIR, "backup-dyski.json");
const BACKUP_SETTINGS_FILE = path.join(CONFIG_DIR, "backup-ustawienia.json");
const BACKUP_REQUEST_FILE = path.join(CONFIG_DIR, "backup-zlecenie.json");

function readJsonFile(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

function writeJsonFile(file, data) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

// Alerty kopii zapasowej dla Centrum Alertów i dzwonka („Wymaga uwagi”).
// Próg „brak kopii od X dni” zależy od ustawionej częstotliwości (z zapasem na noc / restart).
const BACKUP_MAX_AGE_DAYS = { codziennie: 2, "co-tydzien": 8, recznie: 30 };

// Data z zapisu serwera (np. 2026-11-09T03:05:00+01:00) po polsku, w czasie serwera — kontener
// strony bywa w strefie UTC, więc nie przeliczamy (inaczej godzina wyszłaby przesunięta).
function serverLocalTime(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso || ""));
  return m ? `${Number(m[3])}.${m[2]}.${m[1]}, ${m[4]}:${m[5]}` : "";
}

function backupAlerts() {
  const settings = readJsonFile(BACKUP_SETTINGS_FILE);
  const s = readJsonFile(BACKUP_STATE_FILE) || {};
  const now = new Date().toISOString();
  // code / vars — dla tłumaczeń (strona dobiera tekst); title / message po polsku zostają jako zapas.
  const alert = (id, title, message, vars = {}) => ({ id, type: "backup", severity: "warning", title, message, resource: "kopia zapasowa", code: id.replace(/-/g, "_"), vars, timestamp: now });
  if (!settings?.dysk) {
    return [alert("backup-not-configured", "Kopia zapasowa nie jest ustawiona",
      "Serwer nie robi kopii zapasowych. Ustaw je w Zaplecze → Kopia zapasowa.")];
  }
  const result = [];
  const date = serverLocalTime(s.ostatnia?.data);
  if (s.ostatnia?.wynik === "blad" && s.ostatnia.kod === "backup_no_space") {
    result.push(alert("backup-no-space", "Kopia zapasowa nie ruszyła: za mało miejsca", `${s.ostatnia.komunikat} (${date})`, { ...s.ostatnia.zmienne, date }));
  } else if (s.ostatnia?.wynik === "blad" && s.ostatnia.kod === "backup_space_stop") {
    result.push(alert("backup-space-stop", "Kopia zapasowa przerwana: kończyło się miejsce", `${s.ostatnia.komunikat} (${date})`, { ...s.ostatnia.zmienne, date }));
  } else if (s.ostatnia?.wynik === "blad") {
    result.push(alert("backup-failed", "Ostatnia kopia zapasowa nie powiodła się",
      `${s.ostatnia.komunikat || "Nieznany błąd."} (${serverLocalTime(s.ostatnia.data)})`,
      { error: s.ostatnia.komunikat || "", date: serverLocalTime(s.ostatnia.data), errorCode: s.ostatnia.kod || "", errorVars: s.ostatnia.zmienne || {} }));
  }
  // Nietypowo dużo nowych danych (np. do kopii trafiło coś, co nie powinno). Pierwsza kopia zawsze jest duża — nie liczy się.
  const bigGb = storageLimits().kopia.ostrzez_gb;
  if (s.ostatnia?.wynik === "ok" && !s.ostatnia.pierwsza && bigGb && Number(s.ostatnia.nowe) > bigGb * 1e9) {
    result.push(alert("backup-big", "Ostatnia kopia zapasowa była nietypowo duża",
      `Nowych danych: ${Math.round(s.ostatnia.nowe / 1e9)} GB, próg: ${bigGb} GB (${date}). Sprawdź, co jest zaznaczone do kopiowania.`,
      { nowe: s.ostatnia.nowe, prog: bigGb * 1e9, date }));
  }
  // Ostatnia pełna kopia („Wszystko”) — z listy kopii albo z ostatniej udanej.
  const full = (s.kopie_opis || []).filter((c) => !c.czesciowa && c.data).map((c) => c.data);
  if (s.ostatnia_pelna) full.push(s.ostatnia_pelna);
  const lastIso = full.sort((a, b) => Date.parse(a) - Date.parse(b)).pop() || null;
  const last = lastIso ? Date.parse(lastIso) : null;
  if (!last) {
    result.push(alert("backup-none", "Brak kopii zapasowej",
      "Nie zrobiono jeszcze żadnej pełnej kopii. Zaplecze → Kopia zapasowa → „Zrób kopię teraz”."));
  } else {
    const days = Math.floor((Date.now() - last) / 86400000);
    const maxDays = BACKUP_MAX_AGE_DAYS[settings.czestotliwosc] ?? 2;
    if (days >= maxDays) {
      result.push(alert("backup-old", `Brak kopii zapasowej od ${days} dni`,
        `Ostatnia pełna kopia: ${serverLocalTime(lastIso)}. Sprawdź, czy dysk na kopie jest podłączony.`,
        { n: days, date: serverLocalTime(lastIso) }));
    }
  }
  return result;
}

app.get("/api/tools/backup/disks", requirePin, (req, res) => {
  const disks = readJsonFile(BACKUP_DISKS_FILE);
  res.set("cache-control", "no-store");
  res.json({
    ok: true,
    available: Boolean(disks),
    checkedAt: disks ? Date.parse(disks.sprawdzono) || null : null,
    disks: Array.isArray(disks?.dyski) ? disks.dyski : [],
    estimate: disks?.szacunek || {},
    apps: Array.isArray(disks?.aplikacje) ? disks.aplikacje : [],
    settings: readJsonFile(BACKUP_SETTINGS_FILE) || {},
    pending: fs.existsSync(BACKUP_REQUEST_FILE)
  });
});

const BACKUP_STATE_FILE = path.join(CONFIG_DIR, "backup-stan.json");
const BACKUP_STOP_FILE = path.join(CONFIG_DIR, "backup-przerwij.json");

// Stan kopii — bez PIN-u, bo pokazuje go pasek na górze strony (bez szczegółów ustawień).
app.get("/api/tools/backup/status", (req, res) => {
  const s = readJsonFile(BACKUP_STATE_FILE) || {};
  const settings = readJsonFile(BACKUP_SETTINGS_FILE) || {};
  // Zlecona, a serwer jeszcze nie zaczął — pokazujemy jako „trwa”, z „Czekam na serwer”.
  // Zlecenie czeka na serwer — rodzaj pracy bierzemy z karteczki, nie z poprzedniej operacji.
  const requested = readJsonFile(BACKUP_REQUEST_FILE)?.akcja;
  const waiting = ["kopia", "przywroc", "przywroc_nazwy"].includes(requested);
  const stopping = s.stan === "trwa" && s.rodzaj === "kopia" && s.etap_kod !== "cleaning" && fs.existsSync(BACKUP_STOP_FILE);
  res.set("cache-control", "no-store");
  res.json({
    ok: true,
    configured: Boolean(settings.dysk),
    state: waiting && s.stan !== "trwa" ? "trwa" : (s.stan || null),
    percent: waiting && s.stan !== "trwa" ? 0 : (Number(s.procent) || 0),
    step: waiting && s.stan !== "trwa" ? "Czekam na serwer…" : (s.etap || ""),
    message: s.komunikat || "",
    // Kody dla tłumaczeń (plan „Język”): etap i komunikat zadania if-backup, polskie teksty zostają.
    stepCode: stopping ? "stopping" : waiting && s.stan !== "trwa" ? "waiting" : (s.etap_kod || ""),
    // „Przerwij” i „Wyczyść” (Darek 26.12.2026) — starsze zadanie if-backup nie zapisuje tych pól, wtedy przycisków nie ma.
    canStop: s.przerywanie === true && s.stan === "trwa",
    unfinished: Array.isArray(s.nieukonczone) ? s.nieukonczone : [],
    stepVars: waiting && s.stan !== "trwa" ? {} : (s.etap_zmienne || {}),
    messageCode: s.komunikat_kod || "",
    messageVars: s.zmienne || {},
    kind: waiting && s.stan !== "trwa" ? (requested === "kopia" ? "kopia" : "przywracanie") : (s.rodzaj || "kopia"),
    last: s.ostatnia || null,
    lastRestore: s.przywrocenie || null,
    copies: Array.isArray(s.kopie) ? s.kopie : [],
    free: s.wolne ?? null
  });
});

// Kopie z listą aplikacji (do przywracania) — pod PIN-em.
app.get("/api/tools/backup/copies", requirePin, (req, res) => {
  const s = readJsonFile(BACKUP_STATE_FILE) || {};
  res.set("cache-control", "no-store");
  res.json({ ok: true, copies: Array.isArray(s.kopie_opis) ? s.kopie_opis : [] });
});

// Przywrócenie jednej aplikacji z wybranej kopii — robi serwer (if-backup, akcja „przywroc”).
app.post("/api/tools/backup/restore", requirePin, (req, res) => {
  const s = readJsonFile(BACKUP_STATE_FILE) || {};
  const kopia = normalizeText(req.body?.kopia);
  const aplikacja = normalizeText(req.body?.aplikacja);
  const copy = (s.kopie_opis || []).find((c) => c.nazwa === kopia);
  if (!copy || !(aplikacja === "*" ? copy.aplikacje?.length : (copy.aplikacje || []).includes(aplikacja))) {
    return apiError(res, 400, "restore_no_app", "Nie ma takiej aplikacji w tej kopii — odśwież listę kopii.");
  }
  if (s.stan === "trwa") return apiError(res, 409, "backup_busy", "Trwa kopia albo przywracanie — poczekaj na koniec.");
  writeJsonFile(BACKUP_REQUEST_FILE, { akcja: "przywroc", kopia, aplikacja, zlecono: new Date().toISOString() });
  res.json({ ok: true });
});

// Nazwy dysków i udziałów w /mnt z wybranej kopii (Darek 25.12.2026) — robi serwer (akcja „przywroc_nazwy”).
app.post("/api/tools/backup/restore-names", requirePin, (req, res) => {
  const s = readJsonFile(BACKUP_STATE_FILE) || {};
  const kopia = normalizeText(req.body?.kopia);
  const known = ((s.kopie_opis || []).find((c) => c.nazwa === kopia)?.nazwy || []).map((n) => n.nazwa);
  const nazwy = Array.isArray(req.body?.nazwy) ? req.body.nazwy : [];
  if (!nazwy.length || !nazwy.every((n) => known.includes(n))) {
    return apiError(res, 400, "restore_no_names", "Tych nazw nie ma w tej kopii — odśwież listę kopii.");
  }
  if (s.stan === "trwa") return apiError(res, 409, "backup_busy", "Trwa kopia albo przywracanie — poczekaj na koniec.");
  writeJsonFile(BACKUP_REQUEST_FILE, { akcja: "przywroc_nazwy", kopia, nazwy, zlecono: new Date().toISOString() });
  res.json({ ok: true });
});

// „Wyzeruj stronę” (Darek 6.12.2026): całkowite usunięcie danych strony startowej — jak po świeżej instalacji.
// Usuwa: strony, sekcje i linki; wygląd dnia i nocy z tłami; ustawienia ogólne i PIN (wraca PIN z instalacji);
// wygląd Zaplecza, progi obciążenia, dane modułów, wybór języka i własne tłumaczenia; własne ikony.
// Nie rusza ustawień i stanu kopii zapasowych ani aktualizacji (to dane serwera).
app.post("/api/tools/page-reset", requirePin, (req, res) => {
  if ((readJsonFile(BACKUP_STATE_FILE) || {}).stan === "trwa") return apiError(res, 409, "backup_busy", "Trwa kopia albo przywracanie — poczekaj na koniec.");
  const envFile = process.env.DASHBOARD_ENV_FILE || path.join(CONFIG_DIR, "dashboard.env");
  const files = [DATA_FILE, DASHBOARD_FILE, envFile, THEME_FILE, `${THEME_FILE}.old`, ADMIN_THEME_FILE, LEGACY_KIOSK_FILE,
    LOAD_THRESHOLDS_FILE, LANG_CHOICE_FILE, path.join(CONFIG_DIR, "custom-d.css"), path.join(CONFIG_DIR, "custom-n.css")];
  try {
    for (const file of files) fs.rmSync(file, { force: true });
    fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
    fs.rmSync(LANG_USER_DIR, { recursive: true, force: true });
    fs.rmSync(MODS_DATA_DIR, { recursive: true, force: true });   // dane modułów (ustawienia z ctx.save)
    // Własne ikony (wbudowane z www/icons zostają).
    const builtInDir = path.join(WWW_DIR, "icons");
    const builtIn = new Set(listIconFiles(builtInDir));
    for (const name of listIconFiles(ICONS_DIR)) {
      if (!builtIn.has(name) || !sameFile(path.join(ICONS_DIR, name), path.join(builtInDir, name))) {
        fs.rmSync(path.join(ICONS_DIR, name), { force: true });
      }
    }
    if (INSTALL_PIN) process.env.DASHBOARD_PIN = INSTALL_PIN;
    else delete process.env.DASHBOARD_PIN;
    ensureDataFile();
    kontoModule.lockAll();
    adminSessions.clear();          // PIN wraca do tego z instalacji — wszyscy logują się od nowa
    sessionCookie(res, "", 0);
  } catch (error) {
    return apiError(res, 500, "page_reset_failed", "Nie udało się wyzerować strony: {error}", { error: error.message });
  }
  res.json({ ok: true });
});

app.post("/api/tools/backup/run", requirePin, (req, res) => {
  const settings = readJsonFile(BACKUP_SETTINGS_FILE) || {};
  if (!settings.dysk) return apiError(res, 400, "backup_no_disk", "Najpierw wybierz dysk dla kopii zapasowych i zapisz ustawienia.");
  if ((readJsonFile(BACKUP_STATE_FILE) || {}).stan === "trwa") return apiError(res, 409, "backup_busy", "Trwa kopia albo przywracanie — poczekaj na koniec.");
  // Puste = wszystko według ustawień; nazwa aplikacji = kopia tylko tej aplikacji.
  const aplikacja = normalizeText(req.body?.aplikacja);
  if (aplikacja && !(readJsonFile(BACKUP_DISKS_FILE)?.aplikacje || []).includes(aplikacja)) {
    return apiError(res, 400, "backup_no_app", "Nie ma takiej aplikacji — sprawdź dyski jeszcze raz.");
  }
  writeJsonFile(BACKUP_REQUEST_FILE, { akcja: "kopia", ...(aplikacja ? { aplikacja } : {}), zlecono: new Date().toISOString() });
  res.json({ ok: true });
});

// Przerwanie trwającej kopii i usunięcie nieukończonych (Darek 26.12.2026). Robi to serwer: znak „przerwij” widzi trwająca kopia,
// a karteczka „wyczysc” sprząta także to, co zostało po awarii. Przywracania nie przerywamy — aplikacja zostałaby w połowie.
app.post("/api/tools/backup/clean", requirePin, (req, res) => {
  const s = readJsonFile(BACKUP_STATE_FILE) || {};
  const requested = readJsonFile(BACKUP_REQUEST_FILE)?.akcja || "";
  if ((s.stan === "trwa" && s.rodzaj !== "kopia") || requested.startsWith("przywroc")) {
    return apiError(res, 409, "backup_busy", "Trwa kopia albo przywracanie — poczekaj na koniec.");
  }
  if (s.stan === "trwa") writeJsonFile(BACKUP_STOP_FILE, { zlecono: new Date().toISOString() });
  writeJsonFile(BACKUP_REQUEST_FILE, { akcja: "wyczysc", zlecono: new Date().toISOString() });
  res.json({ ok: true });
});

app.post("/api/tools/backup/scan", requirePin, (req, res) => {
  writeJsonFile(BACKUP_REQUEST_FILE, { akcja: "skanuj", zlecono: new Date().toISOString() });
  res.json({ ok: true });
});

// Ustawienia kopii: dysk, zakres (co kopiować), częstotliwość i liczba kopii.
const BACKUP_FREQUENCIES = ["codziennie", "co-tydzien", "recznie"];

app.put("/api/tools/backup/settings", requirePin, (req, res) => {
  const disks = readJsonFile(BACKUP_DISKS_FILE);
  const id = normalizeText(req.body?.dysk);
  const disk = (disks?.dyski || []).find((d) => d.id === id);
  if (!disk) return apiError(res, 400, "backup_pick_disk", "Wybierz dysk z listy (albo sprawdź dyski jeszcze raz).");
  if (!disk.nadaje) return res.status(400).json({ error: disk.uwaga || "Ten dysk nie nadaje się na kopie." });
  const zakres = {
    aplikacje: req.body?.zakres?.aplikacje !== false,
    pliki: req.body?.zakres?.pliki !== false,
    ustawienia: req.body?.zakres?.ustawienia !== false,
    mntTylkoFoldery: req.body?.zakres?.mntTylkoFoldery === true
  };
  if (!zakres.aplikacje && !zakres.pliki && !zakres.ustawienia) {
    return apiError(res, 400, "backup_nothing", "Zaznacz co najmniej jedną rzecz do kopiowania.");
  }
  const czestotliwosc = BACKUP_FREQUENCIES.includes(req.body?.czestotliwosc) ? req.body.czestotliwosc : "codziennie";
  const ile = Math.round(Number(req.body?.ile));
  if (!Number.isFinite(ile) || ile < 1 || ile > 60) {
    return apiError(res, 400, "backup_count", "Liczba kopii: od 1 do 60.");
  }
  const previous = readJsonFile(BACKUP_SETTINGS_FILE) || {};
  const settings = { ...previous, dysk: disk.id, dyskNazwa: disk.nazwa, zakres, czestotliwosc, ile, zapisano: new Date().toISOString() };
  writeJsonFile(BACKUP_SETTINGS_FILE, settings);
  res.json({ ok: true, settings, diskChanged: previous.dysk !== disk.id });
});

// Wersja IF-startpage (Zaplecze): numer z obrazu tego kontenera; obraz lokalny = „tester”.
app.get("/api/app/version", async (req, res) => {
  try {
    const { stdout } = await execFileAsync("docker", ["inspect", os.hostname(), "--format", "{{.Config.Image}}"], { timeout: 3000 });
    const image = stdout.trim();
    const lastSegment = image.split("/").pop();
    const tag = lastSegment.includes(":") ? lastSegment.split(":").pop() : "";
    res.json({ version: isStableTag(tag) ? tag : tag || null, local: await isLocalImage(image) });
  } catch {
    res.json({ version: null, local: false });
  }
});

// ─── Konfiguracje → Sieć domowa (Darek 10.12.2026) ────────────────────────────────────────────
// [Przeszukaj sieć]: strona sprawdza adresy x.x.x.1–254 sieci, z której otwarto Zaplecze — czy odpowiadają
// porty 445 (SMB), 9090 (Cockpit), 22 (SSH), 80/443 (strona www) — i pyta o nazwę przez NetBIOS (UDP 137).
// Na liście zostają tylko urządzenia z Sambą (v0.7.6); Cockpit, SSH i www widać przy nich w kolumnie „Co ma”.
// Tylko odczyt, bez logowania. „Krąg” = domowe serwery wybrane przez admina; z nich bierzemy później
// udziały sieciowe. Zapis: config/siec-domowa.json.
const SIEC_FILE = path.join(CONFIG_DIR, "siec-domowa.json");
const SIEC_PORTS = [[445, "smb"], [9090, "cockpit"], [22, "ssh"], [80, "www"], [443, "www"]];
const SIEC_PRIVATE = /^(10\.\d{1,3}|172\.(1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}$/;
const siecScan = { running: false, error: "" };

function siecRead() {
  const data = readJsonFile(SIEC_FILE) || {};
  return { krag: Array.isArray(data.krag) ? data.krag : [], skan: data.skan || null };
}

function siecValidIp(ip) {
  return SIEC_PRIVATE.test(ip) && ip.split(".").every((n) => Number(n) >= 0 && Number(n) <= 255);
}

// Adres serwera = adres, pod którym przeglądarka otworzyła Zaplecze (kontener nie zna adresu w sieci domowej).
async function siecServerIp(req) {
  const host = String(req.headers.host || "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  if (siecValidIp(host)) return host;
  try {
    const { address } = await require("dns").promises.lookup(host, { family: 4 });
    if (siecValidIp(address)) return address;
  } catch {}
  return siecHostLanIp();
}

// Zaplecze otwarte przez nazwę (np. iflab:8090), której kontener nie zna: adres serwera z jego kart sieciowych.
// Jednorazowo uruchamiamy obraz tej strony w sieci serwera (--network host) i czytamy os.networkInterfaces().
let siecHostIpCache = null;
async function siecHostLanIp() {
  if (siecHostIpCache) return siecHostIpCache;
  try {
    const { stdout: image } = await execFileAsync("docker", ["inspect", os.hostname(), "--format", "{{.Config.Image}}"], { timeout: 5000 });
    const { stdout } = await execFileAsync("docker", ["run", "--rm", "--network", "host", "--entrypoint", "node", image.trim(), "-e",
      "console.log(JSON.stringify(require('os').networkInterfaces()))"], { timeout: 30000 });
    const cards = JSON.parse(stdout);
    for (const [name, list] of Object.entries(cards)) {
      if (/^(lo|docker|br-|veth|virbr|tun|tap|wg|tailscale)/.test(name)) continue;
      const found = (list || []).find((a) => a.family === "IPv4" && !a.internal && siecValidIp(a.address));
      if (found) return (siecHostIpCache = found.address);
    }
  } catch {}
  return null;
}

function siecPortOpen(ip, port, timeoutMs = 900) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (open) => { if (!done) { done = true; socket.destroy(); resolve(open); } };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, ip);
  });
}

// Zapytanie NetBIOS „node status” do wszystkich adresów naraz; odpowiedź = nazwa komputera (np. NITRO5).
function siecNetbiosNames(ips, waitMs = 2500) {
  return new Promise((resolve) => {
    const names = {};
    const socket = require("dgram").createSocket("udp4");
    const query = Buffer.alloc(50);
    query.writeUInt16BE(0x1f2e, 0);
    query.writeUInt16BE(1, 4);
    query[12] = 0x20;
    const raw = Buffer.alloc(16, 0); raw[0] = 0x2a;
    for (let i = 0; i < 16; i++) { query[13 + i * 2] = 0x41 + (raw[i] >> 4); query[14 + i * 2] = 0x41 + (raw[i] & 15); }
    query.writeUInt16BE(0x21, 46);
    query.writeUInt16BE(1, 48);
    socket.on("message", (msg, info) => {
      try {
        if (msg.length < 57 || !ips.includes(info.address)) return;
        const count = msg[56];
        for (let i = 0; i < count; i++) {
          const at = 57 + i * 18;
          if (at + 18 > msg.length) break;
          const suffix = msg[at + 15];
          const group = msg.readUInt16BE(at + 16) & 0x8000;
          if (!group && (suffix === 0x00 || suffix === 0x20)) {
            const name = msg.toString("latin1", at, at + 15).trim().replace(/[^\w.-]/g, "");
            if (name) { names[info.address] = name; break; }
          }
        }
      } catch {}
    });
    socket.on("error", () => {});
    socket.bind(() => {
      for (const ip of ips) socket.send(query, 137, ip, () => {});
      setTimeout(() => { try { socket.close(); } catch {} resolve(names); }, waitMs);
    });
  });
}

// Router potrafi dać urządzeniu nowy adres (Darek 26.12.2026: na liście zostawały martwe adresy). Urządzenie, które zamilkło pod starym,
// a jest w sieci pod nowym z tą samą nazwą, przechodzi na nowy. Gdy ma zapisane hasło albo włączone foldery, robi to zadanie serwera
// (if-aplikacje, siec_przenies), bo ono rozpoznaje urządzenie po karcie sieciowej — sama nazwa to za mało, żeby wysłać tam hasło.
function siecFollow(krag, found) {
  const known = readJsonFile(SIEC_SHARES_FILE)?.urzadzenia || {}, used = new Set(serverDisks().map((d) => d.net?.ip).filter(Boolean));
  const out = [];
  for (const member of krag) {
    const same = found.some((u) => u.ip === member.ip) || !member.nazwa ? [] : found.filter((u) => !u.ten && u.nazwa === member.nazwa);
    const move = same.length === 1 && !used.has(member.ip) && (!known[member.ip]?.login || known[same[0].ip]?.login);
    const next = move ? { ...member, ip: same[0].ip } : member;
    if (!out.some((u) => u.ip === next.ip)) out.push(next);
  }
  return out;
}

async function siecRunScan(serverIp) {
  const prefix = serverIp.split(".").slice(0, 3).join(".");
  const ips = Array.from({ length: 254 }, (_, i) => `${prefix}.${i + 1}`);
  const namesPromise = siecNetbiosNames(ips);
  const tasks = [];
  for (const ip of ips) for (const [port, what] of SIEC_PORTS) tasks.push({ ip, port, what });
  const open = {};
  let next = 0;
  await Promise.all(Array.from({ length: 96 }, async () => {
    while (next < tasks.length) {
      const task = tasks[next++];
      if (await siecPortOpen(task.ip, task.port)) (open[task.ip] ||= new Set()).add(task.what);
    }
  }));
  const names = await namesPromise;
  const order = ["smb", "cockpit", "ssh", "www"];
  // Na liście tylko maszyny z Sambą (port 445) — z nich są udziały sieciowe; reszta niepotrzebna (Darek 10.12.2026).
  const urzadzenia = ips.filter((ip) => open[ip]?.has("smb")).map((ip) => ({
    ip,
    nazwa: names[ip] ? names[ip].toLowerCase() : "",
    co: order.filter((what) => open[ip]?.has(what)),
    ten: ip === serverIp
  }));
  const data = siecRead();
  data.krag = siecFollow(data.krag, urzadzenia);
  // Krąg: odśwież nazwę i „co ma” urządzeń, które znowu odpowiedziały.
  for (const member of data.krag) {
    const found = urzadzenia.find((u) => u.ip === member.ip);
    if (found) { member.co = found.co; if (found.nazwa) member.nazwa = found.nazwa; }
  }
  writeJsonFile(SIEC_FILE, { krag: data.krag, skan: { czas: Date.now(), siec: `${prefix}.0/24`, serwer: serverIp, urzadzenia } });
}

app.get("/api/siec", requirePin, (req, res) => {
  res.set("cache-control", "no-store");
  res.json({ ok: true, ...siecRead(), scanning: siecScan.running, scanError: siecScan.error });
});

app.post("/api/siec/scan", requirePin, async (req, res) => {
  if (siecScan.running) return res.json({ ok: true });
  const serverIp = await siecServerIp(req);
  if (!serverIp) return apiError(res, 400, "siec_no_ip", "Nie znam adresu serwera w sieci domowej — otwórz Zaplecze przez adres IP (np. http://192.168.1.10:8080).");
  siecScan.running = true;
  siecScan.error = "";
  siecRunScan(serverIp)
    .catch((error) => { siecScan.error = error.message; })
    .finally(() => { siecScan.running = false; });
  res.json({ ok: true });
});

app.post("/api/siec/krag/add", requirePin, (req, res) => {
  const ip = String(req.body?.ip || "");
  const data = siecRead();
  const found = data.skan?.urzadzenia?.find((u) => u.ip === ip);
  if (!siecValidIp(ip) || !found) return apiError(res, 400, "siec_unknown_device", "Nie ma takiego urządzenia na liście — przeszukaj sieć jeszcze raz.");
  if (found.ten) return apiError(res, 400, "siec_self", "To jest ten serwer.");
  if (!data.krag.some((u) => u.ip === ip)) data.krag.push({ ip, nazwa: found.nazwa, co: found.co, dodano: Date.now() });
  writeJsonFile(SIEC_FILE, data);
  res.json({ ok: true, ...siecRead() });
});

app.post("/api/siec/krag/remove", requirePin, (req, res) => {
  const ip = String(req.body?.ip || "");
  const data = siecRead();
  data.krag = data.krag.filter((u) => u.ip !== ip);
  writeJsonFile(SIEC_FILE, data);
  res.json({ ok: true, ...siecRead() });
});

// ─── IF-Pliki: pliki według praw zalogowanej osoby (pliki.js, pliki-prawa.js) ───
// ─── Logowanie domownika kontem Samby i profil (konto.js); jego login trafia do dziennika IF-Plików ───
require("./radio.js")(app);
const kontoModule = require("./konto.js")(app, { status: (login) => plikiModule.status(login),
  // Konta nie ma już w Sambie (np. usunięte w Cockpicie). Odczyt starszy niż zalogowanie o niczym nie świadczy.
  gone: (login, since) => { const scan = sambaScan(); return scan.checkedAt > since && scan.accounts.length > 0 && !scan.accounts.includes(login); },
  configDir: CONFIG_DIR, apiError,
  isAdmin: (req) => Boolean(currentSession(req)), lockMs: sessionMs, jobStatus: appsJobStatus,
  changePassword: (res, login, haslo) => sambaJob(res, "samba_konto_haslo", { login, haslo }) });
const plikiModule = require("./pliki.js")(app, { who: kontoModule.login, accounts: () => sambaScan().accounts, profile: kontoModule.profile, configDir: CONFIG_DIR, disks: readDiskList, requirePin, apiError, settings: loadDashboardSettings,
  samba: { scan: sambaScan, rescan: sambaRescan, job: sambaJob, status: appsJobStatus } });

// Moduł „Proxy”: nazwy aplikacji zamiast numerów (proxy.js).
require("./proxy.js")(app, { requirePin, apiError, configDir: CONFIG_DIR });

// Na końcu tras: nieznany adres strony → strona 404 (API zostaje przy odpowiedzi JSON).
app.use((req, res) => {
  if (req.method === "GET" && !req.path.startsWith("/api/") && req.accepts("html")) return sendNotFoundPage(res);
  apiError(res, 404, "not_found", "Nie ma takiego adresu.");
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`WWW Helper running on port ${PORT}`);
});

// Grzeczne wyłączanie: przy restarcie/aktualizacji Docker wysyła SIGTERM. Bez obsługi
// czekał 10 s i zabijał proces („exited with code 137”). Teraz kończymy od razu.
function shutdown(signal) {
  console.log(`${signal} — zamykanie serwera.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
