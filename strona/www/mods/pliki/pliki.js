// mods/pliki/pliki.js — strona „Pliki” (Darek 25.12.2026): foldery po lewej, zawartość po prawej, podgląd obok listy.
// Dane z /api/pliki (www-helper/pliki.js) dostaje zalogowana osoba, według jej praw.
// Adres: #<folder>/<ścieżka> — działa „wstecz” w przeglądarce i na telefonie.

const plT = (key, vars) => escapeHtml(t(`mods.pliki.${key}`, vars));
const plState = { folders: [], folder: null, rel: "", items: [], more: 0, view: "grid", request: 0, opened: false, openTurn: 0, current: -1, login: null, afterLogin: null };
try { if (localStorage.getItem("ifs.pliki.widok") === "list") plState.view = "list"; } catch {}

// Ikony: komplet Idea Forge (arkusze Darka 25.12.2026), ./ikony/komplet. „view” — otwiera File Viewer; reszta tylko do pobrania.
const plImage = (group, name) => `./ikony/komplet/${group}/${name}.webp`;
const PL_KINDS = [
  { image: "tekst", view: true, ext: "txt log md markdown nfo" },
  { image: "word", view: true, ext: "doc docx docm dot dotx rtf odt pages wpd" },
  { image: "arkusz", view: true, ext: "xls xlsx xlsm xlsb ods csv tsv numbers" },
  { image: "prezentacja", view: true, ext: "ppt pptx pptm pps ppsx odp key" },
  { image: "pdf", view: true, ext: "pdf" },
  { image: "ksiazka", view: true, ext: "epub fb2 chm" },
  { image: "ksiazka", view: false, ext: "mobi azw3" },
  { image: "zdjecie", view: true, ext: "jpg jpeg png gif webp avif bmp ico tif tiff heic heif jxl" },
  { image: "grafika", view: true, ext: "svg psd" },
  { image: "grafika", view: false, ext: "ai eps cdr xcf" },
  { image: "film", view: true, ext: "mp4 m4v mov webm" },
  { image: "film", view: false, ext: "mkv avi wmv mpg" },
  { image: "muzyka", view: true, ext: "mp3 wav ogg oga opus m4a aac flac mid midi" },
  { image: "email", view: true, ext: "eml msg mbox" },
  { image: "archiwum", view: true, ext: "zip tar gz tgz 7z rar" },
  { image: "model", view: true, ext: "stl obj 3mf step stp gltf glb ply" },
  { image: "gcode", view: true, ext: "gcode nc" },
  { image: "rysunek", view: true, ext: "dwg dxf" },
  { image: "plytka", view: true, ext: "gbr drl" },
  { image: "plytka", view: false, ext: "kicad_pcb brd" },
  { image: "schemat", view: true, ext: "drawio excalidraw xmind mermaid" },
  { image: "schemat", view: false, ext: "kicad_sch sch" },
  { image: "mapa", view: true, ext: "gpx kml geojson" },
  { image: "ustawienia", view: true, ext: "cfg conf ini yaml yml toml" },
  { image: "kod", view: true, ext: "js ts css html htm xml json py sh c h cpp php java go rs" },
  { image: "baza", view: true, ext: "sql" },
  { image: "baza", view: false, ext: "db sqlite sqlite3 db3 mdb accdb" },
  { image: "program", view: false, ext: "exe msi apk deb rpm appimage dmg" },
  { image: "obraz", view: false, ext: "iso img vhd vmdk qcow2" }
];
const PL_BY_EXT = new Map(PL_KINDS.flatMap((kind) => kind.ext.split(" ").map((e) => [e, kind])));
const PL_OTHER = { image: "nieznany", view: false };
const PL_PLACE_ICONS = { disk: "serwer", usb: "usb", network: "siec" };

