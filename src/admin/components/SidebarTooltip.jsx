import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Icon labels for the compact rail. The controls already have accessible names. */
export function SidebarTooltip({ sidebar }) {
  const tooltip = useRef(null);
  const [position, setPosition] = useState(null);

  useEffect(() => {
    const rail = sidebar.current;
    let hovered = null;
    let focused = null;
    let closeTimer;

    function triggerAt(node) {
      const trigger = node instanceof Element ? node.closest('[data-sidebar-tooltip]') : null;
      return trigger && rail.contains(trigger) ? trigger : null;
    }

    function place() {
      const trigger = hovered ?? focused;
      const railBounds = rail.getBoundingClientRect();
      if (!trigger || !railBounds.width) {
        setPosition(null);
        return;
      }
      const bounds = trigger.getBoundingClientRect();
      setPosition({
        label: trigger.dataset.sidebarTooltip,
        left: railBounds.right,
        top: Math.max(24, Math.min(window.innerHeight - 24, bounds.top + bounds.height / 2)),
      });
    }

    function clear() {
      window.clearTimeout(closeTimer);
      hovered = focused = null;
      setPosition(null);
    }

    function pointerOver(event) {
      if (event.pointerType === 'touch') return;
      const trigger = triggerAt(event.target);
      if (trigger) {
        if (triggerAt(event.relatedTarget) === trigger) return;
        window.clearTimeout(closeTimer);
        hovered = trigger;
        place();
      } else if (tooltip.current?.contains(event.target)) {
        window.clearTimeout(closeTimer);
      }
    }

    function pointerOut(event) {
      const trigger = triggerAt(event.target);
      if (event.pointerType === 'touch' || (trigger && triggerAt(event.relatedTarget) === trigger)) return;
      if (trigger || (tooltip.current?.contains(event.target) && !tooltip.current.contains(event.relatedTarget))) {
        window.clearTimeout(closeTimer);
        closeTimer = window.setTimeout(() => {
          hovered = null;
          place();
        }, 160);
      }
    }

    function focusIn(event) {
      const trigger = triggerAt(event.target);
      if (trigger?.matches(':focus-visible')) {
        focused = trigger;
        place();
      }
    }

    function focusOut(event) {
      if (focused !== triggerAt(event.target)) return;
      focused = null;
      place();
    }

    function dismissOnEscape(event) {
      if (event.key === 'Escape') clear();
    }

    function onScroll() {
      window.clearTimeout(closeTimer);
      hovered = null;
      place();
    }

    const resize = new ResizeObserver(place);
    resize.observe(rail);
    document.addEventListener('pointerover', pointerOver);
    document.addEventListener('pointerout', pointerOut);
    rail.addEventListener('focusin', focusIn);
    rail.addEventListener('focusout', focusOut);
    rail.addEventListener('scroll', onScroll, true);
    rail.addEventListener('click', clear);
    document.addEventListener('keydown', dismissOnEscape);
    window.addEventListener('resize', clear);
    return () => {
      resize.disconnect();
      window.clearTimeout(closeTimer);
      document.removeEventListener('pointerover', pointerOver);
      document.removeEventListener('pointerout', pointerOut);
      rail.removeEventListener('focusin', focusIn);
      rail.removeEventListener('focusout', focusOut);
      rail.removeEventListener('scroll', onScroll, true);
      rail.removeEventListener('click', clear);
      document.removeEventListener('keydown', dismissOnEscape);
      window.removeEventListener('resize', clear);
    };
  }, [sidebar]);

  return position && createPortal(
    <div ref={tooltip} aria-hidden="true" className="fixed z-40 -translate-y-1/2 pl-2"
      style={{ left: position.left, top: position.top }}>
      <span className="block max-w-56 rounded bg-ink px-3 py-1.5 text-sm font-semibold text-panel shadow-md">{position.label}</span>
    </div>,
    document.body,
  );
}
