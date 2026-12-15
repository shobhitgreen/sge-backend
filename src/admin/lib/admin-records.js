import { useEffect, useState } from 'react';
import { adminCache, adminQueryKey } from './admin-cache.js';
import { useAdminQueries, useAdminQuery } from './admin-query.js';
import { canEdit, canView } from './areas.js';

export const pageLabels = {
  defaults: 'Site-wide defaults', home: 'Home', about: 'About', products: 'Products', projects: 'Projects',
  gallery: 'Gallery', learn: 'Learn', contact: 'Contact', faq: 'FAQ',
};

const catalog = [
  { id: 'blog', label: 'Blogs', path: '/admin/blog/posts', collection: 'posts', href: '/admin/blogs' },
  { id: 'products', label: 'Products', path: '/admin/products', collection: 'products', href: '/admin/products' },
  { id: 'projects', label: 'Projects', path: '/admin/projects', collection: 'projects', href: '/admin/projects' },
  { id: 'pages', label: 'Pages', permission: 'seo', path: '/admin/seo', collection: 'pages', href: '/admin/pages',
    identify: (page) => [page.key, pageLabels[page.key] ?? page.key, page.path] },
];

const sales = [
  { id: 'orders', label: 'Orders', path: '/admin/orders', collection: 'orders', href: '/admin/orders',
    identify: (order) => [order.orderNumber, order.orderNumber, order.customer?.name] },
  { id: 'customers', label: 'Customers', path: '/admin/customers', collection: 'customers', href: '/admin/customers',
    identify: (customer) => [customer.id, customer.name, customer.email] },
];

const allowed = (staff, sources) => sources.filter((source) => canView(staff, source.permission ?? source.id));

function itemsFor(source, data) {
  const items = data?.[source.collection] ?? [];
  return source.id === 'pages' ? items.filter(({ key }) => key !== 'defaults') : items;
}

export const isWaitingToPublish = ({ status }) => status === 'draft' || status === 'changed';

const queues = [
  { id: 'placedOrders', area: 'orders', title: 'New orders', href: '/admin/orders?status=placed' },
  { id: 'unreadEnquiries', area: 'enquiries', title: 'Unread enquiries', href: '/admin/enquiries?status=Unread' },
  { id: 'pendingComments', area: 'blog', title: 'Pending blog comments', href: '/admin/blogs/comments/pending', edit: true },
];

export function useAdminNotices(staff, home) {
  const visible = queues.filter(({ area, edit }) => edit ? canEdit(staff, area) : canView(staff, area));
  const dashboard = useAdminQuery('/admin/dashboard', 'Home work queues', { enabled: home && visible.length > 0 });
  const sources = allowed(staff, catalog);
  const publishing = useAdminQueries(sources.map(({ path }) => path), 'Publishing badges', 60_000);
  useEffect(() => {
    if (!home) void adminCache.cancelQueries({ queryKey: adminQueryKey('/admin/dashboard') });
  }, [home]);

  const counts = dashboard.data?.counts;
  return {
    pending: dashboard.isFetching || publishing.some((query) => query.isFetching),
    queueError: home && Boolean(dashboard.error),
    publishingError: publishing.some((query) => Boolean(query.error)),
    needsHome: !home && visible.length > 0 && (visible.some(({ id }) => counts?.[id] == null)
      || adminCache.getQueryState(adminQueryKey('/admin/dashboard'))?.isInvalidated),
    updatedAt: dashboard.dataUpdatedAt,
    queues: visible.map((queue) => ({ ...queue, count: counts?.[queue.id] })),
    publishing: sources.flatMap((source, index) => publishing[index].data ? [{
      id: source.id, area: source.id, title: source.label + ' waiting to publish', href: source.href,
      count: itemsFor(source, publishing[index].data).filter(isWaitingToPublish).length,
    }] : []),
    refresh() {
      if (home && visible.length) void dashboard.refetch();
      publishing.forEach((query) => { void query.refetch(); });
    },
  };
}

function records(source, items) {
  return items.map((item) => {
    const [id, title, subtitle] = source.identify?.(item) ?? [item.id, item.draft.title ?? item.draft.name];
    return { title, subtitle, group: source.label, href: source.href + '/' + encodeURIComponent(id) };
  });
}

export function useAdminSearch(staff, query) {
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 220);
    return () => clearTimeout(timer);
  }, [query]);

  const sources = allowed(staff, catalog);
  const local = useAdminQueries(sources.map(({ path }) => path), 'Command palette catalogue');
  const remoteSources = query && debounced === query ? allowed(staff, sales) : [];
  const remote = useAdminQueries(remoteSources.map(({ path }) => path + '?' + new URLSearchParams({ q: debounced })), 'Command palette order/customer search');
  const matches = (record) => [record.title, record.subtitle].some((value) => value?.toLowerCase().includes(query.toLowerCase()));
  return {
    results: query ? [
      ...sources.flatMap((source, index) => records(source, itemsFor(source, local[index].data))).filter(matches).slice(0, 18),
      ...remoteSources.flatMap((source, index) => records(source, itemsFor(source, remote[index].data).slice(0, 6))),
    ] : [],
    pending: Boolean(query && (debounced !== query || [...local, ...remote].some((result) => result.isPending))),
    partial: [...local, ...remote].some((result) => result.isError),
  };
}
