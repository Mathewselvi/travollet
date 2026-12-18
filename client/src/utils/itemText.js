// "Pool, Taxi (paid, shared)" → ["Pool", "Taxi (paid, shared)"]: a comma inside brackets stays.
export const splitCommas = (text) => String(text || '').split(/,(?![^()]*\))/).map((item) => item.trim()).filter(Boolean);

// Some older items stored lists as one comma-separated string; show them as separate items (and
// put back together the ones that were split inside brackets).
export const cleanList = (items) => splitCommas((Array.isArray(items) ? items : []).filter((item) => typeof item === 'string').join(', '));

const SHORT_TEXT = 140;

// The line under the name on a stay's or experience's page, and what is left for its "About"
// section: a short description is the line itself, a longer one starts with its first sentence.
export const splitIntro = (description, fallback) => {
  const text = String(description || '').trim();
  if (text && text.length <= SHORT_TEXT && !text.includes('\n')) return { line: text.charAt(0).toUpperCase() + text.slice(1), about: '' };
  const first = text.match(/^[^.!?\n]{20,140}[.!?](?=\s)/);
  return { line: first ? first[0] : fallback, about: text };
};
