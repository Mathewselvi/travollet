import { Link } from 'react-router-dom';
import SkeletonLoader from './common/SkeletonLoader';

// Loading state of a destination page (the original skeleton).
export const DetailSkeleton = () => (
  <div className="min-h-screen bg-white">
    <div className="h-[60vh] md:h-[70vh] bg-gray-200 animate-pulse relative">
      <div className="absolute bottom-0 left-0 right-0 p-8 md:p-16">
        <div className="max-w-7xl mx-auto">
          <SkeletonLoader height="h-16" width="w-3/4" className="mb-4 bg-gray-300" />
          <SkeletonLoader height="h-8" width="w-1/3" className="bg-gray-300" />
        </div>
      </div>
    </div>
    <div className="max-w-7xl mx-auto px-6 py-12 md:py-20 grid grid-cols-1 lg:grid-cols-3 gap-12">
      <div className="lg:col-span-2 space-y-12">
        <div>
          <SkeletonLoader height="h-10" width="w-48" className="mb-6" />
          <SkeletonLoader height="h-4" width="w-full" className="mb-2" />
          <SkeletonLoader height="h-4" width="w-full" className="mb-2" />
          <SkeletonLoader height="h-4" width="w-2/3" />
        </div>
        <div>
          <SkeletonLoader height="h-8" width="w-32" className="mb-6" />
          <div className="grid grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => <SkeletonLoader key={i} height="h-12" className="rounded-xl" />)}
          </div>
        </div>
      </div>
      <div className="lg:col-span-1">
        <SkeletonLoader height="h-64" className="rounded-2xl" />
      </div>
    </div>
  </div>
);

// "Not found" state of a detail page.
export const DetailNotFound = ({ title, backTo, backLabel }) => (
  <div className="min-h-screen flex flex-col items-center justify-center bg-white text-black px-6 text-center">
    <h1 className="text-2xl font-serif font-bold mb-4">{title}</h1>
    <Link to={backTo} className="btn-unified">{backLabel}</Link>
  </div>
);
