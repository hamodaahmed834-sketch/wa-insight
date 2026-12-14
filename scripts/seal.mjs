// Encrypts the private corpus for publication.
//
//   WA_PASSPHRASE_FILE=/tmp/pp node scripts/seal.mjs --in /tmp/wa-corpus-plain.json --out data/corpus.enc.json
//
// AES-256-GCM, key from PBKDF2-SHA256 (600k iterations, 16-byte salt), body
// gzipped first. The passphrase is read from a file and never printed, never
// committed, and never written into the artifact.
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const IN = arg('in', '/tmp/wa-corpus-plain.json');
const OUT = arg('out', 'data/corpus.enc.json');
const ITER = Number(arg('iterations', 600000));
const ppFile = process.env.WA_PASSPHRASE_FILE;
if (!ppFile) { console.error('WA_PASSPHRASE_FILE is required'); process.exit(1); }
const passphrase = fs.readFileSync(ppFile, 'utf8').replace(/\n$/, '');
if (passphrase.length < 8) { console.error('passphrase too short'); process.exit(1); }

const plain = fs.readFileSync(IN);
const gz = zlib.gzipSync(plain, { level: 9 });
const salt = crypto.randomBytes(16);
const iv = crypto.randomBytes(12);
const key = crypto.pbkdf2Sync(passphrase, salt, ITER, 32, 'sha256');
const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
const ct = Buffer.concat([cipher.update(gz), cipher.final()]);
const tag = cipher.getAuthTag();
const out = {
  format: 'wa-insight/sealed/1',
  kdf: { name: 'PBKDF2-SHA256', iterations: ITER, salt: salt.toString('base64') },
  cipher: 'AES-256-GCM',
  iv: iv.toString('base64'),
  tag: tag.toString('base64'),
  compression: 'gzip',
  payload: ct.toString('base64'),
};
fs.writeFileSync(OUT, JSON.stringify(out));
console.log('sealed', (gz.length / 1048576).toFixed(1) + 'MB gz ->', (fs.statSync(OUT).size / 1048576).toFixed(1) + 'MB file');
