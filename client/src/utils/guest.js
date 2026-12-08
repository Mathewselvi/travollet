import { isValidPhone, PHONE_HINT } from './contact';

// Contact details from visitors who send a booking request without an account.
export const EMPTY_GUEST = { name: '', phone: '', email: '' };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// What is wrong with the guest's details, or '' when they are fine.
export const guestProblem = (guest) => {
  if (!guest.name.trim()) return 'Please enter your name.';
  if (!isValidPhone(guest.phone)) return `Please enter your phone or WhatsApp number: ${PHONE_HINT}.`;
  if (guest.email.trim() && !EMAIL_PATTERN.test(guest.email.trim())) return 'That email address does not look right.';
  return '';
};

export const guestPayload = (guest) => ({
  name: guest.name.trim(),
  phone: guest.phone.trim(),
  email: guest.email.trim() || undefined
});
