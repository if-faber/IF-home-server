// pliki-dziennik.js — dziennik IF-Plików (Darek 25.12.2026: „musi robić logi”).
// Wpis powstaje w jednym miejscu dla każdej operacji na plikach, udanej i nieudanej: config/pliki-dziennik/RRRR-MM.jsonl
// (jedna linia = jedna operacja, 12 ostatnich miesięcy) i to samo w logach kontenera.
// Zmiany i błędy trafiają też do powiadomień „Pliki”; samo otwarcie i pobranie jest tylko w dzienniku.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MONTHS = 12;
const RECENT = 500;                    // tyle ostatnich wpisów trzymamy w pamięci (lista w Zapleczu i powiadomienia)
const TAIL = 512 * 1024;
const NOTIFY_DAYS = 30;
const ACTIONS = {
  "POST /otworz": "open", "GET /tekst": "edit", "GET /pobierz": "download", "POST /zapisz": "save", "POST /nowy": "new_file",
  "POST /nazwa": "rename", "POST /przenies": "move", "POST /kopiuj": "copy", "POST /wybor": "folder_add",
  "POST /zasady": "access_rules", "POST /uzytkownicy": "user_rights", "POST /udostepnij": "share", "POST /udostepnij/koniec": "unshare",
  "POST /usun": "delete", "POST /wgraj/start": "upload", "PUT /wgraj/kawalek": "upload", "POST /wgraj/koniec": "upload", "POST /kosz/przywroc": "restore", "POST /kosz/usun": "purge"
};
const READS = ["open", "edit", "download"];
const QUIET = ["files_exists", "files_exists_folder", "files_upload_again", "files_upload_busy"];   // zwykłe pytania w trakcie wgrywania

