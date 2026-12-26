// mods/pliki/tab-dziennik.js — Zaplecze → Konfiguracje → IF-Browser → Dziennik (Darek 25.12.2026).
// 200 ostatnich operacji na plikach z GET /api/pliki/dziennik; całość jest w config/pliki-dziennik/.

let alFilter = "all";

function alHtml() {
  const filters = ["all", "changes", "errors"].map((f) => `<button type="button" class="button${alFilter === f ? " primary" : ""}" aria-pressed="${alFilter === f}" data-al-filter="${f}">${apT(`log_filter_${f}`)}</button>`).join("");
  return `<section class="admin-section-card" id="alRoot">
    <h2>${uiIcon("file", 22)} ${apT("tab_log")}</h2>
    <p class="settings-note">${apT("log_note")}</p>
    <div class="al-tools">${filters}<button type="button" class="button" data-al-refresh>${uiIcon("refresh", 16)} ${apT("refresh")}</button></div>
    <div id="alBody"></div>
  </section>`;
}

async function alLoad() {
  let html;
  try {
    const { items } = await request(`/api/pliki/dziennik?filtr=${alFilter}`);
    const rows = items.map((e) => {
      const reason = e.kod ? (IF_I18N.has(`mods.pliki.err_${e.kod}`) ? apT(`err_${e.kod}`) : escapeHtml(e.kod)) : "";
      const result = e.wynik === "ok" ? apT("log_ok") : `<span class="au-warn">${uiIcon("triangle-alert", 14)} ${e.wynik === "blad" ? reason : apT("log_interrupted")}</span>`;
      return `<tr>
        <td data-label="${apT("log_col_time")}">${escapeHtml(IF_FORMAT.dateTime(e.czas))}</td>
        <td data-label="${apT("log_col_what")}"><b>${apT(`log_${e.akcja}`)}</b></td>
        <td data-label="${apT("log_col_file")}"><span class="au-path">${escapeHtml(e.plik)}${e.cel ? `<br>→ ${escapeHtml(e.cel)}` : ""}</span></td>
        <td data-label="${apT("log_col_result")}"><span>${result}</span></td>
        <td data-label="${apT("log_col_from")}">${e.kto ? `<b>${escapeHtml(e.kto)}</b><br>` : ""}${escapeHtml(e.adres)}</td></tr>`;
    }).join("");
    html = items.length ? `<table class="au-table"><thead><tr>${["time", "what", "file", "result", "from"].map((c) => `<th>${apT(`log_col_${c}`)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="empty">${apT("log_empty")}</p>`;
  } catch (error) { html = `<p class="form-error">${escapeHtml(apError(error))}</p>`; }
  const body = document.querySelector("#alBody");
  if (body) body.innerHTML = html;
}

function alBind() {
  document.querySelector("#alRoot").addEventListener("click", (event) => {
    const button = event.target.closest("[data-al-filter]");
    if (button) {
      alFilter = button.dataset.alFilter;
      document.querySelectorAll("[data-al-filter]").forEach((b) => {
        b.classList.toggle("primary", b === button);
        b.setAttribute("aria-pressed", String(b === button));
      });
    }
    if (button || event.target.closest("[data-al-refresh]")) alLoad();
  });
  alLoad();
}
