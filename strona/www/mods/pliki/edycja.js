// mods/pliki/edycja.js — edycja plików tekstowych (próba, Darek 25.12.2026): nowy plik, zapis, zmiana nazwy, poprzednie wersje.
// Działa tylko tam, gdzie serwer pozwala na zapis (plState.writable). Edytor CodeMirror wczytuje się dopiero przy pierwszym pliku.
const PL_TEXT_KINDS = new Set(["tekst", "ustawienia", "kod", "baza", "gcode", "nieznany"]);
const PL_EDIT_MAX = 2 * 1024 * 1024;
const plEditor = { view: null, rel: "", mark: "", saved: "", dirty: false, saving: false, old: null };
const plExt = (name) => (/\.([^.]+)$/.exec(name)?.[1] || "").toLowerCase();
const plQuery = (rel) => `f=${encodeURIComponent(plState.folder.id)}&p=${encodeURIComponent(rel)}`;
let plEditorScript = null;

function plLoadEditor() {
  plEditorScript ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./edytor/codemirror.js?v=1";
    script.onload = resolve;
    script.onerror = () => { plEditorScript = null; script.remove(); reject(new Error(t("mods.pliki.err_editor"))); };
    document.head.append(script);
  });
  return plEditorScript;
}

const plCanEdit = (item) => {
  const kind = plKind(item);
  return plState.writable && !item.dir && PL_TEXT_KINDS.has(kind.image) && (item.size ?? 0) <= PL_EDIT_MAX;
};

function plEditClose() {
  plEditor.view?.destroy();
  Object.assign(plEditor, { view: null, rel: "", mark: "", saved: "", dirty: false, saving: false, old: null });
}

// Pytanie przed porzuceniem niezapisanych zmian. true = można iść dalej.
async function plMayLeave() {
  if (!plEditor.view || !plEditor.dirty) return true;
  const leave = await ifConfirm(t("mods.pliki.leave_ask"), { okLabel: t("mods.pliki.leave_yes"), cancelLabel: t("mods.pliki.leave_no"), danger: true });
  if (leave) plEditor.dirty = false;
  return leave;
}

function plEditStatus(text) {
  const box = document.querySelector("#plEditStatus");
  if (!box) return;
  box.textContent = text || t(`mods.pliki.${plEditor.saving ? "saving" : plEditor.dirty ? "unsaved" : "saved"}`);
  box.classList.toggle("is-dirty", plEditor.dirty);
  document.querySelector('[data-edit="save"]').disabled = !plEditor.dirty || plEditor.saving;
}

// Otwiera plik w edytorze. false = to nie jest tekst, plik ma pokazać viewer.
async function plEdit(item, rel, turn) {
  let data;
  try {
    [data] = await Promise.all([request(`/api/pliki/tekst?${plQuery(rel)}`), plLoadEditor()]);
  } catch (error) {
    if (["files_not_text", "files_too_big"].includes(error.code)) return false;
    throw error;
  }
  if (turn !== plState.openTurn) return true;
  const phrases = window.IF_I18N?.has?.("mods.pliki.cm_find") ? { Find: t("mods.pliki.cm_find"), Replace: t("mods.pliki.cm_replace"), next: t("mods.pliki.cm_next"),
    previous: t("mods.pliki.cm_previous"), all: t("mods.pliki.cm_all"), "match case": t("mods.pliki.cm_case"), regexp: t("mods.pliki.cm_regexp"),
    "by word": t("mods.pliki.cm_word"), replace: t("mods.pliki.cm_replace_one"), "replace all": t("mods.pliki.cm_replace_all"), close: t("mods.pliki.close"),
    "$ unchanged lines": t("mods.pliki.cm_unchanged") } : {};
  document.querySelector("#plViewerBody").innerHTML = `
    <div class="pl-editor">
      <div class="pl-edit-bar">
        <span id="plEditStatus" role="status"></span>
        <button type="button" class="button" data-edit="preview" title="${plT("preview")}" aria-label="${plT("preview")}">${uiIcon("eye", 16)} <span>${plT("preview")}</span></button>
        <button type="button" class="button" data-edit="search" title="${plT("search")}" aria-label="${plT("search")}">${uiIcon("search", 16)} <span>${plT("search")}</span></button>
        <button type="button" class="button" data-edit="versions" title="${plT("versions")}" aria-label="${plT("versions")}">${uiIcon("file-clock", 16)} <span>${plT("versions")}</span></button>
        <button type="button" class="button primary" data-edit="save">${uiIcon("save", 16)} <span>${plT("save")}</span></button>
      </div>
      <div class="pl-edit-bar pl-versions" id="plVersions" hidden></div>
      <div id="plEditText" class="pl-edit-text"></div>
    </div>`;
  plEditClose();
  Object.assign(plEditor, { rel, mark: data.mark, saved: data.text });
  plEditor.view = window.IfEdytor.create({
    parent: document.querySelector("#plEditText"), text: data.text, ext: plExt(item.name), readOnly: !data.writable, phrases,
    dark: document.documentElement.dataset.mode !== "d",
    onChange: () => { plEditor.dirty = plEditor.view.text() !== plEditor.saved; plEditStatus(); },
    onSave: () => plSave()
  });
  plEditStatus(data.writable ? "" : t("mods.pliki.locked"));
  return true;
}

