import { useEffect, useState } from 'react';

const routeChange = 'admin-route-change';

/** Addresses from before the admin panel had plain paths, such as `/#/faqs/general`, still open the same screen. */
if (window.location.hash.startsWith('#/')) window.history.replaceState(null, '', window.location.hash.slice(1));

const currentRoute = () => window.location.pathname + window.location.search;
const positionKey = 'sgeAdminPosition';
let position = window.history.state?.[positionKey] ?? 0;
let address = currentRoute();
let restoring = false;
let routeGuard;
window.history.replaceState({ ...window.history.state, [positionKey]: position }, '', address);

export function guardAdminNavigation(guard) {
  routeGuard = guard;
  return () => { if (routeGuard === guard) routeGuard = undefined; };
}

export function canLeaveAdmin() {
  return routeGuard?.() !== false;
}

export function adminHref(path = '/') {
  if (path === '/' || path === '/dashboard') return '/admin';
  if (/^\/admin(?:\/|\?|$)|^\/admin-ui(?:\?|$)/.test(path)) return path;
  return '/admin' + path.replace(/^\/blog(?=[/?]|$)/, '/blogs');
}

export function readRoute(address) {
  const { pathname, searchParams } = new URL(address, window.location.origin);
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'admin') parts.shift();
  const [name = 'dashboard', ...segments] = parts;
  try {
    return { page: name === 'blogs' ? 'blog' : name, detail: segments.map(decodeURIComponent).join('/'), searchParams };
  } catch {
    return { page: 'not-found', detail: '', searchParams };
  }
}

export function queryHref(path, filters) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null));
  return adminHref(path) + (params.size ? '?' + params : '');
}

export function listFilters(searchParams) {
  return {
    q: (searchParams.get('q') ?? '').slice(0, 254),
    page: Math.max(1, Number.parseInt(searchParams.get('page'), 10) || 1),
  };
}

/** Opens an admin screen without reloading the panel. @param {string} path such as `/faqs/general` */
export function navigate(path) {
  const href = adminHref(path);
  if (href === address || !canLeaveAdmin()) return;
  position += 1;
  address = href;
  window.history.pushState({ [positionKey]: position }, '', href);
  window.dispatchEvent(new Event(routeChange));
}

window.addEventListener('popstate', () => {
  if (restoring) {
    restoring = false;
    return;
  }
  const next = window.history.state?.[positionKey];
  if (currentRoute() !== address && !canLeaveAdmin()) {
    if (Number.isInteger(next) && next !== position) {
      restoring = true;
      window.history.go(position - next);
    } else {
      window.history.replaceState({ [positionKey]: position }, '', address);
    }
    return;
  }
  position = Number.isInteger(next) ? next : position;
  address = currentRoute();
  window.dispatchEvent(new Event(routeChange));
});

/**
 * The admin page named in the address, such as `staff` for `/staff`, with any detail after it, such as
 * `faqs/general` for `/faqs/general`.
 */
export function useRoute() {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const update = () => setRoute(currentRoute());
    window.addEventListener(routeChange, update);
    return () => {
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
  return <a href={adminHref(href)} onClick={open} {...props} />;
}
