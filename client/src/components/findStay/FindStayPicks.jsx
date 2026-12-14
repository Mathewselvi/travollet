import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Pencil, Sparkles } from 'lucide-react';
import FindStayForm from './FindStayForm';
import { NoMatch, PickCards, PickSkeletons } from './FindStayResults';
import useFindStay, { WANTS, addressFor } from './useFindStay';
import { formatDate, formatMoney, plural } from '../../utils/format';

// The search in one line: "₹5,000 a night · 2 guests · 20–22 Dec · Pool, Mountain view".
const summary = (search) => [
  `${formatMoney(search.budget)} a night`,
  plural(search.guests, 'guest'),
  search.checkIn
    ? `${formatDate(search.checkIn, { year: undefined })} – ${formatDate(search.checkOut, { year: undefined })}`
    : 'any dates',
  ...(search.wants.length ? [WANTS.filter((w) => search.wants.includes(w.key)).map((w) => w.label).join(', ')] : [])
].join(' · ');

const ChangeForm = ({ search, onDone }) => {
  const finder = useFindStay({ start: search, onDone });
  return <FindStayForm finder={finder} idPrefix="stays-findstay" />;
};

// "Picked for you by Travollet AI" at the top of the Stays page, for a Find my stay search
// (`search`, read from the address). `picks` is the server's answer as useAsync gives it.
const FindStayPicks = ({ search, picks }) => {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const { data: result, loading, error } = picks;

  return (
    <section
      id="find-my-stay"
      aria-labelledby="ai-picks-title"
      aria-busy={loading}
      className="mb-12 scroll-mt-24 rounded-2xl border border-[#e4dfd7] bg-[#f7f2ec] p-6 shadow-xl sm:p-8"
    >
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-[#1d3a29]">
            <Sparkles className="h-4 w-4 text-[#b8860b]" strokeWidth={2} aria-hidden="true" />
            {result && !result.byAi ? 'Our top picks for you' : 'Picked for you by Travollet AI'}
          </p>
          <h2 id="ai-picks-title" className="mt-2 text-2xl font-serif font-bold text-[#0e1f15] md:text-3xl">Your best stays</h2>
          <p className="mt-1 text-sm text-[#3d4a42]">{summary(search)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            aria-expanded={editing}
            className="inline-flex items-center gap-2 rounded-full border border-[#153221] px-5 py-2.5 text-sm font-semibold text-[#153221] transition-colors hover:bg-[#153221] hover:text-white"
          >
            <Pencil className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            {editing ? 'Close' : 'Change'}
          </button>
          <Link to="/stays" className="text-sm font-medium text-[#1d3a29] underline underline-offset-4 hover:text-black">
            Show all stays
          </Link>
        </div>
      </div>

      {editing && (
        <div className="mb-8">
          <ChangeForm search={search} onDone={() => setEditing(false)} />
        </div>
      )}

      <div aria-live="polite">
        {loading && (
          <>
            <p className="mb-5 text-sm font-medium text-[#1d3a29]">
              <Sparkles className="mr-2 inline h-4 w-4 animate-pulse text-[#b8860b]" aria-hidden="true" />
              Checking every stay for your dates and group…
            </p>
            <PickSkeletons />
          </>
        )}
        {!loading && error && (
          <p role="alert" className="rounded-xl bg-white p-5 text-sm text-gray-700">
            {error.response?.data?.message || 'We couldn’t get your picks right now.'} All our stays are listed below.
          </p>
        )}
        {!loading && result && (result.picks.length
          ? <PickCards result={result} sent={search} />
          : <NoMatch result={result} onBudget={(budget) => navigate(addressFor({ ...search, budget }))} />)}
      </div>
    </section>
  );
};

export default FindStayPicks;