async function plSave() {
  const { view, rel } = plEditor;
  if (!view || !plEditor.dirty || plEditor.saving) return;
  const text = view.text();
  plEditor.saving = true;
  plEditStatus();
  try {
    const data = await request("/api/pliki/zapisz", { method: "POST", body: JSON.stringify({ f: plState.folder.id, p: rel, text, mark: plEditor.mark }) });
    if (plEditor.view !== view) return;
    Object.assign(plEditor, { mark: data.mark, saved: text, saving: false, dirty: view.text() !== text });
    plEditStatus();
    if (!document.querySelector("#plVersions").hidden) await plVersions();
  } catch (error) {
    if (plEditor.view !== view) return;
    plEditor.saving = false;
    plEditStatus();
    // Sesja wygasła: PIN i ponowny zapis, bez zamykania edytora.
    if (plLoggedOut(error)) { plState.afterLogin = { login: plState.login, work: plSave }; return accountOpen(PL_PROFILE, true); }
    if (error.code !== "files_changed") return ifAlert(plError(error));
    if (await ifConfirm(t("mods.pliki.changed_ask"), { okLabel: t("mods.pliki.changed_show"), cancelLabel: t("mods.pliki.changed_wait") })) await plShowDisk(view, rel);
  }
}

// Plik zmienił ktoś inny: obok mojej treści widać tę z dysku. Zapis jest wtedy świadomy, a tamta treść zostaje w wersjach.
async function plShowDisk(view, rel) {
  try {
    const data = await request(`/api/pliki/tekst?${plQuery(rel)}`);
    if (plEditor.view !== view) return;
    Object.assign(plEditor, { mark: data.mark, saved: data.text, dirty: view.text() !== data.text });
    view.compare(data.text);
    plEditStatus();
  } catch (error) { ifAlert(plError(error)); }
}

async function plVersions() {
  const { view, rel } = plEditor, box = document.querySelector("#plVersions");
  try {
    const { versions } = await request(`/api/pliki/wersje?${plQuery(rel)}`);
    if (plEditor.view !== view) return;
    box.hidden = false;
    view.compare(null);
    plEditor.old = null;
    box.innerHTML = versions.length ? `
      <select id="plVersion" aria-label="${plT("versions")}"><option value="">${plT("versions_pick")}</option>${versions.map((v) => `<option value="${v.id}">${escapeHtml(plTime(v.time))} · ${escapeHtml(plSize(v.size))}</option>`).join("")}</select>
      <button type="button" class="button" data-edit="restore" disabled>${plT("restore")}</button>
      <button type="button" class="button" data-edit="versions-close">${plT("close")}</button>`
      : `<span>${plT("versions_none")}</span><button type="button" class="button" data-edit="versions-close">${plT("close")}</button>`;
  } catch (error) { ifAlert(plError(error)); }
}

function plNameDialog(title, value, isDir = false) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.innerHTML = `
      <form class="modal-panel">
        <header class="modal-heading"><div><h2>${escapeHtml(title)}</h2></div></header>
        <label>${plT(isDir ? "col_name" : "name_label")}<input type="text" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
        <p class="pl-name-note" aria-live="polite"${isDir ? " hidden" : ""}>${plT("name_note")}</p>
        <menu><button type="button" class="button" data-no>${escapeHtml(uiT("dialog_cancel"))}</button><button class="button primary">${escapeHtml(uiT("dialog_ok"))}</button></menu>
      </form>`;
    const input = dialog.querySelector("input"), note = dialog.querySelector(".pl-name-note");
    input.value = value;
    input.addEventListener("input", () => {
      const from = plExt(value), to = plExt(input.value.trim());
      note.textContent = value && from !== to ? t("mods.pliki.ext_note", { from: from ? `.${from}` : "—", to: to ? `.${to}` : "—" }) : t("mods.pliki.name_note");
    });
    let result = "";
    dialog.querySelector("form").addEventListener("submit", (event) => { event.preventDefault(); result = input.value.trim(); if (result) dialog.close(); });
    dialog.querySelector("[data-no]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { dialog.remove(); resolve(result); });
    document.body.append(dialog);
    dialog.showModal();
    input.focus();
    const dot = isDir ? -1 : value.lastIndexOf(".");
    input.setSelectionRange(0, dot > 0 ? dot : value.length);
  });
}