module.exports = function dziennik({ configDir, folderPath, who = () => "" }) {
  const DIR = path.join(configDir, "pliki-dziennik");
  const FILE = /^\d{4}-\d{2}\.jsonl$/;
  let recent = [];                     // od najstarszego
  let broken = "";                     // od kiedy dziennika nie da się zapisać

  const files = () => { try { return fs.readdirSync(DIR).filter((f) => FILE.test(f)).sort(); } catch { return []; } };

  function tail(file) {
    let fd;
    try {
      fd = fs.openSync(path.join(DIR, file), "r");
      const { size } = fs.fstatSync(fd), start = Math.max(0, size - TAIL), data = Buffer.alloc(size - start);
      fs.readSync(fd, data, 0, data.length, start);
      const lines = data.toString("utf8").split("\n");
      if (start) lines.shift();        // pierwsza linia może być ucięta
      return lines.map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter((e) => e && typeof e.id === "string");
    } catch { return []; } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  for (const file of files().slice(-2)) recent.push(...tail(file));
  recent = recent.slice(-RECENT);

  function add(entry) {
    const now = new Date();
    const full = { id: crypto.randomBytes(8).toString("hex"), czas: now.toISOString(), ...entry };
    recent.push(full);
    if (recent.length > RECENT) recent = recent.slice(-RECENT);
    console.log(`IF-Pliki: ${full.akcja} ${JSON.stringify(full.plik)}${full.cel ? ` -> ${JSON.stringify(full.cel)}` : ""} ${full.wynik}${full.kod ? ` (${full.kod})` : ""} ${full.kto ? `${full.kto} ` : ""}${full.adres}`);
    try {
      fs.mkdirSync(DIR, { recursive: true, mode: 0o750 });
      const file = `${now.toISOString().slice(0, 7)}.jsonl`;
      const fresh = !fs.existsSync(path.join(DIR, file));
      fs.appendFileSync(path.join(DIR, file), `${JSON.stringify(full)}\n`, { mode: 0o640 });
      broken = "";
      if (fresh) for (const old of files().slice(0, -MONTHS)) fs.unlinkSync(path.join(DIR, old));
    } catch (error) {
      if (!broken) broken = full.czas;
      console.error("IF-Pliki: dziennika nie da się zapisać:", error.message);
    }
  }

  const short = (value) => String(value ?? "").slice(0, 1000);
  const place = (req, folder, rel) => {
    const found = folderPath(short(folder), req, short(rel));
    return found ? path.posix.join(found.base, path.posix.normalize(`/${found.rel}`)).replace(/\/$/, "") : short(rel);
  };

  // Przed trasami /api/pliki: po odpowiedzi zapisuje, co się stało. Odmowa bez logowania albo PIN-u nie trafia do dziennika.
  function watch(req, res, next) {
    let action = ACTIONS[`${req.method} ${req.path}`];
    if (!action) return next();
    // Ciąg dalszy tego samego pobierania (wznowienie) to nie nowa operacja.
    if (action === "download" && /^bytes=(?!0-)/.test(req.get("range") || "")) return next();
    const from = ["GET", "PUT"].includes(req.method) ? req.query : req.body || {};
    const step = action === "upload" && req.path !== "/wgraj/koniec";   // z kroków pośrednich w dzienniku zostają tylko błędy
    // Ścieżki zapamiętane od razu: przy usuwaniu folderu z listy po odpowiedzi już go nie ma.
    const file = place(req, from.f, from.p);
    let target = "";
    let item = file;
    if (action === "folder_add") {
      if (from.remove) { action = "folder_remove"; item = folderPath(short(from.remove), req, "")?.base || short(from.remove); } else item = short(from.add);
    } else if (action === "new_file") {
      if (from.dir === true) action = "new_folder";
      item = path.posix.join(file, short(from.name));
    } else if (action === "user_rights") item = short(from.login);
    else if (action === "upload") item = path.posix.join(file, short(from.rel));
    else if (action === "rename") target = path.posix.join(path.posix.dirname(file), short(from.name));
    else if (action === "move" || action === "copy") target = place(req, from.tf, from.tp);
    let answer = null;
    const person = who(req);           // zalogowany domownik (konto.js); przy wyborze folderów w Zapleczu może go nie być
    const json = res.json.bind(res);
    res.json = (body) => { answer = body; return json(body); };
    res.once("close", () => {
      const code = String(answer?.code || "");
      if (res.statusCode >= 400 && !code.startsWith("files_")) return;
      const failed = res.statusCode >= 400;
      if ((step && (!failed || QUIET.includes(code))) || answer?.skipped || QUIET.includes(code)) return;
      if (action === "upload" && answer?.name) item = path.posix.join(path.posix.dirname(item), answer.name);
      if ((action === "move" || action === "copy") && target) target = path.posix.join(target, answer?.name || path.posix.basename(file));
      if (answer?.path && (action === "restore" || action === "purge")) item = path.posix.join(folderPath(short(from.f), req, short(from.p))?.base || "", answer.path);   // kosz: dawne miejsce rzeczy
      add({ akcja: action, plik: item, ...(target ? { cel: target } : {}), wynik: failed ? "blad" : res.writableFinished ? "ok" : "przerwane",
        ...(failed ? { kod: code } : {}), ...(person ? { kto: person } : {}), adres: String(req.socket.remoteAddress || "").replace(/^::ffff:/, "") });
    });
    next();
  }

  // Wpisy dla Zaplecza, od najnowszego.
  function list(filter) {
    const keep = filter === "changes" ? (e) => !READS.includes(e.akcja) : filter === "errors" ? (e) => e.wynik !== "ok" : () => true;
    return recent.filter(keep).reverse();
  }

  // Cały zapisany dziennik (12 miesięcy), od najnowszego.
  function all() {
    const out = [];
    for (const file of files()) {
      let text = "";
      try { text = fs.readFileSync(path.join(DIR, file), "utf8"); } catch { continue; }
      for (const line of text.split("\n")) { try { const e = JSON.parse(line); if (typeof e.id === "string") out.push(e); } catch { /* pusta albo ucięta linia */ } }
    }
    return out.reverse();
  }

  // Powiadomienia: zmiany i błędy z 30 dni. Kolejne zapisy tego samego pliku to jeden wpis (z numerem ostatniego).
  function notifications() {
    const since = new Date(Date.now() - NOTIFY_DAYS * 86400000).toISOString();
    const seen = new Set(), out = [];
    for (const e of list("all")) {
      if (e.czas < since || (READS.includes(e.akcja) && e.wynik !== "blad")) continue;
      // Wgranie całego folderu to jedno powiadomienie, nie setki.
      const key = `${e.akcja}|${e.akcja === "upload" ? `${path.posix.dirname(e.plik)}|${e.kto || ""}` : e.plik}|${e.kod || ""}`;
      if (e.akcja === "save" || e.akcja === "upload" || e.wynik === "blad") { if (seen.has(key)) continue; seen.add(key); }
      out.push({ id: `plik:${e.id}`, kind: "files", action: e.akcja, path: e.plik, target: e.cel || "", code: e.kod || "",
        important: e.wynik === "blad" && ["files_write_error", "files_no_space", "files_error"].includes(e.kod), failed: e.wynik !== "ok", time: e.czas });
    }
    if (broken) out.unshift({ id: `plik:dziennik-${broken}`, kind: "files", action: "log_broken", path: DIR, target: "", code: "", important: true, failed: true, time: broken });
    return out;
  }

  return { watch, list, all, notifications };
};
