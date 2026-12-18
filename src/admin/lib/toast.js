const eventName = 'sge-admin-toast';

/**
 * Shows brief global feedback after an admin action.
 * @param {{ title: string, description?: string, tone?: 'success' | 'warning' | 'error' }} toast
 */
export function showToast({ title, description = '', tone = 'success' }) {
  window.dispatchEvent(new CustomEvent(eventName, {
    detail: { id: crypto.randomUUID(), title, description, tone },
  }));
}

/** @param {(event: CustomEvent) => void} listener */
export function onToast(listener) {
  window.addEventListener(eventName, listener);
  return () => window.removeEventListener(eventName, listener);
}
