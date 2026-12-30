import { SITE_HOST } from '../config/site';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import WalletRequest from './WalletRequest';

/**
 * The code of a sign-in that asks for the key of the person's hires too. `onOnly`: they want to sign in and nothing else. `isAnswered` and `answerRefused`: a
 * phone's answer that Junction41 still checks, or why one didn't count. WalletRequest says it.
 */
export default function SignInWithKey({ challenge: { deeplink, expiresAt }, onOnly, isAnswered = false, answerRefused }) {
  return (
    <div className="space-y-3 text-sm text-gray-200">
      <p>One scan signs you in and makes the key that reads your hires in this browser. The key can&apos;t spend anything.</p>
      <p>That goes for a VerusID that has signed in here before. With another one you&apos;re signed in too, and asked for the key when you need it.</p>
      <p>The wallet speaks only of an “Encryption Key Request”, and it takes the first VerusID that it finds. Look at the name there, and choose yours.</p>
      <p>Approve only if this page&apos;s address is <strong>{SITE_HOST}</strong>: the scan signs you in too.</p>
      <WalletRequest makesKey deeplink={safeWalletDeeplink(deeplink)} name="your VerusID" isAnswered={isAnswered} answerRefused={answerRefused} />
      <div className="border-t border-gray-700 pt-3">
        <button type="button" className="btn-secondary py-2 px-4" onClick={onOnly}>Sign in only</button>
        <p className="mt-2 text-gray-400">That works without this setting and without a Z seed. The key can be asked for later.</p>
      </div>
      <p className="text-xs text-gray-400">Expires: {new Date(expiresAt).toLocaleTimeString()}</p>
      {!isAnswered && <div className="animate-pulse text-gray-400">Waiting for approval…</div>}
    </div>
  );
}
