import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import CouldntLoad from '../components/CouldntLoad';
import Layout from '../components/Layout';
import Part from '../components/Part';
import { useAuth } from '../context/AuthContext';
import usePageTitle from '../hooks/usePageTitle';
import { swamView } from './gate';
import { useSwam } from './SwamContext';
import { browserStorage, hasSavedTabs } from './tabs';
import { later } from '../utils/later';

const SwamShell = later(() => import('./SwamShell'));

/**
 * Around every browse and swam address. It picks what to show (gate.js), and because it stays mounted while the
 * address moves between them, so does the swam manager.
 */
export default function SwamGate() {
  const { user, loading, sessionUnknown, setShowAuthModal } = useAuth();
  const { status, projects, ensureLoaded } = useSwam();
  const { pathname } = useLocation();
  const me = user?.verusId;
  const view = swamView({
    authLoading: loading, user, sessionUnknown, status, hasProjects: projects.length > 0, savedTabs: hasSavedTabs(browserStorage()), path: pathname,
  });

  useEffect(() => { if (me) ensureLoaded(); }, [me, ensureLoaded]);
  // The single global sign-in window, as ProtectedRoute does it.
  useEffect(() => { if (view === 'signin') setShowAuthModal(true); }, [view, setShowAuthModal]);

  if (view === 'shell') return <Part><SwamShell /></Part>;
  if (view === 'spinner') {
    return (
      <div className="min-h-screen flex items-center justify-center" role="status" aria-label="Loading">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-verus-blue"></div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }
  return <Layout />;
}

/** What a signed-out visitor sees at a swam address, behind the sign-in window. */
export function SwamSignedOut() {
  const { requireAuth, sessionUnknown, askAgain } = useAuth();
  usePageTitle('SWAM');
  if (sessionUnknown) return <CouldntLoad what="your SWAM" onRetry={askAgain} />;
  return (
    <div className="swam-notice">
      <h1>Sign in to open your SWAM</h1>
      <p>Your projects, and the sovagents, data and compute working on them.</p>
      <button type="button" className="btn-primary" onClick={requireAuth}>Sign In</button>
    </div>
  );
}
