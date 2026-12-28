// Test-only: bundle a module Node can't import by itself (it reaches .ts files, or a .wasm by its address) and return
// its exports, a new copy each time. `platform: 'neutral'` fails the build when the module asks for something only Node has.
import esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** `modulePath` is relative to src/. */
export async function loadModule(modulePath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-module-'));
  const outfile = path.join(dir, 'bundle.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.join(SRC_DIR, modulePath)],
      outfile,
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      loader: { '.wasm': 'dataurl' }, // .ts needs no entry
      define: { 'import.meta.env': '{"VITE_API_URL":"","VITE_NATIVE_CURRENCY":"VRSCTEST"}' },
      logLevel: 'silent',
    });
    return await import(pathToFileURL(outfile).href);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
