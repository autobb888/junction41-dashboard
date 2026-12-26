import { X } from 'lucide-react';
import { useDialog } from '../../hooks/useDialog';

/** A window over the page, from the bottom on a phone. */
export default function WantedWindow({ title, onClose, children }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="wanted-window">
        <header>
          <h2>{title}</h2>
          <button type="button" aria-label="Close" className="dataset-remove" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </header>
        {children}
      </div>
    </div>
  );
}
