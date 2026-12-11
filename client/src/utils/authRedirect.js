// Each kind of account has its own home: the admin panel, the owner portal (stay owners who
// work with us) or the customer dashboard.
export const homePath = (user) => ({ admin: '/admin', owner: '/owner' }[user?.role] || '/dashboard');

// Where to go after logging in: back to the page that sent the visitor to the login page
// (for example their half-built trip), otherwise their home. The team and owners are never sent
// to the customer dashboard, for example after a customer signed out there in the same tab.
export const returnPath = (location, user) => {
  const home = homePath(user);
  const from = location?.state?.from;
  if (!from?.pathname || ['/login', '/register'].includes(from.pathname)) return home;
  if (home !== '/dashboard' && from.pathname === '/dashboard') return home;
  return `${from.pathname}${from.search || ''}`;
};
