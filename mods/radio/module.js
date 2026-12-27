// Moduł „Radio”: karta w Zaplecze → Moduły z przyciskiem do strony radia (module.html).
IFModules.add("radio", {
  card(box, ctx) {
    box.innerHTML = `<p>${ctx.icon("radio")} ${ctx.t("hint")}</p>
      <p><a class="button" href="/mods/radio/" target="_blank" rel="noopener">${ctx.icon("external-link", 16)} ${ctx.t("open")}</a></p>`;
  }
});
