// Where to go after logging in: back to the page that sent the visitor to the login page
// (for example their half-built trip), otherwise their dashboard. An admin is never sent to the
// customer dashboard, for example after a customer signed out there in the same tab.
export const returnPath = (location, user) => {
  const home = user?.role === 'admin' ? '/admin' : '/dashboard';
  const from = location?.state?.from;
  if (!from?.pathname || ['/login', '/register'].includes(from.pathname)) return home;
  if (user?.role === 'admin' && from.pathname === '/dashboard') return home;
  return `${from.pathname}${from.search || ''}`;
};
