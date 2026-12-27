// mods/notes/tab-notes.js — karta „Szybkie notatki” w Zapleczu (Moduły → Szybkie notatki, Darek 7.12.2026).
// Dwie zakładki: Notatki (lista z wyszukiwarką, edycja, flaga, usuwanie) i Ustawienia.
// Te same dane i napisy co okno modułu na stronie (mods/notes/langs); w Zapleczu PIN jest już podany.

const anT = (key, vars) => escapeHtml(t(`mods.notes.${key}`, vars));
function adminNotesError(error) {
  const key = `mods.notes.err_${error?.code}`;
  return error?.code && window.IF_I18N?.has?.(key) ? t(key, { max: adminNotes.settings.maxChars, tagMax: 40 }) : error.message;
}

const adminNotes = { notes: [], settings: { maxChars: 500, maxNotes: 100, lifeDays: 30 }, lifeChoices: [1, 3, 7, 14, 30, 60, 90], limits: {}, tab: "list", query: "", editId: null };

function renderNotesDisabled() {
  return `
    <div class="admin-tab-container">
      <a href="#" class="button module-back-link" data-modules-back>${escapeHtml(t("mods.language.back"))}</a>
      ${moduleSwitchHtml("notesEnabled", t("mods.notes.switch_tip"))}
      <section class="admin-section-card">
        <h2>${uiIcon("sticky-note", 22)} ${anT("title")}</h2>
        <p class="settings-note">${escapeHtml(t("mods.notes.disabled"))}</p>
      </section>
    </div>`;
}

function renderNotesTab() {
  // Całość w jednym elemencie — zdarzenia podpinamy do niego, więc nie mnożą się przy ponownym otwarciu karty.
  return `<div id="adminNotesRoot">
    <div class="admin-tab-container">
      <a href="#" class="button module-back-link" data-modules-back>${escapeHtml(t("mods.language.back"))}</a>
      <section class="admin-section-card">
        <h2>${uiIcon("sticky-note", 22)} ${anT("title")}</h2>
        <div class="notes-tabs" role="tablist">
          <button type="button" class="button" role="tab" data-an-tab="list">${uiIcon("sticky-note", 16)} ${anT("tab_list")}</button>
          <button type="button" class="button" role="tab" data-an-tab="settings">${uiIcon("settings", 16)} ${anT("tab_settings")}</button>
          <button type="button" class="button primary notes-add-button" data-an-add>${uiIcon("plus", 16)} ${anT("menu_add")}</button>
        </div>
        <div id="adminNotesBody"></div>
      </section>
    </div>
    <dialog id="adminNoteDialog" class="notes-edit-dialog">
      <form id="adminNoteForm" class="modal-panel">
        <header class="modal-heading">
          <div><span class="eyebrow">${anT("title")}</span><h2 id="adminNoteTitle">${anT("add_title")}</h2></div>
          <button type="button" data-an-close aria-label="${anT("close")}">×</button>
        </header>
        <div class="notes-text-head"><span>${anT("text")}</span><button type="button" class="button notes-paste-btn" data-an-paste>${uiIcon("clipboard", 16)} ${anT("paste")}</button></div>
        <label class="notes-text-field"><span class="sr-only">${anT("text")}</span><textarea id="adminNoteText" rows="5" required></textarea><span class="notes-counter" id="adminNoteCounter"></span></label>
        <div class="notes-edit-row">
          <label>${anT("tag")}<input id="adminNoteTag" list="adminNoteTags" maxlength="40" autocomplete="off"><datalist id="adminNoteTags"></datalist></label>
          <label class="notes-flag-field"><span class="checkbox-row"><input id="adminNoteFlag" type="checkbox"> ${uiIcon("flag", 16)} ${anT("flag_important")}</span></label>
          <label class="notes-flag-field"><span class="checkbox-row"><input id="adminNoteAdmin" type="checkbox"> ${uiIcon("send", 16)} ${anT("flag_admin")}</span></label>
        </div>
        <p class="form-error" id="adminNoteError" role="alert" hidden></p>
        <menu><button type="button" class="button" data-an-close>${anT("cancel")}</button><button class="button primary" type="submit">${uiIcon("save", 16)} ${anT("save")}</button></menu>
      </form>
    </dialog>
  </div>`;
}

async function loadAdminNotes() {
  const data = await request("/api/notes");
  adminNotes.notes = data.notes || [];
  adminNotes.settings = data.settings || adminNotes.settings;
  adminNotes.lifeChoices = data.lifeChoices || adminNotes.lifeChoices;
  adminNotes.limits = data.limits || {};
}

function adminNoteDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return window.IF_FORMAT?.dateTime ? window.IF_FORMAT.dateTime(date) : date.toLocaleString();
}

