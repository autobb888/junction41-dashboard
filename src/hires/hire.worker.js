import { loadWasm } from '../sovdata/library.js';
import wasmUrl from '../sovdata/veruszsupport_bg.wasm?url';
import { NETWORK } from '../utils/currency.js';
import { createCore } from './core.js';

const handle = createCore({ loadRaw: loadWasm(wasmUrl), network: NETWORK });

self.onmessage = async ({ data: { id, ...message } }) => {
  const tell = (progress) => self.postMessage({ id, progress });
  self.postMessage({ id, ...(await handle(message, tell)) });
};
