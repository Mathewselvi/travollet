import { Link } from 'react-router-dom';

// "Ready to design your journey?": the way into the trip planner, on every page where guests look
// at stays, experiences, vehicles, packages or places. `to` can carry the dates or a budget group
// (/customize?category=basic), so the planner opens with them.
const CustomizeCTA = ({ to = '/customize', className = '' }) => (
  <div className={`bg-white rounded-2xl shadow-xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border border-gray-100 ${className}`}>
    <div>
      <h2 className="text-2xl font-serif font-bold mb-2 text-black">Ready to design your journey?</h2>
      <p className="text-gray-600">Combine stays, experiences, bikes and airport pickup into one custom trip, and send us one request.</p>
    </div>
    <Link to={to} className="btn-unified whitespace-nowrap bg-black text-white hover:bg-gray-800">
      Start Customizing Now
    </Link>
  </div>
);

export default CustomizeCTA;
