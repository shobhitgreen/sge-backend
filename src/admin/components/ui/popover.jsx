import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.jsx';
import { cn } from '@/lib/utils';

const ClosePopover = createContext(() => {});

/** Closes the surrounding `Popover` and returns focus to its button. */
export const usePopoverClose = () => useContext(ClosePopover);

/**
 * A button that opens a small non-modal panel below it, such as a filter form. Escape or a click elsewhere closes it.
 * @param {{ label: string, trigger: import('react').ReactNode, active?: boolean, className?: string, children: import('react').ReactNode }} props
 *   `label` names the panel; `trigger` is the button's visible content.
 */
export function Popover({ label, trigger, active = false, className, children }) {
  const [open, setOpen] = useState(false);
  const container = useRef(/** @type {HTMLDivElement | null} */ (null));
  const button = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const panel = useRef(/** @type {HTMLDivElement | null} */ (null));
  const panelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const popup = panel.current;
    const anchor = button.current;
    if (!popup || !anchor) return undefined;
    popup.showPopover();
    function place() {
      const { right, top, bottom } = anchor.getBoundingClientRect();
      popup.style.left = Math.max(8, Math.min(window.innerWidth - popup.offsetWidth - 8, right - popup.offsetWidth)) + 'px';
      popup.style.top = Math.max(8, bottom + popup.offsetHeight + 6 < window.innerHeight ? bottom + 6 : top - popup.offsetHeight - 6) + 'px';
    }
    place();
    popup.querySelector('input, select, button')?.focus();
    /** @param {PointerEvent} event */
    const closeOutside = (event) => {
      if (!container.current?.contains(/** @type {Node} */ (event.target))) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      popup.hidePopover();
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  return <div ref={container} className="relative">
    <Button ref={button} type="button" size="sm" aria-expanded={open} aria-controls={open ? panelId : undefined}
      className={cn(active && 'border-cylinder')} onClick={() => setOpen((current) => !current)}>
      {trigger}
    </Button>
    {open && <ClosePopover value={close}>
      <div ref={panel} id={panelId} role="dialog" aria-label={label} popover="manual"
        onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } }}
        className={cn('fixed inset-auto m-0 max-h-[80dvh] w-72 overflow-auto rounded-md border border-border-strong bg-panel p-3 text-ink shadow-[0_6px_20px_rgb(34_41_43/0.18)]', className)}>
        {children}
      </div>
    </ClosePopover>}
  </div>;
}
