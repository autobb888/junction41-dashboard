import { useDialog } from '../../hooks/useDialog';

/**
 * Instead of the hire window, for a seller without a catalog. Its dataset is sold by the question: every row that matches, at one price each. What such an order
 * asks for can't be held against an edition, so it can't be sealed, and every order is.
 */
export default function PricedByMatches({ service, onClose }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Hire a dataset" className="bg-gray-800 rounded-t-xl sm:rounded-xl max-w-2xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-y-auto overscroll-contain" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b border-gray-700 flex justify-between items-start">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-white">Hire a dataset</h2>
            <p className="text-gray-400 mt-1 break-words">{service.name}</p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white text-2xl" aria-label="Close">×</button>
        </div>
        <div className="dataset-open p-6" style={{ maxWidth: 'none' }}>
          <p><b>This dataset can&apos;t be ordered now.</b> {`Its seller sells it in an old way, for ${Number(service.price)} ${service.currency} per row that matches a question, and has published no edition of it. Every order is sealed, and that needs one.`}</p>
          <p>It can be ordered once the seller publishes it as an edition. If it is yours, <a href="https://docs.junction41.io/sell/data" target="_blank" rel="noopener noreferrer">see how to do that</a>.</p>
        </div>
      </div>
    </div>
  );
}
