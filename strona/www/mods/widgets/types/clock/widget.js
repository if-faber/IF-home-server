// Widżet „Zegar” (Darek 9.12.2026: „nie mamy zegarka”) — czas przeglądarki, w języku strony.
IFWidgets.add("clock", {
  icon: "clock",
  size: "2x1",
  every: 1000,
  render(box) {
    box.innerHTML = `<div class="wb-clock-time" data-wb="time">--:--</div><div class="wb-clock-date" data-wb="date"></div>`;
  },
  refresh(box, ctx) {
    const now = new Date();
    box.querySelector('[data-wb="time"]').textContent = now.toLocaleTimeString(ctx.lang, { hour: "2-digit", minute: "2-digit" });
    box.querySelector('[data-wb="date"]').textContent = now.toLocaleDateString(ctx.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
});
