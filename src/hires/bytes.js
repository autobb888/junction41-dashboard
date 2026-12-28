// What is kept locked goes in and comes out as bytes.
export const toBytes = (value) => new TextEncoder().encode(JSON.stringify(value));
export const fromBytes = (bytes) => JSON.parse(new TextDecoder().decode(bytes));

/** What the store locked, as one text for a page to keep. */
export const packed = ({ iv, sealed }) => btoa(String.fromCharCode(...iv, ...sealed));
export function unpacked(text) {
  const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
  return { iv: bytes.subarray(0, 12), sealed: bytes.subarray(12) };
}
