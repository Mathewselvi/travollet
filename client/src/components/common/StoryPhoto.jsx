import { useEffect, useRef, useState } from 'react';

// The black-and-white photo beside "Our Philosophy" and "Our Story". On laptops it turns to
// colour under the mouse. Phones and tablets have no mouse: a tap turns it to colour, and
// another tap, or scrolling it away, turns it back. Small on phones, wide on tablets, tall
// beside the text on laptops (`className` sets the laptop height).
const StoryPhoto = ({ className = '', ...image }) => {
  const [coloured, setColoured] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!coloured || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setColoured(false);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [coloured]);

  // A finger or pen; a scroll that starts on the photo is not a tap (it ends in pointercancel).
  const tap = (event) => {
    if (event.pointerType !== 'mouse') setColoured((value) => !value);
  };

  return (
    <img
      ref={ref}
      {...image}
      onPointerUp={tap}
      data-coloured={coloured || undefined}
      className={`relative z-10 w-full aspect-[4/5] sm:aspect-[16/10] lg:aspect-auto object-cover rounded-[30px] shadow-2xl select-none transition-[filter] duration-700 ${coloured ? 'grayscale-0' : 'grayscale hover:grayscale-0'} ${className}`}
    />
  );
};

export default StoryPhoto;
