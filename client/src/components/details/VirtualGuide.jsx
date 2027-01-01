import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Mountain, Navigation, Sparkles, Ticket, UtensilsCrossed } from 'lucide-react';
import { userAPI } from '../../utils/api';
import { optimizedImage } from '../../utils/images';

// The virtual guide on a stay page. The guest taps "Show places near this stay"; the server
// lists every place on our own list (Admin → Guide Places, destinations and experiences with a
// map position) within 20 km by road, and the AI puts them in the order it recommends and writes
// a short tip for each. Distances are rounded, so the stay's exact location stays private.

const TAB_ICON = { see: Mountain, eat: UtensilsCrossed, do: Ticket };
const TAB_NAME = { see: 'Places to see', eat: 'Where to eat', do: 'Things to do' };

const directions = ({ lat, lng }) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

const PlaceCard = ({ place }) => (
  <li className="flex gap-4 py-5 border-b border-gray-100 last:border-b-0">
    {place.image ? (
      <img
        src={optimizedImage(place.image, 240)}
        alt=""
        loading="lazy"
        decoding="async"
        className="w-20 h-20 md:w-24 md:h-24 rounded-xl object-cover shrink-0 bg-gray-100"
        onError={(e) => { e.currentTarget.style.display = 'none'; }}
      />
    ) : (
      <span className="w-20 h-20 md:w-24 md:h-24 rounded-xl shrink-0 bg-[#153221]/5 flex items-center justify-center" aria-hidden="true">
        <Compass size={28} strokeWidth={1.4} className="text-[#153221]/60" />
      </span>
    )}
    <div className="min-w-0 flex-1">
      <h4 className="font-bold text-black leading-snug">{place.name}</h4>
      <p className="text-xs text-gray-500 mt-0.5">
        {place.label} · {place.distance} · {place.drive}
      </p>
      <p className="text-sm text-gray-700 mt-2 leading-relaxed">{place.note}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-3 text-sm font-medium">
        {place.link && (
          <Link to={place.link} className="text-black underline underline-offset-4 decoration-gold hover:text-gold">
            {place.bookable ? 'See & book' : 'Read more'}
          </Link>
        )}
        <a
          href={directions(place.map)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-gray-600 hover:text-black"
        >
          <Navigation size={14} strokeWidth={1.8} aria-hidden="true" /> Directions
        </a>
      </div>
    </div>
  </li>
);

// `hasArea`: the stay has a map position (it then has an area on its page), so the guide can work.
const VirtualGuide = ({ stayId, hasArea }) => {
  const [state, setState] = useState('idle'); // idle | loading | ready | empty | failed
  const [guide, setGuide] = useState(null);
  const [tab, setTab] = useState(null);

  if (!hasArea) return null;

  const load = () => {
    setState('loading');
    userAPI.getStayGuide(stayId)
      .then(({ data }) => {
        setGuide(data);
        setState(data.available && data.groups?.length ? 'ready' : 'empty');
      })
      .catch(() => setState('failed'));
  };

  const groups = guide?.groups || [];
  const active = groups.find((g) => g.id === tab) || groups[0];

  return (
    <section aria-labelledby="virtual-guide">
      <div className="flex items-start justify-between gap-4 mb-2">
        <h3 id="virtual-guide" className="text-2xl font-serif font-bold text-black">Your Virtual Guide</h3>
        <span className="inline-flex items-center gap-1.5 shrink-0 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-medium text-[#153221]">
          <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" /> Local picks
        </span>
      </div>
      <p className="text-gray-600 mb-6">
        {state === 'ready' && guide.intro
          ? guide.intro
          : 'Every place to see, eat and do within 20 km of this stay, from the places our team in Munnar knows, sorted by AI with a tip for each.'}
      </p>

      {state === 'idle' && (
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2.5 rounded-full bg-[#153221] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-black"
        >
          <Compass size={18} strokeWidth={1.8} aria-hidden="true" />
          Show places near this stay
        </button>
      )}

      {state === 'empty' && (
        <p className="text-sm text-gray-500">We haven&apos;t added places near this stay yet. Ask us and we&apos;ll suggest some.</p>
      )}
      {state === 'failed' && (
        <p className="text-sm text-gray-500">
          Couldn&apos;t load the places just now.{' '}
          <button type="button" onClick={load} className="font-medium text-black underline underline-offset-2">Try again</button>
        </p>
      )}

      {state === 'loading' && (
        <div className="space-y-4" aria-busy="true" aria-label="Finding places near this stay">
          <p className="text-sm text-gray-500 inline-flex items-center gap-2"><Sparkles size={14} className="text-gold" aria-hidden="true" /> Finding places near this stay…</p>
          {[0, 1, 2].map((n) => (
            <div key={n} className="flex gap-4 animate-pulse">
              <div className="w-20 h-20 rounded-xl bg-gray-100" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-4 w-2/5 rounded bg-gray-100" />
                <div className="h-3 w-1/3 rounded bg-gray-100" />
                <div className="h-3 w-4/5 rounded bg-gray-100" />
              </div>
            </div>
          ))}
        </div>
      )}

      {state === 'ready' && (
        <>
          <p className="text-sm font-medium text-gray-700 mb-3">
            {guide.count} {guide.count === 1 ? 'place' : 'places'} within {guide.radiusKm || 20} km
          </p>
          {groups.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-2" role="tablist" aria-label="Guide sections">
              {groups.map((group) => {
                const Icon = TAB_ICON[group.id] || Compass;
                const selected = group.id === active.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setTab(group.id)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium border transition-colors ${
                      selected ? 'bg-[#153221] text-white border-[#153221]' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                    }`}
                  >
                    <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
                    {TAB_NAME[group.id] || group.title}
                  </button>
                );
              })}
            </div>
          )}
          <ul role="tabpanel" aria-label={TAB_NAME[active.id] || active.title}>
            {active.places.map((place) => <PlaceCard key={`${place.name}-${place.distance}`} place={place} />)}
          </ul>
          <p className="text-xs text-gray-400 mt-4">
            Distances are estimated by road. {guide.ai ? 'Order and notes are by AI, from what our team knows about each place.' : ''}
          </p>
        </>
      )}
    </section>
  );
};

export default VirtualGuide;
