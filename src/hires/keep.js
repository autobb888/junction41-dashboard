// What this browser keeps of somebody's sealed hires, for all its tabs: the key of each month, requests that the phone has to answer,
// and the notes of each hire. Only the worker of the hires reads it. The page itself does no more than empty it.
//
//   root/<number>     the key of a month, which can't be taken out of the browser
//   ask/<number>      the request for one, with the one-time key for its answer, locked
//   order/<listing>   an order that waits for the phone. Its words are in it as the sealed packet and in no other form
//   made/<hire>       which order it is, for a hire that was ordered in this browser
//   sale/<hire>       what the catalog said of the data or the skill when it was ordered, locked
//   step/<hire>       a later step that waits for the phone. In place of its words it has a hash; those of a review, which are for everybody, stand there
//   said/<hire>       which words went to the seller for a step that isn't done yet
//   notes/<ref>       numbers and hashes of a hire's messages; those that weren't sent yet are sealed
//   seen/<seller>     the number of the key that a seller had last
//
// All of it belongs to one person, whose it is stands beside it (OWNER), and each reading and each change looks at that in the same
// transaction. So a worker that began before a sign-out can't bring anything back after it. A record with `until` is gone at that time.
const DB = 'j41-hires';
const TABLE = 'kept';
const OWNER = 'owner';
const LOCK = 'lock';
const SIGN_OUT_WAITS_MS = 3000;

export const CANT_FORGET = "This browser couldn't delete the key of your hires. Delete the data of this website in its settings.";

const forgotten = () => Object.assign(new Error('FORGOTTEN'), { code: 'FORGOTTEN' });
const isOver = (value, now) => value?.until <= now;

function open(idb) {
  return new Promise((resolve, reject) => {
    const request = idb.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** `work(table, give)` in one transaction. What it gives comes out once all of it is saved; if it throws, nothing is. */
function inOne(db, mode, work) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TABLE, mode);
    let given, thrown;
    const safely = (step) => (...args) => {
      try { step(...args); } catch (error) { thrown = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve(given);
    tx.onabort = () => reject(thrown ?? tx.error);
    const table = tx.objectStore(TABLE);
    const read = (key, then) => { const request = table.get(key); request.onsuccess = safely(() => then(request.result)); };
    const names = (then) => { const request = table.getAllKeys(); request.onsuccess = safely(() => then(request.result)); };
    safely(work)({ read, names, put: (value, key) => table.put(value, key), delete: (key) => table.delete(key), clear: () => table.clear() }, (value) => { given = value; });
  });
}

/** Makes the store this person's: with somebody else's in it, all of that goes first. Gives its mark and its lock. */
async function own(db, person, now) {
  const spare = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); // before the transaction, which waits for nothing
  const mine = { person, id: crypto.randomUUID() };
  return inOne(db, 'readwrite', (table, give) => table.read(OWNER, (owner) => {
    if (owner?.person !== person) {
      table.clear();
      table.put(mine, OWNER);
      table.put(spare, LOCK);
      give({ id: mine.id, lock: spare });
      return;
    }
    table.read(LOCK, (lock) => give({ id: owner.id, lock }));
    table.names((all) => all.filter((name) => name.includes('/')).forEach((name) => table.read(name, (value) => { if (isOver(value, now())) table.delete(name); })));
  }));
}

/** The same for a browser that keeps nothing: until the page is loaded again. */
function inMemory() {
  const kept = new Map();
  return {
    change: async (name, change) => {
      const { value, result } = change(kept.get(name));
      if (value === undefined) kept.delete(name); else kept.set(name, value);
      return result;
    },
    names: async () => [...kept.keys()],
  };
}

