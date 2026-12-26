// tab-apps.js — Zakładka Aplikacje: podmenu Aktualizacje (wersje aplikacji) i Instalator.
// Pakiety Debiana i wersja IF-home-server są tylko informacją w Statusie serwera
// na stronie głównej (Darek 9.11.2026).

// Napisy karty (plan „Język”, Etap 3): sekcja admin.apps; błędy z serwera: admin.messages.
const appsT = (key, vars) => escapeHtml(t(`admin.apps.${key}`, vars));

// Pule portów hosta wg kategorii aplikacji. Do 0.8.0 brane z Testera portów; Tester jest teraz paczką
// (ports.zip), więc Instalator ma własną kopię listy (Darek 9.12.2026). Nazwy: admin.apps.cat_<id>.
const APP_PORT_RANGES = {
  system: { label: "System & Sieć", range: "2000-2099" },
  dashboard: { label: "Dashboard & Aplikacje", range: "3000-3099" },
  media: { label: "Media & Galeria", range: "4000-4099" },
  administracja: { label: "Administracja & Narzędzia", range: "5000-5099" },
  monitoring: { label: "Monitoring & ESP", range: "6000-6099" },
  ha_iot: { label: "Smart Home & IoT", range: "7000-7099" },
  ai_testy: { label: "Dokumentacja & Usługi", range: "8000-8099" }
};

const APPS_SUBTABS = [
  { id: "updates", label: "sub_updates", icon: "refresh" },
  { id: "installer", label: "sub_installer", icon: "plus" }
];

function renderAppsTab() {
  const sub = APPS_SUBTABS.some((tab) => tab.id === state.appsSubTab) ? state.appsSubTab : "updates";
  const subnav = APPS_SUBTABS.map((t) => `
    <button type="button" class="apps-subnav-btn${t.id === sub ? " active" : ""}" data-apps-sub="${t.id}">${uiIcon(t.icon, 16)} ${appsT(t.label)}</button>`).join("");
  return `
    <div class="admin-tab-container">
      <nav class="apps-subnav">${subnav}</nav>
      ${sub === "installer" ? renderAppsInstaller() : renderAppsUpdates()}
    </div>
  `;
}

// ─── Instalator (Darek 9.11.2026) ─────────────────────────────────────────────
// Nazwa i kategoria → oryginalny compose (+ .env) → „Dostosuj” → compose IF z listą zmian →
// „Instaluj i uruchom” (zadanie if-aplikacje: foldery, sprawdzenie compose, pobranie, start) → „Otwórz”.
const installerDraft = { name: "", category: "dashboard", compose: "", env: "", adapted: "", adaptedEnv: "", changes: null, changeCodes: null };

// Komunikat i etap zadania if-aplikacje (plik stanu: komunikat_kod + zmienne, etap_kod + etap_zmienne)
// w wybranym języku; brak kodu albo napisu → polski tekst z zadania.
function appsJobReason(v) {
  if (v?.powod_kod === "start_timeout") return t("admin.apps.job_reason_start_timeout", { minuty: v.minuty, lista: v.lista || t("admin.apps.job_no_containers") });
  return v?.powod || "";
}

function appsJobText(s) {
  const code = s?.komunikat_kod;
  if (!code || !IF_I18N.has(`admin.apps.job_${code}`)) return s?.komunikat || "";
  const vars = { ...(s.zmienne || {}) };
  vars.powod = appsJobReason(vars);
  if (vars.po) vars.opis = appsJobReason(vars.po);
  return t(`admin.apps.job_${code}`, vars);
}

function appsStageText(s) {
  if (s?.etap_kod && IF_I18N.has(`admin.apps.stage_${s.etap_kod}`)) return t(`admin.apps.stage_${s.etap_kod}`, s.etap_zmienne || {});
  return s?.etap || "";
}

