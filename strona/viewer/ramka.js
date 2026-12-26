// Wczytywany przed File Viewerem. Podgląd działa w zamkniętej ramce (sandbox bez allow-same-origin): ani on, ani otwierany plik nie widzi
// strony ani logowania. W takiej ramce przeglądarka nie uruchomi skryptu pomocniczego (Worker) spod adresu — uruchamiamy go z treści, która go wczytuje.
(() => {
  const Original = window.Worker;
  window.Worker = class extends Original {
    constructor(url, options) {
      const address = new URL(url, document.baseURI).href;
      if (/^(blob|data):/.test(address)) { super(address, options); return; }
      const code = options?.type === "module" ? `import ${JSON.stringify(address)};` : `importScripts(${JSON.stringify(address)});`;
      super(`data:text/javascript,${encodeURIComponent(code)}`, options);
    }
  };
  // Wydruk: File Viewer wypełnia ukrytą ramkę z zewnątrz, a tu ramka w ramce jest dla niego zamknięta. Dajemy mu dokument w pamięci
  // i przy „drukuj” wkładamy gotową treść do ramki, która drukuje się sama.
  const src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "src");
  Object.defineProperty(HTMLIFrameElement.prototype, "src", { ...src, set(value) {
    if (this.getAttribute("aria-hidden") === "true" && this.style.left === "-10000px" && String(value).startsWith("blob:")) printFrame(this);
    else src.set.call(this, value);
  } });
  function printFrame(frame) {
    const page = document.implementation.createHTMLDocument("");
    const events = new EventTarget();
    const print = async () => {
      page.querySelectorAll("script").forEach((el) => el.remove());
      await Promise.all([...page.querySelectorAll('img[src^="blob:"]')].map(async (img) => {
        const data = await (await fetch(img.getAttribute("src"))).blob();
        img.setAttribute("src", await new Promise((done) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.readAsDataURL(data); }));
      })).catch(() => {});
      addEventListener("message", function end(event) {
        if (event.source !== real.get.call(frame) || event.data !== "if-print-end") return;
        removeEventListener("message", end);
        events.dispatchEvent(new Event("afterprint"));
      });
      frame.srcdoc = `<!doctype html>${page.documentElement.outerHTML}<script>addEventListener("load", async () => {
        await document.fonts.ready; addEventListener("afterprint", () => parent.postMessage("if-print-end", "*")); print(); });<\/script>`;
    };
    const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
    Object.defineProperty(frame, "contentDocument", { value: page });
    Object.defineProperty(frame, "contentWindow", { value: { document: page, print, setTimeout: setTimeout.bind(window), clearTimeout: clearTimeout.bind(window),
      requestAnimationFrame: requestAnimationFrame.bind(window), cancelAnimationFrame: cancelAnimationFrame.bind(window),
      addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), focus() {} } });
  }
  if (new URLSearchParams(location.search).get("theme") === "dark") document.documentElement.style.background = "#1b1e23";
})();
