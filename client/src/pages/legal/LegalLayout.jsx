import { Link } from 'react-router-dom';
import { useSettings } from '../../context/hooks';
import { formatPhone } from '../../utils/contact';
import usePageMeta from '../../utils/usePageMeta';

const UPDATED = '7 December 2026';

// How to reach the business, using whatever is set in Admin → Settings. The links get vertical
// padding (it does not move the text) so they are easier to tap on phones.
export const ContactLine = () => {
  const { settings } = useSettings();
  const ways = [
    settings.email && <a key="e" href={`mailto:${settings.email}`} className="underline py-1.5">{settings.email}</a>,
    settings.phone && <span key="p">{formatPhone(settings.phone)}</span>,
    <Link key="c" to="/contact" className="underline py-1.5">our contact page</Link>
  ].filter(Boolean);
  return <>{ways.map((way, i) => <span key={i}>{i > 0 && (i === ways.length - 1 ? ' or ' : ', ')}{way}</span>)}</>;
};

// Black banner with a white title (last word in gold), then the text in a narrow column.
const LegalLayout = ({ title, description, children }) => {
  usePageMeta(title, description);
  const words = title.split(' ');
  const last = words.pop();

  return (
    <div className="min-h-screen bg-white">
      <div className="bg-black text-white pt-40 pb-20 px-6 text-center">
        <span className="text-sm font-bold text-gold uppercase tracking-[0.2em] mb-4 block">Legal</span>
        <h1 className="text-4xl md:text-6xl font-bold tracking-tight">
          {words.join(' ')} <span className="text-gold">{last}</span>
        </h1>
        <p className="mt-6 text-xs text-gray-400 uppercase tracking-widest">Last updated: {UPDATED}</p>
      </div>

      <article className="max-w-3xl mx-auto px-6 py-16 md:py-24 text-gray-600 text-base md:text-lg font-light leading-relaxed [&_h2]:text-2xl [&_h2]:font-serif [&_h2]:font-bold [&_h2]:text-black [&_h2]:mt-14 [&_h2]:mb-4 [&_p]:mb-5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-5 [&_li]:mb-2 [&_li]:marker:text-gold [&_strong]:font-semibold [&_strong]:text-black [&_a]:text-black">
        {children}
      </article>
    </div>
  );
};

export default LegalLayout;