// Jedna pozycja listy zmian — z kodu od serwera w wybranym języku, inaczej polski tekst z serwera.
function installerChangeText(text, index) {
  const item = (installerDraft.changeCodes || [])[index];
  if (!item?.code || !IF_I18N.has(`admin.apps.chg_${item.code}`)) return text;
  const vars = { ...(item.vars || {}) };
  if ("old" in vars && !vars.old) vars.old = t("admin.apps.chg_none_value");
  if ("by" in vars && !vars.by) vars.by = t("admin.apps.chg_other_service");
  return t(`admin.apps.chg_${item.code}`, vars);
}

function renderAppsInstaller() {
  const options = Object.entries(APP_PORT_RANGES).map(([id, hint]) =>
    `<option value="${escapeHtml(id)}"${id === installerDraft.category ? " selected" : ""}>${escapeHtml(IF_I18N.has(`admin.apps.cat_${id}`) ? t(`admin.apps.cat_${id}`) : hint.label)} (${escapeHtml(hint.range)})</option>`).join("");
  return `
      <section class="admin-section-card installer">
        <h2>${uiIcon("plus", 22)} ${appsT("inst_title")}</h2>
        <p class="settings-note">${appsT("inst_intro").replace("{appdata}", "<code>app-data</code>")}</p>

        <div class="installer-row">
          <label>${appsT("inst_name")}
            <input id="installerName" placeholder="${appsT("inst_name_placeholder")}" autocomplete="off" value="${escapeHtml(installerDraft.name)}">
          </label>
          <label>${appsT("inst_category")}
            <select id="installerCategory">${options}</select>
          </label>
        </div>

        <div class="installer-columns">
          <div class="installer-col">
            <h3>${appsT("inst_col1")}</h3>
            <textarea id="installerCompose" spellcheck="false" placeholder="services:&#10;  aplikacja:&#10;    image: ...">${escapeHtml(installerDraft.compose)}</textarea>
            <details class="installer-env"${installerDraft.env ? " open" : ""}>
              <summary>${appsT("inst_env")}</summary>
              <textarea id="installerEnv" spellcheck="false" placeholder="${appsT("inst_env_placeholder")}">${escapeHtml(installerDraft.env)}</textarea>
            </details>
            <button type="button" class="button primary" id="btnInstallerAdapt">${uiIcon("repeat", 16)} ${appsT("inst_adapt")}</button>
          </div>
          <div class="installer-col">
            <h3>${appsT("inst_col2")}</h3>
            <textarea id="installerAdapted" spellcheck="false" placeholder="${appsT("inst_adapted_placeholder")}">${escapeHtml(installerDraft.adapted)}</textarea>
            <details class="installer-env"${installerDraft.adaptedEnv ? " open" : ""}>
              <summary>${appsT("inst_env_if")}</summary>
              <textarea id="installerAdaptedEnv" spellcheck="false">${escapeHtml(installerDraft.adaptedEnv)}</textarea>
            </details>
            <button type="button" class="button primary" id="btnInstallerCommit"${installerDraft.adapted ? "" : " disabled"}>${uiIcon("ok", 16)} ${appsT("inst_commit")}</button>
          </div>
        </div>

        <div id="installerChanges">${renderInstallerChanges()}</div>
        <div id="installerResult"></div>
      </section>`;
}

function renderInstallerChanges() {
  if (!installerDraft.changes) return "";
  if (!installerDraft.changes.length) return `<div class="installer-changes"><strong>${appsT("inst_changes_none_title")}</strong><p class="settings-note">${appsT("inst_changes_none")}</p></div>`;
  return `<div class="installer-changes"><strong>${appsT("inst_changes_title")}</strong><ul>${installerDraft.changes.map((c, i) => `<li>${escapeHtml(installerChangeText(c, i))}</li>`).join("")}</ul></div>`;
}

