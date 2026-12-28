import { useState, useCallback } from 'react';
import { Check, Copy } from 'lucide-react';

/** For a browser that has no clipboard, or doesn't let this page use it. */
function copyByHand(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const isDone = document.execCommand('copy');
  document.body.removeChild(textarea);
  return isDone;
}

/** Each is 24 px high and wide at least, so a finger finds it. */
const LOOKS = {
  dark: 'inline-flex items-center justify-center min-h-6 min-w-6 text-xs text-gray-300 hover:text-white px-1.5 py-0.5 bg-gray-800 rounded transition-colors',
  pill: 'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors bg-teal-600/20 hover:bg-teal-600/30 text-teal-300',
  icon: 'inline-flex flex-shrink-0 items-center justify-center w-6 h-6 rounded text-gray-400 hover:text-teal-400 transition-colors',
};

/** `name`: what a screen reader says, where the label alone doesn't say it. The variant 'icon' has no label, so it needs one. */
export default function CopyButton({ text, label = '📋 Copy', name, className = '', variant = 'dark' }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      try { if (!copyByHand(text)) return; } catch { return; } // it never says "Copied" when it didn't
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [text]);

  const base = LOOKS[variant] ?? LOOKS.dark;

  if (variant === 'icon') {
    return (
      <button type="button" onClick={handleCopy} title={name} aria-label={copied ? 'Copied' : name} className={`${base} ${className}`}>
        {copied ? <Check size={14} className="text-green-400" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      </button>
    );
  }
  return (
    <button type="button" onClick={handleCopy} aria-label={copied ? undefined : name} className={`${base} ${className}`}>
      {copied ? <span className="text-green-400">✓ Copied!</span> : label}
    </button>
  );
}
