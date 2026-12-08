// Remembers how a visitor found the site (an Instagram link, a Meta ad, Google…) so their
// booking request can say so. Only the marketing tags in the link and the name of the site
// that sent them are kept, on this device, for 30 days. The latest tagged visit wins; plain
// visits (typing the address, moving between our own pages) keep what is already saved.
const KEY = 'travollet_source';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const short = (value, max = 120) => (value ? String(value).trim().slice(0, max) || undefined : undefined);

export const captureVisitSource = () => {
  try {
    const params = new URLSearchParams(window.location.search);
    const source = short(params.get('utm_source'), 80);
    const medium = short(params.get('utm_medium'), 80);
    const campaign = short(params.get('utm_campaign'));
    const clickId = params.get('gclid') ? 'gclid' : (params.get('fbclid') ? 'fbclid' : undefined);
    let referrer;
    if (document.referrer) {
      const host = new URL(document.referrer).hostname;
      if (host && host !== window.location.hostname) referrer = host;
    }
    if (!source && !clickId && !referrer) return;
    localStorage.setItem(KEY, JSON.stringify({ source, medium, campaign, clickId, referrer, at: Date.now() }));
  } catch {
    // storage blocked or odd referrer: the booking is simply marked as direct
  }
};

// What to send with a booking request, or undefined.
export const visitSource = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!saved || typeof saved !== 'object' || !(Date.now() - Number(saved.at) < MAX_AGE_MS)) return undefined;
    const { source, medium, campaign, clickId, referrer } = saved;
    return { source, medium, campaign, clickId, referrer };
  } catch {
    return undefined;
  }
};
