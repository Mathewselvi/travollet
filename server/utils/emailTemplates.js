const { whatsappDigits } = require('./phone');

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// Trip dates are calendar dates stored at UTC midnight.
const formatDate = (date) => new Date(date).toLocaleDateString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
});

// Pickup/drop times are real moments; show them in Indian time.
const formatDateTime = (date) => new Date(date).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'
});

const formatMoney = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

// Same short reference the customer sees on the website.
const bookingRef = (id) => String(id).slice(-8).toUpperCase();

const whatsappLink = (phone, text) => {
  const digits = whatsappDigits(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

// A simple, readable layout that works in Gmail and on phones.
const emailLayout = ({ title, body, settings = {} }) => {
  const name = escapeHtml(settings.businessName || 'Travollet');
  const contact = [
    settings.phone ? `Phone: ${escapeHtml(settings.phone)}` : '',
    settings.whatsappNumber && whatsappLink(settings.whatsappNumber)
      ? `<a href="${whatsappLink(settings.whatsappNumber)}">WhatsApp us</a>`
      : '',
    settings.email ? `<a href="mailto:${escapeHtml(settings.email)}">${escapeHtml(settings.email)}</a>` : ''
  ].filter(Boolean).join(' · ');

  return `<!doctype html><html><body style="margin:0;background:#f4f4f2;font-family:Arial,Helvetica,sans-serif;color:#111">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#000;color:#fff;padding:18px 24px;border-radius:12px 12px 0 0;font-size:18px;font-weight:bold;letter-spacing:.5px">${name}</div>
    <div style="background:#fff;padding:24px;border-radius:0 0 12px 12px;line-height:1.55;font-size:15px">
      <h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>
      ${body}
    </div>
    ${contact ? `<p style="font-size:13px;color:#555;text-align:center;margin:16px 0 0">${contact}</p>` : ''}
  </div></body></html>`;
};

module.exports = {
  escapeHtml,
  formatDate,
  formatDateTime,
  formatMoney,
  bookingRef,
  whatsappLink,
  emailLayout
};
