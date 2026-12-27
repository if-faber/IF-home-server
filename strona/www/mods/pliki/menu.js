// mods/pliki/menu.js — menu pod prawym przyciskiem myszy (Darek 25.12.2026: „PPM”). Na telefonie: przytrzymanie palcem.
// Shift + prawy przycisk zostawia zwykłe menu przeglądarki.
const plMenu = { box: null, from: null, timer: 0, x: 0, y: 0, held: false };

function plMenuClose(focus = false) {
  if (!plMenu.box) return;
  plMenu.box.remove();
  plMenu.box = null;
  if (focus) plMenu.from?.focus?.();
}

// Pozycja: [ikona, napis, co robi, czy działa tutaj]. Czego tu nie wolno, jest widoczne, ale wyszarzone.
// „main” to menu, „plus” to to, co kryje się pod „+” (układ jak w podglądzie, który Darek pokazał 27.12.2026).
function plMenuItems(index, picked) {
  const item = plState.items[index], can = plState.writable, clip = Boolean(plState.clip) && can;
  const all = () => plPickOnly(...plState.items.map((entry) => entry.name));
  const create = [
    ["folder-plus", "new_folder", () => plNewFolder(), can],
    ["file-plus", "new_file", () => plNewFile(), can],
    ["upload", "upload_files", () => plUploadPick(false), can],
    ["upload", "upload_folder", () => plUploadPick(true), can]
  ];
  if (picked.length > 1) return { plus: create, main: [["copy", "copy", () => plCopy(picked), true], ["folder-input", "move", () => plMove(picked), can],
    ["list-checks", "pick_all", all, true], ["trash", "delete", () => plDelete(picked), can]] };
  if (!item) return { main: [
    ...create,
    ...(plState.sharing && !plAtUsers() ? [["share", "share_this", () => plShare(plState.rel, plState.rel.split("/").pop() || (plState.folder.own ? t("mods.pliki.my_folder") : plState.folder.name)), true]] : []),
    ["clipboard-paste", "paste", () => plPaste(plState.rel), clip],
    ...(can ? [["trash", "trash", () => plTrash(), true]] : []),
    ...(plState.items.length ? [["list-checks", "pick_all", all, true]] : []),
    ["refresh-cw", "refresh", async () => { if (await plMayLeave()) plStart(); }, true]
  ] };
  const edit = plCanEdit(item);
  return {
    plus: [...create, ...(item.dir ? [["upload", "upload_into", () => plUploadPick(false, plJoin(plState.rel, item.name)), can]] : [])],
    main: [
      ["info", "info", () => plInfo(item), true],
      ...(plState.admin && !(plState.folder.users && !plState.rel) ? [["lock", "rules", () => plRules(plJoin(plState.rel, item.name), item.name), true]] : []),
      ["folder-open", "open", () => plOpenItem(index), true],
      ...(item.dir ? [] : [["file-pen", "edit", () => plOpenFile(index, true), edit], ["printer", "print", () => plPrint(index), plCanPrint(item)], ["download", "download", () => document.querySelectorAll(".pl-item")[index].querySelector(".pl-get").click(), true]]),
      ...(item.dir && plState.sharing ? [["share", "share", () => plShare(plJoin(plState.rel, item.name), item.name), true]] : []),
      ...(plPick.touch ? [["list-checks", "pick", () => plPickToggle(item.name), true]] : []),
      ["pencil", "rename", () => plRename(index), can],
      ["copy", "copy", () => plCopy([item]), true],
      ...(item.dir ? [["clipboard-paste", "paste", () => plPaste(plJoin(plState.rel, item.name)), clip]] : []),
      ["folder-input", "move", () => plMove([item]), can],
      ["list-checks", "pick_all", all, true],
      ["trash", "delete", () => plDelete([item]), can]
    ]
  };
}

