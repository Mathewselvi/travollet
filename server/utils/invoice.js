const path = require('path');
const PDFDocument = require('pdfkit');
const { getClientUrl } = require('./clientUrl');
const { formatPhone } = require('./phone');
const { bookingRef } = require('./emailTemplates');
const {
  contactOf, scheduledActivities, vehicleLabel, tripName, nights, plural, stayNameOf, mealLabel
} = require('./bookingInfo');
const {
  paymentsOf, amountPaid, balanceDue, METHOD_LABELS, IST_OFFSET_MS
} = require('./payments');

// The invoice a customer gets when the team records a payment (A4 PDF, Travollet green).
// Fonts and the logo live in server/assets, so the PDF looks the same on every server.

const ASSETS = path.join(__dirname, '..', 'assets');
const FONT_FILES = {
  regular: 'Poppins-Regular.ttf',
  medium: 'Poppins-Medium.ttf',
  semibold: 'Poppins-SemiBold.ttf',
  bold: 'Poppins-Bold.ttf'
};
const fontPath = (name) => path.join(ASSETS, 'fonts', FONT_FILES[name]);
const LOGO = path.join(ASSETS, 'invoice-logo.jpg');

const COLOR = {
  brand: '#026242',
  brandDark: '#01462F',
  ink: '#111827',
  text: '#374151',
  muted: '#6B7280',
  line: '#E5E7EB',
  dash: '#C9D2CD',
  panel: '#F7FAF8'
};
const PILL = {
  due: { label: 'ADVANCE RECEIVED · BALANCE DUE', bg: '#FEF3C7', fg: '#92400E' },
  paid: { label: 'PAID IN FULL', bg: '#DDEFE4', fg: '#026242' },
  refunded: { label: 'REFUNDED', bg: '#E5E7EB', fg: '#374151' },
  cancelled: { label: 'BOOKING CANCELLED', bg: '#FEE2E2', fg: '#991B1B' }
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 40;
const W = PAGE_W - 2 * M;
const FOOTER_Y = PAGE_H - 58;
const CONTENT_END = FOOTER_Y - 14;
const DETAIL_GAP = -1;

// ---------------------------------------------------------------------------- words & dates

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const belowHundred = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const belowThousand = (n) => [
  n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '',
  n % 100 ? belowHundred(n % 100) : ''
].filter(Boolean).join(' ');

// Indian numbering: 1,25,000 → "One Lakh Twenty Five Thousand".
const numberInWords = (n) => {
  if (n === 0) return 'Zero';
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  return [
    crore ? `${numberInWords(crore)} Crore` : '',
    lakh ? `${belowHundred(lakh)} Lakh` : '',
    thousand ? `${belowHundred(thousand)} Thousand` : '',
    rest ? belowThousand(rest) : ''
  ].filter(Boolean).join(' ');
};

const rupeesInWords = (amount) => {
  const paise = Math.round(Math.abs(Number(amount) || 0) * 100);
  const rupees = Math.floor(paise / 100);
  const cents = paise % 100;
  return `Rupees ${numberInWords(rupees)}${cents ? ` and ${belowHundred(cents)} Paise` : ''} Only`;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Trip and payment dates are calendar dates stored at UTC midnight.
const calendarDate = (date) => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
// Real moments (when the invoice was made) are shown in Indian time.
const indianDate = (moment) => calendarDate(new Date(new Date(moment).getTime() + IST_OFFSET_MS));

const amountText = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (n) => `₹${amountText(n)}`;

// ---------------------------------------------------------------------------- contents

const isStay = (booking) => Boolean(booking.stayId || booking.tourPackageId);

const tripFacts = (booking) => {
  const n = nights(booking);
  if (isStay(booking)) {
    const days = booking.tourPackageId?.duration?.days;
    return [
      ['Check-in', calendarDate(booking.checkInDate)],
      ['Check-out', calendarDate(booking.checkOutDate)],
      ['Duration', [days ? plural(days, 'day') : '', plural(n, 'night'), plural(booking.numberOfRooms || 1, 'room')].filter(Boolean).join(' · ')]
    ];
  }
  if (booking.transportationId) {
    return [
      ['From', calendarDate(booking.checkInDate)],
      ['Until', calendarDate(booking.checkOutDate)],
      ['Duration', plural(n, 'day')]
    ];
  }
  return [['Date', calendarDate(booking.checkInDate)]];
};

const dateRange = (booking) => `${calendarDate(booking.checkInDate)} to ${calendarDate(booking.checkOutDate)}`;

const transferLines = (booking) => {
  const t = booking.airportTransferDetails || {};
  const leg = (label, point, ref, time) => (point || ref || time
    ? `${label}: ${[point, ref, time ? new Date(time).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : ''].filter(Boolean).join(' · ')}`
    : '');
  return [
    (t.vehicles || []).map((v) => `${v.count} × ${v.vehicleType}`).join(', '),
    leg('Pickup', t.pickupPoint, t.arrivalFlight, t.arrivalTime),
    leg('Drop', t.dropPoint, t.departureFlight, t.departureTime)
  ].filter(Boolean);
};

// The rows of the bill: one per thing booked, with what it covers.
const invoiceItems = (booking) => {
  const pricing = booking.pricing || {};
  const n = nights(booking);
  const activities = scheduledActivities(booking);
  const stayName = stayNameOf(booking);
  const stayLine = stayName ? `${stayName}${booking.stayId.location ? `, ${booking.stayId.location}` : ''}` : '';
  const rooms = booking.numberOfRooms || 1;
  const roomLine = booking.roomTypeName ? `${rooms} × ${booking.roomTypeName}` : plural(rooms, 'room');
  const items = [];

  if (booking.tourPackageId) {
    items.push({
      title: `Tour package: ${booking.tourPackageId.title || 'Package'}`,
      details: [
        stayLine && `Stay: ${stayLine}`,
        `${plural(booking.numberOfPeople, 'traveller')} · ${plural(booking.numberOfRooms || 1, 'room')} · ${dateRange(booking)}`,
        booking.transportationId && `Transport: ${vehicleLabel(booking)}`,
        activities.length && `Includes: ${activities.map((a) => a.name).join(', ')}`
      ],
      amount: pricing.stayTotal
    });
  } else if (booking.stayId || pricing.stayTotal) {
    items.push({
      title: 'Accommodation',
      details: [stayLine, `${roomLine} × ${plural(n, 'night')} · ${dateRange(booking)}`],
      amount: pricing.stayTotal
    });
  }
  if (!booking.tourPackageId && pricing.mealsTotal) {
    items.push({
      title: `Meals: ${mealLabel(booking.mealPlan) || 'Meal plan'}`,
      details: [`${plural(booking.numberOfPeople, 'guest')} × ${plural(n, 'night')}`],
      amount: pricing.mealsTotal
    });
  }
  if (!booking.tourPackageId && (booking.transportationId || pricing.transportationTotal)) {
    items.push({
      title: 'Transport',
      details: [[vehicleLabel(booking), plural(n, 'day'), dateRange(booking)].filter(Boolean).join(' · ')],
      amount: pricing.transportationTotal
    });
  }
  if (!booking.tourPackageId && (activities.length || pricing.sightseeingTotal)) {
    items.push({
      title: `Experiences for ${plural(booking.numberOfPeople, 'traveller')}`,
      details: activities.map((a) => [a.name, a.date && calendarDate(a.date), a.time, a.private && 'private trip'].filter(Boolean).join(' · ')),
      amount: pricing.sightseeingTotal
    });
  }
  if (booking.airportPickup || pricing.airportTransfer) {
    items.push({ title: 'Pickup & drop', details: transferLines(booking), amount: pricing.airportTransfer });
  }

  const listed = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const total = Number(pricing.grandTotal) || 0;
  if (!items.length) items.push({ title: tripName(booking), details: [dateRange(booking)], amount: total });
  else if (Math.abs(total - listed) >= 0.5) items.push({ title: 'Other charges', details: [], amount: total - listed });

  return items.map((item) => ({ ...item, details: item.details.filter(Boolean) }));
};

const invoiceState = (booking) => {
  if (booking.paymentStatus === 'refunded') return 'refunded';
  if (booking.status === 'cancelled') return 'cancelled';
  return balanceDue(booking) > 0 ? 'due' : 'paid';
};

const paymentRows = (booking) => {
  const list = paymentsOf(booking);
  const settled = balanceDue(booking) <= 0;
  return list.map((p, i) => {
    let label = 'Less: Payment Received';
    if (list.length > 1 || !settled) {
      if (i === 0) label = 'Less: Advance Received';
      else if (i === list.length - 1 && settled) label = 'Less: Balance Received';
    }
    const detail = [
      calendarDate(p.paidOn),
      METHOD_LABELS[p.method],
      p.reference ? `Ref ${p.reference}` : ''
    ].filter(Boolean).join(' · ');
    return { label, detail, amount: p.amount };
  });
};

const invoiceNotes = (booking, settings) => {
  const paid = amountPaid(booking);
  const balance = balanceDue(booking);
  const state = invoiceState(booking);
  const notes = [];
  if (state === 'refunded') {
    notes.push(`${money(paid)} received for this booking was refunded${booking.refundedAt ? ` on ${indianDate(booking.refundedAt)}` : ''}.`);
  } else if (state === 'cancelled') {
    notes.push(`This booking was cancelled${booking.cancelledAt ? ` on ${indianDate(booking.cancelledAt)}` : ''}.`);
  } else if (balance > 0) {
    notes.push(`Advance of ${money(paid)} received with thanks.`);
    notes.push(isStay(booking)
      ? `Balance of ${money(balance)} is payable at check-in on ${calendarDate(booking.checkInDate)}.`
      : `Balance of ${money(balance)} is payable on or before ${calendarDate(booking.checkInDate)}.`);
  } else {
    notes.push(`Payment of ${money(paid)} received in full with thanks.`);
  }
  if (state === 'due' || state === 'paid') {
    if (isStay(booking)) notes.push('Please carry a valid photo ID for every guest at check-in.');
    const phone = settings.whatsappNumber || settings.phone;
    if (phone) notes.push(`For any changes, call or WhatsApp us on ${formatPhone(phone)}.`);
  }
  return notes;
};

// ---------------------------------------------------------------------------- drawing

const text = (doc, value, x, y, {
  font = 'regular', size = 9, color = COLOR.text, width, align = 'left', spacing = 0, lineGap = 0
} = {}) => {
  doc.font(font).fontSize(size).fillColor(color);
  doc.text(String(value), x, y, {
    width, align, characterSpacing: spacing, lineGap, lineBreak: width !== undefined
  });
  return doc.y;
};

const heightOf = (doc, value, { font = 'regular', size = 9, width, spacing = 0, lineGap = 0 } = {}) => {
  doc.font(font).fontSize(size);
  return doc.heightOfString(String(value), { width, characterSpacing: spacing, lineGap });
};

const dashedLine = (doc, x1, x2, y) => {
  doc.save().moveTo(x1, y).lineTo(x2, y).lineWidth(0.8).dash(2.5, { space: 2.5 }).strokeColor(COLOR.dash).stroke().restore();
};

const sectionLabel = (doc, label, x, y, color = COLOR.brand) => text(doc, label, x, y, { font: 'semibold', size: 7.5, color, spacing: 1.2 });

const drawHeader = (doc, settings) => {
  const top = 30;
  const logoH = 52;
  doc.image(LOGO, M, top, { height: logoH });

  const phones = [settings.phone, settings.whatsappNumber]
    .filter(Boolean)
    .map(formatPhone)
    .filter((phone, i, all) => all.indexOf(phone) === i);
  const website = (getClientUrl() || '').replace(/^https?:\/\//, '').replace(/^www\./, '');
  const lines = [
    settings.address ? String(settings.address).replace(/\s*\n\s*/g, ', ') : '',
    phones.length ? `Ph: ${phones.join(', ')}` : '',
    settings.email ? `Email: ${settings.email}` : '',
    website && !/localhost|127\.0\.0\.1/.test(website) ? website : ''
  ].filter(Boolean);

  const boxW = 250;
  let y = top + 2;
  for (const line of lines) {
    y = text(doc, line, M + W - boxW, y, { size: 8.5, color: COLOR.text, width: boxW, align: 'right' }) + 1;
  }
  const bottom = Math.max(top + logoH, y) + 12;
  doc.save().moveTo(M, bottom).lineTo(M + W, bottom).lineWidth(2.2).strokeColor(COLOR.brand).stroke().restore();
  return bottom;
};

const drawTitle = (doc, booking, top) => {
  text(doc, 'INVOICE', M, top, { font: 'bold', size: 24, color: COLOR.brand, spacing: 2 });

  const pill = PILL[invoiceState(booking)];
  const pillY = top + 40;
  const pillH = 18;
  doc.font('semibold').fontSize(7.5);
  const pillW = doc.widthOfString(pill.label, { characterSpacing: 0.8 }) + 22;
  doc.save().roundedRect(M, pillY, pillW, pillH, pillH / 2).fill(pill.bg).restore();
  text(doc, pill.label, M + 11, pillY + pillH / 2 - 7.5 * 0.72, { font: 'semibold', size: 7.5, color: pill.fg, spacing: 0.8 });

  const rows = [
    ['Invoice No.', booking.invoiceNumber || '-'],
    ['Invoice Date', indianDate(booking.invoiceDate || new Date())],
    ['Booking Ref.', `#${bookingRef(booking._id)}`]
  ];
  const labelX = M + W - 215;
  rows.forEach(([label, value], i) => {
    const y = top + 6 + i * 19;
    text(doc, label, labelX, y + 1, { size: 8.5, color: COLOR.muted });
    text(doc, value, labelX + 70, y, { font: 'semibold', size: 10, color: COLOR.ink, width: 145, align: 'right' });
  });
  return pillY + pillH;
};

// A rounded box with a small heading, a bold first line and label/value rows. With
// draw false it only measures, so two boxes side by side can share one height.
const infoBox = (doc, { x, y, w, title, headline, rows }, draw) => {
  const pad = 14;
  const labelW = 64;
  const valueW = w - pad * 2 - labelW;
  let cy = y + pad;
  if (draw) sectionLabel(doc, title, x + pad, cy);
  cy += 16;
  const headStyle = { font: 'semibold', size: 11.5, width: w - pad * 2 };
  if (draw) text(doc, headline, x + pad, cy, { ...headStyle, color: COLOR.ink });
  cy += heightOf(doc, headline, headStyle) + 4;
  for (const [label, value] of rows) {
    const valueStyle = { font: 'medium', size: 8.5, width: valueW };
    const h = Math.max(heightOf(doc, value, valueStyle), 12);
    if (draw) {
      text(doc, label, x + pad, cy, { size: 8.5, color: COLOR.muted });
      text(doc, value, x + pad + labelW, cy, { ...valueStyle, color: COLOR.ink });
    }
    cy += h + 2;
  }
  return cy - y + pad - 2;
};

const drawParties = (doc, booking, top) => {
  const contact = contactOf(booking);
  const gap = 14;
  const w = (W - gap) / 2;
  const billed = {
    x: M,
    y: top,
    w,
    title: 'BILLED TO',
    headline: contact.name,
    rows: [
      ['Phone', contact.phone ? formatPhone(contact.phone) : '-'],
      ['Email', contact.email || '-'],
      ['Travellers', plural(booking.numberOfPeople || 1, 'traveller')]
    ]
  };
  const trip = {
    x: M + w + gap,
    y: top,
    w,
    title: isStay(booking) ? 'STAY DETAILS' : 'TRIP DETAILS',
    headline: tripName(booking),
    rows: tripFacts(booking)
  };
  const h = Math.max(infoBox(doc, billed, false), infoBox(doc, trip, false));
  for (const box of [billed, trip]) {
    doc.save().roundedRect(box.x, top, w, h, 8).lineWidth(0.8).fillAndStroke(COLOR.panel, COLOR.line).restore();
    infoBox(doc, box, true);
  }
  return top + h;
};

const COL = { no: M + 14, item: M + 58, amountRight: M + W - 14, amountW: 120 };
const ITEM_W = W - 58 - 150;

const drawTableHeader = (doc, top) => {
  const h = 26;
  doc.save().roundedRect(M, top, W, h, 4).fill(COLOR.brand).restore();
  const style = { font: 'semibold', size: 8.5, color: '#FFFFFF', spacing: 0.4 };
  const y = top + h / 2 - 8.5 * 0.72;
  text(doc, 'S. No.', COL.no, y, style);
  text(doc, 'Particulars', COL.item, y, style);
  text(doc, 'Amount (₹)', COL.amountRight - COL.amountW, y, { ...style, width: COL.amountW, align: 'right' });
  return top + h;
};

const drawItems = (doc, items, top) => {
  let y = drawTableHeader(doc, top);
  items.forEach((item, i) => {
    const titleStyle = { font: 'semibold', size: 10, width: ITEM_W };
    const detailStyle = { size: 8.5, width: ITEM_W, lineGap: DETAIL_GAP };
    const details = item.details.join('\n');
    const h = 9 + heightOf(doc, item.title, titleStyle) + (details ? heightOf(doc, details, detailStyle) : 0) + 9;
    if (y + h > CONTENT_END) {
      doc.addPage();
      y = drawTableHeader(doc, M);
    }
    text(doc, String(i + 1), COL.no + 6, y + 10, { font: 'medium', size: 9.5, color: COLOR.text });
    const ty = text(doc, item.title, COL.item, y + 9, { ...titleStyle, color: COLOR.ink });
    if (details) text(doc, details, COL.item, ty, { ...detailStyle, color: COLOR.muted });
    text(doc, amountText(item.amount), COL.amountRight - COL.amountW, y + 9, {
      font: 'semibold', size: 10, color: COLOR.ink, width: COL.amountW, align: 'right'
    });
    y += h;
    doc.save().moveTo(M, y).lineTo(M + W, y).lineWidth(0.7).strokeColor(COLOR.line).stroke().restore();
  });
  return y;
};

const TOTALS_W = 236;

const totalsHeight = (booking) => 22 + 8 + paymentRows(booking).reduce((sum, row) => sum + (row.detail ? 30 : 20), 0) + 8 + 38;

const drawTotals = (doc, booking, top) => {
  const x = M + W - TOTALS_W;
  const right = { width: TOTALS_W - 12, align: 'right' };
  let y = top;
  text(doc, 'Total', x + 12, y + 2, { size: 10, color: COLOR.text });
  text(doc, money(booking.pricing?.grandTotal), x, y, { font: 'semibold', size: 11, color: COLOR.ink, ...right });
  y += 22;
  dashedLine(doc, x, x + TOTALS_W, y);
  y += 8;
  for (const row of paymentRows(booking)) {
    text(doc, row.label, x + 12, y + 1, { size: 9.5, color: COLOR.text });
    text(doc, `– ${money(row.amount)}`, x, y, { font: 'semibold', size: 10, color: COLOR.brand, ...right });
    if (row.detail) text(doc, row.detail, x + 12, y + 15, { size: 7.5, color: COLOR.muted });
    y += row.detail ? 30 : 20;
  }
  dashedLine(doc, x, x + TOTALS_W, y);
  y += 8;

  const state = invoiceState(booking);
  const [label, value] = {
    refunded: ['Amount Refunded', amountPaid(booking)],
    cancelled: ['Amount Received', amountPaid(booking)]
  }[state] || ['Balance Due', balanceDue(booking)];
  const boxH = 38;
  doc.save().roundedRect(x, y, TOTALS_W, boxH, 6).fill(COLOR.brandDark).restore();
  text(doc, label, x + 14, y + boxH / 2 - 10 * 0.72, { font: 'semibold', size: 10, color: '#FFFFFF', spacing: 0.3 });
  text(doc, money(value), x, y + boxH / 2 - 13 * 0.74, { font: 'bold', size: 13, color: '#FFFFFF', width: TOTALS_W - 14, align: 'right' });
  return y + boxH;
};

const drawWords = (doc, booking, top) => {
  const w = W - TOTALS_W - 28;
  const state = invoiceState(booking);
  const blocks = [['Amount in words:', rupeesInWords(booking.pricing?.grandTotal)]];
  if (state === 'due') blocks.push(['Balance payable:', rupeesInWords(balanceDue(booking))]);
  if (state === 'refunded') blocks.push(['Amount refunded:', rupeesInWords(amountPaid(booking))]);
  let y = top + 2;
  for (const [label, words] of blocks) {
    y = text(doc, label, M, y, { size: 8.5, color: COLOR.muted, width: w });
    y = text(doc, words, M, y, { font: 'semibold', size: 9.5, color: COLOR.ink, width: w }) + 8;
  }
  return y;
};

const drawNotes = (doc, notes, top) => {
  const w = W - 210;
  const style = { size: 8.5, width: w - 26, lineGap: DETAIL_GAP };
  sectionLabel(doc, 'NOTES', M + 14, top);
  let y = top + 17;
  for (const note of notes) {
    text(doc, '•', M + 14, y, { size: 8.5, color: COLOR.brand });
    y = text(doc, note, M + 26, y, { ...style, color: COLOR.text }) + 2;
  }
  doc.save().rect(M, top, 3, y - top).fill(COLOR.brand).restore();
  return y;
};

const notesHeight = (doc, notes) => 17 + notes.reduce((sum, note) => sum + heightOf(doc, note, { size: 8.5, width: W - 236, lineGap: DETAIL_GAP }) + 2, 0);

const drawSignature = (doc, settings, top) => {
  const w = 180;
  const x = M + W - w;
  const name = String(settings.businessName || 'Travollet').toUpperCase();
  text(doc, `For ${name}`, x, top, { font: 'semibold', size: 9.5, color: COLOR.ink, width: w, align: 'center' });
  const lineY = top + 52;
  doc.save().moveTo(x + 20, lineY).lineTo(x + w - 20, lineY).lineWidth(0.8).strokeColor('#9CA3AF').stroke().restore();
  text(doc, 'Authorised Signatory', x, lineY + 5, { size: 8, color: COLOR.muted, width: w, align: 'center' });
  return lineY + 20;
};

const drawFooter = (doc, settings) => {
  doc.save().moveTo(M, FOOTER_Y).lineTo(M + W, FOOTER_Y).lineWidth(0.7).strokeColor(COLOR.line).stroke().restore();
  text(doc, 'Thank You. Visit Again!', M, FOOTER_Y + 9, { font: 'semibold', size: 11, color: COLOR.brand, width: W, align: 'center' });
  const website = (getClientUrl() || '').replace(/^https?:\/\//, '');
  const small = ['This is a computer-generated invoice.', website && !/localhost|127\.0\.0\.1/.test(website) ? website : '', settings.email || '']
    .filter(Boolean).join('  ·  ');
  text(doc, small, M, FOOTER_Y + 28, { size: 7.5, color: COLOR.muted, width: W, align: 'center' });
};

// Builds the invoice for a booking (loaded with loadBooking) and resolves to a PDF Buffer.
const invoicePdf = (booking, settings = {}) => new Promise((resolve, reject) => {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    font: fontPath('regular'),
    info: {
      Title: `Invoice ${booking.invoiceNumber || ''}`.trim(),
      Author: settings.businessName || 'Travollet',
      Subject: `Booking #${bookingRef(booking._id)}`
    }
  });
  for (const name of Object.keys(FONT_FILES)) doc.registerFont(name, fontPath(name));

  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  doc.on('error', reject);

  try {
    let y = drawHeader(doc, settings);
    y = drawTitle(doc, booking, y + 18);
    y = drawParties(doc, booking, y + 18);
    y = drawItems(doc, invoiceItems(booking), y + 18);

    if (y + 16 + totalsHeight(booking) > CONTENT_END) {
      doc.addPage();
      y = M - 16;
    }
    const wordsEnd = drawWords(doc, booking, y + 16);
    const totalsEnd = drawTotals(doc, booking, y + 16);
    y = Math.max(wordsEnd, totalsEnd) + 20;

    const notes = invoiceNotes(booking, settings);
    if (y + Math.max(notesHeight(doc, notes), 72) > CONTENT_END) {
      doc.addPage();
      y = M;
    }
    drawNotes(doc, notes, y);
    drawSignature(doc, settings, y);
    drawFooter(doc, settings);
    doc.end();
  } catch (error) {
    reject(error);
  }
});

module.exports = { invoicePdf, rupeesInWords, invoiceItems, invoiceState };
