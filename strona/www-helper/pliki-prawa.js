// pliki-prawa.js — kto co może w IF-Browser (Darek 25.12.2026: „kto jest zalogowany, decyduje o uprawnieniach”).
// superadmin: wszystkie foldery z listy i foldery użytkowników. Użytkownik: swój folder ogląda i edytuje, a z listy widzi
// tylko foldery, do których dostał dostęp: ogląda, kopiuje do siebie i pobiera. Niezalogowany: nic.
// Role i dostęp są w config/pliki-prawa.json, poza profilem, więc nikt nie zmieni sobie roli w Profilu.
// Nowe konto nie ma niczego, dopóki superadmin go nie zatwierdzi; wybiera wtedy dysk na jego folder (Darek 25.12.2026).
// Nieaktywne konto ("aktywny": false) zachowuje rolę, dysk i pliki, ale nie widzi niczego.
// Dyski do wyboru: PLIKI_UZYTKOWNICY w compose, po przecinku (np. /mnt/data/pliki,/mnt/data-2/pliki), w środku folder <login>.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const LOGIN = /^[a-z_][a-z0-9_.-]{0,31}$/;

module.exports = function prawa({ configDir, MNT, login: loginOf }) {
  const FILE = path.join(configDir, "pliki-prawa.json");
  const USERS = String(process.env.PLIKI_UZYTKOWNICY || "").split(",").map((s) => s.trim())
    .filter((s) => /^\/mnt\/.+\/[^/]+$/.test(s) && path.normalize(s) === s).map((s) => s.replace(/^\/mnt/, MNT));
  const rootOf = (target) => USERS.find((root) => target === root || target.startsWith(`${root}/`)) || "";
  const shown = (root) => root.replace(MNT, "/mnt");
  const code = (text) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 12);

  // Uszkodzony plik = nikt nie ma praw; pusty (null) tylko wtedy, gdy pliku naprawdę nie ma.
  function read() {
    let text;
    try { text = fs.readFileSync(FILE, "utf8"); } catch (error) { if (error.code === "ENOENT") return {}; throw error; }
    const users = JSON.parse(text).uzytkownicy;
    if (!users || typeof users !== "object" || Array.isArray(users)) throw new Error("pliki-prawa.json: zła budowa pliku");
    return users;
  }
  function write(users) {
    const tmp = `${FILE}.tmp-${process.pid}`;
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(tmp, JSON.stringify({ uzytkownicy: users }, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, FILE);
  }
  const entry = (users, login) => (Object.hasOwn(users, login) && users[login] && typeof users[login] === "object" ? users[login] : {});

  // Osoba z prawami albo null. Liczone przy każdym zapytaniu, więc odebrany dostęp przestaje działać od razu.
  function person(login) {
    if (!login || !LOGIN.test(login)) return null;
    const data = entry(read(), login);
    const active = data.aktywny !== false, admin = active && data.rola === "superadmin", known = ["superadmin", "uzytkownik"].includes(data.rola), root = USERS.find((r) => shown(r) === data.miejsce) || "";
    return { login, admin, role: known ? data.rola : "", state: !known ? "waiting" : active ? "active" : "inactive", approved: known && active, access: Array.isArray(data.dostep) ? data.dostep.map(String) : [],
      place: typeof data.miejsce === "string" ? data.miejsce : "", home: root ? path.join(root, login) : "", homeId: code(`moj-folder:${login}`) };
  }
  const current = (req) => person(loginOf(req));

  // Folder użytkownika powstaje przy zatwierdzeniu; właściciel taki jak folderu nad nim. Bez podłączonego dysku nic nie zakładamy.
  function ensureHome(who, mounts) {
    if (!who.home || !mounts.has(path.dirname(rootOf(who.home)))) return false;
    try {
      const stat = fs.lstatSync(who.home, { throwIfNoEntry: false });
      if (stat) return stat.isDirectory();
      const parent = fs.statSync(rootOf(who.home));
      fs.mkdirSync(who.home, { mode: 0o770 });
      fs.chownSync(who.home, parent.uid, parent.gid);
      fs.chmodSync(who.home, 0o770);
      return true;
    } catch (error) {
      console.error(`IF-Browser: nie ma folderu użytkownika ${who.login}:`, error.message);
      return false;
    }
  }

  // Czy w dawnym folderze coś jest (także ukryte wersje plików). Nie da się sprawdzić = traktujemy jak zajęty.
  function homeUsed(who) {
    if (!who.place) return false;
    if (!who.home) return true;
    try { return fs.readdirSync(who.home).length > 0; } catch (error) { return error.code !== "ENOENT"; }
  }

  const admins = (users) => Object.keys(users).filter((login) => users[login]?.rola === "superadmin" && users[login].aktywny !== false);

  return { USERS, rootOf, shown, code, homeUsed, person, current, ensureHome, read, write, entry, admins, validLogin: (login) => LOGIN.test(login) };
};
