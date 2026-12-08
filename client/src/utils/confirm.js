// A styled replacement for window.confirm, shown by <ConfirmHost />.
//   if (await confirmDialog({ title: 'Cancel booking?', message: '…', confirmText: 'Cancel booking', danger: true })) { … }
// With `input: { type: 'date', label, defaultValue, min, max }` it resolves to the entered value (or null).
let listener = null;

export const confirmDialog = (options) => new Promise((resolve) => {
  const request = typeof options === 'string' ? { message: options } : options;
  if (!listener) {
    resolve(request.input ? null : false);
    return;
  }
  listener({ ...request, resolve });
});

export const registerConfirmHost = (fn) => {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
};
