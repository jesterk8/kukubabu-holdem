// Encrypt or decrypt the host add-on bundle (assets/ext.dat).
//   node tools/ext.mjs enc <plain.js> <key>   -> writes assets/ext.dat
//   node tools/ext.mjs dec <key>              -> prints the source
import { webcrypto as c } from 'node:crypto';
import fs from 'node:fs';
const [mode, a, b] = process.argv.slice(2);
const enc = new TextEncoder(), b64 = u => Buffer.from(u).toString('base64'), ub = s => Uint8Array.from(Buffer.from(s, 'base64'));
async function keyFor(pass, salt, n){ const base = await c.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']); return c.subtle.deriveKey({ name:'PBKDF2', salt, iterations:n, hash:'SHA-256' }, base, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']); }
if (mode === 'enc'){
  const salt = c.getRandomValues(new Uint8Array(16)), iv = c.getRandomValues(new Uint8Array(12)), n = 400000;
  const d = await c.subtle.encrypt({ name:'AES-GCM', iv }, await keyFor(b, salt, n), enc.encode(fs.readFileSync(a, 'utf8')));
  fs.writeFileSync(new URL('../assets/ext.dat', import.meta.url), JSON.stringify({ s:b64(salt), i:b64(iv), n, d:b64(new Uint8Array(d)) }));
  console.log('written');
} else if (mode === 'dec'){
  const j = JSON.parse(fs.readFileSync(new URL('../assets/ext.dat', import.meta.url), 'utf8'));
  const pt = await c.subtle.decrypt({ name:'AES-GCM', iv:ub(j.i) }, await keyFor(a, ub(j.s), j.n), ub(j.d));
  process.stdout.write(new TextDecoder().decode(pt));
} else console.log('usage: enc <file> <key> | dec <key>');
