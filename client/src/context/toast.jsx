import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle, WarningCircle, X } from '@phosphor-icons/react';

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const dismiss = (id) => setItems((list) => list.filter((t) => t.id !== id));
  const notify = useCallback((message, tone = 'success') => {
    const id = crypto.randomUUID();
    setItems((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(() => dismiss(id), 6000);
  }, []);

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div aria-live="polite" className="fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} role="status" className="rounded-panel border border-line-strong bg-surface flex items-start gap-3 px-3 py-2.5">
            {t.tone === 'error' ? (
              <WarningCircle size={20} className="text-danger shrink-0" />
            ) : (
              <CheckCircle size={20} className="text-success shrink-0" />
            )}
            <p className="m-0 flex-1 text-sm">{t.message}</p>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="cursor-pointer">
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
