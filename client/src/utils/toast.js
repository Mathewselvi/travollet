// Small notifications ("Saved", "Something went wrong") shown by <ToastHost />.
// Usable from anywhere, including outside React components:
//   toast.success('Saved'); toast.error(err); toast('Plain message');
let listeners = [];
let nextId = 1;

const emit = (item) => listeners.forEach((listener) => listener(item));

// Accepts a string, an Error, or an axios error and finds the best message to show.
export const messageFrom = (value, fallback = 'Something went wrong. Please try again.') => {
  if (!value) return fallback;
  if (typeof value === 'string') return value;
  return value.response?.data?.message || value.message || fallback;
};

const show = (type, value, options = {}) => {
  const item = {
    id: nextId++,
    type,
    message: type === 'error' ? messageFrom(value) : messageFrom(value, ''),
    action: options.action,
    duration: options.duration ?? (type === 'error' ? 6000 : 4000)
  };
  emit(item);
  return item.id;
};

export const toast = (value, options) => show('info', value, options);
toast.success = (value, options) => show('success', value, options);
toast.error = (value, options) => show('error', value, options);
toast.info = (value, options) => show('info', value, options);

export const subscribeToasts = (listener) => {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
};
