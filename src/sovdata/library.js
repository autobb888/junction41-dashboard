// The pinned Verus library, started away from the page: only a worker may run WebAssembly here (nginx.conf).
import { SealError, toHex, wrapRawLib } from './shared/index.ts';
import { runGlue } from './verusGlue.js';

// This catches a damaged or half-updated file. It can't protect from whoever serves the site: they serve this line too.
const WASM_SHA256 = 'c13568dde37dce899f24dbb5dd19d90bf1c8a077311e08d63454f7864d34da4b';

function startLibrary(wasm) {
  const lib = {};
  try {
    runGlue(lib, () => ({ readFileSync: () => wasm }), {}, '');
  } catch (e) {
    throw new SealError('SEAL_LIB', `The Verus library could not be started (${e.message}).`);
  }
  return lib;
}

/** `loadRaw` fetches the WebAssembly file. Gives a function for the library, which is loaded when it is first asked for. */
export function libraryFrom(loadRaw) {
  async function fetchLibrary() {
    const wasm = await loadRaw().catch((e) => {
      // Not a code of the SDK's: there the library is never downloaded.
      throw new SealError('LIB_DOWNLOAD', `The Verus library could not be downloaded (${e.message}).`);
    });
    if (toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', wasm))) !== WASM_SHA256) {
      throw new SealError('SEAL_LIB_HASH', 'The Verus library is not the expected file.');
    }
    return wrapRawLib(() => startLibrary(wasm));
  }

  let loading;
  return () => (loading ??= fetchLibrary().catch((e) => {
    loading = undefined; // so that the next call tries again
    throw e;
  }));
}

/** For a worker: the file under its address. */
export const loadWasm = (url) => async () => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};
