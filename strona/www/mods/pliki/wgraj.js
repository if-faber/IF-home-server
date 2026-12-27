// mods/pliki/wgraj.js — wgrywanie plików i folderów (Darek 27.12.2026): przycisk, przeciągnięcie na listę, pasek postępu.
// Pliki idą po kolei, każdy kawałkami. Po zerwaniu sieci wysyłanie samo się wznawia od ostatniego kawałka.
const plUp = { list: [], running: false, xhr: null, stop: false, all: "", box: null, hidden: 0, drawn: 0, refreshed: 0, login: null, wake: null };
const PL_UP_TRIES = [1, 2, 4, 8, 15, 30, 30, 30];       // sekundy przerwy przed kolejną próbą
const PL_UP_FINAL = ["files_no_space", "files_readonly", "files_bad_name", "files_not_found", "files_not_folder", "files_off", "files_inactive", "files_not_approved", "files_denied", "files_shared"];

const plUpQuery = (item) => new URLSearchParams({ f: item.f, p: item.p, rel: item.rel, size: item.file.size, mtime: item.file.lastModified }).toString();
const plUpBody = (item) => JSON.stringify({ f: item.f, p: item.p, rel: item.rel, size: item.file.size, mtime: item.file.lastModified, conflict: item.conflict });
const plUpBusy = () => plUp.list.some((item) => item.state === "wait" || item.state === "run");
const plUpPause = (seconds) => new Promise((resolve) => {
  const timer = setTimeout(done, seconds * 1000);
  function done() { clearTimeout(timer); window.removeEventListener("online", done); plUp.wake = null; resolve(); }
  window.addEventListener("online", done);
  plUp.wake = done;
});

// Do folderu, który jest otwarty w chwili wyboru. Można potem przejść gdzie indziej.
function plUploadAdd(found, into = plState.rel) {
  if (!plState.writable) return;
  const place = { f: plState.folder.id, p: into };
  if (!plUpBusy()) Object.assign(plUp, { list: plUp.list.filter((item) => item.state === "fail" || item.state === "stop"), all: "", hidden: 0 });
  for (const { file, rel } of found) {
    if (rel.split("/").some((part) => part.startsWith("."))) { plUp.hidden += 1; continue; }
    plUp.list.push({ file, rel, ...place, state: "wait", sent: 0, conflict: "", error: "" });
  }
  if (!plUp.list.length && !plUp.hidden) return;
  plUp.stop = false;
  plUpDraw();
  plUpRun();
}

function plUpChunk(item, offset, size) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    plUp.xhr = xhr;
    xhr.open("PUT", `/api/pliki/wgraj/kawalek?${plUpQuery(item)}&offset=${offset}`);
    xhr.setRequestHeader("content-type", "application/octet-stream");
    xhr.timeout = 10 * 60 * 1000;
    xhr.upload.onprogress = (event) => { item.sent = offset + event.loaded; plUpProgress(); };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 200 && Number.isSafeInteger(data.offset)) return resolve(data.offset);
      reject(Object.assign(new Error(data.error || ""), { code: data.code }));
    };
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(Object.assign(new Error(""), { code: "files_network" }));
    xhr.send(item.file.slice(offset, offset + size));
  });
}

