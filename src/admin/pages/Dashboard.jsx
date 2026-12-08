import { useState } from 'react';
import { LayoutDashboard, Leaf, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { api } from '@/lib/api';

export function Dashboard({ staff, onSignedOut }) {
  const [pending, setPending] = useState(false);

  async function logOut() {
    setPending(true);
    try {
      await api('/admin/auth/logout', { method: 'POST' });
    } finally {
      onSignedOut();
    }
  }

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="flex items-center justify-between gap-3 bg-forest px-5 py-4 text-white md:flex-col md:items-stretch md:justify-start md:py-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-white/10 text-amber"><Leaf className="size-5" aria-hidden="true" /></span>
          <span className="font-semibold leading-tight">Shobhit Green<br className="hidden md:block" /> Energy</span>
        </div>
        <nav aria-label="Admin" className="md:mt-8">
          <a href="/" aria-current="page" className="flex items-center gap-2.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold">
            <LayoutDashboard className="size-4 text-amber" aria-hidden="true" />Dashboard
          </a>
        </nav>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="flex items-center justify-end gap-3 border-b border-border bg-card px-5 py-3">
          <span className="truncate text-sm text-muted">{staff.email}{staff.isSuperAdmin && ' · Super Admin'}</span>
          <Button variant="outline" size="sm" onClick={logOut} disabled={pending}>
            <LogOut className="size-4" aria-hidden="true" />Log out
          </Button>
        </header>
        <main className="p-5 md:p-8">
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="mt-2 max-w-prose text-muted">You're signed in. Management screens for products, orders, content and staff will appear here as they're added.</p>
        </main>
      </div>
    </div>
  );
}
