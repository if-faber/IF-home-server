// pliki-zasady.js — zasady dostępu do pojedynczych folderów i plików (Darek 27.12.2026).
// „deny” ukrywa pozycję i wszystko pod nią. „allow” to wyjątek wewnątrz ukrytego folderu; sama nie daje dostępu do folderów,
// których osoba nie ma. Wygrywa zasada najbliżej pliku; dla tej samej ścieżki zasada dla osoby przed zasadą „*” (wszyscy domownicy).
// Superadmina zasady nie dotyczą. Dotyczą IF-Plików; udziały w sieci (Samba) mają własne prawa.
const fs = require("fs");
const path = require("path");

module.exports = function zasady({ configDir }) {
  const FILE = path.join(configDir, "pliki-zasady.json");
  let cache = { mtime: -1, rules: {} };

  // Uszkodzony plik = błąd, a nie „brak zasad”.
  function read() {
    const stat = fs.statSync(FILE, { throwIfNoEntry: false });
    if (!stat) return {};
    if (stat.mtimeMs !== cache.mtime) {
      const rules = JSON.parse(fs.readFileSync(FILE, "utf8")).zasady;
      if (!rules || typeof rules !== "object" || Array.isArray(rules)) throw new Error("pliki-zasady.json: zła budowa pliku");
      cache = { mtime: stat.mtimeMs, rules };
    }
    return cache.rules;
  }
  function set(target, who, rule) {
    const rules = structuredClone(read());
    const entry = Object.hasOwn(rules, target) ? rules[target] : {};
    if (rule) entry[who] = rule; else delete entry[who];
    if (Object.keys(entry).length) rules[target] = entry; else delete rules[target];
    const tmp = `${FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify({ zasady: rules }, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, FILE);
    cache.mtime = -1;
  }
  function denied(login, target) {
    const rules = read();
    for (let at = target; at.length > 1; at = path.posix.dirname(at)) {
      if (!Object.hasOwn(rules, at)) continue;
      const rule = rules[at][login] || rules[at]["*"];
      if (rule) return rule === "deny";
    }
    return false;
  }
  // Czy w tym miejscu albo niżej są jakieś zasady (wtedy nie przenosimy i nie usuwamy — zasady by zostały bez pliku).
  const under = (target) => Object.keys(read()).some((key) => key === target || key.startsWith(`${target}/`));
  return { read, set, denied, under };
};
