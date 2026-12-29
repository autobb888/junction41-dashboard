// Test-only: Verus Mobile and the requests that Junction41 makes for it, as far as sealed hires need them. The requests have the form of
// Verus' own library (phone.test.js holds them against some that it wrote); the keys come out of the real library.
import { ripemd160 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

export const PLATFORM = 'i7xKUpKQDSriYFfgHYfRpFc2uzRKWLDkjW'; // agentplatform@, whose signature is on every request of testnet
const CHAIN = 'iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq';
export const PERSON_KEY_ID = 'i9ABvNLjUMtQEH3cnAXiTq1xXaPkccJEkz';

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const check = (bytes) => sha256(sha256(bytes)).subarray(0, 4);

const twice = (...parts) => sha256(sha256(concatBytes(...parts)));

/** The i-address of the VerusID with this name on testnet: `idOf('a seller')` is that of `a seller@`. */
export function idOf(name) {
  const hash = ['vrsctest', ...name.toLowerCase().split('.').reverse()].reduce((above, part) => ripemd160(sha256(twice(...(above ? [above] : []), ...(above ? [twice(utf8ToBytes(part))] : [utf8ToBytes(part)])))), null);
  const bytes = concatBytes(Uint8Array.of(102), hash);
  let n = BigInt(`0x${bytesToHex(concatBytes(bytes, check(bytes)))}`);
  let text = '';
  for (; n > 0n; n /= 58n) text = BASE58[Number(n % 58n)] + text;
  return text;
}
export function idBytes(address) {
  let n = 0n;
  for (const letter of address) n = n * 58n + BigInt(BASE58.indexOf(letter));
  return hexToBytes(n.toString(16).padStart(50, '0')).subarray(1, 21);
}

const size = (n) => (n < 253 ? Uint8Array.of(n) : Uint8Array.of(253, n & 255, n >> 8));
const time = (n) => Uint8Array.of(254, n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24);
function varint(n) {
  const out = [n & 127];
  for (let rest = Math.floor(n / 128) - 1; rest >= 0; rest = Math.floor(rest / 128) - 1) out.unshift((rest & 127) | 128);
  return Uint8Array.from(out);
}
const part = (bytes) => concatBytes(size(bytes.length), bytes);
const text = (s) => part(utf8ToBytes(s));
const id = (address) => concatBytes(Uint8Array.of(1, 2), idBytes(address));
const detail = (kind, bytes) => concatBytes(Uint8Array.of(kind, 1), part(bytes));

const signIn = (person) => detail(2, concatBytes(Uint8Array.of(2, 1, 1), id(person)));
const link = (requestId, { signer = PLATFORM, at = 1_798_459_200 }, details) => {
  const signature = concatBytes(Uint8Array.of(0, 16, 2, 5), id(CHAIN), id(signer), part(new Uint8Array(72).fill(9)));
  const isOne = details.length === 1;
  const answerTo = concatBytes(Uint8Array.of(1, 1), text('https://api.example.com/v1/answer'));
  const bytes = concatBytes(Uint8Array.of(1, 1 + 2 + 4 + (isOne ? 0 : 8) + 16 + 32 + 128), signature, id(requestId), time(at), part(new Uint8Array(16).fill(7)), ...(isOne ? [] : [size(details.length)]), ...details, answerTo);
  return `verus://1/${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
};

const aKey = ({ requestId, address, number, derivationId = PERSON_KEY_ID }) => detail(7, concatBytes(Uint8Array.of(1 + 2 + 4), hexToBytes(address), varint(number), id(derivationId), varint(0), id(requestId)));

/** What POST /v1/me/hire-key makes. */
export function keyLink({ requestId, person, address, number, derivationId, ...how }) {
  return link(requestId, how, [signIn(person), aKey({ requestId, address, number, derivationId })]);
}

/** What /auth/consent/challenge makes: a sign-in for every VerusID of `chain`. With an `address` it asks for the key of the month `number` too. */
export function signInLink({ requestId, address, number, derivationId, chain = CHAIN, ...how }) {
  return link(requestId, how, [detail(2, concatBytes(Uint8Array.of(2, 1, 2), id(chain))), ...(address ? [aKey({ requestId, address, number, derivationId })] : [])]);
}

/** What a challenge for something to sign makes: the texts, and the lines above them. */
export function signLink({ requestId, person, texts, lines = [], ...how }) {
  const shown = lines.length ? [size(lines.length), ...lines.map(text)] : [];
  return link(requestId, how, [signIn(person), detail(9, concatBytes(Uint8Array.of(lines.length ? 10 : 8), size(texts.length), ...texts.map((t) => concatBytes(Uint8Array.of(1), text(t))), ...shown))]);
}

/** A wallet with a Z seed. `lib`: the Verus library. The key hangs on the person, on who signed the request, on the constant and on the month. */
export function wallet(lib, seedName) {
  const seed = sha256(utf8ToBytes(`seed of ${seedName}`));
  const key = ({ person, number }) => lib.zGetEncryptionAddress(sha256(concatBytes(seed, idBytes(person), idBytes(PLATFORM), idBytes(PERSON_KEY_ID))), idBytes(person), idBytes(PLATFORM), number);
  return {
    key,
    /** The answer to a request for a key: { epk, objectdata }, sealed to the one-time address. */
    answer({ person, number, address, requestId }) {
      const { address: mine, ivk } = key({ person, number });
      const plain = concatBytes(Uint8Array.of(1), id(requestId), ivk, new Uint8Array(169).fill(5), mine);
      const { epk, objectdata } = lib.encryptData(hexToBytes(address), plain);
      return { epk: bytesToHex(epk), objectdata: bytesToHex(objectdata) };
    },
  };
}
