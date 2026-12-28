import { loadWasm } from './library.js';
import { createCore } from './workerCore.js';
import wasmUrl from './veruszsupport_bg.wasm?url';

const handle = createCore({ loadRaw: loadWasm(wasmUrl) });

self.onmessage = async ({ data: { id, ...message } }) => {
  const tell = (progress) => self.postMessage({ id, progress });
  self.postMessage({ id, ...(await handle(message, tell)) });
};
