// mods/admin/tab-notifications.js — Zaplecze → Powiadomienia (samolocik obok dzwonka, Darek 10.12.2026).
// Zakładki: Poczta (przycisk do Cypht; konta do sprawdzania — przyszły kafel Poczta w Konfiguracjach)
// i Administracyjne: linki z Quantum (plik; folder do decyzji) → Quantum → Udostępnianie,
// stałe udziały Samby → Samba i sieć lokalna → Samba.
// U góry zakładki licznik, przełącznik resetu licznika i „Wyczyść wszystkie” (Darek 10.12.2026); każda zakładka ma swój:
//   Ręczny (domyślnie) — licznik = cała lista; spada po X przy wpisie albo „Wyczyść wszystkie”.
//   Auto — wyjście z zakładki (zmiana zakładki albo wyjście ze strony) kasuje licznik: to, co admin miał przed oczami,
//          idzie do POST /api/notifications/seen. Lista zostaje.
// X / „Wyczyść wszystkie” kasuje tylko wpis (POST /api/notifications/dismiss) — link w Quantum i udział Samby zostają.
// Ikona w pierwszej kolumnie: folder albo plik — od razu widać, co to jest.
// Dane: GET /api/notifications. Napisy: admin.notifications.

const nT = (key, vars) => escapeHtml(t(`admin.notifications.${key}`, vars));
const NOTIF_TABS = [{ id: "mail", label: "tab_mail", icon: "mail" }, { id: "admin", label: "tab_admin", icon: "settings" },
  { id: "files", label: "tab_files", icon: "folder-open" }];   // zmiany i błędy z IF-Browser (Darek 25.12.2026)
const adminNotif = { tab: "admin", data: null, error: "", loading: false };

function renderNotificationsTab() {
  const tabs = NOTIF_TABS.map((tab) =>
    `<button type="button" class="quantum-tab" role="tab" data-notif-tab="${tab.id}">${uiIcon(tab.icon, 16)} ${nT(tab.label)}</button>`).join("");
  return `<div id="adminNotifRoot">
    <div class="admin-tab-container">
      <a href="#" class="button module-back-link" data-notif-back>${nT("back")}</a>
      <section class="admin-section-card">
        <nav class="quantum-tabs" role="tablist">${tabs}</nav>
        <div class="notif-head">
          <div class="cockpit-stat-card notif-count-card">
            <header><h3>${nT("count_label")}</h3></header>
            <strong id="notifCount">–</strong>
          </div>
          <div class="notif-tools">
            <div class="notif-mode" role="group" aria-label="${nT("mode_label")}">
              <span>${nT("mode_label")}</span>
              <button type="button" class="button" data-notif-mode="auto">${nT("mode_auto")}</button>
              <button type="button" class="button" data-notif-mode="reczny">${nT("mode_manual")}</button>
            </div>
            <button type="button" class="button" data-notif-clear>${uiIcon("trash", 16)} ${nT("clear_all")}</button>
            <button type="button" class="button" data-notif-refresh>${uiIcon("refresh", 16)} ${nT("refresh")}</button>
          </div>
        </div>
        <div id="notifBody"><div class="empty">${nT("loading")}</div></div>
      </section>
    </div>
  </div>`;
}

function bindNotificationsTabEvents() {
  const root = document.querySelector("#adminNotifRoot");
  if (!root) return;
  root.addEventListener("click", (event) => {
    const tabButton = event.target.closest("[data-notif-tab]");
    if (tabButton && tabButton.dataset.notifTab !== adminNotif.tab) {
      notifMarkSeen(adminNotif.tab);
      adminNotif.tab = tabButton.dataset.notifTab;
      renderNotificationsBody();
      return;
    }
    if (event.target.closest("[data-notif-back]")) {
      event.preventDefault();
      switchTab("homepage");
      return;
    }
    if (event.target.closest("[data-notif-refresh]")) loadNotifications(true);
    const mode = event.target.closest("[data-notif-mode]");
    if (mode) notifSetMode(mode.dataset.notifMode);
    if (event.target.closest("[data-notif-clear]")) notifClearAll();
    const dismiss = event.target.closest("[data-notif-dismiss]");
    if (dismiss) notifDismiss([dismiss.dataset.notifDismiss]);
    const go = event.target.closest("[data-notif-go]");
    if (go) notifGoTo(go.dataset.notifGo);
  });
  // Wyjście z karty Powiadomienia (inna karta Zaplecza albo opuszczenie Zaplecza) — licznik otwartej zakładki do zera.
  const onPageHide = () => notifMarkSeen(adminNotif.tab, true);
  window.addEventListener("pagehide", onPageHide);
  window.__activeTabCleanup = () => {
    window.removeEventListener("pagehide", onPageHide);
    notifMarkSeen(adminNotif.tab);
  };
  loadNotifications(false);
}

