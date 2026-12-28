// pliki-edycja.js — moduł „Pliki”: edycja plików TEKSTOWYCH (Darek 25.12.2026).
// Zapis jest możliwy w dwóch miejscach z compose: PLIKI_EDYCJA (np. /mnt/data/proba-edycji, tylko superadmin) i PLIKI_UZYTKOWNICY
// (każdy w swoim folderze <login>, superadmin we wszystkich). Reszta dysków jest podpięta do kontenera z „ro”, więc drugiej drogi nie ma.
// Kopiować można z każdego folderu, który osoba widzi (pliki-prawa.js).
// Przed każdym zapisem poprzednia treść trafia do <folder z zapisem>/.if-wersje/ (ostatnie 20 na plik). Usunięte rzeczy idą do kosza (pliki-kosz.js).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const EDIT_MAX = 2 * 1024 * 1024;
const VERSIONS = 20;
const COPY_MAX = 500 * 1024 * 1024;            // jedno kopiowanie: tyle danych i pozycji najwyżej
const COPY_ITEMS = 2000;
const DISK_LEFT = 1024 * 1024 * 1024;         // tyle miejsca na dysku zostaje zawsze wolne
const VERSIONS_DIR = ".if-wersje";
const { O_RDONLY, O_DIRECTORY, O_NOFOLLOW, O_NONBLOCK, O_WRONLY, O_CREAT, O_EXCL } = fs.constants;

const hash = (data) => crypto.createHash("sha256").update(data).digest("hex");

// ─── Treść ↔ bajty. Kodowanie i końce linii pliku zostają takie, jakie były. ───
const TABLES = {};
function table(encoding) {
  if (!TABLES[encoding]) {
    const letters = new TextDecoder(encoding).decode(Uint8Array.from({ length: 256 }, (_, i) => i));
    TABLES[encoding] = new Map([...letters].map((letter, i) => [letter, i]));
  }
  return TABLES[encoding];
}

function encode(text, { encoding, bom, crlf }) {
  const full = crlf ? text.replace(/\r?\n/g, "\r\n") : text;
  if (encoding === "utf-8") return Buffer.concat([bom ? Buffer.from([0xef, 0xbb, 0xbf]) : Buffer.alloc(0), Buffer.from(full, "utf8")]);
  const map = table(encoding), out = [];
  for (const letter of full) {
    if (!map.has(letter)) return null;
    out.push(map.get(letter));
  }
  return Buffer.from(out);
}

// null = to nie jest tekst. exact = odkodowanie i zakodowanie daje dokładnie ten sam plik; tylko taki wolno zapisać.
function decode(data, guess) {
  const wide = (data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff);
  if (wide) return { text: guess(data).toString("utf8"), exact: false, encoding: "utf-16", bom: true, crlf: false };
  if (data.includes(0)) return null;
  let encoding = "utf-8", text;
  const bom = data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(data); } catch {
    const shown = guess(data).toString("utf8");
    encoding = ["windows-1250", "iso-8859-2"].find((name) => new TextDecoder(name).decode(data) === shown);
    text = shown;
  }
  const lines = (text.match(/\n/g) || []).length, crlf = lines > 0 && (text.match(/\r\n/g) || []).length === lines && !/\r(?!\n)/.test(text);
  if (crlf) text = text.replace(/\r\n/g, "\n");
  const form = { encoding, bom, crlf };
  return { text, ...form, exact: Boolean(encoding) && Boolean(encode(text, form)?.equals(data)) };
}