// Zajęta nazwa: Zastąp (stary plik idzie do kosza), Zostaw oba, Pomiń. „stop” = przerwij wszystko.
function plUpAsk(item, folder) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.innerHTML = `
      <form class="modal-panel" method="dialog">
        <header class="modal-heading"><div><h2>${plT("up_exists")}</h2></div></header>
        <p class="pl-up-name">${escapeHtml(item.rel)}</p>
        <p>${plT(folder ? "up_exists_folder_note" : "up_exists_note")}</p>
        <label class="pl-up-all"><input type="checkbox"> ${plT("up_all")}</label>
        <menu>
          <button class="button" value="stop">${plT("up_stop")}</button>
          <button class="button" value="skip">${plT("up_skip")}</button>
          <button class="button" value="both">${plT("up_both")}</button>
          ${folder ? "" : `<button class="button primary" value="replace">${plT("up_replace")}</button>`}
        </menu>
      </form>`;
    dialog.addEventListener("close", () => {
      const answer = dialog.returnValue || "stop";
      if (answer !== "stop" && dialog.querySelector("input").checked) plUp.all = answer;
      dialog.remove();
      resolve(answer);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

async function plUpOne(item) {
  let tries = 0;
  for (;;) {
    if (plUp.stop || item.state !== "run") return;
    try {
      const start = await request("/api/pliki/wgraj/start", { method: "POST", body: plUpBody(item) });
      if (start.skipped) { item.state = "skip"; return; }
      for (let offset = start.offset; offset < item.file.size;) {
        if (plUp.stop) return;
        offset = await plUpChunk(item, offset, start.chunk);
        item.sent = offset;
        tries = 0;
      }
      if (plUp.stop) return;
      const done = await request("/api/pliki/wgraj/koniec", { method: "POST", body: plUpBody(item) });
      item.state = done.skipped ? "skip" : "done";
      return;
    } catch (error) {
      if (plUp.stop) return;
      if (error.code === "files_exists" || error.code === "files_exists_folder") {
        const folder = error.code === "files_exists_folder";
        const answer = plUp.all && !(folder && plUp.all === "replace") ? plUp.all : await plUpAsk(item, folder);
        if (answer === "stop") return plUpStop();
        item.conflict = answer;
        continue;
      }
      if (plLoggedOut(error) || PL_UP_FINAL.includes(error.code) || tries >= PL_UP_TRIES.length) throw error;
      item.error = t("mods.pliki.up_again");
      plUpDraw();
      await plUpPause(PL_UP_TRIES[tries++]);
      item.error = "";
      plUpDraw();
    }
  }
}

async function plUpRun() {
  if (plUp.running) return;
  plUp.running = true;
  try {
    for (let item; !plUp.stop && (item = plUp.list.find((i) => i.state === "wait"));) {
      item.state = "run";
      plUpDraw();
      try { await plUpOne(item); } catch (error) {
        item.state = "fail";
        item.error = error.message && !error.code ? t("mods.pliki.err_files_network") : plError(error);
        // Sesja wygasła: logowanie i ciąg dalszy od miejsca przerwania.
        if (plLoggedOut(error)) {
          item.state = "wait";
          item.error = "";
          plState.afterLogin = { login: plState.login, work: plUpRun };
          accountOpen(PL_PROFILE, true);
          break;
        }
      }
      plUpDraw();
      if (item.state === "done" && Date.now() - plUp.refreshed > 4000) plUpRefresh(item);
    }
  } finally { plUp.running = false; plUp.xhr = null; }
  const last = [...plUp.list].reverse().find((item) => item.state === "done");
  if (last) plUpRefresh(last);
  plUpDraw();
}

function plUpRefresh(item) {
  plUp.refreshed = Date.now();
  if (plState.opened || plState.folder?.id !== item.f || plMenu.box) return;
  if (plState.rel === item.p) plRefreshList().catch(() => {});
}

function plUpStop() {
  plUp.stop = true;
  for (const item of plUp.list) if (item.state === "wait" || item.state === "run") item.state = "stop";
  plUp.xhr?.abort();
  plUp.wake?.();
  plUpDraw();
}

function plUpRetry() {
  for (const item of plUp.list) if (item.state === "fail" || item.state === "stop") Object.assign(item, { state: "wait", error: "" });
  plUp.stop = false;
  plUpDraw();
  plUpRun();
}

// Zamknięcie okienka po przerwaniu: niedokończone części znikają też z dysku.
function plUpClose() {
  for (const item of plUp.list) if (item.state === "fail" || item.state === "stop") request(`/api/pliki/wgraj?${plUpQuery(item)}`, { method: "DELETE" }).catch(() => {});
  Object.assign(plUp, { list: [], all: "", hidden: 0, stop: false });
  plUpDraw();
}

const plUpShare = () => {
  const counted = plUp.list.filter((item) => item.state !== "skip");
  const all = counted.reduce((sum, item) => sum + item.file.size, 0), sent = counted.reduce((sum, item) => sum + (item.state === "done" ? item.file.size : item.sent), 0);
  return { all, sent, percent: all ? Math.floor((sent / all) * 100) : 0 };
};

function plUpProgress() {
  if (!plUp.box || Date.now() - plUp.drawn < 200) return;
  plUp.drawn = Date.now();
  const { all, sent, percent } = plUpShare();
  plUp.box.querySelector("[data-up-total]").value = percent;
  plUp.box.querySelector("[data-up-sizes]").textContent = `${plSize(sent)} / ${plSize(all)} · ${percent}%`;
  const item = plUp.list.find((i) => i.state === "run"), row = plUp.box.querySelector("[data-up-run]");
  if (item && row) row.value = item.file.size ? Math.floor((item.sent / item.file.size) * 100) : 0;
}

function plUpDraw() {
  if (!plUp.list.length && !plUp.hidden) { plUp.box?.remove(); plUp.box = null; return; }
  if (!plUp.box) {
    plUp.box = document.createElement("section");
    plUp.box.className = "pl-up";
    plUp.box.setAttribute("aria-label", t("mods.pliki.upload"));
    document.body.append(plUp.box);
  }
  const count = (...states) => plUp.list.filter((item) => states.includes(item.state)).length;
  const busy = plUpBusy(), done = count("done"), left = count("fail", "stop"), skipped = count("skip");
  const order = { run: 0, fail: 1, stop: 2, wait: 3, skip: 4, done: 5 };
  const shown = [...plUp.list].sort((a, b) => order[a.state] - order[b.state]).slice(0, 50);
  const note = { wait: "up_waiting", done: "up_done", skip: "up_skipped", stop: "up_stopped" };
  const { all, sent, percent } = plUpShare();
  plUp.box.innerHTML = `
    <header>
      <strong role="status">${plT(busy ? "up_running" : left ? "up_unfinished" : "up_finished", { done, count: plUp.list.length })}</strong>
      ${busy ? `<button type="button" class="button" data-up="stop">${plT("up_stop")}</button>` : `${left ? `<button type="button" class="button primary" data-up="retry">${plT("up_retry")}</button>` : ""}<button type="button" class="pl-icon-btn" data-up="close" title="${plT("close")}" aria-label="${plT("close")}">${uiIcon("close", 18)}</button>`}
    </header>
    <progress data-up-total max="100" value="${percent}"></progress>
    <small data-up-sizes>${escapeHtml(plSize(sent))} / ${escapeHtml(plSize(all))} · ${percent}%</small>
    ${skipped ? `<small>${plT("up_skipped_count", { count: skipped })}</small>` : ""}
    ${plUp.hidden ? `<small>${plT("up_hidden", { count: plUp.hidden })}</small>` : ""}
    <ul>${shown.map((item) => `<li class="is-${item.state}">
      <span title="${escapeHtml(item.rel)}">${escapeHtml(item.rel)}</span>
      <small>${item.error ? escapeHtml(item.error) : note[item.state] ? plT(note[item.state]) : escapeHtml(plSize(item.file.size))}</small>
      ${item.state === "run" ? `<progress data-up-run max="100" value="${item.file.size ? Math.floor((item.sent / item.file.size) * 100) : 0}"></progress>` : ""}
    </li>`).join("")}</ul>`;
}

// Wybór z dysku albo telefonu. folder = cały folder razem z podfolderami.
function plUploadPick(folder, into = plState.rel) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  if (folder) input.webkitdirectory = true;
  input.addEventListener("change", () => plUploadAdd([...input.files].map((file) => ({ file, rel: file.webkitRelativePath || file.name })), into));
  input.click();
}

function plUploadMenu(button) {
  plMenuClose();
  const box = document.createElement("div"), spot = button.getBoundingClientRect();
  box.className = "pl-menu";
  box.setAttribute("role", "menu");
  box.innerHTML = `<button type="button" role="menuitem">${uiIcon("file", 18)} ${plT("upload_files")}</button><button type="button" role="menuitem">${uiIcon("folder", 18)} ${plT("upload_folder")}</button>`;
  box.querySelectorAll("button").forEach((item, i) => item.addEventListener("click", () => { plMenuClose(); plUploadPick(i === 1); }));
  document.body.append(box);
  const size = box.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(spot.left, innerWidth - size.width - 8))}px`;
  box.style.top = `${spot.bottom + 6}px`;
  Object.assign(plMenu, { box, from: button });
  box.querySelector("button").focus({ preventScroll: true });
}

// Przeciągnięty folder czytamy razem z podfolderami.
async function plUpWalk(entry, prefix, out) {
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    out.push({ file, rel: `${prefix}${entry.name}` });
    return;
  }
  const reader = entry.createReader();
  for (;;) {
    const part = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!part.length) return;
    for (const child of part) await plUpWalk(child, `${prefix}${entry.name}/`, out);
  }
}

const plUpDragged = (event) => [...(event.dataTransfer?.types || [])].includes("Files");
const plUpDropPlace = (event) => (plState.writable && !plState.opened ? event.target.closest?.(".pl-listing") : null);
const plUpMark = (on) => document.querySelector(".pl-listing")?.classList.toggle("is-drop", on);

// Plik upuszczony obok listy nie może otworzyć się w miejsce strony.
document.addEventListener("dragover", (event) => {
  if (!plUpDragged(event)) return;
  event.preventDefault();
  const place = plUpDropPlace(event);
  event.dataTransfer.dropEffect = place ? "copy" : "none";
  plUpMark(Boolean(place));
});
document.addEventListener("dragleave", (event) => { if (!event.relatedTarget) plUpMark(false); });
document.addEventListener("drop", async (event) => {
  if (!plUpDragged(event)) return;
  event.preventDefault();
  plUpMark(false);
  if (!plUpDropPlace(event)) return;
  // Pozycje trzeba odebrać od razu, zanim przeglądarka wyczyści zdarzenie.
  const entries = [...event.dataTransfer.items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  const files = [...event.dataTransfer.files];
  const out = [];
  try { for (const entry of entries) await plUpWalk(entry, "", out); } catch { return ifAlert(t("mods.pliki.up_unreadable")); }
  plUploadAdd(entries.length ? out : files.map((file) => ({ file, rel: file.name })));
});

document.addEventListener("click", (event) => {
  const action = event.target.closest("[data-up]")?.dataset.up;
  if (action === "stop") plUpStop();
  if (action === "retry") plUpRetry();
  if (action === "close") plUpClose();
});
window.addEventListener("beforeunload", (event) => { if (plUpBusy()) { event.preventDefault(); event.returnValue = ""; } });
// Inna osoba na tej przeglądarce: jej poprzednika kolejka znika.
window.addEventListener("if-account", () => {
  const login = account.user?.login || "";
  if (login && plUp.login && login !== plUp.login) { plUpStop(); Object.assign(plUp, { list: [], hidden: 0 }); plUpDraw(); }
  if (login) plUp.login = login;
});
