// pliki.js — IF-Pliki (Darek 25.12.2026): pliki z dysków i udziałów według praw zalogowanej osoby.
// Pokazuje wyłącznie foldery wybrane w Zaplecze → Konfiguracje → IF-Pliki (na początku żaden). Kto jest zalogowany, decyduje o prawach (pliki-prawa.js).
// Ustawienia modułu w Zapleczu i Dziennik wymagają PIN-u administratora.
// Podgląd (pliki-podglad.js) dostaje adres z losowym numerem ważnym godzinę (film i muzyka 12 godzin), na jeden plik.
// Dyski są podpięte do kontenera z „ro”. Zapis (foldery użytkowników): pliki-edycja.js.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const MNT = process.env.HOST_MNT_DIR || "/host/mnt";
const MAX_ITEMS = 5000;                       // tyle pozycji folderu najwyżej
const MAX_FOLDERS = 40;
const TIMEOUT_MS = 8000;                      // wyłączone urządzenie w sieci nie zatrzymuje strony
const TICKET_MS = 60 * 60 * 1000;
const MEDIA_TICKET_MS = 12 * TICKET_MS;       // film dociąga kolejne kawałki przez cały czas oglądania
const TEXT_MAX = 10 * 1024 * 1024;            // większe pliki tekstowe idą bez poprawiania polskich liter
const TEXT_EXT = new Set("txt log csv tsv md markdown ini conf cfg nfo srt sub gcode nc".split(" "));
// Tych końcówek File Viewer nie zna, a to zwykły tekst (np. printer.cfg z Klippera) — w adresie dla niego dopisujemy znaną.
const VIEW_AS = { cfg: "ini", conf: "ini", nfo: "txt" };
const MEDIA_TYPES = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", bmp: "image/bmp", mp4: "video/mp4", m4v: "video/mp4", mov: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg", oga: "audio/ogg",
  opus: "audio/ogg", wav: "audio/wav", flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac" };

const THUMB_MAX = 2 * 1024 * 1024;            // bez ffmpeg: do tylu obrazek idzie w całości, zmniejsza go przeglądarka
const STL_MAX = 60 * 1024 * 1024;             // model .stl: miniaturkę rysuje przeglądarka (miniaturki-stl.js)
const THUMB_AS_IS = 100 * 1024;               // tak mały nie wymaga zmniejszania
const THUMB_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif",
  bmp: "image/bmp", ico: "image/x-icon", svg: "image/svg+xml" };

class PlikiError extends Error {
  constructor(status, code, text) { super(text); this.status = status; this.code = code; }
}
const notFound = () => new PlikiError(404, "files_not_found", "Nie ma takiego pliku ani folderu.");

const ext = (name) => path.extname(name).slice(1).toLowerCase();
const etag = (stat) => `"${stat.size}-${Math.round(stat.mtimeMs)}"`;

function limited(promise) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new PlikiError(504, "files_timeout", "Dysk albo urządzenie w sieci nie odpowiada.")), TIMEOUT_MS);
  })]).finally(() => clearTimeout(timer));
}

// Podłączone dyski i udziały: punkty montowania pod /mnt. Folder po odłączonym dysku nie jest dyskiem.
function mountPoints() {
  const plain = (s) => s.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
  let text = "";
  try { text = fs.readFileSync("/proc/self/mounts", "utf8"); } catch {}
  const out = new Map();
  for (const line of text.split("\n")) {
    const [, mount = "", type = ""] = line.split(" ");
    const real = plain(mount);
    if (real.startsWith(`${MNT}/`) && type !== "autofs") out.set(real, type);
  }
  return out;
}

function mountOf(target, mounts = mountPoints()) {
  let best = "";
  for (const mount of mounts.keys()) {
    if ((target === mount || target.startsWith(`${mount}/`)) && mount.length > best.length) best = mount;
  }
  return best;
}

// Czego nie pokazujemy nikomu: pliki ukryte, kopie zapasowe (są w nich hasła aplikacji), foldery osobiste (<dysk>/pliki).
// Folder użytkownika (PLIKI_UZYTKOWNICY/<login>) widzi tylko on i superadmin; bez „who” (wybór folderów w Zapleczu) nikt.
function blockedFor(who, target, mounts, usersRoot) {
  const mount = mountOf(target, mounts);
  if (!mount) return true;
  const parts = path.relative(mount, target).split(path.sep).filter(Boolean);
  if (parts.some((part) => part.startsWith(".") || part === "IF-kopie" || part === "lost+found")) return true;
  if (usersRoot) return !(who?.admin || (who?.home && inside(target, who.home)));
  const network = /^(cifs|smb3?|nfs4?)$/.test(mounts.get(mount));
  return !network && parts[0] === "pliki";
}

const toHost = (target) => target.replace(MNT, "/mnt");
const inside = (target, base) => target === base || target.startsWith(`${base}/`);