function inDb(db, id) {
  const asOwner = (mode, work) => inOne(db, mode, (table, give) => table.read(OWNER, (owner) => {
    if (owner?.id !== id) throw forgotten();
    work(table, give);
  }));
  return {
    change: (name, change) => asOwner('readwrite', (table, give) => table.read(name, (saved) => {
      const { value, result } = change(saved);
      if (value === undefined) table.delete(name); else if (value !== saved) table.put(value, name);
      give(result);
    })),
    names: () => asOwner('readonly', (table, give) => table.names(give)),
  };
}

const IV_BYTES = 12;

/**
 * The store of this person, for one worker. Every call can fail with FORGOTTEN: somebody signed out, or somebody else signed in.
 * `keepsNothing`: this browser has no place for it, so it lasts until the page is loaded again.
 */
export async function enter(person, { idb = globalThis.indexedDB, now = Date.now } = {}) {
  let place, lock;
  try {
    const db = await open(idb);
    const mine = await own(db, person, now);
    lock = mine.lock;
    place = inDb(db, mine.id);
  } catch {
    lock = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    place = null;
  }
  const keepsNothing = !place;
  const { change, names } = place ?? inMemory();
  return {
    keepsNothing,
    /** `change(saved)` gives `{ value, result }` and waits for nothing. Nobody else gets in between. `value` undefined: it goes. */
    change,
    get: (name) => change(name, (saved) => ({ value: saved, result: saved === undefined || isOver(saved, now()) ? null : saved })),
    put: (name, value) => change(name, () => ({ value })),
    drop: (name) => change(name, () => ({ value: undefined })),
    names: async (start) => (await names()).filter((name) => name.includes('/') && name.startsWith(start)),
    /** A FrameStore of the SDK. */
    notes: (ref) => ({
      update: (step) => change(`notes/${ref}`, (saved) => { const { state, result } = step(saved); return { value: state, result }; }),
    }),
    /** So that no key and no word lies there as it is. It keeps a fault or a copy of the store from giving them away, and nobody who runs in this page. */
    async lock(bytes) {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      return { iv, sealed: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, bytes)) };
    },
    unlock: async ({ iv, sealed }) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, lock, sealed)),
  };
}

/** Somebody is signed in: what belongs to anybody else goes. */
export async function keepOnly(person, { idb = globalThis.indexedDB } = {}) {
  await open(idb).then((db) => own(db, person, Date.now).finally(() => db.close())).catch(() => {});
}

/** What `work` gives, or `other` when this browser can't do it or says nothing. */
const inTime = (work, ms, other) => Promise.race([work().catch(() => other), new Promise((resolve) => { setTimeout(resolve, ms, other); })]);

/**
 * What of the person's hires waits here, and goes when the browser is emptied: { unsent, orders }. That is how many messages aren't sent, and how many orders
 * and awards the phone was asked for of which nobody here knows yet how they ended.
 */
export async function waitsHere({ idb = globalThis.indexedDB, ms = SIGN_OUT_WAITS_MS } = {}) {
  const nothing = { unsent: 0, orders: 0 };
  if (!idb) return nothing;
  return inTime(async () => {
    const db = await open(idb);
    return inOne(db, 'readonly', (table, give) => {
      const all = { ...nothing };
      give(all);
      const readAll = (start, each) => table.names((names) => names.filter((name) => name.startsWith(start)).forEach((name) => table.read(name, each)));
      readAll('notes/', (notes) => { all.unsent += notes?.unsent?.length ?? 0; });
      readAll('order/', (order) => { all.orders += order?.challengeId && !isOver(order, Date.now()) ? 1 : 0; });
    }).finally(() => db.close());
  }, ms, nothing);
}
export const unsentHere = async (how) => (await waitsHere(how)).unsent;

/** Signing out. False when this browser couldn't do it: whoever signs out has to be told. */
export async function forgetAll({ idb = globalThis.indexedDB, ms = SIGN_OUT_WAITS_MS } = {}) {
  if (!idb) return true;
  return inTime(async () => {
    const db = await open(idb);
    await inOne(db, 'readwrite', (table) => table.clear()).finally(() => db.close());
    return true;
  }, ms, false);
}
