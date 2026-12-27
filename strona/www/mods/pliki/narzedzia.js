// mods/pliki/narzedzia.js — okno „Szukaj i narzędzia” (Darek 27.12.2026: „1-5 robimy”). Zakładki dopisują się do PL_TOOLS.
const plTool = { box: null, tab: "search", timer: 0, q: "", kind: "", all: false };
const PL_TOOLS = [];   // { id, icon, key, draw(panel) }

const plToolWhere = () => `f=${plState.folder.id}&p=${encodeURIComponent(plState.rel)}${plTool.all ? "&all=1" : ""}`;
const plToolPath = (item) => {
  const folder = plState.folders.find((f) => f.id === item.f);
  const top = folder?.own ? t("mods.pliki.my_folder") : folder?.users ? t("mods.pliki.user_folders") : folder?.name || "";
  return [top, item.dir].filter(Boolean).join("/");
};
const plToolState = (data) => [
  data.building ? `<p class="pl-tool-note">${plT("index_building")}</p>` : "",
  data.built ? `<p class="pl-tool-note">${plT("index_from", { time: plTime(data.built) })} <button type="button" class="pl-link" data-tool="reindex">${plT("index_now")}</button></p>` : "",
  data.missing?.length ? `<p class="pl-tool-note">${plT("index_missing", { names: data.missing.join(", ") })}</p>` : ""
].join("");
// Wiersz wyniku: kliknięcie pokazuje pozycję na liście.
const plToolRow = (item, extra = "") => `<li><button type="button" class="pl-tool-go" data-f="${item.f}" data-dir="${escapeHtml(item.dir)}" data-name="${escapeHtml(item.name)}">
  ${uiIcon(item.folder ? "folder" : "file", 18)}<span><b>${escapeHtml(item.name)}</b><small>${escapeHtml(plToolPath(item))}</small></span>
  <em>${item.size === null || item.size === undefined ? "" : plSize(item.size)}${item.time ? `<small>${plTime(item.time)}</small>` : ""}</em></button>${extra}</li>`;

async function plToolGo(f, dir, name) {
  if (!(await plMayLeave())) return;
  plTool.box.close();
  const hash = plHash(f, dir);
  if (location.hash !== hash) location.hash = hash;
  for (let i = 0; i < 60; i++) {   // czekamy, aż lista folderu się wczyta
    await new Promise((done) => setTimeout(done, 150));
    const index = plState.folder?.id === f && plState.rel === dir ? plState.items.findIndex((item) => item.name === name) : -1;
    if (index < 0) continue;
    plPickOnly(name);
    return document.querySelectorAll(".pl-item")[index]?.scrollIntoView({ block: "center" });
  }
}

function plToolsOpen(tab) {
  if (!plState.folder) return;
  plTool.tab = tab || plTool.tab;
  const box = plTool.box = document.createElement("dialog");
  box.className = "pl-tools-dialog";
  box.innerHTML = `<div class="modal-panel"><header class="modal-heading"><div><h2>${plT("tools")}</h2></div>
    <button type="button" class="pl-icon-btn" data-tool="close" aria-label="${plT("close")}">&#215;</button></header>
    <div class="pl-tool-tabs" role="tablist">${PL_TOOLS.map((tool) => `<button type="button" role="tab" data-tab="${tool.id}">${uiIcon(tool.icon, 17)} ${plT(tool.key)}</button>`).join("")}</div>
    <div class="pl-tool-panel"></div></div>`;
  const show = (id) => {
    clearTimeout(plTool.timer);
    plTool.tab = id;
    box.querySelectorAll("[data-tab]").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.tab === id)));
    const panel = document.createElement("div");
    panel.className = "pl-tool-panel";
    box.querySelector(".pl-tool-panel").replaceWith(panel);
    PL_TOOLS.find((tool) => tool.id === id).draw(panel);
  };
  box.addEventListener("click", async (event) => {
    const tabButton = event.target.closest("[data-tab]"), go = event.target.closest(".pl-tool-go"), action = event.target.closest("[data-tool]")?.dataset.tool;
    if (tabButton) show(tabButton.dataset.tab);
    if (go) plToolGo(go.dataset.f, go.dataset.dir, go.dataset.name);
    if (action === "close") box.close();
    if (action === "reindex") { await request("/api/pliki/spis", { method: "POST", body: "{}" }); setTimeout(() => show(plTool.tab), 1500); }
  });
  box.addEventListener("close", () => { clearTimeout(plTool.timer); box.remove(); });
  document.body.append(box);
  box.showModal();
  show(plTool.tab);
}

