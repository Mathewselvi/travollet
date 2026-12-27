import { useContent } from '../../context/hooks';
import { hideBrokenImage, optimizedImage, srcSetFor } from '../../utils/images';

// Full-width photo banner at the top of public pages, as in the original design: centred white
// title (with an optional gold word), light subtitle. The photo can be replaced in
// Admin → Site images (`imageKey`); `fallback` is used until one is uploaded. The equal space above
// and below the text keeps it centred; on short screens the banner grows instead of pushing the title
// under the logo.
const PageHero = ({ imageKey, fallback, eyebrow, title, subtitle, children, className = 'min-h-[60vh]', overlay = 'bg-black/40' }) => {
  const { content, loading } = useContent();
  // Wait for the site images, so the built-in photo doesn't flash before the owner's own.
  const rawUrl = (imageKey && content[imageKey]) || fallback;
  const src = loading ? null : optimizedImage(rawUrl, 1200);
  const srcSet = !loading ? (srcSetFor(rawUrl, [600, 900, 1200, 1800]) || undefined) : undefined;

  return (
    <div className={`relative flex items-center justify-center overflow-hidden bg-gray-900 ${className}`}>
      <div className="absolute inset-0 z-0">
        {src && (
          <img
            src={src}
            srcSet={srcSet}
            sizes={srcSet ? '100vw' : undefined}
            alt=""
            fetchPriority="high"
            onError={hideBrokenImage}
            className="w-full h-full object-cover"
          />
        )}
        <div className={`absolute inset-0 ${overlay}`}></div>
      </div>

      <div className="relative z-10 text-center px-6 py-[calc(7rem+env(safe-area-inset-top,0px))]">
        {eyebrow && <span className="text-sm font-bold text-gold uppercase tracking-[0.2em] mb-4 block">{eyebrow}</span>}
        <h1 className="text-5xl md:text-7xl font-bold mb-6 tracking-tight text-white">{title}</h1>
        {subtitle && <p className="text-xl text-gray-100 max-w-2xl mx-auto font-light leading-relaxed">{subtitle}</p>}
        {children}
      </div>
    </div>
  );
};

export default PageHero;
