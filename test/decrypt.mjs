// Writes the sealed bundle out so the guard can run against the published files.
//   node test/decrypt.mjs <password> <out-dir>
import fs from 'fs'; import zlib from 'zlib';
const [, , pass, outDir] = process.argv;
if (!pass || !outDir) { console.error('usage: node test/decrypt.mjs <password> <out-dir>'); process.exit(2); }
const s = JSON.parse(fs.readFileSync(new URL('../data/secure.enc.json', import.meta.url), 'utf8'));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: Buffer.from(s.kdf.salt, 'base64'), iterations: s.kdf.iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
const all = Buffer.concat([Buffer.from(s.payload, 'base64'), Buffer.from(s.tag, 'base64')]);
const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(s.iv, 'base64'), tagLength: 128 }, key, all);
const data = JSON.parse(zlib.gunzipSync(Buffer.from(plain)).toString('utf8'));
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outDir + '/acts-layer.json', JSON.stringify(data.layer));
fs.writeFileSync(outDir + '/iterations.json', JSON.stringify(data.iterations));
console.log('wrote', outDir + '/acts-layer.json and iterations.json');