function bindInstallerEvents() {
  const keep = () => {
    installerDraft.name = document.querySelector("#installerName").value.trim().toLowerCase();
    installerDraft.category = document.querySelector("#installerCategory").value;
    installerDraft.compose = document.querySelector("#installerCompose").value;
    installerDraft.env = document.querySelector("#installerEnv").value;
    installerDraft.adapted = document.querySelector("#installerAdapted").value;
    installerDraft.adaptedEnv = document.querySelector("#installerAdaptedEnv").value;
    document.querySelector("#btnInstallerCommit").disabled = !installerDraft.adapted.trim();
  };
  document.querySelectorAll(".installer input, .installer select, .installer textarea").forEach((el) => el.addEventListener("input", keep));
  document.querySelector("#btnInstallerAdapt").addEventListener("click", async (event) => {
    keep();
    if (!installerDraft.name) return ifAlert(t("admin.apps.inst_need_name"), { title: t("admin.apps.inst_need_name_title") });
    if (!installerDraft.compose.trim()) return ifAlert(t("admin.apps.inst_need_compose"), { title: t("admin.apps.inst_need_compose_title") });
    const btn = event.currentTarget;
    btn.disabled = true;
    btn.textContent = t("admin.apps.inst_adapting");
    try {
      const res = await request("/api/apps/installer/adapt", {
        method: "POST",
        body: JSON.stringify({
          name: installerDraft.name,
          compose: installerDraft.compose,
          env: installerDraft.env,
          range: APP_PORT_RANGES[installerDraft.category]?.range,
          host: (state.settings || {}).defaultHost || window.location.hostname,
          timeZone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })()
        })
      });
      installerDraft.adapted = res.compose;
      installerDraft.adaptedEnv = res.env || "";
      installerDraft.changes = res.changes || [];
      installerDraft.changeCodes = res.changeCodes || [];
      switchTab("apps");
    } catch (error) {
      await ifAlert(error.message, { title: t("admin.apps.inst_adapt_failed") });
      btn.disabled = false;
      btn.innerHTML = `${uiIcon("repeat", 16)} ${appsT("inst_adapt")}`;
    }
  });
  document.querySelector("#btnInstallerCommit").addEventListener("click", commitInstaller);
}

async function commitInstaller() {
  const name = installerDraft.name;
  if (!(await ifConfirm(t("admin.apps.inst_confirm", { name }), { okLabel: t("admin.apps.inst_commit") }))) return;
  await startInstallerJob("/api/apps/installer/commit", { name, compose: installerDraft.adapted, env: installerDraft.adaptedEnv });
}

async function startInstallerJob(url, body) {
  const btn = document.querySelector("#btnInstallerCommit");
  const box = document.querySelector("#installerResult");
  if (btn) btn.disabled = true;
  try {
    await request(url, { method: "POST", body: JSON.stringify(body) });
    watchInstaller();
  } catch (error) {
    if (box) box.innerHTML = `<div class="sys-upd-warn">${uiIcon("warning", 16)} ${escapeHtml(error.message)}</div>`;
    if (btn) btn.disabled = !installerDraft.adapted.trim();
  }
}

function appsProgressHtml(s) {
  return `
      <div class="sys-upd-box apps-update-progress">
        <strong>${appsT(s.rodzaj === "aktualizacja" ? "upd_progress" : "inst_progress", { name: s.nazwa || "", percent: Number(s.procent) || 0 })}</strong>
        <span>${escapeHtml(s.serwerNieOdpowiada ? t("admin.apps.upd_no_answer") : appsStageText(s))}</span>
        <span class="backup-progress"><span style="width:${Number(s.procent) || 0}%"></span></span>
      </div>`;
}

// Postęp instalacji: pobieranie dużej aplikacji trwa długo, więc czekamy do skutku; po odświeżeniu strony pasek wraca.
let installerTimer = null;
async function watchInstaller({ quiet = false } = {}) {
  clearTimeout(installerTimer);
  const box = document.querySelector("#installerResult");
  if (!box) return;
  let s;
  try { s = await request("/api/apps/installer/status"); } catch {
    installerTimer = setTimeout(() => watchInstaller({ quiet }), 4000);
    return;
  }
  if (!document.body.contains(box)) return;
  if (!["instalacja", "uruchomienie"].includes(s.rodzaj)) {
    // Starsze zadanie na serwerze (przed Upgrade) kończy bez rodzaju: aplikacja jest przygotowana, ale nie uruchomiona.
    if (!quiet && (s.stan === "gotowe" || s.stan === "blad")) showInstallerResult(box, s);
    return;
  }
  const btn = document.querySelector("#btnInstallerCommit");
  if (s.stan === "trwa") {
    if (btn) btn.disabled = true;
    box.innerHTML = appsProgressHtml(s);
    installerTimer = setTimeout(() => watchInstaller(), 2000);
    return;
  }
  if (!quiet) showInstallerResult(box, s);
}

