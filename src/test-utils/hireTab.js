// Test-only: the worker of the hires as one tab has it, with the real library and the SDK's own code, but beside the test instead of in a
// browser's worker. All that it says to the page is kept in `said`, so that a test can search it.
import fs from 'node:fs';
import { enter } from '../hires/keep.js';
import { loadModule } from './loadModule.js';

export const WASM = new Uint8Array(fs.readFileSync(new URL('../sovdata/veruszsupport_bg.wasm', import.meta.url)));
let core, library;
/** The Verus library itself, for the wallet and the seller of a test. */
export const verusLib = () => (library ??= loadModule('sovdata/library.js').then(({ libraryFrom }) => libraryFrom(async () => WASM)()));

/** `idb` and `locks` are shared by the tabs of a browser. `isNew`: nothing of an earlier tab is in this one's memory, the Verus library neither. Gives `{ ask, said }`: `ask` is askHires of src/hires/hireWorker.js. */
export async function hireTab({ idb, locks, now, isNew = false, ...how }) {
  core ??= loadModule('hires/core.js');
  const { createCore } = await (isNew ? loadModule('hires/core.js') : core);
  const handle = createCore({ loadRaw: async () => WASM, network: 'verustest', enter: (person) => enter(person, { idb, now }), locks, now, ...how });
  const said = [];
  return {
    said,
    async ask(type, fields, onProgress) {
      const { id: _, ...message } = { ...fields, type, id: 0 }; // as on the way to a worker, where `id` is the number of the question
      const { error, ...answer } = await handle(message, (at) => { said.push(structuredClone(at)); onProgress?.(at); });
      said.push(structuredClone({ error, ...answer }));
      if (error) throw Object.assign(new Error(error.code), error);
      return answer;
    },
  };
}
