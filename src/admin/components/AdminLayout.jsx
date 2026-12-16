import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bell, ChevronRight, CircleUserRound, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Pin, Plus, Search, Settings, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Drawer, Modal } from '@/components/ui/overlay.jsx';
import { BreadcrumbTitle } from '@/components/ui/admin-primitives.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { CommandPalette } from '@/components/CommandPalette.jsx';
import { SidebarTooltip } from '@/components/SidebarTooltip.jsx';
import { api } from '@/lib/api';
import { canEdit, canEditImages } from '@/lib/areas';
import { ActionMenu, MenuItem } from '@/components/ui/action-menu.jsx';
import { destinations, groupsFor } from '@/lib/navigation.js';
import { Link, canLeaveAdmin, navigate } from '@/lib/route.jsx';
import { cn } from '@/lib/utils';

const environmentLabel = import.meta.env.VITE_ADMIN_ENVIRONMENT || (import.meta.env.DEV ? 'Development' : 'Production build');
const configuredSite = import.meta.env.VITE_PUBLIC_SITE_URL;
const liveSite = /^https?:\/\//i.test(configuredSite ?? '') ? configuredSite : null;
const createPaths = [
  ['Blog post', '/admin/blogs/new', (staff) => canEdit(staff, 'blog')],
  ['Product', '/admin/products/new', (staff) => canEdit(staff, 'products')],
  ['Project', '/admin/projects/new', (staff) => canEdit(staff, 'projects')],
  ['Photo', '/admin/images?upload=1', canEditImages],
];

function usePreference(name, initial) {
  const [value, setValue] = useState(() => {
    try { return JSON.parse(localStorage.getItem(name)) ?? initial; }
    catch { return initial; }
  });
  useEffect(() => {
    try { localStorage.setItem(name, JSON.stringify(value)); }
    catch { /* Preferences remain usable for this session. */ }
  }, [name, value]);
  return [value, setValue];
}