async function loadNotifications(fresh) {
  adminNotif.loading = true;
  try {
    adminNotif.data = await request(`/api/notifications${fresh ? "?fresh=1" : ""}`);
    adminNotif.error = "";
  } catch (error) {
    adminNotif.error = error.message;
  }
  adminNotif.loading = false;
  renderNotificationsBody();
}

function notifPost(path, body) {
  return request(path, { method: "POST", body: JSON.stringify(body) });
}

async function notifSetMode(mode) {
  const kind = adminNotif.tab;
  if (adminNotif.data?.modes?.[kind] === mode) return;
  try {
    await notifPost("/api/notifications/mode", { kind, mode });
    await loadNotifications(false);
  } catch (error) {
    showToast(error.message);
  }
}

async function notifDismiss(ids) {
  if (!ids.length) return;
  try {
    await notifPost("/api/notifications/dismiss", { kind: adminNotif.tab, ids });
    await loadNotifications(false);
  } catch (error) {
    showToast(error.message);
  }
}

async function notifClearAll() {
  const ids = (adminNotif.data?.[adminNotif.tab] || []).filter((n) => !n.confirmed).map((n) => n.id);
  if (!ids.length) return;
  const ok = await ifConfirm(t("admin.notifications.clear_question", { n: ids.length }), { okLabel: t("admin.notifications.clear_all"), danger: true });
  if (ok) notifDismiss(ids);
}

// Tryb auto: zapis „widziane” dla tego, co było na liście zakładki. keepalive — żeby doszło także przy zamknięciu strony.
function notifMarkSeen(kind, leaving = false) {
  if (adminNotif.data?.modes?.[kind] !== "auto") return;
  const items = adminNotif.data?.[kind] || [];
  const ids = items.filter((n) => n.isNew).map((n) => n.id);
  if (!ids.length) return;
  items.forEach((n) => { n.isNew = false; });
  if (adminNotif.data?.counts) adminNotif.data.counts[kind] = 0;
  // Sesja Zaplecza jedzie w ciasteczku (v0.7.7) — przeglądarka dołącza je sama.
  const send = fetch("/api/notifications/seen", {
    method: "POST",
    keepalive: true,
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind, ids })
  });
  if (!leaving) send.catch(() => {});
}

function notifGoTo(where) {
  // Panel Quantum zastąpił IF-Browser (Darek 25.12.2026); „samba” prowadzi do kont i udziałów Samby.
  if (where === "log") { apTab = "log"; return switchTab("if-browser"); }
  if (where === "samba") { adminSiec.tab = "samba"; return switchTab("siec"); }
  apTab = where === "sharing" ? "sharing" : "folders";
  switchTab("if-browser");
}

function notifSince(iso) {
  if (!iso) return "";
  try { return t("admin.notifications.since", { date: IF_FORMAT.dateTime(iso) }); } catch { return ""; }
}

// Komunikat serwera (v0.7.6): tytuł i treść z pliku języka (msg.<kod>.title / .text), zmienne w <code>,
// żeby dało się je zaznaczyć i skopiować (np. hasło pierwszego logowania). Ważny — na czerwono.
const NOTIF_MSG_GO = { quantum_installed: "quantum_disks", quantum_installed_nopass: "quantum_disks",
  quantum_updated: "quantum_viewer", quantum_update_failed: "quantum_viewer", quantum_viewer_on: "quantum_viewer",
  quantum_viewer_off: "quantum_viewer", quantum_viewer_failed: "quantum_viewer", quantum_viewer_lost: "quantum_viewer",
  quantum_disk_lost: "quantum_disks", quantum_share_lost: "quantum_net", quantum_share_offline: "quantum_net" };

// Dyski i udziały (Darek 25.12.2026): treść to napis wyniku pracy z modułu Quantum albo Samby; bez napisu — opis z serwera.
function notifStorage(n) {
  const v = n.vars || {};
  const key = [`mods.quantum.job_${v.praca}`, `mods.siec.job_${v.praca}`].find((k) => IF_I18N.has(k));
  return { text: key ? t(key, v) : v.opis_pl || "",
    go: /samba|quantum_udzial/.test(v.rodzaj || "") ? "samba" : /siec/.test(v.rodzaj || "") ? "quantum_net" : "quantum_disks" };
}

