// konto.js — logowanie domownika kontem Samby i jego profil (Darek 25.12.2026).
// Login i hasło mówią serwerowi, KTO korzysta ze strony, na 12 godzin. Zalogowanie superadmina otwiera też Zaplecze,
// a po czasie bezczynności z Ustawień ogólnych wraca się do niego PIN-em (Darek 26.12.2026). PIN superadmina otwiera całe Zaplecze,
// PIN użytkownika tylko jego Profil. Restart albo nowa wersja strony nie wylogowuje (Darek 26.12.2026):
// config/sesje-osob.json trzyma same skróty kluczy, więc z pliku nie da się zalogować.
// Profil jest w config/profile/<login>/: profil.json (nazwa, kolor, skrót własnego PIN-u; sam PIN i hasło nie są zapisywane) i avatar.jpg.
// Nowy użytkownik dostaje kopię config/profile/default pod swoją nazwą (Darek 25.12.2026). Rola nie jest w profilu: pliki-prawa.js.
// PIN administratora działa nadal, także bez logowania.
// Wygląd i działanie strony są wspólne dla wszystkich (Darek 25.12.2026).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const checkSamba = require("./samba-haslo.js");

const COOKIE = "ifs_osoba";
const HOURS = 12;
const SESSIONS = 200;
const FAILS = 5;                       // tyle pomyłek, potem przerwa 1, 2, 4… do 15 minut
const LOGIN = /^[a-z_][a-z0-9_.-]{0,31}$/;
const COLORS = ["#f59e0b", "#ef4444", "#ec4899", "#a855f7", "#3b82f6", "#06b6d4", "#22c55e", "#64748b"];