// Lista od nowa i otwarcie pliku o podanej nazwie, bez wychodzenia z folderu.
async function plReloadAndOpen(name, edit) {
  const turn = ++plState.request;
  const data = await request(`/api/pliki/lista?${plQuery(plState.rel)}`);
  if (turn !== plState.request) return;
  plTakeList(data);
  const index = plState.items.findIndex((item) => !item.dir && item.name === name);
  if (index >= 0) await plOpenFile(index, edit);
}

async function plNewFile() {
  if (!(await plMayLeave())) return;
  const name = await plNameDialog(t("mods.pliki.new_file"), "");
  if (!name) return;
  try {
    const data = await request("/api/pliki/nowy", { method: "POST", body: JSON.stringify({ f: plState.folder.id, p: plState.rel, name }) });
    await plReloadAndOpen(data.name, true);
  } catch (error) { plLoggedOut(error) ? plAskLogin() : ifAlert(plError(error)); }
}

// Z ołówka: otwarty plik. Z menu pod prawym przyciskiem: dowolna pozycja z listy, bez otwierania jej.
async function plRename(index = plState.current) {
  const item = plState.items[index], current = plState.opened ? plState.items[plState.current]?.name : "";
  if (!item) return;
  const isOpen = item.name === current;
  if (isOpen && plEditor.dirty) return ifAlert(t("mods.pliki.rename_save_first"));
  const name = await plNameDialog(t("mods.pliki.rename"), item.name, item.dir);
  if (!name || name === item.name) return;
  await plChange(async () => {
    const data = await plSend("nazwa", { p: plJoin(plState.rel, item.name), name });
    await (isOpen ? plReloadAndOpen(data.name, Boolean(plEditor.view)) : plRefreshList());
  });
}

const plSend = (what, body) => request(`/api/pliki/${what}`, { method: "POST", body: JSON.stringify({ f: plState.folder.id, ...body }) });
async function plChange(work) {
  try { await work(); } catch (error) { plLoggedOut(error) ? plAskLogin() : ifAlert(plError(error)); }
}

// Lista od nowa. Otwarty plik zostaje, zmienia się najwyżej jego miejsce na liście.
async function plRefreshList() {
  const turn = ++plState.request, current = plState.opened ? plState.items[plState.current]?.name : "";
  const list = await request(`/api/pliki/lista?${plQuery(plState.rel)}`);
  if (turn !== plState.request) return;
  plTakeList(list);
  if (!plState.opened) return;
  plState.current = plState.items.findIndex((entry) => !entry.dir && entry.name === current);
  plMarkCurrent();
}

async function plNewFolder() {
  const name = await plNameDialog(t("mods.pliki.new_folder"), "", true);
  if (name) await plChange(async () => { await plSend("nowy", { p: plState.rel, name, dir: true }); await plRefreshList(); });
}

const plNames = (items) => (items.length === 1 ? `„${items[0].name}”` : t("mods.pliki.items", { count: items.length }));

// Po kolei, a przy błędzie stop: lista pokazuje, co już się udało, a okienko mówi, na czym stanęło.
async function plEach(items, work) {
  let failed = null;
  for (const item of items) {
    try { await work(item); } catch (error) { failed = { item, error }; break; }
  }
  if (plLoggedOut(failed?.error)) return plAskLogin();
  await plChange(plRefreshList);
  if (failed) ifAlert(`${failed.item.name}: ${plError(failed.error)}`);
  return !failed;
}

function plCopy(items) {
  plState.clip = { f: plState.folder.id, items: items.map((item) => ({ name: item.name, p: plJoin(plState.rel, item.name) })) };
  showToast(t("mods.pliki.copied", { name: plNames(items) }));
}

async function plPaste(rel) {
  const { f, items } = plState.clip, to = plState.folder.id;
  let last = "";
  showToast(t("mods.pliki.pasting", { name: plNames(items) }));
  const done = await plEach(items, async (item) => {
    last = (await request("/api/pliki/kopiuj", { method: "POST", body: JSON.stringify({ f, p: item.p, tf: to, tp: rel }) })).name;
  });
  if (done) showToast(t("mods.pliki.pasted", { name: items.length === 1 ? `„${last}”` : plNames(items) }));
}

