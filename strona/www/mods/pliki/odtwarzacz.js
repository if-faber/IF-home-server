// mods/pliki/odtwarzacz.js — filmy i muzyka (Darek 26.12.2026: tak jak w Quantum). Plyr (MIT, ./odtwarzacz), plik idzie strumieniem:
// gra od razu, przewija się i nie pobiera w całości. Napisy: plik .srt albo .vtt o tej samej nazwie w tym samym folderze.
let plPlayer = null, plPlayerLoad = null;

function plPlayerClose() {
  const { player, urls } = plPlayer || {};
  plPlayer = null;
  urls?.forEach((url) => URL.revokeObjectURL(url));
  if (!player) return;
  try { player.media.removeAttribute("src"); player.media.load(); player.destroy(); } catch {}   // zatrzymuje dźwięk i pobieranie
}

function plPlayerScript() {
  plPlayerLoad ||= new Promise((done, reject) => {
    const style = document.createElement("link"), script = document.createElement("script");
    style.rel = "stylesheet";
    style.href = "./odtwarzacz/plyr.css?v=3.8.5";
    script.src = "./odtwarzacz/plyr.min.js?v=3.8.5";
    script.onload = done;
    script.onerror = () => { plPlayerLoad = null; reject(new Error(t("mods.pliki.no_play"))); };
    document.head.append(style, script);
  });
  return plPlayerLoad;
}

// Napisy z plików obok: film.srt, film.pl.srt, film.vtt. Polskie litery ze starych plików poprawia serwer.
async function plSubtitles(item, media, urls) {
  const base = item.name.replace(/\.[^.]+$/, "").toLowerCase();
  const files = plState.items.filter((other) => !other.dir && /\.(srt|vtt)$/i.test(other.name) && other.size < 5e6
    && (other.name.toLowerCase().replace(/\.[^.]+$/, "") === base || other.name.toLowerCase().startsWith(`${base}.`)));
  for (const file of files.slice(0, 8)) {
    try {
      const data = await request("/api/pliki/otworz", { method: "POST", body: JSON.stringify({ f: plState.folder.id, p: plJoin(plState.rel, file.name) }) });
      const answer = await fetch(data.path);
      if (!answer.ok) continue;
      let text = (await answer.text()).replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
      if (!/^WEBVTT/.test(text)) text = `WEBVTT\n\n${text.replace(/(\d{1,2}:\d\d:\d\d),(\d{1,3})/g, "$1.$2")}`;
      const track = document.createElement("track"), code = /\.([a-z]{2,3})\.[^.]+$/i.exec(file.name)?.[1]?.toLowerCase() || "";
      track.kind = "captions";
      track.srclang = code || document.documentElement.lang || "pl";
      track.label = code ? code.toUpperCase() : t("mods.pliki.player_captions");
      track.src = URL.createObjectURL(new Blob([text], { type: "text/vtt" }));
      urls.push(track.src);
      media.append(track);
    } catch { /* bez tych napisów film i tak się odtworzy */ }
  }
}

// Dwa szybkie dotknięcia po lewej albo prawej stronie filmu: 10 sekund w tył albo w przód.
function plDoubleTap(box, player) {
  let last = 0, side = 0;
  box.addEventListener("touchend", (event) => {
    if (event.target.closest(".plyr__controls, .plyr__menu")) return;
    const area = box.getBoundingClientRect(), x = (event.changedTouches[0].clientX - area.left) / area.width, now = Date.now(), where = x < 0.35 ? -1 : x > 0.65 ? 1 : 0;
    if (where && where === side && now - last < 350) {
      event.preventDefault();
      if (where < 0) player.rewind(10); else player.forward(10);
    }
    last = now; side = where;
  }, { passive: false });
}

async function plPlay(data, item, body, turn, note) {
  const media = document.createElement(data.media), box = document.createElement("div"), urls = [];
  await Promise.all([plPlayerScript(), data.media === "video" ? plSubtitles(item, media, urls) : null]);
  if (turn !== plState.openTurn) return urls.forEach((url) => URL.revokeObjectURL(url));
  box.className = `pl-player is-${data.media}`;
  media.controls = true;
  media.playsInline = true;
  media.preload = "metadata";
  media.src = data.path;
  media.addEventListener("error", () => {
    if (turn !== plState.openTurn || !plPlayer) return;
    plPlayerClose();
    note(t("mods.pliki.no_play"));
  });
  box.append(media);
  body.replaceChildren(box);
  const words = ["play", "pause", "rewind", "fastForward", "seek", "seekLabel", "currentTime", "duration", "volume", "mute", "unmute", "enableCaptions", "disableCaptions", "enterFullscreen", "exitFullscreen", "captions", "settings", "pip", "menuBack", "speed", "normal", "disabled", "played", "buffered"];
  const phone = matchMedia("(max-width: 760px), (pointer: coarse)").matches;
  const player = new Plyr(media, {
    controls: ["play-large", ...(phone ? [] : ["rewind"]), "play", ...(phone ? [] : ["fast-forward"]), "progress", "current-time", "duration", "mute", "volume", "captions", ...(data.media === "video" ? ["pip"] : []), "settings", ...(data.media === "video" ? ["fullscreen"] : [])],
    settings: ["captions", "speed"], speed: { selected: 1, options: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] }, seekTime: 10, hideControls: true,
    keyboard: { focused: true, global: true }, tooltips: { controls: true, seek: true }, captions: { active: false, language: media.querySelector("track")?.srclang || "auto", update: true },
    fullscreen: { enabled: true, fallback: true, iosNative: true }, iconUrl: "./odtwarzacz/plyr.svg", blankVideo: "",
    i18n: Object.fromEntries(words.map((word) => [word, t(`mods.pliki.player_${word}`)]))
  });
  plPlayer = { player, urls };
  if (data.media === "video") plDoubleTap(box, player);
  Promise.resolve(player.play()).catch(() => {});               // przeglądarka może chcieć osobnego kliknięcia
}