function renderNotifMessage(n) {
  const vars = Object.fromEntries(Object.entries(n.vars || {}).map(([k, v]) => [k, `\u0000${k}\u0001`]));
  vars.address = `\u0000address\u0001`;
  const vals = { ...n.vars, address: `${location.hostname}${n.vars?.port ? `:${n.vars.port}` : ""}` };
  const fillAll = (text) => escapeHtml(text).replace(/\u0000([a-z0-9_]+)\u0001/gi, (m, k) => `<code>${escapeHtml(vals[k] ?? "")}</code>`);
  const title = t(`admin.notifications.msg.${n.code}.title`, vars);
  const storage = n.code.startsWith("quantum_storage_") ? notifStorage(n) : null;
  const lines = storage ? [storage.text] : String(t(`admin.notifications.msg.${n.code}.text`, vars)).split("\n").filter(Boolean);
  const go = storage ? storage.go : NOTIF_MSG_GO[n.code];
  return `<div class="notif-item notif-message${n.important ? " is-important" : ""}${n.isNew ? " is-new" : ""}">
    <div class="notif-item-text">
      <span class="notif-item-icon">${uiIcon(n.important ? "warning" : "info", 22)}</span>
      <div>
        <strong>${fillAll(title)}</strong>${n.important ? ` <span class="notif-important-tag">${nT("important_tag")}</span>` : ""}${n.isNew ? ` <span class="notif-new-tag">${nT("new_tag")}</span>` : ""}
        ${lines.map((line) => `<p>${fillAll(line)}</p>`).join("")}
        <small>${escapeHtml(notifSince(n.since))}</small>
      </div>
    </div>
    <div class="notif-item-actions">
      ${go ? `<button type="button" class="button primary" data-notif-go="${go}">${nT(`go_${go}`)}</button>` : ""}
      <button type="button" class="button notif-dismiss" data-notif-dismiss="${escapeHtml(n.id)}" title="${nT("dismiss_message")}" aria-label="${nT("dismiss_message")}">${uiIcon("close", 16)}</button>
    </div>
  </div>`;
}

// Fioletowe „Udziały Quantum”: aktywny link do pliku albo folderu (Darek 25.12.2026). Jest na liście aż do wygaśnięcia.
function renderNotifLink(n) {
  const name = n.title || String(n.path || "").split("/").filter(Boolean).pop() || n.path || "";
  const until = n.expires ? nT("link_until", { date: IF_FORMAT.dateTime(new Date(n.expires).toISOString()) }) : nT("link_forever");
  const meta = [n.user ? nT("shared_by", { user: n.user }) : "", escapeHtml(notifSince(n.since)), `<code>${escapeHtml(n.hostPath || n.path || "")}</code>`].filter(Boolean).join(" · ");
  return `<div class="notif-item notif-link">
    <div class="notif-item-text">
      <span class="notif-item-icon">${uiIcon("link", 22)}</span>
      <div>
        <span class="notif-link-tag">${nT("link_tag")}</span>${n.isNew ? ` <span class="notif-new-tag">${nT("new_tag")}</span>` : ""}
        <strong>${nT(n.kind === "folder" ? "link_folder" : "link_file", { name })}</strong>
        <p>${until}</p>
        <small>${meta}</small>
      </div>
    </div>
    <div class="notif-item-actions">
      <button type="button" class="button primary" data-notif-go="sharing">${nT("go_sharing")}</button>
      ${n.confirmed ? "" : `<button type="button" class="button notif-dismiss" data-notif-dismiss="${escapeHtml(n.id)}" title="${nT("link_confirm")}" aria-label="${nT("link_confirm")}">${uiIcon("check", 16)}</button>`}
    </div>
  </div>`;
}

// Zmiana albo błąd w IF-Browser. Nazwa w tytule, pełna ścieżka pod spodem; szczegóły w dzienniku.
function renderNotifFile(n) {
  const what = n.action === "log_broken" ? nT("files_log_broken") : `${apT(`log_${n.action}`)}: „${escapeHtml(n.path.split("/").pop() || n.path)}”`;
  const reason = n.code && IF_I18N.has(`mods.pliki.err_${n.code}`) ? apT(`err_${n.code}`) : n.failed && n.action !== "log_broken" ? apT("log_interrupted") : "";
  return `<div class="notif-item${n.important ? " is-important" : ""}${n.isNew ? " is-new" : ""}">
    <div class="notif-item-text">
      <span class="notif-item-icon">${uiIcon(n.failed ? "warning" : "file", 22)}</span>
      <div>
        <strong>${what}</strong>${n.important ? ` <span class="notif-important-tag">${nT("important_tag")}</span>` : ""}${n.isNew ? ` <span class="notif-new-tag">${nT("new_tag")}</span>` : ""}
        ${reason ? `<p>${apT("log_failed")}: ${reason}</p>` : ""}
        <small>${escapeHtml(IF_FORMAT.dateTime(n.time))} · <code>${escapeHtml(n.path)}</code>${n.target ? ` → <code>${escapeHtml(n.target)}</code>` : ""}</small>
      </div>
    </div>
    <div class="notif-item-actions">
      <button type="button" class="button primary" data-notif-go="log">${nT("go_log")}</button>
      <button type="button" class="button notif-dismiss" data-notif-dismiss="${escapeHtml(n.id)}" title="${nT("dismiss_file")}" aria-label="${nT("dismiss_file")}">${uiIcon("close", 16)}</button>
    </div>
  </div>`;
}

