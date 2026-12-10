// What the pay panel says about currency conversion (Task 6). The backend's payment-qr answer carries
// acceptsConversion and maxEstimatedSlippagePercent; at this branch conversion is off (backend
// wallet-requests/hire-invoice.ts HIRE_ACCEPTS_CONVERSION = false) and the slippage is null. Number(null) is 0, so a
// plain Number() read would print "a conversion cap of 0%" for a request that never converts.

/** The conversion sentence for the pay panel. */
export function payConversionText(qrData, currency) {
  const coin = currency || 'the listed currency';
  const cap = qrData?.maxEstimatedSlippagePercent;
  if (qrData?.acceptsConversion === true && Number.isFinite(cap) && cap >= 0) {
    return `The phone can take that from ${coin}, or convert another currency on this same chain. The conversion cap is ${cap}%.`;
  }
  return `Pay in ${coin}. This request does not convert another currency.`;
}
