// shared.js — Wspólne narzędzia i funkcje pomocnicze dla IF-startpage

const fontOptions = [
  ["system", "System font"],
  ["Inter", "Inter"],
  ["Lato", "Lato"],
  ["Montserrat", "Montserrat"],
  ["Nunito", "Nunito"],
  ["Poppins", "Poppins"],
  ["Roboto", "Roboto"],
  ["Source Sans 3", "Source Sans"]
];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// Logowanie (v0.7.7, Darek 11.12.2026): PIN nie jest już zapisywany w przeglądarce. Po poprawnym PIN-ie serwer daje
// klucz sesji w ciasteczku, którego kod strony i modułów nie odczyta; przeglądarka dokłada je sama do każdego zapytania.
// W localStorage zostaje tylko znacznik „ifs.zalogowany” (nie jest tajny) — po nim strona wie, co pokazać.
// Nazwy funkcji zostają (getStoredAdminPin…), bo używają ich Zaplecze i moduły: „PIN” = „zalogowany”.
const ADMIN_LOGGED_KEY = "ifs.zalogowany";
const ADMIN_OLD_PIN_KEYS = ["myhome.admin.pin", "homedash.admin.pin"];   // sprzed v0.7.7 — kasowane

function getStoredAdminPin() {
  try {
    return localStorage.getItem(ADMIN_LOGGED_KEY) ? "1" : "";
  } catch {
    return (typeof state !== "undefined" && state && state.adminPin) ? "1" : "";
  }
}

function setStoredAdminPin(pin) {
  const ok = Boolean(String(pin || "").trim());
  if (!ok) return clearStoredAdminPin();
  try {
    localStorage.setItem(ADMIN_LOGGED_KEY, "1");
    localStorage.setItem("ifs.lastActivity", String(Date.now())); // zamek czasowy liczy od zalogowania
    for (const key of ADMIN_OLD_PIN_KEYS) { localStorage.removeItem(key); sessionStorage.removeItem(key); }
  } catch {}
  if (typeof state !== "undefined" && state) state.adminPin = "1";
}

// Wylogowanie: znacznik znika, a serwer kończy sesję (keepalive — dojdzie także przy zamykaniu strony).
// localOnly — serwer już nie zna tej sesji (np. wygasła), więc tylko porządek w przeglądarce.
function clearStoredAdminPin(localOnly = false) {
  let was = false;
  try {
    was = Boolean(localStorage.getItem(ADMIN_LOGGED_KEY));
    localStorage.removeItem(ADMIN_LOGGED_KEY);
    for (const key of ADMIN_OLD_PIN_KEYS) { localStorage.removeItem(key); sessionStorage.removeItem(key); }
    sessionStorage.removeItem("homedash.admin.activeTab");
  } catch {}
  if (!localOnly && was) fetch("/api/admin/logout", { method: "POST", keepalive: true }).catch(() => {});
  if (typeof state !== "undefined" && state) {
    state.adminPin = null;
    state.unlocked = false;
  }
}

async function request(url, options = {}) {
  const headers = { "content-type": "application/json", ...(options.headers || {}) };
  const response = await fetch(url, { ...options, headers, credentials: "same-origin" });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(t("admin.messages.err_bad_response"));
  }
  if (!response.ok) {
    // Serwer nie zna już tej sesji (wygasła, restart strony, zmiana PIN-u) — przeglądarka też przestaje uważać się za zalogowaną.
    if (response.status === 403 && data.code === "pin_invalid") {
      clearStoredAdminPin(true);
      window.dispatchEvent(new Event("if-pin-rejected"));   // Zaplecze sprawdza sesję i pokazuje okienko PIN (secure.js)
    }
    const error = new Error(serverErrorText(data, "admin.messages", data.error || data.message || t("admin.messages.err_http", { status: response.status })));
    error.code = data.code;
    error.vars = data.vars;
    throw error;
  }
  return data;
}

function showToast(message) {
  let toast = document.querySelector("#toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("visible");
  setTimeout(() => toast.classList.remove("visible"), 2400);
}

function hexToRgbChannels(hex) {
  if (!hex || !hex.startsWith("#") || hex.length < 7) return "14 24 29";
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r} ${g} ${b}`;
}

function fontStack(font) {
  if (!font || font === "system") return "Inter, ui-sans-serif, system-ui, sans-serif";
  return `"${font}", Inter, ui-sans-serif, system-ui, sans-serif`;
}

function renderFontOptions() {
  // „System font” — napis z admin.admin_theme.font_system (czcionki mają własne nazwy).
  return fontOptions.map(([value, label]) => `<option value="${value}">${escapeHtml(value === "system" && typeof t === "function" ? t("admin.admin_theme.font_system") : label)}</option>`).join("");
}

function updateRangeValue(input) {
  // Pole wartości to <span> zaraz za suwakiem — nie ikonka ⓘ (infoTip) w etykiecie.
  const label = input.closest("label");
  const span = [...(label?.querySelectorAll(":scope > span") || [])].find((el) => !el.classList.contains("info-tip") && !el.classList.contains("field-title"));
  if (span) {
    if (input.id.includes("Alpha") || input.id.includes("Opacity") || input.id.includes("Dim")) {
      span.textContent = `${input.value}%`;
    } else if (input.type === "range") {
      span.textContent = `${input.value}px`;
    } else {
      span.textContent = input.value;
    }
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
