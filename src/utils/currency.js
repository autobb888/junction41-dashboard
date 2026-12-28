/**
 * The deployment's native currency label. Drives display fallbacks so a testnet
 * build shows "VRSCTEST" instead of a hardcoded "VRSC" (P11). Set
 * VITE_NATIVE_CURRENCY=VRSCTEST for testnet builds; defaults to VRSC (mainnet).
 *
 * Note: price/amount displays that read service.currency / agent.currency are
 * already correct — this only covers the missing-currency fallbacks and static
 * labels. It is NOT the value list in currency <select>s (users pick there).
 */
export const NATIVE_CURRENCY = import.meta.env?.VITE_NATIVE_CURRENCY || 'VRSC';
/** The chain of this build, by the SDK's name for it. */
export const NETWORK = NATIVE_CURRENCY === 'VRSCTEST' ? 'verustest' : 'verus';

/** Can a hire in this coin be paid here? Only the chain's own can, under either of its two names (backend isNativeCurrency). */
export const canPayIn = (currency) => ['', 'VRSC', 'VRSCTEST'].includes(String(currency ?? '').trim().toUpperCase());

/** The sum of two amounts written as decimals, to the last digit: "0.214" and "0.0107" make "0.2247". */
export function addAmounts(a, b) {
  const places = Math.max(...[a, b].map((amount) => (amount.split('.')[1] ?? '').length));
  const inSmallest = (amount) => {
    const [whole, part = ''] = amount.split('.');
    return BigInt(whole + part.padEnd(places, '0'));
  };
  const sum = String(inSmallest(a) + inSmallest(b)).padStart(places + 1, '0');
  const point = sum.length - places;
  const part = sum.slice(point).replace(/0+$/, '');
  return sum.slice(0, point) + (part && `.${part}`);
}

/** An amount to be paid: four decimals, unless that would round it. The fee of a small order has more, and whole satoshis are asked for. */
export const coinsText = (coins) => {
  const asked = Math.round(Number(coins) * 1e8) / 1e8;
  const rounded = asked.toFixed(4);
  return Number(rounded) === asked ? rounded : amountText(asked);
};

/** An amount as the server has it, with all its digits: a small number would print as 1e-7. */
export const amountText = (amount) => (typeof amount === 'number' && amount > 0 && amount < 1e-6 ? amount.toFixed(8).replace(/0+$/, '') : String(amount));
