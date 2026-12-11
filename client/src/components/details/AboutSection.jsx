import { useState } from 'react';

// A longer description is cut short until the guest asks for the rest.
const LONG_TEXT = 420;

const AboutSection = ({ title, text }) => {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG_TEXT;
  return (
    <section aria-labelledby="about-title">
      <h2 id="about-title" className="text-2xl font-serif font-bold mb-4 text-black">{title}</h2>
      <p id="about-text" className={`text-gray-600 leading-relaxed text-lg whitespace-pre-line break-words ${long && !open ? 'line-clamp-5' : ''}`}>{text}</p>
      {long && (
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="about-text" className="mt-3 font-medium text-black underline underline-offset-4 hover:text-gray-600">
          {open ? 'Show less' : 'Know more'}
        </button>
      )}
    </section>
  );
};

export default AboutSection;
