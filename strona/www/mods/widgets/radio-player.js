// Odtwarzacz radia dla widżetu i strony modułu „Radio”. Chrome i Edge: strumień idzie przez serwer i trafia do <audio>
// kawałkami (MediaSource) — wprost potrafił tam nie ruszyć. Firefox i inne bez MediaSource dla MP3: wprost ze stacji.
window.IFRadio = window.IFRadio || (function () {
  // Te same trzy adresy zna serwer (www-helper/radio.js).
  const DIRECT = {
    rmf: "http://195.150.20.242:8000/rmf_fm",
    eska: "https://waw.ic.smcdn.pl/2380-1.mp3",
    zet: "https://hub.radiostream.pl/stream.pls?radio=8400&type=none&app=none&coding=mp3&redirect=true"
  };
  let audio = null;
  let abort = null;

  function stop() {
    abort?.abort();
    abort = null;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }

  async function feed(source, url, signal) {
    const buffer = source.addSourceBuffer("audio/mpeg");
    const idle = () => new Promise((done) => (buffer.updating ? buffer.addEventListener("updateend", done, { once: true }) : done()));
    const response = await fetch(url, { signal, cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error("koniec strumienia");
      await idle();
      buffer.appendBuffer(value);
      await idle();
      // Po dłuższym graniu zostaje tylko ostatnie pół minuty — inaczej bufor się zapcha.
      if (buffer.buffered.length && audio.currentTime - buffer.buffered.start(0) > 60) {
        buffer.remove(0, audio.currentTime - 30);
        await idle();
      }
    }
  }

  return {
    get loading() { return !audio || audio.readyState < 3; },
    set volume(value) { if (audio) audio.volume = value; },
    stop,
    play(id, volume, onError) {
      stop();
      if (!audio) audio = new Audio();
      const url = `/api/radio/${encodeURIComponent(id)}`;
      const mine = new AbortController();
      abort = mine;
      const fail = () => { if (abort === mine) onError(); };
      audio.volume = volume;
      audio.onerror = fail;
      if (window.MediaSource?.isTypeSupported("audio/mpeg")) {
        const source = new MediaSource();
        source.addEventListener("sourceopen", () => feed(source, url, mine.signal).catch(fail), { once: true });
        audio.src = URL.createObjectURL(source);
      } else {
        // Na stronie https przeglądarka nie zagra adresu http — wtedy przez serwer.
        audio.src = location.protocol === "https:" && DIRECT[id].startsWith("http:") ? url : DIRECT[id];
      }
      audio.play().catch((error) => { if (error.name !== "AbortError") fail(); });
    }
  };
})();
