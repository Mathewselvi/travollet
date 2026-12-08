import { useMemo } from 'react';

// Seconds the strip takes to move one copy of the text along (the original speed).
const SECONDS_PER_COPY = 12;

// Decorative scrolling text (hidden from screen readers). The strip slides left by half its length
// and starts again, so each half must be at least as wide as the screen. It draws only the copies
// this screen needs (usually four) instead of ten: a moving strip about 20,000 pixels long cost
// phones a lot of graphics memory. Same look and same speed.
const Marquee = ({ text = '#TRAVOLLET', className = '' }) => {
    const perHalf = useMemo(() => {
        const widest = Math.max(window.innerWidth, window.screen?.width || 0, window.screen?.height || 0);
        // One copy at its narrowest: the phone text size (72px), a narrow fallback font, plus its margins.
        const copyWidth = Math.max(1, text.length) * 72 * 0.55 + 48;
        return Math.min(5, Math.max(2, Math.ceil(widest / copyWidth)));
    }, [text]);

    return (
        <div className={`overflow-hidden whitespace-nowrap py-0 bg-white ${className}`} aria-hidden="true">
            <div className="inline-block animate-scroll w-max" style={{ animationDuration: `${perHalf * SECONDS_PER_COPY}s` }}>
                {[...Array(perHalf * 2)].map((_, index) => (
                    <span
                        key={index}
                        className="mx-6 text-7xl md:text-9xl font-black uppercase tracking-tight font-display select-none"
                        style={{
                            WebkitTextStroke: '1.5px black',
                            color: 'transparent',
                        }}
                    >
                        {text}
                    </span>
                ))}
            </div>
        </div>
    );
};

export default Marquee;