module.exports = function registerKonto(app, { configDir, apiError, isAdmin, lockMs, gone, changePassword, jobStatus, status }) {
  const DIR = path.join(configDir, "profile");
  const DEFAULT = "default";                            // wzór dla nowych; to nie jest konto
  const profileFile = (login) => path.join(DIR, login, "profil.json");
  const avatarFile = (login) => path.join(DIR, login, "avatar.jpg");   // obraz 256×256 przygotowany w przeglądarce
  const sessions = new Map();          // skrót klucza → { login, start, open (Profil: ostatnia czynność po haśle albo PIN-ie), admin (całe Zaplecze: to samo, tylko superadmin), job }
  const tries = new Map();             // adres albo login → { fails, locks, until }
  let checking = 0;
  const SAVED = path.join(configDir, "sesje-osob.json");
  const alive = (s) => s && LOGIN.test(s.login || "") && s.start <= Date.now() && Date.now() < s.start + HOURS * 3600000 && !gone(s.login, s.start);
  try {
    for (const [key, s] of Object.entries(JSON.parse(fs.readFileSync(SAVED, "utf8")))) if (/^[0-9a-f]{64}$/.test(key) && alive(s)) sessions.set(key, { login: s.login, start: s.start, open: Number(s.open) || 0, admin: Number(s.admin) || 0 });
  } catch (error) { if (error.code !== "ENOENT") console.error("Konto: nie odczytano zapisanych logowań:", error.message); }
  function keepSessions() {
    const tmp = `${SAVED}.tmp-${process.pid}`;
    try {
      fs.rmSync(tmp, { force: true });
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries([...sessions].filter(([, s]) => alive(s)).map(([key, { login, start, open, admin }]) => [key, { login, start, open, admin }]))), { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, SAVED);
    } catch (error) { console.error("Konto: nie zapisano logowań:", error.message); }
  }

  const hash = (token) => crypto.createHash("sha256").update(token).digest("hex");
  const readProfile = (file) => { try { const p = JSON.parse(fs.readFileSync(file, "utf8")); return p && typeof p === "object" && !Array.isArray(p) ? p : {}; } catch { return {}; } };
  const own = (login) => readProfile(profileFile(login));

  function save(login, patch) {
    const file = profileFile(login), tmp = `${file}.tmp-${process.pid}`;
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(tmp, JSON.stringify({ ...own(login), ...patch }, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  // Kopia wzoru dla nowego użytkownika. Istniejącego profilu nie rusza. PIN-u ani roli z wzoru nigdy nie kopiuje.
  function ensureProfile(login) {
    if (login === DEFAULT || fs.existsSync(profileFile(login))) return;
    const { pin, rola, ...start } = own(DEFAULT);
    if (fs.existsSync(avatarFile(DEFAULT))) {
      fs.mkdirSync(path.join(DIR, login), { recursive: true, mode: 0o700 });
      fs.copyFileSync(avatarFile(DEFAULT), avatarFile(login));
    }
    save(login, { ...start, nazwa: login });
  }

  // Konto założone od nowa pod nazwą kogoś, kto kiedyś tu był: stary PIN nie może działać.
  function newAccount(login) {
    ensureProfile(login);
    if (own(login).pin) save(login, { pin: undefined });
    for (const [key, s] of sessions) if (s.login === login) sessions.delete(key);
    keepSessions();
  }

  // Raz: profile z dawnego config/profile.json i zdjęcia z config/avatary. Stare pliki zostają.
  function moveOld() {
    if (!fs.existsSync(profileFile(DEFAULT))) save(DEFAULT, { nazwa: "", kolor: COLORS[0] });
    for (const [login, profile] of Object.entries(readProfile(path.join(configDir, "profile.json")))) {
      if (!LOGIN.test(login) || login === DEFAULT || !profile || typeof profile !== "object" || fs.existsSync(profileFile(login))) continue;
      const photo = path.join(configDir, "avatary", `${login}.jpg`);
      if (fs.existsSync(photo)) {
        fs.mkdirSync(path.join(DIR, login), { recursive: true, mode: 0o700 });
        fs.copyFileSync(photo, avatarFile(login));
      }
      save(login, profile);
      console.log(`Konto: profil ${login} przeniesiony do ${path.join(DIR, login)}`);
    }
  }
  try { moveOld(); } catch (error) { console.error("Konto: nie udało się przygotować folderu profili:", error.message); }

  const pinHash = (pin, salt) => crypto.scryptSync(pin, Buffer.from(salt, "hex"), 32);
  const hasPin = (login) => /^[0-9a-f]{64}$/.test(own(login).pin?.skrot || "") && /^[0-9a-f]{32}$/.test(own(login).pin?.sol || "");
  // Otwarte: od ostatniej czynności nie minął czas bezczynności; w sesji administratora zawsze.
  const fresh = (time) => Date.now() < time + lockMs();
  const isOpen = (req, session) => isAdmin(req) || fresh(session.open);
  const isSuper = (login) => { try { const s = status(login); return s.admin && s.state === "active"; } catch { return false; } };

  // Superadmin po haśle albo swoim PIN-ie ma to samo, co po PIN-ie administratora, dopóki Zaplecze się nie zablokuje.
  function adminOpen(req) {
    const session = current(req);
    return session && fresh(session.admin) && isSuper(session.login) ? { start: session.admin, expiresAt: session.admin + lockMs() } : null;
  }
  // Czynność na stronie przedłuża tylko to, co jest jeszcze otwarte.
  function touch(req) {
    const session = current(req);
    if (!session || !(fresh(session.open) || fresh(session.admin))) return false;
    const entry = sessions.get(session.key);
    for (const what of ["open", "admin"]) if (fresh(entry[what])) entry[what] = Date.now();
    keepSessions();
    return true;
  }
  function lock(req) {
    const session = current(req);
    if (!session) return;
    Object.assign(sessions.get(session.key), { open: 0, admin: 0 });
    keepSessions();
  }
  function lockAll() { for (const s of sessions.values()) Object.assign(s, { open: 0, admin: 0 }); keepSessions(); }
  // Konto usunięte albo z nowym hasłem: koniec wszystkich jego zalogowań oprócz tego, które to zleciło.
  function endLogin(login, req) {
    const mine = current(req)?.key;
    for (const [key, s] of sessions) if (s.login === login && key !== mine) sessions.delete(key);
    keepSessions();
  }

  // Własny PIN zalogowanej osoby (wywołuje /api/admin/unlock, które liczy pomyłki): "admin" = całe Zaplecze, "user" = Profil, "" = nie pasuje.
  function openWithPin(req, pin, adminOnly) {
    const session = current(req);
    if (!session || !pin || pin.length > 64 || !hasPin(session.login)) return "";
    const { sol, skrot } = own(session.login).pin;
    if (!crypto.timingSafeEqual(pinHash(pin, sol), Buffer.from(skrot, "hex"))) return "";
    const what = isSuper(session.login) ? "admin" : "user";
    if (adminOnly && what !== "admin") return "";
    Object.assign(sessions.get(session.key), { open: Date.now(), admin: what === "admin" ? Date.now() : 0 });
    keepSessions();
    return what;
  }

  const tokenOf = (req) => /(?:^|;\s*)ifs_osoba=([A-Za-z0-9_-]{43})(?:;|$)/.exec(String(req.get("cookie") || ""))?.[1] || "";
  function current(req) {
    const token = tokenOf(req);
    const key = token && hash(token), entry = key && sessions.get(key);
    if (!entry) return null;
    if (!alive(entry)) { sessions.delete(key); return null; }
    return { key, ...entry };
  }

  function view(req, session) {
    if (!session) return { loggedIn: false };
    const profile = own(session.login);
    let avatar = "";
    try { avatar = `/api/user/avatar?v=${Math.round(fs.statSync(avatarFile(session.login)).mtimeMs)}`; } catch { /* bez zdjęcia — litera */ }
    let rights = { admin: false, state: "waiting", place: "" };
    try { rights = status(session.login); } catch (error) { console.error("Konto: nie odczytano uprawnień:", error.message); }
    return { ...rights, loggedIn: true, open: isOpen(req, session), hasPin: hasPin(session.login), avatar, login: session.login, name: typeof profile.nazwa === "string" && profile.nazwa ? profile.nazwa : session.login,
      color: COLORS.includes(profile.kolor) ? profile.kolor : COLORS[0], colors: COLORS, since: new Date(session.start).toISOString(),
      expiresAt: new Date(session.start + HOURS * 3600000).toISOString() };
  }

  const cookie = (res, token, age) => res.append("Set-Cookie", `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}`);
  const address = (req) => String(req.socket.remoteAddress || "").replace(/^::ffff:/, "");
  const lockLeft = (keys) => Math.max(0, ...keys.map((k) => (tries.get(k)?.until || 0) - Date.now()));

  function failed(keys) {
    if (tries.size > 2000) for (const [k, t] of tries) if (t.until < Date.now()) tries.delete(k);
    for (const k of keys) {
      const t = tries.get(k) || { fails: 0, locks: 0, until: 0 };
      t.fails += 1;
      if (t.fails >= FAILS) { t.fails = 0; t.until = Date.now() + Math.min(15, 2 ** t.locks) * 60000; t.locks += 1; }
      tries.set(k, t);
    }
  }

  // Sprawdzenie hasła z licznikiem pomyłek; true, gdy pasuje, w innym razie odpowiedź już poszła.
  async function verify(req, res, login, password) {
    const keys = [`adres:${address(req)}`, `login:${login}`], left = lockLeft(keys);
    if (left) { apiError(res, 429, "user_locked", "Za dużo pomyłek. Spróbuj później.", { minutes: Math.ceil(left / 60000) }); return false; }
    if (checking >= 5) { apiError(res, 503, "user_busy", "Trwa inne logowanie. Spróbuj za chwilę."); return false; }
    let result;
    checking += 1;
    try { result = LOGIN.test(login) && login !== DEFAULT && password && password.length <= 128 ? await checkSamba(login, password) : "bad"; } catch (error) {
      console.error("Konto: nie udało się zapytać Samby:", error.message);
      apiError(res, 502, "user_no_samba", "Samba na serwerze nie odpowiada.");
      return false;
    } finally { checking -= 1; }
    if (result === "ok") { keys.forEach((k) => tries.delete(k)); return true; }
    failed(keys);
    console.log(`Konto: nieudane logowanie ${JSON.stringify(login.slice(0, 40))} ${address(req)}`);
    if (result === "disabled") apiError(res, 403, "user_disabled", "To konto jest wyłączone.");
    else apiError(res, 403, "user_bad_login", "Zły login albo hasło.");
    return false;
  }

  const text = (value) => (typeof value === "string" ? value : "");
  const route = (work) => (req, res) => { res.set("Cache-Control", "no-store"); Promise.resolve(work(req, res)).catch((error) => {
    console.error("Konto:", error.message);
    if (!res.headersSent) apiError(res, 500, "user_error", "Nie udało się. Spróbuj jeszcze raz.");
  }); };
  const requireUser = (req, res, next) => {
    req.osoba = current(req);
    return req.osoba ? next() : apiError(res, 401, "user_logged_out", "Zaloguj się ponownie.");
  };
  const requireOpen = (req, res, next) => requireUser(req, res, () => (isOpen(req, req.osoba) ? next()
    : apiError(res, 403, "user_pin_needed", "Podaj swój PIN albo zaloguj się hasłem.")));

  app.get("/api/user/session", route((req, res) => res.json(view(req, current(req)))));

  app.post("/api/user/login", route(async (req, res) => {
    const login = text(req.body?.login).trim().toLowerCase();
    if (!(await verify(req, res, login, text(req.body?.password)))) return;
    ensureProfile(login);
    const old = current(req);
    if (old) sessions.delete(old.key);
    const now = Date.now();
    while (sessions.size >= SESSIONS) sessions.delete(sessions.keys().next().value);
    const token = crypto.randomBytes(32).toString("base64url"), entry = { login, start: now, open: now, admin: isSuper(login) ? now : 0 };
    sessions.set(hash(token), entry);
    keepSessions();
    cookie(res, token, HOURS * 3600);
    console.log(`Konto: zalogowano ${JSON.stringify(login)} ${address(req)}`);
    res.json(view(req, entry));
  }));

  // Nowy PIN bez pytania o stary (Darek 25.12.2026: „ktoś mógł zapomnieć”) — wystarczy otwarty Profil, a otwiera go też hasło.
  app.put("/api/user/pin", requireOpen, route((req, res) => {
    const pin = text(req.body?.pin).trim();
    if (pin.length < 4 || pin.length > 64) return apiError(res, 400, "pin_bad_format", "PIN: od 4 do 64 znaków.");
    const sol = crypto.randomBytes(16).toString("hex");
    save(req.osoba.login, { pin: { sol, skrot: pinHash(pin, sol).toString("hex") } });
    res.json(view(req, req.osoba));
  }));

  app.post("/api/user/logout", route((req, res) => {
    const session = current(req);
    if (session) sessions.delete(session.key);
    keepSessions();
    cookie(res, "", 0);
    res.json({ loggedIn: false });
  }));

  app.put("/api/user/profile", requireOpen, route((req, res) => {
    const name = text(req.body?.name).replace(/\s+/g, " ").trim(), color = text(req.body?.color);
    if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name) || !COLORS.includes(color)) return apiError(res, 400, "user_bad_name", "Nazwa: od 1 do 40 znaków.");
    save(req.osoba.login, { nazwa: name, kolor: color });
    res.json(view(req, req.osoba));
  }));

  // Avatar: każdy widzi i zmienia tylko swój. Przyjmujemy wyłącznie JPEG do 300 KB (przeglądarka zmniejsza zdjęcie sama).
  app.get("/api/user/avatar", requireUser, route((req, res) => {
    let image;
    try { image = fs.readFileSync(avatarFile(req.osoba.login)); } catch { return res.status(404).end(); }
    res.set({ "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" }).send(image);
  }));

  app.put("/api/user/avatar", requireOpen, route((req, res) => {
    const data = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(text(req.body?.image).slice(0, 420000))?.[1];
    const image = data ? Buffer.from(data, "base64") : Buffer.alloc(0);
    if (image.length < 100 || image.length > 300 * 1024 || image.readUIntBE(0, 3) !== 0xffd8ff) return apiError(res, 400, "user_bad_avatar", "Nie udało się odczytać zdjęcia.");
    const file = avatarFile(req.osoba.login), tmp = `${file}.tmp-${process.pid}`;
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, image);
    fs.renameSync(tmp, file);
    res.json(view(req, req.osoba));
  }));

  app.delete("/api/user/avatar", requireOpen, route((req, res) => {
    fs.rmSync(avatarFile(req.osoba.login), { force: true });
    res.json(view(req, req.osoba));
  }));

  // Zmiana własnego hasła: najpierw obecne, potem zlecenie dla serwera (to samo co w „Samba i sieć lokalna”).
  // Wynik widzi tylko ten, kto zlecił (/api/user/password/status). Inne zalogowania tej osoby kończą się od razu.
  app.post("/api/user/password", requireOpen, route(async (req, res) => {
    const next = text(req.body?.next);
    if (next.length < 6 || next.length > 128 || /[\r\n\u0000]/.test(next)) return apiError(res, 400, "user_short_password", "Nowe hasło: od 6 do 128 znaków.");
    if (!(await verify(req, res, req.osoba.login, text(req.body?.password)))) return;
    for (const [key, s] of sessions) if (s.login === req.osoba.login && key !== req.osoba.key) sessions.delete(key);
    keepSessions();
    if (changePassword(res, req.osoba.login, next)) sessions.get(req.osoba.key).job = true;
  }));

  app.get("/api/user/password/status", requireUser, route((req, res) => {
    const job = req.osoba.job ? jobStatus() : null;
    res.json(job?.rodzaj === "samba_konto_haslo" && [undefined, req.osoba.login].includes(job.zmienne?.login) ? job : { stan: "brak" });
  }));

  return { login: (req) => current(req)?.login || "", openWithPin, adminOpen, touch, lock, lockAll, endLogin, newAccount,
    profile: (login) => { const { nazwa, kolor } = own(login); return { name: typeof nazwa === "string" && nazwa ? nazwa : login, color: COLORS.includes(kolor) ? kolor : COLORS[0] }; } };
};
