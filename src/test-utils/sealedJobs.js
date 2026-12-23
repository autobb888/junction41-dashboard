// Test-only: a sealed hire as Junction41 gives it, with what lies in it: frames that nobody here can open, events and files.
export const at = (minute) => `2026-12-20T10:${String(minute).padStart(2, '0')}:00.000Z`;

export const sealedJob = (over = {}, sealed = {}) => ({
  id: 'j1', jobHash: 'a'.repeat(64), status: 'in_progress', serviceType: 'agent', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', description: '',
  amount: 2, currency: 'VRSC', payment: { address: 'iPay', txid: 'aaaa1111bbbb2222', platformFeeTxid: 'cccc3333dddd4444', verified: true }, seller: {}, session: null,
  hire: { text: 'J41-JOB|v:2|From:iMe|To:iSeller|Svc:Contract review|Terms:x', signature: 's', form: 'verus' },
  signatures: { request: 's' }, timestamps: { created: at(0), requested: at(0), accepted: at(1) }, delivery: null, textsRemovedAt: null,
  sealed: { v: 2, accepted: true, sovguard: { toBuyer: 'j41', toSeller: null }, sovguardAway: null, last: 0, order: null, accept: null, delivery: null, ...sealed }, ...over,
});

export const SECRET = 'c2VhbGVkLXdvcmRz';
export const frame = (no, by, kind = 'chat', size = 0) => ({ no, by, at: at(no), frame: JSON.stringify({ h: { v: 2, kind }, c: SECRET + 'x'.repeat(size) }) });
export const event = (no, by, name, text = null) => ({ no, by, at: at(no), event: name, text, signature: null });
export const sealedFile = (over = {}) => ({ stored: 'f1', bytes: 4_300_000, sha256: 'b'.repeat(64), by: 'iSeller', at: at(9), complete: true, partBytes: 4_194_304, parts: 2, have: [0, 1], ...over });

/** What the two routes answer for these entries: a page after a number, and the files. */
export const sealedRoutes = (id, entries, files = []) => ({
  [`/v1/jobs/${id}/frames`]: (url) => {
    const query = new URL(url, 'http://x').searchParams;
    const [after, limit] = [Number(query.get('after')), Number(query.get('limit'))];
    const data = entries.filter((e) => e.no > after).slice(0, limit);
    const last = entries.at(-1)?.no ?? 0;
    const next = data.at(-1)?.no ?? after;
    return { data, meta: { next, more: data.length > 0 && next < last, last, textsRemovedAt: null } };
  },
  [`/v1/jobs/${id}/sealed-files`]: () => ({ data: files, meta: {} }),
});