function renderAdminNotesBody() {
  document.querySelectorAll("[data-an-tab]").forEach((button) => {
    const active = button.dataset.anTab === adminNotes.tab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  const body = document.querySelector("#adminNotesBody");
  if (!body) return;
  if (adminNotes.tab === "settings") {
    const s = adminNotes.settings;
    const [minChars, maxChars] = adminNotes.limits.maxChars || [20, 5000];
    const [minNotes, maxNotes] = adminNotes.limits.maxNotes || [5, 1000];
    // Włącznik modułu w zakładce Ustawienia (Darek 7.12.2026).
    body.innerHTML = `${moduleSwitchHtml("notesEnabled", t("mods.notes.switch_tip"), true)}
      <form id="adminNotesSettingsForm" class="admin-form-panel hp-box notes-settings">
        <div class="admin-form-grid">
          <label>${anT("set_max_chars")}<input id="anMaxChars" type="number" min="${minChars}" max="${maxChars}" step="1" value="${s.maxChars}" required></label>
          <label>${anT("set_max_notes")}<input id="anMaxNotes" type="number" min="${minNotes}" max="${maxNotes}" step="1" value="${s.maxNotes}" required></label>
          <label>${anT("set_life")}
            <select id="anLife">${adminNotes.lifeChoices.map((days) => `<option value="${days}"${days === s.lifeDays ? " selected" : ""}>${anT("life_days", { n: days })}</option>`).join("")}</select>
          </label>
        </div>
        <div class="notes-flag-info">${uiIcon("flag", 18)}<span>${anT("set_flag_info")}</span></div>
        <p class="settings-note">${anT("set_note")}</p>
        <menu style="margin-top: 6px;"><button class="button primary" type="submit">${uiIcon("save", 16)} ${anT("save")}</button></menu>
      </form>`;
    bindModuleSwitches();
    return;
  }
  body.innerHTML = `
    <div class="notes-search">${uiIcon("search", 16)}<input id="anSearch" type="search" placeholder="${anT("search")}" autocomplete="off"></div>
    <div class="notes-table-wrap">
      <table class="notes-table">
        <thead><tr><th>${anT("col_no")}</th><th>${anT("col_date")}</th><th>${anT("col_text")}</th><th>${anT("col_tag")}</th><th>${anT("col_flag")}</th><th></th></tr></thead>
        <tbody id="anRows"></tbody>
      </table>
    </div>
    <p class="notes-summary" id="anSummary"></p>`;
  body.querySelector("#anSearch").value = adminNotes.query;
  renderAdminNoteRows();
}

function renderAdminNoteRows() {
  const tbody = document.querySelector("#anRows");
  if (!tbody) return;
  const query = adminNotes.query.trim().toLowerCase();
  const rows = [...adminNotes.notes]
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .map((note, index) => ({ note, no: index + 1 }))
    .filter(({ note }) => !query || note.text.toLowerCase().includes(query) || (note.tag || "").toLowerCase().includes(query));
  tbody.innerHTML = rows.length ? rows.map(({ note, no }) => `
    <tr data-note-id="${escapeHtml(note.id)}">
      <td class="notes-no">${no}</td>
      <td class="notes-date">${escapeHtml(adminNoteDate(note.created))}</td>
      <td class="notes-text">${escapeHtml(note.text)}${note.admin || note.author ? `<small class="notes-meta">${note.admin ? `${uiIcon("send", 12)} ${anT("flag_admin")}` : ""}${note.admin && note.author ? " · " : ""}${escapeHtml(note.author || "")}</small>` : ""}</td>
      <td class="notes-tag">${note.tag ? `<button type="button" class="notes-tag-chip" data-an-tag="${escapeHtml(note.tag)}" title="${anT("filter_tag")}">${escapeHtml(note.tag)}</button>` : ""}</td>
      <td class="notes-flag"><button type="button" class="button notes-flag-btn${note.flag ? " is-on" : ""}" data-an-op="flag" title="${anT(note.flag ? "flag_off" : "flag_on")}" aria-pressed="${note.flag}">${uiIcon("flag", 16)}</button></td>
      <td class="notes-ops">
        <button type="button" class="button" data-an-op="copy" title="${anT("copy")}" aria-label="${anT("copy")}">${uiIcon("copy", 16)}</button>
        <button type="button" class="button" data-an-op="edit" title="${anT("edit")}" aria-label="${anT("edit")}">${uiIcon("edit", 16)}</button>
        <button type="button" class="button danger" data-an-op="delete" title="${anT("delete")}" aria-label="${anT("delete")}">${uiIcon("close", 16)}</button>
      </td>
    </tr>`).join("") : `<tr><td colspan="6" class="notes-empty">${anT(adminNotes.notes.length ? "no_match" : "empty")}</td></tr>`;
  const flagged = adminNotes.notes.filter((note) => note.flag || note.admin).length;
  document.querySelector("#anSummary").textContent = t("mods.notes.summary", { count: adminNotes.notes.length, max: adminNotes.settings.maxNotes, flagged, days: adminNotes.settings.lifeDays });
}

function openAdminNoteEdit(id = null) {
  const note = id ? adminNotes.notes.find((item) => item.id === id) : null;
  adminNotes.editId = note ? note.id : null;
  document.querySelector("#adminNoteTitle").textContent = t(note ? "mods.notes.edit_title" : "mods.notes.add_title");
  const text = document.querySelector("#adminNoteText");
  text.maxLength = adminNotes.settings.maxChars;
  text.value = note?.text || "";
  document.querySelector("#adminNoteTag").value = note?.tag || "";
  document.querySelector("#adminNoteFlag").checked = Boolean(note?.flag);
  document.querySelector("#adminNoteAdmin").checked = Boolean(note?.admin);
  const tags = [...new Set(adminNotes.notes.map((item) => item.tag).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  document.querySelector("#adminNoteTags").innerHTML = tags.map((tag) => `<option value="${escapeHtml(tag)}">`).join("");
  document.querySelector("#adminNoteError").hidden = true;
  updateAdminNoteCounter();
  document.querySelector("#adminNoteDialog").showModal();
  text.focus();
}

function updateAdminNoteCounter() {
  const length = document.querySelector("#adminNoteText").value.length;
  const counter = document.querySelector("#adminNoteCounter");
  counter.textContent = `${length} / ${adminNotes.settings.maxChars}`;
  counter.classList.toggle("is-full", length >= adminNotes.settings.maxChars);
}

async function saveAdminNote(event) {
  event.preventDefault();
  const id = adminNotes.editId;
  const body = {
    text: document.querySelector("#adminNoteText").value,
    tag: document.querySelector("#adminNoteTag").value,
    flag: document.querySelector("#adminNoteFlag").checked,
    admin: document.querySelector("#adminNoteAdmin").checked
  };
  try {
    await request(`/api/notes${id ? `/${encodeURIComponent(id)}` : ""}`, { method: id ? "PUT" : "POST", body: JSON.stringify(body) });
    document.querySelector("#adminNoteDialog").close();
    showToast(t(id ? "mods.notes.saved" : "mods.notes.added"));
    await loadAdminNotes();
    renderAdminNotesBody();
  } catch (error) {
    const box = document.querySelector("#adminNoteError");
    box.textContent = adminNotesError(error);
    box.hidden = false;
  }
}

async function saveAdminNotesSettings(event) {
  event.preventDefault();
  const before = adminNotes.notes.length;
  try {
    const data = await request("/api/notes/settings", {
      method: "PUT",
      body: JSON.stringify({
        maxChars: Number(document.querySelector("#anMaxChars").value),
        maxNotes: Number(document.querySelector("#anMaxNotes").value),
        lifeDays: Number(document.querySelector("#anLife").value)
      })
    });
    const gone = before - data.count;
    showToast(gone > 0 ? t("mods.notes.settings_saved_removed", { n: gone }) : t("mods.notes.settings_saved"));
    await loadAdminNotes();
  } catch (error) {
    showToast(adminNotesError(error));
  }
}

async function adminNoteRowAction(row, op) {
  const id = row?.dataset.noteId;
  const note = adminNotes.notes.find((item) => item.id === id);
  if (!note) return;
  if (op === "edit") return openAdminNoteEdit(id);
  if (op === "copy") return copyNoteText(note.text, showToast, (key) => t(`mods.notes.${key}`));
  try {
    if (op === "flag") {
      await request(`/api/notes/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ ...note, flag: !note.flag }) });
    } else if (op === "delete") {
      const preview = note.text.length > 60 ? `${note.text.slice(0, 60)}…` : note.text;
      if (!(await ifConfirm(t("mods.notes.delete_confirm", { text: preview }), { okLabel: t("mods.notes.delete"), danger: true }))) return;
      await request(`/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" });
    }
    await loadAdminNotes();
    renderAdminNoteRows();
  } catch (error) {
    showToast(adminNotesError(error));
  }
}

async function bindNotesTabEvents() {
  if (typeof bindModulesBackLink === "function") bindModulesBackLink();
  const content = document.querySelector("#adminNotesRoot");
  if (!content) return;
  content.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-an-tab]")?.dataset.anTab;
    if (tab) { adminNotes.tab = tab; renderAdminNotesBody(); return; }
    if (event.target.closest("[data-an-add]")) return openAdminNoteEdit();
    if (event.target.closest("[data-an-paste]")) {
      pasteIntoNote(document.querySelector("#adminNoteText"), adminNotes.settings.maxChars, showToast, (key, vars) => t(`mods.notes.${key}`, vars));
      return;
    }
    if (event.target.closest("[data-an-close]")) return document.querySelector("#adminNoteDialog").close();
    const tag = event.target.closest("[data-an-tag]");
    if (tag) {
      adminNotes.query = tag.dataset.anTag;
      document.querySelector("#anSearch").value = adminNotes.query;
      return renderAdminNoteRows();
    }
    const op = event.target.closest("[data-an-op]");
    if (op) adminNoteRowAction(op.closest("tr"), op.dataset.anOp);
  });
  content.addEventListener("input", (event) => {
    if (event.target.id === "anSearch") { adminNotes.query = event.target.value; renderAdminNoteRows(); }
    if (event.target.id === "adminNoteText") updateAdminNoteCounter();
  });
  content.addEventListener("submit", (event) => {
    if (event.target.id === "adminNoteForm") saveAdminNote(event);
    if (event.target.id === "adminNotesSettingsForm") saveAdminNotesSettings(event);
  });
  try {
    await loadAdminNotes();
  } catch (error) {
    showToast(adminNotesError(error));
  }
  renderAdminNotesBody();
}
