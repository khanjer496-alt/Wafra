// Test-only port of sealLibraryContribution (src/lib/format-library.ts) so
// route tests can seal patterns the client fixtures do not cover. open.test.cjs
// first proves this port reproduces the client's fixtures byte for byte, so
// anything sealed here is what a phone would send.
const { createHash, createCipheriv } = require('node:crypto');

const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
{
  let v = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = v;
    EXP[i + 255] = v;
    LOG[v] = i;
    v ^= ((v << 1) ^ (v & 0x80 ? 0x11b : 0)) & 0xff;
  }
}
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const sha = (text) => createHash('sha256').update(text, 'utf8').digest();
const hex = (text) => sha(text).toString('hex');

const canonical = (p) => JSON.stringify({ v: 1, s: p.s, m: p.m, c: p.c, t: p.t, a: p.a, b: p.b, d: p.d });
const directionless = (p) => JSON.stringify({ v: 1, s: p.s, m: p.m, c: p.c, t: p.t });
const threshold = (d) => (d === 'credit' ? 5 : 3);

/** Seal arbitrary text under a tag (lets tests seal invalid content). */
function sealText(text, tag, n, x) {
  const key = sha(`wafra-fl-key\u0000${text}`);
  const coefficients = Array.from({ length: n - 1 }, (_, j) => sha(`wafra-fl-coef\u0000${j + 1}\u0000${text}`));
  const y = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) {
    let acc = 0;
    for (let j = coefficients.length - 1; j >= 0; j--) acc = mul(acc ^ coefficients[j][i], x);
    y[i] = acc ^ key[i];
  }
  const iv = sha(`wafra-fl-nonce\u0000${tag}`).subarray(0, 12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(tag, 'utf8'));
  const box = Buffer.concat([cipher.update(text, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return { y: y.toString('hex'), box: box.toString('hex') };
}

function seal(pattern, x, k = 'balance') {
  const text = canonical(pattern);
  const tag = hex(text);
  const { y, box } = sealText(text, tag, threshold(pattern.d), x);
  return { v: 1, tag, stag: hex(directionless(pattern)), s: pattern.s, m: pattern.m, d: pattern.d, k, x, y, box };
}

module.exports = { seal, sealText, canonical, hex, threshold };
