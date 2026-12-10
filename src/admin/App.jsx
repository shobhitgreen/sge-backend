import { createElement, useEffect, useState } from 'react';
import { AdminLayout, menuFor } from '@/components/AdminLayout.jsx';
import { api } from '@/lib/api';
import { areas } from '@/lib/areas';
import { useRoute } from '@/lib/route.jsx';
import { AreaPage } from '@/pages/AreaPage.jsx';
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
import { SettingsPage } from '@/pages/SettingsPage.jsx';
import { SeoPage } from '@/pages/SeoPage.jsx';
import { StaffPage } from '@/pages/StaffPage.jsx';
import { TeamPage } from '@/pages/TeamPage.jsx';

/**
 * Areas that have their own screen; the rest show a placeholder until they are built. Each gets the Staff member and
 * `detail`, the rest of the address after the area, such as the FAQ place in `/faqs/general`.
 */
const areaPages = { blog: BlogPage, customers: CustomersPage, enquiries: EnquiriesPage, orders: OrdersPage, products: ProductsPage, projects: ProjectsPage, gallery: GalleryPage, team: TeamPage, faqs: FaqsPage, seo: SeoPage };
const implementedAreas = new Set(Object.keys(areaPages));

export function App() {
  const [session, setSession] = useState({ status: 'loading' });
  const requested = useRoute();

  useEffect(() => {
    api('/admin/auth/me')
      .then(({ staff }) => setSession({ status: 'signed-in', staff }))
      .catch(() => setSession({ status: 'signed-out' }));
  }, []);

  if (session.status === 'loading') {
    return <p className="grid min-h-dvh place-items-center text-muted" role="status">Loading…</p>;
  }
  if (session.status === 'signed-out') {
    return <LoginPage onSignedIn={(staff) => setSession({ status: 'signed-in', staff })} />;
  }

  const { staff } = session;
  const [page, ...detailParts] = requested.split('/');
  const route = menuFor(staff, implementedAreas).some((item) => item.id === page) ? page : 'dashboard';
  const detail = route === page ? detailParts.join('/') : '';
  const area = areas.find((candidate) => candidate.id === route);
  return (
    <AdminLayout staff={staff} route={route} implementedAreas={implementedAreas} onSignedOut={() => setSession({ status: 'signed-out' })}>
      {route === 'dashboard' && <Dashboard staff={staff} />}
      {area && (areaPages[area.id] ? createElement(areaPages[area.id], { staff, detail }) : <AreaPage key={area.id} staff={staff} area={area} />)}
      {route === 'images' && <ImagesPage staff={staff} />}
      {route === 'staff' && <StaffPage />}
      {route === 'settings' && <SettingsPage />}
    </AdminLayout>
  );
}
