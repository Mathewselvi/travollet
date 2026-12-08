const Package = require('../models/Package');
const Counter = require('../models/Counter');
const { DAY_MS, dayNumber, dayToDate } = require('./availability');
const { BookingInputError } = require('./pricing');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const METHOD_LABELS = { upi: 'UPI', cash: 'Cash', bank: 'Bank transfer', card: 'Card', other: 'Other' };

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Today's date in India, as a day number like trip dates (UTC-midnight days).
const indianDay = (now = new Date()) => dayNumber(new Date(new Date(now).getTime() + IST_OFFSET_MS));

// Payments of a booking, oldest first. Bookings marked paid before payments were itemised
// count as one payment of the whole total.
const paymentsOf = (booking) => {
  const list = booking?.payments || [];
  if (list.length) {
    return [...list].sort((a, b) => new Date(a.paidOn) - new Date(b.paidOn) || new Date(a.recordedAt) - new Date(b.recordedAt));
  }
  if (['paid', 'refunded'].includes(booking?.paymentStatus)) {
    return [{ amount: booking.pricing?.grandTotal || 0, paidOn: booking.paidAt || booking.updatedAt, earlier: true }];
  }
  return [];
};

const amountPaid = (booking) => round2(paymentsOf(booking).reduce((sum, p) => sum + (Number(p.amount) || 0), 0));

const balanceDue = (booking) => (booking?.paymentStatus === 'refunded'
  ? 0
  : Math.max(0, round2((booking?.pricing?.grandTotal || 0) - amountPaid(booking))));

// The day the money came in: 'YYYY-MM-DD', today in India when left empty. Not in the future.
const parsePaidOn = (value, now = new Date()) => {
  const today = indianDay(now);
  if (value === undefined || value === null || value === '') return dayToDate(today);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim().slice(0, 10));
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
  if (!date || Number.isNaN(date.getTime()) || date.getUTCDate() !== Number(match[3])) {
    throw new BookingInputError('Choose the date the money came in.');
  }
  const day = dayNumber(date);
  if (day > today) throw new BookingInputError('The payment date cannot be in the future.');
  if (day < today - 3 * 365) throw new BookingInputError('That payment date is too far back.');
  return dayToDate(day);
};

// Amount in rupees, up to two decimals.
const parseAmount = (value) => {
  const amount = round2(value);
  if (!Number.isFinite(Number(value)) || amount <= 0 || amount > 10000000) {
    throw new BookingInputError('Enter the amount received, for example 1500.');
  }
  return amount;
};

// Indian financial year (April to March) of a moment, in Indian time: '26-27'.
const financialYear = (date = new Date()) => {
  const india = new Date(new Date(date).getTime() + IST_OFFSET_MS);
  const start = india.getUTCMonth() >= 3 ? india.getUTCFullYear() : india.getUTCFullYear() - 1;
  const two = (year) => String(year % 100).padStart(2, '0');
  return `${two(start)}-${two(start + 1)}`;
};

const nextInvoiceNumber = async (date = new Date()) => {
  const year = financialYear(date);
  const counter = await Counter.findOneAndUpdate(
    { _id: `invoice-${year}` },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return `TRV/${year}/${String(counter.seq).padStart(3, '0')}`;
};

// Gives the booking its invoice number the first time it needs one, and sets it on the
// document passed in. Safe to call twice: a booking never gets two numbers.
const ensureInvoiceNumber = async (booking) => {
  if (booking.invoiceNumber) return booking;
  const now = new Date();
  const number = await nextInvoiceNumber(now);
  const updated = await Package.findOneAndUpdate(
    { _id: booking._id, invoiceNumber: { $exists: false } },
    { $set: { invoiceNumber: number, invoiceDate: now } },
    { returnDocument: 'after', projection: { invoiceNumber: 1, invoiceDate: 1 } }
  );
  const saved = updated || await Package.findById(booking._id).select('invoiceNumber invoiceDate').lean();
  booking.invoiceNumber = saved?.invoiceNumber;
  booking.invoiceDate = saved?.invoiceDate;
  return booking;
};

const invoiceFileName = (booking) => `Travollet-Invoice-${String(booking.invoiceNumber || 'draft').replace(/[^\w-]+/g, '-')}.pdf`;

module.exports = {
  IST_OFFSET_MS,
  DAY_MS,
  METHOD_LABELS,
  round2,
  indianDay,
  paymentsOf,
  amountPaid,
  balanceDue,
  parsePaidOn,
  parseAmount,
  financialYear,
  nextInvoiceNumber,
  ensureInvoiceNumber,
  invoiceFileName
};
