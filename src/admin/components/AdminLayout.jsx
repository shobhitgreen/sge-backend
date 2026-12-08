import { useState } from 'react';
import { ImageIcon, LayoutDashboard, Leaf, LogOut, Settings, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { api } from '@/lib/api';
import { areas, canView, canViewImages } from '@/lib/areas';
import { Link } from '@/lib/route.jsx';
import { cn } from '@/lib/utils';

/** The menu for this Staff member: only the areas they have Permission for, and Staff for the Super Admin. */
export function menuFor(staff) {
  return [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ...areas.filter((area) => canView(staff, area.id)),
    ...(canViewImages(staff) ? [{ id: 'images', label: 'Images', icon: ImageIcon }] : []),
    ...(staff.isSuperAdmin ? [{ id: 'staff', label: 'Staff', icon: ShieldCheck }] : []),
    { id: 'settings', label: 'Settings', icon: Settings },
  ];
}

export function AdminLayout({ staff, route, onSignedOut, children }) {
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
      <aside className="bg-forest px-5 py-4 text-white md:py-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-white/10 text-amber"><Leaf className="size-5" aria-hidden="true" /></span>
          <span className="font-semibold leading-tight">Shobhit Green<br className="hidden md:block" /> Energy</span>
        </div>
        <nav aria-label="Admin" className="-mx-1 mt-4 flex gap-1 overflow-x-auto pb-1 md:mx-0 md:mt-8 md:flex-col md:overflow-visible">
          {menuFor(staff).map(({ id, label, icon: Icon }) => (
            <Link
              key={id}
              href={`/${id}`}
              aria-current={route === id ? 'page' : undefined}
              className={cn(
                'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition',
                route === id ? 'bg-white/10' : 'text-white/80 hover:bg-white/5 hover:text-white',
              )}
            >
              <Icon className={cn('size-4', route === id && 'text-amber')} aria-hidden="true" />{label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="flex items-center justify-end gap-3 border-b border-border bg-card px-5 py-3">
          <span className="truncate text-sm text-muted">{staff.name} · {staff.email}{staff.isSuperAdmin && ' · Super Admin'}</span>
          <Button variant="outline" size="sm" onClick={logOut} disabled={pending}>
            <LogOut className="size-4" aria-hidden="true" />Log out
          </Button>
        </header>
        <main className="p-5 md:p-8">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p className="mt-1.5 max-w-prose text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}
