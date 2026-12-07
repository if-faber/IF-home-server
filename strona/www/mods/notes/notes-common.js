// mods/notes/notes-common.js — wspólne dla okna modułu na stronie i karty w Zapleczu.

// „Wklej ze schowka” (Darek 7.12.2026): wstawia tekst w miejscu kursora, z limitem znaków.
// Przeglądarka daje stronie schowek tylko przez HTTPS albo na localhost — inaczej podpowiedź Ctrl+V.
async function pasteIntoNote(textarea, maxChars, toast, tr) {
  if (!navigator.clipboard?.readText) { textarea.focus(); return toast(tr("paste_denied")); }
  let clip = "";
  try { clip = await navigator.clipboard.readText(); } catch { textarea.focus(); return toast(tr("paste_denied")); }
  if (!clip) return toast(tr("paste_empty"));
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? start;
  const room = maxChars - (textarea.value.length - (end - start));
  const piece = clip.slice(0, Math.max(0, room));
  textarea.setRangeText(piece, start, end, "end");
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  textarea.focus();
  if (piece.length < clip.length) toast(tr("paste_cut", { max: maxChars }));
}

// „Kopiuj” przy notatce (Darek 7.12.2026): treść do schowka. Bez HTTPS — zapasowo przez zaznaczenie i execCommand.
async function copyNoteText(text, toast, tr) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return toast(tr("copied")); }
  } catch { /* niżej sposób zapasowy */ }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;top:-1000px;opacity:0";
  (document.querySelector("dialog[open]") || document.body).appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  toast(tr(ok ? "copied" : "copy_failed"));
}
