// The AI step of "Find my stay": from a shortlist that our own rules already made (free on the
// dates, fits the group, near the budget), an AI picks the best three for what the guest asked
// and writes one short reason for each. It never sees guest names, phones or emails, private
// stay details (address, exact position, owner), or our buying prices: only what is shown on the
// website anyway.
//
// Settings (server environment):
//   AI_PROVIDER      gemini (default when GEMINI_API_KEY is set) | claude | off
//   GEMINI_API_KEY   from Google AI Studio
//   ANTHROPIC_API_KEY from the Claude Console
//   AI_MODEL         optional, to change the model
// Without a key, or if the AI is slow or answers badly, the caller uses plain reasons instead.

const { BUDGETS } = require('./budgets');

const budgetName = (id) => (BUDGETS.find((b) => b.id === id) || {}).name || 'stay';

const DEFAULT_MODELS = { gemini: 'gemini-3.5-flash-lite', claude: 'claude-haiku-5-5' };
const TIMEOUT_MS = 9000;
const MAX_REASON = 200;

const providerSetting = () => {
  const wanted = String(process.env.AI_PROVIDER || '').trim().toLowerCase();
  if (wanted === 'off' || wanted === 'none') return null;
  const gemini = String(process.env.GEMINI_API_KEY || '').trim();
  const claude = String(process.env.ANTHROPIC_API_KEY || '').trim();
  if ((wanted === 'claude' || wanted === 'anthropic') && claude) return { name: 'claude', key: claude };
  if (wanted === 'gemini' && gemini) return { name: 'gemini', key: gemini };
  if (!wanted || !['claude', 'anthropic', 'gemini'].includes(wanted)) {
    if (gemini) return { name: 'gemini', key: gemini };
    if (claude) return { name: 'claude', key: claude };
  }
  return null;
};

const aiEnabled = () => Boolean(providerSetting());

const clip = (text, length) => {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
};

const INSTRUCTIONS = `You are the stay expert for Travollet, a Munnar (Kerala) travel company.
A guest told us their budget per night, group size, dates and what matters to them. Our system has
already checked that every stay below is free on their dates and fits their group, and worked out
the price for their group per night.

Pick the best stays for this guest from the list (at most the number asked), best first, and for
each write ONE short, warm reason (max 25 words) speaking to the guest as "you".

Rules:
- Use only facts given in the list. Never invent amenities, views, distances or prices.
- Prefer stays within budget; pick an over-budget stay only if it clearly matches much better, and say it is a little over.
- Mention the 1–2 things that matter most to this guest (their wishes, group, budget).
- Plain, friendly English. No emojis, no exclamation marks, no stay names in the reason.
- Reply with JSON only: {"picks":[{"id":"S1","reason":"..."}]}`;

// The list the AI sees: labels S1, S2… instead of real ids, so an answer can only point at
// stays we offered.
const promptFor = ({ wishes, guests, nights, dated, shortlist, labels, count }) => {
  const lines = shortlist.map((entry, index) => {
    const s = entry.item;
    const facts = [
      `${s.propertyType || 'stay'}, ${budgetName(s.category)} budget`,
      s.area || s.location ? `area: ${clip(s.area || s.location, 60)}` : '',
      `${entry.overBy ? `₹${entry.nightly} per night for the group (₹${entry.overBy} over budget)` : `₹${entry.nightly} per night for the group`}`,
      `${s.roomsNeeded || 1} room(s)`,
      s.view ? `view: ${clip(s.view, 60)}` : '',
      s.amenities?.length ? `amenities: ${clip(s.amenities.slice(0, 14).join(', '), 220)}` : '',
      s.distanceKm ? `${s.distanceKm} km from Munnar town` : '',
      s.reviewCount ? `rated ${s.rating}/5 by ${s.reviewCount} guests` : '',
      entry.matches.length ? `matches: ${labels(entry.matches).join(', ')}` : '',
      entry.misses.length ? `does not match: ${labels(entry.misses).join(', ')}` : '',
      s.description ? `about: ${clip(s.description, 260)}` : '',
      s.teamNote ? `our team: ${clip(s.teamNote, 160)}` : ''
    ].filter(Boolean);
    return `S${index + 1}: ${facts.join(' | ')}`;
  });
  const wants = wishes.preferences.length ? labels(wishes.preferences).join(', ') : 'nothing special';
  return [
    `Guest: budget ₹${wishes.budget} per night, ${guests} ${guests === 1 ? 'person' : 'people'}, ${dated ? `${nights} night(s)` : 'dates not chosen yet'}, wants: ${wants}.`,
    `Pick up to ${count}.`,
    '',
    ...lines
  ].join('\n');
};

