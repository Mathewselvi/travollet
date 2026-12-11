import { Link } from 'react-router-dom';
import AdminIcon from './AdminIcon';
import { bookingDates, formatDate, formatMoney, plural } from '../../utils/format';
import { bookingTitle, getStatusColor, getStatusLabel } from '../../utils/bookingStatus';
import { channelLabel } from '../../utils/channels';

const TH = 'px-6 py-4 text-left text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap';

// Money kept after paying the stays, drivers and operators, and which marketing brought
// this month's requests. Profit counts only bookings whose cost is filled in.
const MonthMoney = ({ stats }) => {
  const sources = stats.sourcesThisMonth || [];
  const month = new Date().toLocaleDateString('en-IN', { month: 'long' });
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mb-12">
      <div className="px-6 py-5 md:px-8 md:py-6 border-b border-gray-100">
        <h2 className="text-lg font-bold text-black">{month}: Profit and Where Bookings Came From</h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 px-6 py-6 md:px-8 border-b border-gray-100">
        <div>
          <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Received This Month</p>
          <p className="text-3xl font-bold text-black">{formatMoney(stats.paidThisMonth)}</p>
        </div>
        <div>
          <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Profit This Month</p>
          <p className="text-3xl font-bold text-green-700">{formatMoney(stats.profitThisMonth)}</p>
          {stats.paidMissingCost > 0 && (
            <p className="text-xs text-gray-500 mt-1">
              {plural(stats.paidMissingCost, 'paid booking has', 'paid bookings have')} no cost yet, so {stats.paidMissingCost === 1 ? 'it is' : 'they are'} not counted.
              {' '}Add the cost in <Link to="/admin/bookings" className="underline hover:text-black">Bookings → View Details</Link>.
            </p>
          )}
        </div>
      </div>
      {sources.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                {['Found us via', 'Requests', 'Confirmed', 'Confirmed value', 'Profit'].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sources.map((row) => (
                <tr key={row.channel} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4 font-medium text-black whitespace-nowrap">{channelLabel(row.channel)}</td>
                  <td className="px-6 py-4 text-gray-600">{row.requests}</td>
                  <td className="px-6 py-4 text-gray-600">{row.confirmed}</td>
                  <td className="px-6 py-4 text-gray-600 whitespace-nowrap">{formatMoney(row.value)}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="font-medium text-black">{formatMoney(row.profit)}</span>
                    {row.missingCost > 0 && <span className="block text-xs text-gray-400">{plural(row.missingCost, 'booking')} without a cost</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-8 text-center text-gray-500">No requests yet this month.</div>
      )}
      <p className="px-6 py-4 md:px-8 text-xs text-gray-500 border-t border-gray-100 bg-gray-50">
        Website requests are sorted by the link people arrived on. Add <span className="font-mono text-black">?utm_source=meta&amp;utm_medium=paid</span> to
        the website link in your Meta ads so they show as &quot;Meta ads&quot;. For phone bookings, choose the source when you add them.
      </p>
    </div>
  );
};

const StatCard = ({ title, value, icon, color, to, highlight }) => (
  <Link
    to={to}
    className={`bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex items-start justify-between gap-3 group hover:shadow-lg transition-shadow duration-300 ${highlight ? 'ring-2 ring-gold' : ''}`}
  >
    <div className="min-w-0">
      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">{title}</p>
      <p className="text-3xl font-bold text-black">{value}</p>
    </div>
    <div className={`p-3 rounded-lg text-white shrink-0 ${color}`}>
      <AdminIcon name={icon} className="w-6 h-6" />
    </div>
  </Link>
);

const AdminOverview = ({ stats, error }) => {
  if (!stats) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" role="status">
        <div className="text-xl font-medium text-gray-400 tracking-widest animate-pulse">
          {error ? 'COULD NOT LOAD THE DASHBOARD. PLEASE REFRESH.' : 'LOADING ADMIN DASHBOARD...'}
        </div>
      </div>
    );
  }

  const setup = [
    { done: stats.settingsComplete, text: 'Add your phone, WhatsApp number and email', to: '/admin/settings' },
    { done: stats.emailReady !== false, text: 'Set up emails, so booking requests reach you (see Emails & Google Sign-in)', to: '/admin/settings' },
    { done: stats.totalStays > 0, text: 'Add at least one stay', to: '/admin/stays/new' },
    { done: stats.totalTourPackages > 0, text: 'Create a ready-made package', to: '/admin/tour-packages/new' },
    { done: stats.totalSightseeing > 0, text: 'Add sightseeing activities (jeep safari, tea museum…)', to: '/admin/sightseeing/new' }
  ];
  const todo = setup.filter((s) => !s.done);
  const recent = stats.recentPackages || [];

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-10 gap-4">
        <div>
          <h1 className="text-3xl font-bold text-black mb-2">Dashboard Overview</h1>
          <p className="text-gray-500">Welcome back, Administrator</p>
        </div>
        <div className="text-left md:text-right">
          <p className="text-sm font-medium text-black bg-white px-4 py-2 rounded-lg border border-gray-100 shadow-sm inline-block">
            {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>
      </div>

      {todo.length > 0 && (
        <section className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 border-l-4 border-l-gold mb-10">
          <h2 className="text-lg font-bold text-black mb-3">Finish setting up your site</h2>
          <ul className="space-y-2 text-sm">
            {todo.map((s) => (
              <li key={s.text}><Link to={s.to} className="text-gray-700 underline hover:text-black">{s.text}</Link></li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        <StatCard title="New Requests" value={stats.pendingRequests} icon="clipboard" color="bg-gold" to="/admin/bookings" highlight={stats.pendingRequests > 0} />
        <StatCard title="Arriving in 7 Days" value={stats.arrivalsThisWeek} icon="calendar" color="bg-blue-600" to="/admin/bookings" />
        <StatCard title="Waiting for Payment" value={formatMoney(stats.unpaidAmount)} icon="cash" color="bg-orange-500" to="/admin/bookings" />
        <StatCard title="Unread Messages" value={stats.unreadMessages} icon="messages" color="bg-purple-600" to="/admin/messages" highlight={stats.unreadMessages > 0} />
        <StatCard title="New Enquiries" value={stats.newEnquiries} icon="mail" color="bg-pink-600" to="/admin/enquiries" highlight={stats.newEnquiries > 0} />
        <StatCard title="Expired Requests" value={stats.expiredRequests} icon="clock" color="bg-red-500" to="/admin/bookings" />
        <StatCard title="Upcoming Confirmed" value={stats.upcomingConfirmed} icon="check" color="bg-indigo-600" to="/admin/bookings" />
        <StatCard title="Received This Month" value={formatMoney(stats.paidThisMonth)} icon="trend" color="bg-green-600" to="/admin/bookings" />
        <StatCard title="Total Stays" value={stats.totalStays} icon="stays" color="bg-blue-600" to="/admin/stays" />
        <StatCard title="Transportation" value={stats.totalTransportation} icon="transport" color="bg-green-600" to="/admin/transportation" />
        <StatCard title="Sightseeing" value={stats.totalSightseeing} icon="ticket" color="bg-purple-600" to="/admin/sightseeing" />
        <StatCard title="Tour Packages" value={stats.totalTourPackages || 0} icon="box" color="bg-gold" to="/admin/tour-packages" />
      </div>

      <h2 className="text-lg font-bold text-black mb-4">Stays, Owners and Reviews</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        <StatCard title="Owners Not Answered" value={stats.ownerRepliesWaiting || 0} icon="clock" color="bg-amber-500" to="/admin/bookings" highlight={stats.ownerRepliesWaiting > 0} />
        <StatCard title={`Owed to Owners${stats.ownerPayoutsDueCount ? ` (${stats.ownerPayoutsDueCount})` : ''}`} value={formatMoney(stats.ownerPayoutsDue)} icon="cash" color="bg-teal-600" to="/admin/bookings" />
        <StatCard title="Calendars to Check" value={stats.staleCalendars || 0} icon="calendar" color="bg-red-500" to="/admin/stays" highlight={stats.staleCalendars > 0} />
        <StatCard title="Reviews This Week" value={stats.newReviews || 0} icon="star" color="bg-gold" to="/admin/reviews" />
      </div>

      <h2 className="text-lg font-bold text-black mb-4">Bikes and Agencies</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        <StatCard title="Agencies Not Answered" value={stats.agencyRepliesWaiting || 0} icon="clock" color="bg-amber-500" to="/admin/bookings" highlight={stats.agencyRepliesWaiting > 0} />
        <StatCard title={`Owed to Agencies${stats.agencyPayoutsDueCount ? ` (${stats.agencyPayoutsDueCount})` : ''}`} value={formatMoney(stats.agencyPayoutsDue)} icon="cash" color="bg-teal-600" to="/admin/bookings" />
        <StatCard title="Out with Guests Today" value={stats.vehiclesOut || 0} icon="bike" color="bg-blue-600" to="/admin/agencies" />
        <StatCard title="Bikes to Check" value={stats.staleVehicles || 0} icon="calendar" color="bg-red-500" to="/admin/agencies" highlight={stats.staleVehicles > 0} />
      </div>

      <MonthMoney stats={stats} />

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-6 py-5 md:px-8 md:py-6 border-b border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <h2 className="text-lg font-bold text-black">Recent Booking Activity</h2>
          <div className="flex items-center gap-4">
            <span className="px-3 py-1 bg-gray-100 rounded-full text-xs font-medium text-gray-600">{stats.pendingRequests + stats.upcomingConfirmed} Active Bookings</span>
            <Link to="/admin/bookings" className="text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-black">View All →</Link>
          </div>
        </div>

        {recent.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  {['Customer', 'Stay / Destination', 'Amount', 'Status', 'Date'].map((h) => (
                    <th key={h} scope="col" className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recent.slice(0, 10).map((b) => (
                  <tr key={b._id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="font-medium text-black">{b.customer?.name || b.userId?.name || 'Guest'}</div>
                      <div className="text-xs text-gray-400">{b.customer?.email || b.userId?.email}</div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600 whitespace-nowrap">
                      <div>{bookingTitle(b, 'Custom Package')}</div>
                      <div className="text-xs text-gray-400">{bookingDates(b)}</div>
                    </td>
                    <td className="px-6 py-4 font-medium text-black whitespace-nowrap">{formatMoney(b.pricing?.grandTotal)}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(b)}`}>{getStatusLabel(b)}</span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500 whitespace-nowrap">{formatDate(b.createdAt, { timeZone: 'Asia/Kolkata' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-gray-500">No booking activity recorded yet.</div>
        )}
      </div>
    </div>
  );
};

export default AdminOverview;
