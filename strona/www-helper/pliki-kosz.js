// pliki-kosz.js — „Usuń” w IF-Plikach (Darek 26.12.2026). Usunięta rzecz idzie do kosza, na stałe znika dopiero z kosza.
// Kosz jest w folderze z zapisem: .if-wersje/.kosz/<numer>/ — w środku „rzecz”, jej dawne miejsce (opis.json) i historia (wersje).
// .if-wersje jest niewidoczne w IF-Plikach i w udziałach Samby. Kosz sam się nie opróżnia.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ID = /^\d{13}-[0-9a-f]{8}$/;

module.exports = function kosz(app, { fixed, requireUser, on, route, resolve, place, canWrite, rootOf, withDir, inTurn, moveItem, moveVersions, versionsOf, freeName, notShared, inside, failed, readOnly, notFound, text, VERSIONS_DIR }) {
  // Kosz folderu z zapisem, w którym jest teraz osoba. create = załóż, jeśli go nie ma.
  async function trashOf(req, from, create = false) {
    const { target } = await resolve(req.kto, text(from.f), text(from.p));
    if (!canWrite(req.kto, target)) throw readOnly();
    const root = rootOf(target), dir = path.join(root, VERSIONS_DIR, ".kosz");
    if (create) await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    const real = await fs.promises.realpath(dir).catch(() => "");
    if (real && real !== dir) throw readOnly();                // dowiązanie zamiast kosza
    return { root, dir, exists: Boolean(real) };
  }

  async function entries({ dir, exists }) {
    const out = [];
    for (const id of exists ? await fs.promises.readdir(dir) : []) {
      if (!ID.test(id)) continue;
      const stat = await fs.promises.lstat(path.join(dir, id, "rzecz")).catch(() => null);
      if (!stat) continue;
      let note = {};
      try { note = JSON.parse(await fs.promises.readFile(path.join(dir, id, "opis.json"), "utf8")); } catch { /* bez opisu wróci pod numerem */ }
      const rel = typeof note.skad === "string" && !note.skad.includes("\0") ? path.posix.normalize(`/${note.skad}`).slice(1) : "";
      out.push({ id, path: rel || id, name: path.posix.basename(rel) || id, dir: stat.isDirectory(), size: stat.isFile() ? stat.size : null, time: Number(id.slice(0, 13)), who: String(note.kto || "") });
    }
    return out.sort((a, b) => b.time - a.time);
  }
  const find = async (trash, id) => {
    const item = (await entries(trash)).find((entry) => entry.id === id);
    if (!item) throw notFound();
    return item;
  };

  // Przenosi do kosza pozycję „name” z otwartego folderu „from” (withDir). Używa też „Zastąp” przy wgrywaniu.
  async function toTrash(req, root, target, from, name) {
    const trash = path.join(root, VERSIONS_DIR, ".kosz");
    await fs.promises.mkdir(trash, { recursive: true, mode: 0o700 });
    if (await fs.promises.realpath(trash) !== trash) throw readOnly();   // dowiązanie zamiast kosza
    const box = path.join(trash, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`);
    await fs.promises.mkdir(box, { mode: 0o700 });
    try {
      await fs.promises.writeFile(path.join(box, "opis.json"), JSON.stringify({ skad: path.relative(root, target), kto: req.kto.login }), { flag: "wx", mode: 0o600, flush: true });
      await fs.promises.rename(from.at(name), path.join(box, "rzecz"));
    } catch (error) {
      // Do środka nic nie trafiło, więc znika tylko puste pudełko.
      await fs.promises.unlink(path.join(box, "opis.json")).catch(() => {});
      await fs.promises.rmdir(box).catch(() => {});
      throw error;
    }
    await from.sync();
    await moveVersions(versionsOf(from.real, name), path.join(box, "wersje")).catch((error) => console.error("IF-Pliki, kosz, historia:", error.message));
  }

  app.post("/api/pliki/usun", requireUser, on, route(async (req, res) => {
    const { target, dir, name } = await place(req.kto, req.body || {});
    if (target === rootOf(target)) throw fixed();
    if (!canWrite(req.kto, target)) throw readOnly();
    notShared(target);
    await inTurn(async () => {
      const root = (await trashOf(req, req.body, true)).root;
      await withDir(req.kto, dir, (from) => toTrash(req, root, target, from, name));
    }).catch((error) => { throw failed(error); });
    res.json({ ok: true, name });
  }));

  app.get("/api/pliki/kosz", requireUser, on, route(async (req, res) => {
    res.json({ items: await entries(await trashOf(req, req.query)) });
  }));

  // Wraca na dawne miejsce. Brakujące foldery zakłada od nowa, a gdy nazwa jest zajęta, dopisuje numer. Niczego nie zastępuje.
  app.post("/api/pliki/kosz/przywroc", requireUser, on, route(async (req, res) => {
    const back = await inTurn(async () => {
      const trash = await trashOf(req, req.body || {}), item = await find(trash, text(req.body?.id)), box = path.join(trash.dir, item.id);
      let at = trash.root;
      for (const part of path.posix.dirname(item.path).split("/").filter((p) => p && p !== ".")) {
        if (part.startsWith(".")) break;
        const next = path.join(at, part), stat = await fs.promises.lstat(next).catch(() => null);
        if (stat && !stat.isDirectory()) break;                // w miejscu folderu jest plik albo dowiązanie: rzecz wraca wyżej
        if (!stat) {
          const owner = await fs.promises.stat(at);
          await fs.promises.mkdir(next, { mode: 0o775 });
          await fs.promises.chown(next, owner.uid, owner.gid);
          await fs.promises.chmod(next, 0o775);
        }
        at = next;
      }
      if (!inside(await fs.promises.realpath(at), trash.root)) throw readOnly();
      return withDir(req.kto, at, async (to) => {
        const name = await freeName(to, item.name, item.dir);
        await moveItem({ at: (n) => path.join(box, n), sync: async () => {} }, "rzecz", to, name, false);
        await moveVersions(path.join(box, "wersje"), versionsOf(to.real, name)).catch((error) => console.error("IF-Pliki, kosz, historia:", error.message));
        await fs.promises.unlink(path.join(box, "opis.json")).catch(() => {});
        await fs.promises.rmdir(box).catch(() => {});
        return path.relative(trash.root, path.join(to.real, name));
      });
    }).catch((error) => { throw failed(error); });
    res.json({ ok: true, name: path.basename(back), path: back });
  }));

  // Na stałe: jedna rzecz (id) albo dokładnie te, które osoba widziała na liście (ids). Dowiązań w środku nie rozwija.
  app.post("/api/pliki/kosz/usun", requireUser, on, route(async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [text(req.body?.id)];
    const gone = await inTurn(async () => {
      const trash = await trashOf(req, req.body || {}), list = (await entries(trash)).filter((item) => ids.includes(item.id));
      if (!list.length) throw notFound();
      for (const item of list) await fs.promises.rm(path.join(trash.dir, item.id), { recursive: true });
      return list;
    }).catch((error) => { throw failed(error); });
    res.json({ ok: true, count: gone.length, path: gone.length === 1 ? gone[0].path : `(${gone.length})` });
  }));
  return { toTrash };
};
