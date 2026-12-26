import { useState } from 'react';
import SignCopyButtons from './SignCopyButtons';
import SignedWords from './SignedWords';

/** Pasted as it is, or inside the JSON that signmessage prints. */
function signatureIn(text) {
  if (!text.trim().startsWith('{')) return text;
  try {
    return JSON.parse(text.trim()).signature || text;
  } catch {
    return text;
  }
}

/** Signing with Verus CLI or Desktop: the command to run, and where to paste what it prints. `action` is said in the title. `says`: the text in plain words. */
export default function SignPanel({ action, command, message, says, busy, onSubmit, onCancel }) {
  const [pasted, setPasted] = useState({ text: message, signature: '' });
  const signature = pasted.text === message ? pasted.signature : ''; // it is for one text, and gone with it
  return (
    <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
      <h4 className="text-white font-medium text-sm">Sign to {action}</h4>
      {says && <SignedWords says={says} text={message} />}
      <p className="text-gray-400 text-xs">Run this command in Verus CLI or Desktop console, then paste the <strong>signature</strong> value below.</p>
      <div className="bg-gray-950 rounded p-3">
        <div className="flex justify-between items-center mb-1">
          <span className="mr-3 text-xs text-gray-400">Sign command:</span>
          <SignCopyButtons command={command} message={message} />
        </div>
        <div className="font-mono text-xs text-verus-blue break-all whitespace-pre-wrap select-all max-h-40 overflow-y-auto">
          {command}
        </div>
      </div>
      <label className="block">
        <span className="block text-xs text-gray-400 mb-1">Paste Signature (base64 string starting with A...)</span>
        <input
          type="text" value={signature} onChange={(e) => setPasted({ text: message, signature: signatureIn(e.target.value) })}
          className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
          placeholder="AW1B..."
        />
      </label>
      <div className="flex gap-2">
        <button onClick={() => onSubmit(signature.trim())} disabled={!signature.trim() || busy} className="btn-primary text-sm">
          {busy ? 'Submitting...' : 'Submit'}
        </button>
        <button onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
      </div>
    </div>
  );
}
