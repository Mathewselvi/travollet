// Phone numbers: a plain 10-digit number is Indian (+91). Mirrors server/utils/phone.js.
export const normalisePhone = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  digits = digits.replace(/^0+/, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
};

export const isValidPhone = (value) => Boolean(normalisePhone(value));

export const PHONE_HINT = '10-digit mobile number, or include the country code (e.g. +44…) if outside India';

// https://wa.me link that opens WhatsApp with an optional pre-filled message.
export const whatsappLink = (number, text) => {
  const phone = normalisePhone(number);
  if (!phone) return null;
  return `https://wa.me/${phone.slice(1)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

export const telLink = (number) => {
  const phone = normalisePhone(number);
  return phone ? `tel:${phone}` : null;
};

// "+91 98470 12345" for display.
export const formatPhone = (number) => {
  const phone = normalisePhone(number);
  if (!phone) return number || '';
  if (phone.startsWith('+91') && phone.length === 13) return `+91 ${phone.slice(3, 8)} ${phone.slice(8)}`;
  return phone;
};
