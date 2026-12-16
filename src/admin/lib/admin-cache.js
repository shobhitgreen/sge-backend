import { QueryClient } from '@tanstack/react-query';

export const adminCache = new QueryClient({
  defaultOptions: { queries: {
    staleTime: 30_000, gcTime: 30 * 60_000, retry: false,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  } },
});

export function adminQueryKey(path) {
  const [pathname, search] = path.split('?');
  const params = new URLSearchParams(search);
  if (params.get('q') === '') params.delete('q');
  if (params.get('page') === '1') params.delete('page');
  params.sort();
  return ['admin', pathname, params.toString()];
}

export function adminPolicy(path) {
  const [, name] = adminQueryKey(path);
  if (['/admin/auth/me', '/admin/blog/categories', '/admin/faqs/places', '/admin/staff', '/admin/settings'].includes(name)) return 20 * 60_000;
  return name === '/admin/dashboard' ? 60_000 : 30_000;
}

function related(path, body) {
  const parts = path.split('/').filter(Boolean);
  const area = '/admin/' + parts[1];
  const record = parts[2] ? area + '/' + parts[2] : null;
  if (area === '/admin/auth' || area === '/admin/settings') return [area];
  if (area === '/admin/orders') {
    if (parts[3] === 'notes') return [record];
    const keys = [area, record];
    if (parts[3] === 'status') {
      keys.push('/admin/dashboard');
      if (body?.status === 'cancelled') keys.push('/admin/products');
    }
    return keys;
  }
  if (area === '/admin/enquiries') return parts[3] === 'notes' ? [record] : [area, record, '/admin/dashboard'];
  if (area === '/admin/customers') return [area, record];
  if (area === '/admin/blog') {
    if (parts[2] === 'comments') return parts[4] === 'replies' ? [area + '/comments'] : [area + '/comments', '/admin/dashboard'];
    if (parts[2] === 'categories') return [area + '/categories', area + '/posts'];
    return [area + '/posts', '/admin/seo'];
  }
  if (area === '/admin/products') {
    if (parts[2] === 'reviews') return [area + '/reviews'];
    return parts[3] === 'pack-sizes' ? [area] : [area, '/admin/faqs/places', '/admin/seo'];
  }
  if (area === '/admin/faqs') return record ? [record] : [area + '/places'];
  if (area === '/admin/projects') return [area, '/admin/faqs/places', '/admin/seo'];
  if (area === '/admin/images') return [area];
  return [area];
}

/** Home's live totals, board and activity feed that a write in this area can change. */
function dashboardFeeds(path) {
  const area = '/admin/' + path.split('/').filter(Boolean)[1];
  if (['/admin/auth', '/admin/settings', '/admin/images', '/admin/staff'].includes(area)) return [];
  return [
    '/admin/dashboard/overview',
    ...(['/admin/orders', '/admin/enquiries', '/admin/customers', '/admin/blog', '/admin/products'].includes(area) ? ['/admin/dashboard/activity'] : []),
    ...(area === '/admin/orders' ? ['/admin/dashboard/board'] : []),
  ];
}

export function invalidateAdminWrite(path, body) {
  const affected = new Set([...related(path, body), ...dashboardFeeds(path)]);
  return adminCache.invalidateQueries({ predicate: ({ queryKey }) => affected.has(queryKey[1]) });
}

export function setAdminData(path, update) {
  return adminCache.setQueryData(adminQueryKey(path), update);
}

export function matchingAdminData(path) {
  return adminCache.getQueriesData({ queryKey: ['admin', path] }).flatMap(([, data]) => data ? [data] : []);
}

export function updateDashboardCount(id, delta) {
  const key = adminQueryKey('/admin/dashboard');
  const updatedAt = adminCache.getQueryState(key)?.dataUpdatedAt;
  adminCache.setQueryData(key, (data) => {
    if (data?.counts[id] == null) return data;
    const { [id]: prior, ...rest } = data.counts;
    return { ...data, counts: delta == null ? rest : { ...rest, [id]: Math.max(0, prior + delta) } };
  }, { updatedAt });
  if (delta == null) void adminCache.invalidateQueries({ queryKey: key, refetchType: 'none' });
}

