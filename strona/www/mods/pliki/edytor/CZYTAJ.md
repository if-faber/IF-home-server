# Edytor modułu „Pliki”

`codemirror.js` to CodeMirror 6 (licencja MIT, `LICENSE-codemirror.txt`) złożony w jeden plik z `zrodlo.mjs`. Strona niczego nie pobiera z internetu.

Budowanie po zmianie `zrodlo.mjs` albo wersji w `package.json`:

    npm install --ignore-scripts
    npx esbuild zrodlo.mjs --bundle --minify --format=iife --target=es2022 --charset=utf8 --legal-comments=none --outfile=codemirror.js
