import { Fragment, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import AdminIcon from '../components/admin/AdminIcon';
import AdminOverview from '../components/admin/AdminOverview';
import AdminBookings from '../components/admin/AdminBookings';
import AdminEnquiries from '../components/admin/AdminEnquiries';
import AdminChatPanel from '../components/admin/AdminChatPanel';
import AdminGallery from '../components/admin/AdminGallery';
import AdminSiteContent from '../components/admin/AdminSiteContent';
import AdminSettings from '../components/admin/AdminSettings';
import AdminAccount from '../components/admin/AdminAccount';
import AdminAgencies from '../components/admin/AdminAgencies';
import AdminOwners from '../components/admin/AdminOwners';
import AdminReviews from '../components/admin/AdminReviews';
import ResourceList from '../components/admin/ResourceList';
import ResourceForm from '../components/admin/ResourceForm';
import { RESOURCES } from '../components/admin/resources';
import { adminAPI } from '../utils/api';
import { confirmDialog } from '../utils/confirm';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';
import logo from '../assets/logo.png';

const loadStats = () => adminAPI.getDashboard().then((r) => r.data);
const STATS_REFRESH_MS = 60000;

const NAV = [
  { to: '/admin', label: 'Overview', icon: 'overview', end: true },
  { to: '/admin/bookings', label: 'Bookings', icon: 'clipboard', badge: 'pendingRequests' },
  { to: '/admin/messages', label: 'Messages', icon: 'messages', badge: 'unreadMessages' },
  { to: '/admin/enquiries', label: 'Enquiries', icon: 'mail', badge: 'newEnquiries' },
  { to: '/admin/content', label: 'Site Content', icon: 'box' },
  ...RESOURCES.map((r) => ({ to: `/admin/${r.path}`, label: r.navLabel, icon: r.icon })),
  { to: '/admin/owners', label: 'Owners', icon: 'key' },
  { to: '/admin/agencies', label: 'Bike Agencies', icon: 'bike' },
  { to: '/admin/reviews', label: 'Reviews', icon: 'star', badge: 'newReviews' },
  { to: '/admin/gallery', label: 'Gallery', icon: 'photo' },
  { to: '/admin/settings', label: 'Settings', icon: 'cog' },
  { to: '/admin/account', label: 'My Account', icon: 'user' }
];

const Sidebar = ({ stats, online, onClose }) => {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const signOut = async () => {
    const ok = await confirmDialog({ title: 'Sign out?', message: 'You will need to log in again to manage bookings.', confirmText: 'Sign Out' });
    if (!ok) return;
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      <div className="p-6 flex items-center justify-between">
        <Link to="/" onClick={onClose} title="View website">
          <img src={logo} alt="Travollet: view website" className="h-28 w-auto brightness-0 invert" />
        </Link>
        {onClose && (
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white text-xl" aria-label="Close menu">✕</button>
        )}
      </div>

      <div className="px-6 mb-8">
        <p className="text-xs font-bold text-gray-500 uppercase tracking-[0.2em] mb-2">Management</p>
        <div className="h-px bg-gray-800 w-full"></div>
      </div>

      <nav className="flex-1 space-y-2 overflow-y-auto min-h-0 overscroll-contain" aria-label="Admin" data-lenis-prevent>
        {NAV.map((item) => {
          const count = item.badge ? stats?.[item.badge] : 0;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) => `flex items-center gap-4 px-6 py-4 transition-all duration-300 border-l-4 ${isActive
                ? 'border-gold bg-white/5 text-white'
                : 'border-transparent text-gray-400 hover:text-white hover:bg-white/5'}`}
            >
              <span className="text-xl"><AdminIcon name={item.icon} /></span>
              <span className="text-sm font-medium uppercase tracking-wider">{item.label}</span>
              {count > 0 && (
                <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-gold text-black text-xs font-bold grid place-items-center">
                  {count}<span className="sr-only"> new</span>
                </span>
              )}
            </NavLink>
          );
        })}
        <Link to="/" onClick={onClose} className="flex items-center gap-4 px-6 py-4 transition-all duration-300 border-l-4 border-transparent text-gray-400 hover:text-white hover:bg-white/5">
          <span className="text-xl"><AdminIcon name="external" /></span>
          <span className="text-sm font-medium uppercase tracking-wider">View Website</span>
        </Link>
      </nav>

      <div className="p-6 mt-auto space-y-4">
        <button
          type="button"
          onClick={signOut}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gray-900 hover:bg-red-900 border border-gray-800 text-gray-400 hover:text-white rounded-xl transition-all duration-300"
        >
          <AdminIcon name="logout" />
          <span className="text-sm font-bold uppercase tracking-wider">Sign Out</span>
        </button>

        <div className="bg-gray-900 rounded-xl p-4 border border-gray-800" role="status">
          <p className="text-xs text-gray-500 uppercase mb-1">Status</p>
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${online ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></div>
            <span className="text-white text-xs font-medium">{online ? 'System Online' : 'Connection problem'}</span>
          </div>
        </div>
      </div>
    </>
  );
};