// Zapytanie do narzędzia: wynik tylko wtedy, gdy panel nadal jest na ekranie.
async function plToolAsk(panel, out, url, options) {
  const turn = panel.turn = (panel.turn || 0) + 1;
  try {
    const data = await request(url, options);
    return panel.isConnected && turn === panel.turn ? data : null;
  } catch (error) {
    if (panel.isConnected && turn === panel.turn) out.innerHTML = `<p class="pl-tool-note">${escapeHtml(error.message)}</p>`;
    return null;
  }
}
const plToolScope = () => `<label class="pl-tool-all"><input type="checkbox" name="all"${plTool.all ? " checked" : ""}> ${plT("all_folders")}</label>`;

PL_TOOLS.push({ id: "search", icon: "search", key: "search", draw(panel) {
  panel.innerHTML = `<form class="pl-tool-form" role="search"><input type="search" name="q" placeholder="${plT("search_name")}" value="${escapeHtml(plTool.q)}" autocomplete="off">
    <select name="kind">${["", "folder", "image", "video", "audio", "doc", "archive"].map((kind) => `<option value="${kind}"${kind === plTool.kind ? " selected" : ""}>${plT(`kind_${kind || "any"}`)}</option>`).join("")}</select>
    ${plToolScope()}</form><div class="pl-tool-out"></div>`;
  const form = panel.querySelector("form"), out = panel.querySelector(".pl-tool-out");
  const search = async () => {
    Object.assign(plTool, { q: form.elements.q.value, kind: form.elements.kind.value, all: form.elements.all.checked });
    if (!plTool.q.trim() && !plTool.kind) { out.innerHTML = `<p class="pl-tool-note">${plT("search_hint")}</p>`; return; }
    const data = await plToolAsk(panel, out, `/api/pliki/szukaj?${plToolWhere()}&q=${encodeURIComponent(plTool.q)}&kind=${plTool.kind}`);
    if (data) out.innerHTML = `${plToolState(data)}<p class="pl-tool-note">${data.items.length ? plT(data.more ? "found_more" : "found", { count: data.items.length }) : plT("found_none")}</p><ul class="pl-tool-list">${data.items.map((item) => plToolRow(item)).join("")}</ul>`;
  };
  form.addEventListener("submit", (event) => { event.preventDefault(); search(); });
  form.addEventListener("input", () => { clearTimeout(plTool.timer); plTool.timer = setTimeout(search, 350); });
  search();
  form.elements.q.focus();
} });

PL_TOOLS.push({ id: "sizes", icon: "chart-column", key: "sizes", draw(panel) {
  panel.innerHTML = `<div class="pl-tool-out"><p class="pl-tool-note">${plT("loading")}</p></div>`;
  const out = panel.firstElementChild;
  (async () => {
    const data = await plToolAsk(panel, out, `/api/pliki/rozmiary?f=${plState.folder.id}&p=${encodeURIComponent(plState.rel)}`);
    if (!data) return;
    const top = data.folders[0]?.size || 1;
    out.innerHTML = `${plToolState(data)}<p class="pl-tool-note">${plT("sizes_total", { size: plSize(data.total), count: data.files })}</p>
      <h3>${plT("sizes_folders")}</h3><ul class="pl-tool-bars">${data.folders.map((row) => `<li><span>${escapeHtml(row.name || t("mods.pliki.sizes_here"))}</span><em>${plSize(row.size)}</em><i style="width:${Math.max(1, Math.round(row.size / top * 100))}%"></i></li>`).join("")}</ul>
      <h3>${plT("sizes_biggest")}</h3><ul class="pl-tool-list">${data.biggest.map((item) => plToolRow(item)).join("")}</ul>`;
  })();
} });