function showInstallerResult(box, s) {
  const host = (state.settings || {}).defaultHost || window.location.hostname;
  const ok = s.stan === "gotowe";
  const created = ok || s.zalozona;
  const buttons = [];
  if (ok && s.port) buttons.push(`<a class="button primary" href="${s.https ? "https" : "http"}://${escapeHtml(host)}:${Number(s.port)}" target="_blank" rel="noopener">${appsT("inst_open")} ${uiIcon("external", 14)}</a>`);
  if (!ok && created) buttons.push(`<button type="button" class="button primary" id="btnInstallerRetry">${uiIcon("refresh", 16)} ${appsT("inst_retry")}</button>`);
  if (created) buttons.push(`<a class="button" href="https://${escapeHtml(host)}:9090/cockpit-compose" target="_blank" rel="noopener">${uiIcon("package", 16)} ${appsT("open_compose")} ${uiIcon("external", 14)}</a>`);
  box.innerHTML = `
    <div class="${ok ? "sys-upd-ok" : "sys-upd-warn"}">${uiIcon(ok ? "ok" : "warning", 16)} ${escapeHtml(appsJobText(s) || t("admin.apps.inst_failed"))}</div>
    ${!ok && created ? `<p class="settings-note">${appsT("inst_kept", { name: s.nazwa || "" })}</p>` : ""}
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;">${buttons.join("")}</div>`;
  document.querySelector("#btnInstallerRetry")?.addEventListener("click", () => startInstallerJob("/api/apps/start", { name: s.nazwa }));
  const btn = document.querySelector("#btnInstallerCommit");
  if (btn) btn.disabled = created || !installerDraft.adapted.trim();
  if (created) Object.assign(installerDraft, { name: "", compose: "", env: "", adapted: "", adaptedEnv: "", changes: null, changeCodes: null });
}

function renderAppsUpdates() {
  const settings = state.settings || {};
  const host = (settings.defaultHost || window.location.hostname || "localhost");
  const composeUrl = `https://${host}:9090/cockpit-compose`;   // wtyczka Docker Compose w Cockpicie (Darek 26.12.2026); nie ma adresu pojedynczej aplikacji

  return `
      <section class="admin-section-card">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 12px;">
          <div>
            <h2>${uiIcon("container", 22)} ${appsT("upd_title")}</h2>
            <p class="settings-note">${appsT("upd_intro").replace("{update}", `<strong>${appsT("upd_update_quoted")}</strong>`)}</p>
            <p class="settings-note" id="containersCheckedAt" style="margin-top: 4px;"></p>
          </div>
          <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
            <button type="button" class="button primary" id="btnRefreshContainers">${uiIcon("refresh", 16)} ${appsT("check_now")}</button>
            <a href="${escapeHtml(composeUrl)}" target="_blank" class="button" style="font-size: 13px;">${uiIcon("package", 16)} ${appsT("open_compose")} ${uiIcon("external", 14)}</a>
          </div>
        </div>

        <div id="appsUpdateProgress"></div>
        <div id="containersResult" style="margin-top: 10px;">
          <div class="empty" style="font-size: 13px;">${appsT("checking")}</div>
        </div>
      </section>`;
}

function bindAppsEvents() {
  document.querySelectorAll("[data-apps-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.appsSubTab = btn.dataset.appsSub;
      switchTab("apps");
    });
  });
  if (document.querySelector("#btnInstallerAdapt")) {
    bindInstallerEvents();
    watchInstaller({ quiet: true });
  }
  if (document.querySelector("#containersResult")) {
    document.querySelector("#btnRefreshContainers")?.addEventListener("click", () => loadContainers({ force: true }));
    loadContainers();
    watchAppUpdate({ quiet: true });
  }
}

