// Widżet „Kursy walut NBP” (Darek 9.12.2026) — kurs średni euro i dolara, tabela A (api.nbp.pl).
// NBP ogłasza tabelę raz dziennie w dni robocze — pytamy najwyżej co godzinę.
IFWidgets.add("rates", {
  icon: "dollar-sign",
  size: "2x1",
  every: 60 * 60 * 1000,
  render(box, ctx) {
    const row = (code) => `<div class="wb-rate"><span>${code}</span><strong data-wb="${code}">—</strong></div>`;
    box.innerHTML = `<div class="wb-weather-place">${ctx.esc(ctx.t("rates_title", "Kursy NBP"))}</div>
      <div class="wb-rates">${row("EUR")}${row("USD")}</div>
      <div class="wb-weather-desc" data-wb="date"></div>`;
  },
  async refresh(box, ctx) {
    const set = (key, value) => { const el = box.querySelector(`[data-wb="${key}"]`); if (el) el.textContent = value; };
    try {
      const [table] = await (await fetch("https://api.nbp.pl/api/exchangerates/tables/a/?format=json")).json();
      for (const code of ["EUR", "USD"]) {
        const rate = (table.rates || []).find((r) => r.code === code);
        set(code, rate ? `${rate.mid.toLocaleString(ctx.lang, { minimumFractionDigits: 4, maximumFractionDigits: 4 })} zł` : "—");
      }
      set("date", ctx.t("rates_table", "Tabela {no} z {date}", { no: table.no, date: table.effectiveDate }));
    } catch {
      set("date", ctx.t("rates_no_data", "Brak danych z NBP"));
      return false;   // nieudane — tablica spróbuje wcześniej
    }
  },
  options(box, ctx) {
    box.innerHTML = `<p class="settings-note">${ctx.esc(ctx.t("rates_source"))}</p>`;
  }
});
