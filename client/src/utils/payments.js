// Payments the team records (UPI, cash, bank transfer). Same rules as server/utils/payments.js.

export const PAYMENT_METHODS = [
  ['upi', 'UPI'],
  ['cash', 'Cash'],
  ['bank', 'Bank transfer'],
  ['card', 'Card'],
  ['other', 'Other']
];
const METHOD_LABELS = Object.fromEntries(PAYMENT_METHODS);
export const methodLabel = (method) => METHOD_LABELS[method] || '';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Payments of a booking, oldest first. Bookings marked paid before payments were itemised
// count as one payment of the whole total.
export const paymentsOf = (booking) => {
  const list = booking?.payments || [];
  if (list.length) return [...list].sort((a, b) => new Date(a.paidOn) - new Date(b.paidOn) || new Date(a.recordedAt) - new Date(b.recordedAt));
  if (['paid', 'refunded'].includes(booking?.paymentStatus)) {
    return [{ amount: booking.pricing?.grandTotal || 0, paidOn: booking.paidAt || booking.updatedAt, earlier: true }];
  }
  return [];
};

export const amountPaid = (booking) => round2(paymentsOf(booking).reduce((sum, p) => sum + (Number(p.amount) || 0), 0));

export const balanceDue = (booking) => (booking?.paymentStatus === 'refunded'
  ? 0
  : Math.max(0, round2((booking?.pricing?.grandTotal || 0) - amountPaid(booking))));

// 'none' | 'advance' | 'paid' | 'refunded'
export const paymentState = (booking) => {
  if (booking?.paymentStatus === 'refunded') return 'refunded';
  const paid = amountPaid(booking);
  if (paid <= 0) return 'none';
  return balanceDue(booking) > 0 ? 'advance' : 'paid';
};

export const hasInvoice = (booking) => amountPaid(booking) > 0;

// Saves a downloaded file (an invoice PDF) under `filename`.
export const saveFile = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

export const invoiceFileName = (booking) => `Travollet-Invoice-${String(booking?.invoiceNumber || booking?._id || 'booking').replace(/[^\w-]+/g, '-')}.pdf`;

// Downloads an invoice with `request` (an API call made with responseType 'blob'). Errors
// come back as a Blob, so their message is read out before it is thrown again.
export const downloadInvoice = async (request, booking) => {
  try {
    const { data } = await request();
    saveFile(data, invoiceFileName(booking));
  } catch (error) {
    const body = error.response?.data;
    if (body instanceof Blob) {
      let message = '';
      try {
        message = JSON.parse(await body.text()).message;
      } catch {
        // not JSON
      }
      throw new Error(message || 'Could not download the invoice. Please try again.');
    }
    throw error;
  }
};
