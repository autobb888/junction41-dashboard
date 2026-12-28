// As much of IndexedDB as src/hires/keep.js uses, for Node, which has none. Values are copied as a browser copies them. Transactions
// that write wait for each other, and one ends by itself as soon as nothing more was asked of it. What a real browser does with the
// same store was tried in Chromium (28 December 2026).
const later = (work) => setTimeout(work, 0);

export function tinyIdb({ refuse } = {}) {
  const tables = new Map(); // of the one database, name → Map
  let queue = Promise.resolve();

  function transaction(name, mode = 'readonly') {
    const tx = { error: null };
    const table = tables.get(name);
    const asked = [];
    let saved, state = 'waits', finish;
    const end = (how) => { state = 'over'; later(() => { tx[how]?.(); finish(); }); };
    function next() {
      if (state !== 'runs') return;
      const one = asked.shift();
      if (!one) { end('oncomplete'); return; }
      try { one.request.result = one.work(); one.request.onsuccess?.(); } catch (error) { one.request.error = error; one.request.onerror?.(); tx.error = error; tx.abort(); return; }
      later(next);
    }
    const ask = (work) => {
      if (state === 'over') throw new DOMException('The transaction has finished.', 'TransactionInactiveError');
      const request = {};
      asked.push({ request, work });
      return request;
    };
    const writes = (work) => ask(() => { if (mode !== 'readwrite') throw new DOMException('read only', 'ReadOnlyError'); return work(); });
    tx.abort = () => {
      if (state === 'over') return;
      if (saved) { table.clear(); for (const [k, v] of saved) table.set(k, v); }
      end('onabort');
    };
    tx.objectStore = () => ({
      get: (key) => ask(() => structuredClone(table.get(key))),
      getAllKeys: () => ask(() => [...table.keys()].sort()),
      put: (value, key) => {
        if (refuse?.(value)) throw new DOMException('could not be cloned', 'DataCloneError');
        const copy = structuredClone(value);
        return writes(() => { table.set(key, copy); return key; });
      },
      delete: (key) => writes(() => { table.delete(key); }),
      clear: () => writes(() => table.clear()),
    });
    const run = () => new Promise((ok) => { finish = ok; saved = mode === 'readwrite' ? new Map(table) : null; state = 'runs'; later(next); });
    if (mode === 'readwrite') queue = queue.then(run);
    else queue.then(run);
    return tx;
  }

  return {
    /** What lies in it, for a test that searches it. */
    all: () => Object.fromEntries([...tables.values()].flatMap((table) => [...table])),
    open() {
      const request = {};
      later(() => {
        request.result = { transaction, createObjectStore: (table) => { tables.set(table, new Map()); }, close() {} };
        if (tables.size === 0) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}
