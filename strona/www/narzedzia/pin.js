// Zasłonka z PIN-em dla Narzędzi (Darek, 28.12.2026). To nie jest sejf: PIN pilnuje przeglądarka,
// więc każde urządzenie ma własny. Nowy PIN dla wszystkich urządzeń: zwiększ WERSJA.
(() => {
  const WERSJA = 1, CZASY = [30, 60, 90, 180];
  const K = n => `if-narzedzia-${n}-${WERSJA}`;
  const get = n => localStorage.getItem(K(n));
  const set = (n, v) => localStorage.setItem(K(n), v);
  const skrot = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return String(h >>> 0); };
  const minuty = () => CZASY.includes(Number(get("czas"))) ? Number(get("czas")) : 30;
  const otwarte = () => Boolean(get("pin")) && Date.now() - Number(get("ruch")) < minuty() * 60000;

  const styl = document.createElement("style");
  styl.textContent = `html.zamkniete body>:not(#zamek){display:none!important}
#zamek{max-width:320px;margin:12vh auto;text-align:center}
#zamek input,#zamek select,#pasek select,#pasek button{font:inherit;color:var(--ink);background:var(--card);border:1px solid var(--soft,#888);border-radius:14px;padding:10px 14px;min-height:48px}
#zamek input{width:100%;margin-bottom:10px;text-align:center}
#pasek{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:flex-end;margin-bottom:16px}`;
  document.head.append(styl);
  const root = document.documentElement;
  if (!otwarte()) root.classList.add("zamkniete");

  document.addEventListener("DOMContentLoaded", () => {
    let zle = 0, czekajDo = 0;
    const pasek = document.createElement("div");
    pasek.id = "pasek";
    pasek.innerHTML = `<label>Zamek po <select>${CZASY.map(m => `<option value="${m}">${m} min</option>`).join("")}</select></label><button type="button">Zamknij</button>`;
    const wybor = pasek.querySelector("select");
    wybor.value = minuty();
    wybor.onchange = () => set("czas", wybor.value);
    pasek.querySelector("button").onclick = () => { set("ruch", 0); zamknij(); };
    document.body.prepend(pasek);

    function otworz() {
      set("ruch", Date.now());
      wybor.value = minuty();
      document.getElementById("zamek")?.remove();
      root.classList.remove("zamkniete");
    }

    function zamknij() {
      root.classList.add("zamkniete");
      if (document.getElementById("zamek")) return;
      const nowy = !get("pin");
      const f = document.createElement("form");
      f.id = "zamek";
      const pole = id => `<input id="${id}" type="password" inputmode="numeric" autocomplete="off" aria-label="${id === "pin2" ? "Powtórz PIN" : "PIN"}" placeholder="${id === "pin2" ? "Powtórz PIN" : "PIN"}">`;
      f.innerHTML = `<h1>${nowy ? "Ustaw PIN" : "Podaj PIN"}</h1>${pole("pin1")}${nowy ? pole("pin2") : ""}<button>${nowy ? "Zapisz" : "Otwórz"}</button><p role="status"></p>`;
      const stan = f.querySelector("p");
      f.onsubmit = e => {
        e.preventDefault();
        const a = f.querySelector("#pin1").value;
        if (nowy) {
          if (!/^\d{4,8}$/.test(a)) { stan.textContent = "PIN to od 4 do 8 cyfr."; return; }
          if (a !== f.querySelector("#pin2").value) { stan.textContent = "PIN-y są różne."; return; }
          set("pin", skrot(a));
          return otworz();
        }
        if (Date.now() < czekajDo) { stan.textContent = "Odczekaj minutę."; return; }
        if (skrot(a) === get("pin")) { zle = 0; return otworz(); }
        f.reset();
        if (++zle >= 5) { zle = 0; czekajDo = Date.now() + 60000; stan.textContent = "Za dużo prób. Odczekaj minutę."; }
        else stan.textContent = "Zły PIN.";
      };
      document.body.append(f);
      f.querySelector("input").focus();
    }

    // Czas liczy się od ostatniego ruchu; sprawdzenie przed zapisem, żeby powrót po przerwie nie przedłużał sesji.
    const ruch = () => { if (root.classList.contains("zamkniete")) return; if (otwarte()) set("ruch", Date.now()); else zamknij(); };
    ["pointerdown", "pointermove", "keydown", "scroll"].forEach(z => addEventListener(z, ruch, { passive: true }));
    setInterval(() => { if (!otwarte()) zamknij(); }, 5000);
    document.addEventListener("visibilitychange", () => { if (!otwarte()) zamknij(); });

    if (otwarte()) otworz(); else zamknij();
  });
})();