module.exports = function registerEdycja(app, { requireUser, on, route, resolve, openFile, blocked, inside, limited, toUtf8, MNT, usersRoot, userRoots, hasAccount, PlikiError, notFound, ruled, shared }) {
  const setting = String(process.env.PLIKI_EDYCJA || "");
  const ROOT = setting.startsWith("/mnt/") && path.normalize(setting) === setting && !setting.endsWith("/") ? setting.replace(/^\/mnt/, MNT) : "";
  // Całe dyski, na których zmienia superadmin (Darek 27.12.2026; ustalenie z 25.12: superadmin ma wszystko).
  // Wpis „/mnt/siec/*” = każdy udział w tym folderze jest osobnym dyskiem, także dodany później (Darek 28.12.2026).
  const listed = String(process.env.PLIKI_ZAPIS_ADMIN || "").split(",").map((s) => s.trim())
    .filter((s) => s.startsWith("/mnt/") && path.normalize(s) === s && !s.endsWith("/")).map((s) => s.replace(/^\/mnt/, MNT));
  const DISKS = listed.filter((s) => !s.endsWith("/*")), GROUPS = listed.filter((s) => s.endsWith("/*")).map((s) => s.slice(0, -2));
  const diskOf = (target) => {
    const group = GROUPS.find((g) => target.startsWith(`${g}/`));
    return group ? path.join(group, path.relative(group, target).split(path.sep)[0]) : DISKS.find((d) => inside(target, d)) || "";
  };
  // Folder z zapisem, w którym leży target: próbny, <login> w folderach użytkowników albo cały dysk. Pusto = tylko do czytania.
  function rootOf(target) {
    if (ROOT && inside(target, ROOT)) return ROOT;
    const users = usersRoot(target), disk = diskOf(target);
    if (!users) return disk;
    // Samo „pliki” i foldery bez konta należą do dysku: superadmin może je sprzątnąć. Folder konta jest osobnym miejscem.
    if (target === users) return disk;
    const login = path.relative(users, target).split(path.sep)[0];
    return disk && !hasAccount(login) ? disk : path.join(users, login);
  }
  const canWrite = (who, target) => Boolean(who && rootOf(target)) && (who.admin || Boolean(who.home && inside(target, who.home)));
  // Udział Samby pamięta ścieżkę: po zmianie nazwy albo miejsca przestałby działać.
  const fixed = () => new PlikiError(409, "files_fixed", "Tego folderu potrzebuje program (folder konta, „pliki” albo cały dysk). Nie da się go przenieść, przemianować ani usunąć.");
  const notShared = (target) => {
    if (usersRoot(target) === target) throw fixed();
    if (shared(target)) throw new PlikiError(409, "files_shared", "Ten folder jest udostępniony. Najpierw przestań go udostępniać.");
    if (ruled(target)) throw new PlikiError(409, "files_has_rules", "To ma zasady dostępu. Najpierw je usuń, potem przenieś, przemianuj albo usuń.");
    // Kopie zapasowe są niewidoczne, więc nie mogą znikać razem z folderem, w którym leżą.
    if (fs.existsSync(path.join(target, "IF-kopie"))) throw new PlikiError(409, "files_has_backup", "W tym folderze są kopie zapasowe. Nie da się go przenieść, przemianować ani usunąć.");
  };
  const readOnly = () => new PlikiError(403, "files_readonly", "Ten folder jest tylko do czytania.");

  // Jeden zapis naraz: dwa okna nie wejdą sobie w środek pracy.
  let last = Promise.resolve();
  const inTurn = (work) => { const next = last.then(work, work); last = next.catch(() => {}); return next; };

  function checkName(name) {
    const ok = typeof name === "string" && name === name.trim() && name.length > 0 && Buffer.byteLength(name) <= 200
      && !/[\u0000-\u001f\u007f<>:"/\\|?*]/.test(name) && !name.startsWith(".") && !name.endsWith(".") && !["IF-kopie", "lost+found"].includes(name);
    if (!ok) throw new PlikiError(400, "files_bad_name", "Tej nazwy nie da się użyć.");
    return name;
  }

  // Folder otwarty raz; dalsze kroki idą przez jego uchwyt, więc podmiana folderu na dowiązanie w międzyczasie nic nie da.
  async function withDir(who, target, work) {
    const dir = await limited(fs.promises.open(target, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)).catch((error) => { throw error instanceof PlikiError ? error : notFound(); });
    try {
      const real = fs.readlinkSync(`/proc/self/fd/${dir.fd}`);
      if (!canWrite(who, real)) throw readOnly();
      return await work({ at: (name) => `/proc/self/fd/${dir.fd}/${name}`, stat: await dir.stat(), real, sync: () => dir.sync().catch(() => {}) });
    } finally { await dir.close(); }
  }

  async function read(file) {
    let handle;
    try {
      handle = await limited(fs.promises.open(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK));
      const stat = await handle.stat();
      if (!stat.isFile()) throw notFound();
      if (stat.size > EDIT_MAX) throw new PlikiError(413, "files_too_big", "Ten plik jest za duży do edycji (najwyżej 2 MB).");
      return { data: await limited(handle.readFile()), stat };
    } catch (error) {
      if (error instanceof PlikiError) throw error;
      if (error.code === "EACCES") throw new PlikiError(403, "files_denied", "Brak prawa do odczytu tego pliku.");
      throw notFound();
    } finally { await handle?.close().catch(() => {}); }
  }

  // Nowy plik należy do właściciela folderu (strona działa jako root), żeby dało się go zmieniać też przez Sambę.
  async function create(file, data, owner, mode) {
    const handle = await fs.promises.open(file, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600);
    try {
      await handle.writeFile(data);
      await handle.chown(owner.uid, owner.gid);
      await handle.chmod(mode);
      await handle.sync();
    } catch (error) {
      await fs.promises.unlink(file).catch(() => {});
      throw error;
    } finally { await handle.close(); }
  }

  const versionsOf = (real, name) => path.join(rootOf(real), VERSIONS_DIR, path.relative(rootOf(real), real), name);
  async function versionList(real, name) {
    const names = await fs.promises.readdir(versionsOf(real, name)).catch(() => []);
    const out = [];
    for (const id of names.filter((n) => /^\d{13}$/.test(n)).sort().reverse()) {
      const stat = await fs.promises.lstat(path.join(versionsOf(real, name), id)).catch(() => null);
      if (stat?.isFile()) out.push({ id, time: Number(id), size: stat.size });
    }
    return out;
  }
  async function keepVersion(real, name, data) {
    const dir = versionsOf(real, name);
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    if (!inside(await fs.promises.realpath(dir), rootOf(real))) throw readOnly();
    let id = Date.now();
    while (fs.existsSync(path.join(dir, String(id)))) id += 1;
    await fs.promises.writeFile(path.join(dir, String(id)), data, { flag: "wx", mode: 0o600, flush: true });
    for (const old of (await versionList(real, name)).slice(VERSIONS)) await fs.promises.unlink(path.join(dir, old.id));
  }

  // Historia idzie za plikiem albo folderem. Gdyby pod nową nazwą była historia dawnego pliku, obie zostają razem.
  async function moveVersions(from, to) {
    const entries = await fs.promises.readdir(from, { withFileTypes: true }).catch(() => null);
    if (!entries) return;
    await fs.promises.mkdir(to, { recursive: true, mode: 0o700 });
    for (const entry of entries) {
      if (entry.isDirectory()) { await moveVersions(path.join(from, entry.name), path.join(to, entry.name)); continue; }
      let id = entry.name;
      while (fs.existsSync(path.join(to, id))) id = String(Number(id) + 1);
      await fs.promises.rename(path.join(from, entry.name), path.join(to, id));
    }
    await fs.promises.rmdir(from).catch(() => {});
  }

  // Przeniesienie albo zmiana nazwy. Istniejącej pozycji nigdy nie zastępuje.
  async function moveItem(from, name, to, next, versions = true) {
    const stat = await fs.promises.lstat(from.at(name)).catch(() => { throw notFound(); });
    if (stat.isFile()) {
      await fs.promises.link(from.at(name), to.at(next));        // link nie nadpisze istniejącego pliku, rename by nadpisał
      await fs.promises.unlink(from.at(name));
    } else if (stat.isDirectory()) {
      if (await fs.promises.lstat(to.at(next)).catch(() => null)) throw new PlikiError(409, "files_exists", "Taka nazwa już jest w tym folderze.");
      await fs.promises.rename(from.at(name), to.at(next));
    } else throw notFound();
    await from.sync();
    await to.sync();
    if (versions) await moveVersions(versionsOf(from.real, name), versionsOf(to.real, next));
  }

  // Spis tego, co ma się skopiować. Dowiązania i rzeczy ukryte pomijamy, tak jak na liście.
  async function plan(who, folder, rel, root) {
    const list = [];
    let size = 0;
    const walk = async (at, to) => {
      const { target, mounts } = await resolve(who, folder, at);
      const stat = await limited(fs.promises.lstat(target));
      if (!stat.isFile() && !stat.isDirectory()) return;
      size += stat.isFile() ? stat.size : 0;
      list.push({ at, to, dir: stat.isDirectory() });
      if (list.length > COPY_ITEMS || size > COPY_MAX) throw new PlikiError(413, "files_copy_too_big", "Za dużo naraz: najwyżej 500 MB i 2000 pozycji.");
      if (!stat.isDirectory()) return;
      for (const entry of await limited(fs.promises.readdir(target, { withFileTypes: true }))) {
        if ((entry.isDirectory() || entry.isFile()) && !blocked(path.join(target, entry.name), mounts, who)) await walk(`${at}/${entry.name}`, `${to}/${entry.name}`);
      }
    };
    await walk(rel, "");
    const disk = await fs.promises.statfs(root);
    if (disk.bavail * disk.bsize - size < DISK_LEFT) throw new PlikiError(507, "files_no_space", "Na dysku brakuje miejsca. Nic nie zapisano.");
    return list;
  }

  async function copyFile(who, folder, rel, file, owner) {
    const { handle: source, stat } = await openFile(who, folder, rel);
    let out;
    try {
      out = await fs.promises.open(file, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600);
      const buffer = Buffer.allocUnsafe(1024 * 1024);
      let total = 0;
      for (;;) {
        const { bytesRead } = await limited(source.read(buffer, 0, buffer.length, null));
        if (!bytesRead) break;
        if ((total += bytesRead) > COPY_MAX) throw new PlikiError(413, "files_copy_too_big", "Za dużo naraz: najwyżej 500 MB i 2000 pozycji.");
        await out.writeFile(buffer.subarray(0, bytesRead));
      }
      await out.chown(owner.uid, owner.gid);
      await out.chmod(0o664);
      await out.utimes(stat.atime, stat.mtime);
      await out.sync();
    } finally { await source.close().catch(() => {}); await out?.close(); }
  }

  // Wolna nazwa: „printer.cfg”, a gdy zajęta — „printer (2).cfg”.
  async function freeName(d, name, isDir) {
    const end = isDir ? "" : path.extname(name), start = end ? name.slice(0, -end.length) : name;
    for (let i = 1; i < 1000; i += 1) {
      const next = i === 1 ? name : `${start} (${i})${end}`;
      if (!(await fs.promises.lstat(d.at(next)).catch(() => null))) return next;
    }
    throw new PlikiError(409, "files_exists", "Taka nazwa już jest w tym folderze.");
  }

  const failed = (error) => {
    if (error instanceof PlikiError) return error;
    if (error.code === "EEXIST") return new PlikiError(409, "files_exists", "Taka nazwa już jest w tym folderze.");
    if (error.code === "ENOSPC") return new PlikiError(507, "files_no_space", "Na dysku brakuje miejsca. Nic nie zapisano.");
    if (error.code === "EROFS" || error.code === "EACCES") return readOnly();
    console.error("Pliki, zapis:", error.message);
    return new PlikiError(500, "files_write_error", "Nie udało się zapisać. Plik na dysku został bez zmian.");
  };
  const text = (value) => (typeof value === "string" ? value : "");

  async function place(who, query) {
    const { target, base, person } = await resolve(who, text(query.f), text(query.p));
    return { target, base, person, dir: path.dirname(target), name: path.basename(target) };
  }

  const { toTrash } = require("./pliki-kosz.js")(app, { fixed, requireUser, on, route, resolve, place, canWrite, rootOf, withDir, inTurn, moveItem, moveVersions, versionsOf, freeName, notShared, inside, failed, readOnly, notFound, text, VERSIONS_DIR });
  // Foldery z zapisem: próbny i foldery osób. Potrzebne do sprzątania porzuconych części.
  const inGroups = async () => (await Promise.all(GROUPS.map(async (g) => (await fs.promises.readdir(g).catch(() => [])).map((name) => path.join(g, name))))).flat();
  const writeRoots = async () => [ROOT, ...DISKS, ...(await inGroups()), ...(await Promise.all(userRoots.map(async (users) => (await fs.promises.readdir(users).catch(() => [])).map((login) => path.join(users, login))))).flat()].filter(Boolean);
  require("./pliki-wgrywanie.js")(app, { requireUser, on, route, resolve, canWrite, rootOf, withDir, inTurn, moveItem, freeName, checkName, toTrash, inside, failed, readOnly, notFound, text, PlikiError, VERSIONS_DIR, DISK_LEFT, writeRoots });

  app.get("/api/pliki/tekst", requireUser, on, route(async (req, res) => {
    const { target } = await place(req.kto, req.query);
    const { data } = await read(target);
    const found = decode(data, toUtf8);
    if (!found) throw new PlikiError(415, "files_not_text", "To nie jest plik tekstowy.");
    res.json({ text: found.text, mark: hash(data), encoding: found.encoding || "", crlf: found.crlf, writable: canWrite(req.kto, target) && found.exact, folder: canWrite(req.kto, target) });
  }));

  app.post("/api/pliki/zapisz", requireUser, on, route(async (req, res) => {
    const { target, dir, name } = await place(req.kto, req.body || {});
    if (!canWrite(req.kto, target)) throw readOnly();
    if (typeof req.body.text !== "string" || typeof req.body.mark !== "string") throw notFound();
    const mark = await inTurn(() => withDir(req.kto, dir, async (d) => {
      const { data, stat } = await read(d.at(name));
      if (hash(data) !== req.body.mark) throw new PlikiError(409, "files_changed", "Ten plik zmienił się na dysku, odkąd go otwarto.");
      const form = decode(data, toUtf8);
      if (!form?.exact) throw readOnly();
      const next = encode(req.body.text, form);
      if (!next) throw new PlikiError(409, "files_letters", "Ten plik ma stare kodowanie i nie zmieści się w nim jeden ze znaków.");
      if (next.length > EDIT_MAX) throw new PlikiError(413, "files_too_big", "Ten plik jest za duży do edycji (najwyżej 2 MB).");
      if (next.includes(0)) throw new PlikiError(415, "files_not_text", "To nie jest plik tekstowy.");
      if (next.equals(data)) return req.body.mark;
      await keepVersion(d.real, name, data);
      const temp = `.if-zapis-${crypto.randomBytes(8).toString("hex")}`;
      await create(d.at(temp), next, stat, stat.mode & 0o777);
      try { await fs.promises.rename(d.at(temp), d.at(name)); } catch (error) { await fs.promises.unlink(d.at(temp)).catch(() => {}); throw error; }
      await d.sync();
      return hash(next);
    })).catch((error) => { throw failed(error); });
    res.json({ ok: true, mark });
  }));

  app.post("/api/pliki/kopiuj", requireUser, on, route(async (req, res) => {
    const from = await place(req.kto, req.body || {}), { target: to } = await resolve(req.kto, text(req.body?.tf), text(req.body?.tp));
    if (!canWrite(req.kto, to)) throw readOnly();
    const name = from.name;
    if (from.target === from.base && !from.person) throw notFound();      // cały folder innej osoby superadmin może skopiować
    if (inside(to, from.target)) throw new PlikiError(409, "files_into_itself", "Folderu nie da się włożyć do niego samego.");
    const next = await withDir(req.kto, to, async (d) => {
      const list = await plan(req.kto, text(req.body.f), text(req.body.p), rootOf(to));
      if (!list.length) throw notFound();
      const temp = `.if-zapis-${crypto.randomBytes(8).toString("hex")}`;
      try {
        for (const item of list) {
          const file = d.at(temp) + item.to;
          if (!item.dir) { await copyFile(req.kto, text(req.body.f), item.at, file, d.stat); continue; }
          await fs.promises.mkdir(file, { mode: 0o775 });
          await fs.promises.chown(file, d.stat.uid, d.stat.gid);
          await fs.promises.chmod(file, 0o775);
        }
        return await inTurn(async () => {
          const free = await freeName(d, name, list[0].dir);
          await moveItem(d, temp, d, free, false);
          return free;
        });
      } finally { await fs.promises.rm(d.at(temp), { recursive: true, force: true }); }
    }).catch((error) => { throw failed(error); });
    res.json({ ok: true, name: next });
  }));

  app.post("/api/pliki/przenies", requireUser, on, route(async (req, res) => {
    const { target, dir, name } = await place(req.kto, req.body || {}), { target: to } = await resolve(req.kto, text(req.body?.tf), text(req.body?.tp));
    if (target === rootOf(target)) throw fixed();
    if (!canWrite(req.kto, target) || !canWrite(req.kto, to)) throw readOnly();
    if (rootOf(target) !== rootOf(to)) throw new PlikiError(409, "files_other_root", "Między tymi folderami użyj „Kopiuj” i „Wklej”.");
    if (inside(to, target)) throw new PlikiError(409, "files_into_itself", "Folderu nie da się włożyć do niego samego.");
    notShared(target);
    if (to !== dir) await inTurn(() => withDir(req.kto, dir, (from) => withDir(req.kto, to, (d) => moveItem(from, name, d, name)))).catch((error) => { throw failed(error); });
    res.json({ ok: true, name });
  }));

  app.post("/api/pliki/nowy", requireUser, on, route(async (req, res) => {
    const { target } = await resolve(req.kto, text(req.body?.f), text(req.body?.p));
    if (!canWrite(req.kto, target)) throw readOnly();
    const name = checkName(req.body.name);
    await inTurn(() => withDir(req.kto, target, async (d) => {
      if (req.body.dir === true) {
        await fs.promises.mkdir(d.at(name), { mode: 0o775 });
        await fs.promises.chown(d.at(name), d.stat.uid, d.stat.gid);
        await fs.promises.chmod(d.at(name), 0o775);
      } else await create(d.at(name), Buffer.alloc(0), d.stat, 0o664);
      await d.sync();
    })).catch((error) => { throw failed(error); });
    res.json({ ok: true, name });
  }));

  app.post("/api/pliki/nazwa", requireUser, on, route(async (req, res) => {
    const { target, dir, name } = await place(req.kto, req.body || {});
    if (target === rootOf(target)) throw fixed();
    if (!canWrite(req.kto, target)) throw readOnly();
    const next = checkName(req.body.name);
    if (next !== name) notShared(target);
    await inTurn(() => withDir(req.kto, dir, async (d) => {
      if (next !== name) await moveItem(d, name, d, next);
    })).catch((error) => { throw failed(error); });
    res.json({ ok: true, name: next });
  }));

  app.get("/api/pliki/wersje", requireUser, on, route(async (req, res) => {
    const { target, dir, name } = await place(req.kto, req.query);
    res.json({ versions: canWrite(req.kto, target) ? await versionList(dir, name) : [] });
  }));

  app.get("/api/pliki/wersja", requireUser, on, route(async (req, res) => {
    const { target, dir, name } = await place(req.kto, req.query);
    if (!canWrite(req.kto, target) || !/^\d{13}$/.test(text(req.query.v))) throw notFound();
    const found = decode((await read(path.join(versionsOf(dir, name), req.query.v))).data, toUtf8);
    if (!found) throw notFound();
    res.json({ text: found.text });
  }));

  return { canWrite };
};
