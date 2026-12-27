import { useEffect, useRef } from 'react';

export const SITE_URL = 'https://travollet.in';

// Injects a <script type="application/ld+json"> into <head> and removes it on unmount.
// Pass null/undefined to skip injection (e.g. while data is loading).
const useJsonLd = (schema) => {
  const ref = useRef(null);
  const json = schema ? JSON.stringify(schema) : null;

  useEffect(() => {
    if (ref.current) { ref.current.remove(); ref.current = null; }
    if (!json) return undefined;
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = json;
    document.head.appendChild(script);
    ref.current = script;
    return () => { if (ref.current) { ref.current.remove(); ref.current = null; } };
  }, [json]);
};

export default useJsonLd;
