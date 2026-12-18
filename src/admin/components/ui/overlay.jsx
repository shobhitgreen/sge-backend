import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from './button.jsx';

export function Modal({ title, onClose, children, drawer = false, wide = false, initialFocus, className = '' }) {
  const dialog = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    initialFocus?.current?.focus();
    return () => {
      element.close();
      previous?.focus();
    };
  }, [initialFocus]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className={`${drawer ? 'admin-dialog admin-drawer' : 'admin-dialog'} ${className}`.trim()}
      data-wide={wide || undefined}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 id={titleId} className="text-lg font-bold">{title}</h2>
          <Button type="button" variant="ghost" size="icon" aria-label={`Close ${title}`} onClick={onClose}><X size={18} aria-hidden="true" /></Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Drawer(props) {
  return <Modal {...props} drawer />;
}

export function ConfirmDialog({ title, children, onClose, onConfirm, confirmLabel = 'Confirm', danger = false }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="grid gap-4 p-4 text-sm">
        <div>{children}</div>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="button" variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  );
}
