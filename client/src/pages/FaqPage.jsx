import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import PageHero from '../components/ui/PageHero';
import { useCatalog, useSettings } from '../context/hooks';
import usePageMeta from '../utils/usePageMeta';
import useJsonLd from '../utils/useJsonLd';

const inline = 'font-medium text-black underline underline-offset-2 hover:text-gold';

// How booking works, in the same words as the booking forms, the policies and the About page.
// The confirmation time comes from Admin → Settings, like everywhere else on the site.
const questions = (accountHours, guestHours, hasPackages) => [
  {
    q: 'How do I book a trip?',
    a: (
      <>
        {hasPackages && <>Choose a <Link to="/packages" className={inline}>package</Link>, build your own trip on the{' '}</>}
        {!hasPackages && <>Build your own trip on the{' '}</>}
        <Link to="/customize" className={inline}>trip planner</Link>, or ask for a single stay, experience or vehicle.
        Send the request with your name and phone number. We check with the stay and the drivers, then confirm with you by phone or WhatsApp.
      </>
    )
  },
  {
    q: 'Do I pay online?',
    a: 'No. Nothing is charged on this website. When we confirm your booking we tell you the amount and how to pay us directly, for example by UPI, bank transfer or cash.'
  },
  {
    q: 'How soon will you confirm?',
    a: accountHours === guestHours
      ? `Within ${accountHours} hours, by phone or WhatsApp. We keep your rooms for you while we check.`
      : `Within ${accountHours} hours, by phone or WhatsApp (${guestHours} hours for requests sent without an account). We keep your rooms for you while we check.`
  },
  {
    q: 'Do I need an account?',
    a: (
      <>
        No. Your name and phone number are enough to send a request. With an{' '}
        <Link to="/register" className={inline}>account</Link> you can follow your requests in My Journeys, message us, cancel and print your voucher.
      </>
    )
  },
  {
    q: 'Can I book only a stay, a jeep safari or a bike?',
    a: (
      <>
        Yes. <Link to="/search" className={inline}>Search with your dates</Link> and choose Book Just One Thing, or open any{' '}
        <Link to="/stays" className={inline}>stay</Link>, <Link to="/experiences" className={inline}>experience</Link> or{' '}
        <Link to="/vehicles" className={inline}>vehicle</Link> and tap Request to Book.
      </>
    )
  },
  {
    q: 'Do you pick up from the airport or railway station?',
    a: 'Yes. In the trip planner, switch on Airport Pickup & Drop, choose a vehicle and add your arrival or departure time. Add your flight or train number if you have it.'
  },
  {
    q: 'How are prices shown?',
    a: 'Stays are priced per night, vehicles per day and experiences per person. Packages and the trip planner show the total for your group. Prices are in Indian rupees and are an estimate until we confirm.'
  },
  {
    q: 'Can I change or cancel my booking?',
    a: (
      <>
        You can cancel for free before we confirm. After that, our <Link to="/cancellation-policy" className={inline}>cancellation policy</Link> applies.
        With an account you can cancel from My Journeys until your check-in day; after that, please call or WhatsApp us.
      </>
    )
  }
];

// Plain-text version of each answer for JSON-LD (no JSX, no markup).
const plainQuestions = (accountHours, guestHours) => [
  { q: 'How do I book a trip?', a: 'Choose a package, build your own trip on the trip planner, or ask for a single stay, experience or vehicle. Send the request with your name and phone number. We check with the stay and the drivers, then confirm with you by phone or WhatsApp.' },
  { q: 'Do I pay online?', a: 'No. Nothing is charged on this website. When we confirm your booking we tell you the amount and how to pay us directly, for example by UPI, bank transfer or cash.' },
  { q: 'How soon will you confirm?',
    a: accountHours === guestHours
      ? `Within ${accountHours} hours, by phone or WhatsApp. We keep your rooms for you while we check.`
      : `Within ${accountHours} hours, by phone or WhatsApp (${guestHours} hours for requests sent without an account). We keep your rooms for you while we check.` },
  { q: 'Do I need an account?', a: 'No. Your name and phone number are enough to send a request. With an account you can follow your requests in My Journeys, message us, cancel and print your voucher.' },
  { q: 'Can I book only a stay, a jeep safari or a bike?', a: 'Yes. Search with your dates and choose Book Just One Thing, or open any stay, experience or vehicle and tap Request to Book.' },
  { q: 'Do you pick up from the airport or railway station?', a: 'Yes. In the trip planner, switch on Airport Pickup & Drop, choose a vehicle and add your arrival or departure time. Add your flight or train number if you have it.' },
  { q: 'How are prices shown?', a: 'Stays are priced per night, vehicles per day and experiences per person. Packages and the trip planner show the total for your group. Prices are in Indian rupees and are an estimate until we confirm.' },
  { q: 'Can I change or cancel my booking?', a: 'You can cancel for free before we confirm. After that, our cancellation policy applies. With an account you can cancel from My Journeys until your check-in day; after that, please call or WhatsApp us.' }
];

const FaqPage = () => {
  usePageMeta('FAQ', 'How booking with Travollet works: requests, paying, pickups, prices, changes and cancellations.');
  const { settings } = useSettings();
  const { has } = useCatalog();
  const accountHours = settings.requestHoldHours || 48;
  const guestHours = Math.min(accountHours, 24);
  useJsonLd(useMemo(() => ({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: plainQuestions(accountHours, guestHours).map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a }
    }))
  }), [accountHours, guestHours]));

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <PageHero
        imageKey="home_hero_bg"
        fallback="https://images.unsplash.com/photo-1580818135730-ebd11086660b?q=80&w=1920&auto=format&fit=crop"
        title={<>Questions &amp; <span className="text-gold">Answers</span></>}
        subtitle="How booking works, paying, pickups and changes, in plain words."
      />

      <div className="max-w-3xl mx-auto px-6 -mt-20 relative z-10">
        <div className="bg-white rounded-2xl shadow-xl border border-gray-100 divide-y divide-gray-100">
          {questions(accountHours, guestHours, has.packages).map(({ q, a }) => (
            <details key={q} className="group px-6 md:px-8">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left text-lg font-semibold text-black [&::-webkit-details-marker]:hidden">
                {q}
                <Plus className="h-5 w-5 shrink-0 text-gray-400 transition-transform duration-300 group-open:rotate-45" aria-hidden="true" />
              </summary>
              <p className="pb-6 -mt-1 text-gray-600 leading-relaxed">{a}</p>
            </details>
          ))}
        </div>

        <div className="mt-12 bg-black text-white rounded-2xl p-8 md:p-10 flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-left">
          <div>
            <h2 className="text-2xl font-serif font-bold mb-2">Still have a question?</h2>
            <p className="text-gray-400">Message us and a local from our team will answer.</p>
          </div>
          <Link to="/contact" className="btn-unified white whitespace-nowrap">Contact Us</Link>
        </div>
      </div>
    </div>
  );
};

export default FaqPage;
