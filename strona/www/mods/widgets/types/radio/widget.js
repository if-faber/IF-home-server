// Widżet „Radio” (Darek 27.12.2026). Jeden odtwarzacz na całą stronę: gra dalej po schowaniu tablicy.
// Nic nie gra samo — dopiero po naciśnięciu stacji.
(function () {
  const STATIONS = [
    { id: "rmf", name: "RMF FM", short: "RMF" },
    { id: "eska", name: "Eska", short: "ESKA" },
    { id: "zet", name: "Radio ZET", short: "ZET" }
  ];
  let current = null;   // grana stacja
  let failed = false;
  let volume = 0.8;
  const BARS = 24;

  function paint(box, ctx) {
    const playing = current && !failed;
    const loading = playing && window.IFRadio.loading;
    const radio = box.querySelector(".wbr");
    radio.dataset.station = current ? current.id : "";
    radio.classList.toggle("is-playing", !!(playing && !loading));
    radio.classList.toggle("is-loading", !!loading);
    box.querySelectorAll("button[data-station]").forEach((button) => {
      button.setAttribute("aria-pressed", String(!!(playing && button.dataset.station === current.id)));
    });
    box.querySelector('[data-wb="stop"]').disabled = !current;
    box.querySelector('[data-wb="name"]').textContent = current ? current.name : ctx.t("widget_radio", "Radio");
    box.querySelector('[data-wb="state"]').textContent = failed ? ctx.t("radio_error", "Stacja nie odpowiada")
      : !current ? ctx.t("radio_pick", "Wybierz stację")
      : loading ? ctx.t("radio_wait", "Łączę…")
      : ctx.t("radio_live", "Na żywo");
  }

  function stop() {
    current = null;
    failed = false;
    window.IFRadio?.stop();
  }

  function play(station) {
    current = station;
    failed = false;
    window.IFRadio.play(station.id, volume, () => { failed = true; });
  }

  IFWidgets.add("radio", {
    icon: "radio",
    size: "3x2",
    sizes: ["3x2", "3x3", "4x2"],
    every: 1000,
    render(box, ctx) {
      // Słupki korektora: różne tempo i przesunięcie, żeby nie skakały równo.
      const bars = Array.from({ length: BARS }, (_, i) => `<i style="animation-duration:${(0.55 + ((i * 7) % 9) / 14).toFixed(2)}s;animation-delay:-${((i * 5) % 11) / 10}s"></i>`).join("");
      box.innerHTML = `
        <div class="wbr">
          <div class="wbr-screen">
            <span class="wbr-state"><b></b><span data-wb="state" aria-live="polite"></span></span>
            <strong class="wbr-name" data-wb="name"></strong>
            <div class="wbr-eq" aria-hidden="true">${bars}</div>
          </div>
          <div class="wbr-stations">${STATIONS.map((s) => `<button type="button" data-station="${s.id}" title="${ctx.esc(s.name)}" aria-label="${ctx.esc(s.name)}">${ctx.esc(s.short)}</button>`).join("")}</div>
          <div class="wbr-controls">
            <button type="button" class="wbr-stop" data-wb="stop" title="${ctx.esc(ctx.t("radio_stop", "Stop"))}" aria-label="${ctx.esc(ctx.t("radio_stop", "Stop"))}"><span></span></button>
            ${ctx.icon("music", 16)}
            <input type="range" min="0" max="1" step="0.05" value="${volume}" data-wb="volume" aria-label="${ctx.esc(ctx.t("radio_volume", "Głośność"))}">
          </div>
        </div>`;
      box.querySelector('[data-wb="volume"]').addEventListener("input", (event) => {
        volume = Number(event.target.value);
        if (window.IFRadio) window.IFRadio.volume = volume;
      });
      box.querySelectorAll("button[data-station]").forEach((button) => button.addEventListener("click", () => {
        play(STATIONS.find((s) => s.id === button.dataset.station));
        paint(box, ctx);
      }));
      box.querySelector('[data-wb="stop"]').addEventListener("click", () => { stop(); paint(box, ctx); });
      paint(box, ctx);
    },
    refresh(box, ctx) {
      paint(box, ctx);
    }
  });
})();
