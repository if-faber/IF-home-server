// module.js — moduł „Tester portów” (paczka modułu IF-startpage, 9.12.2026).
// Do 0.7.x wbudowany w stronę (www/mods/ports/tab-ports.js); od 9.12.2026 paczka ports.zip (Darek: „Tak, jak Kiosk”).
// Kafel, włącznik, „Wróć”, PIN i menu robi strona — tutaj tylko treść karty.
// Port sprawdza serwer strony (/api/ports/check, za PIN-em). Moduł prosi o to przez funkcję strony request(),
// która dokłada PIN Zaplecza — poza umową ctx (Darek 9.12.2026: „Paczka, sposób B”).

// Pule portów hosta wg kategorii aplikacji (kopia; Instalator Aplikacji ma własną).
const PORTS_HINTS = {
  system: { range: "2000-2099", typicalPorts: [2022, 2080, 2443] },
  dashboard: { range: "3000-3099", typicalPorts: [3000, 3010, 3100] },
  media: { range: "4000-4099", typicalPorts: [4000, 4080, 2283] },
  administracja: { range: "5000-5099", typicalPorts: [5000, 5001, 5090] },
  monitoring: { range: "6000-6099", typicalPorts: [6052, 6090, 6100] },
  ha_iot: { range: "7000-7099", typicalPorts: [7000, 7123, 8123] },
  ai_testy: { range: "8000-8099", typicalPorts: [8000, 8010, 8080, 8085, 8090] }
};

let pctx = null;

function pEsc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

const pT = (key, vars) => {
  let text = pctx.t(key);
  for (const [name, value] of Object.entries(vars || {})) text = text.split(`{${name}}`).join(String(value));
  return text;
};

// Wygląd jak w wersji wbudowanej (dawny ports.css), ale stylami strony w linii — module.css nie działa w Zapleczu.
const P_LABEL = "display: grid; gap: 6px; color: var(--muted); font-size: 11px; font-weight: 800; text-transform: uppercase;";
const P_RESULT = "grid-column: 1 / -1; display: grid; gap: 5px; min-height: 72px; padding: 13px; border: 1px solid var(--line); border-radius: 14px; background: rgb(255 255 255 / 0.045);";
// Wolny — zielony (jak włączony moduł), zajęty — czerwony (Darek 9.12.2026).
const P_TONES = { "is-free": "var(--module-on, #3ec46d)", "is-info": "var(--accent)", "is-busy": "var(--danger)", "is-error": "var(--danger)", "is-pending": "var(--warning, var(--muted))" };

function portsResultHtml(tone, title, message) {
  return `<strong style="display: block; color: ${P_TONES[tone] || "var(--text)"};">${pEsc(title)}</strong>`
    + `<span style="display: block; color: var(--muted); font-size: 12px;">${pEsc(message)}</span>`;
}

function setPortsResult(box, tone, title, message) {
  box.innerHTML = portsResultHtml(tone, title, message);
}

function renderPortsCard() {
  const host = window.state?.settings?.defaultHost || window.location.hostname;
  const options = Object.keys(PORTS_HINTS).map((id) => `<option value="${id}">${pEsc(pT(`cat_${id}`))}</option>`).join("");
  return `
    <section class="admin-section-card">
      <h2>${pctx.icon("search", 22)} ${pEsc(pT("title"))}</h2>
      <p class="settings-note">${pEsc(pT("intro"))}</p>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: var(--card-gap, 14px); margin-top: 14px;">
        <label style="${P_LABEL}">${pEsc(pT("category"))}<select id="portsCategory">${options}</select></label>
        <div id="portsHint" style="${P_RESULT}"></div>
        <label style="${P_LABEL}">${pEsc(pT("host"))}<input id="portsHost" value="${pEsc(host)}"></label>
        <label style="${P_LABEL}">${pEsc(pT("port"))}<input id="portsPort" inputmode="numeric" placeholder="3050"></label>
        <button class="button primary" id="portsCheck" type="button" style="grid-column: 1 / -1;">${pEsc(pT("check"))}</button>
        <div id="portsResult" style="${P_RESULT}">${portsResultHtml("", pT("waiting"), pT("waiting_text"))}</div>
      </div>
    </section>
  `;
}

function bindPortsCard(box) {
  const category = box.querySelector("#portsCategory");
  const renderHint = () => {
    const id = category.value;
    const hint = PORTS_HINTS[id];
    const examples = hint.typicalPorts.length ? pT("examples", { ports: hint.typicalPorts.join(", ") }) : "";
    const desc = pT(`cat_${id}_desc`);
    setPortsResult(box.querySelector("#portsHint"), "is-info", pT(`cat_${id}`), `${pT("range", { range: hint.range })}${examples}${desc ? ` (${desc})` : ""}`);
  };
  category.addEventListener("change", renderHint);
  box.querySelector("#portsCheck").addEventListener("click", () => runPortsCheck(box));
  box.querySelector("#portsPort").addEventListener("keydown", (e) => { if (e.key === "Enter") runPortsCheck(box); });
  renderHint();
}

async function runPortsCheck(box) {
  const host = box.querySelector("#portsHost").value.trim();
  const rawPort = box.querySelector("#portsPort").value.trim();
  const port = Number(rawPort);
  const result = box.querySelector("#portsResult");
  if (!host) return setPortsResult(result, "is-error", pT("no_host"), pT("no_host_text"));
  if (rawPort === "" || !Number.isInteger(port) || port < 1 || port > 65535) {
    return setPortsResult(result, "is-error", pT("bad_port"), pT("bad_port_text"));
  }
  const button = box.querySelector("#portsCheck");
  button.disabled = true;
  setPortsResult(result, "is-pending", pT("checking"), `${host}:${port}`);
  try {
    // request() — funkcja strony, dokłada PIN Zaplecza (sposób B).
    const data = await request("/api/ports/check", { method: "POST", body: JSON.stringify({ host, port }) });
    const status = data.status || data.result || data.state;
    if (["busy", "used", "occupied", "open"].includes(status) || data.busy === true || data.open === true) {
      return setPortsResult(result, "is-busy", pT("busy"), `${host}:${port}`);
    }
    if (["free", "available", "closed"].includes(status) || data.busy === false || data.open === false) {
      return setPortsResult(result, "is-free", pT("free"), `${host}:${port}`);
    }
    if (status === "unknown") return setPortsResult(result, "is-busy", pT("unknown"), pT("unknown_text", { host, port }));
    setPortsResult(result, "is-error", pT("bad_answer"), pT("bad_answer_text"));
  } catch (error) {
    // W okienku na stronie głównej bez odblokowanej sesji: najpierw PIN Zaplecza, potem sprawdzamy jeszcze raz.
    if (error.code === "pin_invalid" && typeof withAdminPin === "function" && typeof getStoredAdminPin === "function" && !getStoredAdminPin()) {
      setPortsResult(result, "", pT("waiting"), pT("waiting_text"));
      withAdminPin(() => runPortsCheck(box));
      return;
    }
    setPortsResult(result, "is-error", pT("error"), error.message);
  } finally {
    button.disabled = false;
  }
}

// Zgłoszenie modułu stronie: strona robi ramkę karty, moduł wypełnia ją swoją treścią.
IFModules.add("ports", {
  card(box, ctx) {
    pctx = ctx;
    box.innerHTML = renderPortsCard();
    bindPortsCard(box);
  }
});
