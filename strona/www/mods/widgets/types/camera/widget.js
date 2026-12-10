// Widżet „Kamera” (Darek 9.12.2026) — obraz z adresu kamery (np. OctoPrint …/webcam/?action=snapshot co 5 s,
// …?action=stream na żywo) albo zdjęcie przez Home Assistanta (serwer strony, token tylko na serwerze — wspólny dla sztuk).
IFWidgets.add("camera", {
  icon: "camera",
  size: "3x2",
  sizes: ["2x1", "2x2", "3x2", "3x3", "4x2"],
  every: 5000,
  label: (s) => { try { return s.directUrl ? new URL(s.directUrl).host : "Home Assistant"; } catch { return ""; } },
  render(box, ctx) {
    box.innerHTML = `<img class="wb-camera-img" data-wb="img" alt="${ctx.esc(ctx.t("widget_camera", "Kamera"))}" hidden>
      <div class="wb-weather-note" data-wb="note">${ctx.esc(ctx.t("camera_loading", "Wczytuję obraz…"))}</div>`;
  },
  async refresh(box, ctx) {
    const img = box.querySelector('[data-wb="img"]');
    const note = box.querySelector('[data-wb="note"]');
    const fail = (text) => { img.hidden = true; note.hidden = false; note.textContent = text || ctx.t("camera_error", "Brak obrazu z kamery"); };
    const direct = ctx.settings.directUrl;
    if (direct) {
      const live = /[?&]action=stream\b/i.test(direct);
      if (live && img.dataset.src === direct) return;
      img.onload = () => { img.hidden = false; note.hidden = true; };
      img.onerror = () => { img.dataset.src = ""; fail(); };
      img.dataset.src = direct;
      img.src = live ? direct : `${direct}${direct.includes("?") ? "&" : "?"}_=${Date.now()}`;
      return;
    }
    try {
      const res = await fetch("/api/widgets/ha/camera", { cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return fail(data.code === "ha_not_set" ? ctx.t("camera_not_set") : ctx.t("camera_error"));
      }
      const url = URL.createObjectURL(await res.blob());
      const old = img.src;
      img.src = url;
      img.hidden = false;
      note.hidden = true;
      if (old.startsWith("blob:")) URL.revokeObjectURL(old);
    } catch {
      fail();
    }
  },
  // Ustawienia: adres obrazu (ta sztuka) i Home Assistant (wspólny, na serwerze; token nie wraca). Jeden przycisk zapisu.
  async options(box, ctx) {
    if (ctx.state.ha === undefined) ctx.state.ha = await ctx.request("/api/widgets/ha").catch(() => null);
    const ha = ctx.state.ha || { url: "", entity: "", hasToken: false };
    box.innerHTML = `
      <label>${ctx.esc(ctx.t("camera_direct"))}<input type="url" data-wo="direct" placeholder="${ctx.esc(ctx.t("camera_direct_hint"))}" value="${ctx.esc(ctx.settings.directUrl || "")}"></label>
      <p class="settings-note">${ctx.esc(ctx.t("camera_direct_note"))}</p>
      <strong>${ctx.esc(ctx.t("camera_ha_title"))}</strong>
      <div class="admin-form-grid">
        <label>${ctx.esc(ctx.t("camera_url"))}<input type="url" data-wo="url" placeholder="${ctx.esc(ctx.t("camera_url_hint"))}" value="${ctx.esc(ha.url)}"></label>
        <label>${ctx.esc(ctx.t("camera_entity"))}<input type="text" data-wo="entity" placeholder="${ctx.esc(ctx.t("camera_entity_hint"))}" value="${ctx.esc(ha.entity)}"></label>
        <label>${ctx.esc(ctx.t("camera_token"))}<input type="password" data-wo="token" autocomplete="off" placeholder="${ctx.esc(ctx.t("camera_token_hint"))}"></label>
      </div>
      <p class="settings-note">${ctx.esc(ha.hasToken ? ctx.t("camera_token_set") : ctx.t("camera_token_none"))}</p>
      <div><button type="button" class="button" data-wo="save">${ctx.icon("check", 16)} ${ctx.esc(ctx.t("camera_save"))}</button></div>
      <p class="settings-note">${ctx.esc(ctx.t("camera_source"))}</p>`;
    box.querySelector('[data-wo="save"]').addEventListener("click", async () => {
      const value = (name) => box.querySelector(`[data-wo="${name}"]`).value.trim();
      const direct = value("direct");
      if (direct && !/^https?:\/\/\S+$/i.test(direct)) return ctx.toast(ctx.t("camera_direct_bad"));
      if (!(await ctx.save({ directUrl: direct }, null))) return;
      const body = { url: value("url"), entity: value("entity"), token: value("token") };
      try {
        const result = await ctx.request("/api/widgets/ha", { method: "PUT", body: JSON.stringify(body) });
        ctx.state.ha = { url: body.url.replace(/\/+$/, ""), entity: body.entity, hasToken: result.hasToken };
        ctx.toast(ctx.t("camera_saved"));
      } catch (error) {
        ctx.toast(error.message);
      }
      ctx.rerender();
    });
  }
});
