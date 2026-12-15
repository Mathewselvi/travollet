import { formatMoney } from './format';

// Stays are grouped by what a night costs, from their own price, so nobody picks a group by hand.
// The ids stay basic / premium / luxury so old links (/category/basic) keep working; guests see
// Budget, Comfort and Luxury. The server has the same limits in server/utils/budgets.js.
export const BUDGETS = [
  { id: 'basic', name: 'Budget', below: 3000 },
  { id: 'premium', name: 'Comfort', from: 3000, below: 7000 },
  { id: 'luxury', name: 'Luxury', from: 7000 }
];
export const BUDGET_IDS = BUDGETS.map((b) => b.id);

export const budgetOf = (pricePerNight) => {
  const price = Number(pricePerNight) || 0;
  return (BUDGETS.find((b) => (b.from === undefined || price >= b.from) && (b.below === undefined || price < b.below)) || BUDGETS[0]).id;
};

export const budgetName = (id) => BUDGETS.find((b) => b.id === id)?.name || '';

// "Under ₹3,000 a night", "₹3,000 – ₹6,999 a night", "₹7,000+ a night".
export const budgetRange = (id) => {
  const band = BUDGETS.find((b) => b.id === id);
  if (!band) return '';
  if (band.from === undefined) return `Under ${formatMoney(band.below)} a night`;
  if (band.below === undefined) return `${formatMoney(band.from)}+ a night`;
  return `${formatMoney(band.from)} – ${formatMoney(band.below - 1)} a night`;
};
