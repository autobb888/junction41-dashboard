import { createCore } from './workerCore.js';
import wasmUrl from './veruszsupport_bg.wasm?url';

const handle = createCore({
  async loadRaw() {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  },
});

self.onmessage = async ({ data: { id, ...message } }) => {
  const tell = (progress) => self.postMessage({ id, progress });
  self.postMessage({ id, ...(await handle(message, tell)) });
};