function plMenuOpen(target, x, y) {
  plMenuClose();
  const row = target.closest(".pl-item"), index = row ? [...document.querySelectorAll(".pl-item")].indexOf(row) : -1;
  // Menu na zaznaczonej pozycji dotyczy wszystkich zaznaczonych, na innej — tylko jej.
  const name = plState.items[index]?.name, picked = plPick.names.has(name) ? plPicked() : [];
  if (index >= 0 && !picked.length && !plPick.touch) plPickOnly(name);
  const menu = plMenuItems(index, picked), box = document.createElement("div");
  box.className = "pl-menu";
  box.setAttribute("role", "menu");
  const count = Math.max(picked.length, index >= 0 ? 1 : 0);
  // Ekran „main” albo „plus” w tym samym okienku.
  const show = (view) => {
    const actions = menu[view], plus = view === "plus";
    const head = menu.plus ? `<div class="pl-menu-head"><button type="button" class="pl-menu-switch" aria-label="${plT(plus ? "back" : "add")}" title="${plT(plus ? "back" : "add")}">${uiIcon(plus ? "arrow-left" : "plus", 20)}</button><b title="${escapeHtml(picked.length > 1 ? t("mods.pliki.picked", { count }) : name)}">${count}</b></div>` : "";
    box.innerHTML = `${head}${plState.writable ? "" : `<small>${plT("locked")}</small>`}${actions.map(([icon, key, , works]) => `<button type="button" role="menuitem" class="pl-menu-item"${works ? "" : " disabled"}>${uiIcon(icon, 18)} ${plT(key)}</button>`).join("")}`;
    box.querySelectorAll(".pl-menu-item").forEach((button, i) => button.addEventListener("click", () => { plMenuClose(); actions[i][2](); }));
    box.querySelector(".pl-menu-switch")?.addEventListener("click", (event) => { event.stopPropagation(); show(plus ? "main" : "plus"); box.querySelector(".pl-menu-item:not(:disabled), .pl-menu-switch").focus({ preventScroll: true }); });
  };
  show("main");
  document.body.append(box);
  const size = box.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(x, innerWidth - size.width - 8))}px`;
  box.style.top = `${Math.max(8, Math.min(y, innerHeight - size.height - 8))}px`;
  Object.assign(plMenu, { box, from: row?.querySelector(".pl-open") });
  box.querySelector(".pl-menu-item:not(:disabled)").focus({ preventScroll: true });
}

const plMenuPlace = (event) => (plState.folder && document.querySelector("#plBody .pl-items, #plBody .pl-message") ? event.target.closest?.(".pl-listing") : null);

document.addEventListener("contextmenu", (event) => {
  if (event.target.closest(".pl-menu")) return event.preventDefault();
  if (event.shiftKey || !plMenuPlace(event)) return plMenuClose();
  event.preventDefault();
  if (plMenu.held) return;                                     // menu otworzyło już przytrzymanie palcem
  const spot = event.target.getBoundingClientRect(), keyboard = event.button !== 2 && !event.clientX;
  plMenuOpen(event.target, keyboard ? spot.left + 24 : event.clientX, keyboard ? spot.bottom : event.clientY);
});

// Przytrzymanie palcem (iPhone nie wysyła „contextmenu”). Przesunięcie palca to przewijanie, nie menu.
document.addEventListener("pointerdown", (event) => {
  if (plMenu.box && !event.target.closest(".pl-menu")) plMenuClose();
  plMenu.held = false;
  clearTimeout(plMenu.timer);
  if (event.pointerType !== "touch" || !plMenuPlace(event)) return;
  Object.assign(plMenu, { x: event.clientX, y: event.clientY });
  plMenu.timer = setTimeout(() => { plMenu.held = true; plMenuOpen(event.target, plMenu.x, plMenu.y); }, 500);
}, true);
document.addEventListener("pointermove", (event) => { if (Math.hypot(event.clientX - plMenu.x, event.clientY - plMenu.y) > 10) clearTimeout(plMenu.timer); }, true);
for (const name of ["pointerup", "pointercancel"]) document.addEventListener(name, () => clearTimeout(plMenu.timer), true);
// Puszczenie palca po przytrzymaniu nie otwiera pliku ani nie wybiera pozycji, jeśli menu wyskoczyło pod palcem.
document.addEventListener("click", (event) => {
  if (!plMenu.held) return;
  plMenu.held = false;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);

document.addEventListener("keydown", (event) => {
  if (!plMenu.box) return;
  const buttons = [...plMenu.box.querySelectorAll("button:not(:disabled)")], at = buttons.indexOf(document.activeElement);
  if (event.key === "Escape" || event.key === "Tab") plMenuClose(true);
  else if (event.key === "ArrowDown" || event.key === "ArrowUp") buttons[(at + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();
  else if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
for (const name of ["resize", "blur", "hashchange", "popstate"]) window.addEventListener(name, () => plMenuClose());
document.addEventListener("scroll", (event) => { if (event.target !== plMenu.box) plMenuClose(); }, true);

// Drukujemy to, co pokazuje podgląd; filmów, muzyki i książek EPUB nie.
const plCanPrint = (item) => Boolean(plKind(item).view) && !/\.(mp4|m4v|mov|webm|mp3|ogg|oga|opus|wav|flac|m4a|aac|epub)$/i.test(item.name);

async function plPrint(index) {
  await plOpenFile(index);
  const frame = document.querySelector("#plViewerBody iframe");
  if (!frame) return;
  const none = (event) => {
    if (event.source !== frame.contentWindow || event.data !== "if-print-none") return;
    window.removeEventListener("message", none);
    document.querySelector("#plViewerName").textContent += ` — ${t("mods.pliki.print_none")}`;
  };
  window.addEventListener("message", none);
  frame.addEventListener("load", () => frame.contentWindow.postMessage("if-print", "*"), { once: true });
}

async function plInfo(item) {
  const kind = item.dir ? t("mods.pliki.info_folder") : /\.([^.]+)$/.exec(item.name)?.[1]?.toUpperCase() || t("mods.pliki.info_file");
  const rows = [["col_name", item.name], ["info_kind", kind], ...(item.dir ? [] : [["col_size", `${plSize(item.size)} (${item.size} B)`]]), ["col_time", plTime(item.time)],
    ["info_place", [plState.folder.path, plState.rel].filter(Boolean).join("/")]];
  const dialog = document.createElement("dialog");
  dialog.innerHTML = `<form class="modal-panel" method="dialog"><header class="modal-heading"><div><h2>${plT("info")}</h2></div></header>
    <dl class="pl-info">${rows.map(([key, value]) => `<dt>${plT(key)}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>
    <menu><button class="button primary">${plT("close")}</button></menu></form>`;
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
