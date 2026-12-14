import { Link } from 'react-router-dom';
import { ArrowRight, Bike, Check, Compass, Plus } from 'lucide-react';
import { useTrip } from '../../context/hooks';
import { userAPI } from '../../utils/api';
import { datedNote } from '../../utils/datedNote';
import { formatMoney } from '../../utils/format';
import { datesQuery } from '../../utils/guestDates';
import { firstImage, handleImageError } from '../../utils/images';
import { addToTripDraft } from '../../utils/tripDraft';
import useAsync from '../../utils/useAsync';

const SHOWN = 3;

// Experiences and vehicles, free on the dates when there are dates. Best rated first.
const loadExtras = ([checkIn, checkOut, guests]) => {
  const params = checkIn ? { checkIn, checkOut, guests } : undefined;
  return Promise.all([
    userAPI.getSightseeing(params).then((r) => r.data),
    userAPI.getTransportation(checkIn ? { checkIn, checkOut } : undefined).then((r) => r.data)
  ]).then(([activities, vehicles]) => ({
    activities: activities.filter((a) => !checkIn || a.availableDays?.length)
      .sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.reviewCount || 0) - (a.reviewCount || 0)),
    vehicles: vehicles.filter((v) => !checkIn || v.freeCount > 0)
  }));
};

const priceLine = (type, item, dates) => {
  if (dates) return datedNote(type, item, dates);
  return type === 'transport' ? `${formatMoney(item.pricePerDay)} / day` : `${formatMoney(item.pricePerPerson)} / person`;
};

// One suggestion: photo, name, price, and "Add" (or "In your trip").
const Extra = ({ type, item, dates, query, added, onAdd }) => (
  <li className="flex gap-4 rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
    <Link to={`/${type === 'transport' ? 'transport' : 'activity'}/${item._id}${query}`} className="h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-gray-100" tabIndex={-1} aria-hidden="true">
      <img src={firstImage(item, 300)} alt="" loading="lazy" decoding="async" onError={handleImageError} className="h-full w-full object-cover" />
    </Link>
    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
      <div className="min-w-0">
        <Link to={`/${type === 'transport' ? 'transport' : 'activity'}/${item._id}${query}`} className="line-clamp-2 font-semibold leading-snug text-black hover:underline">{item.name}</Link>
        <p className="mt-0.5 text-sm text-gray-600">{priceLine(type, item, dates)}</p>
      </div>
      {added ? (
        <Link to="/customize" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-green-700">
          <Check className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" /> In your trip
        </Link>
      ) : (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex w-fit items-center gap-1.5 rounded-full border border-gray-200 px-3.5 py-1.5 text-sm font-semibold text-black transition-colors hover:border-black hover:bg-black hover:text-white"
        >
          <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" /> Add to trip<span className="sr-only">: {item.name}</span>
        </button>
      )}
    </div>
  </li>
);

const Column = (props) => {
  const { title, icon: ColumnIcon, seeAll, children } = props;
  return (
  <div>
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-lg font-semibold text-black">
        <ColumnIcon className="h-5 w-5 text-[#153221]" strokeWidth={1.8} aria-hidden="true" /> {title}
      </h3>
      <Link to={seeAll} className="text-sm font-medium text-gray-600 underline underline-offset-4 hover:text-black">See all</Link>
    </div>
    <ul className="space-y-3">{children}</ul>
  </div>
  );
};

// "Make it a full trip" on a stay's page: sightseeing and bikes or cabs for the same dates, each
// one tap from the trip. Adding one also puts this stay in the trip (`onKeepStay`), so the planner
// opens with everything together.
const TripExtras = ({ dates, guests, onKeepStay }) => {
  const { trip, itemCount, addActivity, addTransportation } = useTrip();
  const { data } = useAsync([dates?.checkIn || '', dates?.checkOut || '', guests], loadExtras);
  const query = datesQuery(dates ? { ...dates, guests } : null);
  const activities = (data?.activities || []).slice(0, SHOWN);
  const vehicles = (data?.vehicles || []).slice(0, SHOWN);
  if (!activities.length && !vehicles.length) return null;

  const addExperience = (activity) => {
    const item = { ...activity, chosenDate: activity.availableDays?.[0] || '', chosenTime: '', chosenPrivate: false };
    onKeepStay();
    addActivity(item);
    addToTripDraft({ activity: item });
  };
  const addVehicle = (vehicle) => {
    const item = { ...vehicle, chosenCount: 1 };
    onKeepStay();
    addTransportation(item);
    addToTripDraft({ transportation: item });
  };

  return (
    <section aria-labelledby="trip-extras-title">
      <h2 id="trip-extras-title" className="text-2xl font-serif font-bold text-black">Make it a full trip</h2>
      <p className="mt-2 text-gray-600">
        {dates ? 'Free on your dates. ' : ''}Add sightseeing or a bike and this stay goes into your trip with it. You send us one request for everything, and nothing is paid online.
      </p>
      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        {activities.length > 0 && (
          <Column title="Sightseeing" icon={Compass} seeAll={`/experiences${query}`}>
            {activities.map((activity) => (
              <Extra
                key={activity._id}
                type="activity"
                item={activity}
                dates={dates ? { ...dates, guests } : null}
                query={query}
                added={trip.sightseeing.some((s) => s._id === activity._id)}
                onAdd={() => addExperience(activity)}
              />
            ))}
          </Column>
        )}
        {vehicles.length > 0 && (
          <Column title="Bike rentals & cabs" icon={Bike} seeAll={`/vehicles${query}`}>
            {vehicles.map((vehicle) => (
              <Extra
                key={vehicle._id}
                type="transport"
                item={vehicle}
                dates={dates ? { ...dates, guests } : null}
                query={query}
                added={trip.transportation?._id === vehicle._id}
                onAdd={() => addVehicle(vehicle)}
              />
            ))}
          </Column>
        )}
      </div>
      {itemCount > 0 && (
        <Link
          to="/customize"
          className="mt-6 flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-[#153221] px-6 text-base font-semibold text-white transition-colors duration-300 hover:bg-[#1f4a31] sm:w-auto sm:inline-flex"
        >
          Continue planning your trip ({itemCount}) <ArrowRight className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
};

export default TripExtras;
