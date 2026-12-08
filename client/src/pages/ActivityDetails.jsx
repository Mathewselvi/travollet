import { useParams } from 'react-router-dom';
import { useTrip } from '../context/hooks';
import DetailLayout, { DetailNotFound, DetailSkeleton } from '../components/DetailLayout';
import { userAPI } from '../utils/api';
import { formatMoney } from '../utils/format';
import { toast } from '../utils/toast';
import { addToTripDraft } from '../utils/tripDraft';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadActivity = (id) => userAPI.getSightseeingDetails(id).then((r) => r.data);

const PinIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
);
const ClockIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
);

const ActivityDetails = () => {
  const { id } = useParams();
  const { trip, addActivity, removeActivity } = useTrip();
  const { data: activity, loading, error } = useAsync(id, loadActivity);
  usePageMeta(activity?.name || 'Experience', activity?.description?.slice(0, 155));

  if (loading) return <DetailSkeleton />;
  if (error || !activity) return <DetailNotFound title="Experience Not Found" backTo="/experiences" backLabel="See All Experiences" />;

  const inTrip = trip.sightseeing.some((s) => s._id === activity._id);

  const handleAddToTrip = () => {
    addActivity(activity);
    addToTripDraft({ activity });
    toast.success(`${activity.name} is in your trip.`, { action: { label: 'Plan trip', to: '/customize' } });
  };

  const handleRemove = () => {
    removeActivity(activity._id);
    addToTripDraft({ removeActivityId: activity._id });
    toast('Removed from your trip.');
  };

  return (
    <DetailLayout
      images={activity.images}
      title={activity.name}
      subtitle={(activity.location || activity.duration) && (
        <div className="flex flex-wrap gap-4 text-lg font-light opacity-90">
          {activity.location && <span className="flex items-center gap-2"><PinIcon /> {activity.location}</span>}
          {activity.duration && <span className={`flex items-center gap-2 ${activity.location ? 'border-l border-white/40 pl-4' : ''}`}><ClockIcon /> {activity.duration}</span>}
        </div>
      )}
      overviewTitle="Experience Overview"
      description={activity.description}
      lists={[
        { title: 'Highlights', items: activity.highlights, style: 'stars' },
        { title: "What's Included", items: activity.included, style: 'green' }
      ]}
      priceLabel="Price per Person"
      price={formatMoney(activity.pricePerPerson)}
      inTrip={inTrip}
      onAdd={handleAddToTrip}
      onRemove={handleRemove}
      note="*Nothing to pay online. You pay after we confirm."
    />
  );
};

export default ActivityDetails;
