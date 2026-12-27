// mods/notes/notes.js — moduł „Szybkie notatki” (Darek 7.12.2026).
// Ikonka w menu strony (jak Tłumacz) z menu: Dodaj / Notatki. Okno modułu: lista (LP, Data, Treść, Tag, Flaga
// + wyszukiwarka). Ustawienia modułu są tylko w Zaplecze → Moduły (Darek 7.12.2026), plik tab-notes.js.
// Napisy i błędy: mods/notes/langs (grupa mods.notes).

const notesT = (key, vars) => escapeHtml(t(`mods.notes.${key}`, vars));
// Błąd serwera w języku strony — napisy modułu (mods.notes.err_<kod>), inaczej tekst z serwera.
function notesError(error) {
  const key = `mods.notes.err_${error?.code}`;
  return error?.code && window.IF_I18N?.has?.(key) ? t(key, { max: notesState.settings.maxChars, tagMax: 40 }) : error.message;
}

const notesState = { notes: [], settings: { maxChars: 500, maxNotes: 100, lifeDays: 30 }, lifeChoices: [1, 3, 7, 14, 30, 60, 90], limits: {}, editId: null, query: "" };

function notesMenuHtml() {
  return `
    <div class="sidebar-menu" id="notesMenu" role="menu" hidden>
      <button type="button" role="menuitem" data-notes-action="add">${uiIcon("plus", 18)} ${notesT("menu_add")}</button>
      <button type="button" role="menuitem" data-notes-action="list">${uiIcon("sticky-note", 18)} ${notesT("menu_list")}</button>
    </div>`;
}

function notesButtonHtml() {
  return `<button type="button" class="sidebar-icon-btn" id="sidebarNotesButton" title="${notesT("title")}" aria-label="${notesT("title")}" aria-haspopup="menu" aria-expanded="false">${uiIcon("sticky-note", 20)}</button>`;
}

function notesDialogsHtml() {
  return `
    <dialog id="noteEditDialog" class="notes-edit-dialog">
      <form id="noteEditForm" class="modal-panel">
        <header class="modal-heading">
          <div><span class="eyebrow">${notesT("title")}</span><h2 id="noteEditTitle">${notesT("add_title")}</h2></div>
          <button type="button" data-close aria-label="${notesT("close")}">×</button>
        </header>
        <div class="notes-text-head"><span>${notesT("text")}</span><button type="button" class="button notes-paste-btn" data-note-paste>${uiIcon("clipboard", 16)} ${notesT("paste")}</button></div>
        <label class="notes-text-field"><span class="sr-only">${notesT("text")}</span><textarea id="noteText" rows="5" required></textarea><span class="notes-counter" id="noteCounter"></span></label>
        <div class="notes-edit-row">
          <label>${notesT("tag")}<input id="noteTag" list="noteTagList" maxlength="40" autocomplete="off"><datalist id="noteTagList"></datalist></label>
          <label class="notes-flag-field"><span class="checkbox-row"><input id="noteFlag" type="checkbox"> ${uiIcon("flag", 16)} ${notesT("flag_important")}</span></label>
          <label class="notes-flag-field"><span class="checkbox-row"><input id="noteAdmin" type="checkbox"> ${uiIcon("send", 16)} ${notesT("flag_admin")}</span></label>
        </div>
        <p class="form-error" id="noteEditError" role="alert" hidden></p>
        <menu><button type="button" data-close>${notesT("cancel")}</button><button class="primary" type="submit">${uiIcon("save", 16)} ${notesT("save")}</button></menu>
      </form>
    </dialog>
    <dialog id="notesDialog" class="wide-dialog notes-dialog">
      <div class="modal-panel">
        <header class="modal-heading">
          <div><span class="eyebrow">${notesT("module")}</span><h2>${notesT("title")}</h2></div>
          <button type="button" data-close aria-label="${notesT("close")}">×</button>
        </header>
        <div class="notes-tabs">
          <button type="button" class="button primary notes-add-button" data-notes-action="add">${uiIcon("plus", 16)} ${notesT("menu_add")}</button>
        </div>
        <div id="notesTabBody"></div>
      </div>
    </dialog>`;
}

async function loadNotes() {
  const data = await request(`${dashboardConfig.apiUrl}/api/notes`);
  notesState.notes = data.notes || [];
  notesState.settings = data.settings || notesState.settings;
  notesState.lifeChoices = data.lifeChoices || notesState.lifeChoices;
  notesState.limits = data.limits || {};
}

function noteDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return window.IF_FORMAT?.dateTime ? window.IF_FORMAT.dateTime(date) : date.toLocaleString();
}

