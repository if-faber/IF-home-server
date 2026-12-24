// mod-popup.js — okienko modułu na stronie głównej (Darek 9.12.2026).
// Przełącznik „Okienko” na kaflu modułu (Zaplecze → Moduły): moduł wybrany z menu „Moduły” otwiera się
// w okienku na stronie głównej, wyglądem jak okienko Szybkich notatek. Strona robi okienko (nagłówek, „×”),
// moduł wypełnia je tak samo jak kartę w Zapleczu: IFModules.add("<moduł>", { card(box, ctx) { … } }).
// Moduł z własną stroną (module.html) pokazuje ją w okienku. Autor blokuje okienko w install.txt: „modal: false”.

const IF_POPUP_DEFS = {};
const IF_POPUP_WAITING = {};
if (!window.IFModules) {
  window.IFModules = {
    add(id, def) {
      IF_POPUP_DEFS[id] = def || {};
      (IF_POPUP_WAITING[id] || []).forEach((resolve) => resolve(IF_POPUP_DEFS[id]));
      delete IF_POPUP_WAITING[id];
    }
  };
}

function modulePopupNoModal(mod) {
  return /^(false|no|nie|0)$/i.test(String(mod?.modal ?? "").trim());
}

function loadPopupModuleScript(mod) {
  if (IF_POPUP_DEFS[mod.id]) return Promise.resolve(IF_POPUP_DEFS[mod.id]);
  return new Promise((resolve, reject) => {
    (IF_POPUP_WAITING[mod.id] = IF_POPUP_WAITING[mod.id] || []).push(resolve);
    if (document.querySelector(`script[data-popup-module="${mod.id}"]`)) return;
    const script = document.createElement("script");
    script.src = `/mods/${encodeURIComponent(mod.id)}/module.js?v=${encodeURIComponent(mod.version || "0")}`;
    script.dataset.popupModule = mod.id;
    script.onerror = () => reject(new Error(t("page.sidebar.module_popup_failed")));
    document.head.appendChild(script);
    setTimeout(() => { if (!IF_POPUP_DEFS[mod.id]) reject(new Error(t("page.sidebar.module_popup_failed"))); }, 8000);
  });
}

// Zapytanie z PIN-em: bez odblokowanej sesji strona najpierw pyta o PIN Zaplecza, potem ponawia.
async function popupRequest(url, options) {
  try {
    return await request(url, options);
  } catch (error) {
    if (error.code !== "pin_invalid" || getStoredAdminPin() || typeof withAdminPin !== "function") throw error;
    await new Promise((resolve) => withAdminPin(resolve));
    return request(url, options);
  }
}

// Te same narzędzia co w Zapleczu (mod-installer.js → moduleContext).
function popupModuleContext(mod) {
  return {
    id: mod.id,
    t(key, vars) {
      const full = `mods.${mod.id}.${key}`;
      return window.IF_I18N?.has?.(full) ? t(full, vars) : key;
    },
    icon(name, size = 18) {
      const value = String(name || "");
      if (/\.(png|svg|webp|jpe?g|gif)$/i.test(value)) {
        return `<img src="/icons/${encodeURIComponent(value)}" alt="" width="${size}" height="${size}" style="object-fit: contain; vertical-align: middle;">`;
      }
      return uiIcon(value, size);
    },
    load: () => request(`/api/mods/${encodeURIComponent(mod.id)}/data`),
    save: (data) => popupRequest(`/api/mods/${encodeURIComponent(mod.id)}/data`, { method: "PUT", body: JSON.stringify(data || {}) }),
    // Hasło albo klucz modułu: zapis na serwerze, bez odczytu (secretInfo mówi tylko, które są zapisane); status — wynik zadania serwera.
    secretInfo: () => popupRequest(`/api/mods/${encodeURIComponent(mod.id)}/secret`),
    saveSecret: (name, value) => popupRequest(`/api/mods/${encodeURIComponent(mod.id)}/secret/${encodeURIComponent(name)}`, { method: "PUT", body: JSON.stringify({ value }) }),
    removeSecret: (name) => popupRequest(`/api/mods/${encodeURIComponent(mod.id)}/secret/${encodeURIComponent(name)}`, { method: "DELETE" }),
    status: () => popupRequest(`/api/mods/${encodeURIComponent(mod.id)}/status`),
    toast: (text) => showToast(text),
    confirm: (text, options) => ifConfirm(text, options)
  };
}

function modulePopupDialog() {
  let dialog = document.querySelector("#modulePopup");
  if (dialog) return dialog;
  document.body.insertAdjacentHTML("beforeend", `
    <dialog id="modulePopup" class="wide-dialog module-popup">
      <div class="modal-panel">
        <header class="modal-heading">
          <div><span class="eyebrow">${escapeHtml(t("page.sidebar.module_popup_eyebrow"))}</span><h2 id="modulePopupTitle"></h2></div>
          <button type="button" data-close aria-label="${escapeHtml(t("page.sidebar.module_popup_close"))}">×</button>
        </header>
        <div id="modulePopupBody"></div>
      </div>
    </dialog>`);
  dialog = document.querySelector("#modulePopup");
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  // Po zamknięciu czyścimy treść — moduł przy następnym otwarciu rysuje się od nowa.
  dialog.addEventListener("close", () => { dialog.querySelector("#modulePopupBody").innerHTML = ""; });
  return dialog;
}

// mod: { id, label, version, hasHtml }. Zwraca true, gdy okienko się otwiera.
function openModulePopup(mod) {
  const dialog = modulePopupDialog();
  dialog.querySelector("#modulePopupTitle").textContent = mod.label || mod.id;
  const body = dialog.querySelector("#modulePopupBody");
  dialog.classList.toggle("has-page", Boolean(mod.hasHtml));
  if (mod.hasHtml) {
    body.innerHTML = `<iframe class="module-popup-frame" src="/mods/${encodeURIComponent(mod.id)}/" title="${escapeHtml(mod.label || mod.id)}"></iframe>`;
  } else {
    body.innerHTML = `<div class="empty">${escapeHtml(t("page.sidebar.module_popup_loading"))}</div>`;
    loadPopupModuleScript(mod)
      .then(async (def) => {
        if (!dialog.open) return;
        body.innerHTML = "";
        if (typeof def.card === "function") await def.card(body, popupModuleContext(mod));
      })
      .catch((error) => {
        body.innerHTML = `<p class="settings-note">${escapeHtml(error?.message || t("page.sidebar.module_popup_failed"))}</p>`;
      });
  }
  if (!dialog.open) dialog.showModal();
  return true;
}
