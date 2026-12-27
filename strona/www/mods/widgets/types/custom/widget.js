// Widżet „Własny widżet” (Darek 28.12.2026) — kod osadzenia z sieci (HTML albo skrypt) na kaflu.
// Jak w Instalatorze aplikacji: oryginał → „Dostosuj” → kod widżetu, który można poprawić → „Zapisz”.
// Kod działa w zamkniętej ramce (sandbox BEZ allow-same-origin): nie widzi strony, PIN-u ani sesji. Nie dodawać tego atrybutu.
(function () {
  const MAX = 20000;
  const STYLE = "<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#111418;color:#e8e8e8;font-family:system-ui,sans-serif}iframe{width:100%!important;height:100%!important;border:0;display:block}</style>";

  // Zamknięta ramka nie ma pamięci przeglądarki, a wiele widżetów (np. windy.app) bez niej pada i zostaje czarny kafel.
  // Dajemy im zastępczą, w pamięci ramki — dokładana przy rysowaniu, więc działa też na już zapisanych kodach.
  const SHIM = `<script>(function(){function mem(){var m={};return{getItem:function(k){return k in m?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}}["localStorage","sessionStorage"].forEach(function(n){try{window[n].length}catch(e){Object.defineProperty(window,n,{value:mem(),configurable:true})}});try{document.cookie}catch(e){var c="";Object.defineProperty(document,"cookie",{get:function(){return c},set:function(v){c=String(v).split(";")[0]},configurable:true})}})()<\/script>`;
  const withShim = (code) => /<head[^>]*>/i.test(code) ? code.replace(/<head[^>]*>/i, (tag) => `${tag}${SHIM}`) : `${SHIM}${code}`;

  // Zwraca { code, hosts, fixedSize }: cała strona z kodem w środku, dopasowana do kafla.
  function adapt(source) {
    let body = String(source || "").trim().replace(/(\s(?:src|href)\s*=\s*["'])\/\//gi, "$1https://");
    let fixedSize = false;
    body = body.replace(/<iframe\b[^>]*>/gi, (tag) => tag.replace(/\s(width|height)\s*=\s*(["']?)[\w%.]+\2/gi, () => { fixedSize = true; return ""; }));
    const hosts = [...new Set([...body.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1].toLowerCase()))];
    const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">${STYLE}`;
    let code;
    if (/<head[\s>]/i.test(body)) code = body.replace(/<head[^>]*>/i, (tag) => `${tag}${head}`);
    else code = `<!DOCTYPE html>\n<html>\n<head>${head}</head>\n<body>\n${body}\n</body>\n</html>`;
    return { code, hosts, fixedSize };
  }

  // Kafel z kodem w zamkniętej ramce; z tego samego korzysta Radar, gdy ma własny kod.
  const frame = (code, title, ctx) => `<iframe class="wbc-frame" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="${ctx.esc(title)}" srcdoc="${ctx.esc(withShim(code))}"></iframe>`;

  IFWidgets.codeWidget = { adapt, frame, MAX };

  IFWidgets.add("custom", {
    icon: "package",
    size: "3x2",
    sizes: ["2x1", "2x2", "3x1", "3x2", "3x3", "4x2"],
    label: (s) => s.title || "",
    render(box, ctx) {
      const code = ctx.settings.code || "";
      box.innerHTML = code
        ? frame(code, ctx.settings.title || ctx.t("widget_custom", "Własny widżet"), ctx)
        : `<p class="settings-note">${ctx.esc(ctx.t("custom_empty", "Wklej kod w Zapleczu i kliknij „Dostosuj”."))}</p>`;
    },
    options(box, ctx) {
      const draft = (key) => ctx.state[key] ?? ctx.settings[key] ?? "";
      const area = (key, label, fallback) => `<label style="flex: 1 1 280px;">${ctx.esc(ctx.t(label, fallback))}
        <textarea data-cw="${key}" rows="8" spellcheck="false" maxlength="${MAX}" style="width: 100%; font-family: monospace;">${ctx.esc(draft(key))}</textarea></label>`;
      box.innerHTML = `
        <label>${ctx.esc(ctx.t("custom_title", "Nazwa"))}<input data-cw="title" maxlength="40" value="${ctx.esc(draft("title"))}"></label>
        <div style="display: flex; gap: 12px; flex-wrap: wrap;">${area("source", "custom_source", "1. Kod z sieci")}${area("code", "custom_code", "2. Kod widżetu")}</div>
        <div><button type="button" class="button primary" data-cw-adapt>${ctx.icon("repeat", 16)} ${ctx.esc(ctx.t("custom_adapt", "Dostosuj"))}</button></div>
        <div class="settings-note">${(ctx.state.changes || []).map((line) => `<div>• ${ctx.esc(line)}</div>`).join("")}</div>
        <p class="settings-note">${ctx.esc(ctx.t("custom_hint", "Kod działa w zamkniętej ramce, bez dostępu do Twojej strony. Widżety z Androida czy Home Assistanta nie zadziałają."))}</p>`;
      box.querySelectorAll("[data-cw]").forEach((field) => field.addEventListener("input", () => { ctx.state[field.dataset.cw] = field.value; }));
      box.querySelector("[data-cw-adapt]").addEventListener("click", () => {
        const source = draft("source").trim();
        if (!source) return ctx.toast(ctx.t("custom_need_source", "Najpierw wklej kod z sieci."), true);
        const result = adapt(source);
        if (result.code.length > MAX) return ctx.toast(ctx.t("custom_too_long", "Kod jest za długi."), true);
        ctx.state.code = result.code;
        ctx.state.changes = [
          ctx.t("custom_chg_style", "Dodane ciemne tło, usunięte marginesy."),
          ...(result.fixedSize ? [ctx.t("custom_chg_size", "Rozmiar ramki dopasowany do kafla.")] : []),
          result.hosts.length ? ctx.t("custom_chg_hosts", "Łączy się z: {hosts}", { hosts: result.hosts.join(", ") }) : ctx.t("custom_chg_no_hosts", "Nie widać połączeń z innymi stronami.")
        ];
        ctx.rerender();
      });
      // „Zapisz” w okienku: oba kody i nazwa.
      ctx.state.commit = async () => {
        const patch = { title: draft("title").trim(), source: draft("source"), code: draft("code") };
        if (patch.source.trim() && !patch.code.trim()) { ctx.toast(ctx.t("custom_need_adapt", "Najpierw kliknij „Dostosuj”."), true); return false; }
        const ok = await ctx.save(patch);
        if (ok) for (const key of ["title", "source", "code"]) delete ctx.state[key];
        return ok;
      };
    }
  });
})();
