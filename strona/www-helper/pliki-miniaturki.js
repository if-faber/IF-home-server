// pliki-miniaturki.js — miniaturki zdjęć i filmów w module „Pliki” (Darek 25.12.2026), wzór: FileBrowser Quantum.
// ffmpeg robi mały obrazek przy pierwszym wejściu do folderu, gotowy zostaje na dysku. Zmieniony plik dostaje nową miniaturkę.
// Ustawienia w compose: PLIKI_FFMPEG (program), PLIKI_MINIATURY (folder na gotowe). Bez nich widać tylko małe obrazki, w oryginale.
// Program potrzebuje protokołu „fd:” (ffmpeg 6.1 albo nowszy).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const SIDE = 320;                             // dłuższy bok miniaturki
const AT_ONCE = 2;                            // tyle programów naraz, żeby serwer nie stanął
const TIMEOUT_MS = 20 * 1000;
const RESULT_MAX = 2 * 1024 * 1024;
const IMAGE_MAX = 100 * 1024 * 1024;
const STORE_MAX = 500 * 1024 * 1024;          // gdy gotowych jest więcej, znikają najstarsze (do 400 MB)
const STORE_KEEP = 400 * 1024 * 1024;
const CHECK_EVERY = 200;
const IMAGES = new Set("jpg jpeg png gif webp avif bmp tif tiff heic heif psd".split(" "));
const FILMS = new Set("mp4 m4v mov webm mkv avi wmv mpg mpeg ts mts m2ts flv 3gp".split(" "));
// Tylko zwykłe zdjęcia i filmy. Bez list odtwarzania: taki „film” mógłby kazać programowi otworzyć inny plik albo adres.
const FORMATS = "mov,matroska,avi,asf,flv,mpeg,mpegts,jpeg_pipe,jpeg_mpf,mjpeg,image2,png_pipe,apng,webp_pipe,webp_anim,gif,bmp_pipe,tiff_pipe,psd_pipe";

module.exports = function miniaturki({ limited }) {
  const PROGRAM = process.env.PLIKI_FFMPEG || "", STORE = process.env.PLIKI_MINIATURY || "";
  const ready = (() => {
    if (!PROGRAM || !STORE) return false;
    try { fs.accessSync(PROGRAM, fs.constants.X_OK); fs.mkdirSync(STORE, { recursive: true, mode: 0o700 }); return true; } catch (error) {
      console.error("Pliki, miniaturki wyłączone:", error.message);
      return false;
    }
  })();
  const jobs = new Map(), failed = new Set(), queue = [];
  let running = 0, made = 0;

  const kind = (ext) => (IMAGES.has(ext) ? "image" : FILMS.has(ext) ? "film" : "");
  const can = (ext, size) => ready && size > 0 && Boolean(kind(ext)) && (kind(ext) === "film" || size <= IMAGE_MAX);

  function next() {
    while (running < AT_ONCE && queue.length) {
      const { work, wanted, resolve, reject } = queue.shift();
      if (!wanted()) { resolve(null); continue; }              // ktoś już wyszedł z folderu
      running += 1;
      work().then(resolve, reject).finally(() => { running -= 1; next(); });
    }
  }
  const inQueue = (work, wanted) => new Promise((resolve, reject) => { queue.push({ work, wanted, resolve, reject }); next(); });

  // Program czyta już otwarty plik (uchwyt 3), nie zna jego ścieżki i działa bez uprawnień administratora.
  async function run(handle, start) {
    // Osobne otwarcie tego samego pliku na każde podejście: program zostawia uchwyt na końcu, następny zacząłby od końca.
    const own = await limited(fs.promises.open(`/proc/self/fd/${handle.fd}`, "r"));
    try { return await runOn(own.fd, start); } finally { await own.close(); }
  }

  function runOn(fd, start) {
    return new Promise((resolve, reject) => {
      const args = ["-nostdin", "-v", "error", "-threads", "2", "-max_pixels", "200000000", "-protocol_whitelist", "fd", "-format_whitelist", FORMATS,
        ...(start ? ["-ss", String(start)] : []), "-fd", "3", "-i", "fd:", "-an", "-sn", "-dn", "-frames:v", "1",
        "-vf", `scale='min(${SIDE},iw)':'min(${SIDE},ih)':force_original_aspect_ratio=decrease`,
        "-protocol_whitelist", "pipe", "-c:v", "libwebp", "-quality", "75", "-f", "image2pipe", "pipe:1"];
      const child = spawn(PROGRAM, args, { stdio: ["ignore", "pipe", "ignore", fd], env: {}, cwd: "/", ...(process.getuid() === 0 ? { uid: 65534, gid: 65534 } : {}) });
      const parts = [];
      let size = 0, late = false;
      const timer = setTimeout(() => { late = true; child.kill("SIGKILL"); }, TIMEOUT_MS);
      child.stdout.on("data", (part) => { parts.push(part); if ((size += part.length) > RESULT_MAX) child.kill("SIGKILL"); });
      child.on("error", (error) => { clearTimeout(timer); reject(error); });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (late) return reject(new Error("za długo"));
        resolve(code === 0 && size > 0 ? Buffer.concat(parts) : null);
      });
    });
  }

  async function prune() {
    const all = [];
    for (const dir of await fs.promises.readdir(STORE).catch(() => [])) {
      if (!/^[0-9a-f]{2}$/.test(dir)) continue;
      for (const name of await fs.promises.readdir(path.join(STORE, dir)).catch(() => [])) {
        const file = path.join(STORE, dir, name), stat = /^[0-9a-f]{40}\.webp(\.tmp)?$/.test(name) && await fs.promises.lstat(file).catch(() => null);
        if (stat) all.push({ file, size: stat.size, time: stat.mtimeMs });
      }
    }
    let total = all.reduce((sum, one) => sum + one.size, 0);
    if (total <= STORE_MAX) return;
    for (const one of all.sort((a, b) => a.time - b.time)) {
      if (total <= STORE_KEEP) break;
      await fs.promises.unlink(one.file).catch(() => {});
      total -= one.size;
    }
  }

  // Miniaturka otwartego pliku albo null. Uchwyt zamyka ten, kto pyta.
  async function get({ handle, stat, real, ext, wanted }) {
    const key = crypto.createHash("sha1").update(`1\0${SIDE}\0${real}\0${stat.size}\0${stat.mtimeMs}`).digest("hex");
    const dir = path.join(STORE, key.slice(0, 2)), file = path.join(dir, `${key}.webp`);
    const old = await fs.promises.readFile(file).catch(() => null);
    if (old) return old;
    if (failed.has(key)) return null;
    if (jobs.has(key)) return jobs.get(key);
    const job = inQueue(async () => {
      await limited(handle.read(Buffer.alloc(1), 0, 1, 0));    // wyłączony NAS: błąd po 8 s, zanim ruszy program
      let data = await run(handle, kind(ext) === "film" ? 3 : 0);
      if (!data && kind(ext) === "film") data = await run(handle, 0);      // film krótszy niż 3 sekundy
      if (!data) {
        if (failed.size > 5000) failed.clear();
        failed.add(key);
        return null;
      }
      try {
        await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
        await fs.promises.writeFile(`${file}.tmp`, data, { mode: 0o600 });
        await fs.promises.rename(`${file}.tmp`, file);
        if ((made += 1) % CHECK_EVERY === 0) prune().catch(() => {});
      } catch (error) { console.error("Pliki, miniaturki:", error.message); }
      return data;
    }, wanted).finally(() => jobs.delete(key));
    jobs.set(key, job);
    return job;
  }

  if (ready) prune().catch(() => {});
  return { ready, can, get };
};
