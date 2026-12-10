// module.js — main script of the module (REQUIRED).
// The startpage loads it only when the module is on and its card is opened.
// The page itself makes the tile, switches, menu entry, PIN and the card frame —
// the module only fills its card. Bigger modules can keep more scripts in js/.
//
// module.js — główny skrypt modułu (WYMAGANY).
// Strona wczytuje go tylko przy włączonym module i otwartej karcie.
// Kafel, przełączniki, menu, PIN i ramkę karty robi strona — moduł wypełnia tylko swoją kartę.
// Większe moduły mogą trzymać więcej skryptów w js/.
//
// ctx — tools from the page / narzędzia od strony:
//   ctx.t("key")        text from langs/ in the chosen language / napis z langs/ w wybranym języku
//   ctx.icon("name")    icon of the page (Lucide or icon folder) / ikona strony
//   ctx.load()          settings of the module / ustawienia modułu        (await)
//   ctx.save(data)      save settings, asks for the PIN / zapis, za PIN-em (await)
//   ctx.toast("text")   short message / dymek
//   ctx.confirm("text") yes / no window / okienko tak / nie                (await)

IFModules.add("my_module", {
  card(box, ctx) {
    box.innerHTML = `<p>${ctx.icon("puzzle")} ${ctx.t("hello")}</p>`;
  }
});