// Folder → ikona według nazwy (Darek 25.12.2026): liczy się pierwsze znane słowo (kopia zawsze wygrywa), bez wielkości liter i polskich znaków.
const PL_FOLDERS = new Map(Object.entries({
  dokumenty: "dokumenty dokument dokumentacja notatki umowy documents document documentation docs doc notes pdf",
  pobrane: "pobrane pobieranie torrent torrenty downloads download torrents",
  zdjecia: "zdjecia zdjecie foto fotki fotografie obrazy obrazki grafika grafiki galeria ikony ikonki zrzuty photos photo pictures images image icons gallery screenshots dcim",
  filmy: "film filmy wideo seriale klipy video videos movies movie",
  muzyka: "muzyka audio dzwieki podcasty music sounds podcasts",
  projekty: "projekty projekt narzedzia warsztat projects project tools",
  druk3d: "druk 3d druk3d stl gcode modele slicery filamenty drukarki klipper",
  prywatne: "prywatne sejf private secure",
  ustawienia: "ustawienia konfiguracja konfiguracje config configs conf settings",
  strony: "strona strony blog siec www web site sites website html network",
  poczta: "poczta maile mail email",
  kopie: "kopie kopia backup backups",
  programy: "programy program programs software aplikacje apps",
  instrukcje: "instrukcje instrukcja ksiazki ksiazka manuals manual books ebooki",
  elektronika: "elektronika arduino electronics pcb",
  dom: "esp esphome smarthome automatyka",
  serwer: "serwer server docker homelab vm",
  kod: "kod skrypty code source src scripts repo github gitea",
  gry: "gry gra games game",
  rodzina: "rodzina rodzinne dzieci family",
  udostepnione: "udostepnione wspolne shared share public",
  finanse: "finanse faktury faktura rachunki podatki bank invoices finance",
  praca: "praca firma work"
}).flatMap(([image, words]) => words.split(" ").map((word) => [word, image])));
const plFolderImage = (name) => {
  const found = name.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).map((word) => PL_FOLDERS.get(word)).filter(Boolean);
  return found.includes("kopie") ? "kopie" : found[0] || "folder";
};

const plKind = (item) => (item.dir ? { image: plFolderImage(item.name), group: "foldery" } : PL_BY_EXT.get((/\.([^.]+)$/.exec(item.name)?.[1] || "").toLowerCase()) || PL_OTHER);
const plKindIcon = (kind) => `<img class="pl-kind" src="${plImage(kind.group || "pliki", kind.image)}" alt="" width="160" height="160" draggable="false">`;
const plButtonIcon = (name) => `<img class="pl-btn-img" src="${plImage("przyciski", name)}" alt="" width="160" height="160" draggable="false">`;
const plJoin = (rel, name) => (rel ? `${rel}/${name}` : name);
const plError = (error) => (window.IF_I18N?.has?.(`mods.pliki.err_${error?.code}`) ? t(`mods.pliki.err_${error.code}`) : error?.message || t("mods.pliki.err_files_error"));
const plHash = (id, rel) => `#${id}${rel ? `/${rel.split("/").map(encodeURIComponent).join("/")}` : ""}`;
const plDownload = (rel) => `/api/pliki/pobierz?f=${encodeURIComponent(plState.folder.id)}&p=${encodeURIComponent(rel)}`;