export function AdminLayout({ staff, route, detail, address, notices, onSignedOut, children }) {
  const [collapsed, setCollapsed] = usePreference('sge.admin.collapsed', false);
  const sidebar = useRef(null);
  const [pins, setPins] = usePreference(`sge.admin.pins.${staff.id ?? staff.email}`, []);
  const [dark, setDark] = usePreference('sge.admin.dark', window.matchMedia('(prefers-color-scheme: dark)').matches);
  const [density, setDensity] = usePreference(`sge.admin.density.${staff.id ?? staff.email}`, 'comfortable');
  const [overlay, setOverlay] = useState(null);
  const [pending, setPending] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [breadcrumb, setBreadcrumb] = useState(null);
  const groups = groupsFor(staff);
  const permitted = groups.flatMap(({ items }) => items);
  const pinned = permitted.filter(({ id }) => pins.includes(id));
  const section = permitted.find(({ id }) => id === route);
  const record = new URL(address, window.location.origin).searchParams.get('record');
  const hasDetail = Boolean(section && (detail || record));
  const recordKey = hasDetail ? JSON.stringify([route, detail, record]) : null;
  const registerTitle = useCallback((title) => setBreadcrumb({ key: recordKey, title }), [recordKey]);
  const detailTitle = breadcrumb?.key === recordKey ? breadcrumb.title : 'Details';
  const creatable = createPaths.filter(([, , allowed]) => allowed(staff));
  const notifications = [...notices.queues, ...notices.publishing].filter(({ count }) => count > 0);

  useEffect(() => {
    document.documentElement.dataset.adminTheme = dark ? 'dark' : 'light';
  }, [dark]);
  useEffect(() => { setOverlay(null); }, [address]);
  useEffect(() => {
    function keyboard(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOverlay((current) => current === 'search' ? null : 'search');
      }
    }
    document.addEventListener('keydown', keyboard);
    return () => document.removeEventListener('keydown', keyboard);
  }, []);

  const close = () => setOverlay(null);
  const togglePin = (id) => setPins((current) => current.includes(id) ? current.filter((pin) => pin !== id) : [...current, id]);
  const rail = { groups, pinned, notifications, route, togglePin };
  async function logOut() {
    if (!canLeaveAdmin()) return;
    setPending(true);
    setLogoutError('');
    try {
      await api('/admin/auth/logout', { method: 'POST' });
      onSignedOut();
    } catch (error) {
      if (error.status === 401) onSignedOut();
      else {
        setLogoutError('Could not sign out. Try again.');
        setPending(false);
      }
    }
  }

  return (
    <div className="admin-shell min-h-dvh" data-collapsed={collapsed || undefined} data-density={density}>
      <a href="#admin-main" className="sr-only z-50 rounded bg-panel p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <aside ref={sidebar} id="admin-sidebar" className="admin-rail hidden md:flex md:flex-col" aria-label="Admin sidebar">
        <div className="admin-brand">
          <Link href="/admin" className="flex min-w-0 items-center gap-2.5 rounded" aria-label="Shobhit Green Energy home"
            data-sidebar-tooltip={collapsed ? 'Shobhit Green Energy home' : undefined}>
            <span className="admin-monogram" aria-hidden="true">SG</span>
            {!collapsed && <span className="grid min-w-0 gap-0.5">
              <span className="truncate text-sm leading-tight font-bold">Shobhit Green Energy</span>
              <span className="text-[11px] font-semibold text-muted">{environmentLabel}</span>
            </span>}
          </Link>
          <Button type="button" variant="ghost" size="icon" className="shrink-0"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} aria-controls="admin-sidebar"
            data-sidebar-tooltip={collapsed ? 'Expand sidebar' : undefined}
            onClick={() => setCollapsed((current) => !current)}>
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}
          </Button>
        </div>
        {liveSite && <a href={liveSite} target="_blank" rel="noreferrer" aria-label="View live site" data-sidebar-tooltip={collapsed ? 'View live site' : undefined}
          className="mx-2 mt-2 flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded border border-border text-xs font-semibold text-muted hover:text-ink">
          {!collapsed && 'View live site'}<ArrowUpRight size={15} aria-hidden="true" />
        </a>}
        <RailLinks {...rail} compact={collapsed} />
        <RailAccount staff={staff} compact={collapsed} onOpen={() => setOverlay('account')} />
      </aside>
      {collapsed && <SidebarTooltip key={address} sidebar={sidebar} />}

      <div className="min-w-0">
        <header className="admin-topbar">
          <Button type="button" variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation" aria-haspopup="dialog" onClick={() => setOverlay('navigation')}><Menu size={20} aria-hidden="true" /></Button>
          <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            {route !== 'dashboard' && <Link href="/admin" className="hidden shrink-0 rounded text-muted hover:text-ink sm:inline">Admin</Link>}
            {route !== 'dashboard' && <ChevronRight size={13} className="hidden shrink-0 text-muted sm:block" aria-hidden="true" />}
            {hasDetail
              ? <><Link href={section.href} className="shrink-0 rounded font-semibold">{section.label}</Link><ChevronRight size={13} className="shrink-0 text-muted" aria-hidden="true" /><span className="truncate text-muted" title={detailTitle} aria-current="page">{detailTitle}</span></>
              : <span className="truncate font-semibold" aria-current="page">{section?.label ?? 'Admin'}</span>}
          </nav>
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
            {creatable.length > 0 && <ActionMenu label="Create" triggerContent={<><Plus size={16} aria-hidden="true" /><span className="hidden sm:inline">Create</span></>}>
              {creatable.map(([label, href]) => <MenuItem key={href} onSelect={() => navigate(href)}>{label}</MenuItem>)}
            </ActionMenu>}
            <Button type="button" variant="ghost" size="sm" className="admin-search-button max-sm:size-9 max-sm:px-0" onClick={() => setOverlay('search')} aria-label="Search admin" aria-haspopup="dialog">
              <Search size={17} aria-hidden="true" /><span className="hidden lg:inline">Search</span><kbd className="hidden rounded border border-border bg-panel px-1.5 font-mono text-[11px] text-muted lg:inline">Ctrl K</kbd>
            </Button>
            <Button type="button" variant="ghost" size="icon" className="relative" onClick={() => setOverlay('notifications')}
              aria-label={notifications.length ? `Notifications, ${notifications.length} queues with work` : 'Notifications'} aria-haspopup="dialog">
              <Bell size={18} aria-hidden="true" />{notifications.length > 0 && <span aria-hidden="true" className="absolute top-1.5 right-1.5 size-2 rounded-full bg-ochre ring-2 ring-panel" />}
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => setDark(!dark)} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}>
              {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </Button>
            <Button type="button" variant="ghost" size="icon" className="admin-account" onClick={() => setOverlay('account')} aria-label="Account menu" aria-haspopup="dialog"><CircleUserRound size={21} aria-hidden="true" /></Button>
          </div>
        </header>
        <main id="admin-main" tabIndex={-1} className="admin-main min-w-0">
          <BreadcrumbTitle.Provider value={hasDetail ? registerTitle : null}>{children}</BreadcrumbTitle.Provider>
        </main>
      </div>

      {overlay === 'navigation' && <Drawer title="Navigation" onClose={close}>
        {liveSite && <a href={liveSite} target="_blank" rel="noreferrer" className="mx-4 mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline">View live site <ArrowUpRight size={14} aria-hidden="true" /></a>}
        <RailLinks {...rail} onNavigate={close} />
        <RailAccount staff={staff} onOpen={() => setOverlay('account')} />
      </Drawer>}
      {overlay === 'search' && <CommandPalette staff={staff} destinations={permitted} onClose={close} />}
      {overlay === 'notifications' && (
        <Modal title="Notifications" onClose={close}>
          {notices.pending && <p role="status" className="p-4 text-sm text-muted">Checking for updates…</p>}
          {notices.needsHome && <p className="p-4 text-sm text-muted"><Link href="/admin" onClick={close} className="font-semibold underline">Open Home</Link> to refresh work queue totals.</p>}
          {(notices.queueError || notices.publishingError) && <div className="px-4 py-3">
            <FormAlert>Some notifications could not be loaded.</FormAlert>
            <Button type="button" size="sm" disabled={notices.pending} onClick={notices.refresh}>Retry notifications</Button>
          </div>}
          {!notices.pending && !notices.queueError && !notices.publishingError && !notices.needsHome && notifications.length === 0 && <p className="p-4 text-sm text-muted">You’re all caught up.</p>}
          {notifications.length > 0 && (
            <ul className="divide-y divide-border">
              {notifications.map(({ id, href, title, count }) => <li key={id}><Link href={href} onClick={close} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-background"><span className="font-semibold">{title}</span><span className="font-mono tabular-nums text-muted">{count}</span></Link></li>)}
            </ul>
          )}
        </Modal>
      )}
      {overlay === 'account' && (
        <Modal title="Your account" onClose={close}>
          <div className="grid gap-3 p-4 text-sm">
            <div><p className="font-bold">{staff.name}</p><p className="break-all text-muted">{staff.email}</p><p className="text-muted">{staff.isSuperAdmin ? 'Super Admin' : 'Staff member'}</p></div>
            <Link href={destinations.settings.href} onClick={close} className="flex min-h-9 items-center gap-2 rounded px-2 font-semibold hover:bg-background"><Settings size={16} aria-hidden="true" /> Account settings</Link>
            <fieldset className="flex flex-wrap gap-1">
              <legend className="mb-1 text-xs font-semibold text-muted">Table density</legend>
              {['comfortable', 'compact'].map((value) => <Button key={value} type="button" size="sm" aria-pressed={density === value}
                variant={density === value ? 'primary' : 'secondary'} onClick={() => setDensity(value)}>{value === 'compact' ? 'Compact' : 'Comfortable'}</Button>)}
            </fieldset>
            <FormAlert>{logoutError}</FormAlert>
            <Button type="button" onClick={logOut} disabled={pending}><LogOut size={16} aria-hidden="true" />{pending ? 'Signing out…' : 'Sign out'}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function RailLinks({ groups, pinned, route, notifications, compact = false, togglePin, onNavigate }) {
  const pinnedIds = new Set(pinned.map(({ id }) => id));
  const sections = pinned.length && !compact ? [{ label: 'Pinned', items: pinned }, ...groups] : groups;

  return (
    <nav aria-label="Admin modules" className="admin-nav" data-compact={compact || undefined}>
      {sections.map(({ label, items }) => (
        <section key={label} aria-label={label} className="admin-nav-section">
          {!compact && <h2>{label}</h2>}
          {items.map(({ id, label, href, icon: Icon }) => {
            const notice = notifications.filter(({ area }) => area === id).reduce((count, entry) => count + entry.count, 0);
            const linkLabel = notice ? `${label}, ${notice} items waiting` : label;
            const isPinned = pinnedIds.has(id);
            const pinLabel = (isPinned ? 'Unpin ' : 'Pin ') + label;
            return (
              <div key={id} className="admin-nav-row">
                <Link href={href} onClick={onNavigate} data-sidebar-tooltip={compact ? linkLabel : undefined} aria-label={compact || notice ? linkLabel : undefined}
                  aria-current={route === id ? 'page' : undefined} className={cn('admin-nav-link relative', compact && 'justify-center')}>
                  <Icon size={17} className="shrink-0" aria-hidden="true" />
                  {compact && notice > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-ochre" aria-hidden="true" />}
                  {!compact && <><span className="min-w-0 flex-1 truncate">{label}</span>{notice > 0 && <span className="admin-count" aria-hidden="true">{notice}</span>}</>}
                </Link>
                {!compact && id !== 'dashboard' && <button type="button" className="admin-pin" title={pinLabel} aria-label={pinLabel} aria-pressed={isPinned} onClick={() => togglePin(id)}><Pin size={13} aria-hidden="true" /></button>}
              </div>
            );
          })}
        </section>
      ))}
    </nav>
  );
}

function RailAccount({ staff, compact, onOpen }) {
  return <div className="admin-rail-account">
    <button type="button" onClick={onOpen} aria-label="Open account settings menu" data-sidebar-tooltip={compact ? 'Account settings' : undefined}
      className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded px-2 text-left hover:bg-cylinder-wash">
      <CircleUserRound size={21} className="shrink-0 text-muted" aria-hidden="true" />
      {!compact && <span className="grid min-w-0">
        <span className="truncate text-sm font-semibold">{staff.name}</span>
        <span className="truncate text-xs text-muted">{staff.isSuperAdmin ? 'Super Admin' : 'Staff member'}</span>
      </span>}
    </button>
  </div>;
}

export { PageHeader } from '@/components/ui/admin-primitives.jsx';
