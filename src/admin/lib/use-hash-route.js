import { useEffect, useState } from 'react';

const currentRoute = () => window.location.hash.replace(/^#\/?/, '') || 'dashboard';

/**
 * The admin page named in the address after `#/`, such as `staff` for `#/staff`, with any detail after it, such as
 * `faqs/general` for `#/faqs/general`.
 */
export function useHashRoute() {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const update = () => setRoute(currentRoute());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}
