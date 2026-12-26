// Książka EPUB: archiwum ZIP z rozdziałami HTML. Czytnik z File Viewera nie działa w zamkniętej ramce, dlatego własny:
// cała książka w jednym przewijanym tekście, spis treści na górze. Bierzemy treść i obrazki, bez skryptów i stylów z książki.
(async () => {
  const ask = new URLSearchParams(location.search);
  document.documentElement.dataset.theme = ask.get("theme") === "dark" ? "dark" : "light";
  document.documentElement.lang = ask.get("lang") || "en";
  const note = (text) => { document.body.innerHTML = ""; const p = document.createElement("p"); p.className = "note"; p.textContent = text; document.body.append(p); };
  try {
    const answer = await fetch(ask.get("url"));
    if (!answer.ok) throw new Error(String(answer.status));
    const zip = readZip(await answer.arrayBuffer());
    const xml = async (name, type = "application/xml") => new DOMParser().parseFromString(new TextDecoder().decode(await zip.get(name)), type);
    const all = (node, name) => [...node.getElementsByTagNameNS("*", name)];
    const join = (base, href) => { try { return decodeURIComponent(new URL(href, `http://x/${base.split("/").map(encodeURIComponent).join("/")}`).pathname.slice(1)); } catch { return ""; } };

    const opfName = all(await xml("META-INF/container.xml"), "rootfile")[0].getAttribute("full-path");
    const opf = await xml(opfName);
    const items = new Map(all(opf, "item").map((item) => [item.getAttribute("id"), { name: join(opfName, item.getAttribute("href")), type: item.getAttribute("media-type") || "", props: item.getAttribute("properties") || "" }]));
    const types = new Map([...items.values()].map((item) => [item.name, item.type]));
    const chapters = all(opf, "itemref").map((ref) => items.get(ref.getAttribute("idref"))).filter((item) => item && /html/.test(item.type));
    const number = new Map(chapters.map((item, i) => [item.name, i]));
    const place = (base, href) => {
      const [file, id = ""] = String(href).split("#"), name = file ? join(base, file) : base;
      return number.has(name) ? `#r${number.get(name)}${id ? `-${id}` : ""}` : "";
    };
    const images = new Map();
    const image = async (name) => {
      if (!images.has(name)) images.set(name, zip.get(name).then((data) => URL.createObjectURL(new Blob([data], { type: types.get(name) || "" }))).catch(() => ""));
      return images.get(name);
    };

    const main = document.createElement("main");
    for (const [i, item] of chapters.entries()) {
      let page;
      try { page = await xml(item.name, "text/html"); } catch { continue; }
      page.querySelectorAll("script, style, link, iframe, object, embed, form, base, meta, audio, video").forEach((el) => el.remove());
      const section = document.createElement("section");
      section.id = `r${i}`;
      for (const el of page.body.querySelectorAll("*")) {
        for (const { name, value } of [...el.attributes]) {
          if (/^on/i.test(name) || ["style", "class", "bgcolor", "color"].includes(name)) el.removeAttribute(name);
          else if (name === "id") el.id = `r${i}-${value}`;
        }
        if (el.localName === "a" && el.hasAttribute("href")) {
          const href = el.getAttribute("href"), inside = place(item.name, href);
          if (inside) el.setAttribute("href", inside);
          else if (/^https?:/i.test(href)) { el.target = "_blank"; el.rel = "noreferrer noopener"; }
          else el.removeAttribute("href");
        }
        const from = el.localName === "img" ? el.getAttribute("src") : el.localName === "image" ? el.getAttribute("href") || el.getAttribute("xlink:href") : null;
        if (from !== null) {
          const url = /^data:image\//.test(from) ? from : await image(join(item.name, from));
          el.removeAttribute("srcset");
          if (el.localName === "img") { el.src = url; el.loading = "lazy"; } else { el.removeAttribute("xlink:href"); el.setAttribute("href", url); }
        }
      }
      section.append(...page.body.childNodes);
      main.append(section);
    }
    if (!main.textContent.trim() && !main.querySelector("img, svg")) throw new Error("empty");

    // Spis treści: EPUB 3 (nav), a w starszych książkach plik NCX.
    let toc = [];
    try {
      const nav = [...items.values()].find((item) => /\bnav\b/.test(item.props)), ncx = [...items.values()].find((item) => /ncx/.test(item.type));
      if (nav) toc = [...(await xml(nav.name, "text/html")).querySelectorAll("nav")].slice(0, 1).flatMap((el) => [...el.querySelectorAll("a[href]")]).map((a) => [a.textContent, place(nav.name, a.getAttribute("href"))]);
      else if (ncx) toc = all(await xml(ncx.name), "navPoint").map((point) => [all(point, "text")[0]?.textContent, place(ncx.name, all(point, "content")[0]?.getAttribute("src") || "")]);
    } catch { /* książka bez spisu */ }
    toc = toc.filter(([text, href]) => text?.trim() && href);
    document.body.innerHTML = "";
    if (toc.length) {
      const box = document.createElement("details"), head = document.createElement("summary"), list = document.createElement("ul");
      head.textContent = ask.get("toc") || "Contents";
      for (const [text, href] of toc) {
        const row = document.createElement("li"), link = document.createElement("a");
        link.href = href; link.textContent = text.trim(); row.append(link); list.append(row);
      }
      box.append(head, list); document.body.append(box);
      list.addEventListener("click", () => { box.open = false; });
    }
    document.body.append(main);
    // Adres z „#” w ramce dokładałby kroki do „wstecz” w przeglądarce, dlatego przewijamy sami.
    document.addEventListener("click", (event) => {
      const link = event.target.closest?.('a[href^="#"]');
      if (!link) return;
      event.preventDefault();
      const id = link.getAttribute("href").slice(1);
      (document.getElementById(id) || document.getElementById(id.split("-")[0]))?.scrollIntoView();
    });
  } catch (error) {
    console.error("EPUB:", error.message);
    note(ask.get("fail") || "This book cannot be shown.");
  }

  // Spis zawartości ZIP jest na końcu pliku; rozpakowanie robi przeglądarka.
  function readZip(buffer) {
    const view = new DataView(buffer), files = new Map();
    let end = buffer.byteLength - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
    if (end < 0) throw new Error("zip");
    let at = view.getUint32(end + 16, true);
    for (let i = view.getUint16(end + 10, true); i > 0 && view.getUint32(at, true) === 0x02014b50; i -= 1) {
      const nameSize = view.getUint16(at + 28, true);
      files.set(new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameSize)), { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
      at += 46 + nameSize + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return { get: async (name) => {
      const file = files.get(name);
      if (!file) throw new Error(`brak ${name}`);
      const from = file.start + 30 + view.getUint16(file.start + 26, true) + view.getUint16(file.start + 28, true);
      const data = new Uint8Array(buffer, from, file.size);
      if (file.method === 0) return data;
      return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    } };
  }
})();
