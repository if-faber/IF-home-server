// proxy.js — moduł „Proxy” (Darek 26.12.2026): aplikacje pod nazwą (trilium.serwer.lan) zamiast numerów.
// Na Guardzie działają Nginx Proxy Manager (port 80) i AdGuard Home. AdGuard mówi w domu, że *.serwer.lan to Guard,
// a proxy po nazwie podaje właściwą aplikację. Moduł robi za człowieka wpisy w obu; sam ruchu nie przekazuje.
// Token z proxy trzymamy tylko w pamięci, haseł nie zapisujemy.
// Metody: same (Guard na tym serwerze — w przygotowaniu), remote (Guard na innym serwerze), none (adresy z portami).
const fs = require("fs");
const http = require("http");
const https = require("https");
const path = require("path");
const { Resolver, lookup } = require("dns").promises;
const { execFile } = require("child_process");
const { promisify } = require("util");
const execFileAsync = promisify(execFile);

const METHODS = ["same", "remote", "none"];
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d+\.\d+/;
const SUGGEST = { wordpress: "wp", cypht: "poczta", lubelogger: "auto", homeassistant: "ha", "home-assistant": "ha" };
const TIMEOUT = 6000;

module.exports = (app, { requirePin, apiError, configDir }) => {
  const FILE = path.join(configDir, "proxy.json");
  const EMPTY = { method: "", server: "", ip: "", guard: "", apps: {}, extra: [] };   // extra = adresy spoza tego serwera dodane przyciskiem „Dodaj adres”
  let data = { ...EMPTY };
  try { data = { ...EMPTY, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; } catch (error) {
    if (error.code !== "ENOENT") console.error("Proxy: config/proxy.json:", error.message);
  }
  function save(next) {
    const temp = `${FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(next, null, 2) + "\n");
    fs.renameSync(temp, FILE);
    data = next;
  }

  let session = null; // { guard, token } — znika po restarcie strony
  const schemes = new Map(); // port → { scheme, at }

  class Fail extends Error {
    constructor(status, code, text, vars = {}) { super(text); Object.assign(this, { status, code, vars }); }
  }
  const route = (handler) => async (req, res) => {
    try { res.set("cache-control", "no-store").json(await handler(req)); }
    catch (error) {
      if (error instanceof Fail) return apiError(res, error.status, error.code, error.message, error.vars);
      console.error("Proxy:", error.message);
      apiError(res, 500, "proxy_failed", "Coś poszło nie tak. Szczegóły są w logach strony startowej.");
    }
  };

  async function call(base, method, url, { headers = {}, body } = {}) {
    let response;
    try {
      response = await fetch(base + url, { method, redirect: "error", signal: AbortSignal.timeout(TIMEOUT),
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    } catch { throw new Fail(502, "proxy_unreachable", "Guard nie odpowiada.", { address: base }); }
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: response.status, data: json, text };
  }

  // AdGuard bez logowania: /control/status daje 401, a strona logowania ma jego skrypt i zielony kolor znaku.
  async function isGuard(base) {
    if ((await call(base, "GET", "/control/status")).status !== 401) return false;
    const { text } = await call(base, "GET", "/login.html");
    return /adguard/i.test(text) || (/login\.[0-9a-f]+\.js/.test(text) && /#67B279/i.test(text));
  }
  async function isNpm(base) {
    const { data: info } = await call(base, "GET", "/api/");
    return info?.status === "OK" && Number.isInteger(info?.version?.major);
  }
  // Podany adres, a gdy tam nie ma programu — jego zwykłe porty. Hasło wysyłamy dopiero, gdy wiemy, że to on.
  async function find(value, ports, isIt, code, text) {
    let url;
    try { url = new URL(/^https?:\/\//i.test(value) ? value : `http://${value}`); } catch { throw new Fail(400, "proxy_bad_address", "Ten adres jest niepoprawny."); }
    let address;
    try { ({ address } = await lookup(url.hostname, { family: 4 })); } catch { throw new Fail(400, "proxy_no_host", `Nie znam adresu „${url.hostname}”.`, { host: url.hostname }); }
    if (!PRIVATE.test(address)) throw new Fail(400, "proxy_not_local", "To nie jest adres z sieci domowej.");
    const bases = [...new Set([url.origin, ...ports.map((port) => new URL(`http://${url.hostname}:${port}`).origin)])];
    const found = (await Promise.all(bases.map((base) => isIt(base).catch(() => false)))).indexOf(true);
    if (found < 0) throw new Fail(400, code, text, { address: url.hostname });
    return bases[found];
  }
  const guardIp = async () => (await lookup(new URL(data.guard).hostname, { family: 4 })).address;

  // Zapytanie do proxy z tokenem z pamięci.
  async function npm(method, url, body) {
    if (!session || session.guard !== data.guard) throw new Fail(409, "proxy_login_needed", "Połącz się z Guardem jeszcze raz.");
    const answer = await call(data.guard, method, url, { body, headers: { authorization: `Bearer ${session.token}` } });
    if (answer.status === 401) { session = null; throw new Fail(409, "proxy_login_needed", "Połącz się z Guardem jeszcze raz."); }
    if (answer.status >= 400) throw new Fail(502, "proxy_refused", `Guard odmówił: ${answer.data?.error?.message || answer.status}`, { reason: String(answer.data?.error?.message || answer.status) });
    return answer.data;
  }
  // Nazwy tego serwera zapisane w proxy — także dodane ręcznie w jego panelu.
  async function sync() {
    const next = {};
    const hosts = await npm("GET", "/api/nginx/proxy-hosts");
    for (const host of hosts) {
      const [domain, ...more] = host.domain_names || [];
      if (more.length || !domain?.endsWith(`.${data.server}`)) continue;
      if ([data.ip, data.server].includes(host.forward_host)) next[host.forward_port] = { domain, id: host.id };
    }
    // Dodane adresy: zostają te, które nadal są w proxy.
    const extra = data.extra.filter((item) => hosts.some((host) => host.id === item.id && host.domain_names?.[0] === item.domain));
    if (JSON.stringify(next) !== JSON.stringify(data.apps) || extra.length !== data.extra.length) save({ ...data, apps: next, extra });
  }
  // Czy proxy na porcie 80 podaje już tę nazwę i aplikacja odpowiada.
  async function served(domain) {
    const ip = await guardIp().catch(() => "");
    return ip ? new Promise((resolve) => {
      const req = http.request({ host: ip, port: 80, path: "/", headers: { host: domain }, timeout: 4000 }, (res) => { resolve(res.headers["x-served-by"] === domain && res.statusCode < 500); res.destroy(); });
      req.on("timeout", () => req.destroy());
      req.on("error", () => resolve(false));
      req.end();
    }) : false;
  }

  function probe(ip, port, secure = false) {
    return new Promise((resolve) => {
      const req = (secure ? https : http).request({ host: ip, port, path: "/", rejectUnauthorized: false, timeout: 2500 }, (res) => {
        // Cockpit i podobne na zwykłe zapytanie odsyłają na https tego samego portu — to jest port HTTPS.
        const to = String(res.headers.location || "");
        const moved = !secure && res.statusCode >= 300 && res.statusCode < 400 && to.startsWith("https://") && to.includes(`:${port}`);
        resolve(moved ? 400 : res.statusCode); res.destroy();
      });
      req.on("timeout", () => req.destroy());
      req.on("error", () => resolve(0));
      req.end();
    });
  }
  // Czym mówi adres: http, https albo nic nie odpowiada ("").
  async function detect(ip, port) {
    const plain = await probe(ip, port);
    // Port z HTTPS odpowiada na zwykłe zapytanie błędem 400 albo wcale.
    return plain && plain !== 400 ? "http" : (await probe(ip, port, true)) ? "https" : plain ? "http" : "";
  }
  async function scheme(ip, port) {
    const known = schemes.get(port);
    if (known && Date.now() - known.at < 10 * 60 * 1000) return known.scheme;
    const found = await detect(ip, port);
    if (found) schemes.set(port, { scheme: found, at: Date.now() });
    return found;
  }

  // Ten serwer: zapisany albo z adresu, pod którym otwarto Zaplecze.
  async function thisServer(req) {
    const host = String(req.headers.host || "").replace(/:\d+$/, "").toLowerCase();
    const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(host);
    let { ip, server: name } = data;
    if (!ip && isIp && PRIVATE.test(host)) ip = host;
    if (!ip && !isIp) { try { const { address } = await lookup(host, { family: 4 }); if (PRIVATE.test(address)) ip = address; } catch {} }
    if (!name && !isIp && host.includes(".")) name = host;
    if (!name) {
      try { name = (await execFileAsync("docker", ["info", "--format", "{{.Name}}"], { timeout: 4000 })).stdout.trim().toLowerCase().split(".")[0] + ".lan"; } catch {}
    }
    return { ip: ip || "", name: name || "" };
  }

  // Aplikacje z Dockera: porty TCP dostępne z sieci, bez samej strony startowej i portów SSH.
  async function apps(ip) {
    const { stdout } = await execFileAsync("docker", ["ps", "--format", "{{json .}}"], { timeout: 5000 });
    const list = [];
    for (const line of stdout.split("\n").filter(Boolean)) {
      let row; try { row = JSON.parse(line); } catch { continue; }
      if (/if-startpage/.test(row.Image)) continue;
      const seen = new Set();
      for (const [, bind, port, inside] of String(row.Ports).matchAll(/(?:^|, )(\S+):(\d+)->(\d+)\/tcp/g)) {
        if (/^(127\.|\[::1\])/.test(bind) || inside === "22" || seen.has(port)) continue;
        seen.add(port);
        const base = row.Names.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        list.push({ name: row.Names, port: Number(port), suggested: SUGGEST[base] || base });
      }
    }
    const kinds = ip ? await Promise.all(list.map((item) => scheme(ip, item.port))) : list.map(() => "http");
    return list.map((item, i) => ({ ...item, scheme: kinds[i] })).filter((item) => item.scheme).sort((a, b) => a.name.localeCompare(b.name));
  }

  // Czy AdGuard kieruje już nazwy tego serwera do proxy — pytamy wprost jego.
  async function namesWork() {
    if (!data.guard || !data.server) return false;
    try {
      const ip = await guardIp();
      const resolver = new Resolver({ timeout: 2000, tries: 3 });
      resolver.setServers([ip]);
      return (await resolver.resolve4(`if-proxy-test.${data.server}`)).includes(ip);
    } catch { return false; }
  }

  async function view(req) {
    const server = await thisServer(req);
    if (session && data.server) await sync().catch((error) => { if (!(error instanceof Fail)) throw error; });
    const [list, names, open] = await Promise.all([apps(server.ip), namesWork(),
      Promise.all(Object.entries(data.apps).map(async ([port, item]) => [port, await served(item.domain)]))]);
    const works = new Map(open);
    return { ok: true, method: data.method, server: server.name, ip: server.ip, guard: data.guard, connected: Boolean(session), names,
      apps: list.map((item) => ({ ...item, added: data.apps[item.port]?.domain || "", works: names && works.get(String(item.port)) === true })),
      // Nazwy bez kontenera: adres dodany ręcznie (np. Cockpit) albo aplikacja, która dziś nie działa.
      missing: await Promise.all(Object.entries(data.apps).filter(([port]) => !list.some((item) => String(item.port) === port))
        .map(async ([port, item]) => ({ port: Number(port), added: item.domain, alive: Boolean(server.ip && await detect(server.ip, Number(port))), works: names && works.get(port) === true }))),
      extra: await Promise.all(data.extra.map(async (item) => ({ id: item.id, added: item.domain, host: item.host, port: item.port, works: names && await served(item.domain) }))) };
  }

  app.get("/api/proxy", requirePin, route(view));

  app.put("/api/proxy/method", requirePin, route(async (req) => {
    const method = String(req.body?.method || "");
    if (!METHODS.includes(method)) throw new Fail(400, "proxy_bad_method", "Nie ma takiej metody.");
    save({ ...data, method });
    return view(req);
  }));

  app.put("/api/proxy/server", requirePin, route(async (req) => {
    const server = String(req.body?.server || "").trim().toLowerCase();
    const ip = String(req.body?.ip || "").trim();
    if (!server.includes(".") || !server.split(".").every((part) => LABEL.test(part))) throw new Fail(400, "proxy_bad_server", "Nazwa serwera musi mieć końcówkę, np. serwer.lan.");
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip) || !PRIVATE.test(ip) || ip.split(".").some((n) => Number(n) > 255)) throw new Fail(400, "proxy_not_local", "To nie jest adres z sieci domowej.");
    if ((Object.keys(data.apps).length || data.extra.length) && (server !== data.server || ip !== data.ip)) throw new Fail(409, "proxy_has_apps", "Najpierw usuń dodane nazwy, potem zmień serwer.");
    schemes.clear();
    save({ ...data, server, ip });
    return view(req);
  }));

  const credentials = (req) => {
    const [address, login] = [req.body?.address, req.body?.login].map((value) => String(value || "").trim());
    const password = String(req.body?.password || "");
    if (!address || !login || !password) throw new Fail(400, "proxy_fill", "Wpisz adres, login i hasło.");
    return { address, login, password };
  };

  // Wpis *.serwer.lan → Guard w AdGuardzie (jedno logowanie, Darek 28.12.2026: te same dane co do Nginx Proxy Managera).
  async function addDns(address, login, password) {
    const base = await find(address, [3001, 3000, 80, 8080], isGuard, "proxy_not_adguard", "Nie znalazłem tu AdGuarda.");
    const headers = { authorization: "Basic " + Buffer.from(`${login}:${password}`).toString("base64") };
    const list = await call(base, "GET", "/control/rewrite/list", { headers });
    if ([401, 403].includes(list.status)) throw new Fail(400, "proxy_bad_adguard", "Zły login lub hasło do AdGuarda.");
    if (list.status === 429) throw new Fail(429, "proxy_wait", "Za dużo prób. Guard każe chwilę odczekać.");
    const domain = `*.${data.server}`;
    const answer = await guardIp();
    const old = (Array.isArray(list.data) ? list.data : []).find((item) => item.domain === domain);
    if (old && old.answer !== answer) throw new Fail(409, "proxy_dns_other", `AdGuard ma już wpis ${domain}, ale prowadzi na ${old.answer}.`, { domain, answer: old.answer });
    const added = list.status === 200 && !old ? await call(base, "POST", "/control/rewrite/add", { headers, body: { domain, answer } }) : list;
    if (added.status !== 200) throw new Fail(502, "proxy_refused", `Guard odmówił: ${added.status}`, { reason: String(added.status) });
  }

  // Logowanie do proxy (Nginx Proxy Manager) na Guardzie.
  app.post("/api/proxy/connect", requirePin, route(async (req) => {
    const { address, login, password } = credentials(req);
    const server = await thisServer(req);
    if (!server.ip || !server.name) throw new Fail(400, "proxy_no_server", "Najpierw zapisz nazwę i adres tego serwera.");
    const base = await find(address, [8181, 81], isNpm, "proxy_not_guard", "Nie znalazłem tu Nginx Proxy Managera.");
    const { data: answer } = await call(base, "POST", "/api/tokens", { body: { identity: login, secret: password } });
    if (answer?.requires_2fa) throw new Fail(400, "proxy_2fa", "To konto ma logowanie dwuetapowe. Użyj konta bez niego.");
    if (!answer?.token) throw new Fail(400, "proxy_bad_login", "Zły e-mail lub hasło do Nginx Proxy Managera.");
    session = { guard: base, token: answer.token };
    save({ ...data, server: server.name, ip: server.ip, guard: base });
    // Tymi samymi danymi od razu AdGuard. Gdy ma inne konto albo go nie ma — strona pokaże jego pola osobno.
    let dnsError = null;
    if (!(await namesWork())) await addDns(address, login, password).catch((error) => { if (!(error instanceof Fail)) throw error; dnsError = { code: error.code, vars: error.vars, message: error.message }; });
    return { ...(await view(req)), dnsError };
  }));

  // Raz na serwer: wpis *.serwer.lan → Guard w AdGuardzie.
  app.post("/api/proxy/dns", requirePin, route(async (req) => {
    const { address, login, password } = credentials(req);
    if (!data.guard) throw new Fail(409, "proxy_login_needed", "Połącz się z Guardem jeszcze raz.");
    await addDns(address, login, password);
    return view(req);
  }));

  app.post("/api/proxy/app", requirePin, route(async (req) => {
    const label = String(req.body?.name || "").trim().toLowerCase();
    const port = Number(req.body?.port);
    if (!LABEL.test(label)) throw new Fail(400, "proxy_bad_name", "Użyj małych liter bez polskich znaków, cyfr albo kreski w środku.");
    const hosts = await npm("GET", "/api/nginx/proxy-hosts");
    await sync();
    const found = (await apps(data.ip)).find((item) => item.port === port);
    if (!found) throw new Fail(404, "proxy_no_app", "Nie ma już aplikacji na tym porcie. Odśwież listę.");
    if (data.apps[port]) throw new Fail(409, "proxy_has_name", "Ta aplikacja ma już nazwę.");
    const domain = `${label}.${data.server}`;
    if (hosts.some((host) => host.domain_names?.includes(domain))) throw new Fail(409, "proxy_name_taken", `Nazwa ${domain} jest już zajęta.`, { domain });
    const host = await npm("POST", "/api/nginx/proxy-hosts", { domain_names: [domain], forward_scheme: found.scheme, forward_host: data.ip, forward_port: port, allow_websocket_upgrade: true });
    save({ ...data, apps: { ...data.apps, [port]: { domain, id: host.id } } });
    // Proxy wczytuje nowy wpis przez chwilę.
    for (let i = 0; i < 8 && !(await served(domain)); i += 1) await new Promise((resolve) => setTimeout(resolve, 700));
    return view(req);
  }));

  app.delete("/api/proxy/app/:port", requirePin, route(async (req) => {
    await sync();
    const { [req.params.port]: removed, ...rest } = data.apps;
    if (!removed) throw new Fail(404, "proxy_no_app", "Nie ma już aplikacji na tym porcie. Odśwież listę.");
    await npm("DELETE", `/api/nginx/proxy-hosts/${Number(removed.id)}`);
    save({ ...data, apps: rest });
    return view(req);
  }));

  // „Dodaj adres” (Darek 28.12.2026): program spoza Dockera (np. Cockpit) albo inne urządzenie w domu.
  // Adres: sam port (ten serwer) albo nazwa/IP:port; tylko sieć domowa.
  app.post("/api/proxy/address", requirePin, route(async (req) => {
    const label = String(req.body?.name || "").trim().toLowerCase();
    const value = String(req.body?.target || "").trim();
    if (!LABEL.test(label)) throw new Fail(400, "proxy_bad_name", "Użyj małych liter bez polskich znaków, cyfr albo kreski w środku.");
    const parts = value.match(/^(?:(https?):\/\/)?(?:([a-z0-9.-]+):)?(\d{1,5})\/?$/i);
    const port = Number(parts?.[3]);
    if (!parts || port < 1 || port > 65535) throw new Fail(400, "proxy_bad_target", "Wpisz sam port (np. 9090) albo adres z portem (np. 192.168.1.20:80).");
    let host = data.ip;
    if (parts[2]) { try { ({ address: host } = await lookup(parts[2], { family: 4 })); } catch { throw new Fail(400, "proxy_no_host", `Nie znam adresu „${parts[2]}”.`, { host: parts[2] }); } }
    if (!PRIVATE.test(host)) throw new Fail(400, "proxy_not_local", "To nie jest adres z sieci domowej.");
    const hosts = await npm("GET", "/api/nginx/proxy-hosts");
    await sync();
    const local = host === data.ip;
    if (local && data.apps[port]) throw new Fail(409, "proxy_has_name", "Ta aplikacja ma już nazwę.");
    const domain = `${label}.${data.server}`;
    if (hosts.some((item) => item.domain_names?.includes(domain))) throw new Fail(409, "proxy_name_taken", `Nazwa ${domain} jest już zajęta.`, { domain });
    const found = parts[1]?.toLowerCase() || await detect(host, port);
    if (!found) throw new Fail(404, "proxy_no_answer", "Pod tym adresem nic nie odpowiada.");
    const added = await npm("POST", "/api/nginx/proxy-hosts", { domain_names: [domain], forward_scheme: found, forward_host: host, forward_port: port, allow_websocket_upgrade: true });
    save(local ? { ...data, apps: { ...data.apps, [port]: { domain, id: added.id } } } : { ...data, extra: [...data.extra, { domain, id: added.id, host, port }] });
    for (let i = 0; i < 8 && !(await served(domain)); i += 1) await new Promise((resolve) => setTimeout(resolve, 700));
    return view(req);
  }));

  app.delete("/api/proxy/address/:id", requirePin, route(async (req) => {
    await sync();
    const item = data.extra.find((entry) => entry.id === Number(req.params.id));
    if (!item) throw new Fail(404, "proxy_no_app", "Nie ma już aplikacji na tym porcie. Odśwież listę.");
    await npm("DELETE", `/api/nginx/proxy-hosts/${item.id}`);
    save({ ...data, extra: data.extra.filter((entry) => entry !== item) });
    return view(req);
  }));
};
