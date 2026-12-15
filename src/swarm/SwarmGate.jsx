import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { swarmView } from './gate';
import SwarmShell from './SwarmShell';
import { useSwarm } from './SwarmContext';
import { browserStorage, hasSavedTabs } from './tabs';

/**
 * Around every browse and swarm address. It picks what to show (gate.js), and because it stays mounted while the
 * address moves between them, so does the swarm manager.
 */
export default function SwarmGate() {
  const { user, loading, setShowAuthModal } = useAuth();
  const { status, projects, ensureLoaded } = useSwarm();
  const { pathname } = useLocation();
  const me = user?.verusId;
  const view = swarmView({
    authLoading: loading, user, status, hasProjects: projects.length > 0, savedTabs: hasSavedTabs(browserStorage()), path: pathname,
  });

  useEffect(() => { if (me) ensureLoaded(); }, [me, ensureLoaded]);
  // The single global sign-in window, as ProtectedRoute does it.
  useEffect(() => { if (view === 'signin') setShowAuthModal(true); }, [view, setShowAuthModal]);

  if (view === 'shell') return <SwarmShell />;
  if (view === 'spinner') {
    return (
      <div className="min-h-screen flex items-center justify-center" role="status" aria-label="Loading">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-verus-blue"></div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }
  // Nothing hired yet: Browse is where the first project starts.
  if (view === 'browse-full' && pathname.startsWith('/swarm')) return <Navigate to="/listings" replace />;
  return <Layout />;
}

/** What a signed-out visitor sees at a swarm address, behind the sign-in window. */
export function SwarmSignedOut() {
  const { requireAuth } = useAuth();
  return (
    <div className="swarm-notice">
      <h1>Sign in to open your swarm</h1>
      <p>Your projects, and the sovagents, data and compute working on them.</p>
      <button type="button" className="btn-primary" onClick={requireAuth}>Sign In</button>
    </div>
  );
}