function renderNotifItem(n) {
  if (n.kind === "files") return renderNotifFile(n);
  if (n.kind === "message") return renderNotifMessage(n);
  if (n.link) return renderNotifLink(n);
  const isShare = n.kind === "share";
  const name = isShare ? n.name : (n.title || String(n.path || "").split("/").filter(Boolean).pop() || n.path || "");
  const title = isShare ? "share" : n.kind === "folder" ? "link_folder" : "link_file";
  const who = isShare
    ? (n.accounts?.length ? nT("samba_accounts", { accounts: n.accounts.join(", ") }) : "")
    : (n.user ? nT("shared_by", { user: n.user }) : "");
  const where = isShare ? n.path : (n.hostPath || n.path);
  const meta = [who, escapeHtml(notifSince(n.since)), where ? `<code>${escapeHtml(where)}</code>` : ""].filter(Boolean).join(" · ");
  const icon = n.kind === "file" ? "file" : "folder";
  return `<div class="notif-item${n.isNew ? " is-new" : ""}">
    <div class="notif-item-text">
      <span class="notif-item-icon">${uiIcon(icon, 22)}</span>
      <div>
        <strong>${nT(title, { name })}</strong>${n.isNew ? ` <span class="notif-new-tag">${nT("new_tag")}</span>` : ""}
        <small>${meta}</small>
      </div>
    </div>
    <div class="notif-item-actions">
      <button type="button" class="button primary" data-notif-go="${isShare ? "samba" : "sharing"}">${nT(isShare ? "go_samba" : "go_sharing")}</button>
      <button type="button" class="button notif-dismiss" data-notif-dismiss="${escapeHtml(n.id)}" title="${nT("dismiss")}" aria-label="${nT("dismiss")}">${uiIcon("close", 16)}</button>
    </div>
  </div>`;
}

function renderNotificationsBody() {
  document.querySelectorAll("[data-notif-tab]").forEach((button) => {
    const active = button.dataset.notifTab === adminNotif.tab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  const body = document.querySelector("#notifBody");
  const count = document.querySelector("#notifCount");
  if (!body) return;
  const d = adminNotif.data;
  if (count) count.textContent = d?.counts ? String(d.counts[adminNotif.tab] || 0) : "–";
  const mode = d?.modes?.[adminNotif.tab] || "reczny";
  document.querySelectorAll("[data-notif-mode]").forEach((button) => {
    const active = button.dataset.notifMode === mode;
    button.classList.toggle("primary", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const clear = document.querySelector("[data-notif-clear]");
  if (clear) clear.disabled = !(d?.[adminNotif.tab] || []).some((n) => !n.confirmed);
  if (adminNotif.error) {
    body.innerHTML = `<div class="empty" style="color: var(--danger);">${nT("error", { message: adminNotif.error })}</div>`;
    return;
  }
  if (!d) {
    body.innerHTML = `<div class="empty">${nT("loading")}</div>`;
    return;
  }
  const items = d[adminNotif.tab] || [];
  const empty = `<div class="empty">${nT("empty")}</div>`;
  if (adminNotif.tab === "mail") {
    const cypht = d.cyphtPort
      ? `<a class="button primary" href="${escapeHtml(`${location.protocol}//${location.hostname}:${d.cyphtPort}/`)}" target="_blank" rel="noreferrer">${uiIcon("mail", 16)} ${nT("open_cypht")}</a>`
      : "";
    body.innerHTML = `${cypht ? `<div class="notif-actions">${cypht}</div>` : ""}
      <p class="settings-note">${nT("mail_info")}</p>
      ${items.length ? `<div class="notif-list">${items.map(renderNotifItem).join("")}</div>` : empty}`;
    return;
  }
  const errors = (adminNotif.tab === "admin" ? d.errors || [] : []).map((e) =>
    `<p class="settings-note" style="color: var(--warning);">${nT("quantum_error", { message: e.message || "" })}</p>`).join("");
  body.innerHTML = `${errors}${items.length ? `<div class="notif-list">${items.map(renderNotifItem).join("")}</div>` : empty}`;
}
