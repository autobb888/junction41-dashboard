import { askThePage } from '../utils/away.js';
import { loadWasm } from './library.js';
import { createCore } from './workerCore.js';
import wasmUrl from './veruszsupport_bg.wasm?url';

const handle = createCore({ loadRaw: loadWasm(wasmUrl) });

const isAnswer = askThePage(self);

self.onmessage = async ({ data: { id, usedAt, ...message } }) => {
  if (isAnswer({ ...message, usedAt })) return;
  const tell = (progress) => self.postMessage({ id, progress });
  self.postMessage({ id, ...(await handle(message, tell)) });
};
