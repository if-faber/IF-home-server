// mods/pliki/udostepnij.js — okienko „Udostępnij” dla folderu (Darek 26.12.2026). Udział jest zwykłym udziałem Samby, jak z Cockpita.
// Dom: wszyscy domownicy. Prywatny: tylko właściciel. Zasady i zlecenia: www-helper/pliki-udzialy.js.
const PL_SHARE_ICONS = { dom: "house", wlasny: "lock", inny: "share" };
const plShareMark = (item) => (item.share ? `<span class="pl-shared" title="${plT(`share_mark_${item.share}`)}" aria-label="${plT(`share_mark_${item.share}`)}">${uiIcon(PL_SHARE_ICONS[item.share] || "share", 15)}</span>` : "");
const plShareAddress = (name) => `\\\\${location.hostname}\\${name}`;
const plWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function plShareForm(data) {
  const kind = (id, icon) => `<label class="pl-share-kind"><input type="radio" name="kind" value="${id}"${id === "dom" ? " checked" : ""}>
      ${uiIcon(icon, 22)}<span><strong>${plT(`share_${id}`)}</strong><small>${plT(`share_${id}_note`, { login: data.owner })}</small></span></label>`;
  return `<form class="pl-share-form">
      ${kind("dom", "house")}${kind("wlasny", "lock")}
      <label class="pl-share-write"><input type="checkbox" name="write"> <span>${plT("share_write")}</span></label>
      ${data.home ? "" : `<p class="pl-name-note" data-nohome>${plT("share_no_home")}</p>`}
      <label>${plT("share_name")}<input type="text" name="name" maxlength="40" autocomplete="off" spellcheck="false" required value="${escapeHtml(data.name)}"></label>
      <p class="form-error" role="alert" hidden></p>
      <menu><button type="button" class="button" data-no>${escapeHtml(uiT("dialog_cancel"))}</button><button class="button primary">${plT("share")}</button></menu>
    </form>`;
}

const plShareCard = (u) => `<div class="pl-share-card">
    <p>${uiIcon(PL_SHARE_ICONS[u.kind] || "share", 20)} <strong>${plT(u.kind ? `share_${u.kind}` : "share_mark_inny")}</strong>${u.enabled ? "" : ` · ${plT("shares_off")}`}</p>
    ${u.kind ? `<p class="pl-name-note">${plT(u.kind === "dom" ? (u.write ? "share_dom_write" : "share_dom_read") : "share_wlasny_note", { login: u.owner })}</p>` : ""}
    <p class="pl-name-note">${plT("share_address")}</p>
    <div class="pl-share-address"><code>${escapeHtml(plShareAddress(u.name))}</code><button type="button" class="button" data-share-copy="${escapeHtml(u.name)}">${plT("copy")}</button></div>
    ${u.stop ? `<button type="button" class="button danger" data-share-stop="${escapeHtml(u.name)}">${plT("share_stop")}</button>` : `<p class="pl-name-note">${plT("share_foreign")}</p>`}
  </div>`;

// Adres do schowka; bez https przeglądarka nie daje schowka, wtedy zaznaczamy tekst do skopiowania.
async function plShareCopy(button) {
  const code = button.parentElement.querySelector("code");
  try { await navigator.clipboard.writeText(code.textContent); } catch {
    getSelection().selectAllChildren(code);
    if (!document.execCommand("copy")) return;
  }
  showToast(t("mods.pliki.share_copied"));
}

// Wynik pracy serwera: najwyżej minuta. Zamknięte okienko niczego nie przerywa.
async function plShareWait(dialog) {
  for (let i = 0; i < 60; i += 1) {
    await plWait(1000);
    const job = await request("/api/pliki/udostepnij/stan");
    if (job.state === "done") return;
    if (job.state === "none") return;                             // wynik zastąpiła inna praca; stan pokaże lista udziałów
    if (job.state === "failed") throw Object.assign(new Error(IF_I18N.has(`mods.pliki.err_${job.code}`) ? t(`mods.pliki.err_${job.code}`, job.vars) : job.message), { shown: true });
    if (job.waiting && dialog.open) dialog.querySelector("[data-share-wait]")?.replaceChildren(t("mods.pliki.share_no_answer"));
  }
  throw Object.assign(new Error(t("mods.pliki.share_slow")), { shown: true });
}

