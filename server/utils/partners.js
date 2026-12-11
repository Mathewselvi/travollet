// Two partners can be behind a booking: the stay's owner and the rental agency its vehicles come
// from. Each gets its own request, answer and payout, kept in these fields of the booking.
const PARTS = {
  stay: { ref: 'stayId', cost: 'stayCost', askedAt: 'ownerAskedAt', reply: 'ownerReply', payout: 'ownerPayout' },
  vehicle: { ref: 'transportationId', cost: 'vehicleCost', askedAt: 'vehicleAskedAt', reply: 'vehicleReply', payout: 'vehiclePayout' }
};
const KINDS = Object.keys(PARTS);

// The private fields above, for Package queries.
const PARTNER_FIELDS = KINDS.flatMap((kind) => ['cost', 'askedAt', 'reply', 'payout'].map((field) => `+${PARTS[kind][field]}`)).join(' ');

// 'vehicle' or 'stay' (the default) from a request.
const partKind = (value) => (value === 'vehicle' ? 'vehicle' : 'stay');

module.exports = { PARTS, KINDS, PARTNER_FIELDS, partKind };