// ─── Kontenery Docker ─────────────────────────────────────────────────────────

function compareTagsClient(a, b) {
  const partsA = String(a).replace(/^v/, "").split(".").map(Number);
  const partsB = String(b).replace(/^v/, "").split(".").map(Number);
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const diff = (partsA[i] || 0) - (partsB[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

// Pierwszy wiersz: instalator i Startpage, jedno wydanie z jednym numerem. Aktualizuje się w terminalu serwera.
function programRow(p, newer) {
  if (!p.latest && !p.installed) return "";
  const latest = !p.latest ? `<span style="color:var(--muted);">${appsT("unknown")}</span>`
    : newer ? `<div class="upd-patch">${escapeHtml(p.latest)} <span class="upd-tag">${appsT("tag_new")}</span></div>`
    : `<div>${escapeHtml(p.latest)}${p.installed ? ` <span class="upd-tag upd-tag-ok">${appsT("tag_current")}</span>` : ""}</div>`;
  const news = p.latest ? ` <a href="https://github.com/if-faber/IF-home-server/blob/main/strona/version-changelog.md" target="_blank" rel="noreferrer" class="upd-link" title="${appsT("whats_new_tip")}">${uiIcon("external", 12)} ${appsT("whats_new")}</a>` : "";
  return `
        <tr data-program-row style="border-bottom:1px solid var(--line);">
          <td style="padding:8px 10px;font-weight:600;">${appsT("program_name")}</td>
          <td style="padding:8px 10px;" data-label="${appsT("col_installed")}">${escapeHtml(p.installed || "—")}</td>
          <td style="padding:8px 10px;" data-label="${appsT("col_latest")}">${latest}${news}</td>
          <td style="padding:8px 10px;" data-label="${appsT("col_update")}" class="upd-wide">${newer
            ? appsT("program_how").replace("{command}", "<code>sudo if-server</code>") : `<span style="color:var(--muted);font-size:12px;">—</span>`}</td>
        </tr>`;
}

async function loadContainers({ force = false } = {}) {
  const btn = document.querySelector("#btnRefreshContainers");
  const result = document.querySelector("#containersResult");
  if (!result) return;

  if (btn) btn.disabled = true;
  result.innerHTML = `<div class="empty" style="font-size:13px;">${appsT(force ? "checking_registries" : "loading_versions")}</div>`;

  try {
    const [data, program] = await Promise.all([
      request(`/api/docker/versions${force ? "?refresh=1" : ""}`),
      request(`/api/system/if-server${force ? "?refresh=1" : ""}`).catch(() => ({}))
    ]);
    const versions = data.versions || [];
    const programNewer = Boolean(program.installed && program.latest && !program.upToDate);

    if (!versions.length) {
      result.innerHTML = `<div class="empty" style="font-size:13px;">${appsT("no_containers")}</div>`;
      return;
    }

    const checked = versions.map((v) => v.checkedAt).filter(Boolean);
    const checkedLabel = document.querySelector("#containersCheckedAt");
    if (checkedLabel) {
      checkedLabel.textContent = checked.length
        ? t("admin.apps.last_check", { date: IF_FORMAT.dateTime(Math.min(...checked)) })
        : "";
    }

    const rows = versions.map((v) => {
      const installed = escapeHtml(v.installedVersion || v.installedTag || "—");
      const whatsNew = v.changelogUrl ? ` <a href="${escapeHtml(v.changelogUrl)}" target="_blank" rel="noreferrer" class="upd-link" title="${appsT("whats_new_tip")}">${uiIcon("external", 12)} ${appsT("whats_new")}</a>` : "";
      let latestCell;
      let composeCell;
      if (v.local) {
        latestCell = `<span class="upd-local">${appsT("local_image")}</span> ${infoTip(t("admin.apps.local_image_tip"))}`;
        composeCell = `<span style="color:var(--muted);font-size:12px;">—</span>`;
      } else if (!v.latestStable) {
        latestCell = `<span style="color:var(--muted);">${appsT("unknown")}</span>${v.checkError ? ` ${infoTip(t("admin.apps.check_failed", { error: v.checkError }))}` : ""}`;
        composeCell = `<span style="color:var(--muted);font-size:12px;">—</span>`;
      } else {
        const parts = [];
        if (v.latestPatch) parts.push(`<div class="upd-patch">${escapeHtml(v.latestPatch)} <span class="upd-tag">${appsT("tag_patch")}</span></div>`);
        if (v.latestMajor) parts.push(`<div class="upd-major">${escapeHtml(v.latestMajor)} ${uiIcon("warning", 14)} <span class="upd-tag upd-tag-warn">${appsT("tag_major")}</span> ${infoTip(t("admin.apps.major_tip"))}</div>`);
        if (!parts.length) {
          // „Aktualna” tylko wtedy, gdy zainstalowana wersja naprawdę jest najnowsza.
          const upToDate = v.installedVersion && compareTagsClient(v.installedVersion, v.latestStable) >= 0;
          parts.push(upToDate
            ? `<div>${escapeHtml(v.latestStable)} <span class="upd-tag upd-tag-ok">${appsT("tag_current")}</span></div>`
            : `<div class="upd-major">${escapeHtml(v.latestStable)} ${uiIcon("warning", 14)}</div>`);
        }
        latestCell = parts.join("") + whatsNew;
        const buttons = [];
        // Startpage i zadania serwera muszą mieć ten sam numer: gdy jest nowe wydanie, aktualizuje je if-server.
        if (programNewer && /(^|\/)if-startpage(:|$)/.test(v.image)) v.latestPatch = v.latestMajor = null;
        if (v.latestPatch) buttons.push(`<button type="button" class="button primary" style="font-size:12px;" data-update-app data-container="${escapeHtml(v.container)}" data-tag="${escapeHtml(v.latestPatch)}">${uiIcon("refresh", 14)} ${appsT("update_to", { tag: v.latestPatch })}</button>`);
        if (v.latestMajor) buttons.push(`<button type="button" class="button" style="font-size:12px;" data-update-app data-major="1" data-container="${escapeHtml(v.container)}" data-tag="${escapeHtml(v.latestMajor)}">${uiIcon("warning", 14)} ${appsT("update_to", { tag: v.latestMajor })}</button>`);
        if (v.backups) buttons.push(`<button type="button" class="button" style="font-size:12px;" data-compose-restore data-container="${escapeHtml(v.container)}" title="${appsT("undo_tip", { n: v.backups })}">${uiIcon("repeat", 14)} ${appsT("undo")}</button>`);
        composeCell = buttons.length ? `<div class="upd-buttons">${buttons.join("")}</div>` : `<span style="color:var(--muted);font-size:12px;">—</span>`;
      }
      const noteText = v.noteCode && IF_I18N.has(`admin.apps.note_${v.noteCode}`) ? t(`admin.apps.note_${v.noteCode}`) : v.note;
      const note = noteText ? `<div class="upd-note">${escapeHtml(noteText)}</div>` : "";

      return `
        <tr style="border-bottom:1px solid var(--line);">
          <td style="padding:8px 10px;font-weight:600;">${escapeHtml(v.container)}${note}</td>
          <td style="padding:8px 10px;" data-label="${appsT("col_installed")}">${installed}</td>
          <td style="padding:8px 10px;" data-label="${appsT("col_latest")}">${latestCell}</td>
          <td style="padding:8px 10px;" data-label="${appsT("col_update")}" class="upd-wide">${composeCell}</td>
        </tr>`;
    }).join("");

    result.innerHTML = `
      <div style="overflow-x:auto;">
        <table class="apps-updates-table" style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="border-bottom:1px solid var(--line);text-align:left;color:var(--muted);font-size:12px;">
              <th style="padding:8px 10px;">${appsT("col_container")}</th>
              <th style="padding:8px 10px;">${appsT("col_installed")}</th>
              <th style="padding:8px 10px;">${appsT("col_latest")}</th>
              <th style="padding:8px 10px;">${appsT("col_update")}</th>
            </tr>
          </thead>
          <tbody>${programRow(program, programNewer)}${rows}</tbody>
        </table>
      </div>`;

    result.querySelectorAll("[data-update-app]").forEach((btnEl) => {
      btnEl.addEventListener("click", () => updateApp(btnEl));
    });
    result.querySelectorAll("[data-compose-restore]").forEach((btnEl) => {
      btnEl.addEventListener("click", () => restoreContainerCompose(btnEl));
    });
  } catch (error) {
    result.innerHTML = `<div class="empty" style="color:var(--danger);font-size:13px;">${appsT("error", { message: error.message })}</div>`;
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function restoreContainerCompose(btnEl) {
  const container = btnEl.dataset.container;
  if (!(await ifConfirm(t("admin.apps.undo_confirm", { name: container }), { okLabel: t("admin.apps.undo_ok") }))) return;
  btnEl.disabled = true;
  try {
    const res = await request("/api/docker/compose-restore", { method: "POST", body: JSON.stringify({ container }) });
    if (res.started) return watchAppUpdate();
    loadContainers();
    await ifAlert(serverErrorText(res, "admin.messages", res.message || t("admin.apps.undo_done")), { title: t("admin.apps.done_title") });
  } catch (error) {
    await ifAlert(error.message, { title: t("admin.apps.error_title") });
  } finally {
    btnEl.disabled = false;
  }
}

// ─── Aktualizacja przez serwer (krok 2, Darek 9.11.2026) ──────────────────────

async function updateApp(btnEl) {
  const container = btnEl.dataset.container;
  const tag = btnEl.dataset.tag;
  const major = btnEl.dataset.major === "1";
  let configured = false;
  try { configured = (await request("/api/tools/backup/status")).configured; } catch {}
  const steps = configured
    ? t("admin.apps.upd_steps_backup")
    : t("admin.apps.upd_steps_nobackup");
  const warn = major ? `\n\n${t("admin.apps.upd_major_warn")}` : "";
  const question = t("admin.apps.upd_question", { name: container, tag, steps, warn });
  if (!(await ifConfirm(question, { title: t(major ? "admin.apps.upd_title_major" : "admin.apps.upd_title_normal"), okLabel: t("admin.apps.upd_ok"), danger: major || !configured }))) return;
  try {
    await request("/api/apps/update", { method: "POST", body: JSON.stringify({ container, tag }) });
    document.querySelectorAll("[data-update-app]").forEach((b) => { b.disabled = true; });
    watchAppUpdate();
  } catch (error) {
    await ifAlert(error.message, { title: t("admin.apps.upd_cannot") });
  }
}

// Postęp aktualizacji (zadanie if-aplikacje) — pasek nad tabelą, na końcu okienko z wynikiem.
let appUpdateTimer = null;
async function watchAppUpdate({ quiet = false } = {}) {
  clearTimeout(appUpdateTimer);
  const box = document.querySelector("#appsUpdateProgress");
  if (!box) return;
  let s;
  try { s = await request("/api/apps/installer/status"); } catch { return; }
  if (!["aktualizacja", "uruchomienie"].includes(s.rodzaj)) return;
  if (s.stan === "trwa") {
    box.innerHTML = appsProgressHtml(s);
    appUpdateTimer = setTimeout(() => watchAppUpdate(), 2000);
    return;
  }
  box.innerHTML = "";
  if (quiet) return;
  loadContainers();
  const start = s.rodzaj === "uruchomienie";
  await ifAlert(appsJobText(s), { title: t(s.stan === "gotowe" ? (start ? "admin.apps.done_title" : "admin.apps.upd_done") : (start ? "admin.apps.inst_failed" : "admin.apps.upd_failed")) });
}
