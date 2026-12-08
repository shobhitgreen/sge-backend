import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Dashboard } from '@/pages/Dashboard.jsx';
import { LoginPage } from '@/pages/LoginPage.jsx';

export function App() {
  const [session, setSession] = useState({ status: 'loading' });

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
  return <Dashboard staff={session.staff} onSignedOut={() => setSession({ status: 'signed-out' })} />;
}
