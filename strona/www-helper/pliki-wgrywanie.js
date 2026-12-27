// pliki-wgrywanie.js — wgrywanie plików i folderów do IF-Plików (Darek 27.12.2026). Tylko tam, gdzie osoba ma prawo zapisu.
// Plik idzie kawałkami prosto na dysk, do <folder z zapisem>/.if-wersje/.wgrywane/<numer> (niewidoczne w IF-Plikach i w Sambie),
// i dopiero w całości dostaje swoją nazwę. Numer wynika z osoby, miejsca, nazwy, rozmiaru i daty pliku, więc po przerwie
// (także po zamknięciu przeglądarki albo restarcie strony) ten sam plik rusza od ostatniego bajtu. Porzucone części znikają po 7 dniach.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { pipeline } = require("stream/promises");
const { Transform } = require("stream");

const CHUNK = 8 * 1024 * 1024;                 // mieści się w limitach proxy
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const DEPTH = 32;
const { O_WRONLY, O_CREAT, O_NOFOLLOW, O_RDONLY } = fs.constants;

module.exports = function wgrywanie(app, { requireUser, on, route, resolve, canWrite, rootOf, withDir, inTurn, moveItem, freeName, checkName, toTrash, inside, failed, readOnly, notFound, text, PlikiError, VERSIONS_DIR, DISK_LEFT, writeRoots }) {
  const busy = new Set();                      // jedna wysyłka tej samej części naraz
  const partsOf = (root) => path.join(root, VERSIONS_DIR, ".wgrywane");
  const noSpace = () => new PlikiError(507, "files_no_space", "Na dysku brakuje miejsca. Nic nie zapisano.");
  const stat = (file) => fs.promises.lstat(file).catch((error) => { if (error.code === "ENOENT") return null; throw error; });

  async function prune(root) {
    for (const name of await fs.promises.readdir(partsOf(root)).catch(() => [])) {
      const file = path.join(partsOf(root), name), found = await stat(file).catch(() => null);
      if (found?.isFile() && !busy.has(name) && Date.now() - found.mtimeMs > KEEP_MS) await fs.promises.unlink(file).catch(() => {});
    }
  }
  const pruneAll = async () => { for (const root of await writeRoots()) await prune(root); };
  setInterval(() => pruneAll().catch(() => {}), 24 * 60 * 60 * 1000).unref();
  setTimeout(() => pruneAll().catch(() => {}), 60 * 1000).unref();

  // Sprawdzenie prawa i nazw przy każdym zapytaniu — odebrany dostęp przerywa wysyłanie od razu.
  async function target(req, from) {
    const { target: dir } = await resolve(req.kto, text(from.f), text(from.p));
    if (!canWrite(req.kto, dir)) throw readOnly();
    const parts = text(from.rel).split("/");
    if (parts.length > DEPTH) throw new PlikiError(400, "files_bad_name", "Tej nazwy nie da się użyć.");
    parts.forEach(checkName);
    const size = Number(from.size), mtime = Math.round(Number(from.mtime));
    if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(mtime) || mtime < 0) throw notFound();
    const id = crypto.createHash("sha256").update(JSON.stringify([req.kto.login, dir, parts, size, mtime])).digest("hex").slice(0, 32);
    const root = rootOf(dir);
    return { dir, root, parts, size, mtime, id, file: path.join(partsOf(root), id) };
  }

  // Co już leży pod tą nazwą. Po drodze mogą być tylko zwykłe foldery (nie dowiązania).
  async function taken({ dir, parts }) {
    let at = dir;
    for (const [i, part] of parts.entries()) {
      at = path.join(at, part);
      const found = await stat(at);
      if (!found) return null;
      if (i === parts.length - 1) return found;
      if (!found.isDirectory()) throw new PlikiError(409, "files_not_folder", "W miejscu folderu leży już plik o tej nazwie.");
    }
    return null;
  }

  async function room(root, need) {
    const disk = await fs.promises.statfs(root);
    if (disk.bavail * disk.bsize - need < DISK_LEFT) throw noSpace();
  }

  async function partDir(root) {
    const dir = partsOf(root);
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    if (await fs.promises.realpath(dir) !== dir) throw readOnly();      // dowiązanie zamiast folderu na części
    return dir;
  }

  const conflictOf = (from) => (["replace", "both", "skip"].includes(from.conflict) ? from.conflict : "");
  const exists = (found) => new PlikiError(409, found?.isDirectory() ? "files_exists_folder" : "files_exists", "Taka nazwa już jest w tym folderze.");

  app.post("/api/pliki/wgraj/start", requireUser, on, route(async (req, res) => {
    const up = await target(req, req.body || {}), conflict = conflictOf(req.body), found = await taken(up);
    if (found && conflict === "skip") return res.json({ ok: true, skipped: true });
    if (found && (!conflict || (conflict === "replace" && !found.isFile()))) throw exists(found);
    const offset = await (async () => {
      await partDir(up.root);
      const part = await stat(up.file);
      if (part && !part.isFile()) throw readOnly();
      if (part && part.size <= up.size) return part.size;
      await room(up.root, up.size);
      const handle = await fs.promises.open(up.file, O_WRONLY | O_CREAT | O_NOFOLLOW, 0o600);
      try { await handle.truncate(0); } finally { await handle.close(); }
      return 0;
    })().catch((error) => { throw failed(error); });
    await room(up.root, up.size - offset);
    res.json({ ok: true, offset, chunk: CHUNK });
  }));

  // Treść kawałka to same bajty (application/octet-stream), dopisywane od „offset”.
  app.put("/api/pliki/wgraj/kawalek", requireUser, on, route(async (req, res) => {
    const up = await target(req, req.query), offset = Number(req.query.offset);
    if (req.get("content-type") !== "application/octet-stream") throw notFound();
    if (busy.has(up.id)) throw new PlikiError(409, "files_upload_busy", "Ten plik jest właśnie wgrywany w innym oknie.");
    busy.add(up.id);
    try {
      const part = await stat(up.file);
      if (!part?.isFile() || part.size !== offset) throw new PlikiError(409, "files_upload_again", "Wysyłanie trzeba wznowić.");
      await room(up.root, up.size - offset);
      let got = 0;
      const limit = new Transform({ transform(data, _, done) {
        got += data.length;
        done(got > CHUNK || offset + got > up.size ? new PlikiError(413, "files_too_big", "Za duży kawałek pliku.") : null, data);
      } });
      await pipeline(req, limit, fs.createWriteStream(up.file, { flags: "r+", start: offset }));
      res.json({ ok: true, offset: offset + got });
    } catch (error) {
      if (req.destroyed && !req.complete) return;            // zerwane połączenie: to, co doszło, zostaje
      throw failed(error);
    } finally { busy.delete(up.id); }
  }));

  app.post("/api/pliki/wgraj/koniec", requireUser, on, route(async (req, res) => {
    const up = await target(req, req.body || {}), conflict = conflictOf(req.body);
    const name = up.parts[up.parts.length - 1];
    const done = await inTurn(async () => {
      const part = await stat(up.file);
      if (!part) {
        // Poprzednia odpowiedź nie doszła, a plik już jest na miejscu.
        const found = await taken(up);
        if (found?.isFile() && found.size === up.size && Math.abs(found.mtimeMs - up.mtime) < 2000) return { name };
      }
      if (!part?.isFile() || part.size !== up.size) throw new PlikiError(409, "files_upload_again", "Wysyłanie trzeba wznowić.");
      let at = up.dir;
      for (const folder of up.parts.slice(0, -1)) {
        await withDir(req.kto, at, async (d) => {
          const found = await stat(d.at(folder));
          if (found && !found.isDirectory()) throw new PlikiError(409, "files_not_folder", "W miejscu folderu leży już plik o tej nazwie.");
          if (found) return;
          await fs.promises.mkdir(d.at(folder), { mode: 0o775 });
          await fs.promises.chown(d.at(folder), d.stat.uid, d.stat.gid);
          await fs.promises.chmod(d.at(folder), 0o775);
          await d.sync();
        });
        at = path.join(at, folder);
      }
      // Podfolder, który jest osobnym miejscem z zapisem (np. folder próbny na dysku), ma własne podłączenie i kosz.
      if (rootOf(at) !== up.root) throw readOnly();
      return withDir(req.kto, at, async (d) => {
        const found = await stat(d.at(name));
        let free = name;
        if (found && conflict === "skip") { await fs.promises.unlink(up.file); return { skipped: true }; }
        if (found && conflict === "both") free = await freeName(d, name, false);
        else if (found && conflict === "replace" && found.isFile()) await toTrash(req, up.root, path.join(at, name), d, name);
        else if (found) throw exists(found);
        const handle = await fs.promises.open(up.file, O_RDONLY | O_NOFOLLOW);
        try {
          // Właściciel jak przy „Nowy plik”, żeby dało się zmieniać też przez Sambę.
          await handle.chown(d.stat.uid, d.stat.gid);
          await handle.chmod(0o664);
          await handle.sync();
          const parts = await partDir(up.root);
          await moveItem({ at: (n) => path.join(parts, n), sync: async () => {} }, up.id, d, free, false);
          await handle.utimes(new Date(), new Date(up.mtime));
        } finally { await handle.close(); }
        return { name: free };
      });
    }).catch((error) => { throw failed(error); });
    res.json({ ok: true, ...done });
  }));

  app.delete("/api/pliki/wgraj", requireUser, on, route(async (req, res) => {
    const up = await target(req, req.query);
    await fs.promises.unlink(up.file).catch((error) => { if (error.code !== "ENOENT") throw failed(error); });
    res.json({ ok: true });
  }));
};
