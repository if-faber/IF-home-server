// mods/pliki/zaznacz.js — zaznaczanie (Darek 25.12.2026: „Pliki reagują na jeden klik. Trudno zaznaczyć”).
// Mysz: jeden klik zaznacza, dwa otwierają; Ctrl dokłada, Shift zaznacza od–do, Ctrl+A wszystko, Esc odznacza.
// Palec: dotknięcie otwiera; „Zaznacz” z menu po przytrzymaniu włącza zaznaczanie kolejnych dotknięciem.
const plPick = { names: new Set(), from: "", touch: false };
const plPicked = () => plState.items.filter((item) => plPick.names.has(item.name));

function plMarkPicked() {
  plPick.names = new Set(plPicked().map((item) => item.name));   // czego nie ma już na liście, to nie jest zaznaczone
  document.querySelectorAll(".pl-item").forEach((row, i) => row.classList.toggle("is-picked", plPick.names.has(plState.items[i]?.name)));
  const foot = document.querySelector("#plFoot"), count = plPick.names.size;
  foot.querySelector("b")?.remove();
  if (count) foot.insertAdjacentHTML("beforeend", `<b> · ${plT("picked", { count })}</b>`);
}

function plPickOnly(...names) {
  plPick.names = new Set(names);
  plPick.from = names[0] || "";
  plMarkPicked();
}

function plPickToggle(name) {
  if (!plPick.names.delete(name)) plPick.names.add(name);
  plPick.from = name;
  plMarkPicked();
}

function plPickTo(index) {
  const from = Math.max(0, plState.items.findIndex((item) => item.name === plPick.from));
  plPick.names = new Set(plState.items.slice(Math.min(from, index), Math.max(from, index) + 1).map((item) => item.name));
  plMarkPicked();
}

async function plOpenItem(index) {
  const item = plState.items[index];
  if (!item) return;
  if (!item.dir) return plOpenFile(index);
  if (await plMayLeave()) location.hash = plHash(plState.folder.id, plJoin(plState.rel, item.name));
}

const plRowIndex = (target) => [...document.querySelectorAll(".pl-item")].indexOf(target.closest?.(".pl-item"));

document.addEventListener("pointerdown", (event) => { plPick.touch = event.pointerType === "touch"; }, true);
document.addEventListener("click", (event) => {
  const link = event.target.closest(".pl-open");
  if (!link) {
    if (event.target.closest(".pl-listing") && !event.target.closest("a, button") && plPick.names.size) plPickOnly();
    return;
  }
  event.preventDefault();
  const index = plRowIndex(link), name = plState.items[index]?.name;
  if (event.detail === 0) return plOpenItem(index);              // Enter na klawiaturze
  if (plPick.touch) return plPick.names.size ? plPickToggle(name) : plOpenItem(index);
  if (event.shiftKey) return plPickTo(index);
  if (event.ctrlKey || event.metaKey) return plPickToggle(name);
  plPickOnly(name);
});
document.addEventListener("dblclick", (event) => {
  const link = event.target.closest(".pl-open");
  if (link && !plPick.touch && !event.ctrlKey && !event.metaKey && !event.shiftKey) plOpenItem(plRowIndex(link));
});
document.addEventListener("keydown", (event) => {
  if (event.target.closest("input, select, textarea, .cm-editor, dialog[open]")) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a" && plState.items.length) {
    event.preventDefault();
    plPickOnly(...plState.items.map((item) => item.name));
  }
  if (event.key === "Delete" && plState.writable && plPick.names.size) { event.preventDefault(); plDelete(plPicked()); }
  if (event.key === "Escape" && !plState.opened && plPick.names.size) plPickOnly();
});
