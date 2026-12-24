import { useState } from 'react';
import { safeWalletDeeplink } from '../utils/walletDeeplink';

/**
 * Which code a payment shows. Junction41 makes two of the same invoice (backend: payment-qr.ts): one in a signed request, which
 * the scanner of every newer wallet takes, and a bare one, for older wallets. The signed one may be missing, and then the bare one
 * is the code. Each is a whole payment, so there is only ever one of them on the page: { link, other }, where `other` is what the
 * button to the other one needs, or null.
 */
export function usePayLink(invoice) {
  const [older, setOlder] = useState(false);
  const signed = safeWalletDeeplink(invoice?.genericRequestDeeplink);
  const bare = safeWalletDeeplink(invoice?.deeplink);
  if (!signed || !bare) return { link: signed ?? bare, other: null };
  return { link: older ? bare : signed, other: { older, press: () => setOlder(!older) } };
}
