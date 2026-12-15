import { createElement, lazy, Suspense, useEffect, useState } from 'react';
import { AdminLayout, PageHeader } from '@/components/AdminLayout.jsx';
import { EmptyState, Skeleton } from '@/components/ui/admin-primitives.jsx';
import { Button } from '@/components/ui/button.jsx';
import { api } from '@/lib/api';
import { adminCache } from '@/lib/admin-cache.js';
import { useAdminNotices } from '@/lib/admin-records.js';
import { canEdit } from '@/lib/areas';
import { destinations, mayOpen } from '@/lib/navigation.js';
import { Link, readRoute, useRoute } from '@/lib/route.jsx';
import { BlogPage } from '@/pages/BlogPage.jsx';
import { CustomersPage } from '@/pages/CustomersPage.jsx';
import { Dashboard } from '@/pages/Dashboard.jsx';
import { EnquiriesPage } from '@/pages/EnquiriesPage.jsx';
import { FaqsPage } from '@/pages/FaqsPage.jsx';
import { GalleryPage } from '@/pages/GalleryPage.jsx';
import { ImagesPage } from '@/pages/ImagesPage.jsx';
import { LoginPage } from '@/pages/LoginPage.jsx';
import { OrdersPage } from '@/pages/OrdersPage.jsx';
import { ProductsPage } from '@/pages/ProductsPage.jsx';
import { ProjectsPage } from '@/pages/ProjectsPage.jsx';
import { RouteState } from '@/pages/RouteState.jsx';
import { SettingsPage } from '@/pages/SettingsPage.jsx';
import { SeoPage } from '@/pages/SeoPage.jsx';
import { StaffPage } from '@/pages/StaffPage.jsx';
import { TeamPage } from '@/pages/TeamPage.jsx';

const AdminUI = import.meta.env.DEV ? lazy(() => import('@/pages/AdminUI.jsx')) : null;
const screens = {
  dashboard: Dashboard, blog: BlogPage, customers: CustomersPage, enquiries: EnquiriesPage, orders: OrdersPage,
  products: ProductsPage, projects: ProjectsPage, gallery: GalleryPage, team: TeamPage, faqs: FaqsPage,
  seo: SeoPage, pages: SeoPage, images: ImagesPage, staff: StaffPage, settings: SettingsPage,
  roles: RolesPage, activity: ActivityPage,
};
const detailPages = new Set(['blog', 'products', 'projects', 'orders', 'customers', 'faqs', 'pages', 'enquiries']);

export function App() {
  const address = useRoute();
  if (AdminUI && address.split('?')[0] === '/admin-ui') {
    return <Suspense fallback={<Skeleton />}><AdminUI /></Suspense>;
  }
  return <AuthenticatedAdmin address={address} />;
}

function AuthenticatedAdmin({ address }) {
  const [session, setSession] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    api('/admin/auth/me', { caller: 'Staff session' })
      .then(({ staff }) => { if (active) setSession({ status: 'signed-in', staff }); })
      .catch((error) => {
        if (active) setSession({ status: error.status === 401 ? 'signed-out' : 'unavailable' });
      });
    return () => { active = false; };
  }, [attempt]);

  if (session.status === 'loading') return <p className="grid min-h-dvh place-items-center text-muted" role="status">Loading…</p>;
  if (session.status === 'signed-out') return <LoginPage onSignedIn={(staff) => setSession({ status: 'signed-in', staff })} />;
  if (session.status === 'unavailable') return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-md">
        <EmptyState title="Could not check your session" description="Check your connection and try again to open the admin.">
          <Button type="button" onClick={() => { setSession({ status: 'loading' }); setAttempt((value) => value + 1); }}>Try again</Button>
        </EmptyState>
      </div>
    </main>
  );

  return <SignedInAdmin staff={session.staff} address={address} onSignedOut={() => {
    adminCache.clear();
    setSession({ status: 'signed-out' });
  }} />;
}

function SignedInAdmin({ staff, address, onSignedOut }) {
  const { page, detail, searchParams } = readRoute(address);
  const destination = Object.hasOwn(destinations, page) ? destinations[page] : null;
  const validDetail = !detail || (detailPages.has(page) && (!detail.includes('/') || (page === 'blog' && /^comments\/(pending|approved|rejected)$/.test(detail))
    || (page === 'products' && /^reviews\/(pending|approved|rejected)$/.test(detail))));
  const restricted = page === 'no-permission' || (destination && !mayOpen(staff, destination))
    || (['blog', 'products', 'projects'].includes(page) && detail === 'new' && !canEdit(staff, page))
    || (page === 'blog' && (detail === 'comments' || detail.startsWith('comments/')) && !canEdit(staff, 'blog'));
  const route = restricted ? 'no-permission' : destination && validDetail ? page : 'not-found';
  const notices = useAdminNotices(staff, route === 'dashboard');

  return (
    <AdminLayout staff={staff} route={route} detail={detail} address={address} notices={notices} onSignedOut={onSignedOut}>
      {route === 'dashboard' ? <Dashboard staff={staff} notices={notices} /> : screens[route]
        ? createElement(screens[route], { staff, detail, searchParams, mode: page,
          ...(route === 'blog' && { pendingComments: notices.queues.find(({ id }) => id === 'pendingComments')?.count }),
          ...(route === 'orders' && { newOrderCount: notices.queues.find(({ id }) => id === 'placedOrders')?.count }) })
        : <RouteState denied={route === 'no-permission'} />}
    </AdminLayout>
  );
}

function RolesPage() {
  return <>
    <PageHeader title="Roles" description="Review the access available to Staff members." />
    <dl className="grid gap-4 rounded-md border border-border bg-panel p-5 text-sm">
      <div><dt className="font-bold">Super Admin</dt><dd className="mt-1 text-muted">Can manage Staff accounts and has Edit permission in every area.</dd></div>
      <div><dt className="font-bold">Staff member</dt><dd className="mt-1 text-muted">A Super Admin grants View or Edit permission for each area on the <Link href="/admin/staff" className="font-semibold underline">Staff page</Link>.</dd></div>
    </dl>
  </>;
}

function ActivityPage() {
  return <>
    <PageHeader title="Activity log" />
    <EmptyState title="Site-wide activity is unavailable" description="Individual orders have a status history on their detail page.">
      <Link href="/admin/orders" className="text-sm font-semibold underline">View orders</Link>
    </EmptyState>
  </>;
}
