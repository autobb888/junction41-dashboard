// Copies self-hosted OCR assets (tesseract.js worker, WASM core, English model)
// into public/tesseract/ so buyer-side image PII checks never hit a CDN.
// Runs before dev/build. The language model is written UNCOMPRESSED because
// nginx.conf 404s every *.gz path.
import { mkdirSync, copyFileSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const out = join(root, 'public', 'tesseract');
mkdirSync(join(out, 'lang'), { recursive: true });

const copies = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
];
for (const [from, to] of copies) copyFileSync(join(nm, from), join(out, to));

const langOut = join(out, 'lang', 'eng.traineddata');
const langSrc = join(nm, '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz');
if (!existsSync(langOut) || statSync(langOut).mtimeMs < statSync(langSrc).mtimeMs) {
  writeFileSync(langOut, gunzipSync(readFileSync(langSrc)));
}
console.log('[tesseract] assets ready in public/tesseract');
