// Phone numbers are stored as +<country code><number>, e.g. +919847012345.
// A plain 10-digit number is treated as Indian (+91).
const normalisePhone = (value) => {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  let digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  digits = digits.replace(/^0+/, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
};

// wa.me wants digits only.
const whatsappDigits = (phone) => {
  const normalised = normalisePhone(phone);
  return normalised ? normalised.slice(1) : null;
};

module.exports = { normalisePhone, whatsappDigits };
