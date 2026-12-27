import { Link } from 'react-router-dom';
import { useCatalog, useContent, useSettings } from '../context/hooks';
import PageHero from '../components/ui/PageHero';
import StoryPhoto from '../components/common/StoryPhoto';
import usePageMeta from '../utils/usePageMeta';
import { hideBrokenImage, optimizedImage } from '../utils/images';

const STEPS = [
  { title: 'Choose Your Trip', text: 'Pick a ready-made package or build your own: stay, vehicle and experiences.' },
  { title: 'Send a Request', text: 'You see the full price first. Nothing is charged online.' },
  { title: 'We Confirm Personally', text: 'We check with the stay and drivers, then confirm by phone, WhatsApp or email.' },
  { title: 'Pay and Travel', text: 'Pay us directly as agreed (UPI or cash). We stay in touch during your trip.' }
];

const PROMISES = [
  ['The Full Price Up Front', 'Every page shows what you will pay. If anything changes before we confirm, we tell you first.'],
  ['Nothing to Pay Online', 'No card details, no payment gateway. You pay only after a real person has confirmed your trip.'],
  ['One Contact for the Whole Trip', 'Stay, driver, pickups and experiences are arranged together, so you are not juggling five phone numbers.'],
  ['Honest Local Advice', 'Monsoon road closures, jeep safari rules, quieter viewpoints: we tell you what actually works on your dates.']
];

const AboutPage = () => {
  const { content } = useContent();
  const { settings } = useSettings();
  const { has } = useCatalog();
  usePageMeta('About us', `Who we are and how ${settings.businessName} plans Munnar trips.`);

  const story = settings.aboutText || `${settings.businessName} helps you plan a trip to Munnar without the guesswork. Instead of comparing dozens of hotel sites, taxi numbers and activity operators, you choose what you like in one place and send us a single request.\n\nWe then check availability with our partners, confirm everything with you directly and stay reachable throughout your trip.`;

  return (
    <div className="min-h-screen bg-white text-black overflow-x-hidden">
      <PageHero
        imageKey="about_hero_bg"
        fallback="https://images.unsplash.com/photo-1593693411515-c20261bcad6e?q=80&w=1920&auto=format&fit=crop"
        title={<>About <span className="text-gold">Us</span></>}
        subtitle="We plan your stay, transport and experiences in the hills of Munnar, and confirm every booking personally."
      />

      {/* Story */}
      <section className="py-20 lg:py-32 bg-white overflow-hidden">
        <div className="max-w-[1400px] mx-auto px-6">
          <div className="flex flex-col lg:flex-row items-center gap-14 lg:gap-20">
            <div className="w-full lg:w-1/2 reveal-on-scroll">
              <span className="text-sm font-bold text-gray-500 uppercase tracking-[0.2em] mb-6 block">Our Story</span>
              <h2 className="text-4xl md:text-6xl font-bold text-black mb-8 leading-tight font-serif">
                Munnar Trips, <br />
                <span className="text-gray-400">Planned Properly</span>
              </h2>
              <p className="text-gray-600 text-xl leading-relaxed font-light whitespace-pre-line">{story}</p>
            </div>
            <div className="w-full lg:w-1/2 relative reveal-on-scroll" style={{ transitionDelay: '200ms' }}>
              <div className="absolute -top-12 -left-12 w-24 h-24 bg-gray-200 rounded-full z-0 opacity-50"></div>
              <div className="absolute -bottom-12 -right-12 w-32 h-32 border-2 border-gray-200 rounded-full z-0 opacity-50"></div>
              <StoryPhoto
                src={optimizedImage(content.home_philosophy_bg || '/images/about.jpg', 1300)}
                alt={`The ${settings.businessName} team`}
                loading="lazy"
                decoding="async"
                onError={hideBrokenImage}
                className="lg:h-[600px]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* How booking works */}
      <section className="py-24 bg-gray-50">
        <div className="max-w-7xl mx-auto px-6">
          <div className="mb-16 reveal-on-scroll">
            <h2 className="text-3xl md:text-4xl font-bold text-black mb-2 uppercase tracking-wide">How Booking Works</h2>
            <p className="text-gray-500 font-light text-lg">Four simple steps, and a real person at every one of them.</p>
          </div>
          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="bg-white rounded-2xl p-8 border border-gray-100 hover:border-gold/50 transition-all duration-500 hover:shadow-2xl hover:shadow-gray-200/50 reveal-on-scroll"
                style={index ? { transitionDelay: `${index * 100}ms` } : undefined}
              >
                <span className="block text-5xl font-bold text-gold mb-6 font-serif" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <h3 className="text-xl font-bold text-black mb-3">{step.title}</h3>
                <p className="text-gray-600 text-sm leading-relaxed">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Promises */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="mb-16 reveal-on-scroll">
            <h2 className="text-3xl md:text-4xl font-bold text-black mb-2 uppercase tracking-wide">What You Can Count On</h2>
            <p className="text-gray-500 font-light text-lg">The things we never compromise on.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-16 gap-y-12">
            {PROMISES.map(([title, text]) => (
              <div key={title} className="border-l-2 border-gold pl-6 reveal-on-scroll">
                <h3 className="text-2xl font-bold text-black mb-3 font-serif">{title}</h3>
                <p className="text-gray-600 leading-relaxed font-light text-lg">{text}</p>
              </div>
            ))}
          </div>

          <div className="mt-20 bg-white rounded-2xl shadow-xl p-8 flex flex-col md:flex-row items-center justify-between gap-6 border border-gray-100 reveal-on-scroll">
            <div className="text-center md:text-left">
              <h2 className="text-2xl font-serif font-bold mb-2 text-black">Ready to plan your Munnar trip?</h2>
              <p className="text-gray-600">Start with a ready-made package, or talk to us first.</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-4">
              {has.packages && <Link to="/packages" className="px-8 py-3 border-2 border-black bg-black text-white text-sm font-medium uppercase tracking-widest whitespace-nowrap text-center transition-all duration-300 hover:bg-gold hover:border-gold hover:text-black hover:-translate-y-1 hover:shadow-lg">View Packages</Link>}
              {has.stays && <Link to="/stays" className="px-8 py-3 border-2 border-black bg-black text-white text-sm font-medium uppercase tracking-widest whitespace-nowrap text-center transition-all duration-300 hover:bg-gold hover:border-gold hover:text-black hover:-translate-y-1 hover:shadow-lg">View Stays</Link>}
              <Link to="/contact" className="btn-unified whitespace-nowrap text-center">Contact Us</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default AboutPage;
