// pliki-podglad.js — File Viewer jako część IF-Plików (Darek 26.12.2026): gotowe pliki leżą w obrazie strony (VIEWER_DIR) i idą spod /viewer/.
// Zawsze w zamkniętej ramce: otwierany plik ani program podglądu nie mają dostępu do strony i logowania, także gdy ktoś otworzy /viewer/ wprost.
const fs = require("fs");
const path = require("path");
const express = require("express");

const DIR = process.env.VIEWER_DIR || path.join(__dirname, "..", "viewer");
const SANDBOX = "sandbox allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals";
const PAGES = {
  "index.html": `${SANDBOX}; frame-ancestors 'self'`,
  "epub.html": `${SANDBOX}; frame-ancestors 'self'; default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'self'`
};

module.exports = function registerPodglad(app, { settings }) {
  app.use("/viewer", (req, res, next) => (settings().filesEnabled === true ? next() : res.status(404).end()), express.static(DIR, {
    setHeaders: (res, file) => {
      const name = path.relative(DIR, file);
      // Zamknięta ramka jest dla przeglądarki „obcym adresem”, więc jej pliki potrzebują zezwolenia. To program z internetu, bez danych użytkownika.
      res.set("Access-Control-Allow-Origin", "*").set("Cross-Origin-Resource-Policy", "cross-origin").set("X-Content-Type-Options", "nosniff").set("Referrer-Policy", "no-referrer");
      if (!/\.(m?js|css|wasm)$/.test(name)) res.set("Content-Security-Policy", PAGES[name] || SANDBOX);
      res.set("Cache-Control", name.startsWith(`assets${path.sep}`) ? "public, max-age=31536000, immutable" : /^[^/\\]+$/.test(name) ? "no-cache" : "public, max-age=86400");
    }
  }), (req, res) => res.status(404).end());
  return { ready: () => fs.existsSync(path.join(DIR, "index.html")) };
};