PL_TOOLS.push({ id: "dups", icon: "copy", key: "dups", draw(panel) {
  panel.innerHTML = `<form class="pl-tool-form">${plToolScope()}<button type="submit" class="button primary">${plT("dups_start")}</button></form><p class="pl-tool-note">${plT("dups_hint")}</p><div class="pl-tool-out"></div>`;
  const form = panel.querySelector("form"), out = panel.querySelector(".pl-tool-out");
  const load = async () => {
    const data = await plToolAsk(panel, out, "/api/pliki/duplikaty");
    if (!data) return;
    form.querySelector("button").disabled = data.running;
    if (data.running) {
      out.innerHTML = `<p class="pl-tool-note">${plT("dups_running", { percent: Math.round(data.progress * 100) })}</p>`;
      plTool.timer = setTimeout(load, 1500);
      return;
    }
    if (data.none) return;
    const writable = (item) => !plState.folders.find((f) => f.id === item.f)?.users || plState.admin;
    out.innerHTML = `${plToolState(data)}${data.error ? `<p class="pl-tool-note">${escapeHtml(data.error)}</p>` : ""}${data.cut ? `<p class="pl-tool-note">${plT("dups_cut")}</p>` : ""}
      ${data.groups.length ? "" : `<p class="pl-tool-note">${plT("dups_none")}</p>`}
      ${data.groups.map((group) => `<h3>${plT("dups_group", { count: group.files.length, size: plSize(group.size) })}</h3><ul class="pl-tool-list">${group.files.map((item) => plToolRow(item,
        writable(item) ? `<button type="button" class="pl-icon-btn pl-dup-del" title="${plT("delete")}" aria-label="${plT("delete")}">${uiIcon("trash", 18)}</button>` : "")).join("")}</ul>`).join("")}`;
  };
  out.addEventListener("click", async (event) => {
    const button = event.target.closest(".pl-dup-del");
    if (!button) return;
    const row = button.parentElement, list = row.parentElement, go = row.querySelector(".pl-tool-go");
    if (list.querySelectorAll("li:not(.is-gone)").length < 2) return;                  // ostatniej kopii stąd nie usuwamy
    if (!button.classList.contains("is-sure")) { button.classList.add("is-sure"); button.textContent = t("mods.pliki.dups_sure"); return; }
    try {
      await request("/api/pliki/usun", { method: "POST", body: JSON.stringify({ f: go.dataset.f, p: [go.dataset.dir, go.dataset.name].filter(Boolean).join("/") }) });
      row.classList.add("is-gone");
      go.disabled = true;
      button.remove();
      plStart();
    } catch (error) { button.textContent = error.message; }
  });
  form.addEventListener("change", () => { plTool.all = form.elements.all.checked; });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (await plToolAsk(panel, out, "/api/pliki/duplikaty", { method: "POST", body: JSON.stringify({ f: plState.folder.id, p: plState.rel, all: plTool.all }) })) load();
  });
  load();
} });

PL_TOOLS.push({ id: "activity", icon: "activity", key: "activity", draw(panel) {
  panel.innerHTML = `<form class="pl-tool-form"><input type="search" name="q" placeholder="${plT("activity_path")}" value="${escapeHtml(plTool.path || "")}" autocomplete="off">
    <select name="kto"><option value="">${plT("activity_everyone")}</option></select><select name="akcja"><option value="">${plT("kind_any")}</option></select>
    <label class="pl-tool-all">${plT("activity_from")} <input type="date" name="od"></label><label class="pl-tool-all">${plT("activity_to")} <input type="date" name="do"></label>
    <a class="button" download>${uiIcon("download", 16)} CSV</a></form><div class="pl-tool-out"></div>`;
  plTool.path = "";
  const form = panel.querySelector("form"), out = panel.querySelector(".pl-tool-out"), link = form.querySelector("a");
  let filled = false;
  const what = (action) => (IF_I18N.has(`mods.pliki.log_${action}`) ? t(`mods.pliki.log_${action}`) : action);
  const load = async () => {
    const query = new URLSearchParams(new FormData(form)).toString();
    link.href = `/api/pliki/aktywnosc?csv=1&${query}`;
    const data = await plToolAsk(panel, out, `/api/pliki/aktywnosc?${query}`);
    if (!data) return;
    if (!filled) {
      filled = true;
      form.elements.kto.append(...data.people.map((p) => new Option(p, p)));
      form.elements.akcja.append(...data.actions.map((a) => new Option(what(a), a)));
    }
    out.innerHTML = `<p class="pl-tool-note">${plT(data.total > data.items.length ? "activity_more" : "found", { count: data.items.length, total: data.total })}</p>
      <ul class="pl-tool-log">${data.items.map((e) => `<li${e.wynik === "ok" ? "" : ' class="is-bad"'}><b>${escapeHtml(what(e.akcja))}</b><small>${escapeHtml(IF_FORMAT.dateTime(e.czas))} · ${escapeHtml(e.kto || e.adres)}</small><span>${escapeHtml(e.plik)}${e.cel ? ` → ${escapeHtml(e.cel)}` : ""}</span></li>`).join("")}</ul>`;
  };
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("input", () => { clearTimeout(plTool.timer); plTool.timer = setTimeout(load, 300); });
  load();
} });

