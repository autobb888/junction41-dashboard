// The files of a sealed hire on their way: sealed here and sent in parts, or fetched and opened here. Junction41 has their length and a name that
// was made up, and nothing else of them.
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { apiFetch } from '../utils/api.js';
import { failure, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';

const PART = 8 * 1024 * 1024; // as large as Junction41 takes one
const PART_LIMIT_MS = 10 * 60_000;
const TRIES = 3;
const STALL_MS = 30_000;
/** What a browser shows and never runs. Anything else is only saved. */
const PICTURES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const PLAIN = 'application/octet-stream';

/** Its pieces, also in a browser whose streams can't be walked through. */
async function* piecesOf(stream, wait = (step) => step) {
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await wait(reader.read());
    if (done) return;
    yield value;
  }
}

/** The sealed file in parts. They are blobs, so that the browser may put them on its disk: a phone has no room for 100 MB twice. */
async function inParts(sealed) {
  const parts = [];
  let [some, size, bytes] = [[], 0, 0];
  const hash = { part: sha256.create() };
  const close = () => {
    parts.push({ blob: new Blob(some), sha256: bytesToHex(hash.part.digest()) });
    [some, size, hash.part] = [[], 0, sha256.create()];
  };
  for await (const piece of sealed) {
    for (let from = 0; from < piece.length;) {
      const taken = piece.slice(from, from + PART - size);
      some.push(taken);
      hash.part.update(taken);
      [size, bytes, from] = [size + taken.length, bytes + taken.length, from + taken.length];
      if (size === PART) close();
    }
  }
  if (size > 0) close();
  return { parts, bytes };
}

const isTrouble = ({ code, status }) => code === 'UNREACHABLE' || status === 429 || status >= 500;
async function patiently(send) {
  for (let left = TRIES; ;) {
    try { return await send(); } catch (e) { if (!isTrouble(e) || (left -= 1) === 0) throw e; }
  }
}

/** Sends a file of the person. `files`: the address of the hire's files. Gives its entry for the list that the seller gets. `tell({ sent, of })`. */
export async function sendFile({ hire, files, file, tell }) {
  const { sealed, file: entry } = hire.sealFile(piecesOf(file.stream()), { name: file.name, type: file.type });
  const { parts, bytes } = await inParts(sealed);
  const { stored, hash } = entry();
  await patiently(() => fetchWithin(files, { method: 'POST', ...jsonBody({ stored, bytes, sha256: hash }), ms: PRESS_LIMIT_MS }));
  for (const [i, { blob, sha256: partHash }] of parts.entries()) {
    tell({ sent: i, of: parts.length });
    await patiently(() => fetchWithin(`${files}/${stored}/parts/${i + 1}`, { method: 'PUT', headers: { 'Content-Type': PLAIN, 'x-part-sha256': partHash }, body: blob, ms: PART_LIMIT_MS }));
  }
  return entry();
}

/** Fetches a file and opens it. Gives a Blob of its own bytes, once all of them are here and are what the other side sent. */
export async function fetchFile({ hire, files, entry }) {
  const limit = new AbortController();
  let timer;
  const wait = async (step) => {
    timer = setTimeout(() => limit.abort(), STALL_MS);
    try { return await step; } catch { throw failure('UNREACHABLE'); } finally { clearTimeout(timer); }
  };
  const res = await wait(apiFetch(`${files}/${entry.stored}`, { retry429: false, cache: 'no-store', signal: limit.signal }));
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({}));
    throw failure(error?.code ?? `HTTP_${res.status}`, { status: res.status });
  }
  const parts = [];
  return hire.openFile(entry, piecesOf(res.body, wait), {
    write: (piece) => { parts.push(new Blob([piece])); },
    finish: () => new Blob(parts, { type: PICTURES.includes(entry.type) ? entry.type : PLAIN }),
    discard: () => { parts.length = 0; },
  });
}
