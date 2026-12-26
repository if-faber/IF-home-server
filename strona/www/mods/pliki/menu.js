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
function plMenuItems(index, picked) {
  if (picked.length > 1) return [["copy", "copy", () => plCopy(picked), true], ["folder-input", "move", () => plMove(picked), plState.writable], ["trash", "delete", () => plDelete(picked), plState.writable]];
  const item = plState.items[index], can = plState.writable, clip = Boolean(plState.clip) && can;
  if (!item) return [
    ["file-plus", "new_file", () => plNewFile(), can],
    ["folder-plus", "new_folder", () => plNewFolder(), can],
    ...(plState.sharing ? [["share", "share_this", () => plShare(plState.rel, plState.rel.split("/").pop() || (plState.folder.own ? t("mods.pliki.my_folder") : plState.folder.name)), true]] : []),
    ["clipboard-paste", "paste", () => plPaste(plState.rel), clip],
    ...(can ? [["trash", "trash", () => plTrash(), true]] : []),
    ["refresh-cw", "refresh", async () => { if (await plMayLeave()) plStart(); }, true]
  ];
  const edit = plCanEdit(item);
  return [
    ["folder-open", "open", () => plOpenItem(index), true],
    ...(item.dir ? [] : [["file-pen", "edit", () => plOpenFile(index, true), edit]]),
    ...(plPick.touch ? [["list-checks", "pick", () => plPickToggle(item.name), true]] : []),
    ["pencil", "rename", () => plRename(index), can],
    ["copy", "copy", () => plCopy([item]), true],
    ...(item.dir ? [["clipboard-paste", "paste", () => plPaste(plJoin(plState.rel, item.name)), clip]] : []),
    ["folder-input", "move", () => plMove([item]), can],
    ...(item.dir && plState.sharing ? [["share", "share", () => plShare(plJoin(plState.rel, item.name), item.name), true]] : []),
    ...(item.dir ? [] : [["download", "download", () => document.querySelectorAll(".pl-item")[index].querySelector(".pl-get").click(), true]]),
    ["trash", "delete", () => plDelete([item]), can]
  ];
}

function plMenuOpen(target, x, y) {
  plMenuClose();
  const row = target.closest(".pl-item"), index = row ? [...document.querySelectorAll(".pl-item")].indexOf(row) : -1;
  // Menu na zaznaczonej pozycji dotyczy wszystkich zaznaczonych, na innej — tylko jej.
  const name = plState.items[index]?.name, picked = plPick.names.has(name) ? plPicked() : [];
  if (index >= 0 && !picked.length && !plPick.touch) plPickOnly(name);
  const actions = plMenuItems(index, picked), box = document.createElement("div");
  box.className = "pl-menu";
  box.setAttribute("role", "menu");
  box.innerHTML = `${index >= 0 ? `<strong>${picked.length > 1 ? plT("picked", { count: picked.length }) : escapeHtml(name)}</strong>` : ""}${plState.writable ? "" : `<small>${plT("locked")}</small>`}${actions.map(([icon, key, , works]) => `<button type="button" role="menuitem"${works ? "" : " disabled"}>${uiIcon(icon, 18)} ${plT(key)}</button>`).join("")}`;
  box.querySelectorAll("button").forEach((button, i) => button.addEventListener("click", () => { plMenuClose(); actions[i][2](); }));
  document.body.append(box);
  const size = box.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(x, innerWidth - size.width - 8))}px`;
  box.style.top = `${Math.max(8, Math.min(y, innerHeight - size.height - 8))}px`;
  Object.assign(plMenu, { box, from: row?.querySelector(".pl-open") });
  box.querySelector("button:not(:disabled)").focus({ preventScroll: true });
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
document.addEventListener("scroll", () => plMenuClose(), true);
