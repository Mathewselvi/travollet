import { Heart } from 'lucide-react';
import { toggleSaved, useIsSaved } from '../../utils/saved';
import { toast } from '../../utils/toast';

// Heart a stay, experience or bike (kept in this browser).
const SaveButton = ({ type, item, className = '', light = false }) => {
  const saved = useIsSaved(type, item._id);
  const toggle = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const now = toggleSaved(type, item);
    toast.success(now ? `Saved ${item.name}` : `Removed ${item.name} from your saved list`);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${item.name} from saved` : `Save ${item.name}`}
      className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${light ? 'bg-white/95 text-black hover:bg-white shadow-sm' : 'border border-gray-200 text-black hover:border-black'} ${className}`}
    >
      <Heart size={18} className={saved ? 'fill-red-500 text-red-500' : ''} aria-hidden="true" />
    </button>
  );
};

export default SaveButton;
