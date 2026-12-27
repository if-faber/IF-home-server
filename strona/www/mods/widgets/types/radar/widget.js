// Widżet „Radar pogodowy” (Darek 27.12.2026) — mapa opadów Windy (bez konta i klucza). Kliknięcie otwiera windy.com.
// Miejsce wybiera się jak w „Pogodzie”; bez niego widać całą Polskę.
(function () {
  const POLAND = { lat: 52.07, lon: 19.48, zoom: 5 };

  function view(settings) {
    const p = settings.place;
    return p?.name ? { lat: Number(p.lat), lon: Number(p.lon), zoom: 7 } : POLAND;
  }

  IFWidgets.add("radar", {
    icon: "compass",
    size: "3x2",
    sizes: ["3x2", "3x3", "4x2"],
    label: (s) => s.place?.name || "",
    render(box, ctx) {
      const v = view(ctx.settings);
      const query = new URLSearchParams({ lat: v.lat, lon: v.lon, detailLat: v.lat, detailLon: v.lon, zoom: v.zoom, level: "surface", overlay: "radar", product: "radar", menu: "", message: "true", marker: ctx.settings.place?.name ? "true" : "", calendar: "now", type: "map", location: "coordinates", metricWind: "km/h", metricTemp: "°C", radarRange: "-1" });
      const page = `https://www.windy.com/?radar,${v.lat},${v.lon},${v.zoom}`;
      const open = ctx.esc(ctx.t("radar_open", "Otwórz radar na windy.com"));
      box.innerHTML = `
        <iframe class="wbw-map" src="${ctx.esc(`https://embed.windy.com/embed2.html?${query}`)}" title="${ctx.esc(ctx.t("widget_radar", "Radar pogodowy"))}" tabindex="-1" referrerpolicy="no-referrer"></iframe>
        <a class="wbw-link" href="${ctx.esc(page)}" target="_blank" rel="noopener noreferrer" title="${open}" aria-label="${open}"></a>`;
    },
    // Ustawienia: to samo wyszukiwanie miejsca co w „Pogodzie”.
    options(box, ctx) {
      return IFWidgets.types.weather?.options(box, ctx);
    }
  });
})();
