import QRCode from 'react-qr-code';
import AnswerHere from './AnswerHere';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';

/**
 * What the wallet needs to see, while the page waits for it. `name`: the identity that has to answer. `makesKey`: it asks for
 * a key, which the wallet makes from its Z seed; anything else is signed with an identity that is chosen there. `advice`:
 * what to set in the wallet, unless the note says it. `size`: how wide the code is where there is room; a long request needs
 * more. `onOpen`: the button to the wallet was pressed. `isAnswered` and `answerRefused`: as in AnswerHere.
 */
export default function WalletRequest({ deeplink, note, name, makesKey = false, advice = true, size = 300, onOpen, isAnswered = false, answerRefused }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <AnswerHere isAnswered={isAnswered} answerRefused={answerRefused} className="-order-2 text-sm" />
      {note && <p role="alert" className="text-sm text-amber-300 whitespace-pre-line break-words">{note}</p>}
      <div className="wallet-code bg-white p-4 rounded-lg max-w-full">
        <QRCode value={deeplink} size={size} level="L" title="QR code for Verus Mobile" style={{ height: 'auto', maxWidth: '100%' }} />
      </div>
      {/* Above the code on a phone, also one that is held sideways: there the wallet is on the same device. */}
      <a href={deeplink} onClick={onOpen} className="btn-primary max-sm:-order-1 [@media(max-height:480px)]:-order-1">Open in Verus Mobile</a>
      <p className="text-sm text-gray-400">
        Scan the code, or press the button if the wallet is on this device, and come back here afterwards. This page waits.
      </p>
      {advice && (
        <>
          <p className="text-sm text-gray-400 break-words">
            {`First open the wallet profile that holds ${name}, on testnet. `}
            {makesKey
              ? "Otherwise the wallet's approve button stays off. Your wallet needs a Z seed. A testnet profile imported with 24 words has one."
              : `Then choose ${name} under “Sign With”.`}
          </p>
          <ExperimentalDeeplinksNote why="Without it the wallet does nothing with this request." className="!mx-0" />
        </>
      )}
    </div>
  );
}
