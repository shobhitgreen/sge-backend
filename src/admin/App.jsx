import { useEffect, useState } from 'react';
import { AdminLayout, menuFor } from '@/components/AdminLayout.jsx';
import { api } from '@/lib/api';
import { areas } from '@/lib/areas';
import { useHashRoute } from '@/lib/use-hash-route';
import { AreaPage } from '@/pages/AreaPage.jsx';
import { Dashboard } from '@/pages/Dashboard.jsx';
import { ImagesPage } from '@/pages/ImagesPage.jsx';
import { LoginPage } from '@/pages/LoginPage.jsx';
import { SettingsPage } from '@/pages/SettingsPage.jsx';
import { StaffPage } from '@/pages/StaffPage.jsx';
import { TeamPage } from '@/pages/TeamPage.jsx';

export function App() {
  const [session, setSession] = useState({ status: 'loading' });
  const requested = useHashRoute();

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
  const route = menuFor(staff).some((item) => item.id === requested) ? requested : 'dashboard';
  const area = areas.find((candidate) => candidate.id === route);
  return (
    <AdminLayout staff={staff} route={route} onSignedOut={() => setSession({ status: 'signed-out' })}>
      {route === 'dashboard' && <Dashboard staff={staff} />}
      {route === 'team' && <TeamPage staff={staff} />}
      {area && route !== 'team' && <AreaPage key={area.id} staff={staff} area={area} />}
      {route === 'images' && <ImagesPage staff={staff} />}
      {route === 'staff' && <StaffPage />}
      {route === 'settings' && <SettingsPage />}
    </AdminLayout>
  );
}
