// mods/pliki/kosz.js — „Usuń” i kosz (Darek 26.12.2026). Usunięta rzecz idzie do kosza; na stałe znika dopiero stamtąd.
async function plDelete(items) {
  const isOpen = plState.opened && items.includes(plState.items[plState.current]), rel = plState.rel;
  if (!items.length || !(await ifConfirm(`${t("mods.pliki.delete_ask", { name: plNames(items) })} ${t("mods.pliki.delete_note")}`, { okLabel: t("mods.pliki.delete") }))) return;
  if (isOpen) {
    if (plEditor.dirty && !(await plMayLeave())) return;
    plCloseViewer(true);
  }
  if (await plEach(items, (item) => plSend("usun", { p: plJoin(rel, item.name) }))) showToast(t("mods.pliki.deleted", { name: plNames(items) }));
}

function plTrash() {
  const rel = plState.rel, dialog = document.createElement("dialog");
  dialog.innerHTML = `
    <div class="modal-panel pl-trash">
      <header class="modal-heading"><div><h2>${plT("trash")}</h2></div></header>
      <p class="pl-name-note">${plT("trash_note")}</p>
      <div class="pl-pick-list" aria-live="polite"></div>
      <menu><button type="button" class="button danger" data-all hidden>${plT("trash_all")}</button><button type="button" class="button primary" data-no>${plT("close")}</button></menu>
    </div>`;
  const list = dialog.querySelector(".pl-pick-list"), all = dialog.querySelector("[data-all]");
  let items = [], changed = false;
  const fail = (error) => { if (plLoggedOut(error)) { dialog.close(); plAskLogin(); } else ifAlert(plError(error)); };
  const show = async () => {
    try { items = (await request(`/api/pliki/kosz?${plQuery(rel)}`)).items; } catch (error) { return fail(error); }
    all.hidden = !items.length;
    list.innerHTML = items.map((item, i) => {
      const from = item.path.split("/").slice(0, -1).join(" › ") || (plState.folder.own ? t("mods.pliki.my_folder") : plState.folder.name);
      return `<div class="pl-trash-row">${plKindIcon(plKind(item))}
        <span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml([plTime(item.time), plSize(item.size), t("mods.pliki.trash_from", { place: from })].filter(Boolean).join(" · "))}</small></span>
        <button type="button" class="button" data-back="${i}">${plT("trash_restore")}</button>
        <button type="button" class="pl-icon-btn" data-gone="${i}" title="${plT("trash_purge")}" aria-label="${plT("trash_purge")}: ${escapeHtml(item.name)}">${uiIcon("trash", 18)}</button></div>`;
    }).join("") || `<p class="pl-name-note">${plT("trash_empty")}</p>`;
  };
  const work = async (what, body, done) => {
    dialog.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    try {
      const data = await plSend(what, { p: rel, ...body });
      changed = true;
      if (done) showToast(done(data));
    } catch (error) { fail(error); }
    dialog.querySelectorAll("button").forEach((button) => { button.disabled = false; });
    await show();
  };
  dialog.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.matches("[data-no]")) return dialog.close();
    if (button.dataset.back) return work("kosz/przywroc", { id: items[button.dataset.back].id }, (data) => t("mods.pliki.trash_restored", { name: `„${data.name}”` }));
    if (button.dataset.gone) {
      const item = items[button.dataset.gone];
      if (await ifConfirm(t("mods.pliki.trash_purge_ask", { name: plNames([item]) }), { okLabel: t("mods.pliki.trash_purge"), danger: true })) work("kosz/usun", { id: item.id });
    }
    if (button.matches("[data-all]")) {
      const ids = items.map((item) => item.id);                  // tylko to, co było na liście w chwili pytania
      if (await ifConfirm(t("mods.pliki.trash_all_ask", { count: ids.length }), { okLabel: t("mods.pliki.trash_all"), danger: true })) work("kosz/usun", { ids });
    }
  });
  dialog.addEventListener("close", () => { dialog.remove(); if (changed) plChange(plRefreshList); });
  document.body.append(dialog);
  dialog.showModal();
  show();
}
