// Stays are grouped by what a night costs, worked out from their own price (the cheapest room,
// or the full property's price), so nobody has to choose a group by hand. The ids stay
// basic / premium / luxury so old links (/category/basic) and saved photos keep working; guests
// see them as Budget, Comfort and Luxury. The website has the same limits in
// client/src/utils/budgets.js.
const BUDGETS = [
  { id: 'basic', name: 'Budget', below: 3000 },
  { id: 'premium', name: 'Comfort', from: 3000, below: 7000 },
  { id: 'luxury', name: 'Luxury', from: 7000 }
];
const BUDGET_IDS = BUDGETS.map((b) => b.id);

const budgetOf = (pricePerNight) => {
  const price = Number(pricePerNight) || 0;
  return (BUDGETS.find((b) => (b.from === undefined || price >= b.from) && (b.below === undefined || price < b.below)) || BUDGETS[0]).id;
};

// The database filter for the stays of one group.
const budgetFilter = (id) => {
  const band = BUDGETS.find((b) => b.id === id);
  if (!band) return {};
  const range = {};
  if (band.from !== undefined) range.$gte = band.from;
  if (band.below !== undefined) range.$lt = band.below;
  return { pricePerNight: range };
};

module.exports = { BUDGETS, BUDGET_IDS, budgetOf, budgetFilter };