const AdminDashboard = () => {
  usePageMeta('Admin');
  const { pathname } = useLocation();
  const [menuPath, setMenuPath] = useState(null);
  const menuOpen = menuPath === pathname;
  const closeMenu = () => setMenuPath(null);
  const { data: stats, error: statsError, reload: reloadStats } = useAsync('stats', loadStats);

  // Keep the badges fresh while the admin panel is open.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reloadStats();
    }, STATS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [reloadStats]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setMenuPath(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="flex min-h-screen bg-gray-100">
      <aside className="hidden md:flex fixed inset-y-0 left-0 z-30 w-64 bg-black flex-col shadow-2xl overflow-hidden">
        <Sidebar stats={stats} online={!statsError} />
      </aside>

      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-50">
          <button type="button" tabIndex={-1} aria-label="Close menu" className="absolute inset-0 w-full h-full bg-black/50 cursor-default" onClick={closeMenu} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-black flex flex-col shadow-2xl overflow-hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
            <Sidebar stats={stats} online={!statsError} onClose={closeMenu} />
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 md:ml-64">
        <header className="md:hidden sticky top-0 z-20 bg-white border-b border-gray-200 p-4 flex items-center justify-between">
          <button type="button" onClick={() => setMenuPath(pathname)} className="text-gray-600 focus:outline-none" aria-label="Open menu" aria-expanded={menuOpen}>
            <AdminIcon name="menu" className="w-6 h-6" />
          </button>
          <span className="font-bold text-lg">Dashboard</span>
          <Link to="/" className="text-gray-600" aria-label="View website"><AdminIcon name="external" className="w-6 h-6" /></Link>
        </header>

        <main className="flex-1 bg-gray-50 p-4 md:p-8">
          <Routes>
            <Route index element={<AdminOverview stats={stats} error={statsError} />} />
            <Route path="bookings" element={<AdminBookings onChange={reloadStats} />} />
            <Route path="enquiries" element={<AdminEnquiries onChange={reloadStats} />} />
            <Route path="messages" element={<AdminChatPanel onChange={reloadStats} />} />
            {RESOURCES.map((r) => (
              <Fragment key={r.path}>
                <Route path={r.path} element={<ResourceList resource={r} />} />
                <Route path={`${r.path}/new`} element={<ResourceForm resource={r} />} />
                <Route path={`${r.path}/:id`} element={<ResourceForm resource={r} />} />
              </Fragment>
            ))}
            <Route path="owners" element={<AdminOwners />} />
            <Route path="agencies" element={<AdminAgencies />} />
            <Route path="reviews" element={<AdminReviews />} />
            <Route path="gallery" element={<AdminGallery />} />
            <Route path="content" element={<AdminSiteContent />} />
            <Route path="settings" element={<AdminSettings />} />
            <Route path="account" element={<AdminAccount />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
};

export default AdminDashboard;
