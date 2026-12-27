// pliki-spis.js — spis plików (SQLite) i to, co z niego: szukanie, rozmiary, duplikaty (Darek 27.12.2026: „1-5 robimy”).
// Spis to tylko nazwy, rozmiary i daty. Można go skasować: zbuduje się sam. Leży w kontenerze (PLIKI_SPIS), poza kopią zapasową.
// Spisujemy foldery wybrane w IF-Plikach i foldery użytkowników; dysków sieciowych nie. Przegląd i liczenie skrótów idą w osobnym wątku.
// Prawa: spis niczego nie rozstrzyga. Każda pozycja przechodzi przez to samo sprawdzenie co lista folderu (blocked).
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

const fold = (s) => s.toLocaleLowerCase("pl").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
const skipped = (name) => name.startsWith(".") || name === "IF-kopie" || name === "lost+found";

function build({ file, roots }) {
  const { DatabaseSync } = require("node:sqlite");
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.nowy`;
  fs.rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp);
  db.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; CREATE TABLE f(dir TEXT, name TEXT, low TEXT, isdir INT, size INT, mtime INT); CREATE TABLE info(roots TEXT, built INT); BEGIN");
  const add = db.prepare("INSERT INTO f VALUES(?,?,?,?,?,?)");
  let count = 0;
  const stack = [...roots];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (skipped(e.name) || !(e.isDirectory() || e.isFile())) continue;   // dowiązań nie śledzimy
      const full = `${dir}/${e.name}`;
      let s;
      try { s = fs.lstatSync(full); } catch { continue; }
      add.run(dir, e.name, fold(e.name), e.isDirectory() ? 1 : 0, e.isDirectory() ? 0 : s.size, Math.round(s.mtimeMs));
      count++;
      if (e.isDirectory()) stack.push(full);
    }
  }
  db.prepare("INSERT INTO info VALUES(?,?)").run(JSON.stringify(roots), Date.now());
  db.exec("COMMIT; CREATE INDEX f_dir ON f(dir)");
  db.close();
  fs.renameSync(tmp, file);
  return { count };
}

// Te same pliki: najpierw ten sam rozmiar, potem skrót początku i końca, na końcu całości.
function duplicates({ bySize, budget }) {
  const hash = (file, size, whole) => {
    const sum = crypto.createHash("sha256"), buf = Buffer.alloc(1 << 20);
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const spots = whole ? null : [0, Math.max(0, size - 65536)];
      if (spots) for (const at of spots) sum.update(buf.subarray(0, fs.readSync(fd, buf, 0, 65536, at)));
      else for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) sum.update(buf.subarray(0, n));
    } finally { fs.closeSync(fd); }
    return sum.digest("hex");
  };
  const split = (files, key) => {
    const out = new Map();
    for (const file of files) {
      let k;
      try { k = key(file); } catch { continue; }
      (out.get(k) || out.set(k, []).get(k)).push(file);
    }
    return [...out.values()].filter((g) => g.length > 1);
  };
  const groups = [];
  let used = 0, cut = false, done = 0;
  for (const { size, files } of bySize) {
    // Dwa dowiązania do tego samego pliku to nie duplikat: nie zajmują miejsca podwójnie.
    const seen = new Set(), own = files.filter((f) => { try { const s = fs.lstatSync(f); const k = `${s.dev}:${s.ino}`; return s.isFile() && s.size === size && !seen.has(k) && seen.add(k); } catch { return false; } });
    for (const near of split(own, (f) => hash(f, size, false))) {
      if (used + size * near.length > budget) { cut = true; continue; }
      used += size * near.length;
      for (const same of split(near, (f) => hash(f, size, true))) groups.push({ size, files: same });
    }
    parentPort.postMessage({ progress: ++done / bySize.length });
    if (groups.length >= 100) { cut = true; break; }
  }
  return { groups, cut };
}

if (!isMainThread) {
  parentPort.postMessage({ result: (workerData.task === "build" ? build : duplicates)(workerData) });
} else {
  const FILE = process.env.PLIKI_SPIS || path.join(os.tmpdir(), "if-spis", "spis.db");
  const EVERY = 6 * 60 * 60 * 1000;
  const KINDS = {
    image: "jpg jpeg png gif webp avif bmp heic svg tif tiff raw cr2 nef dng", video: "mp4 mkv avi mov m4v webm mpg mpeg wmv flv ts",
    audio: "mp3 flac wav ogg oga opus m4a aac wma", doc: "pdf doc docx odt rtf txt md xls xlsx ods csv ppt pptx odp epub",
    archive: "zip 7z rar tar gz bz2 xz iso img"
  };

  const run = (data, progress) => new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: data });
    worker.on("message", (m) => { if (m.result) resolve(m.result); else progress?.(m.progress); });
    worker.on("error", reject);
    worker.on("exit", (code) => { if (code) reject(new Error(`wątek spisu: kod ${code}`)); });
  });

  module.exports = function registerSpis(app, { requireUser, on, route, resolve, blocked, inside, foldersOf, peopleOf, chosenRoots, mountPoints, mountOf, settings, PlikiError }) {
    let building = null, lastError = "";
    const open = () => {
      if (!fs.existsSync(FILE)) return null;
      const { DatabaseSync } = require("node:sqlite");
      return new DatabaseSync(FILE, { readOnly: true });
    };
    const withDb = (work, empty) => {
      const db = open();
      if (!db) return empty;
      try { return work(db); } finally { db.close(); }
    };
    const info = () => withDb((db) => { const row = db.prepare("SELECT roots, built FROM info").get(); return row ? { roots: JSON.parse(row.roots), built: row.built } : null; }, null);

    function roots() {
      const mounts = mountPoints();
      const local = chosenRoots().filter((r) => { const m = mountOf(r, mounts); return m && !/^(cifs|smb3?|nfs4?)$/.test(mounts.get(m)); });
      return [...new Set(local)].filter((r) => !local.some((other) => other !== r && inside(r, other))).sort();
    }
    function refresh() {
      if (building || settings().filesEnabled !== true) return building;
      building = run({ task: "build", file: FILE, roots: roots() }).then(() => { lastError = ""; }, (error) => { lastError = error.message; console.error("Spis plików:", error.message); })
        .finally(() => { building = null; });
      return building;
    }
    // Nowy folder w wyborze albo stary spis — budujemy od nowa.
    const stale = () => { const i = info(); return !i || Date.now() - i.built > EVERY || JSON.stringify(i.roots) !== JSON.stringify(roots()); };
    const tick = () => { if (stale()) refresh(); };
    setTimeout(tick, 15000).unref();
    setInterval(tick, 30 * 60 * 1000).unref();

    // Gdzie szukać: otwarty folder z podfolderami albo wszystkie foldery tej osoby.
    async function scopes(who, id, rel, all) {
      const list = [];
      const add = async (f, p, label) => {
        try { const r = await resolve(who, f, p); list.push({ f, p: p.split("/").filter(Boolean).join("/"), base: r.target, mounts: r.mounts, label }); } catch (error) { if (error.status !== 404) throw error; }
      };
      const users = foldersOf(who).find((f) => f.users), atUsers = users && id === users.id && !rel.split("/").filter(Boolean).length;
      if (all || atUsers) {
        for (const f of foldersOf(who)) {
          if (f.users) { if (all || f.id === id) for (const p of peopleOf(who)) await add(f.id, p.login, p.login); }
          else if (all) await add(f.id, "", f.own ? "" : path.basename(f.sciezka));
        }
      } else await add(id, rel, "");
      if (!list.length) throw new PlikiError(404, "files_not_found", "Nie ma takiego pliku ani folderu.");
      return list;
    }
    const range = "(dir = ? OR (dir >= ? AND dir < ?))";
    const under = (base) => [base, `${base}/`, `${base}0`];
    // Ścieżka z dysku → folder na liście i droga w nim (najbliższy z przeszukiwanych).
    const place = (list, dir, name) => {
      const scope = list.filter((s) => inside(dir, s.base)).sort((a, b) => b.base.length - a.base.length)[0];
      const relative = path.posix.relative(scope.base, dir);
      return { f: scope.f, dir: [scope.p, relative].filter(Boolean).join("/"), name };
    };
    const state = (list) => {
      const i = info();
      if (!i) refresh(); else if (Date.now() - i.built > EVERY) refresh();
      const missing = list.filter((s) => !i?.roots.some((r) => inside(s.base, r))).map((s) => path.basename(s.base));
      return { built: i?.built || 0, building: Boolean(building), missing, error: lastError };
    };
    const params = (req) => [String(req.query.f || ""), String(req.query.p || ""), req.query.all === "1"];

    app.get("/api/pliki/szukaj", requireUser, on, route(async (req, res) => {
      const list = await scopes(req.kto, ...params(req));
      const words = fold(String(req.query.q || "").slice(0, 200)).split(/\s+/).filter(Boolean), kind = String(req.query.kind || "");
      const found = new Map();
      let more = false;
      if (words.length || kind) withDb((db) => {
        const where = words.map(() => "low LIKE ? ESCAPE '\\'"), args = words.map((w) => `%${w.replace(/[\\%_]/g, "\\$&")}%`);
        if (kind === "folder") where.push("isdir = 1");
        else if (Object.hasOwn(KINDS, kind)) { const ends = KINDS[kind].split(" "); where.push(`isdir = 0 AND (${ends.map(() => "low LIKE ?").join(" OR ")})`); args.push(...ends.map((e) => `%.${e}`)); }
        for (const scope of list) {
          const rows = db.prepare(`SELECT dir, name, isdir, size, mtime FROM f WHERE ${range}${where.length ? ` AND ${where.join(" AND ")}` : ""}`).iterate(...under(scope.base), ...args);
          for (const row of rows) {
            const full = `${row.dir}/${row.name}`;
            if (found.has(full) || blocked(full, scope.mounts, req.kto) || !fs.existsSync(full)) continue;
            if (found.size >= 200) { more = true; break; }
            found.set(full, { ...place(list, row.dir, row.name), folder: Boolean(row.isdir), size: row.isdir ? null : row.size, time: row.mtime });
          }
        }
      });
      res.json({ items: [...found.values()], more, ...state(list) });
    }));

    app.get("/api/pliki/rozmiary", requireUser, on, route(async (req, res) => {
      const [id, rel] = params(req), list = await scopes(req.kto, id, rel, false);
      const children = new Map(), biggest = [];
      let total = 0, files = 0;
      withDb((db) => {
        for (const scope of list) {
          for (const row of db.prepare(`SELECT dir, name, size, mtime FROM f WHERE ${range} AND isdir = 0`).iterate(...under(scope.base))) {
            if (blocked(`${row.dir}/${row.name}`, scope.mounts, req.kto)) continue;
            total += row.size; files++;
            const first = path.posix.relative(scope.base, row.dir).split("/")[0];
            const key = scope.label ? scope.label : first;
            const child = key || "";
            children.set(child, (children.get(child) || 0) + row.size);
            if (biggest.length < 50 || row.size > biggest[biggest.length - 1].size) {
              biggest.push({ ...place(list, row.dir, row.name), size: row.size, time: row.mtime });
              biggest.sort((a, b) => b.size - a.size);
              if (biggest.length > 50) biggest.pop();
            }
          }
        }
      });
      res.json({ total, files, folders: [...children].map(([name, size]) => ({ name, size })).sort((a, b) => b.size - a.size).slice(0, 200), biggest, ...state(list) });
    }));

    const jobs = new Map();                       // login → ostatnie szukanie duplikatów
    app.post("/api/pliki/duplikaty", requireUser, on, route(async (req, res) => {
      const list = await scopes(req.kto, String(req.body?.f || ""), String(req.body?.p || ""), req.body?.all === true);
      if ([...jobs.values()].some((j) => j.running)) throw new PlikiError(409, "files_busy_tool", "Trwa już szukanie duplikatów. Poczekaj, aż się skończy.");
      const sizes = new Map(), where = new Map();
      withDb((db) => {
        for (const scope of list) {
          for (const row of db.prepare(`SELECT dir, name, size, mtime FROM f WHERE ${range} AND isdir = 0 AND size >= 102400`).iterate(...under(scope.base))) {
            const full = `${row.dir}/${row.name}`;
            if (where.has(full) || blocked(full, scope.mounts, req.kto)) continue;
            where.set(full, { ...place(list, row.dir, row.name), time: row.mtime });
            (sizes.get(row.size) || sizes.set(row.size, []).get(row.size)).push(full);
          }
        }
      });
      const bySize = [...sizes].filter(([, f]) => f.length > 1).map(([size, files]) => ({ size, files })).sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1)).slice(0, 2000);
      const job = { running: true, progress: 0, groups: [], cut: false, ...state(list) };
      jobs.set(req.kto.login, job);
      run({ task: "duplicates", bySize, budget: 30e9 }, (p) => { job.progress = p; })
        .then((result) => { job.cut = result.cut; job.groups = result.groups.map((g) => ({ size: g.size, files: g.files.map((f) => where.get(f)) })).sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1)); },
          (error) => { job.error = error.message; })
        .finally(() => { job.running = false; });
      res.json({ ok: true });
    }));
    app.get("/api/pliki/duplikaty", requireUser, on, route(async (req, res) => {
      res.json(jobs.get(req.kto.login) || { running: false, groups: [], none: true });
    }));

    app.post("/api/pliki/spis", requireUser, on, route(async (req, res) => {
      refresh();
      res.json({ building: Boolean(building) });
    }));
    return { refresh };
  };
}
