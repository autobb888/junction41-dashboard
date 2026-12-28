import { Component, Suspense } from 'react';
import { useDialog } from '../hooks/useDialog';
import { NotLoaded } from '../utils/later';

const Spinner = () => (
  <div className="flex items-center justify-center py-12" role="status" aria-label="Loading">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-verus-blue" />
    <span className="sr-only">Loading...</span>
  </div>
);

// It never loads the page again by itself: something may be typed in it.
const Missing = () => (
  <div className="dataset-none" role="alert">
    <p>This part of the page didn&apos;t load. There may be a new version of Junction41: load the page again.</p>
    <button type="button" className="btn-secondary" onClick={() => window.location.reload()}>Load the page again</button>
  </div>
);

/**
 * Around parts that come later (utils/later.js): what stands there until they are here, and what if they don't come. `at`: at another address it
 * tries anew. `frame`: (what stands there) → the same in its frame.
 */
export default class Part extends Component {
  constructor(props) {
    super(props);
    this.state = { at: props.at, error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps({ at }, state) {
    return at === state.at ? null : { at, error: null };
  }

  render() {
    const { error } = this.state;
    const frame = this.props.frame ?? ((inside) => inside);
    if (error && !(error instanceof NotLoaded)) throw error; // no matter of this one
    if (error) return frame(<Missing />);
    return <Suspense fallback={frame(<Spinner />)}>{this.props.children}</Suspense>;
  }
}

/** The same for a window over the page: it can be closed before it is here. `shown`: as useDialog has it. */
export function WindowPart({ onClose, shown = true, children }) {
  return <Part frame={(inside) => <Window shown={shown} onClose={onClose}>{inside}</Window>}>{children}</Part>;
}

function Window({ onClose, shown, children }) {
  const ref = useDialog(onClose, shown);
  return shown && (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Loading" className="bg-gray-800 rounded-xl p-6 text-gray-300" onClick={(e) => e.stopPropagation()}>
        {children}
        <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