async function plShare(rel, name) {
  const folder = plState.folder.id, query = `/api/pliki/udostepnij?f=${folder}&p=${encodeURIComponent(rel)}`;
  const dialog = document.createElement("dialog");
  dialog.innerHTML = `<div class="modal-panel pl-pick pl-share"><header class="modal-heading"><div><h2>${plT("share_title", { name })}</h2></div></header><div data-share-body></div></div>`;
  const body = dialog.querySelector("[data-share-body]");
  const close = `<menu><button type="button" class="button primary" data-no>${plT("close")}</button></menu>`;
  const wait = (key) => { body.innerHTML = `<p class="pl-name-note" role="status" data-share-wait>${plT(key)}</p>`; };
  const note = (key) => { body.innerHTML = `<p class="pl-name-note">${plT(key)}</p>${close}`; };
  const why = (error) => (error.shown ? error.message : plError(error));
  const fail = (error) => {
    if (plLoggedOut(error)) { dialog.close(); return plAskLogin(); }
    body.innerHTML = `<p class="form-error" role="alert">${escapeHtml(why(error))}</p>${close}`;
  };
  const show = async () => {
    let data = await request(query);
    // Tuż po aktualizacji serwera pierwszy odczyt Samby trwa chwilę.
    for (let i = 0; i < 6 && !data.ready && dialog.open; i += 1) { await plWait(1500); data = await request(query); }
    if (!dialog.open) return;
    if (data.shares.length) { body.innerHTML = data.shares.map(plShareCard).join("") + close; if (data.shares.some((u) => u.stop)) return; }
    if (!data.ready) return data.shares.length ? undefined : note("err_files_share_old");
    if (!data.allowed) return data.shares.length ? undefined : note("err_files_share_too_wide");
    if (!data.account) return data.shares.length ? undefined : note("err_files_share_account");
    body.innerHTML = data.shares.map(plShareCard).join("") + plShareForm(data);
    const form = body.querySelector("form"), sync = () => {
      const home = form.elements.kind.value === "dom";
      form.querySelector(".pl-share-write").hidden = !home;
      if (form.querySelector("[data-nohome]")) form.querySelector("[data-nohome]").hidden = !home;
    };
    form.addEventListener("change", sync);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const f = form.elements, error = form.querySelector(".form-error"), button = form.querySelector("button.primary");
      button.disabled = true;
      error.hidden = true;
      try {
        await request("/api/pliki/udostepnij", { method: "POST", body: JSON.stringify({ f: folder, p: rel, kind: f.kind.value, write: f.write.checked, name: f.name.value }) });
      } catch (reason) {
        if (plLoggedOut(reason)) return fail(reason);
        button.disabled = false;
        error.textContent = why(reason);
        error.hidden = false;
        return;
      }
      await run("share_working");
    });
    sync();
  };
  const run = async (key) => {
    wait(key);
    try { await plShareWait(dialog); await plRefreshList(); if (dialog.open) await show(); } catch (error) { if (dialog.open) fail(error); else if (!plLoggedOut(error)) ifAlert(why(error)); }
  };
  dialog.addEventListener("click", async (event) => {
    if (event.target.closest("[data-no]")) return dialog.close();
    const copy = event.target.closest("[data-share-copy]"), stop = event.target.closest("[data-share-stop]");
    if (copy) return plShareCopy(copy);
    if (!stop) return;
    if (!(await ifConfirm(t("mods.pliki.share_stop_ask", { name: stop.dataset.shareStop }), { okLabel: t("mods.pliki.share_stop"), danger: true }))) return;
    try { await request("/api/pliki/udostepnij/koniec", { method: "POST", body: JSON.stringify({ f: folder, p: rel, name: stop.dataset.shareStop }) }); } catch (error) { return fail(error); }
    await run("share_stopping");
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  wait("loading");
  try { await show(); } catch (error) { fail(error); }
}
