// Widżet „Radar pogodowy” (Darek 27.12.2026) — mapa opadów Windy (bez konta i klucza). Kliknięcie otwiera windy.com.
// Miejsce wybiera się jak w „Pogodzie”; bez niego widać całą Polskę. Przybliżenie 5–12, domyślnie 9 (Darek 28.12.2026).
(function () {
  const POLAND = { lat: 52.07, lon: 19.48, zoom: 5 };
  const ZOOMS = [5, 6, 7, 8, 9, 10, 11, 12];
  const OLD_ZOOM = { area: 9, city: 11 };   // zapis z wersji 1.1
  // Wpisane w ustawieniach przybliżenie; bez wpisu 9, a dla całej Polski 5.
  function zoomOf(settings) {
    const own = OLD_ZOOM[settings.zoom] || Number(settings.zoom);
    return ZOOMS.includes(own) ? own : settings.place?.name ? 9 : POLAND.zoom;
  }

  function view(settings) {
    const p = settings.place;
    const at = p?.name ? { lat: Number(p.lat), lon: Number(p.lon) } : POLAND;
    return { lat: at.lat, lon: at.lon, zoom: zoomOf(settings) };
  }

  function mapUrl(settings) {
    const v = view(settings);
    return `https://embed.windy.com/embed2.html?${new URLSearchParams({ lat: v.lat, lon: v.lon, detailLat: v.lat, detailLon: v.lon, zoom: v.zoom, level: "surface", overlay: "radar", product: "radar", menu: "", message: "true", marker: settings.place?.name ? "true" : "", calendar: "now", type: "map", location: "coordinates", metricWind: "km/h", metricTemp: "°C", radarRange: "-1" })}`;
  }
  // Kod pokazywany w okienku, dopóki nie ma własnego (Darek 28.12.2026: edycja kodu widżetu wprost w Radarze).
  const defaultCode = (settings) => `<iframe src="${mapUrl(settings).replace(/&/g, "&amp;")}" width="100%" height="100%" frameborder="0"></iframe>`;

  IFWidgets.add("radar", {
    icon: "compass",
    size: "3x2",
    sizes: ["3x2", "3x3", "4x2"],
    label: (s) => s.place?.name || "",
    render(box, ctx) {
      if (ctx.settings.code) { box.innerHTML = IFWidgets.codeWidget.frame(ctx.settings.code, ctx.t("widget_radar", "Radar pogodowy"), ctx); return; }
      const v = view(ctx.settings);
      const page = `https://www.windy.com/?radar,${v.lat},${v.lon},${v.zoom}`;
      const open = ctx.esc(ctx.t("radar_open", "Otwórz radar na windy.com"));
      box.innerHTML = `
        <iframe class="wbw-map" src="${ctx.esc(mapUrl(ctx.settings))}" title="${ctx.esc(ctx.t("widget_radar", "Radar pogodowy"))}" tabindex="-1" referrerpolicy="no-referrer"></iframe>
        <a class="wbw-link" href="${ctx.esc(page)}" target="_blank" rel="noopener noreferrer" title="${open}" aria-label="${open}"></a>`;
    },
    // Ustawienia: to samo wyszukiwanie miejsca co w „Pogodzie”, a pod nim przybliżenie.
    options(box, ctx) {
      IFWidgets.types.weather?.options(box, ctx);
      const now = zoomOf(ctx.settings);
      const options = ZOOMS.map((z) => `<option value="${z}"${z === now ? " selected" : ""}>${z}</option>`).join("");
      box.insertAdjacentHTML("beforeend", `<label>${ctx.esc(ctx.t("radar_zoom", "Przybliżenie"))}
        <select data-ro="zoom">${options}</select></label>`);
      // Kod widżetu: widać ten, który działa; po zmianie „Dostosuj” i „Zapisz”.
      const own = ctx.settings.code || "";
      box.insertAdjacentHTML("beforeend", `<label>${ctx.esc(ctx.t("custom_code_edit", "Kod widżetu"))}
        <textarea data-ro="code" rows="6" spellcheck="false" maxlength="${IFWidgets.codeWidget.MAX}" style="width: 100%; font-family: monospace;">${ctx.esc(ctx.state.code ?? (own || defaultCode(ctx.settings)))}</textarea></label>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" class="button primary" data-ro="adapt">${ctx.icon("repeat", 16)} ${ctx.esc(ctx.t("custom_adapt", "Dostosuj"))}</button>
          <button type="button" class="button" data-ro="reset">${ctx.esc(ctx.t("radar_reset", "Przywróć domyślny"))}</button>
        </div>
        <p class="settings-note">${ctx.esc(own ? ctx.t("radar_own", "Działa Twój kod — miejsce z listy nie ma na niego wpływu.") : ctx.t("radar_code_hint", "Możesz zmienić kod albo wkleić inny, potem „Dostosuj” i „Zapisz”."))}</p>`);
      const field = box.querySelector('[data-ro="code"]');
      field.addEventListener("input", () => { ctx.state.code = field.value; });
      box.querySelector('[data-ro="adapt"]').addEventListener("click", () => {
        if (!field.value.trim()) return;
        field.value = ctx.state.code = IFWidgets.codeWidget.adapt(field.value).code;
        ctx.toast(ctx.t("radar_adapted", "Dostosowane. Kliknij „Zapisz”."));
      });
      box.querySelector('[data-ro="reset"]').addEventListener("click", async () => {
        delete ctx.state.code;
        await ctx.save({ code: "" });
        ctx.rerender();
      });
      box.querySelector('[data-ro="zoom"]').addEventListener("change", async (event) => {
        const zoom = Number(event.target.value);
        const patch = { zoom };
        if (own) patch.code = own.replace(/([?&](?:amp;)?zoom=)\d+/g, `$1${zoom}`);
        if (await ctx.save(patch)) delete ctx.state.code;
        ctx.rerender();
      });
      // „Zapisz” w okienku: najpierw miejsce (jak w Pogodzie), potem kod. Niezmieniony kod domyślny nie jest zapisywany.
      const place = ctx.state.commit;
      ctx.state.commit = async () => {
        const typed = ctx.state.code;
        if (typeof place === "function" && !(await place())) return false;
        if (typed === undefined) return true;
        let code = typed.trim();
        if (code === defaultCode(ctx.settings)) code = "";
        else if (code && !/^<!DOCTYPE/i.test(code)) code = IFWidgets.codeWidget.adapt(code).code;
        if (code.length > IFWidgets.codeWidget.MAX) { ctx.toast(ctx.t("custom_too_long", "Kod jest za długi."), true); return false; }
        const ok = await ctx.save({ code });
        if (ok) delete ctx.state.code;
        return ok;
      };
    }
  });
})();
