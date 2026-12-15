// What a visitor gets at a browse address (the kinds, a listing) or a swarm address (spec 2026-12-15 §9.4).
//   public       the site's normal page            spinner   not known yet
//   browse-full  Browse filling the page            shell     the swarm manager
//   signin       sign in first
export function swarmView({ authLoading, user, status, hasProjects, savedTabs, path }) {
  const swarm = path === '/swarm' || path.startsWith('/swarm/');
  if (authLoading) return swarm || savedTabs ? 'spinner' : 'public';
  if (!user) return swarm ? 'signin' : 'public';
  if (hasProjects) return 'shell';
  if (status === 'idle' || status === 'loading') return 'spinner';
  if (status === 'error') return swarm ? 'shell' : 'public';
  // No hires yet. A link to one project still gets an answer ("not yours").
  return swarm && path !== '/swarm' && path !== '/swarm/history' ? 'shell' : 'browse-full';
}
