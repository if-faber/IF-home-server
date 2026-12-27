// Radio: serwer przekazuje strumień stacji na adres strony (Darek 27.12.2026). Wprost ze stacji dźwięk potrafił
// nie ruszyć, a adres http nie zadziałałby na stronie https. Tylko te trzy stacje — żadnych adresów z zapytania.
const { Readable } = require("stream");

const STATIONS = {
  rmf: "http://195.150.20.242:8000/rmf_fm",
  eska: "https://waw.ic.smcdn.pl/2380-1.mp3",
  zet: "https://hub.radiostream.pl/stream.pls?radio=8400&type=none&app=none&coding=mp3&redirect=true"
};
const MAX_LISTENERS = 12;
let listeners = 0;

module.exports = function radio(app) {
  app.get("/api/radio/:id", async (req, res) => {
    const url = Object.hasOwn(STATIONS, req.params.id) ? STATIONS[req.params.id] : null;
    if (!url) return res.status(404).end();
    if (listeners >= MAX_LISTENERS) return res.status(503).end();
    listeners++;
    const abort = new AbortController();
    const slow = setTimeout(() => abort.abort(), 10000);
    res.on("close", () => { listeners--; abort.abort(); });
    try {
      const upstream = await fetch(url, { signal: abort.signal });
      clearTimeout(slow);
      if (!upstream.ok || !upstream.body) return res.status(502).end();
      res.writeHead(200, { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" });
      const stream = Readable.fromWeb(upstream.body);
      stream.on("error", () => res.destroy());
      stream.pipe(res);
    } catch {
      clearTimeout(slow);
      if (!res.headersSent && !res.destroyed) res.status(502).end();
    }
  });
};