async function plMove(items) {
  const from = plState.rel, isOpen = plState.opened && items.includes(plState.items[plState.current]);
  if (isOpen && plEditor.dirty) return ifAlert(t("mods.pliki.rename_save_first"));
  const to = await plFolderDialog(items, from);
  if (to === null) return;
  if (isOpen) plCloseViewer(true);
  const id = plState.folder.id;
  if (await plEach(items, (item) => plSend("przenies", { p: plJoin(from, item.name), tf: id, tp: to }))) showToast(t("mods.pliki.moved", { name: plNames(items) }));
}

// Wybór folderu, do którego ma trafić plik. Zwraca ścieżkę albo null.
function plFolderDialog(items, from) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.innerHTML = `
      <div class="modal-panel pl-pick">
        <header class="modal-heading"><div><h2>${plT("move_title", { name: plNames(items) })}</h2></div></header>
        <p class="pl-name-note" data-where></p>
        <div class="pl-pick-list"></div>
        <menu><button type="button" class="button" data-no>${escapeHtml(uiT("dialog_cancel"))}</button><button type="button" class="button primary" data-yes disabled>${plT("move_here")}</button></menu>
      </div>`;
    const list = dialog.querySelector(".pl-pick-list"), yes = dialog.querySelector("[data-yes]");
    let at = from, result = null, turn = 0;
    const show = async (rel) => {
      const mine = ++turn;
      yes.disabled = true;
      try {
        const data = await request(`/api/pliki/lista?${plQuery(rel)}`);
        if (mine !== turn) return;
        at = rel;
        dialog.querySelector("[data-where]").textContent = [plState.folder.name, ...rel.split("/").filter(Boolean)].join(" › ") + (data.writable ? "" : ` · ${t("mods.pliki.locked")}`);
        const folders = data.items.filter((entry) => entry.dir && !(rel === from && items.some((item) => item.dir && item.name === entry.name)));
        list.innerHTML = `${rel ? `<button type="button" data-up>${uiIcon("arrow-up", 18)} ${plT("up")}</button>` : ""}${folders.map((entry, i) => `<button type="button" data-into="${i}">${plKindIcon(plKind(entry))} <span>${escapeHtml(entry.name)}</span></button>`).join("") || `<p class="pl-name-note">${plT("adm_no_dirs")}</p>`}`;
        list.querySelector("[data-up]")?.addEventListener("click", () => show(rel.split("/").slice(0, -1).join("/")));
        list.querySelectorAll("[data-into]").forEach((button) => button.addEventListener("click", () => show(plJoin(rel, folders[button.dataset.into].name))));
        yes.disabled = !data.writable || rel === from;
      } catch (error) {
        if (mine !== turn) return;
        dialog.close();
        plLoggedOut(error) ? plAskLogin() : ifAlert(plError(error));
      }
    };
    yes.addEventListener("click", () => { result = at; dialog.close(); });
    dialog.querySelector("[data-no]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { turn += 1; dialog.remove(); resolve(result); });
    document.body.append(dialog);
    dialog.showModal();
    show(from);
  });
}

document.addEventListener("click", async (event) => {
  const action = event.target.closest("[data-edit]")?.dataset.edit;
  if (!action || !plEditor.view) return;
  const { view, rel } = plEditor, box = document.querySelector("#plVersions");
  if (action === "save") plSave();
  if (action === "preview") plOpenFile(plState.current);
  if (action === "search") view.search();
  if (action === "versions") (box.hidden ? plVersions() : plVersionsClose());
  if (action === "versions-close") plVersionsClose();
  if (action === "restore" && plEditor.old != null) {
    view.compare(null);
    view.setText(plEditor.old);
    plVersionsClose();
    if (plEditor.dirty) showToast(t("mods.pliki.restored"));
  }
});

function plVersionsClose() {
  document.querySelector("#plVersions").hidden = true;
  plEditor.old = null;
  plEditor.view?.compare(null);
}

document.addEventListener("change", async (event) => {
  if (event.target.id !== "plVersion" || !plEditor.view) return;
  const { view, rel } = plEditor, id = event.target.value, button = document.querySelector('[data-edit="restore"]');
  plEditor.old = null;
  button.disabled = true;
  view.compare(null);
  if (!id) return;
  try {
    const { text } = await request(`/api/pliki/wersja?${plQuery(rel)}&v=${id}`);
    if (plEditor.view !== view || document.querySelector("#plVersion")?.value !== id) return;
    plEditor.old = text;
    button.disabled = false;
    view.compare(text);
  } catch (error) { ifAlert(plError(error)); }
});

window.addEventListener("beforeunload", (event) => { if (plEditor.dirty) event.preventDefault(); });