const withTimeout = async (url, options) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const askGemini = async (key, model, prompt, system = INSTRUCTIONS, maxTokens = 2048) => {
  const res = await withTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: maxTokens }
    })
  });
  if (!res.ok) throw new Error(`Gemini answered ${res.status}`);
  const data = await res.json();
  return (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || '').join('');
};

const askClaude = async (key, model, prompt, system = INSTRUCTIONS, maxTokens = 800) => {
  const res = await withTimeout('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature: 0.4,
      system,
      messages: [{ role: 'user', content: prompt }]
    })
  });
  if (!res.ok) throw new Error(`Claude answered ${res.status}`);
  const data = await res.json();
  return (data.content || []).filter((part) => part.type === 'text').map((part) => part.text).join('');
};

// The AI's answer, checked: only labels we gave, each once, with a sensible reason.
const readPicks = (text, size, count) => {
  const raw = String(text || '').replace(/^```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < start) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  const seen = new Set();
  const picks = [];
  for (const pick of Array.isArray(parsed.picks) ? parsed.picks : []) {
    const match = /^S(\d{1,2})$/i.exec(String(pick?.id || '').trim());
    const index = match ? Number(match[1]) - 1 : -1;
    const reason = clip(String(pick?.reason || '').replace(/[<>]/g, ''), MAX_REASON);
    if (index < 0 || index >= size || seen.has(index) || reason.length < 8) continue;
    seen.add(index);
    picks.push({ index, reason });
    if (picks.length === count) break;
  }
  return picks;
};

// [{ index, reason }] into the shortlist, or null when the AI is off or did not answer well.
const aiPicks = async (input) => {
  const provider = providerSetting();
  if (!provider || !input.shortlist.length) return null;
  const model = String(process.env.AI_MODEL || '').trim() || DEFAULT_MODELS[provider.name];
  try {
    const prompt = promptFor(input);
    const text = provider.name === 'claude'
      ? await askClaude(provider.key, model, prompt)
      : await askGemini(provider.key, model, prompt);
    const picks = readPicks(text, input.shortlist.length, input.count);
    if (!picks.length) {
      console.warn('[FIND MY STAY] The AI answer could not be used; plain reasons shown.');
      return null;
    }
    return { picks, provider: provider.name };
  } catch (error) {
    console.warn('[FIND MY STAY] AI unavailable, plain reasons shown:', error.name === 'AbortError' ? 'timed out' : error.message);
    return null;
  }
};

// Any other short AI job (the virtual guide): the raw text answer, or null when the AI is off,
// slow or failing. The caller checks the answer itself.
const askAi = async ({ system, prompt, maxTokens = 1500, label = 'AI' }) => {
  const provider = providerSetting();
  if (!provider) return null;
  const model = String(process.env.AI_MODEL || '').trim() || DEFAULT_MODELS[provider.name];
  try {
    return provider.name === 'claude'
      ? await askClaude(provider.key, model, prompt, system, maxTokens)
      : await askGemini(provider.key, model, prompt, system, maxTokens);
  } catch (error) {
    console.warn(`[${label}] AI unavailable:`, error.name === 'AbortError' ? 'timed out' : error.message);
    return null;
  }
};

module.exports = { aiPicks, aiEnabled, askAi, readPicks, promptFor, DEFAULT_MODELS };
