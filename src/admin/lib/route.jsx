import { useEffect, useState } from 'react';

const routeChange = 'admin-route-change';

/** Addresses from before the admin panel had plain paths, such as `/#/faqs/general`, still open the same screen. */
if (window.location.hash.startsWith('#/')) window.history.replaceState(null, '', window.location.hash.slice(1));

const currentRoute = () => decodeURIComponent(window.location.pathname).replace(/^\/+|\/+$/g, '') || 'dashboard';

/** Opens an admin screen without reloading the panel. @param {string} path such as `/faqs/general` */
export function navigate(path) {
  window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(routeChange));
}

/**
 * The admin page named in the address, such as `staff` for `/staff`, with any detail after it, such as
 * `faqs/general` for `/faqs/general`.
 */
export function useRoute() {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const update = () => setRoute(currentRoute());
    window.addEventListener('popstate', update);
    window.addEventListener(routeChange, update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener(routeChange, update);
    };
  }, []);
  return route;
}

/** A link to an admin screen; opening it in a new tab or window still works as for any link. */
export function Link({ href, onClick, ...props }) {
  /** @param {React.MouseEvent<HTMLAnchorElement>} event */
  function open(event) {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href);
  }
  return <a href={href} onClick={open} {...props} />;
}
