import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { Button } from './button.jsx';
import { onToast } from '@/lib/toast.js';

const icons = { success: CheckCircle2, warning: Info, error: AlertTriangle };
const iconStyles = {
  success: 'bg-cylinder-wash text-cylinder',
  warning: 'bg-ochre-wash text-ochre-ink',
  error: 'bg-signal-wash text-signal',
};

function ToastItem({ toast, remove }) {
  useEffect(() => {
    const timer = window.setTimeout(() => remove(toast.id), toast.tone === 'error' ? 8000 : 6000);
    return () => window.clearTimeout(timer);
  }, [remove, toast.id, toast.tone]);
  const Icon = icons[toast.tone];
  return <section role={toast.tone === 'error' ? 'alert' : 'status'} aria-atomic="true"
    className="admin-toast grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-md border border-border bg-panel p-3 text-ink shadow-lg">
    <span className={`grid size-8 place-items-center rounded-md ${iconStyles[toast.tone]}`}><Icon size={18} aria-hidden="true" /></span>
    <div className="min-w-0 pt-0.5">
      <h2 className="break-words text-sm font-bold">{toast.title}</h2>
      {toast.description && <p className="mt-0.5 break-words text-xs leading-relaxed text-muted">{toast.description}</p>}
    </div>
    <Button type="button" variant="ghost" size="icon" className="-mr-1 -mt-1 size-8 min-h-8" aria-label="Dismiss notification" onClick={() => remove(toast.id)}>
      <X size={16} aria-hidden="true" />
    </Button>
  </section>;
}

export function ToastViewport() {
  const [toasts, setToasts] = useState([]);
  useEffect(() => onToast((event) => {
    setToasts((current) => [...current.slice(-3), event.detail]);
  }), []);
  const remove = useCallback((id) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  return <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[100] grid justify-items-end gap-2 sm:left-auto sm:right-4 sm:w-[24rem]"
    aria-label="Notifications">
    {toasts.map((toast) => <div key={toast.id} className="pointer-events-auto w-full">
      <ToastItem toast={toast} remove={remove} />
    </div>)}
  </div>;
}
