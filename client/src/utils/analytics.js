// Meta Pixel and Google Analytics 4 tracking.
// Both load only when their env IDs are set; nothing loads if neither is configured.
// Never send names, phone numbers or emails to either tool.

const PIXEL_ID = import.meta.env.VITE_META_PIXEL_ID;
const GA4_ID = import.meta.env.VITE_GA4_ID;

// ---- Meta Pixel ----

let pixelReady = false;

const initPixel = () => {
  if (!PIXEL_ID || pixelReady) return;
  pixelReady = true;
  !function(f,b,e,v,n,t,s){
    if(f.fbq) return; n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
    if(!f._fbq) f._fbq=n; n.push=n; n.loaded=!0; n.version='2.0';
    n.queue=[]; t=b.createElement(e); t.async=!0;
    t.src=v; s=b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t,s)
  }(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
  window.fbq('init', PIXEL_ID);
};

const fbq = (...args) => {
  if (!PIXEL_ID) return;
  if (!pixelReady) initPixel();
  if (window.fbq) window.fbq(...args);
};

// ---- Google Analytics 4 ----

let ga4Ready = false;

const initGA4 = () => {
  if (!GA4_ID || ga4Ready) return;
  ga4Ready = true;
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA4_ID}`;
  document.head.appendChild(script);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', GA4_ID, { send_page_view: false });
};

const gtag = (...args) => {
  if (!GA4_ID) return;
  if (!ga4Ready) initGA4();
  if (window.gtag) window.gtag(...args);
};

// ---- Public API ----

// Call on every route change (the SPA never reloads the page).
export const trackPageView = (path) => {
  fbq('track', 'PageView');
  gtag('event', 'page_view', { page_path: path });
};

// Stay, experience, vehicle or package detail page opened.
export const trackViewContent = ({ id, name, category, price }) => {
  const safe = { content_ids: [id], content_type: 'product', content_category: category };
  if (price != null) safe.value = price;
  safe.currency = 'INR';
  fbq('track', 'ViewContent', safe);
  const gaParams = { item_id: id, item_name: name, item_category: category, currency: 'INR' };
  if (price != null) gaParams.value = price;
  gtag('event', 'view_item', { items: [gaParams] });
};

// "Find my stay" form or date search submitted.
export const trackSearch = ({ searchType, query }) => {
  fbq('track', 'Search', { search_string: searchType });
  gtag('event', 'search', { search_term: query || searchType });
};

// Booking request or planner request sent successfully, or contact form sent.
export const trackLead = ({ type, value }) => {
  const params = { currency: 'INR', lead_type: type };
  if (value != null) params.value = value;
  fbq('track', 'Lead', params);
  gtag('event', 'generate_lead', { currency: 'INR', value: value || 0 });
};

// WhatsApp or phone link tapped.
export const trackContact = ({ method }) => {
  fbq('track', 'Contact', { contact_method: method });
  gtag('event', 'contact', { method });
};

// Every WhatsApp or phone link on the site counts as an enquiry, wherever it is
// (stay pages, footer, floating button, chat, booking pages), without each page wiring it up.
export const contactMethodOf = (href) => {
  const link = String(href || '').trim().toLowerCase();
  // Only links that open a chat with a number; "share on WhatsApp" links (no number) are not enquiries.
  if (/^(https?:\/\/)?wa\.me\/\+?\d/.test(link)) return 'whatsapp';
  if (/^(https?:\/\/)?(api|web)\.whatsapp\.com\/send\/?\?(.*&)?phone=\+?\d/.test(link)) return 'whatsapp';
  if (/^whatsapp:\/\/send\?(.*&)?phone=\+?\d/.test(link)) return 'whatsapp';
  if (link.startsWith('tel:')) return 'phone';
  return null;
};

const watchContactTaps = () => {
  if (typeof document === 'undefined' || window.__travolletContactWatch) return;
  window.__travolletContactWatch = true;
  document.addEventListener('click', (event) => {
    const link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link || link.closest('[data-no-track]')) return;
    if (window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/owner')) return;
    const method = contactMethodOf(link.getAttribute('href'));
    if (method) trackContact({ method });
  }, true);
};

// Initialise both tools on first import (if IDs are set).
if (PIXEL_ID) initPixel();
if (GA4_ID) initGA4();
if (PIXEL_ID || GA4_ID) watchContactTaps();
