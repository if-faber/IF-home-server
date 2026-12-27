// mods/widgets/widgets-common.js — wspólne dla tablicy (strona główna) i karty modułu (Zaplecze), Darek 9.12.2026.
//
// Jeden zapis widżetu (wbudowanego i instalowanego — Darek 9.12.2026: widżety „tak jak moduły” do wymiany):
//   folder <rodzaj>/ z install.txt (nazwa, wersja, ikona, autor, licencja) i widget.js, który woła
//   IFWidgets.add("<rodzaj>", { icon, size, sizes, every, render, refresh, options, label }).
// Wbudowane rodzaje leżą w www/mods/widgets/types/<rodzaj>/ (napisy w mods/widgets/langs, klucze mods.widgets.*).
//
// Na tablicy są SZTUKI widżetów (Darek 9.12.2026: kilka sztuk tego samego, np. pogoda w dwóch miejscach).
// Dane modułu /api/mods/widgets/data → { version: 2, widgets: [ { uid, type, w, h, on, …ustawienia sztuki } ] };
// kolejność na tablicy = kolejność listy.

const IF_WIDGET_BUILTIN = ["clock", "weather", "rates", "radio", "radar", "custom"];
// Usunięte rodzaje (Darek 24.12.2026: Kamera i Strona WordPress) — sztuki z zapisanych ustawień są pomijane.
const IF_WIDGET_REMOVED = ["camera", "wpsite"];

// Rozmiary do wyboru (jak w Androidzie): szerokość × wysokość w kratkach; tablica ma 6 kratek w poprzek.
const IF_WIDGET_SIZES = ["1x1", "2x1", "2x2", "3x1", "3x2", "3x3", "4x2"];

window.IFWidgets = window.IFWidgets || {
  types: {},
  add(type, def) {
    if (!/^[a-z][a-z0-9_]*$/.test(type) || !def || typeof def.render !== "function") return;
    this.types[type] = def;
  }
};

const IF_WIDGETS_SCRIPT_VERSION = document.currentScript?.src.split("?v=")[1] || "";

// Ładuje widget.js wbudowanych rodzajów (raz). base = adres folderu mods/widgets względem strony.
let ifWidgetsTypesLoading = null;
function ifWidgetsLoadTypes(base) {
  if (!ifWidgetsTypesLoading) {
    ifWidgetsTypesLoading = Promise.all(IF_WIDGET_BUILTIN.map((type) => new Promise((resolve) => {
      if (IFWidgets.types[type]) return resolve();
      const script = document.createElement("script");
      script.src = `${base}/types/${type}/widget.js${IF_WIDGETS_SCRIPT_VERSION ? `?v=${IF_WIDGETS_SCRIPT_VERSION}` : ""}`;
      script.onload = resolve;
      script.onerror = resolve;
      document.head.appendChild(script);
    })));
  }
  return ifWidgetsTypesLoading;
}

function ifWidgetSizeOf(def) {
  const [w, h] = String(def?.size || "2x1").split("x").map(Number);
  return { w: w || 2, h: h || 1 };
}

function ifWidgetSizesOf(def) {
  const allowed = Array.isArray(def?.sizes) && def.sizes.length ? def.sizes : IF_WIDGET_SIZES;
  return allowed.filter((size) => IF_WIDGET_SIZES.includes(size));
}

function ifWidgetNewUid(type, list) {
  let n = 1;
  while (list.some((wg) => wg.uid === `${type}-${n}`)) n++;
  return `${type}-${n}`;
}

// Nowa sztuka rodzaju: rozmiar domyślny, od razu na tablicy, na końcu listy.
function ifWidgetNewInstance(type, list) {
  const size = ifWidgetSizeOf(IFWidgets.types[type]);
  return { ...(IFWidgets.types[type]?.defaults || {}), uid: ifWidgetNewUid(type, list), type, on: true, w: size.w, h: size.h };
}

// Zapis sprzed sztuk (lista { id, w, h, … } bez wersji) → sztuki: każdy wbudowany rodzaj raz, z dotychczasowymi ustawieniami.
function ifWidgetsNormalize(data) {
  let list = Array.isArray(data?.widgets) ? data.widgets : [];
  if (data?.version !== 2) {
    list = IF_WIDGET_BUILTIN.filter((type) => type !== "custom").map((type) => {   // „Własny” dodaje się z Magazynu
      const saved = list.find((wg) => wg && wg.id === type) || {};
      const { id, ...rest } = saved;
      return { ...rest, uid: type, type, on: true };
    });
  }
  const out = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object" || !/^[a-z][a-z0-9_]*$/.test(raw.type || "") || IF_WIDGET_REMOVED.includes(raw.type)) continue;
    const uid = /^[a-z0-9_-]{1,40}$/.test(raw.uid || "") && !out.some((wg) => wg.uid === raw.uid) ? raw.uid : ifWidgetNewUid(raw.type, out);
    const def = IFWidgets.types[raw.type];
    const size = ifWidgetSizeOf(def);
    const fits = (def ? ifWidgetSizesOf(def) : IF_WIDGET_SIZES).includes(`${raw.w}x${raw.h}`);
    out.push({ ...raw, uid, on: raw.on !== false, w: fits ? raw.w : size.w, h: fits ? raw.h : size.h });
  }
  return out;
}

// Napisy widżetu: wbudowane — mods.widgets.<klucz>; {zmienne} podstawiane.
function ifWidgetText(key, fallback = "", vars = {}) {
  const full = `mods.widgets.${key}`;
  let text = window.IF_I18N?.has?.(full) ? t(full) : fallback || key;
  for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return text;
}

function ifWidgetName(type) {
  return ifWidgetText(`widget_${type}`, type);
}

// Kontekst dla widget.js: napisy, ustawienia sztuki, język, zapis (tylko w Zapleczu), stan sztuki między odświeżeniami.
function ifWidgetContext(wg, extra = {}) {
  return {
    uid: wg.uid,
    type: wg.type,
    settings: wg,
    lang: window.IF_I18N?.language || document.documentElement.lang || undefined,
    t: (key, fallback, vars) => ifWidgetText(key, fallback, vars),
    esc: (value) => escapeHtml(value),
    icon: (name, size) => uiIcon(name, size),
    ...extra
  };
}

// Kody pogody Open-Meteo (WMO) → klucz napisu i obrazek.
function ifWeatherCode(code) {
  const c = Number(code);
  if (c === 0) return { key: "clear", emoji: "☀️" };
  if (c === 1 || c === 2) return { key: "partly", emoji: "⛅" };
  if (c === 3) return { key: "cloudy", emoji: "☁️" };
  if (c === 45 || c === 48) return { key: "fog", emoji: "🌫️" };
  if (c >= 51 && c <= 57) return { key: "drizzle", emoji: "🌦️" };
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { key: "rain", emoji: "🌧️" };
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { key: "snow", emoji: "❄️" };
  if (c >= 95) return { key: "storm", emoji: "⛈️" };
  return { key: "unknown", emoji: "🌡️" };
}
