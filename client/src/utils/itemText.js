// Some older items stored lists as one comma-separated string; show them as separate items.
export const cleanList = (items) => (Array.isArray(items) ? items : [])
  .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
  .map((item) => item.trim())
  .filter(Boolean);

const SHORT_TEXT = 140;

// The line under the name on a stay's or experience's page, and what is left for its "About"
// section: a short description is the line itself, a longer one starts with its first sentence.
export const splitIntro = (description, fallback) => {
  const text = String(description || '').trim();
  if (text && text.length <= SHORT_TEXT && !text.includes('\n')) return { line: text.charAt(0).toUpperCase() + text.slice(1), about: '' };
  const first = text.match(/^[^.!?\n]{20,140}[.!?](?=\s)/);
  return { line: first ? first[0] : fallback, about: text };
};
