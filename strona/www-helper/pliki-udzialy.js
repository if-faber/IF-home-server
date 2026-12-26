// pliki-udzialy.js — „Udostępnij” w IF-Plikach (Darek 26.12.2026): folder → zwykły udział Samby, ten sam co w Cockpit → File Sharing.
// dom: wchodzą wszyscy domownicy, na swoje konto albo na wspólne konto „dom”. wlasny: tylko właściciel, na swoje konto w Windowsie.
// Superadmin ma dostęp do wszystkich. Użytkownik udostępnia tylko foldery ze swojego folderu.
// Udział zakłada i usuwa zadanie serwera if-aplikacje; ono liczy też, kto może wejść.
const path = require("path");

const HOME = "dom";                           // login wspólnego konta domowników; nie jest użytkownikiem IF-Plików
const NAME = /^[^\u0000-\u001f"/\\[\]:|<>+=;,?*%]{1,40}$/;
const RESERVED = ["global", "homes", "printers", "print$", "ipc$"];
const NOTE = /^IF-Pliki: (dom|wlasny) \(([a-z_][a-z0-9_.-]{0,31})\)$/;
const JOBS = ["pliki_udzial", "pliki_udzial_koniec"];
const MAX_AGE = 5 * 60 * 1000;

module.exports = function registerUdzialy(app, { requireUser, on, route, resolve, inside, toHost, rights, samba, PlikiError }) {
  const jobs = new Map();                     // login → nazwa udziału, na który czeka
  const text = (value) => (typeof value === "string" ? value : "");
  const all = () => samba.scan().registry.map((u) => {
    const [, kind = "", owner = ""] = NOTE.exec(u.note) || [];
    return { ...u, kind, owner };
  });

  // Czy osoba może udostępnić coś w tym miejscu: użytkownik u siebie, superadmin wszędzie, gdzie zagląda.
  const may = (who, target) => Boolean(who && (who.admin || (who.home && inside(target, who.home))));
  // Folder z cudzymi folderami w środku (np. <dysk>/pliki) odsłoniłby je domownikom.
  const holdsUsers = (target) => rights.USERS.some((root) => inside(root, target));
  // Właściciel udziału: w folderze użytkownika zawsze on, także gdy udostępnia superadmin.
  // Folder po koncie, którego już nie ma w Sambie (np. dawne „admin”), superadmin udostępnia na siebie.
  function ownerOf(who, target) {
    const root = rights.rootOf(target);
    const user = root && target !== root ? path.relative(root, target).split(path.sep)[0] : who.login;
    return who.admin && !samba.scan().accounts.includes(user) ? who.login : user;
  }
  const at = (target) => all().filter((u) => u.path === toHost(target));
  const within = (target) => all().some((u) => inside(u.path, toHost(target)));
  const kind = (who, target) => (may(who, target) ? at(target).map((u) => u.kind || "inny")[0] || "" : "");

  async function folder(req, from) {
    const { base, target, mounts } = await resolve(req.kto, text(from.f), text(from.p));
    if (!may(req.kto, target)) throw new PlikiError(403, "files_share_denied", "Udostępniać możesz tylko foldery ze swojego folderu.");
    return { base, target, mounts };
  }

  function suggested(who, target, taken) {
    const base = (target === who.home ? who.login : path.basename(target)).replace(/["/\\[\]:|<>+=;,?*%\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^[\s.-]+/, "").trim().slice(0, 28) || "Folder";
    const owner = ownerOf(who, target), busy = (name) => taken.includes(name.toLowerCase());
    if (base !== owner && !busy(base)) return base;
    const own = base === owner ? `Pliki ${owner}`.slice(0, 36) : `${base} ${owner}`.slice(0, 36);
    for (let n = 1; ; n += 1) { const name = n > 1 ? `${own} ${n}` : own; if (!busy(name)) return name; }
  }

  app.get("/api/pliki/udostepnij", requireUser, on, route(async (req, res) => {
    const { target, mounts } = await folder(req, req.query), scan = samba.scan(), ready = scan.can.includes("pliki_udzial");
    const old = !scan.checkedAt || Date.now() - scan.checkedAt > MAX_AGE;
    if (!ready || old) samba.rescan();
    const stat = await require("fs").promises.stat(target);
    res.json({ ready, running: scan.running, home: scan.accounts.includes(HOME), owner: ownerOf(req.kto, target),
      account: scan.accounts.includes(ownerOf(req.kto, target)),
      allowed: stat.isDirectory() && !holdsUsers(target) && !mounts.has(target),
      name: suggested(req.kto, target, scan.shares.map((n) => n.toLowerCase())),
      shares: at(target).map((u) => ({ name: u.name, kind: u.kind, owner: u.owner, enabled: u.enabled, write: !u.readOnly, stop: Boolean(u.kind) })) });
  }));

  app.post("/api/pliki/udostepnij", requireUser, on, route(async (req, res) => {
    const { target, mounts } = await folder(req, req.body || {}), scan = samba.scan(), what = text(req.body.kind);
    const name = text(req.body.name).replace(/\s+/g, " ").trim(), owner = ownerOf(req.kto, target);
    if (!scan.can.includes("pliki_udzial")) throw new PlikiError(409, "files_share_old", "Zadanie serwera wymaga aktualizacji.");
    if (!["dom", "wlasny"].includes(what)) throw new PlikiError(400, "files_share_kind", "Wybierz, komu udostępnić folder.");
    if (!NAME.test(name) || /^[.-]/.test(name) || RESERVED.includes(name.toLowerCase())) throw new PlikiError(400, "files_share_name", "Tej nazwy nie da się użyć dla udziału.");
    if (!(await require("fs").promises.stat(target)).isDirectory()) throw new PlikiError(400, "files_share_folder", "Udostępnić można tylko folder.");
    if (mounts.has(target) || holdsUsers(target)) throw new PlikiError(409, "files_share_too_wide", "Tego folderu nie można udostępnić w całości.");
    if (!scan.accounts.includes(owner)) throw new PlikiError(409, "files_share_account", "Właściciel folderu nie ma konta Samby.");
    if (at(target).some((u) => u.kind)) throw new PlikiError(409, "files_share_already", "Ten folder jest już udostępniony.");
    if (scan.shares.some((n) => n.toLowerCase() === name.toLowerCase())) throw new PlikiError(409, "files_share_exists", "Udział o tej nazwie już jest.");
    if (samba.job(res, "pliki_udzial", { nazwa: name, sciezka: toHost(target), rodzaj: what, wlasciciel: owner, zmiany: what === "dom" && req.body.write === true })) jobs.set(req.kto.login, name);
  }));

  app.post("/api/pliki/udostepnij/koniec", requireUser, on, route(async (req, res) => {
    const { target } = await folder(req, req.body || {}), share = at(target).find((u) => u.kind && u.name === text(req.body.name));
    if (!share) throw new PlikiError(404, "files_share_missing", "Tego udziału już nie ma.");
    if (samba.job(res, "pliki_udzial_koniec", { nazwa: share.name, sciezka: share.path })) jobs.set(req.kto.login, share.name);
  }));

  // Wynik tylko własnego zlecenia; reszta prac serwera jest w Zapleczu, za PIN-em.
  app.get("/api/pliki/udostepnij/stan", requireUser, on, route(async (req, res) => {
    const name = jobs.get(req.kto.login), job = name ? samba.status() : null;
    if (!job || !JOBS.includes(job.rodzaj) || (job.zmienne?.nazwa && job.zmienne.nazwa !== name)) return res.json({ state: "none" });
    if (job.stan === "trwa") return res.json({ state: "working", waiting: job.serwerNieOdpowiada === true });
    jobs.delete(req.kto.login);
    res.json({ state: job.stan === "gotowe" ? "done" : "failed", code: text(job.komunikat_kod), vars: { nazwa: name, opis: text(job.zmienne?.opis) }, message: text(job.komunikat) });
  }));

  const refresh = () => { if (all().some((u) => u.kind)) samba.rescan(); };
  return { HOME, may, kind, within, refresh };
};
