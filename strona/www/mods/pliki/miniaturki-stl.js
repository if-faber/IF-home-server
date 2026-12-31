// mods/pliki/miniaturki-stl.js — miniaturki modeli .stl, rysowane w przeglądarce (Darek 31.12.2026). Serwer daje sam plik,
// obrazek powstaje raz i zostaje w pamięci przeglądarki (IndexedDB). Gdy się nie uda, zostaje ikona.
const PL_STL_MAX = 60 * 1024 * 1024;          // ta sama granica co na serwerze (pliki.js)
let plStlLine = Promise.resolve(), plStlGl = null, plStlDb = null;

// Binarny ma długość zgodną z licznikiem trójkątów; reszta to tekstowy.
function plStlRead(buf) {
  const view = new DataView(buf), n = buf.byteLength >= 84 ? view.getUint32(80, true) : 0;
  if (n && buf.byteLength >= 84 + n * 50) {
    if (buf.byteLength === 84 + n * 50 || !new TextDecoder().decode(buf.slice(0, 5)).startsWith("solid")) {
      const out = new Float32Array(n * 9);
      for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) out[i * 9 + j] = view.getFloat32(96 + i * 50 + j * 4, true);
      return out;
    }
  }
  const out = [];
  for (const m of new TextDecoder().decode(buf).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) out.push(+m[1], +m[2], +m[3]);
  out.length -= out.length % 9;
  return new Float32Array(out);
}

function plStlSetup() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, "attribute vec3 p,n;varying float l;void main(){l=.35+.65*max(dot(n,normalize(vec3(-.3,.5,.8))),0.);gl_Position=vec4(p,1);}"],
    [gl.FRAGMENT_SHADER, "precision mediump float;varying float l;void main(){gl_FragColor=vec4(vec3(.96,.52,.12)*l,1);}"]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.viewport(0, 0, 256, 256);
  for (const name of ["p", "n"]) gl.enableVertexAttribArray(gl.getAttribLocation(program, name));
  return { canvas, gl, program, p: gl.createBuffer(), n: gl.createBuffer() };
}

// Widok z przodu i z góry (oś Z w górę, jak w slicerze), model wypełnia kadr.
function plStlDraw(tri) {
  plStlGl = plStlGl || plStlSetup();
  if (!plStlGl || !tri.length) return "";
  const { canvas, gl, program } = plStlGl;
  const yaw = Math.PI / 5, tilt = Math.PI / 6;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  const pos = new Float32Array(tri.length), nor = new Float32Array(tri.length);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tri.length; i += 3) {
    const x = tri[i] * cy - tri[i + 1] * sy, y = tri[i] * sy + tri[i + 1] * cy, z = tri[i + 2];
    const v = [x, z * ct + y * st, y * ct - z * st];              // ekran: w prawo, w górę, w głąb
    for (let k = 0; k < 3; k++) { pos[i + k] = v[k]; if (v[k] < min[k]) min[k] = v[k]; if (v[k] > max[k]) max[k] = v[k]; }
  }
  const scale = 1.85 / (Math.max(max[0] - min[0], max[1] - min[1]) || 1), depth = 1.8 / (max[2] - min[2] || 1);
  for (let i = 0; i < pos.length; i += 9) {
    const a = [pos[i + 3] - pos[i], pos[i + 4] - pos[i + 1], pos[i + 5] - pos[i + 2]];
    const b = [pos[i + 6] - pos[i], pos[i + 7] - pos[i + 1], pos[i + 8] - pos[i + 2]];
    let nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = a[0] * b[1] - a[1] * b[0];
    const len = (Math.hypot(nx, ny, nz) || 1) * (nz > 0 ? -1 : 1);      // normalna zawsze w stronę patrzącego
    nx /= len; ny /= len; nz /= -len;
    for (let j = i; j < i + 9; j += 3) {
      nor[j] = nx; nor[j + 1] = ny; nor[j + 2] = nz;
      for (let k = 0; k < 3; k++) pos[j + k] = (pos[j + k] - (min[k] + max[k]) / 2) * (k === 2 ? depth / 2 : scale);
    }
  }
  for (const [name, buffer, data] of [["p", plStlGl.p, pos], ["n", plStlGl.n, nor]]) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.vertexAttribPointer(gl.getAttribLocation(program, name), 3, gl.FLOAT, false, 0, 0);
  }
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, pos.length / 3);
  return canvas.toDataURL("image/png");
}

function plStlStore(mode, work) {
  plStlDb = plStlDb || new Promise((done, fail) => {
    const open = indexedDB.open("if-pliki-stl", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("obrazki");
    open.onsuccess = () => done(open.result);
    open.onerror = () => fail(open.error);
  });
  return plStlDb.then((db) => new Promise((done, fail) => {
    const request = work(db.transaction("obrazki", mode).objectStore("obrazki"));
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  }));
}

// Po jednym naraz, żeby telefon nie trzymał w pamięci kilku dużych modeli.
function plStlThumb(url) {
  const result = plStlLine.then(async () => {
    const saved = await plStlStore("readonly", (s) => s.get(url)).catch(() => "");
    if (saved) return saved;
    const response = await fetch(url);
    if (!response.ok) return "";
    const image = plStlDraw(plStlRead(await response.arrayBuffer()));
    if (image) await plStlStore("readwrite", (s) => s.put(image, url)).catch(() => {});
    return image;
  }).catch(() => "");
  plStlLine = result;
  return result;
}