function plSize(bytes) {
  if (bytes == null) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${new Intl.NumberFormat(document.documentElement.lang || "pl", { maximumFractionDigits: unit && value < 100 ? 1 : 0 }).format(value)} ${units[unit]}`;
}

function plTime(ms) {
  if (!ms) return "";
  const date = new Date(ms);
  return window.IF_FORMAT?.dateTime ? window.IF_FORMAT.dateTime(date) : date.toLocaleString();
}

function plShell() {
  document.title = `${t("mods.pliki.title")} — IF-startpage`;
  document.querySelector("#pliki").innerHTML = `
    <div class="pl-shell">
      <aside class="pl-side">
        <div class="pl-side-head">
          <a class="pl-icon-btn" href="/" title="${plT("back")}" aria-label="${plT("back")}">${plButtonIcon("wstecz")}</a>
          <h1>${uiIcon("folder-open", 22)} ${plT("title")}</h1>
          ${accountButtonHtml()}
        </div>
        <nav id="plPlaces" class="pl-places" aria-label="${plT("places")}"></nav>
        <div class="pl-side-foot"><button type="button" class="pl-icon-btn pl-lock" id="plLock" hidden></button></div>
      </aside>
      <main class="pl-main">
        <header class="pl-bar">
          <nav id="plPath" class="pl-path"></nav>
          <div class="pl-tools">
            <button type="button" class="pl-icon-btn" data-pl="upload" id="plUpload" title="${plT("upload")}" aria-label="${plT("upload")}" aria-haspopup="menu" hidden>${uiIcon("upload", 20)}</button>
            <button type="button" class="pl-icon-btn" data-pl="new" id="plNew" title="${plT("add")}" aria-label="${plT("add")}" aria-haspopup="menu" hidden>${uiIcon("plus", 20)}</button>
            <button type="button" class="pl-icon-btn" data-pl="tools" title="${plT("tools")}" aria-label="${plT("tools")}" aria-haspopup="dialog">${uiIcon("search", 20)}</button>
            <button type="button" class="pl-icon-btn" data-pl="refresh" title="${plT("refresh")}" aria-label="${plT("refresh")}">${plButtonIcon("odswiez")}</button>
            <button type="button" class="pl-icon-btn" data-pl="view" id="plView"></button>
          </div>
        </header>
        <div class="pl-work" id="plWork">
          <div class="pl-listing">
            <div id="plBody" class="pl-content" aria-live="polite"></div>
            <p id="plFoot" class="pl-foot"></p>
          </div>
          <section id="plViewer" class="pl-viewer" hidden>
            <header>
              <button type="button" class="pl-icon-btn" data-pl="prev" title="${plT("prev")}" aria-label="${plT("prev")}">${uiIcon("chevron-left", 18)}</button>
              <button type="button" class="pl-icon-btn" data-pl="next" title="${plT("next")}" aria-label="${plT("next")}">${uiIcon("chevron-right", 18)}</button>
              <strong id="plViewerName"></strong>
              <button type="button" class="button primary pl-edit-open" data-pl="edit" id="plEditOpen" title="${plT("edit")}" aria-label="${plT("edit")}" hidden>${uiIcon("file-pen", 16)} <span>${plT("edit")}</span></button>
              <button type="button" class="pl-icon-btn" data-pl="rename" id="plRename" title="${plT("rename")}" aria-label="${plT("rename")}" hidden>${uiIcon("pencil", 18)}</button>
              <a class="pl-icon-btn" id="plViewerDownload" title="${plT("download")}" aria-label="${plT("download")}">${plButtonIcon("pobierz")}</a>
              <button type="button" class="pl-icon-btn pl-full" data-pl="full" title="${plT("full")}" aria-label="${plT("full")}">${plButtonIcon("ekran")}</button>
              <button type="button" class="pl-icon-btn" data-pl="close" title="${plT("close")}" aria-label="${plT("close")}">${uiIcon("close", 20)}</button>
            </header>
            <div id="plViewerBody"></div>
          </section>
        </div>
      </main>
    </div>`;
  bindAccount();
  plBindOrder();
}

const plMessage = (text, extra = "") => { document.querySelector("#plBody").innerHTML = `<div class="pl-message"><p>${text}</p>${extra}</div>`; };

// Spis osób w „Folderach użytkowników”: to nie jest folder na dysku, więc nie da się w nim nic założyć ani go udostępnić.
const plAtUsers = () => plState.folder?.users === true && !plState.rel;
const plPlaceName = (f) => (f.own ? plT("my_folder") : f.users ? plT("user_folders") : escapeHtml(f.name));

const plPlaceHtml = (f) => `
    <a class="pl-place${plState.folder?.id === f.id ? " is-active" : ""}${f.connected ? "" : " is-offline"}" draggable="false" data-place="${f.id}" href="${plHash(f.id, "")}" style="--pl-color:${f.color || "var(--line)"}" title="${escapeHtml(f.path)}">
      <span class="pl-place-icon"><img src="${plImage("miejsca", f.connected ? PL_PLACE_ICONS[f.kind] || "serwer" : "odlaczony")}" alt="" width="160" height="160" draggable="false"></span>
      <span class="pl-place-text"><strong>${plPlaceName(f)}</strong><small>${escapeHtml(f.disk)}${f.connected ? "" : ` · ${plT("offline")}`}</small></span>
    </a>`;

// Działy listy (Darek 28.12.2026): każdy wpis w ramce; dysk fizyczny ma jedną, udziały jednej maszyny jedną pomarańczową.
function plDrawPlaces() {
  const personal = plState.folders.filter((f) => f.own || f.users);
  const rest = plState.folders.filter((f) => !f.own && !f.users).sort((a, b) => plRank(a) - plRank(b) || a.path.localeCompare(b.path, "pl", { numeric: true }));
  const sections = [["sec_server", (f) => f.kind === "disk", "device"], ["sec_usb", (f) => f.kind === "usb", "device"],
    ["sec_netdisk", (f) => f.kind === "network" && f.whole, "device"], ["sec_share", (f) => f.kind === "network" && !f.whole, "machine"]];
  const frame = (list, style, section = "") => `<div class="${style}"${section ? ` data-sec="${section}"` : ""}>${list.map(plPlaceHtml).join("")}</div>`;
  document.querySelector("#plPlaces").innerHTML = personal.map((f) => frame([f], "pl-disk")).join("") + sections.map(([label, match, by]) => {
    const list = rest.filter(match);
    if (!list.length) return "";
    const key = (f) => f[by] || f.device;
    const groups = [...new Set(list.map(key))].map((value) => list.filter((f) => key(f) === value));
    return `<h3 class="pl-section">${plT(label)}</h3>${groups.map((group) => frame(group, by === "machine" ? "pl-disk is-machine" : "pl-disk", label)).join("")}`;
  }).join("");
  plDrawLock();
}

// ── Kolejność dysków: przeciągnij i upuść w obrębie działu, tylko przy otwartej kłódce (Darek 29.12.2026) ──
// Po każdym wczytaniu strony kłódka jest zamknięta, żeby nic nie przesunęło się przypadkiem.
const plOrder = { open: false, drag: null, moved: false };
const plRank = (f) => { const i = (plState.order || []).indexOf(f.id); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };

function plDrawLock() {
  const button = document.querySelector("#plLock"), label = t(`mods.pliki.${plOrder.open ? "order_open" : "order_locked"}`);
  button.hidden = !plState.folders.some((f) => !f.own && !f.users);
  button.innerHTML = uiIcon(plOrder.open ? "unlock" : "lock", 16);
  button.title = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", String(plOrder.open));
  document.querySelector("#plPlaces").classList.toggle("is-sorting", plOrder.open);
}

// W jednej ramce przestawiamy wpisy, między ramkami tego samego działu — całe ramki.
function plDragOver(event) {
  const item = plOrder.drag, over = document.elementFromPoint(event.clientX, event.clientY)?.closest("#plPlaces .pl-place, #plPlaces [data-sec]");
  if (!over) return;
  const frame = item.parentElement, target = over.matches("[data-sec]") ? over : over.parentElement;
  let moving = item, at = over;
  if (target !== frame) {
    if (target.dataset.sec !== frame.dataset.sec) return;
    moving = frame;
    at = target;
  } else if (over === item || over === frame) return;
  const box = at.getBoundingClientRect(), list = getComputedStyle(at.parentElement), row = list.display === "flex" && list.flexDirection === "row";   // telefon układa w rzędzie
  const after = row ? event.clientX > box.left + box.width / 2 : event.clientY > box.top + box.height / 2;
  const ref = after ? at.nextElementSibling : at;
  if (ref === moving || (after && moving === at.nextElementSibling)) return;
  at.parentElement.insertBefore(moving, ref);
  plOrder.moved = true;
}

async function plSaveOrder() {
  const order = [...document.querySelectorAll("#plPlaces [data-sec] .pl-place")].map((a) => a.dataset.place);
  plState.order = order;
  try { await request("/api/pliki/kolejnosc", { method: "PUT", body: JSON.stringify({ order }) }); }
  catch (error) { showToast(plError(error)); }
}

function plBindOrder() {
  const places = document.querySelector("#plPlaces");
  document.querySelector("#plLock").addEventListener("click", () => { plOrder.open = !plOrder.open; plDrawLock(); });
  places.addEventListener("pointerdown", (event) => {
    const item = event.target.closest("[data-sec] .pl-place");
    plOrder.moved = false;
    if (!plOrder.open || !item || event.button !== 0) return;
    plOrder.drag = item;
    item.classList.add("is-dragged");
  });
  window.addEventListener("pointermove", (event) => { if (plOrder.drag) plDragOver(event); });
  const drop = () => {
    if (!plOrder.drag) return;
    plOrder.drag.classList.remove("is-dragged");
    plOrder.drag = null;
    if (plOrder.moved) plSaveOrder();
  };
  window.addEventListener("pointerup", drop);
  window.addEventListener("pointercancel", drop);
  // Przy otwartej kłódce puszczenie dysku po przeciągnięciu nie otwiera go.
  places.addEventListener("click", (event) => { if (plOrder.moved) { event.preventDefault(); plOrder.moved = false; } });
}

function plDrawPath() {
  const parts = plState.rel ? plState.rel.split("/") : [];
  const crumbs = plState.folder ? [{ name: plState.folder.own ? t("mods.pliki.my_folder") : plState.folder.users ? t("mods.pliki.user_folders") : plState.folder.name, rel: "" }, ...parts.map((name, i) => ({ name, rel: parts.slice(0, i + 1).join("/") }))] : [];
  document.querySelector("#plPath").innerHTML = crumbs.map((c, i) => `${i ? uiIcon("chevron-right", 15) : ""}<a href="${plHash(plState.folder.id, c.rel)}"${i === crumbs.length - 1 ? ' aria-current="page"' : ""}>${escapeHtml(c.name)}</a>`).join("");
  const box = document.querySelector("#plPath");
  box.scrollLeft = box.scrollWidth;
}

function plDrawView() {
  const button = document.querySelector("#plView");
  const next = plState.view === "grid" ? "list" : "grid";
  const label = t(`mods.pliki.view_${next}`);
  button.innerHTML = uiIcon(next === "list" ? "list" : "layout-grid", 18);
  button.title = label;
  button.setAttribute("aria-label", label);
}

function plDrawItems() {
  const body = document.querySelector("#plBody");
  if (!plState.items.length) return plMessage(plT("empty"));
  const view = plState.opened ? "list" : plState.view;          // obok podglądu zawsze wąska lista
  body.innerHTML = `<ul class="pl-items is-${view}">
    <li class="pl-head" aria-hidden="true"><span></span><span>${plT("col_name")}</span><span>${plT("col_size")}</span><span>${plT("col_time")}</span><span></span></li>
    ${plState.items.map((item, i) => {
      const kind = plKind(item), rel = plJoin(plState.rel, item.name), name = escapeHtml(item.name);
      return `<li class="pl-item">
        <a class="pl-open" href="${item.dir ? plHash(plState.folder.id, rel) : escapeHtml(plDownload(rel))}"${item.dir ? "" : ` data-pl-file="${i}"`} title="${name}">
          ${plKindIcon(kind)}
          <span class="pl-name">${plShareMark(item)}${name}</span>
          <span class="pl-size">${escapeHtml(plSize(item.size))}</span>
          <span class="pl-time">${escapeHtml(plTime(item.time))}</span>
        </a>
        ${item.dir ? "<span></span>" : `<a class="pl-icon-btn pl-get" href="${escapeHtml(plDownload(rel))}" download title="${plT("download")}" aria-label="${plT("download")}: ${name}">${uiIcon("download", 16)}</a>`}
      </li>`;
    }).join("")}</ul>`;
  plDrawThumbs();
  plMarkPicked();
}

const PL_PROFILE = "/mods/admin/?tab=users";
const plLoggedOut = (error) => error?.code === "user_logged_out";

// Pliki widzi tylko zalogowana osoba (Darek 25.12.2026). Okienko logowania: /konto.js.
function plAskLogin() {
  plState.folders = [];
  plState.folder = null;
  plState.afterLogin = null;
  plDrawPlaces();
  plDrawPath();
  document.querySelector("#plNew").hidden = true;
  document.querySelector("#plUpload").hidden = true;
  plState.writable = false;
  document.querySelector("#plFoot").textContent = "";
  plMessage(plT("login_info"), `<button type="button" class="button primary" data-pl="login">${uiIcon("user", 16)} ${escapeHtml(t("page.account.button_login"))}</button>`);
}

function plFail(error) {
  if (plLoggedOut(error)) return plAskLogin();
  if (error.code === "files_off") return plMessage(plT("off"), `<a class="button primary" href="/mods/admin/?tab=if-pliki">${plT("turn_on")}</a>`);
  plMessage(escapeHtml(plError(error)));
}

async function plLoadFolders() {
  const data = await request("/api/pliki");
  plState.folders = data.folders;
  plState.order = data.order || [];
  plState.admin = data.admin === true;
  plState.thumbs = data.thumbs === true;
}

function plTakeList(data) {
  plState.items = data.items;
  plState.more = data.more;
  plState.writable = data.writable === true;
  plState.sharing = data.sharing === true;
  document.querySelector("#plNew").hidden = !plState.writable && (!plState.sharing || plAtUsers());
  document.querySelector("#plUpload").hidden = !plState.writable;
  plDrawItems();
  document.querySelector("#plFoot").textContent = `${t("mods.pliki.count", { count: data.items.length })}${data.more ? ` ${t("mods.pliki.more", { count: data.more })}` : ""}`;
  plMarkPicked();
}

async function plShow() {
  const [, id = "", rest = ""] = /^#([0-9a-f]{12})(?:\/(.*))?$/.exec(location.hash) || [];
  const turn = ++plState.request;
  plCloseViewer(false);
  document.querySelector("#plFoot").textContent = "";
  plState.writable = false;
  plState.sharing = false;
  plPick.names.clear();
  document.querySelector("#plNew").hidden = true;
  document.querySelector("#plUpload").hidden = true;
  if (!plState.folders.length) {
    plDrawPlaces(); plDrawPath();
    if (!plState.admin) return plMessage(plT("no_access"));
    return plMessage(plT("no_folders"), `<a class="button primary" href="/mods/admin/?tab=if-pliki">${plT("choose_folders")}</a>`);
  }
  plState.folder = plState.folders.find((f) => f.id === id) || null;
  try { plState.rel = plState.folder ? rest.split("/").filter(Boolean).map(decodeURIComponent).join("/") : ""; } catch { plState.rel = ""; }
  plDrawPlaces();
  plDrawPath();
  if (!plState.folder) return plMessage(plT("start"));
  plMessage(plT("loading"));
  try {
    const data = await request(`/api/pliki/lista?f=${plState.folder.id}&p=${encodeURIComponent(plState.rel)}`);
    if (turn !== plState.request) return;        // w międzyczasie kliknięto inny folder
    plTakeList(data);
  } catch (error) {
    if (turn === plState.request) plFail(error);
  }
}

// Podgląd obok listy (Darek 25.12.2026: jeden widok). Każdy plik, także taki, którego nie da się pokazać, otwiera się w tym samym miejscu.
// Kliknięcie pokazuje plik w File Viewerze (tam jest też drukowanie i zapis do HTML); edytor włącza „Edytuj” (Darek 25.12.2026).
async function plOpenFile(index, edit = false) {
  const item = plState.items[index];
  if (!item || item.dir || !(await plMayLeave())) return;
  plEditClose();
  plPlayerClose();
  const rel = plJoin(plState.rel, item.name), turn = ++plState.openTurn;
  const box = document.querySelector("#plViewer"), body = document.querySelector("#plViewerBody");
  const first = !plState.opened;
  plState.opened = true;
  plState.current = index;
  box.hidden = false;
  document.querySelector("#plWork").classList.add("has-preview");
  if (first) {
    history.pushState({ plViewer: true }, "", location.href);   // „wstecz” zamyka podgląd, a nie folder
    plDrawItems();
  }
  plMarkCurrent();
  document.querySelector("#plViewerName").textContent = item.name;
  document.querySelector("#plViewerName").title = item.name;
  const get = document.querySelector("#plViewerDownload");
  get.href = plDownload(rel);
  get.setAttribute("download", "");
  body.innerHTML = `<div class="pl-message"><p>${plT("loading")}</p></div>`;
  const note = (text) => { body.innerHTML = `<div class="pl-message"><p>${escapeHtml(text)}</p><a class="button primary" href="${escapeHtml(plDownload(rel))}" download>${uiIcon("download", 16)} ${plT("download")}</a></div>`; };
  document.querySelector("#plRename").hidden = !plState.writable;
  document.querySelector("#plEditOpen").hidden = edit || !plCanEdit(item);
  try {
    if (edit && plCanEdit(item)) {
      if (await plEdit(item, rel, turn)) return;
      if (turn === plState.openTurn) return note(t("mods.pliki.err_files_not_text"));
    }
    if (turn !== plState.openTurn) return;
    if (!plKind(item).view) return note(t("mods.pliki.no_preview"));
    const data = await request("/api/pliki/otworz", { method: "POST", body: JSON.stringify({ f: plState.folder.id, p: rel }) });
    if (turn !== plState.openTurn) return;        // w międzyczasie kliknięto inny plik albo zamknięto podgląd
    if (data.media) return await plPlay(data, item, body, turn, note);
    const lang = String(window.IF_LANG?.code || "").startsWith("de") ? "de" : "en";
    const theme = document.documentElement.dataset.mode === "d" ? "light" : "dark";
    const frame = document.createElement("iframe");
    frame.title = item.name;
    frame.referrerPolicy = "no-referrer";
    frame.allow = "fullscreen";
    // Bez allow-same-origin: otwierany plik i program podglądu nie widzą strony ani logowania.
    frame.sandbox = "allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals";
    const ui = /^(de|en)/.test(String(window.IF_LANG?.code || "")) ? lang : "pl";
    const ask = new URLSearchParams({ lang, ui, theme, url: location.origin + data.path });
    const book = /\.epub$/i.test(item.name);
    if (book) { ask.set("toc", t("mods.pliki.book_toc")); ask.set("fail", t("mods.pliki.no_preview")); }
    frame.src = `/viewer/${book ? "epub.html" : ""}?${ask}`;
    body.replaceChildren(frame);
  } catch (error) {
    if (turn !== plState.openTurn) return;
    if (plLoggedOut(error)) { plCloseViewer(true); return plAskLogin(); }
    note(plError(error));
  }
}

function plNeighbour(step) {
  let i = plState.current + step;
  while (plState.items[i]?.dir) i += step;
  return plState.items[i] ? i : -1;
}

function plMarkCurrent() {
  document.querySelectorAll(".pl-item.is-current").forEach((el) => el.classList.remove("is-current"));
  const link = document.querySelector(`[data-pl-file="${plState.current}"]`);
  link?.closest(".pl-item").classList.add("is-current");
  link?.scrollIntoView({ block: "nearest" });
  document.querySelector('[data-pl="prev"]').disabled = plNeighbour(-1) < 0;
  document.querySelector('[data-pl="next"]').disabled = plNeighbour(1) < 0;
}

function plCloseViewer(back) {
  if (!plState.opened) return;
  plState.openTurn += 1;
  plState.opened = false;
  plEditClose();
  plPlayerClose();
  document.querySelector("#plViewerBody").replaceChildren();   // zatrzymuje także film i muzykę
  document.querySelector("#plViewer").hidden = true;
  document.querySelector("#plViewer").classList.remove("is-full");
  document.querySelector("#plWork").classList.remove("has-preview");
  if (plState.items.length) plDrawItems();
  document.querySelector(`[data-pl-file="${plState.current}"]`)?.scrollIntoView({ block: "nearest" });
  if (back) history.back();
}

async function plStart() {
  plState.folders = [];                                          // foldery poprzedniej osoby nie zostają na ekranie
  plState.folder = null;
  plDrawPlaces();
  plDrawPath();
  try { await plLoadFolders(); } catch (error) { return plFail(error); }
  await plShow();
}

plShell();
plDrawView();
// Odnośnik do innego folderu przy niezapisanych zmianach: najpierw pytanie, potem przejście.
document.addEventListener("click", async (event) => {
  const link = event.target.closest("a[href]");
  if (!link || !plEditor.dirty || link.matches(".pl-open") || link.hasAttribute("download") || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (await plMayLeave()) location.href = link.href;
}, true);
document.addEventListener("click", async (event) => {
  const action = event.target.closest("[data-pl]")?.dataset.pl;
  if (action === "refresh" && await plMayLeave()) plStart();
  if (action === "new") {                                       // to samo menu co w pustym miejscu — w pełnym folderze nie ma gdzie kliknąć
    const button = document.querySelector("#plNew"), spot = button.getBoundingClientRect();
    plMenuOpen(button, spot.left, spot.bottom + 6);
  }
  if (action === "upload") plUploadMenu(document.querySelector("#plUpload"));
  if (action === "rename") plRename();
  if (action === "edit") plOpenFile(plState.current, true);
  if (action === "login") accountOpen(PL_PROFILE, true);
  if (action === "close" && await plMayLeave()) plCloseViewer(true);
  if (action === "prev" || action === "next") plOpenFile(plNeighbour(action === "next" ? 1 : -1));
  if (action === "full") document.querySelector("#plViewer").classList.toggle("is-full");
  if (action === "view") {
    plState.view = plState.view === "grid" ? "list" : "grid";
    try { localStorage.setItem("ifs.pliki.widok", plState.view); } catch {}
    plDrawView();
    if (document.querySelector(".pl-items")) plDrawItems();
  }
});
document.addEventListener("keydown", (event) => {
  if (!plState.opened || event.ctrlKey || event.altKey || event.metaKey || event.target.closest("input, select, .cm-editor, dialog[open]")) return;
  if (plPlayer && (event.key !== "Escape" || document.fullscreenElement)) return;   // przy filmie strzałki przewijają film
  if (event.key === "Escape") plMayLeave().then((leave) => leave && plCloseViewer(true));
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); plOpenFile(plNeighbour(event.key === "ArrowRight" ? 1 : -1)); }
});
// Zalogowanie, wylogowanie albo zmiana osoby: foldery od nowa. Po wygaśnięciu przy zapisie ta sama osoba kończy zapis.
window.addEventListener("if-account", () => {
  const login = account.user?.login || "", after = plState.afterLogin;
  if (after && login === after.login) { plState.afterLogin = null; return after.work(); }
  if (login === plState.login) return;
  plState.login = login;
  plState.afterLogin = null;
  if (plEditor.dirty) return;                                    // treść zostaje w edytorze, prawa i tak sprawdza serwer
  plCloseViewer(true);
  plStart();
});
window.addEventListener("popstate", async () => {
  if (!plState.opened) return;
  if (!plEditor.dirty) return plCloseViewer(false);
  history.pushState({ plViewer: true }, "", location.href);      // „wstecz” przy niezapisanych zmianach: zostajemy i pytamy
  if (await plMayLeave()) plCloseViewer(true);
});
window.addEventListener("hashchange", plShow);
// Pierwsze wczytanie robi „if-account” po sprawdzeniu, kto jest zalogowany (bindAccount).
