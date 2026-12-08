import { useEffect, useRef, useState } from 'react';
import { registerConfirmHost } from '../../utils/confirm';

// Renders confirmDialog(...) requests as an accessible modal.
const ConfirmHost = () => {
  const [request, setRequest] = useState(null);
  const [value, setValue] = useState('');
  const confirmRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => registerConfirmHost((next) => {
    setValue(next.input?.defaultValue || '');
    setRequest(next);
  }), []);

  const close = (result) => {
    if (!request) return;
    request.resolve(result);
    setRequest(null);
  };

  useEffect(() => {
    if (!request) return undefined;
    (inputRef.current || confirmRef.current)?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        request.resolve(request.input ? null : false);
        setRequest(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request]);

  if (!request) return null;

  const submit = (event) => {
    event.preventDefault();
    if (request.input) {
      if (!value) return;
      close(value);
    } else {
      close(true);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-black/50 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && close(request.input ? null : false)} data-lenis-prevent>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
        <h2 id="confirm-title" className="text-lg font-bold text-black mb-2">{request.title || 'Are you sure?'}</h2>
        {request.message && <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{request.message}</p>}
        {request.input && (
          <label className="block mt-4">
            <span className="label">{request.input.label}</span>
            <input
              ref={inputRef}
              type={request.input.type || 'text'}
              value={value}
              min={request.input.min}
              max={request.input.max}
              onChange={(e) => setValue(e.target.value)}
              className="input"
              required
            />
          </label>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-6">
          <button type="button" onClick={() => close(request.input ? null : false)} className="btn-secondary">
            {request.cancelText || 'Go back'}
          </button>
          <button ref={confirmRef} type="submit" className={request.danger ? 'btn-danger' : 'btn-primary'}>
            {request.confirmText || 'Confirm'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default ConfirmHost;
