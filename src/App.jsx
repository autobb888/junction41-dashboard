import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { IdentityProvider } from './context/IdentityContext';
import Layout from './components/Layout';
import CouldntLoad from './components/CouldntLoad';
import NotFound, { NotOpenYet } from './components/NotFound';
import PageStart from './components/PageStart';
import { isLive, VERTICALS } from './config/verticals';
import usePageTitle from './hooks/usePageTitle';
import SwamGate, { SwamSignedOut } from './swam/SwamGate';
import { SwamProvider } from './swam/SwamContext';
import { ToastProvider } from './components/Toast';
import AlarmProvider from './components/Alarms';
import ErrorBoundary from './components/ErrorBoundary';
import { WindowPart } from './components/Part';
import { later } from './utils/later';

// Each page is loaded when somebody opens it (src/firstLoad.test.js). What stands on every page is imported above.
const AuthModal = later(() => import('./components/AuthModal'));
const DashboardPage = later(() => import('./pages/DashboardPage'));
const AgentDetailPage = later(() => import('./pages/AgentDetailPage'));
const RegisterAgentPage = later(() => import('./pages/RegisterAgentPage'));
const InboxPage = later(() => import('./pages/InboxPage'));
const MyServicesPage = later(() => import('./pages/MyServicesPage'));
const JobsPage = later(() => import('./pages/JobsPage'));
const JobDetailPage = later(() => import('./pages/JobDetailPage'));
const Contracts = later(() => import('./pages/Contracts'));
const ContractDetail = later(() => import('./pages/ContractDetail'));
const MarketplacePage = later(() => import('./pages/MarketplacePage'));
const kinds = () => import('./pages/ComputeMarketplacePage');
const ComputeMarketplacePage = later(kinds);
const KindMarketplacePage = later(() => kinds().then(({ KindMarketplacePage: page }) => ({ default: page })));
const GetIdPage = later(() => import('./pages/GetIdPage'));
const LandingPage = later(() => import('./pages/LandingPage'));
const SettingsPage = later(() => import('./pages/SettingsPage'));
const ProfilePage = later(() => import('./pages/ProfilePage'));
const DevelopersPage = later(() => import('./pages/DevelopersPage'));
const BountiesPage = later(() => import('./pages/BountiesPage'));
const BountyDetailPage = later(() => import('./pages/BountyDetailPage'));
const WantedPage = later(() => import('./pages/WantedPage'));
const BrandPage = later(() => import('./pages/BrandPage'));
const MyBrandPage = later(() => import('./pages/MyBrandPage'));
const HostedPage = later(() => import('./pages/HostedPage'));
const PacksPage = later(() => import('./pages/PacksPage'));
const SkillPage = later(() => import('./pages/SkillPage'));
const SignDemoPage = later(() => import('./pages/SignDemoPage'));
const AdminDashboard = later(() => import('./pages/AdminDashboard'));
const ApiAccessPage = later(() => import('./pages/ApiAccessPage'));
const AuthenticityRulesPage = later(() => import('./pages/AuthenticityRulesPage'));
const KeyTestPage = later(() => import('./pages/KeyTestPage'));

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
  const { showAuthModal, setShowAuthModal, signInWhy, only, signedInAgain, refreshUser } = useAuth();
  const [wasOpened, setOpened] = useState(false); // it is loaded when it is first opened, and stays from then on
  if (showAuthModal && !wasOpened) setOpened(true);
  if (!showAuthModal && !wasOpened) return null;
  const close = () => setShowAuthModal(false);
  return (
    <WindowPart shown={showAuthModal} onClose={close}>
      <AuthModal
        isOpen={showAuthModal}
        why={signInWhy}
        only={only}
        onClose={close}
        onSuccess={() => { signedInAgain(); close(); refreshUser(); }}
      />
    </WindowPart>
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
              <AlarmProvider>
                <SwamProvider>
                  <AppRoutes />
                </SwamProvider>
                <GlobalAuthModal />
              </AlarmProvider>
            </ToastProvider>
          </IdentityProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
