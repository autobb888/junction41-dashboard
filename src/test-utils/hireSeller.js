// Test-only: people with a VerusID that really sign, and a seller's program that takes sealed hires, with the SDK's own functions.
import { Buffer } from 'node:buffer';
import { secp256k1 } from '@noble/curves/secp256k1';
import { ripemd160 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { verusLib } from './hireTab.js';
import { loadModule } from './loadModule.js';
import { compute, data, model, skill } from './realAnswers/index.js';
import { idOf } from './phone.js';

let kit;
export const sellerKit = () => (kit ??= (async () => { const all = await loadModule('test-utils/sellerKit.js'); all.useVerusLib(await verusLib()); return all; })());

const base64 = (bytes) => Buffer.from(bytes).toString('base64');
const HEIGHT = 1_234_567;

/** A VerusID with one key. `phone` signs as Verus Mobile does (signdata), `program` as a program does (signmessage). */
export function person(name, { magicHash, signdataHash, encodeBase58check }) {
  const key = sha256(utf8ToBytes(`key of ${name}`));
  const id = idOf(name);
  const address = encodeBase58check(concatBytes(Uint8Array.of(60), ripemd160(sha256(secp256k1.getPublicKey(key, true)))));
  const compact = (hash) => { const s = secp256k1.sign(hash, key, { lowS: true }); return concatBytes(Uint8Array.of(s.recovery + 31), s.toCompactRawBytes()); };
  const height = Uint8Array.of(HEIGHT & 255, (HEIGHT >> 8) & 255, (HEIGHT >> 16) & 255, 0);
  return {
    id, address, name,
    /** As GET /v1/identity/:id/keys answers. */
    keys: { iaddress: id, name: `${name}@`, primaryAddresses: [address], minimumSignatures: 1 },
    phone: (text) => base64(concatBytes(Uint8Array.of(2, 5), height, Uint8Array.of(1, 65), compact(signdataHash('verustest', id, HEIGHT, sha256(utf8ToBytes(text)))))),
    program: (text) => base64(compact(magicHash(text))),
  };
}

/** Notes in memory, written whole each time, as a database does. */
function memoryStore() {
  let saved = null;
  return { async update(change) { const { state, result } = change(saved && JSON.parse(saved)); saved = JSON.stringify(state); return result; } };
}

const hashText = (text) => bytesToHex(sha256(utf8ToBytes(text)));

/** What a seller of this kind offers, as real ones wrote it on a chain (test-utils/realAnswers). A sovagent's work is an entry or an offer, by `helpers`. */
const OFFERS = { computer: ['gpu-rental', compute.data.offer.text], model: ['api-endpoint', model.data.offer.text], data: ['dataset', data.data.offer.text], skill: ['dataset', skill.data.offer.text] };
const READS = { computer: ['computer-1', 'hire-1', 'steps-1'], model: ['hire-1', 'model-1', 'steps-1'], data: ['data-1', 'hire-1', 'steps-1'], skill: ['data-1', 'hire-1', 'steps-1'] };

/**
 * A seller with one listing. `kind`: 'computer', 'model', 'data' or 'skill' (dataSeller.js) in place of a sovagent's work; `price` isn't for them. `now`: seconds. `reads`: what their program says it reads, with 'job-4' the hire of a bounty too. What Junction41 passes on of them: `keys`, `binding()`, `order()`. What their program does with a hire of
 * hireServer.js: `takes`, `says`, `hears`, `uploads`, `delivers`, `opens`, `asks`, `answers`.
 * `helpers`: { perHire, perDay }, for how much it may hire helpers. Then the listing is an offer (`seller.offer`), as only those say it. null: an offer without helpers.
 */
export async function hireSeller(name, { now, price = 3.5, owner = null, helpers, kind = 'work', reads = READS[kind] ?? (helpers ? ['helpers-1', 'hire-1', 'job-4', 'steps-1'] : ['hire-1', 'steps-1']) } = {}) {
  const k = await sellerKit();
  const me = person(name, k);
  const boss = owner && person(owner, k);
  const keyOf = (words) => k.generateSealKeys(sha256(utf8ToBytes(words)), { fromIAddr: me.id, toIAddr: me.id, index: 1 });
  let [intake, number] = [await keyOf(`intake of ${name}`), 5];
  const seller = {
    ...me, owner: boss, reads, kind, intake, serviceType: OFFERS[kind]?.[0] ?? 'agent',
    entry: { name: 'Translation', description: 'One page', pricing: [{ currency: 'VRSCTEST', price }], status: 'active' },
    offer: OFFERS[kind] ? JSON.parse(OFFERS[kind][1]) : helpers === undefined ? null : { v: 1, id: 'translation', name: 'Translation', text: 'One page', status: 'active', price: [{ currency: 'VRSCTEST', amount: String(price) }], agent: { length: '60m', ...(helpers && { helpers: { ...helpers } }) } },
    /** What the buyer signs of the listing. */
    listing() {
      if (!seller.offer) return { service: seller.entry.name, form: 'entry', termsHash: k.listingTermsHash(seller.entry), value: JSON.stringify(seller.entry) };
      const value = k.writeOffer(seller.offer);
      return { service: seller.offer.id, form: 'offer', termsHash: k.offerHash(value), value };
    },
    /** Their program got another key, and opens nothing any more that is sealed for the one before. */
    async newKey() { [intake, number] = [await keyOf(`key ${number + 1} of ${name}`), number + 1]; seller.intake = intake; },
    binding({ caps = 'seal-v2,hires-v2,sovguard-off', epoch = number, exp = now() + 6 * 86_400 } = {}) {
      const { pub } = intake;
      const binding = `J41-KEY-V2|intake|j41-seal-v2|${me.id}|-|${epoch}|${bytesToHex(pub.verusAddress)}|${bytesToHex(sha256(pub.ek))}|${caps}|${exp}|${now() - 7200}`;
      const fresh = `J41-FRESH|${me.id}|${hashText(binding)}|${epoch}|${now() - 3600}`;
      return { owner: me.id, kind: 'intake', epoch, binding, bindingSig: me.phone(binding), fresh, freshSig: me.phone(fresh), ek: Buffer.from(pub.ek).toString('base64url'), exp };
    },
    order: (part = {}) => ({
      seller: me.id, ...seller.listing(), payTo: boss?.id ?? me.id, currency: 'VRSCTEST', sovguardToSeller: null,
      reads: seller.reads, ...(boss && { runBy: { owner: boss.id } }), ...part,
    }),

    /** Opens the order of this hire, takes it, and gives its words. */
    async takes(hire) {
      const { line, packet, wrap, buyerJobKey, buyerSigKey } = hire.body;
      const opened = await k.openHirePacket({ line, packet, wrap, buyerJobKey, buyerSigKey }, [intake]);
      const { send, keep, keys } = await k.sealAccept({ line, buyerJobKey, kHire: opened.kHire, ts: now() });
      hire.accept = { ...send, signature: me.program(send.text) };
      hire.frames = new k.HireFrames({ keys, role: 'seller', signSecret: keep.signSecret, otherSigKey: buyerSigKey, store: memoryStore(), now });
      hire.status = 'accepted';
      return opened.text;
    },
    async says(hire, kind, text, about) {
      const { frame, hash, commit } = await hire.frames.seal(kind, text, about);
      return { hash, commit, ...hire.add(me.id, { frame }) };
    },
    /** What came from the buyer, opened as a seller's program does it; what it has read before doesn't come again. */
    async hears(hire) {
      const got = [];
      for (const { frame } of hire.log) {
        if (!frame || k.parseHireFrame(frame).header.sender !== 'buyer') continue;
        try { got.push(await hire.frames.open(frame)); await hire.frames.done(k.hireFrameHash(frame)); } catch (e) { if (e.code !== 'HIRE_FRAME_DONE') throw e; }
      }
      return got;
    },
    async uploads(hire, fileName, content) {
      const { sealed, file } = k.sealFile([content], { name: fileName });
      const parts = [];
      for await (const part of sealed) parts.push(part);
      hire.stored.set(file().stored, new Uint8Array(Buffer.concat(parts)));
      return file();
    },
    async delivers(hire, text, files = []) {
      let manifest = null;
      if (files.length) {
        const list = await hire.frames.sealManifest(files);
        hire.add(me.id, { frame: list.frame });
        manifest = list.hash;
      }
      const { hash } = await seller.says(hire, 'delivery', text, { manifest });
      const line = k.buildDeliver({ ref: hire.ref, delivery: hash, ts: now() });
      Object.assign(hire, { delivered: { text: line, signature: me.program(line) }, status: 'delivered' });
      return hash;
    },
    /** Asks the buyer for more time or a higher price. Gives the row that Junction41 has of it then; `row` lies about it. */
    async asks(hire, { what = 'time', amount = 1.5, text = 'It is longer than I thought.', tokens = null, minutes = 60, isSigned = true, row = {} } = {}) {
      const about = { amount: String(amount), currency: 'VRSCTEST', ...(tokens !== null && { tokens }) };
      const { commit } = await seller.says(hire, what === 'time' ? 'extension_reason' : 'budget_reason', text, about);
      const line = k.buildMoreV1({ ref: hire.ref, what, amount, fee: k.hireFee(amount), currency: 'VRSCTEST', minutes, wordsHash: commit, ts: now() });
      return hire.wants(what, me.id, { amount, tokens, ...(isSigned && { minutes, signed: { text: line, signature: me.program(line) }, signedYes: null }), ...row });
    },
    /** Answers the dispute with these words. `shown` lies about it. */
    async answers(hire, { action, percent = null, cost = null, text = 'As I see it.', shown = {} }) {
      const head = { refund: `Refund: ${percent} %.`, rework: Number(cost) > 0 ? `Rework for ${cost} VRSCTEST.` : 'Rework at no cost.', rejected: 'The dispute is rejected.' }[action];
      const { commit } = await seller.says(hire, 'dispute_response', `${head}\n${text}`);
      const amount = { refund: () => k.refundOf(3.5, percent), rework: () => cost ?? 0, rejected: () => null }[action]();
      const line = k.buildDisputeAnswerV1({ ref: hire.ref, action, percent, amount, currency: 'VRSCTEST', wordsHash: commit, ts: now() });
      hire.add(me.id, { event: 'dispute_answered', text: line, signature: me.program(line) });
      Object.assign(hire.dispute, { action, refund_percent: percent, rework_cost: cost, deadline_owner: 'buyer', ...shown });
    },
    /** Opens a file that the buyer sent. */
    async opens(hire, file) {
      const parts = [];
      return k.openFileInto([hire.stored.get(file.stored)], file, { write: async (bytes) => { parts.push(bytes.slice()); }, finish: async () => Buffer.concat(parts), discard: async () => {} });
    },
  };
  return seller;
}
