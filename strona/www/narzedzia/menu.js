// Menu po lewej, wspólne dla wszystkich Narzędzi (Darek 30.12.2026). Nowe narzędzie = nowa linia w POZYCJE.
(() => {
  const OBRAZ = '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>';
  const POZYCJE = [
    ["prompty.html", "Biblioteka promptów", '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v18H6.5a2.5 2.5 0 0 1 0-5H20"/>'],
    ["galeria.html", "Galeria", OBRAZ],
    ["prezentacja.html", "Nowa prezentacja", '<path d="M3 4h18M5 4v11h14V4M12 15v3m-4 3 4-3 4 3"/>']
  ];
  const nav = document.createElement("nav");
  nav.className = "boczne";
  nav.setAttribute("aria-label", "Narzędzia");
  const rysuj = () => {
    const plik = location.pathname.split("/").pop();
    const tu = plik;
    const link = ([cel, nazwa, ikona]) =>
      `<a href="${cel}"${cel === tu ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ikona}</svg>${nazwa}</a>`;
    nav.innerHTML = "<strong>Narzędzia</strong>" + POZYCJE.map(link).join("");
  };
  rysuj();
  addEventListener("hashchange", rysuj);
  document.body.append(nav);
})();
