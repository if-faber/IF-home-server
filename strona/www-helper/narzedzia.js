// Narzędzia: biblioteka promptów i galeria obrazków (Darek 28–31.12.2026), część serwera strony pod /api/narzedzia.
// GET/POST /prompty, PUT/DELETE /prompty/:id, POST /prompty/:id/obrazy, DELETE /prompty/:id/obrazy/:plik, GET /obrazy/:plik,
// galeria i jej układ niżej. Dane leżą w CONFIG_DIR/narzedzia, więc obejmuje je kopia ustawień strony.
const fs = require("fs"), path = require("path"), crypto = require("crypto");

module.exports = function narzedzia(DATA) {
const PLIK = path.join(DATA, "prompty.json");
const czytaj = () => JSON.parse(fs.readFileSync(PLIK, "utf8"));
const zapisz = l => { fs.writeFileSync(PLIK + ".tmp", JSON.stringify(l, null, 1)); fs.renameSync(PLIK + ".tmp", PLIK); };
const POLA = ["tytul", "agent", "kategoria", "opis", "prompt"];
const OBRAZY = path.join(DATA, "obrazy"), MAKS = 15 * 1024 * 1024;
fs.mkdirSync(OBRAZY, { recursive: true });
const TYPY = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
// Rozpoznanie po pierwszych bajtach, nie po nazwie.
const rodzaj = b => b.subarray(0, 4).toString("hex") === "89504e47" ? "png" : b.subarray(0, 3).toString("hex") === "ffd8ff" ? "jpg"
  : b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP" ? "webp" : b.toString("latin1", 0, 4) === "GIF8" ? "gif" : null;
const skasuj = plik => fs.rmSync(`${OBRAZY}/${plik}`, { force: true });

// Galeria obrazków (Darek 30.12.2026): foldery to zwykłe katalogi w „galeria”, pliki zachowują nazwy.
// GET /galeria, POST /galeria/:folder (założenie folderu), POST /galeria/:folder/:plik (sam plik),
// PUT /galeria/:folder/:plik {folder} (przeniesienie), GET /galeria/:folder/:plik.
// Nic nie jest kasowane: usunięcie na stronie to przeniesienie do „Kosza”.
const GALERIA = path.join(DATA, "galeria");
for (const f of ["Do segregacji", "Kosz"]) fs.mkdirSync(`${GALERIA}/${f}`, { recursive: true });
if (!fs.existsSync(PLIK)) zapisz([]);
const dobra = n => typeof n === "string" && n.length > 0 && n.length <= 120 && !/^\.|[\/\\\x00-\x1f]/.test(n);
function wolna(folder, nazwa) {
  const m = nazwa.match(/^(.*?)(\.[^.]*)?$/);
  let n = nazwa, i = 2;
  while (fs.existsSync(`${GALERIA}/${folder}/${n}`)) n = `${m[1]} (${i++})${m[2] || ""}`;
  return n;
}
function galeria(req, res, odp) {
  let cz;
  try { cz = req.url.split("/").slice(2).map(decodeURIComponent); } catch { return odp(400, { blad: "Zła nazwa" }); }
  if (cz.length > 2 || !cz.every(dobra)) return odp(400, { blad: "Zła nazwa" });
  const [folder, nazwa] = cz;
  if (req.method === "GET" && !folder) {
    const foldery = fs.readdirSync(GALERIA, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
    const pliki = foldery.flatMap(f => fs.readdirSync(`${GALERIA}/${f}`).filter(dobra).map(n => {
      const st = fs.statSync(`${GALERIA}/${f}/${n}`);
      return { folder: f, nazwa: n, czas: st.mtimeMs, rozmiar: st.size };
    }));
    return odp(200, { foldery, pliki });
  }
  if (req.method === "GET" && nazwa) {
    return fs.readFile(`${GALERIA}/${folder}/${nazwa}`, (blad, b) => {
      if (blad || !rodzaj(b)) return odp(404, { blad: "Nie ma" });
      res.writeHead(200, { "Content-Type": TYPY[rodzaj(b)], "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" });
      res.end(b);
    });
  }
  if (req.method === "POST" && folder && !nazwa) {
    fs.mkdirSync(`${GALERIA}/${folder}`, { recursive: true });
    return odp(200, {});
  }
  if ((req.method === "POST" || req.method === "PUT") && nazwa) {
    const czesci = []; let ile = 0;
    req.on("data", c => { ile += c.length; if (ile <= MAKS) czesci.push(c); });
    return req.on("end", () => {
      try {
        if (ile > MAKS) return odp(413, { blad: "Obrazek ma ponad 15 MB" });
        const b = Buffer.concat(czesci);
        if (req.method === "POST") {
          if (!rodzaj(b)) return odp(415, { blad: "Tylko PNG, JPG, WEBP lub GIF" });
          if (!fs.existsSync(`${GALERIA}/${folder}`)) return odp(404, { blad: "Nie ma takiego folderu" });
          fs.writeFileSync(`${GALERIA}/${folder}/${wolna(folder, nazwa)}`, b, { flag: "wx" });
          return odp(200, {});
        }
        const cel = JSON.parse(b.toString("utf8")).folder;
        if (!dobra(cel) || !fs.existsSync(`${GALERIA}/${cel}`)) return odp(404, { blad: "Nie ma takiego folderu" });
        if (!fs.existsSync(`${GALERIA}/${folder}/${nazwa}`)) return odp(404, { blad: "Tego obrazka już nie ma" });
        if (cel !== folder) fs.renameSync(`${GALERIA}/${folder}/${nazwa}`, `${GALERIA}/${cel}/${wolna(cel, nazwa)}`);
        odp(200, {});
      } catch (e) { console.error(e); odp(500, { blad: "Błąd zapisu" }); }
    });
  }
  odp(405, { blad: "Nie można" });
}

return (req, res) => {
  const odp = (kod, dane) => { res.writeHead(kod, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(dane === undefined ? "" : JSON.stringify(dane)); };
  // Zmiany tylko z tej samej strony: obca witryna otwarta w przeglądarce nie może pisać do serwera w domu.
  const skad = req.headers.origin;
  if (skad && !["GET", "HEAD"].includes(req.method)) {
    let ok = false;
    try { ok = new URL(skad).host === req.headers.host; } catch {}
    if (!ok) return odp(403, { blad: "Obca strona" });
  }
  // Układ kategorii galerii: co pod czym i w jakiej kolejności. Pliki zostają w swoich folderach (31.12.2026).
  if (req.url === "/galeria-uklad") {
    const UKLAD = path.join(DATA, "galeria-uklad.json");
    if (req.method === "GET") {
      try { return odp(200, JSON.parse(fs.readFileSync(UKLAD, "utf8"))); } catch { return odp(200, { nad: {}, kolejnosc: [] }); }
    }
    if (req.method !== "PUT") return odp(405, { blad: "Nie można" });
    let t = "";
    req.setEncoding("utf8");
    req.on("data", c => { t += c; if (t.length > 100000) req.destroy(); });
    return req.on("end", () => {
      try {
        const d = JSON.parse(t), nad = {};
        for (const [k, v] of Object.entries(d.nad || {})) if (dobra(k) && dobra(v) && k !== v) nad[k] = v;
        const kolejnosc = (Array.isArray(d.kolejnosc) ? d.kolejnosc : []).filter(dobra);
        fs.writeFileSync(UKLAD + ".tmp", JSON.stringify({ nad, kolejnosc }, null, 1)); fs.renameSync(UKLAD + ".tmp", UKLAD);
        odp(200, {});
      } catch (e) { console.error(e); odp(400, { blad: "Zły układ" }); }
    });
  }
  if (/^\/galeria(\/|$)/.test(req.url)) {
    try { return galeria(req, res, odp); } catch (e) { console.error(e); return odp(500, { blad: "Błąd" }); }
  }
  const plik = req.url.match(/^\/obrazy\/([\w-]+\.(png|jpg|webp|gif))$/);
  if (plik && req.method === "GET") {
    return fs.readFile(`${OBRAZY}/${plik[1]}`, (blad, b) => {
      if (blad) return odp(404, { blad: "Nie ma" });
      res.writeHead(200, { "Content-Type": TYPY[plik[2]], "X-Content-Type-Options": "nosniff", "Cache-Control": "max-age=31536000" });
      res.end(b);
    });
  }
  const o = req.url.match(/^\/prompty\/([\w-]+)\/obrazy(?:\/([\w-]+\.\w+))?$/);
  if (o && req.method === "POST" && !o[2]) {
    if (!/^image\//.test(req.headers["content-type"] || "")) return odp(415, { blad: "To nie jest obrazek" });
    const czesci = []; let ile = 0;
    req.on("data", c => { ile += c.length; if (ile <= MAKS) czesci.push(c); });
    return req.on("end", () => {
      try {
        if (ile > MAKS) return odp(413, { blad: "Obrazek ma ponad 15 MB" });
        const b = Buffer.concat(czesci), typ = rodzaj(b);
        if (!typ) return odp(415, { blad: "Tylko PNG, JPG, WEBP lub GIF" });
        const lista = czytaj(), p = lista.find(x => x.id === o[1]);
        if (!p) return odp(404, { blad: "Tego promptu już nie ma" });
        const nazwa = `${crypto.randomUUID()}.${typ}`;
        fs.writeFileSync(`${OBRAZY}/${nazwa}`, b);
        p.obrazy = [...(p.obrazy || []), nazwa];
        zapisz(lista); odp(200, {});
      } catch (e) { console.error(e); odp(500, { blad: "Błąd zapisu" }); }
    });
  }
  if (o && req.method === "DELETE" && o[2]) {
    try {
      const lista = czytaj(), p = lista.find(x => x.id === o[1]);
      if (!p || !(p.obrazy || []).includes(o[2])) return odp(404, { blad: "Tego obrazka już nie ma" });
      p.obrazy = p.obrazy.filter(x => x !== o[2]);
      zapisz(lista); skasuj(o[2]); return odp(200, {});
    } catch (e) { console.error(e); return odp(500, { blad: "Błąd zapisu" }); }
  }
  const m = req.url.match(/^\/prompty(?:\/([\w-]+))?$/);
  if (!m) return odp(404, { blad: "Nie ma" });
  let tresc = "";
  req.setEncoding("utf8");
  req.on("data", c => { tresc += c; if (tresc.length > 200000) req.destroy(); });
  req.on("end", () => {
    try {
      const lista = czytaj(), id = m[1];
      if (req.method === "GET" && !id) return odp(200, lista);
      const i = lista.findIndex(p => p.id === id);
      if (req.method === "DELETE" && id) {
        if (i < 0) return odp(404, { blad: "Tego promptu już nie ma" });
        const [stary] = lista.splice(i, 1); zapisz(lista); (stary.obrazy || []).forEach(skasuj); return odp(200, {});
      }
      if ((req.method === "POST" && !id) || (req.method === "PUT" && id)) {
        if (!/^application\/json/.test(req.headers["content-type"] || "")) return odp(415, { blad: "Zły format" });
        const d = JSON.parse(tresc), nowe = {};
        for (const p of POLA) nowe[p] = String(d[p] ?? "").trim();
        if (!nowe.tytul || !nowe.prompt) return odp(400, { blad: "Wpisz nazwę i treść promptu" });
        if (id && i < 0) return odp(404, { blad: "Tego promptu już nie ma" });
        if (id) lista[i] = { ...lista[i], ...nowe };
        else lista.unshift({ id: crypto.randomUUID(), ...nowe });
        zapisz(lista); return odp(200, {});
      }
      odp(405, { blad: "Nie można" });
    } catch (e) { console.error(e); odp(500, { blad: "Błąd zapisu" }); }
  });
};
};
