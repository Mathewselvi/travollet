import { Link } from 'react-router-dom';
import PageHero from '../components/ui/PageHero';
import ItemCard from '../components/ItemCard';
import SkeletonLoader from '../components/common/SkeletonLoader';
import { userAPI } from '../utils/api';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadExperiences = () => userAPI.getSightseeing().then((r) => r.data);

// Laid out like the category pages: photo banner, a card that overlaps it, then the list.
const Experiences = () => {
  usePageMeta('Things to do in Munnar', 'Jeep safaris, tea factory visits, treks, boating and more. Add them to your Munnar trip.');
  const { data: activities, loading, error } = useAsync('all', loadExperiences);

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <PageHero
        imageKey="experiences_hero_bg"
        fallback="https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1920&auto=format&fit=crop"
        title={<>Munnar <span className="text-gold">Experiences</span></>}
        subtitle="Jeep safaris, tea estates, treks and boat rides. Add any of them to your trip and pick the day when you plan it."
      />

      <div className="max-w-7xl mx-auto px-6 -mt-20 relative z-10">
        <div className="bg-white rounded-2xl shadow-xl p-8 mb-12 flex flex-col md:flex-row items-center justify-between gap-6 border border-gray-100">
          <div>
            <h2 className="text-2xl font-serif font-bold mb-2 text-black">Ready to design your journey?</h2>
            <p className="text-gray-600">Combine these experiences with a stay and a vehicle into one trip.</p>
          </div>
          <Link to="/customize" className="btn-unified whitespace-nowrap bg-black text-white hover:bg-gray-800">
            Start Customizing Now
          </Link>
        </div>

        <div className="flex items-center gap-4 mb-8 mt-16">
          <h2 className="text-3xl font-serif font-bold text-black">Things to Do in Munnar</h2>
          <div className="h-px bg-gray-200 flex-grow"></div>
        </div>

        {loading && !activities ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map((card) => (
              <div key={card} className="bg-white rounded-xl overflow-hidden shadow-sm border border-gray-100 p-4">
                <SkeletonLoader height="h-48" className="rounded-xl mb-4" />
                <SkeletonLoader height="h-6" width="w-3/4" className="mb-2" />
                <SkeletonLoader height="h-4" width="w-1/2" className="mb-4" />
                <SkeletonLoader height="h-10" width="w-full" className="rounded-lg" />
              </div>
            ))}
          </div>
        ) : error && !activities ? (
          <div className="text-center py-20">
            <h3 className="text-2xl text-gray-900 font-medium mb-3">We couldn&apos;t load the experiences</h3>
            <p className="text-gray-500">Please check your connection and refresh the page.</p>
          </div>
        ) : activities.length === 0 ? (
          <div className="text-center py-20">
            <h3 className="text-2xl text-gray-900 font-medium mb-3">Experiences Coming Soon</h3>
            <p className="text-gray-500 mb-8">Ask us what&apos;s on during your dates.</p>
            <Link to="/contact" className="btn-unified">Contact Us</Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {activities.map((activity) => <ItemCard key={activity._id} item={activity} type="activity" />)}
          </div>
        )}
      </div>
    </div>
  );
};

export default Experiences;
