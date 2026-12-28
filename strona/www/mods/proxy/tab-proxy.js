// mods/proxy/tab-proxy.js — moduł „Proxy” (Zaplecze → Moduły → Proxy, Darek 26.12.2026).
// Wybierz metodę: 1. Ten sam serwer (instalator Guarda — w przygotowaniu), 2. Zdalny serwer (proxy na Guardzie
// i podajnik aplikacji), 3. Nic (adresy z portami). Serwer: www-helper/proxy.js. Napisy: mods/proxy/langs.
const pT = (key, vars) => escapeHtml(t(`mods.proxy.${key}`, vars));
const PROXY_METHODS = ["same", "remote", "none"];
const adminProxy = { data: null, error: "", busy: "", rowErrors: {}, names: {}, editServer: false, form: {}, dnsForm: {}, dnsError: "", address: null };

function proxyError(error) {
  const key = `mods.proxy.err_${error?.code}`;
  return error?.code && window.IF_I18N?.has?.(key) ? t(key, error.vars || {}) : error.message;
}

function renderProxyTab() {
  return `<div id="adminProxyRoot"><div class="admin-tab-container">
    <a href="#" class="button module-back-link" data-modules-back>${escapeHtml(t("mods.language.back"))}</a>
    ${moduleSwitchHtml("proxyEnabled", t("mods.proxy.module_desc"))}
    <section class="admin-section-card"><div id="proxyBody"><div class="empty">${pT("loading")}</div></div></section>
  </div></div>`;
}

const proxyStep = (number, text) => `<h3 class="proxy-step"><span>${number}</span>${text}</h3>`;
const proxyBusy = (id) => (adminProxy.busy ? " disabled" : "") + (adminProxy.busy === id ? ' aria-busy="true"' : "");

