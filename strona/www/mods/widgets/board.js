// mods/widgets/board.js — moduł „Tablica widżetów” na stronie głównej (Darek 9.12.2026).
// Jak menu po lewej, tylko po prawej: schowana tablica wysuwana chwytakiem w połowie prawej krawędzi
// (jak panel boczny w Androidzie). Tablica to ciemna szyba z kratownicą jak w Androidzie: 6 kwadratowych kratek
// w poprzek (Darek 9.12.2026), rzędy w dół; widżet zajmuje 1x1, 2x1, 3x2… kratek (grid-column / grid-row: span).
// Wstawiana poza #app — przerysowanie strony jej nie kasuje.

(function () {
  const tr = (key, fallback) => (window.IF_I18N?.has?.(key) ? t(key) : fallback);

  function setOpen(board, handle, open) {
    board.classList.toggle("is-open", open);
    board.setAttribute("aria-hidden", String(!open));
    board.inert = !open;
    handle.classList.toggle("is-open", open);
    handle.setAttribute("aria-expanded", String(open));
    const label = open ? tr("mods.widgets.close", "Schowaj tablicę widżetów") : tr("mods.widgets.open", "Pokaż tablicę widżetów");
    handle.setAttribute("aria-label", label);
    handle.title = label;
    handle.innerHTML = uiIcon(open ? "chevron-right" : "chevron-left", 18);
  }

  // Widżety na tablicy: sztuki z danych modułu (Zaplecze → Moduły → Tablica widżetów), rodzaje z types/<rodzaj>/widget.js
  // (IFWidgets.add — widgets-common.js). Kolejność = kolejność listy; na tablicy tylko sztuki z „Na tablicy” (on).
  let widgets = [];
  let widgetsKey = "";
  const states = {};   // stan sztuki (uid) między odświeżeniami: { at, busy, failed, …dane widżetu }

  async function loadWidgets() {
    await ifWidgetsLoadTypes("/mods/widgets");
    try {
      const res = await fetch("/api/mods/widgets/data", { cache: "no-store" });
      widgets = ifWidgetsNormalize(await res.json()).filter((wg) => wg.on && IFWidgets.types[wg.type]);
    } catch {
      widgets = ifWidgetsNormalize({}).filter((wg) => IFWidgets.types[wg.type]);
    }
  }

  function contextFor(wg) {
    states[wg.uid] = states[wg.uid] || {};
    return ifWidgetContext(wg, { state: states[wg.uid] });
  }

  // Rysuje od nowa tylko po zmianie ustawień w Zapleczu — inaczej widżety zostają z danymi (np. kursy, wpisy).
  function renderWidgets(board) {
    const grid = board.querySelector("#widgetBoardGrid");
    if (!grid) return;
    const key = JSON.stringify(widgets);
    if (key === widgetsKey) return;
    widgetsKey = key;
    for (const uid of Object.keys(states)) delete states[uid];
    grid.innerHTML = widgets.map((wg) => `
      <section class="wb-widget wb-${escapeHtml(wg.type)}" data-widget-uid="${escapeHtml(wg.uid)}" style="grid-column: span ${wg.w}; grid-row: span ${wg.h};"></section>`).join("");
    for (const wg of widgets) {
      const box = grid.querySelector(`[data-widget-uid="${CSS.escape(wg.uid)}"]`);
      try { IFWidgets.types[wg.type].render(box, contextFor(wg)); } catch (error) { console.error("widget", wg.type, error); }
    }
  }

  // Odświeżanie według „every” rodzaju; nieudane (refresh zwraca false) — ponowna próba najwyżej po minucie.
  function refreshWidgets(board) {
    const now = Date.now();
    for (const wg of widgets) {
      const def = IFWidgets.types[wg.type];
      if (typeof def.refresh !== "function") continue;
      const ctx = contextFor(wg);
      const st = ctx.state;
      const every = Math.max(1000, Number(def.every) || 60000);
      const wait = st.failed ? Math.min(every, 60000) : every;
      if (st.busy || (st.at && now - st.at < wait)) continue;
      const box = board.querySelector(`[data-widget-uid="${CSS.escape(wg.uid)}"]`);
      if (!box) continue;
      st.at = now;
      st.busy = true;
      Promise.resolve()
        .then(() => def.refresh(box, ctx))
        .then((result) => { st.failed = result === false; })
        .catch((error) => { st.failed = true; console.error("widget", wg.type, error); })
        .finally(() => { st.busy = false; });
    }
  }

  // Puste kratki do pokazania siatki — tyle rzędów, ile mieści się na wysokość tablicy (minus kratki zajęte przez widżety).
  const GRID_COLS = 6;
  function fillGrid(board) {
    const grid = board.querySelector("#widgetBoardGrid");
    if (!grid) return;
    const width = grid.clientWidth;
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    const cell = (width - gap * (GRID_COLS - 1)) / GRID_COLS;
    if (!(cell > 0)) return;
    const rows = Math.max(1, Math.floor((grid.clientHeight + gap) / (cell + gap)));
    const used = widgets.reduce((sum, wg) => sum + wg.w * wg.h, 0);
    const want = Math.max(0, rows * GRID_COLS - used);
    const empties = grid.querySelectorAll(".widget-board-cell");
    if (empties.length === want) return;
    empties.forEach((el) => el.remove());
    grid.insertAdjacentHTML("beforeend", '<div class="widget-board-cell" aria-hidden="true"></div>'.repeat(want));
  }

  // Przy każdym wysunięciu: świeże ustawienia z Zaplecza, potem widżety.
  async function openBoard(board) {
    await loadWidgets();
    renderWidgets(board);
    fillGrid(board);
    refreshWidgets(board);
  }

  function initWidgetBoard() {
    if (document.querySelector("#widgetBoard")) return;
    document.body.insertAdjacentHTML("beforeend", `
      <aside class="widget-board" id="widgetBoard" aria-hidden="true">
        <div class="widget-board-grid" id="widgetBoardGrid"></div>
      </aside>
      <button type="button" class="widget-board-handle" id="widgetBoardHandle" aria-controls="widgetBoard"></button>`);
    const board = document.querySelector("#widgetBoard");
    const handle = document.querySelector("#widgetBoardHandle");
    setOpen(board, handle, false);
    // Włącznik modułu (Zaplecze → Moduły): chwytak widać dopiero, gdy strona potwierdzi, że moduł jest włączony.
    handle.hidden = true;
    window.setWidgetBoardEnabled = (on) => {
      handle.hidden = !on;
      if (!on) setOpen(board, handle, false);
    };
    if (typeof window.widgetBoardEnabled === "boolean") window.setWidgetBoardEnabled(window.widgetBoardEnabled);
    // stopPropagation: chwytak podmienia swoją strzałkę, więc „kliknięcie obok” niżej nie poznałoby już, że to chwytak.
    handle.addEventListener("click", (event) => {
      event.stopPropagation();
      setOpen(board, handle, !board.classList.contains("is-open"));
      if (board.classList.contains("is-open")) openBoard(board);
    });
    // Odświeżanie widżetów co sekundę — tylko przy otwartej tablicy.
    setInterval(() => { if (board.classList.contains("is-open")) refreshWidgets(board); }, 1000);
    window.addEventListener("resize", () => { if (board.classList.contains("is-open")) fillGrid(board); });
    // Jak w Androidzie: Esc albo kliknięcie poza tablicą chowa ją.
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && board.classList.contains("is-open")) setOpen(board, handle, false);
    });
    document.addEventListener("click", (event) => {
      if (!board.classList.contains("is-open")) return;
      if (event.composedPath().some((el) => el === board || el === handle)) return;
      if (event.target.closest("dialog")) return;
      setOpen(board, handle, false);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initWidgetBoard);
  else initWidgetBoard();
})();