module.exports = function registerPliki(app, { configDir, disks, requirePin, apiError, settings, who: loginOf, accounts, profile, samba }) {
  const rights = require("./pliki-prawa.js")({ configDir, MNT, login: loginOf });
  const acl = require("./pliki-zasady.js")({ configDir });
  const blocked = (target, mounts, who = null) => blockedFor(who, target, mounts, rights.rootOf(target)) || Boolean(who && !who.admin && acl.denied(who.login, toHost(target)));
  const FILE = path.join(configDir, "pliki.json");
  const tickets = new Map();                  // numer → { login, folder, rel, until }

  function folders() {
    try {
      const list = JSON.parse(fs.readFileSync(FILE, "utf8")).foldery;
      return (Array.isArray(list) ? list : []).filter((f) => /^[0-9a-f]{12}$/.test(f?.id) && typeof f.sciezka === "string" && f.sciezka.startsWith("/mnt/"));
    } catch { return []; }
  }

  // Foldery tej osoby: najpierw własny, potem z listy (superadmin wszystkie, użytkownik te, do których dostał dostęp).
  // „Foldery użytkowników” to jedna pozycja dla wszystkich dysków i tylko wtedy, gdy oprócz superadmina jest ktoś zatwierdzony (Darek 26.12.2026).
  function foldersOf(who) {
    const home = who.home ? [{ id: who.homeId, sciezka: toHost(who.home), own: true, home: who.home }] : [];
    const users = othersOf(who).length ? [{ id: rights.code("uzytkownicy"), sciezka: "", users: true }] : [];
    return [...home, ...folders().filter((f) => who.admin || who.access.includes(f.id)), ...users];
  }

  // Inne zatwierdzone osoby z folderem; widzi je tylko superadmin.
  function othersOf(who) {
    if (!who.admin) return [];
    return Object.keys(rights.read()).filter((login) => login !== who.login).sort().map((login) => rights.person(login)).filter((p) => p?.approved && p.home);
  }

  // „Foldery użytkowników” nie są folderem na dysku: pierwszy człon ścieżki to login, dalej jest folder tej osoby. Bez loginu null.
  function placeOf(who, folder, rel) {
    if (!folder.users) return { folder, rel };
    const [login, ...rest] = path.posix.normalize(`/${rel}`).slice(1).split("/");
    const person = login && othersOf(who).find((p) => p.login === login);
    return person ? { folder: { sciezka: toHost(person.home), home: person.home, person: true }, rel: rest.join("/") } : null;
  }

  // „ukryte” = dyski zdjęte z listy ręcznie; same nie wracają.
  const stored = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (error) { return error.code === "ENOENT" ? {} : null; } };
  function save(list, hidden = stored()?.ukryte || []) {
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ foldery: list, ukryte: hidden }, null, 2), "utf8");
    fs.renameSync(tmp, FILE);
  }

  // Po odłączonym dysku zostaje pusty folder w /mnt (sam /mnt jest podłączony zawsze) — to nie jest podłączony dysk.
  function plugged(hostPath, mounts) {
    const target = hostPath.replace(/^\/mnt/, MNT), mount = mountOf(target, mounts);
    if (mount !== MNT) return Boolean(mount);
    try { return fs.readdirSync(target).length > 0; } catch { return false; }
  }

  // Nazwa, kolor i rodzaj dysku ze spisu dysków serwera (dyski.json); dysku spoza spisu — nazwa folderu, bez koloru.
  function diskInfo(hostPath, mounts, q = disks()) {
    const list = (Array.isArray(q.dyski) ? q.dyski : []).filter((d) => typeof d?.sciezka === "string" && inside(hostPath, d.sciezka));
    const disk = list.sort((a, b) => b.sciezka.length - a.sciezka.length)[0];
    const mount = mountOf(hostPath.replace(/^\/mnt/, MNT), mounts);
    const color = disk && q.kolory?.[disk.dysk];
    const network = /^(cifs|smb3?|nfs4?)$/.test(mounts.get(mount) || "") || hostPath.startsWith("/mnt/siec/");
    return {
      disk: disk?.zrodlo || (mount && mount !== MNT ? path.basename(mount) : path.basename(hostPath)),
      color: /^#[0-9a-f]{6}$/i.test(color || "") ? color : "",
      kind: network ? "network" : disk?.usb ? "usb" : "disk",
      device: disk?.dysk || mount,
      machine: disk?.siec?.urzadzenie || disk?.siec?.ip || ""
    };
  }

  // Każdy podłączony dysk serwera jest na liście bez dodawania i zostaje na niej po odłączeniu (Darek 28.12.2026: dysk kopii wraca).
  // Udziały sieciowe dodaje się jak dotąd. Zwykły użytkownik widzi dysk dopiero po nadaniu dostępu.
  function addDisks(mounts, q = disks()) {
    const data = stored();
    if (!data) return;                           // uszkodzonego pliku nie nadpisujemy
    const list = folders(), hidden = Array.isArray(data.ukryte) ? data.ukryte : [], added = [];
    for (const [mount, type] of mounts) {
      if (path.dirname(mount) !== MNT || !/^(ext[234]|xfs|btrfs|ntfs3?|fuseblk|exfat|vfat)$/.test(type)) continue;
      const hostPath = toHost(mount);
      if (hostPath === "/mnt/system" || hidden.includes(hostPath) || list.some((f) => inside(f.sciezka, hostPath) || inside(hostPath, f.sciezka))) continue;
      added.push({ id: crypto.randomBytes(6).toString("hex"), sciezka: hostPath, usb: diskInfo(hostPath, mounts, q).kind === "usb" });
    }
    if (added.length && list.length + added.length <= MAX_FOLDERS) save([...list, ...added], hidden);
  }

  // Zamiana (folder z listy + ścieżka w środku) na prawdziwą ścieżkę. Dowiązania rozwijane PRZED sprawdzeniem.
  async function resolve(who, id, rel) {
    const chosen = who && foldersOf(who).find((f) => f.id === id);
    if (!chosen || typeof rel !== "string" || rel.length > 4096 || rel.includes("\0")) throw notFound();
    const found = placeOf(who, chosen, rel);
    if (!found) throw notFound();
    const { folder } = found;
    const mounts = mountPoints();
    let base, target;
    try {
      base = await limited(fs.promises.realpath(folder.sciezka.replace(/^\/mnt/, MNT)));
      if (blocked(base, mounts, who) || (folder.home && base !== folder.home)) throw notFound();   // folder osoby nie może być dowiązaniem
      target = await limited(fs.promises.realpath(path.join(base, path.normalize(`/${found.rel}`))));
    } catch (error) {
      if (error instanceof PlikiError) throw error;
      throw notFound();
    }
    if (!inside(target, base) || blocked(target, mounts, who)) throw notFound();
    return { base, target, mounts, person: folder.person === true };
  }

  // Otwarcie pliku i drugie sprawdzenie na już otwartym uchwycie — podmiana na dowiązanie w międzyczasie nic nie da.
  async function openFile(who, id, rel) {
    const { base, target, mounts } = await resolve(who, id, rel);
    let handle;
    try {
      handle = await limited(fs.promises.open(target, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW));
      const real = fs.readlinkSync(`/proc/self/fd/${handle.fd}`);
      const stat = await limited(handle.stat());
      if (!stat.isFile() || !inside(real, base) || blocked(real, mounts, who)) throw notFound();
      return { handle, stat, real, name: path.basename(target) };
    } catch (error) {
      await handle?.close().catch(() => {});
      if (error instanceof PlikiError) throw error;
      if (error.code === "EACCES") throw new PlikiError(403, "files_denied", "Brak prawa do odczytu tego pliku.");
      throw notFound();
    }
  }

  const fail = (res, error) => {
    if (res.headersSent) return res.destroy();
    if (error instanceof PlikiError) return apiError(res, error.status, error.code, error.message);
    console.error("Pliki:", error.message);
    return apiError(res, 500, "files_error", "Nie udało się odczytać plików.");
  };
  const on = (req, res, next) => (settings().filesEnabled === true ? next()
    : apiError(res, 403, "files_off", "IF-Pliki są wyłączone (Zaplecze → Konfiguracje → IF-Pliki)."));
  // Osoba z prawami w req.kto. PIN administratora nic tu nie daje.
  const requireUser = (req, res, next) => {
    try { req.kto = rights.current(req); } catch (error) { return fail(res, error); }
    if (!req.kto) return apiError(res, 401, "user_logged_out", "Zaloguj się, żeby zobaczyć pliki.");
    if (req.kto.state === "inactive") return apiError(res, 403, "files_inactive", "To konto jest nieaktywne.");
    return req.kto.approved ? next() : apiError(res, 403, "files_not_approved", "To konto czeka na zatwierdzenie przez Admina.");
  };
  const route = (work) => (req, res) => { res.set("Cache-Control", "no-store"); Promise.resolve(work(req, res)).catch((error) => fail(res, error)); };

  // Wysłanie pliku w całości albo w części (przewijanie filmu, wznowione pobieranie).
  async function send(req, res, { handle, stat }) {
    let start = 0, end = stat.size - 1;
    const changed = req.get("if-range") && req.get("if-range") !== res.get("ETag");   // plik się zmienił: cały od początku
    const range = !changed && /^bytes=(\d*)-(\d*)$/.exec(req.get("range") || "");
    if (range && (range[1] || range[2]) && stat.size) {
      start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
      if (start > end) {
        await handle.close();
        return res.status(416).set("Content-Range", `bytes */${stat.size}`).end();
      }
      res.status(206).set("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    }
    res.set("Accept-Ranges", "bytes").set("Content-Length", String(stat.size ? end - start + 1 : 0));
    if (req.method === "HEAD" || !stat.size) { await handle.close(); return res.end(); }
    const stream = handle.createReadStream({ start, end });   // uchwyt zamyka się razem ze strumieniem
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  }

  // Stary polski plik tekstowy (Windows-1250, ISO-8859-2, UTF-16) → UTF-8. Zmienia się tylko to, co widać, nie plik.
  function toUtf8(data) {
    if (data[0] === 0xff && data[1] === 0xfe) return Buffer.from(new TextDecoder("utf-16le").decode(data), "utf8");
    if (data[0] === 0xfe && data[1] === 0xff) return Buffer.from(new TextDecoder("utf-16be").decode(data), "utf8");
    try { new TextDecoder("utf-8", { fatal: true }).decode(data); return data; } catch {}
    let win = 0, iso = 0;
    for (const byte of data) {
      if (byte >= 0x80 && byte <= 0x9f) win += 2;                                    // w ISO-8859-2 nie ma tu liter
      else if (byte === 0xb9 || byte === 0xa5) win += 1;                             // ą Ą w Windows-1250
      else if ([0xb1, 0xb6, 0xbc, 0xa1, 0xa6, 0xac].includes(byte)) iso += 1;         // ą ś ź Ą Ś Ź w ISO-8859-2
    }
    return Buffer.from(new TextDecoder(iso > win ? "iso-8859-2" : "windows-1250").decode(data), "utf8");
  }

  const thumbs = require("./pliki-miniaturki.js")({ limited });
  const viewer = require("./pliki-podglad.js")(app, { settings });

  // Dziennik musi stać przed trasami — widzi każdą operację i jej wynik.
  const log = require("./pliki-dziennik.js")({ configDir, who: loginOf, folderPath: (id, req, rel) => {
    let who = null;
    try { who = rights.current(req); } catch { /* bez praw — sama lista folderów */ }
    const folder = [...(who ? foldersOf(who) : []), ...folders()].find((f) => f.id === id), found = folder && placeOf(who, folder, rel);
    return found ? { base: found.folder.sciezka, rel: found.rel } : null;
  } });
  app.use("/api/pliki", log.watch);
  const edit = require("./pliki-edycja.js")(app, { requireUser, on, route, resolve, openFile, blocked, inside, limited, toUtf8, MNT, usersRoot: rights.rootOf, userRoots: rights.USERS,
    // Czy to folder czyjegoś konta. Gdy spisu kont z Samby jeszcze nie ma, uznajemy że tak — niczego nie odblokowujemy w ciemno.
    hasAccount: (login) => Object.hasOwn(rights.read(), login) || !accounts().length || accounts().includes(login), PlikiError, notFound, shared: (target) => shares.within(target), ruled: (target) => acl.under(toHost(target)) });
  const shares = require("./pliki-udzialy.js")(app, { requireUser, on, route, resolve, inside, toHost, rights, samba, PlikiError });
  require("./pliki-spis.js")(app, { requireUser, on, route, resolve, blocked, inside, foldersOf, peopleOf: othersOf, mountPoints, mountOf, settings, PlikiError,
    chosenRoots: () => [...folders().map((f) => f.sciezka.replace(/^\/mnt/, MNT)), ...rights.USERS] });

  // Zasady dostępu: tylko superadmin. Ścieżka przychodzi jak wszędzie (folder z listy + droga), nigdy wprost z dysku.
  const onlyAdmin = (req) => { if (!req.kto.admin) throw new PlikiError(403, "files_only_admin_rules", "Zasady dostępu ustawia tylko superadmin."); };
  const ruled = async (req, from) => toHost((await resolve(req.kto, String(from.f || ""), String(from.p || ""))).target);
  const people = () => Object.keys(rights.read()).filter((login) => rights.person(login)?.role === "uzytkownik").sort();
  const rulesFor = (target) => {
    const all = acl.read(), list = (at) => Object.entries(all[at] || {}).map(([who, rule]) => ({ who, rule, path: at }));
    const above = [];
    for (let at = path.posix.dirname(target); at.length > 1; at = path.posix.dirname(at)) if (Object.hasOwn(all, at)) above.push(...list(at));
    return { path: target, rules: list(target), above, people: people() };
  };
  app.get("/api/pliki/zasady", requireUser, on, route(async (req, res) => {
    onlyAdmin(req);
    res.json(rulesFor(await ruled(req, req.query)));
  }));
  app.post("/api/pliki/zasady", requireUser, on, route(async (req, res) => {
    onlyAdmin(req);
    const target = await ruled(req, req.body), who = String(req.body.who || ""), rule = String(req.body.rule || "");
    if (!["", "allow", "deny"].includes(rule) || !(who === "*" || people().includes(who) || (!rule && acl.read()[target]?.[who]))) throw new PlikiError(400, "files_bad_rule", "Wybierz osobę i rodzaj zasady.");
    acl.set(target, who, rule);
    res.json(rulesFor(target));
  }));

  // Aktywność: superadmin widzi wszystko, pozostali tylko siebie. „csv=1” to ten sam wynik jako plik do arkusza.
  app.get("/api/pliki/aktywnosc", requireUser, on, route(async (req, res) => {
    const q = (name) => String(req.query[name] || "").slice(0, 300);
    const mine = log.all().filter((e) => req.kto.admin || e.kto === req.kto.login);
    const text = q("q").toLocaleLowerCase("pl"), from = q("od"), to = q("do");
    const found = mine.filter((e) => (!q("kto") || e.kto === q("kto")) && (!q("akcja") || e.akcja === q("akcja"))
      && (!from || e.czas.slice(0, 10) >= from) && (!to || e.czas.slice(0, 10) <= to)
      && (!text || `${e.plik} ${e.cel || ""}`.toLocaleLowerCase("pl").includes(text)));
    if (req.query.csv !== "1") {
      return res.json({ items: found.slice(0, 300), total: found.length, people: [...new Set(mine.map((e) => e.kto).filter(Boolean))].sort(), actions: [...new Set(mine.map((e) => e.akcja))].sort() });
    }
    // Komórka zaczynająca się od = + - @ byłaby w arkuszu formułą.
    const cell = (v) => `"${String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
    const rows = [["czas", "kto", "co", "plik", "cel", "wynik", "kod", "adres"], ...found.map((e) => [e.czas, e.kto, e.akcja, e.plik, e.cel, e.wynik, e.kod, e.adres])];
    res.attachment("if-pliki-aktywnosc.csv").type("text/csv; charset=utf-8").send(`\ufeff${rows.map((r) => r.map(cell).join(";")).join("\r\n")}\r\n`);
  }));

  app.get("/api/pliki/dziennik", requirePin, route(async (req, res) => {
    res.json({ items: log.list(String(req.query.filtr || "")).slice(0, 200) });
  }));

  // Podpis „Folderów użytkowników”: dyski, na których są foldery osób. Kolor dysku tylko wtedy, gdy dysk jest jeden.
  function usersPlace(folder, who, mounts, q) {
    const roots = [...new Set(othersOf(who).map((p) => rights.rootOf(p.home)))];
    const disks = roots.map((root) => diskInfo(toHost(path.dirname(root)), mounts, q));
    return { id: folder.id, name: "pliki", path: roots.map(toHost).join(", "), disk: disks.map((d) => d.disk).join(", "),
      color: disks.length === 1 ? disks[0].color : "", kind: disks.length === 1 ? disks[0].kind : "disk",
      own: false, users: true, connected: roots.some((root) => mountOf(root, mounts)) };
  }

  app.get("/api/pliki", requireUser, on, route(async (req, res) => {
    const mounts = mountPoints(), q = disks(), who = req.kto, home = rights.ensureHome(who, mounts);
    addDisks(mounts, q);
    const list = foldersOf(who).filter((f) => (!f.own || home) && (who.admin || f.users || !acl.denied(who.login, f.sciezka))).map((f) => (f.users ? usersPlace(f, who, mounts, q) : { id: f.id, name: path.basename(f.sciezka), path: f.sciezka,
      ...diskInfo(f.own ? path.posix.join(f.sciezka, "../..") : f.sciezka, mounts, q),   // podpis: dysk, nie „pliki”
      own: f.own === true, users: false, whole: f.caly === true, ...(f.usb && !plugged(f.sciezka, mounts) ? { kind: "usb" } : {}), connected: plugged(f.sciezka, mounts) }));
    res.json({ login: who.login, admin: who.admin, folders: list, thumbs: thumbs.ready, order: orders()[who.login] || [] });
  }));

  // Własna kolejność dysków w menu — każda osoba ma swoją, na każdym urządzeniu (Darek 29.12.2026).
  const ORDER_FILE = path.join(configDir, "pliki-kolejnosc.json");
  function orders() {
    try {
      const data = JSON.parse(fs.readFileSync(ORDER_FILE, "utf8"));
      return data && typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch { return {}; }
  }
  app.put("/api/pliki/kolejnosc", requireUser, on, route(async (req, res) => {
    const order = [...new Set((Array.isArray(req.body?.order) ? req.body.order : []).filter((id) => /^[0-9a-f]{12}$/.test(id)))].slice(0, 500);
    const tmp = `${ORDER_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ ...orders(), [req.kto.login]: order }, null, 2), "utf8");
    fs.renameSync(tmp, ORDER_FILE);
    res.json({ ok: true });
  }));

  app.get("/api/pliki/lista", requireUser, on, route(async (req, res) => {
    const id = String(req.query.f || ""), rel = String(req.query.p || "");
    if (path.posix.normalize(`/${rel}`) === "/" && foldersOf(req.kto).some((f) => f.id === id && f.users)) {
      const people = await limited(Promise.all(othersOf(req.kto).map(async (p) => {
        const s = await fs.promises.lstat(p.home).catch(() => null), share = s?.isDirectory() ? shares.kind(req.kto, p.home) : "";
        return s?.isDirectory() ? { name: p.login, dir: true, ...(share ? { share } : {}), size: null, time: Math.round(s.mtimeMs) } : null;
      })));
      return res.json({ items: people.filter(Boolean), more: 0, sharing: true, writable: false });
    }
    const { target, mounts } = await resolve(req.kto, id, rel);
    let entries;
    try { entries = await limited(fs.promises.readdir(target, { withFileTypes: true })); } catch (error) {
      if (error instanceof PlikiError) throw error;
      if (error.code === "EACCES") throw new PlikiError(403, "files_denied", "Brak prawa do odczytu tego folderu.");
      throw notFound();
    }
    // Dowiązań nie pokazujemy: prowadzą zwykle poza wybrany folder.
    const shown = entries.filter((e) => (e.isDirectory() || e.isFile()) && !blocked(path.join(target, e.name), mounts, req.kto));
    shown.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, "pl", { numeric: true, sensitivity: "base" }));
    const items = [];
    const part = shown.slice(0, MAX_ITEMS);
    await limited((async () => {
      for (let i = 0; i < part.length; i += 64) {
        items.push(...await Promise.all(part.slice(i, i + 64).map(async (e) => {
          const s = await fs.promises.lstat(path.join(target, e.name)).catch(() => null);
          const share = e.isDirectory() ? shares.kind(req.kto, path.join(target, e.name)) : "";
          return { name: e.name, dir: e.isDirectory(), ...(share ? { share } : {}), size: e.isFile() && s ? s.size : null, time: s ? Math.round(s.mtimeMs) : null };
        })));
      }
    })());
    res.json({ items, more: shown.length - part.length, sharing: shares.may(req.kto, target), writable: edit.canWrite(req.kto, target) });
  }));

  app.get("/api/pliki/pobierz", requireUser, on, route(async (req, res) => {
    const file = await openFile(req.kto, String(req.query.f || ""), String(req.query.p || ""));
    res.attachment(file.name);
    res.set("Content-Type", "application/octet-stream").set("X-Content-Type-Options", "nosniff").set("Content-Security-Policy", "sandbox");
    await send(req, res, file);
  }));

  app.get("/api/pliki/miniaturka", requireUser, on, route(async (req, res) => {
    const file = await openFile(req.kto, String(req.query.f || ""), String(req.query.p || "")), kind = ext(file.name), type = THUMB_TYPES[kind];
    // .stl idzie tędy, a nie przez „pobierz”, żeby rysowanie miniaturek nie zapisywało w dzienniku pobrań.
    if (kind === "stl" && file.stat.size <= STL_MAX) {
      res.set("Content-Type", "application/octet-stream").set("X-Content-Type-Options", "nosniff").set("Content-Security-Policy", "sandbox")
        .set("Cache-Control", "private, no-cache").set("Vary", "Cookie");
      return send(req, res, file);
    }
    const whole = Boolean(type) && file.stat.size <= THUMB_MAX;
    // SVG może mieć w sobie skrypt: „sandbox” nie pozwala mu ruszyć nawet po otwarciu tego adresu wprost.
    res.set("X-Content-Type-Options", "nosniff").set("Cross-Origin-Resource-Policy", "same-origin")
      .set("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:");
    if (thumbs.can(kind, file.stat.size) && !(whole && file.stat.size <= THUMB_AS_IS)) {
      let data = null;
      try { data = await thumbs.get({ handle: file.handle, stat: file.stat, real: file.real, ext: kind, wanted: () => !res.destroyed }); } catch (error) {
        await file.handle.close().catch(() => {});
        throw error instanceof PlikiError ? error : notFound();
      }
      if (data) {
        await file.handle.close();
        return res.set("Content-Type", "image/webp").set("Cache-Control", "private, max-age=86400").set("Vary", "Cookie").send(data);
      }
    }
    if (!whole || res.destroyed) {
      await file.handle.close();
      throw notFound();
    }
    res.set("Content-Type", type).set("Cache-Control", "private, max-age=86400").set("Vary", "Cookie");
    await send(req, res, file);
  }));

  app.post("/api/pliki/otworz", requireUser, on, route(async (req, res) => {
    const folder = String(req.body?.f || ""), rel = String(req.body?.p || "");
    if (!viewer.ready()) throw new PlikiError(409, "files_no_viewer", "Na serwerze brakuje programu podglądu.");
    const file = await openFile(req.kto, folder, rel);
    await file.handle.close();
    const now = Date.now(), mark = etag(file.stat);
    for (const [key, ticket] of tickets) if (ticket.until < now) tickets.delete(key);
    while (tickets.size >= 500) tickets.delete(tickets.keys().next().value);
    const media = /^(video|audio)\//.exec(MEDIA_TYPES[ext(file.name)] || "")?.[1] || "";
    // Ten sam, niezmieniony plik dostaje ten sam adres, więc przeglądarka nie musi go pobierać od nowa.
    const same = [...tickets].find(([, t]) => t.login === req.kto.login && t.folder === folder && t.rel === rel && t.mark === mark)?.[0];
    const number = same || crypto.randomBytes(24).toString("hex");
    tickets.delete(number);                   // ostatnio otwierany trafia na koniec kolejki
    tickets.set(number, { login: req.kto.login, folder, rel, mark, until: now + (media ? MEDIA_TICKET_MS : TICKET_MS) });
    const known = VIEW_AS[ext(file.name)];
    res.json({ path: `/pliki-podglad/${number}/${encodeURIComponent(known ? `${file.name}.${known}` : file.name)}`, media });
  }));

  // Plik dla File Viewera. To jedyny adres strony z zezwoleniem dla obcego adresu (CORS): podgląd działa w zamkniętej ramce, która jest dla przeglądarki obcym adresem.
  // Bez logowania, bo pilnuje go losowy numer (192 bity); prawa osoby, która go dostała, są sprawdzane jeszcze raz. Otwarty wprost w przeglądarce niczego nie uruchomi (sandbox, pobieranie).
  app.all("/pliki-podglad/:number/:name", route(async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*").set("Access-Control-Allow-Headers", "Range").set("Cross-Origin-Resource-Policy", "cross-origin")
      .set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges").set("X-Content-Type-Options", "nosniff")
      .set("Content-Security-Policy", "sandbox; default-src 'none'").set("Referrer-Policy", "no-referrer");
    if (req.method === "OPTIONS") return res.status(204).end();
    const ticket = tickets.get(String(req.params.number));
    if (!["GET", "HEAD"].includes(req.method) || !ticket || ticket.until < Date.now() || settings().filesEnabled !== true) throw notFound();
    const file = await openFile(rights.person(ticket.login), ticket.folder, ticket.rel);
    const type = ext(file.name);
    res.attachment(file.name);
    // Przeglądarka może trzymać kopię, ale przed każdym użyciem pyta (prawa są wtedy sprawdzane wyżej) i dostaje „bez zmian”.
    res.set("Cache-Control", "private, no-cache").set("ETag", etag(file.stat));
    if (req.get("if-none-match") === etag(file.stat)) { await file.handle.close(); return res.status(304).end(); }
    if (TEXT_EXT.has(type) && file.stat.size <= TEXT_MAX) {
      let data;
      try { data = await limited(file.handle.readFile()); } finally { await file.handle.close().catch(() => {}); }
      return res.type("text/plain; charset=utf-8").send(toUtf8(data));
    }
    res.set("Content-Type", MEDIA_TYPES[type] || "application/octet-stream");
    await send(req, res, file);
  }));

  // ─── Zaplecze → Moduły → Pliki: wybór folderów ───
  app.get("/api/pliki/wybor", requirePin, route(async (req, res) => {
    const mounts = mountPoints(), q = disks();
    addDisks(mounts, q);
    const chosen = folders().map((f) => ({ id: f.id, path: f.sciezka, whole: f.caly === true, ...diskInfo(f.sciezka, mounts, q), connected: plugged(f.sciezka, mounts) }));
    const at = String(req.query.p || "");
    if (!at) {
      // Foldery osób i folder z zapisem są podpięte osobno, więc wyglądają jak dyski. Tych, których nie wolno wybrać, nie pokazujemy.
      const disks = [...mounts.keys()].filter((m) => !blocked(m, mounts)).map((m) => ({ path: toHost(m), ...diskInfo(toHost(m), mounts, q) })).sort((a, b) => a.path.localeCompare(b.path));
      return res.json({ chosen, disks });
    }
    const target = await checkFolder(at, mounts);
    const entries = await limited(fs.promises.readdir(target, { withFileTypes: true })).catch((error) => { throw error instanceof PlikiError ? error : notFound(); });
    const dirs = entries.filter((e) => e.isDirectory() && !blocked(path.join(target, e.name), mounts)).map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, "pl", { numeric: true, sensitivity: "base" })).slice(0, 1000);
    res.json({ chosen, path: toHost(target), dirs });
  }));

  async function checkFolder(hostPath, mounts = mountPoints()) {
    if (!hostPath.startsWith("/mnt/") || hostPath.length > 4096 || hostPath.includes("\0")) throw notFound();
    let target, stat;
    try {
      target = await limited(fs.promises.realpath(path.normalize(hostPath).replace(/^\/mnt/, MNT)));
      stat = await limited(fs.promises.stat(target));
    } catch (error) { throw error instanceof PlikiError ? error : notFound(); }
    if (!inside(target, MNT) || !stat.isDirectory() || blocked(target, mounts)) throw notFound();
    return target;
  }

  app.post("/api/pliki/wybor", requirePin, route(async (req, res) => {
    const list = folders();
    if (req.body?.remove) {
      const gone = list.find((f) => f.id === req.body.remove), hidden = stored()?.ukryte || [];
      const disk = gone && path.posix.dirname(gone.sciezka) === "/mnt" && !hidden.includes(gone.sciezka);
      save(list.filter((f) => f.id !== req.body.remove), disk ? [...hidden, gone.sciezka] : hidden);
      return res.json({ ok: true });
    }
    if (req.body?.whole) {                       // udział sieciowy: cały dysk albo sam udział
      save(list.map((f) => (f.id === req.body.whole ? { ...f, caly: req.body.value === true } : f)));
      return res.json({ ok: true });
    }
    const hostPath = toHost(await checkFolder(String(req.body?.add || "")));
    if (list.some((f) => f.sciezka === hostPath)) throw new PlikiError(409, "files_already", "Ten folder już jest na liście.");
    // Bez dubli (Darek 28.12.2026): folder z dodanego folderu nie wchodzi drugi raz, a nadrzędny zastępuje te ze środka.
    if (list.some((f) => inside(hostPath, f.sciezka))) throw new PlikiError(409, "files_inside", "Ten folder jest już w dodanym folderze.");
    const rest = list.filter((f) => !inside(f.sciezka, hostPath));
    if (rest.length >= MAX_FOLDERS) throw new PlikiError(409, "files_too_many", "Lista folderów jest pełna.");
    save([...rest, { id: crypto.randomBytes(6).toString("hex"), sciezka: hostPath }], (stored()?.ukryte || []).filter((p) => p !== hostPath));
    res.json({ ok: true });
  }));
  // ─── Zaplecze → Użytkownicy: zatwierdzanie kont, rola, dysk i dostęp do folderów z listy ───
  app.get("/api/pliki/uzytkownicy", requirePin, route(async (req, res) => {
    const users = rights.read(), mounts = mountPoints(), q = disks(), me = rights.current(req), first = !rights.admins(users).length, names = [...new Set([...accounts(), ...Object.keys(users)])].filter((login) => rights.validLogin(login) && login !== shares.HOME).sort();
    if (!first && !me?.admin) throw new PlikiError(403, "files_only_admin", "Listę użytkowników widzi tylko zalogowany Admin.");
    // Świeży serwer: kont Samby nikt jeszcze nie odczytał, więc zlecamy to tutaj, a strona czeka (Darek 29.12.2026).
    const reading = !samba.scan().checkedAt;
    if (reading) samba.rescan();
    res.json({ first, reading,
      disks: await Promise.all(rights.USERS.map(async (root) => {
        const disk = path.dirname(root), connected = mounts.has(disk), space = connected ? await limited(fs.promises.statfs(root)).catch(() => null) : null;
        return { place: toHost(root), name: diskInfo(toHost(disk), mounts, q).disk, connected, free: space ? space.bavail * space.bsize : null };
      })),
      folders: folders().map((f) => ({ id: f.id, path: f.sciezka })),
      users: names.map((login) => { const who = rights.person(login); return { login, ...profile(login), me: me?.login === login, state: who.state, admin: who.role === "superadmin", place: who.place, access: who.access, account: accounts().includes(login) }; }) });
  }));

  // Zmienia tylko zalogowany superadmin z PIN-em administratora. Dopóki nie ma żadnego superadmina, wystarczy PIN (pierwsze ustawienie).
  app.post("/api/pliki/uzytkownicy", requirePin, route(async (req, res) => {
    const users = rights.read(), login = String(req.body?.login || ""), admins = rights.admins(users);
    if (admins.length && !rights.current(req)?.admin) throw new PlikiError(403, "files_only_admin", "Uprawnienia zmienia tylko zalogowany Admin.");
    if (!rights.validLogin(login) || login === shares.HOME || !(accounts().includes(login) || Object.hasOwn(users, login))) throw new PlikiError(404, "files_no_user", "Nie ma takiego konta.");
    const admin = req.body.admin === true, active = req.body.active !== false, known = folders().map((f) => f.id);
    if (!(admin && active) && (!admins.length || (admins.length === 1 && admins[0] === login))) throw new PlikiError(409, "files_last_admin", "Musi zostać co najmniej jeden Admin.");
    const access = (Array.isArray(req.body.access) ? req.body.access : []).filter((id) => known.includes(id));
    const before = rights.person(login), place = String(req.body.place || ""), mounts = mountPoints();
    const root = rights.USERS.find((r) => toHost(r) === place);
    // Wyłączyć konto można także wtedy, gdy jego dysk jest odłączony.
    const off = !active && before.state !== "waiting" && before.place === place;
    if (!off && (!root || !mounts.has(path.dirname(root)))) throw new PlikiError(409, "files_no_place", "Wybierz podłączony dysk na folder użytkownika.");
    if (before.place !== place && rights.homeUsed(before)) throw new PlikiError(409, "files_place_used", "W obecnym folderze użytkownika są pliki. Najpierw trzeba je przenieść.");
    if (!off && !rights.ensureHome({ login, home: path.join(root, login) }, mounts)) throw new PlikiError(500, "files_home_failed", "Nie udało się założyć folderu na tym dysku.");
    rights.write({ ...users, [login]: { rola: admin ? "superadmin" : "uzytkownik", miejsce: place, dostep: [...new Set(access)], aktywny: active } });
    console.log(`IF-Pliki: uprawnienia ${login}: ${admin ? "superadmin" : `użytkownik, folderów: ${access.length}`}${active ? "" : ", nieaktywny"}`);
    shares.refresh();                         // superadmini mają dostęp do udziałów, więc lista osób może się zmienić
    res.json({ ok: true });
  }));

  // Konto założone od nowa pod dawną nazwą zaczyna bez praw.
  function newAccount(login) {
    const { [login]: old, ...rest } = rights.read();
    if (old) rights.write(rest);
  }
  // Stan konta do sesji użytkownika (konto.js): rola, aktywny, folder na dysku.
  function status(login) {
    const who = rights.person(login);
    return { admin: who.admin, state: who.state, place: who.place ? `${who.place}/${login}` : "", first: !rights.admins(rights.read()).length };
  }
  // Czy dyski i udziały ze spisu są naprawdę podłączone: { <id>: "ok" | "missing" | "offline" (urządzenie nie odpowiada) }.
  // Po odłączonym dysku zostaje pusty folder na dysku systemowym, dlatego liczy się punkt montowania.
  async function diskHealth(list) {
    if (!fs.existsSync(MNT)) return {};
    const mounts = mountPoints();
    return Object.fromEntries(await Promise.all(list.filter((d) => d.path.startsWith("/mnt/")).map(async (d) => {
      const target = d.path.replace(/^\/mnt/, MNT);
      if (d.net ? !mounts.has(target) : !mountOf(target, mounts)) return [d.id, "missing"];
      if (!d.net) return [d.id, "ok"];
      // Osobny program z limitem czasu: wyłączone urządzenie nie blokuje strony.
      return new Promise((done) => execFile("timeout", ["4", "ls", target], { timeout: 6000, maxBuffer: 8 * 1024 * 1024 }, (error) => done([d.id, error ? "offline" : "ok"])));
    })));
  }
  // Czy z tego dysku korzysta IF-Pliki (wybrany folder albo foldery osób).
  const usesDisk = (disk) => folders().some((f) => inside(f.sciezka, disk)) || Object.keys(rights.read()).some((login) => { const { place } = rights.person(login); return place && inside(place, disk); });
  // Udziały sieciowe włączane i wyłączane przełącznikiem (server.js): cały udział na liście albo nic z niego.
  const isShown = (hostPath) => folders().some((f) => f.sciezka === hostPath);
  function showFolder(hostPath) {
    const list = folders();
    if (isShown(hostPath) || !hostPath.startsWith("/mnt/")) return;
    if (list.length >= MAX_FOLDERS) throw new PlikiError(409, "files_too_many", "Lista folderów jest pełna.");
    save([...list, { id: crypto.randomBytes(6).toString("hex"), sciezka: hostPath }]);
  }
  const hideFolder = (hostPath) => save(folders().filter((f) => !inside(f.sciezka, hostPath)));
  // Konto jedynego aktywnego Admina: nie wolno go usunąć (Darek 27.12.2026).
  const lastAdmin = (login) => { const admins = rights.admins(rights.read()); return admins.length === 1 && admins[0] === login; };
  return { notifications: log.notifications, newAccount, status, diskHealth, usesDisk, isShown, showFolder, hideFolder, lastAdmin };
};
