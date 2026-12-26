// samba-haslo.js — czy to login i hasło Samby tego serwera (Darek 25.12.2026: domownik loguje się kontem Samby).
// Pytamy Sambę tak jak Windows: SMB2 i NTLMv2, tylko logowanie, bez otwierania udziałów. Hasło nie idzie przez sieć
// otwartym tekstem i nigdzie go nie zapisujemy. Samba z „map to guest = bad user” wpuszcza nieznany login jako gościa —
// taka odpowiedź to dla nas odmowa.
const net = require("net");
const fs = require("fs");
const crypto = require("crypto");

const TIMEOUT_MS = 8000;
const OK = 0, MORE = 0xc0000016;
const DISABLED = [0xc0000072, 0xc0000193, 0xc0000234];             // konto wyłączone, wygasłe, zablokowane
const REFUSED = [0xc000006d, 0xc000006a, 0xc0000064, 0xc0000022, 0xc000006e, 0xc0000071, 0xc0000224];
const FLAGS = 0x00088205;                                           // Unicode, NTLM, rozszerzona sesja, target info

const utf16 = (text) => Buffer.from(text, "utf16le");
const hmac = (key, ...parts) => parts.reduce((h, p) => h.update(p), crypto.createHmac("md5", key)).digest();

// MD4 (RFC 1320) — Node z OpenSSL 3 już go nie ma, a hasło Samby jest z niego liczone.
function md4(input) {
  const rol = (x, n) => (x << n) | (x >>> (32 - n));
  const size = (((input.length + 8) >> 6) + 1) * 64, data = Buffer.alloc(size);
  input.copy(data);
  data[input.length] = 0x80;
  data.writeUInt32LE((input.length * 8) >>> 0, size - 8);
  let s = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  const rounds = [
    { f: (x, y, z) => (x & y) | (~x & z), k: 0, r: [3, 7, 11, 19], o: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
    { f: (x, y, z) => (x & y) | (x & z) | (y & z), k: 0x5a827999, r: [3, 5, 9, 13], o: [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15] },
    { f: (x, y, z) => x ^ y ^ z, k: 0x6ed9eba1, r: [3, 9, 11, 15], o: [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15] }];
  for (let at = 0; at < size; at += 64) {
    let [a, b, c, d] = s;
    for (const { f, k, r, o } of rounds) for (let i = 0; i < 16; i += 1) {
      const next = rol((a + f(b, c, d) + data.readUInt32LE(at + o[i] * 4) + k) | 0, r[i % 4]);
      [a, b, c, d] = [d, next, b, c];
    }
    s = [s[0] + a, s[1] + b, s[2] + c, s[3] + d].map((x) => x | 0);
  }
  const out = Buffer.alloc(16);
  s.forEach((x, i) => out.writeInt32LE(x, i * 4));
  return out;
}

// Serwer widziany z kontenera: brama sieci Dockera.
function sambaHost() {
  if (process.env.SAMBA_HOST) return process.env.SAMBA_HOST;
  const line = fs.readFileSync("/proc/net/route", "utf8").split("\n").map((l) => l.split(/\s+/)).find((p) => p[1] === "00000000" && p[2]);
  if (!line) throw new Error("brak trasy do serwera");
  return line[2].match(/../g).reverse().map((h) => parseInt(h, 16)).join(".");
}

function packet(command, id, session, body) {
  const head = Buffer.alloc(64);
  head.write("\xfeSMB", 0, "latin1");
  head.writeUInt16LE(64, 4);
  head.writeUInt16LE(1, 6);
  head.writeUInt16LE(command, 12);
  head.writeUInt16LE(31, 14);
  head.writeBigUInt64LE(BigInt(id), 24);
  session.copy(head, 40);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(64 + body.length);
  return Buffer.concat([size, head, body]);
}

function negotiate() {
  const body = Buffer.alloc(40);
  body.writeUInt16LE(36, 0);
  body.writeUInt16LE(2, 2);
  body.writeUInt16LE(1, 4);
  crypto.randomBytes(16).copy(body, 12);
  body.writeUInt16LE(0x0202, 36);
  body.writeUInt16LE(0x0210, 38);
  return body;
}

function setup(token) {
  const body = Buffer.alloc(24);
  body.writeUInt16LE(25, 0);
  body[3] = 1;
  body.writeUInt16LE(88, 12);
  body.writeUInt16LE(token.length, 14);
  return Buffer.concat([body, token]);
}

function ntlmStart() {
  const m = Buffer.alloc(32);
  m.write("NTLMSSP\0", 0, "latin1");
  m.writeUInt32LE(1, 8);
  m.writeUInt32LE(FLAGS, 12);
  return m;
}

function ntlmAnswer(challenge, login, password) {
  const at = challenge.readUInt32LE(44), info = challenge.subarray(at, at + challenge.readUInt16LE(40));
  const key = hmac(md4(utf16(password)), utf16(login.toUpperCase()));
  let time = (BigInt(Date.now()) + 11644473600000n) * 10000n;
  for (let i = 0; i + 4 <= info.length;) {                          // czas serwera, jeśli go podał
    const id = info.readUInt16LE(i), size = info.readUInt16LE(i + 2);
    if (id === 0) break;
    if (id === 7 && size === 8) time = info.readBigUInt64LE(i + 4);
    i += 4 + size;
  }
  const blob = Buffer.alloc(28);
  blob.writeUInt16LE(0x0101, 0);
  blob.writeBigUInt64LE(time, 8);
  crypto.randomBytes(8).copy(blob, 16);
  const rest = Buffer.concat([blob, info, Buffer.alloc(4)]);
  const answer = Buffer.concat([hmac(key, challenge.subarray(24, 32), rest), rest]);
  const head = Buffer.alloc(64), parts = [];
  head.write("NTLMSSP\0", 0, "latin1");
  head.writeUInt32LE(3, 8);
  let offset = 64;
  // Kolejność pól: LM, NTLM, domena, login, komputer, klucz sesji.
  [Buffer.alloc(24), answer, Buffer.alloc(0), utf16(login), utf16("IF-BROWSER"), Buffer.alloc(0)].forEach((part, i) => {
    head.writeUInt16LE(part.length, 12 + i * 8);
    head.writeUInt16LE(part.length, 14 + i * 8);
    head.writeUInt32LE(offset, 16 + i * 8);
    parts.push(part);
    offset += part.length;
  });
  head.writeUInt32LE(FLAGS, 60);
  return Buffer.concat([head, ...parts]);
}

// "ok" | "bad" (zły login albo hasło) | "disabled"; brak odpowiedzi Samby = wyjątek.
module.exports = async function checkSamba(login, password) {
  const socket = net.connect({ host: sambaHost(), port: 445 });
  let data = Buffer.alloc(0), wake = () => {}, failure = null;
  const stop = (error) => { failure = failure || error; wake(); };
  const timer = setTimeout(() => stop(new Error("Samba nie odpowiada")), TIMEOUT_MS);
  socket.on("data", (part) => { data = Buffer.concat([data, part]); if (data.length > 1024 * 1024) stop(new Error("za długa odpowiedź")); wake(); });
  socket.on("error", stop);
  socket.on("close", () => stop(new Error("Samba zamknęła połączenie")));
  const ask = async (bytes) => {
    socket.write(bytes);
    for (;;) {
      if (data.length >= 4 && data.length >= 4 + data.readUIntBE(1, 3)) {
        const size = data.readUIntBE(1, 3), answer = data.subarray(4, 4 + size);
        data = data.subarray(4 + size);
        if (size < 72 || answer.toString("latin1", 0, 4) !== "\xfeSMB") throw new Error("nieznana odpowiedź Samby");
        return answer;
      }
      if (failure) throw failure;
      await new Promise((resolve) => { wake = resolve; });
    }
  };
  try {
    const none = Buffer.alloc(8);
    if ((await ask(packet(0, 0, none, negotiate()))).readUInt32LE(8) !== OK) throw new Error("Samba nie przyjęła połączenia");
    const first = await ask(packet(1, 1, none, setup(ntlmStart())));
    if (first.readUInt32LE(8) !== MORE) throw new Error("Samba nie zaczęła logowania");
    const from = first.indexOf("NTLMSSP\0", 64, "latin1");
    if (from < 0) throw new Error("Samba nie zaczęła logowania");
    const last = await ask(packet(1, 2, Buffer.from(first.subarray(40, 48)), setup(ntlmAnswer(first.subarray(from), login, password))));
    const status = last.readUInt32LE(8);
    if (status === OK) return (last.readUInt16LE(66) & 3) ? "bad" : "ok";   // 1 = gość, 2 = bez konta
    if (DISABLED.includes(status)) return "disabled";
    if (REFUSED.includes(status)) return "bad";
    throw new Error(`Samba odpowiedziała błędem 0x${status.toString(16)}`);
  } finally { clearTimeout(timer); socket.destroy(); }
};
module.exports.md4 = md4;
