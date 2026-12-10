// Widżet „Strona WordPress” (Darek 9.12.2026: nowe posty i komentarze z ideaforge.pl, co godzinę, 3x3).
// Publiczne API (/wp-json/wp/v2): 3 ostatnie wpisy i 3 zatwierdzone komentarze. ideaforge.pl ogranicza częste
// zapytania (429) — wtedy „Brak danych ze strony”, nie „Brak”. Tytuły przychodzą jako HTML: dekodowane, potem escapowane.
IFWidgets.add("wpsite", {
  icon: "rss",
  size: "3x3",
  sizes: ["2x2", "3x2", "3x3", "4x2"],
  every: 60 * 60 * 1000,
  defaults: { siteUrl: "https://ideaforge.pl" },
  label: (s) => { try { return new URL(s.siteUrl || "https://ideaforge.pl").host; } catch { return ""; } },
  render(box, ctx) {
    const host = this.label(ctx.settings);
    box.innerHTML = `<div class="wb-weather-place">${ctx.esc(host)}</div>
      <div class="wb-wp-head">${ctx.esc(ctx.t("wp_posts", "Nowe wpisy"))}</div>
      <ul class="wb-wp-list" data-wb="posts"><li class="wb-wp-muted">…</li></ul>
      <div class="wb-wp-head">${ctx.esc(ctx.t("wp_comments", "Komentarze"))}</div>
      <ul class="wb-wp-list" data-wb="comments"><li class="wb-wp-muted">…</li></ul>`;
    if (ctx.state.data) this.draw(box, ctx, ctx.state.data);
  },
  draw(box, ctx, data) {
    const day = (iso) => new Date(iso).toLocaleDateString(ctx.lang, { day: "numeric", month: "short" });
    const muted = (text) => `<li class="wb-wp-muted">${ctx.esc(text)}</li>`;
    const posts = data.posts.map((p) => `<li><a href="${ctx.esc(p.link)}" target="_blank" rel="noopener">${ctx.esc(p.title)}</a><span>${ctx.esc(day(p.date))}</span></li>`).join("");
    const comments = data.comments.map((c) => `<li><a href="${ctx.esc(c.link)}" target="_blank" rel="noopener">${ctx.esc(c.author_name || "?")}${data.titles[c.post] ? ` · ${ctx.esc(data.titles[c.post])}` : ""}</a><span>${ctx.esc(day(c.date))}</span></li>`).join("");
    box.querySelector('[data-wb="posts"]').innerHTML = posts || muted(ctx.t("wp_none", "Brak"));
    box.querySelector('[data-wb="comments"]').innerHTML = comments || muted(data.commentsFailed ? ctx.t("wp_error", "Brak danych ze strony") : ctx.t("wp_none", "Brak"));
  },
  async refresh(box, ctx) {
    const text = (html) => new DOMParser().parseFromString(String(html || ""), "text/html").body.textContent || "";
    const api = `${String(ctx.settings.siteUrl || "https://ideaforge.pl").replace(/\/+$/, "")}/wp-json/wp/v2`;
    try {
      const posts = await (await fetch(`${api}/posts?per_page=20&_fields=id,date,title,link`)).json();
      if (!Array.isArray(posts)) throw new Error();
      const res = await fetch(`${api}/comments?per_page=3&_fields=date,author_name,post,link`);
      const comments = res.ok ? await res.json() : null;
      ctx.state.data = {
        posts: posts.slice(0, 3).map((p) => ({ link: p.link, date: p.date, title: text(p.title?.rendered) })),
        comments: Array.isArray(comments) ? comments : [],
        commentsFailed: !Array.isArray(comments),
        titles: Object.fromEntries(posts.map((p) => [p.id, text(p.title?.rendered)]))
      };
      this.draw(box, ctx, ctx.state.data);
    } catch {
      if (!ctx.state.data) {
        box.querySelector('[data-wb="posts"]').innerHTML = `<li class="wb-wp-muted">${ctx.esc(ctx.t("wp_error", "Brak danych ze strony"))}</li>`;
        box.querySelector('[data-wb="comments"]').innerHTML = "";
      }
      return false;
    }
  },
  options(box, ctx) {
    box.innerHTML = `
      <label>${ctx.esc(ctx.t("wp_site"))}
        <span style="display: flex; gap: 8px; flex-wrap: wrap;">
          <input type="url" data-wo="site" style="flex: 1 1 260px;" value="${ctx.esc(ctx.settings.siteUrl || "https://ideaforge.pl")}">
          <button type="button" class="button" data-wo="save">${ctx.icon("check", 16)} ${ctx.esc(ctx.t("wp_save"))}</button>
        </span>
      </label>
      <p class="settings-note">${ctx.esc(ctx.t("wp_note"))}</p>`;
    box.querySelector('[data-wo="save"]').addEventListener("click", async () => {
      const value = box.querySelector('[data-wo="site"]').value.trim().replace(/\/+$/, "");
      if (!/^https?:\/\/[^\s/]+(\/\S*)?$/i.test(value)) return ctx.toast(ctx.t("camera_direct_bad"));
      await ctx.save({ siteUrl: value });
      ctx.rerender();
    });
  }
});