function proxyDirectUrl(item) {
  return `${item.scheme}://${adminProxy.data.ip || window.location.hostname}:${item.port}`;
}
// Proxy stoi na porcie 80, więc w adresie nie ma portu.
const proxyNameUrl = (domain) => `http://${domain}`;
function proxyLink(url) {
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(url)}</a>`;
}

function renderProxyServer() {
  const { server, ip } = adminProxy.data;
  if (!adminProxy.editServer && server && ip) {
    return `<p class="settings-note proxy-server">${pT("this_server")} <b>${escapeHtml(server)}</b> (${escapeHtml(ip)})
      <button type="button" class="button" data-proxy-edit-server>${pT("change")}</button></p>`;
  }
  return `<form class="proxy-form" data-proxy-server>
    <p class="settings-note">${pT("server_hint")}</p>
    <div class="admin-form-grid">
      <label>${pT("server_name")}<input name="server" value="${escapeHtml(server)}" placeholder="serwer.lan" autocomplete="off" required></label>
      <label>${pT("server_ip")}<input name="ip" value="${escapeHtml(ip)}" placeholder="192.168.1.10" autocomplete="off" required></label>
    </div>
    <button type="submit" class="button primary"${proxyBusy("server")}>${pT("save")}</button>
  </form>`;
}

function renderProxyFeeder(number) {
  const { data, rowErrors } = adminProxy;
  const ready = data.connected && data.names;
  const rows = data.apps.map((item) => {
    const name = adminProxy.names[item.port] ?? item.suggested;
    return `<div class="proxy-app">
      <div class="proxy-app-name"><b>${escapeHtml(item.name)}</b><small>${pT("port", { port: item.port })}</small></div>
      ${item.added
        ? `<div class="proxy-app-main">${item.works ? proxyLink(proxyNameUrl(item.added)) : `${escapeHtml(item.added)} <small>${pT("not_open")}</small>`}</div>
           <button type="button" class="button danger" data-proxy-remove="${item.port}"${data.connected ? proxyBusy(`app${item.port}`) : " disabled"}>${pT("remove")}</button>`
        : `<div class="proxy-app-main"><input data-proxy-name="${item.port}" value="${escapeHtml(name)}" maxlength="63" autocapitalize="none" autocomplete="off" spellcheck="false"
             aria-label="${pT("name_for", { app: item.name })}"${ready ? "" : " disabled"}><span>.${escapeHtml(data.server)}</span></div>
           <button type="button" class="button primary" data-proxy-add="${item.port}"${ready ? proxyBusy(`app${item.port}`) : " disabled"}>${pT("add")}</button>`}
      ${rowErrors[item.port] ? `<p class="proxy-error" role="alert">${escapeHtml(rowErrors[item.port])}</p>` : ""}
    </div>`;
  }).join("");
  const missing = data.missing.map((item) => `<div class="proxy-app">
      <div class="proxy-app-name"><b>${pT(item.alive ? "own_address" : "not_running")}</b><small>${pT("port", { port: item.port })}</small></div>
      <div class="proxy-app-main">${item.works ? proxyLink(proxyNameUrl(item.added)) : escapeHtml(item.added)}</div>
      <button type="button" class="button danger" data-proxy-remove="${item.port}"${data.connected ? proxyBusy(`app${item.port}`) : " disabled"}>${pT("remove")}</button>
      ${rowErrors[item.port] ? `<p class="proxy-error" role="alert">${escapeHtml(rowErrors[item.port])}</p>` : ""}
    </div>`).join("");
  const extra = (data.extra || []).map((item) => `<div class="proxy-app">
      <div class="proxy-app-name"><b>${pT("own_address")}</b><small>${escapeHtml(item.host)}:${item.port}</small></div>
      <div class="proxy-app-main">${item.works ? proxyLink(proxyNameUrl(item.added)) : `${escapeHtml(item.added)} <small>${pT("not_open")}</small>`}</div>
      <button type="button" class="button danger" data-proxy-remove-address="${item.id}"${data.connected ? proxyBusy(`id${item.id}`) : " disabled"}>${pT("remove")}</button>
    </div>`).join("");
  // „+ Dodaj adres”: program spoza Dockera albo inne urządzenie.
  const address = adminProxy.address
    ? `<form class="proxy-form proxy-address" data-proxy-address>
        <p class="settings-note">${pT("address_hint")}</p>
        <div class="admin-form-grid">
          <label>${pT("address_name")}<input name="name" value="${escapeHtml(adminProxy.address.name || "")}" placeholder="cockpit" maxlength="63" autocapitalize="none" autocomplete="off" required></label>
          <label>${pT("address_target")}<input name="target" value="${escapeHtml(adminProxy.address.target || "")}" placeholder="9090" autocomplete="off" required></label>
        </div>
        ${adminProxy.address.error ? `<p class="proxy-error" role="alert">${escapeHtml(adminProxy.address.error)}</p>` : ""}
        <button type="submit" class="button primary"${proxyBusy("address")}>${pT("add")}</button>
      </form>`
    : `<p><button type="button" class="button" data-proxy-new-address${ready ? "" : " disabled"}>${uiIcon("plus", 16)} ${pT("address_add")}</button></p>`;
  const cockpit = [...data.missing, ...(data.extra || [])].some((item) => item.port === 9090) ? `<p class="settings-note">${pT("cockpit_note", { server: data.server })}</p>` : "";
  return `${proxyStep(number, pT("feeder"))}
    <div class="hp-box">
      ${renderProxyServer()}
      <p class="settings-note">${pT(ready ? "feeder_hint" : data.connected ? "feeder_dns" : "feeder_locked")}</p>
      ${rows + missing + extra || `<div class="empty">${pT("no_apps")}</div>`}
      ${cockpit}${address}
    </div>`;
}

function renderProxyRemote() {
  const { data, form } = adminProxy;
  const login = data.connected
    ? `<div class="hp-box proxy-row"><b>${escapeHtml(new URL(data.guard).hostname)}</b> <span class="proxy-ok">${pT("connected")}</span></div>`
    : `<p class="settings-note">${pT("one_login")}</p><form class="hp-box proxy-form" data-proxy-connect>
        <div class="admin-form-grid three-cols">
          <label>${pT("guard_address")}<input name="address" value="${escapeHtml(form.address ?? (data.guard ? new URL(data.guard).hostname : ""))}" placeholder="guard.lan" autocomplete="off" required></label>
          <label>${pT("guard_login")}<input type="email" placeholder="${pT("guard_login_hint")}" name="login" value="${escapeHtml(form.login || "")}" autocomplete="off" required></label>
          <label>${pT("password")}<input name="password" type="password" autocomplete="new-password" required></label>
        </div>
        ${adminProxy.error ? `<p class="proxy-error" role="alert">${escapeHtml(adminProxy.error)}</p>` : ""}
        <div class="proxy-row"><button type="submit" class="button primary"${proxyBusy("connect")}>${pT("connect")}</button><span class="settings-note">${pT("password_note")}</span></div>
      </form>`;
  // Raz na serwer: AdGuard ma kierować nazwy tego serwera do proxy.
  const dns = !data.connected || data.names ? "" : `<form class="hp-box proxy-form" data-proxy-dns>
      <b>${pT("dns_needed_title")}</b>
      <p class="settings-note">${pT("dns_needed", { server: data.server })}</p>
      <div class="admin-form-grid three-cols">
        <label>${pT("adguard_address")}<input name="address" value="${escapeHtml(adminProxy.dnsForm.address ?? new URL(data.guard).hostname)}" autocomplete="off" required></label>
        <label>${pT("adguard_login")}<input placeholder="${pT("adguard_login_hint")}" name="login" value="${escapeHtml(adminProxy.dnsForm.login || "")}" autocomplete="off" required></label>
        <label>${pT("adguard_password")}<input name="password" type="password" autocomplete="new-password" required></label>
      </div>
      ${adminProxy.dnsError ? `<p class="proxy-error" role="alert">${escapeHtml(adminProxy.dnsError)}</p>` : ""}
      <div class="proxy-row"><button type="submit" class="button primary"${proxyBusy("dns")}>${pT("dns_add")}</button><span class="settings-note">${pT("password_note")}</span></div>
    </form>`;
  return `${proxyStep(2, pT("connect_title"))}${login}${dns}${renderProxyFeeder(3)}`;
}

function renderProxySame() {
  return `${proxyStep(2, pT("installer"))}
    <div class="hp-box"><b>${pT("soon")}</b><p class="settings-note">${pT("soon_note")}</p></div>`;
}

function renderProxyNone() {
  return `${proxyStep(2, pT("numbers"))}
    <div class="hp-box">${adminProxy.data.apps.map((item) => `<div class="proxy-number"><b>${escapeHtml(item.name)}</b>${proxyLink(proxyDirectUrl(item))}</div>`).join("") || `<div class="empty">${pT("no_apps")}</div>`}</div>
    <p class="settings-note">${pT("numbers_note")}</p>`;
}

function renderProxyBody() {
  const body = document.querySelector("#proxyBody");
  if (!body) return;
  const { data } = adminProxy;
  if (!data) {
    body.innerHTML = adminProxy.error
      ? `<p class="proxy-error" role="alert">${escapeHtml(adminProxy.error)}</p><button type="button" class="button" data-proxy-reload>${pT("retry")}</button>`
      : `<div class="empty">${pT("loading")}</div>`;
    return;
  }
  const panels = { same: renderProxySame, remote: renderProxyRemote, none: renderProxyNone };
  body.innerHTML = `<p class="settings-note">${pT("intro")}</p>
    ${proxyStep(1, pT("choose"))}
    <div class="proxy-methods" role="radiogroup" aria-label="${pT("choose")}">${PROXY_METHODS.map((id, i) => `
      <button type="button" class="proxy-method" role="radio" aria-checked="${data.method === id}" data-proxy-method="${id}"${proxyBusy("method")}>
        <b>${i + 1}. ${pT(`method_${id}`)}</b><small>${pT(`method_${id}_desc`)}</small></button>`).join("")}</div>
    ${panels[data.method]?.() || ""}`;
}

// Jedno działanie naraz; wpisane nazwy zostają po odświeżeniu widoku.
async function proxyAction(id, url, method, payload, { row } = {}) {
  if (adminProxy.busy) return false;
  adminProxy.busy = id;
  adminProxy.error = adminProxy.dnsError = "";
  if (row) adminProxy.rowErrors = {};
  renderProxyBody();
  let ok = false;
  try {
    const data = await request(url, { method, ...(payload ? { body: JSON.stringify(payload) } : {}) });
    adminProxy.data = data;
    // Logowanie przeszło, ale AdGuard tych danych nie przyjął — powód nad jego polami.
    if (data.dnsError) adminProxy.dnsError = proxyError(data.dnsError);
    ok = true;
  } catch (error) {
    const text = proxyError(error);
    if (error?.code === "proxy_login_needed" && adminProxy.data) adminProxy.data.connected = false;
    if (row) adminProxy.rowErrors[row] = text;
    else if (id === "dns") adminProxy.dnsError = text;
    else if (id === "address" && adminProxy.address) adminProxy.address.error = text;
    else { adminProxy.error = text; if (id !== "connect") showToast(text); }
  }
  adminProxy.busy = "";
  renderProxyBody();
  return ok;
}

async function loadProxy() {
  adminProxy.error = "";
  try { adminProxy.data = await request("/api/proxy"); }
  catch (error) { adminProxy.data = null; adminProxy.error = proxyError(error); }
  renderProxyBody();
}

function bindProxyTabEvents() {
  const root = document.querySelector("#adminProxyRoot");
  if (!root) return;
  if (typeof bindModulesBackLink === "function") bindModulesBackLink();
  bindModuleSwitches();
  Object.assign(adminProxy, { data: null, error: "", busy: "", rowErrors: {}, names: {}, editServer: false, form: {}, dnsForm: {}, dnsError: "", address: null });
  root.addEventListener("input", (event) => {
    const port = event.target.dataset?.proxyName;
    if (port) adminProxy.names[port] = event.target.value;
  });
  root.addEventListener("keydown", (event) => {
    const port = event.key === "Enter" && event.target.dataset?.proxyName;
    if (port) root.querySelector(`[data-proxy-add="${port}"]`)?.click();
  });
  root.addEventListener("click", async (event) => {
    const hit = (selector) => event.target.closest(selector);
    const method = hit("[data-proxy-method]");
    if (method) {
      await proxyAction("method", "/api/proxy/method", "PUT", { method: method.dataset.proxyMethod });
      root.querySelector('.proxy-method[aria-checked="true"]')?.focus();
    }
    if (hit("[data-proxy-reload]")) loadProxy();
    if (hit("[data-proxy-edit-server]")) { adminProxy.editServer = true; renderProxyBody(); }
    const add = hit("[data-proxy-add]");
    if (add) {
      const port = Number(add.dataset.proxyAdd);
      const name = root.querySelector(`[data-proxy-name="${port}"]`).value;
      proxyAction(`app${port}`, "/api/proxy/app", "POST", { port, name }, { row: port });
    }
    if (hit("[data-proxy-new-address]")) { adminProxy.address = {}; renderProxyBody(); }
    const drop = hit("[data-proxy-remove-address]");
    if (drop && !adminProxy.busy) {
      const id = Number(drop.dataset.proxyRemoveAddress);
      const domain = adminProxy.data.extra.find((item) => item.id === id)?.added;
      if (await ifConfirm(t("mods.proxy.remove_ask", { domain }))) proxyAction(`id${id}`, `/api/proxy/address/${id}`, "DELETE", null);
    }
    const remove = hit("[data-proxy-remove]");
    if (remove && !adminProxy.busy) {
      const port = Number(remove.dataset.proxyRemove);
      const domain = [...adminProxy.data.apps, ...adminProxy.data.missing].find((item) => item.port === port)?.added;
      if (!(await ifConfirm(t("mods.proxy.remove_ask", { domain })))) return;
      proxyAction(`app${port}`, `/api/proxy/app/${port}`, "DELETE", null, { row: port });
    }
  });
  root.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const values = Object.fromEntries(new FormData(form));
    if (form.matches("[data-proxy-connect]")) {
      // Po błędzie adres i login zostają w polach; hasła nie pamiętamy.
      adminProxy.form = { address: values.address, login: values.login };
      proxyAction("connect", "/api/proxy/connect", "POST", values);
    }
    if (form.matches("[data-proxy-address]")) {
      adminProxy.address = { name: values.name, target: values.target };
      if (await proxyAction("address", "/api/proxy/address", "POST", values)) { adminProxy.address = null; renderProxyBody(); }
    }
    if (form.matches("[data-proxy-dns]")) {
      adminProxy.dnsForm = { address: values.address, login: values.login };
      proxyAction("dns", "/api/proxy/dns", "POST", values);
    }
    if (form.matches("[data-proxy-server]") && await proxyAction("server", "/api/proxy/server", "PUT", values)) { adminProxy.editServer = false; renderProxyBody(); }
  });
  loadProxy();
}
