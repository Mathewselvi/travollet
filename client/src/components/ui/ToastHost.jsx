import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { subscribeToasts } from '../../utils/toast';

const STYLES = {
  success: 'bg-black text-white',
  error: 'bg-red-600 text-white',
  info: 'bg-white text-black border border-gray-200'
};

const ToastHost = () => {
  const [items, setItems] = useState([]);

  useEffect(() => subscribeToasts((item) => {
    setItems((current) => [...current.slice(-3), item]);
    if (item.duration > 0) {
      setTimeout(() => setItems((current) => current.filter((t) => t.id !== item.id)), item.duration);
    }
  }), []);

  const dismiss = (id) => setItems((current) => current.filter((t) => t.id !== id));

  return (
    <div
      className="fixed inset-x-0 z-[100] flex flex-col items-center gap-2 px-4 pointer-events-none"
      style={{ bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
      aria-live="polite"
      role="status"
    >
      {items.map((item) => (
        <div key={item.id} className={`pointer-events-auto max-w-md w-full shadow-xl rounded-xl px-4 py-3 flex items-start gap-3 text-sm ${STYLES[item.type]}`}>
          <p className="flex-1 leading-snug">{item.message}</p>
          {item.action && (
            item.action.to
              ? <Link to={item.action.to} onClick={() => dismiss(item.id)} className="font-bold underline whitespace-nowrap">{item.action.label}</Link>
              : <button type="button" onClick={() => { item.action.onClick?.(); dismiss(item.id); }} className="font-bold underline whitespace-nowrap">{item.action.label}</button>
          )}
          <button type="button" onClick={() => dismiss(item.id)} aria-label="Close" className="opacity-70 hover:opacity-100 leading-none text-lg">×</button>
        </div>
      ))}
    </div>
  );
};

export default ToastHost;
