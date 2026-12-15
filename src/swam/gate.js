// What a visitor gets at a browse address (the kinds, a listing) or a swam address (spec 2026-12-15 §9.4).
//   public       the site's normal page            spinner   not known yet
//   browse-full  Browse filling the page            shell     the swam manager
//   signin       sign in first
export function swamView({ authLoading, user, status, hasProjects, savedTabs, path }) {
  const swam = path === '/swam' || path.startsWith('/swam/');
  if (authLoading) return swam || savedTabs ? 'spinner' : 'public';
  if (!user) return swam ? 'signin' : 'public';
  if (hasProjects) return 'shell';
  if (status === 'idle' || status === 'loading') return 'spinner';
  if (status === 'error') return swam ? 'shell' : 'public';
  // No hires yet. A link to one project still gets an answer ("not yours").
  return swam && path !== '/swam' && path !== '/swam/history' ? 'shell' : 'browse-full';
}
