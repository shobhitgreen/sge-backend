import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { cn } from '@/lib/utils';

const CloseMenu = createContext(() => {});

/** The enabled items of a menu, for arrow-key movement. @param {HTMLElement} menu */
const itemsOf = (menu) => /** @type {HTMLButtonElement[]} */ ([...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')]);

/**
 * A "More actions" button that opens a short menu of `MenuItem`s. Arrow keys, Home and End move between items;
 * Escape, Tab or a click elsewhere closes it.
 * @param {{ label: string, children: import('react').ReactNode, triggerContent?: import('react').ReactNode }} props `label` names the menu, such as "More actions for Meerut".
 */
export function ActionMenu({ label, children, triggerContent }) {
  const [open, setOpen] = useState(false);
  const container = useRef(/** @type {HTMLDivElement | null} */ (null));
  const trigger = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const menu = useRef(/** @type {HTMLDivElement | null} */ (null));
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const popup = menu.current;
    const anchor = trigger.current;
    if (!popup || !anchor) return undefined;
    popup.showPopover();
    function place() {
      const { right, top, bottom } = anchor.getBoundingClientRect();
      popup.style.left = Math.max(8, right - popup.offsetWidth) + 'px';
      popup.style.top = Math.max(8, bottom + popup.offsetHeight + 4 < window.innerHeight ? bottom + 4 : top - popup.offsetHeight - 4) + 'px';
    }
    place();
    itemsOf(popup)[0]?.focus();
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
    trigger.current?.focus();
  }

  /** @param {import('react').KeyboardEvent} event */
  function moveFocus(event) {
    if (!menu.current) return;
    const items = itemsOf(menu.current);
    const at = items.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (next !== undefined && items.length > 0) {
      event.preventDefault();
      items[(next + items.length) % items.length].focus();
    }
  }

  return (
    <div ref={container} className="relative">
      <Button
        ref={trigger}
        variant={triggerContent ? 'primary' : 'secondary'}
        size={triggerContent ? 'sm' : 'icon'}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        {triggerContent ?? <Ellipsis className="size-5" aria-hidden="true" />}
      </Button>
      {open && (
        <CloseMenu value={close}>
          <div
            ref={menu}
            id={menuId}
            role="menu"
            popover="manual"
            aria-label={label}
            onKeyDown={moveFocus}
            className="fixed inset-auto m-0 grid max-h-[80dvh] w-56 overflow-auto rounded-md border border-border-strong bg-panel py-1 text-ink shadow-[0_6px_20px_rgb(34_41_43/0.18)]"
          >
            {children}
          </div>
        </CloseMenu>
      )}
    </div>
  );
}

/**
 * One action in an `ActionMenu`. The menu closes after the action unless `keepOpen` is set, which suits actions
 * people repeat, such as moving an item several places.
 * @param {{ icon?: import('react').ComponentType<{ className?: string }>, danger?: boolean, keepOpen?: boolean, disabled?: boolean, onSelect: () => void, children: import('react').ReactNode }} props
 */
export function MenuItem({ icon: Icon, danger = false, keepOpen = false, disabled = false, onSelect, children }) {
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={() => {
        if (!keepOpen) close();
        onSelect();
      }}
      className={cn(
        'flex min-h-10 items-center gap-2.5 px-3 text-left text-sm font-medium hover:bg-background focus-visible:bg-background focus-visible:outline-offset-[-3px] disabled:opacity-40',
        danger ? 'text-signal' : 'text-ink',
      )}
    >
      {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** A thin rule between groups of menu items. */
export function MenuSeparator() {
  return <div role="separator" className="my-1 border-t border-border" />;
}