// ─── Dodaj / Edytuj ──────────────────────────────────────────────────────────
async function openNoteEdit(id = null) {
  try { await loadNotes(); } catch (error) { showToast(notesError(error)); return; }
  const note = id ? notesState.notes.find((item) => item.id === id) : null;
  notesState.editId = note ? note.id : null;
  document.querySelector("#noteEditTitle").textContent = t(note ? "mods.notes.edit_title" : "mods.notes.add_title");
  const text = document.querySelector("#noteText");
  text.maxLength = notesState.settings.maxChars;
  text.value = note?.text || "";
  document.querySelector("#noteTag").value = note?.tag || "";
  document.querySelector("#noteFlag").checked = Boolean(note?.flag);
  document.querySelector("#noteAdmin").checked = Boolean(note?.admin);
  const tags = [...new Set(notesState.notes.map((item) => item.tag).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  document.querySelector("#noteTagList").innerHTML = tags.map((tag) => `<option value="${escapeHtml(tag)}">`).join("");
  document.querySelector("#noteEditError").hidden = true;
  updateNoteCounter();
  document.querySelector("#noteEditDialog").showModal();
  text.focus();
}

function updateNoteCounter() {
  const length = document.querySelector("#noteText").value.length;
  const counter = document.querySelector("#noteCounter");
  counter.textContent = `${length} / ${notesState.settings.maxChars}`;
  counter.classList.toggle("is-full", length >= notesState.settings.maxChars);
}

async function saveNoteEdit(event) {
  event.preventDefault();
  const body = {
    text: document.querySelector("#noteText").value,
    tag: document.querySelector("#noteTag").value,
    flag: document.querySelector("#noteFlag").checked,
    admin: document.querySelector("#noteAdmin").checked
  };
  const id = notesState.editId;
  try {
    await request(`${dashboardConfig.apiUrl}/api/notes${id ? `/${encodeURIComponent(id)}` : ""}`, { method: id ? "PUT" : "POST", body: JSON.stringify(body) });
    document.querySelector("#noteEditDialog").close();
    showToast(t(id ? "mods.notes.saved" : "mods.notes.added"));
    if (document.querySelector("#notesDialog").open) { await loadNotes(); renderNotesTab(); }
  } catch (error) {
    const box = document.querySelector("#noteEditError");
    box.textContent = notesError(error);
    box.hidden = false;
  }
}

// ─── Okno modułu: lista notatek ──────────────────────────────────────────────
async function openNotesDialog() {
  try { await loadNotes(); } catch (error) { showToast(notesError(error)); return; }
  notesState.query = "";
  renderNotesTab();
  const dialog = document.querySelector("#notesDialog");
  if (!dialog.open) dialog.showModal();
}

function renderNotesTab() {
  const body = document.querySelector("#notesTabBody");
  body.innerHTML = notesListHtml();
  body.querySelector("#notesSearch").value = notesState.query;
  renderNotesRows();
}

function notesListHtml() {
  return `
    <div class="notes-search">${uiIcon("search", 16)}<input id="notesSearch" type="search" placeholder="${notesT("search")}" autocomplete="off"></div>
    <div class="notes-table-wrap">
      <table class="notes-table">
        <thead><tr><th>${notesT("col_no")}</th><th>${notesT("col_date")}</th><th>${notesT("col_text")}</th><th>${notesT("col_tag")}</th><th>${notesT("col_flag")}</th><th></th></tr></thead>
        <tbody id="notesRows"></tbody>
      </table>
    </div>
    <p class="notes-summary" id="notesSummary"></p>`;
}

function renderNotesRows() {
  const query = notesState.query.trim().toLowerCase();
  const newestFirst = [...notesState.notes].sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  const rows = newestFirst
    .map((note, index) => ({ note, no: index + 1 }))
    .filter(({ note }) => !query || note.text.toLowerCase().includes(query) || (note.tag || "").toLowerCase().includes(query));
  const tbody = document.querySelector("#notesRows");
  if (!tbody) return;
  tbody.innerHTML = rows.length ? rows.map(({ note, no }) => `
    <tr data-note-id="${escapeHtml(note.id)}">
      <td class="notes-no">${no}</td>
      <td class="notes-date">${escapeHtml(noteDate(note.created))}</td>
      <td class="notes-text">${escapeHtml(note.text)}${note.admin || note.author ? `<small class="notes-meta">${note.admin ? `${uiIcon("send", 12)} ${notesT("flag_admin")}` : ""}${note.admin && note.author ? " · " : ""}${escapeHtml(note.author || "")}</small>` : ""}</td>
      <td class="notes-tag">${note.tag ? `<button type="button" class="notes-tag-chip" data-note-tag="${escapeHtml(note.tag)}" title="${notesT("filter_tag")}">${escapeHtml(note.tag)}</button>` : ""}</td>
      <td class="notes-flag"><button type="button" class="button notes-flag-btn${note.flag ? " is-on" : ""}" data-note-op="flag" title="${notesT(note.flag ? "flag_off" : "flag_on")}" aria-pressed="${note.flag}">${uiIcon("flag", 16)}</button></td>
      <td class="notes-ops">
        <button type="button" class="button" data-note-op="copy" title="${notesT("copy")}" aria-label="${notesT("copy")}">${uiIcon("copy", 16)}</button>
        <button type="button" class="button" data-note-op="edit" title="${notesT("edit")}" aria-label="${notesT("edit")}">${uiIcon("edit", 16)}</button>
        <button type="button" class="button danger" data-note-op="delete" title="${notesT("delete")}" aria-label="${notesT("delete")}">${uiIcon("close", 16)}</button>
      </td>
    </tr>`).join("") : `<tr><td colspan="6" class="notes-empty">${notesT(notesState.notes.length ? "no_match" : "empty")}</td></tr>`;
  const flagged = notesState.notes.filter((note) => note.flag || note.admin).length;
  document.querySelector("#notesSummary").textContent = t("mods.notes.summary", { count: notesState.notes.length, max: notesState.settings.maxNotes, flagged, days: notesState.settings.lifeDays });
}

async function noteRowAction(row, op) {
  const id = row.dataset.noteId;
  const note = notesState.notes.find((item) => item.id === id);
  if (!note) return;
  try {
    if (op === "edit") return openNoteEdit(id);
    if (op === "copy") return copyNoteText(note.text, showToast, (key) => t(`mods.notes.${key}`));
    if (op === "flag") {
      await request(`${dashboardConfig.apiUrl}/api/notes/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ ...note, flag: !note.flag }) });
    } else if (op === "delete") {
      const preview = note.text.length > 60 ? `${note.text.slice(0, 60)}…` : note.text;
      if (!(await ifConfirm(t("mods.notes.delete_confirm", { text: preview }), { okLabel: t("mods.notes.delete"), danger: true }))) return;
      await request(`${dashboardConfig.apiUrl}/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" });
    }
    await loadNotes();
    renderNotesRows();
  } catch (error) {
    showToast(notesError(error));
  }
}

// ─── Podpięcie (wołane z bindShell w app.js) ─────────────────────────────────
function bindNotesModule() {
  if (!document.querySelector("#noteEditDialog")) document.body.insertAdjacentHTML("beforeend", notesDialogsHtml());
  const menu = document.querySelector("#notesMenu");
  const button = document.querySelector("#sidebarNotesButton");
  const closeMenu = () => {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    button?.setAttribute("aria-expanded", "false");
  };
  button?.addEventListener("click", (event) => {
    event.stopPropagation();
    document.querySelector("#sidebarMenu")?.setAttribute("hidden", "");
    const opening = menu.hidden;
    menu.hidden = !opening;
    button.setAttribute("aria-expanded", String(opening));
  });
  document.addEventListener("click", (event) => {
    if (menu && !menu.hidden && !menu.contains(event.target)) closeMenu();
  });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeMenu(); });

  document.addEventListener("click", (event) => {
    const action = event.target.closest("[data-notes-action]")?.dataset.notesAction;
    if (action) {
      closeMenu();
      if (action === "add") openNoteEdit();
      else openNotesDialog();
      return;
    }
    if (event.target.closest("[data-note-paste]")) {
      pasteIntoNote(document.querySelector("#noteText"), notesState.settings.maxChars, showToast, (key, vars) => t(`mods.notes.${key}`, vars));
      return;
    }
    const tagChip = event.target.closest("[data-note-tag]");
    if (tagChip) {
      notesState.query = tagChip.dataset.noteTag;
      document.querySelector("#notesSearch").value = notesState.query;
      renderNotesRows();
      return;
    }
    const op = event.target.closest("[data-note-op]");
    if (op) noteRowAction(op.closest("tr"), op.dataset.noteOp);
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "noteText") updateNoteCounter();
    if (event.target.id === "notesSearch") { notesState.query = event.target.value; renderNotesRows(); }
  });
  document.addEventListener("submit", (event) => {
    if (event.target.id === "noteEditForm") saveNoteEdit(event);
  });
  document.querySelectorAll("#noteEditDialog [data-close], #notesDialog [data-close]").forEach((close) =>
    close.addEventListener("click", () => close.closest("dialog")?.close()));
}
