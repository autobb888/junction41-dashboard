import { loadWasm } from '../sovdata/library.js';
import wasmUrl from '../sovdata/veruszsupport_bg.wasm?url';
import { askThePage } from '../utils/away.js';
import { NETWORK } from '../utils/currency.js';
import { createCore } from './core.js';

const handle = createCore({ loadRaw: loadWasm(wasmUrl), network: NETWORK });

const isAnswer = askThePage(self);

self.onmessage = async ({ data: { id, usedAt, ...message } }) => {
  if (isAnswer({ ...message, usedAt })) return;
  const tell = (progress) => self.postMessage({ id, progress });
  self.postMessage({ ...(await handle(message, tell)), id });
};
