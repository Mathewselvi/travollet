import { MapPin, Share2 } from 'lucide-react';
import Stars from '../common/Stars';
import SaveButton from './SaveButton';
import PhotoSlides from './PhotoSlides';
import { plural } from '../../utils/format';
import { shareItem } from '../../utils/share';

// The height of the photos on laptops, where the name sits on them.
const HERO = { '--hero': 'clamp(600px, 78vh, 800px)' };

// Loading state of a stay, experience or bike page.
export const SlidesPageSkeleton = () => (
  <div className="min-h-screen animate-pulse bg-white" style={HERO}>
    <div className="h-[48svh] max-h-[560px] min-h-[320px] bg-gray-200 lg:h-(--hero) lg:max-h-none" />
    <div className="mx-auto max-w-7xl space-y-5 px-6 py-10">
      <div className="h-9 w-2/3 rounded-lg bg-gray-200" />
      <div className="h-5 w-1/2 rounded bg-gray-100" />
      <div className="h-64 rounded-2xl bg-gray-100 lg:w-2/3" />
    </div>
  </div>
);

// The page of a stay, an experience or a bike: all its photos as slides, the name, the booking `card`,
// then the sections (`children`) one under another. On phones everything is under the photo,
// nothing on top of it. `highlights` ([{ key, icon, label }]) show under the name, on phones too
// with `highlightsOnPhones`. `action` is the button at the end of the page on phones, where the
// card is far above by then.
const SlidesPage = ({ type, item, photos, line, highlights = [], highlightsOnPhones = false, paused, onPhotos, card, action, children }) => (
  <div className="relative min-h-screen overflow-x-clip bg-white" style={HERO}>
    <div className="relative h-[48svh] max-h-[560px] min-h-[320px] lg:absolute lg:inset-x-0 lg:top-0 lg:h-(--hero) lg:max-h-none">
      <PhotoSlides photos={photos} title={item.name} paused={paused} onOpen={onPhotos}>
        <button type="button" onClick={() => shareItem(item)} aria-label={`Share ${item.name}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-black shadow-sm transition-colors hover:bg-white">
          <Share2 size={18} aria-hidden="true" />
        </button>
        <SaveButton type={type} item={item} light />
      </PhotoSlides>
    </div>

    {/* On laptops the name sits on the photos, and the card starts on them and follows the page. */}
    <div className="relative mx-auto max-w-7xl px-6 lg:pointer-events-none lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-x-16">
      <header className="pt-7 lg:flex lg:h-(--hero) lg:flex-col lg:justify-end lg:pb-28 lg:pt-32 lg:text-white [&_a]:pointer-events-auto">
        <p className="flex items-center gap-2 text-[13px] font-medium uppercase tracking-[0.12em] text-gray-500 lg:text-sm lg:text-white">
          <MapPin className="h-[18px] w-[18px] shrink-0 text-gold lg:text-[#f8c96c]" strokeWidth={2.4} aria-hidden="true" />
          <span className="min-w-0 truncate">{item.location || 'Munnar'}</span>
          <span aria-hidden="true" className="ml-1 hidden h-px w-20 bg-white/70 lg:block" />
        </p>
        <h1 className="mt-2 break-words text-[32px] font-bold leading-[1.15] tracking-[-0.01em] text-black md:text-5xl lg:mt-4 lg:text-[56px] lg:leading-[1.06] lg:text-white xl:text-[64px]">{item.name}</h1>
        {item.reviewCount > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-2 lg:mt-4">
            <Stars value={item.rating} size={18} />
            <span className="font-bold">{item.rating.toFixed(1)}</span>
            <a href="#reviews-title" className="underline underline-offset-4 opacity-90 hover:opacity-100">{plural(item.reviewCount, 'review')}</a>
          </p>
        )}
        <p className="mt-3 max-w-xl break-words leading-relaxed text-gray-600 lg:mt-4 lg:text-xl lg:text-white/95">{line}</p>
        {highlights.length > 0 && (
          <ul className={`lg:mt-6 lg:flex lg:gap-0 ${highlightsOnPhones ? 'mt-4 flex flex-wrap gap-x-5 gap-y-2' : 'hidden'}`}>
            {highlights.map(({ key, icon, label }, index) => {
              const Icon = icon;
              return (
                <li key={key} className={`flex items-center gap-2 text-sm font-medium lg:gap-2.5 lg:pr-5 lg:text-[15px] ${index > 0 ? 'lg:border-l lg:border-white/40 lg:pl-5' : ''}`}>
                  <Icon className="h-[18px] w-[18px] shrink-0 text-[#153221] lg:h-5 lg:w-5 lg:text-[#c1e7b0]" strokeWidth={1.7} aria-hidden="true" /> {label}
                </li>
              );
            })}
          </ul>
        )}
      </header>

      <aside className="pt-7 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-36">
        <div className="lg:pointer-events-auto lg:sticky lg:top-24">{card}</div>
      </aside>

      <div className="divide-y divide-gray-200 pt-2 lg:pointer-events-auto lg:col-start-1 lg:min-h-[420px] lg:pb-12 [&>*]:py-10 lg:[&>*]:py-12">
        {children}
      </div>

      <div className="pb-16 lg:hidden">{action}</div>
    </div>
  </div>
);

export default SlidesPage;