// Przeglądarka ikon Lucide (mamy cały zestaw na serwerze). Kliknięcie kopiuje nazwę, np. do kafelka na stronie.
let plIconNames = null;
PL_TOOLS.push({ id: "icons", icon: "shapes", key: "icons", draw(panel) {
  panel.innerHTML = `<form class="pl-tool-form" role="search"><input type="search" name="q" placeholder="${plT("icons_search")}" autocomplete="off"></form><p class="pl-tool-note" aria-live="polite">${plT("loading")}</p><div class="pl-icons"></div>`;
  const form = panel.querySelector("form"), note = panel.querySelector(".pl-tool-note"), grid = panel.querySelector(".pl-icons");
  const show = () => {
    const words = form.elements.q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const found = plIconNames.filter((name) => words.every((word) => name.includes(word)));
    note.textContent = t(found.length > 300 ? "mods.pliki.icons_more" : "mods.pliki.icons_hint", { count: found.length });
    grid.innerHTML = found.slice(0, 300).map((name) => `<button type="button" data-icon="${name}" title="${name}">${uiIcon(name, 26)}<small>${name}</small></button>`).join("");
  };
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("input", () => { if (plIconNames) show(); });
  grid.addEventListener("click", async (event) => {
    const name = event.target.closest("[data-icon]")?.dataset.icon;
    if (!name) return;
    // Po zwykłym http przeglądarka nie zawsze daje „clipboard”.
    const area = Object.assign(document.createElement("textarea"), { value: name });
    plTool.box.append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    note.textContent = t(done ? "mods.pliki.icons_copied" : "mods.pliki.icons_name", { name });
  });
  (async () => {
    if (!plIconNames) plIconNames = [...(await (await fetch(LUCIDE_SPRITE)).text()).matchAll(/<symbol id="([a-z0-9-]+)"/g)].map((m) => m[1]);
    if (panel.isConnected) show();
  })().catch((error) => { note.textContent = error.message; });
} });

// Zasady dostępu do jednej pozycji (superadmin).
async function plRules(rel, name) {
  const f = plState.folder.id, dialog = document.createElement("dialog");
  dialog.className = "pl-rules";
  const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  const whom = (who) => (who === "*" ? t("mods.pliki.rules_all") : who);
  const draw = (data, error = "") => {
    dialog.innerHTML = `<div class="modal-panel"><header class="modal-heading"><div><h2>${plT("rules")}</h2></div><button type="button" class="pl-icon-btn" data-rule="close" aria-label="${plT("close")}">&#215;</button></header>
      <p class="pl-name-note">${escapeHtml(data.path)}</p><p class="pl-tool-note">${plT("rules_default")}</p>
      <form class="pl-tool-form"><select name="who">${option("*", whom("*"))}${data.people.map((p) => option(p, p)).join("")}</select>
        <select name="rule">${option("deny", t("mods.pliki.rules_deny"))}${option("allow", t("mods.pliki.rules_allow"))}</select><button type="submit" class="button primary">${plT("rules_add")}</button></form>
      ${error ? `<p class="form-error">${escapeHtml(error)}</p>` : ""}
      <ul class="pl-tool-log">${data.rules.map((r) => `<li><b>${plT(`rules_${r.rule}`)}</b><span>${escapeHtml(whom(r.who))}</span><button type="button" class="pl-icon-btn" data-who="${escapeHtml(r.who)}" aria-label="${plT("delete")}">${uiIcon("trash", 18)}</button></li>`).join("")}
        ${data.above.map((r) => `<li class="is-above"><b>${plT(`rules_${r.rule}`)}</b><span>${escapeHtml(whom(r.who))}</span><small>${plT("rules_above", { path: r.path })}</small></li>`).join("")}</ul>
      <p class="pl-tool-note">${plT("rules_note")}</p><button type="button" class="button" data-rule="activity">${uiIcon("activity", 16)} ${plT("rules_activity")}</button></div>`;
    let last = data;
    const send = async (who, rule) => {
      try { draw(await request("/api/pliki/zasady", { method: "POST", body: JSON.stringify({ f, p: rel, who, rule }) })); } catch (failure) { draw(last, failure.message); }
    };
    dialog.querySelector("form").addEventListener("submit", (event) => { event.preventDefault(); send(event.target.elements.who.value, event.target.elements.rule.value); });
    dialog.querySelectorAll("[data-who]").forEach((button) => button.addEventListener("click", () => send(button.dataset.who, "")));
    dialog.querySelector('[data-rule="close"]').addEventListener("click", () => dialog.close());
    dialog.querySelector('[data-rule="activity"]').addEventListener("click", () => { dialog.close(); plTool.path = data.path; plToolsOpen("activity"); });
  };
  dialog.addEventListener("close", () => dialog.remove());
  try {
    const data = await request(`/api/pliki/zasady?f=${f}&p=${encodeURIComponent(rel)}`);
    document.body.append(dialog);
    draw(data);
    dialog.showModal();
  } catch (error) { alert(error.message); }
}

document.addEventListener("click", (event) => { if (event.target.closest('[data-pl="tools"]')) plToolsOpen(); });
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f" && plState.folder && !document.querySelector("dialog[open]") && !event.target.closest("textarea, input")) {
    event.preventDefault();
    plToolsOpen("search");
  }
});
