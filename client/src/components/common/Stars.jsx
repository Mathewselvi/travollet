import { Star } from 'lucide-react';

// Gold stars for a rating out of 5, with part-filled stars for averages such as 4.6.
const Stars = ({ value = 0, size = 16, className = '', label }) => (
  <span className={`inline-flex items-center gap-0.5 ${className}`} role="img" aria-label={label || `${Number(value).toFixed(1).replace(/\.0$/, '')} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => {
      const fill = Math.max(0, Math.min(1, value - n + 1));
      return (
        <span key={n} className="relative inline-block shrink-0" style={{ width: size, height: size }} aria-hidden="true">
          <Star size={size} className="absolute inset-0 text-gray-300" strokeWidth={1.5} />
          {fill > 0 && (
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star size={size} className="text-gold fill-gold" strokeWidth={1.5} />
            </span>
          )}
        </span>
      );
    })}
  </span>
);

export default Stars;
