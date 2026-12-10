// What the name-claim page says when /v1/onboard/provision/genreq refuses (task 6 fix round 1, I-3). The backend
// answers { error: { code, message, reason? } } when asked with format=json; the code picks the sentence.

const PAUSED = 'The testnet node is paused or catching up. Try again in a few minutes.';
const NAME_REASON = {
  taken: 'That name is already taken. Try another.',
  reserved: 'That name is reserved. Try another.',
  invalid: 'That name is not allowed. Use 1-64 letters, numbers, hyphens or underscores.',
};

export function provisionErrorMessage(res, data) {
  const err = data?.error || {};
  if (err.code === 'CHAIN_CATCHING_UP') return PAUSED;
  if (err.code === 'MINT_STORE_UNAVAILABLE') return 'The platform could not start the claim right now. Try again in a moment.';
  if (err.code === 'NAME_UNAVAILABLE' && NAME_REASON[err.reason]) return NAME_REASON[err.reason];
  if (typeof err.message === 'string' && err.message.trim()) return err.message;
  // An older server (HTML refusals) or no body at all.
  if (res?.status === 503) return PAUSED;
  return 'Could not create your QR code. Try again, or try a different name.';
}
