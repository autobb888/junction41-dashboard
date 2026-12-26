import { useState } from 'react';
import { NATIVE_CURRENCY } from '../utils/currency';
import { paysThis } from '../utils/payCode';

/**
 * Which code a payment shows. Junction41 makes two of the same invoice (backend: payment-qr.ts): one in a signed request, which
 * the scanner of every newer wallet takes, and a bare one, for older wallets. The signed one may be missing, and then the bare one
 * is the code. Each is a whole payment, so there is only ever one of them on the page: { link, other, wrong }, where `other` is
 * what the button to the other one needs, or null.
 *
 * A code is shown only if it pays what the hire on the page says: `order` is { address, amountSats }, from the hire and never from
 * the answer that brought the code. `wrong`: there was a code, and none that pays that. The page says WRONG_CODE (utils/payCode.js).
 */
export function usePayLink(invoice, order) {
  const [older, setOlder] = useState(false);
  const given = [invoice?.genericRequestDeeplink, invoice?.deeplink].filter(Boolean);
  const [first = null, second] = given.filter((uri) => paysThis(uri, order, NATIVE_CURRENCY));
  if (!second) return { link: first, other: null, wrong: given.length > 0 && !first };
  return { link: older ? second : first, other: { older, press: () => setOlder(!older) }, wrong: false };
}
