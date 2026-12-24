/** Below the code of a payment: the button that puts the other one in its place (hooks/usePayLink.js). */
export default function OtherWallet({ other }) {
  if (!other) return null;
  return (
    <p className="text-xs text-gray-400">
      {other.older && 'This is the code for older wallets. It asks for the same payment. Pay only once. '}
      <button type="button" onClick={other.press} className="underline hover:text-gray-200">{other.older ? 'Back to the first code' : 'Other wallet?'}</button>
    </p>
  );
}
