// Widżet „Pogoda” (Darek 9.12.2026) — Open-Meteo (bez konta i klucza) dla miejsca z ustawień sztuki.
IFWidgets.add("weather", {
  icon: "sun",
  size: "2x1",
  every: 10 * 60 * 1000,
  label: (s) => s.place?.name || "",
  render(box, ctx) {
    const s = ctx.settings;
    if (!s.place?.name) {
      box.innerHTML = `<div class="wb-weather-note">${ctx.esc(ctx.t("weather_no_place", "Ustaw miejsce w Zaplecze → Moduły → Tablica widżetów."))}</div>`;
      return;
    }
    box.innerHTML = `<div class="wb-weather-place">${ctx.esc(s.place.name)}</div>
      <div class="wb-weather-main"><span class="wb-weather-emoji" data-wb="emoji">…</span><span class="wb-weather-temp" data-wb="temp">--°</span></div>
      <div class="wb-weather-desc" data-wb="desc"></div>`;
  },
  async refresh(box, ctx) {
    const s = ctx.settings;
    if (!s.place?.name) return;
    const set = (key, value) => { const el = box.querySelector(`[data-wb="${key}"]`); if (el) el.textContent = value; };
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(s.place.lat)}&longitude=${encodeURIComponent(s.place.lon)}&current=temperature_2m,weather_code&timezone=auto`;
      const data = await (await fetch(url)).json();
      const code = ifWeatherCode(data.current?.weather_code);
      set("emoji", code.emoji);
      set("temp", Number.isFinite(data.current?.temperature_2m) ? `${Math.round(data.current.temperature_2m)}°C` : "--°");
      set("desc", ctx.t(`weather_${code.key}`, ""));
    } catch {
      set("emoji", "");
      set("desc", ctx.t("weather_no_data", "Brak danych o pogodzie"));
      return false;
    }
  },
  // Ustawienia: wyszukiwanie miejsca (Open-Meteo), wybór z listy zapisuje miejsce i współrzędne.
  options(box, ctx) {
    const label = (p) => [p.name, p.admin1, p.country].filter(Boolean).join(", ");
    const results = ctx.state.results || [];
    box.innerHTML = `
      <label>${ctx.esc(ctx.t("weather_place"))}
        <span style="display: flex; gap: 8px; flex-wrap: wrap;">
          <input type="text" data-wo="query" style="flex: 1 1 200px;" value="${ctx.esc(ctx.state.query || "")}" placeholder="${ctx.esc(ctx.t("weather_place_hint"))}">
          <button type="button" class="button" data-wo="search">${ctx.icon("search", 16)} ${ctx.esc(ctx.t("weather_search"))}</button>
        </span>
      </label>
      <p class="settings-note">${ctx.esc(ctx.settings.place?.name ? ctx.t("weather_place_now", "", { place: label(ctx.settings.place) }) : ctx.t("weather_place_none"))}</p>
      ${results.length ? `<div style="display: flex; gap: 8px; flex-wrap: wrap;">${results.map((p, i) => `<button type="button" class="button" data-wo-place="${i}">${ctx.icon("check", 14)} ${ctx.esc(label(p))}</button>`).join("")}</div>` : ""}
      <p class="settings-note">${ctx.esc(ctx.t("weather_source"))}</p>`;
    const search = async () => {
      const query = box.querySelector('[data-wo="query"]').value.trim();
      if (!query) return;
      ctx.state.query = query;
      try {
        const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=${encodeURIComponent(String(ctx.lang || "en").slice(0, 2))}&format=json`);
        const data = await res.json();
        ctx.state.results = (Array.isArray(data.results) ? data.results : []).map((r) => ({ name: r.name, admin1: r.admin1 || "", country: r.country || "", lat: r.latitude, lon: r.longitude }));
        ctx.toast(ctx.t(ctx.state.results.length ? "weather_pick" : "weather_not_found"), !ctx.state.results.length);
      } catch {
        ctx.state.results = [];
        ctx.toast(ctx.t("weather_no_internet"), true);
      }
      ctx.rerender();
    };
    const pick = async (place) => {
      const ok = await ctx.save({ place }, ctx.t("weather_place_saved", "", { place: label(place) }));
      if (ok) { ctx.state.results = []; ctx.state.query = ""; }
      ctx.rerender();
      return ok;
    };
    // „Zapisz” w okienku: wpisane, a niewybrane miejsce — szukamy; jeden wynik bierzemy od razu, z kilku wybiera człowiek.
    ctx.state.commit = async () => {
      if (!box.querySelector('[data-wo="query"]').value.trim()) return true;
      await search();
      return ctx.state.results.length === 1 ? pick(ctx.state.results[0]) : false;
    };
    box.querySelector('[data-wo="search"]').addEventListener("click", search);
    box.querySelector('[data-wo="query"]').addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); search(); } });
    box.querySelectorAll("[data-wo-place]").forEach((button) => button.addEventListener("click", () => pick(results[Number(button.dataset.woPlace)])));
  }
});
