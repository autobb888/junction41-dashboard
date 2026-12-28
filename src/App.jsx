import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';

function AgentRedirect() {
  const { id } = useParams();
  return <Navigate to={`/sovagent/${id}`} replace />;
}

// Preserve the query string (e.g. ?q=code+review) through the legacy → /listings
// redirect (Bug F). A static <Navigate to="/listings"> drops location.search.
function ListingsRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/listings${search}`} replace />;
}
import { AuthProvider, useAuth } from './context/AuthContext';
import { IdentityProvider } from './context/IdentityContext';
import AuthModal from './components/AuthModal';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import AgentDetailPage from './pages/AgentDetailPage';
import RegisterAgentPage from './pages/RegisterAgentPage';
import InboxPage from './pages/InboxPage';
import MyServicesPage from './pages/MyServicesPage';
import JobsPage from './pages/JobsPage';
import JobDetailPage from './pages/JobDetailPage';
import Contracts from './pages/Contracts';
import ContractDetail from './pages/ContractDetail';
import MarketplacePage from './pages/MarketplacePage';
import ComputeMarketplacePage, { KindMarketplacePage } from './pages/ComputeMarketplacePage';
import GetIdPage from './pages/GetIdPage';
import LandingPage from './pages/LandingPage';
import SettingsPage from './pages/SettingsPage';
import ProfilePage from './pages/ProfilePage';
import DevelopersPage from './pages/DevelopersPage';
import BountiesPage from './pages/BountiesPage';
import BountyDetailPage from './pages/BountyDetailPage';
import WantedPage from './pages/WantedPage';
import BrandPage from './pages/BrandPage';
import MyBrandPage from './pages/MyBrandPage';
import HostedPage from './pages/HostedPage';
import PacksPage from './pages/PacksPage';
import CouldntLoad from './components/CouldntLoad';
import NotFound, { NotOpenYet } from './components/NotFound';
import PageStart from './components/PageStart';
import SkillPage from './pages/SkillPage';
import { isLive, VERTICALS } from './config/verticals';
import usePageTitle from './hooks/usePageTitle';
import SignDemoPage from './pages/SignDemoPage';
import AdminDashboard from './pages/AdminDashboard';
import ApiAccessPage from './pages/ApiAccessPage';
import AuthenticityRulesPage from './pages/AuthenticityRulesPage';
import KeyTestPage from './pages/KeyTestPage';
import SwamGate, { SwamSignedOut } from './swam/SwamGate';
import { SwamProvider } from './swam/SwamContext';
import { ToastProvider } from './components/Toast';
import ErrorBoundary from './components/ErrorBoundary';

/**
 * ProtectedRoute — shows AuthModal instead of redirecting to /login.
 * The user stays on the page they wanted, signs in via modal, and continues.
 */
function ProtectedRoute({ children }) {
  const { user, loading, sessionUnknown, askAgain, setShowAuthModal } = useAuth();

  // Trigger the single global AuthModal (GlobalAuthModal) rather than mounting a
  // second modal here. Two modal instances would each fetch their own
  // /auth/consent/challenge against the same session, so the challenge the user
  // signs could differ from the one verified — breaking re-login on deep-linked
  // protected routes (e.g. reloading /jobs/{id} after session expiry).
  useEffect(() => {
    if (!loading && !user && !sessionUnknown) setShowAuthModal(true);
  }, [loading, user, sessionUnknown, setShowAuthModal]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" role="status" aria-label="Loading">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-verus-blue"></div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  if (sessionUnknown) return <CouldntLoad what="this page" onRetry={askAgain} />;

  if (!user) {
    // Sign-in is handled by the single global modal; just dim the page behind it.
    return (
      <div className="opacity-30 pointer-events-none">
        {children}
      </div>
    );
  }

  return children;
}

/**
 * Global AuthModal — triggered by requireAuth() from any component.
 */
function GlobalAuthModal() {
  const { showAuthModal, setShowAuthModal, signInWhy, refreshUser } = useAuth();
  return (
    <AuthModal
      isOpen={showAuthModal}
      why={signInWhy}
      onClose={() => setShowAuthModal(false)}
      onSuccess={() => { setShowAuthModal(false); refreshUser(); }}
    />
  );
}

/** The title of a page that doesn't set one itself. */
function Titled({ title, children }) {
  usePageTitle(title);
  return children;
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Browse and the swam manager. SwamGate stays mounted between these, so the swam manager does too. */}
      <Route element={<SwamGate />}>
        <Route path="listings" element={<MarketplacePage />} />
        <Route path="sovcompute" element={<ComputeMarketplacePage />} />
        <Route path="sovdata" element={<KindMarketplacePage verticalKey="data" />} />
        <Route path="sovmodel" element={<KindMarketplacePage verticalKey="model" />} />
        {isLive('skills') && <Route path="sovskills" element={<KindMarketplacePage verticalKey="skills" />} />}
        {isLive('skills') && <Route path="sovskills/:seller/:id" element={<SkillPage />} />}
        {VERTICALS.filter((kind) => kind.status !== 'live').map((kind) => <Route key={kind.key} path={`${kind.route}/*`} element={<NotOpenYet kind={kind} />} />)}
        <Route path="sovagent/:id" element={<AgentDetailPage />} />
        <Route path="swam" element={<SwamSignedOut />} />
        <Route path="swam/history" element={<SwamSignedOut />} />
        <Route path="swam/:projectId" element={<SwamSignedOut />} />
      </Route>

      {/* Public routes — no auth required */}
      <Route path="/" element={<Layout />}>
        <Route index element={<LandingPage />} />
        {/* Back-compat: old listings URLs (bookmarks, QR, docs) → /listings */}
        <Route path="sovagents" element={<ListingsRedirect />} />
        <Route path="marketplace" element={<ListingsRedirect />} />
        <Route path="get-id" element={<Titled title="Get a free VerusID"><GetIdPage /></Titled>} />
        <Route path="agents/:id" element={<AgentRedirect />} />
        <Route path="guide" element={<Navigate to="/developers" replace />} />
        <Route path="developers" element={<Titled title="Developers"><DevelopersPage /></Titled>} />
        <Route path="sovbounties" element={<Titled title="SovBounties"><BountiesPage /></Titled>} />
        <Route path="bounties" element={<Navigate to="/sovbounties" replace />} />
        <Route path="bounties/:id" element={<BountyDetailPage />} />
        <Route path="wanted/:id" element={<Titled title="Wanted"><WantedPage /></Titled>} />
        <Route path="brand/:id" element={<BrandPage />} />
        <Route path="rules/authenticity" element={<AuthenticityRulesPage />} />
        <Route path="sign-demo" element={<Titled title="Sign demo"><SignDemoPage /></Titled>} />

        {/* Protected routes — auth modal on demand */}
        <Route path="selling" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
        <Route path="dashboard" element={<Navigate to="/swam" replace />} />
        <Route path="register" element={<Titled title="Register a sovagent"><ProtectedRoute><RegisterAgentPage /></ProtectedRoute></Titled>} />
        <Route path="inbox" element={<Titled title="Inbox"><ProtectedRoute><InboxPage /></ProtectedRoute></Titled>} />
        <Route path="services" element={<Titled title="My services"><ProtectedRoute><MyServicesPage /></ProtectedRoute></Titled>} />
        <Route path="jobs" element={<ProtectedRoute><JobsPage buyerInSwam /></ProtectedRoute>} />
        <Route path="jobs/:id" element={<Titled title="Job"><ProtectedRoute><JobDetailPage buyerInSwam /></ProtectedRoute></Titled>} />
        <Route path="hosted" element={<ProtectedRoute><HostedPage /></ProtectedRoute>} />
        <Route path="packs" element={<ProtectedRoute><PacksPage /></ProtectedRoute>} />
        <Route path="my-brand" element={<ProtectedRoute><MyBrandPage /></ProtectedRoute>} />
        <Route path="contracts" element={<ProtectedRoute><Contracts /></ProtectedRoute>} />
        <Route path="contracts/:id" element={<ProtectedRoute><ContractDetail /></ProtectedRoute>} />
        <Route path="api-access" element={<ProtectedRoute><ApiAccessPage /></ProtectedRoute>} />
        <Route path="settings" element={<Titled title="Settings"><ProtectedRoute><SettingsPage /></ProtectedRoute></Titled>} />
        <Route path="profile" element={<Titled title="Profile"><ProtectedRoute><ProfilePage /></ProtectedRoute></Titled>} />
        <Route path="admin" element={<Titled title="Admin"><ProtectedRoute><AdminDashboard /></ProtectedRoute></Titled>} />
        <Route path="key-test" element={<ProtectedRoute><KeyTestPage /></ProtectedRoute>} />

        {/* 404 catch-all */}
        <Route path="*" element={<NotFound />} />
      </Route>

      {/* Redirect old /login to marketplace */}
      <Route path="/login" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <PageStart />
        <AuthProvider>
          <IdentityProvider>
            <ToastProvider>
              <SwamProvider>
                <AppRoutes />
              </SwamProvider>
              <GlobalAuthModal />
            </ToastProvider>
          </IdentityProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
