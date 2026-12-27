import { useEffect, useMemo, useState } from 'react';
import { userAPI } from '../utils/api';
import { CatalogContext } from './contexts';

// Zero counts — used before the first fetch completes. Sections start hidden, then appear as
// soon as the counts arrive (usually within one round-trip).
const ZERO = { stays: { basic: 0, premium: 0, luxury: 0 }, experiences: 0, vehicles: 0, packages: 0, destinations: 0, gallery: 0 };

export const CatalogProvider = ({ children }) => {
  const [counts, setCounts] = useState(null);

  useEffect(() => {
    let active = true;
    userAPI.getCatalogCounts()
      .then((r) => { if (active) setCounts(r.data); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // `has(section)` returns true once we have confirmed there is at least one item.
  // Before the first fetch resolves, all sections are "off" so links stay hidden; they appear
  // once the counts arrive. If the fetch fails, sections default to visible (counts = null
  // → has() returns true) so a network error doesn't break the whole site.
  const has = useMemo(() => ({
    stays: counts === null || (counts.stays.basic + counts.stays.premium + counts.stays.luxury) > 0,
    stayBasic: counts === null || counts.stays.basic > 0,
    stayPremium: counts === null || counts.stays.premium > 0,
    stayLuxury: counts === null || counts.stays.luxury > 0,
    experiences: counts === null || counts.experiences > 0,
    vehicles: counts === null || counts.vehicles > 0,
    packages: counts === null || counts.packages > 0,
    destinations: counts === null || counts.destinations > 0,
    gallery: counts === null || counts.gallery > 0,
  }), [counts]);

  const value = useMemo(() => ({ counts: counts || ZERO, has }), [counts, has]);
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
};
