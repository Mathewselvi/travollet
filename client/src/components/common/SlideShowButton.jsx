import { Pause, Play } from 'lucide-react';

// Stops and starts the slide show of a photo viewer.
const SlideShowButton = ({ playing, onToggle, className = '' }) => {
  const Icon = playing ? Pause : Play;
  return (
    <button type="button" onClick={onToggle} aria-label={playing ? 'Pause slide show' : 'Play slide show'} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25 ${className}`}>
      <Icon className="h-[18px] w-[18px]" fill="currentColor" strokeWidth={1.5} aria-hidden="true" />
    </button>
  );
};

export default SlideShowButton;
