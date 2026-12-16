import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

type ToastType = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const toastStyles: Record<ToastType, { wrap: string; icon: string }> = {
  success: { wrap: 'border-success/30 bg-success-container text-on-success-container', icon: 'check_circle' },
  error: { wrap: 'border-error/30 bg-error-container text-on-error-container', icon: 'error' },
  warning: { wrap: 'border-warning/30 bg-warning-container text-on-warning-container', icon: 'warning' },
  info: { wrap: 'border-primary/20 bg-surface-container-lowest text-on-surface', icon: 'info' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    const id = Date.now() + Math.random();

    setToasts((current) => [...current, { id, type, message }]);

    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 4500);
  }, []);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
        {toasts.map((toast) => {
          const style = toastStyles[toast.type];

          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-2 rounded border p-3 text-body-sm shadow-panel ${style.wrap}`}
            >
              <Icon name={style.icon} className="mt-0.5 shrink-0 text-[1.15rem]" />
              <p className="flex-1">{toast.message}</p>
              <button
                type="button"
                aria-label="Tutup notifikasi"
                className="opacity-70 hover:opacity-100"
                onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
              >
                <Icon name="close" className="text-[1rem]" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast harus digunakan di dalam ToastProvider');
  }

  return context;
}
