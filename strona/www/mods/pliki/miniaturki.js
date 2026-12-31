// mods/pliki/miniaturki.js — miniaturki zdjęć i filmów (Darek 25.12.2026). Robi je serwer (pliki-miniaturki.js) i zapamiętuje.
// Bez ffmpeg na serwerze widać tylko obrazki do 2 MB. Wczytują się tylko te, które widać, najwyżej cztery naraz.
// Gdy się nie uda, zostaje ikona rodzaju pliku.
const PL_THUMB_EXT = new Set("png jpg jpeg gif webp avif bmp ico svg".split(" "));
const PL_THUMB_MAX = 2 * 1024 * 1024;
const PL_THUMB_SERVER = new Set("png jpg jpeg gif webp avif bmp tif tiff heic heif psd mp4 m4v mov webm mkv avi wmv mpg mpeg ts mts m2ts flv 3gp".split(" "));
const plThumbs = { queue: new Set(), running: 0 };

const plThumbUrl = (item) => {
  const type = (/\.([^.]+)$/.exec(item.name)?.[1] || "").toLowerCase();
  const small = PL_THUMB_EXT.has(type) && item.size <= PL_THUMB_MAX;
  if (item.dir || !item.size || !(small || (type === "stl" && item.size <= PL_STL_MAX) || (plState.thumbs && PL_THUMB_SERVER.has(type)))) return "";
  return `/api/pliki/miniaturka?f=${plState.folder.id}&p=${encodeURIComponent(plJoin(plState.rel, item.name))}&v=${item.time}-${item.size}`;
};

const plThumbSeen = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) plThumbs.queue[isIntersecting ? "add" : "delete"](target);
  plThumbNext();
}, { rootMargin: "150px" });

function plThumbNext() {
  while (plThumbs.running < 4 && plThumbs.queue.size) {
    const [icon] = plThumbs.queue;
    plThumbs.queue.delete(icon);
    plThumbSeen.unobserve(icon);
    if (!icon.isConnected) continue;
    plThumbs.running += 1;
    const image = new Image(), done = () => { plThumbs.running -= 1; plThumbNext(); };
    image.onload = () => {
      if (icon.isConnected) { icon.src = image.src; icon.classList.add("pl-thumb"); }
      done();
    };
    image.onerror = done;
    if (/\.stl$/i.test(plState.items[icon.dataset.nr]?.name)) plStlThumb(icon.dataset.thumb).then((data) => { if (data) image.src = data; else done(); });
    else image.src = icon.dataset.thumb;
  }
}

// Po każdym narysowaniu listy: to, co czekało z poprzedniego folderu, wypada z kolejki.
function plDrawThumbs() {
  plThumbSeen.disconnect();
  plThumbs.queue.clear();
  document.querySelectorAll(".pl-item .pl-kind").forEach((icon, i) => {
    const url = plThumbUrl(plState.items[i]);
    if (!url) return;
    icon.dataset.thumb = url;
    icon.dataset.nr = i;
    plThumbSeen.observe(icon);
  });
}
