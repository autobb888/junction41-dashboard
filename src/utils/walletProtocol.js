// Which wallet request a phone-signing screen asks for (Task 6, authenticity follow-ups).
//
// 'genreq' is the Verus Mobile 1.1 GenericRequest and the default for sign-in and name claim. 'legacy' is the
// older LoginConsentRequest; the backend refuses to issue it from LEGACY_SUNSET_ISO (consent/protocol.ts), so the
// choice disappears from the menus at that instant too. A hire is signed with 1.1 only: with the older request the
// wallet signs none of its text.

export const DEFAULT_WALLET_PROTOCOL = 'genreq';
export const LEGACY_SUNSET_ISO = '2027-01-15T00:00:00Z';
export const LEGACY_SUNSET_MS = Date.parse(LEGACY_SUNSET_ISO);

export const GENREQ_LABEL = 'Verus Mobile 1.1';
export const LEGACY_LABEL = 'Older wallets (until 15 Jan 2027)';

/** The "Wallet app" menu entries, 1.1 first. Legacy is listed only before the sunset. */
export function walletProtocolOptions(nowMs = Date.now()) {
  const options = [{ value: 'genreq', label: GENREQ_LABEL }];
  if (nowMs < LEGACY_SUNSET_MS) options.push({ value: 'legacy', label: LEGACY_LABEL });
  return options;
}

/** The menu value to use: legacy only while it is still listed, else the default. */
export function selectableWalletProtocol(value, nowMs = Date.now()) {
  return walletProtocolOptions(nowMs).some((o) => o.value === value) ? value : DEFAULT_WALLET_PROTOCOL;
}

/** Phone-signing screen copy. */
export const EXPERIMENTAL_DEEPLINKS_PATH = 'Wallet Settings → General Settings → Enable experimental deeplinks';

/**
 * The backend refused to issue the older request: 410 LEGACY_CONSENT_SUNSET (consent/protocol.ts). A page that was
 * open across the sunset sends the request again as genreq (fix round 1, M-2).
 */
export function isLegacySunset(res, data) {
  return res?.status === 410 && data?.error?.code === 'LEGACY_CONSENT_SUNSET';
}
