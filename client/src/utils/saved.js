import { useSyncExternalStore } from 'react';

// Stays, experiences and bikes a visitor hearts, kept in this browser only (no account needed), so
// they can compare them later or share the list with their group.
const KEY = 'travollet:saved';
const EVENT = 'travollet:saved';
const EMPTY = '[]';

const readRaw = () => {
  try {
    return localStorage.getItem(KEY) || EMPTY;
  } catch {
    return EMPTY;
  }
};

const parse = (raw) => {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

let cachedRaw = null;
let cachedList = [];
const snapshot = () => {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedList = parse(raw);
  }
  return cachedList;
};

const subscribe = (onChange) => {
  const onStorage = (event) => {
    if (!event.key || event.key === KEY) onChange();
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
};

const keyOf = (type, id) => `${type}:${id}`;

export const toggleSaved = (type, item) => {
  const list = snapshot();
  const key = keyOf(type, item._id);
  const exists = list.some((entry) => keyOf(entry.type, entry.id) === key);
  const next = exists
    ? list.filter((entry) => keyOf(entry.type, entry.id) !== key)
    : [...list, { type, id: item._id, name: item.name }].slice(-50);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private mode: nothing to keep
  }
  window.dispatchEvent(new Event(EVENT));
  return !exists;
};

// Every saved entry: [{ type: 'stay' | 'activity' | 'transport', id, name }].
export const useSavedList = () => useSyncExternalStore(subscribe, snapshot, () => []);

export const useIsSaved = (type, id) => useSavedList().some((entry) => entry.type === type && entry.id === id);
