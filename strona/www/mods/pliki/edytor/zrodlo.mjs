// Edytor tekstu modułu „Pliki” — CodeMirror 6 złożony w jeden plik (codemirror.js). Budowanie: patrz CZYTAJ.md.
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, drawSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from "@codemirror/commands";
import { search, searchKeymap, highlightSelectionMatches, openSearchPanel } from "@codemirror/search";
import { syntaxHighlighting, defaultHighlightStyle, bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit, StreamLanguage } from "@codemirror/language";
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark";
import { unifiedMergeView } from "@codemirror/merge";
import { yaml } from "@codemirror/lang-yaml";
import { cpp } from "@codemirror/lang-cpp";
import { python } from "@codemirror/lang-python";
import { json } from "@codemirror/lang-json";
import { javascript } from "@codemirror/lang-javascript";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { xml } from "@codemirror/lang-xml";
import { markdown } from "@codemirror/lang-markdown";
import { sql } from "@codemirror/lang-sql";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { toml } from "@codemirror/legacy-modes/mode/toml";

const old = (mode) => () => StreamLanguage.define(mode);
const LANGS = { yaml, yml: yaml, ino: cpp, h: cpp, hpp: cpp, c: cpp, cpp, py: python, json, js: javascript, ts: () => javascript({ typescript: true }),
  css, html, htm: html, xml, md: markdown, markdown, sql, cfg: old(properties), conf: old(properties), ini: old(properties), properties: old(properties),
  sh: old(shell), toml: old(toml) };

function create({ parent, text, ext = "", dark = false, readOnly = false, phrases = {}, onChange = () => {}, onSave = () => {} }) {
  const compare = new Compartment(), lock = new Compartment();
  const language = Object.hasOwn(LANGS, ext) ? [LANGS[ext]()] : [];
  const lockOf = (value) => [EditorState.readOnly.of(value), EditorView.editable.of(!value)];
  const extensions = [
    EditorState.lineSeparator.of("\n"),          // pojedyncze \r zostaje w tekście, zamiast po cichu zniknąć przy zapisie
    EditorState.phrases.of(phrases),
    lineNumbers(), foldGutter(), highlightSpecialChars(), history(), drawSelection(), indentOnInput(), bracketMatching(),
    highlightActiveLine(), highlightActiveLineGutter(), highlightSelectionMatches(), search({ top: true }),
    indentUnit.of("  "), EditorView.lineWrapping,
    syntaxHighlighting(dark ? oneDarkHighlightStyle : defaultHighlightStyle, { fallback: true }),
    EditorView.theme({}, { dark }),
    keymap.of([{ key: "Mod-s", preventDefault: true, run: () => { onSave(); return true; } }, ...searchKeymap, ...historyKeymap, ...foldKeymap, indentWithTab, ...defaultKeymap]),
    EditorView.updateListener.of((update) => { if (update.docChanged) onChange(); }),
    language, lock.of(lockOf(readOnly)), compare.of([])
  ];
  const view = new EditorView({ parent, state: EditorState.create({ doc: text, extensions }) });
  return {
    text: () => view.state.doc.toString(),
    setText: (value) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } }),
    lock: (value) => view.dispatch({ effects: lock.reconfigure(lockOf(value)) }),
    compare: (original) => view.dispatch({ effects: compare.reconfigure(original == null ? [] : unifiedMergeView({ original, mergeControls: false, collapseUnchanged: { margin: 3, minSize: 6 } })) }),
    search: () => openSearchPanel(view),
    undo: () => undo(view),
    redo: () => redo(view),
    focus: () => view.focus(),
    destroy: () => view.destroy()
  };
}

window.IfEdytor = { create };
