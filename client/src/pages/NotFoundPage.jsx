import { Link } from 'react-router-dom';
import usePageMeta from '../utils/usePageMeta';

const NotFoundPage = () => {
  usePageMeta('Page not found');
  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-6 pt-32 pb-20 text-center overflow-hidden">
      <div className="max-w-2xl">
        <p className="text-[8rem] md:text-[12rem] font-bold leading-none text-gray-100 select-none" aria-hidden="true">404</p>
        <span className="relative -mt-4 md:-mt-8 text-sm font-bold text-gold uppercase tracking-[0.2em] mb-4 block">Page Not Found</span>
        <h1 className="text-4xl md:text-6xl font-bold text-black mb-6 tracking-tight">
          Lost in the <span className="text-gold">Mist</span>
        </h1>
        <p className="text-gray-500 font-light text-lg md:text-xl mb-12 leading-relaxed">
          This page has wandered off the trail. The link may be old or mistyped.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link to="/" className="px-8 py-3 border-2 border-black bg-black text-white text-sm font-medium uppercase tracking-widest transition-all duration-300 hover:bg-gold hover:border-gold hover:text-black hover:-translate-y-1 hover:shadow-lg">
            Back to Home
          </Link>
          <Link to="/packages" className="btn-unified">View Packages</Link>
        </div>
      </div>
    </div>
  );
};

export default NotFoundPage;
