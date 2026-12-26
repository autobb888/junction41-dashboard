// What the sale worker does, apart from being a worker (that is sale.worker.js): starts the pinned Verus library, and
// makes keys, opens a wallet's answer, tries a key and opens a purchase with it. Every message gets an answer; an error is
// one too.
import {
  SealError, equalBytes, fromHex, openPart, openWalletAnswer, sealPart, toHex, wrapRawLib,
} from './shared/index.ts';
import { sha256 } from '@noble/hashes/sha2.js';
import { openSale } from './openSale.js';
import { checkSkill, isSkillRecord } from './skillCheck.js';
import { runGlue } from './verusGlue.js';

// This catches a damaged or half-updated file. It can't protect from whoever serves the site: they serve this line too.
const WASM_SHA256 = 'c13568dde37dce899f24dbb5dd19d90bf1c8a077311e08d63454f7864d34da4b';

const since = (start) => Math.round(performance.now() - start);

function startLibrary(wasm) {
  const lib = {};
  try {
    runGlue(lib, () => ({ readFileSync: () => wasm }), {}, '');
  } catch (e) {
    throw new SealError('SEAL_LIB', `The Verus library could not be started (${e.message}).`);
  }
  return lib;
}

/** `loadRaw` fetches the WebAssembly file. Returns `handle(message, tell)`, a promise of the answer; `tell` hears how far it is. */
export function createCore({ loadRaw }) {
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
  const library = () => (loading ??= fetchLibrary().catch((e) => {
    loading = undefined; // so that the next call tries again
    throw e;
  }));

  const partsHere = new Map(); // of a purchase whose download broke off (openSale.js)
  const handlers = {
    async load() {
      const start = performance.now();
      await library();
      return { loadMs: since(start) };
    },

    // A key nobody derives again, so nothing but the seed needs to be random.
    async newOneTimeKey() {
      const none = new Uint8Array(20);
      const seed = crypto.getRandomValues(new Uint8Array(32));
      const { address, ivk } = (await library()).zGetEncryptionAddress(seed, none, none, 0);
      seed.fill(0);
      return { addressHex: toHex(address), ivkHex: toHex(ivk) };
    },

    async openAnswer({ ivkHex, epk, objectdata }) {
      const key = openWalletAnswer(await library(), fromHex(ivkHex), { epk: fromHex(epk), objectdata: fromHex(objectdata) });
      return {
        addressHex: toHex(key.address),
        ivkHex: toHex(key.ivk),
        requestIdHex: key.requestId && toHex(key.requestId),
        wrapped: key.wrapped,
      };
    },

    /** Seals that many bytes to the address and opens them with the key. */
    async roundTrip({ addressHex, ivkHex, bytes }) {
      const lib = await library();
      const content = new Uint8Array(bytes).map((_, i) => i % 251); // a prime, so a block never equals the next one
      let start = performance.now();
      const part = sealPart(lib, fromHex(addressHex), content);
      const sealMs = since(start);
      start = performance.now();
      const opened = openPart(lib, fromHex(ivkHex), part);
      return { ok: equalBytes(opened, content), sealMs, openMs: since(start) };
    },

    /** The package of a skill that somebody has as a `file`, held against its `record`. It needs no key and no library. */
    async checkSkill({ file, record }) {
      if (!isSkillRecord(record)) throw new SealError('NO_RECORD', 'This is not the record of a skill.');
      if (file.size === record.bytes) return checkSkill(new Uint8Array(await file.arrayBuffer()), record, sha256);
      const wrong = `This isn't the package that the seller published as edition ${record.edition.number}. It has ${file.size} bytes, and theirs has ${record.bytes}.`;
      return { ok: false, wrong: [wrong], files: 0, notSaid: [], acts: [], more: false };
    },

    openSale: async (message, tell) => openSale(await library(), message, tell, partsHere),
  };

  return async function handle(message, tell) {
    try {
      return await handlers[message.type](message, tell);
    } catch (e) {
      // Any other error could quote what it was given, which may be a key: only its name goes out.
      const { code, message: text } = e instanceof SealError ? e : new SealError('SEAL_LIB', `The worker failed (${e.name}).`);
      return { error: { code, message: text } };
    }
  };
}
