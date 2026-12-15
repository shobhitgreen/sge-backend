import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, ListFilter, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button, buttonVariants } from '@/components/ui/button.jsx';
import { ExpandableList } from '@/components/ui/expandable-list.jsx';
import { EmptyState, Skeleton } from '@/components/ui/admin-primitives.jsx';
import { productPacks } from '@/components/ProductInventory.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { StateLabel } from '@/components/ui/state.jsx';
import { api } from '@/lib/api';
import { setAdminData } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { isWaitingToPublish } from '@/lib/admin-records.js';
import { canEdit, canView } from '@/lib/areas';
import { Link } from '@/lib/route.jsx';
import { statuses } from '@/components/publishing.jsx';
import { formatRupees } from '../../server/products/prices.js';

const stations = [
  { id: 'products', label: 'Products', path: '/admin/products', listName: 'products', itemName: 'product', nameOf: (item) => item.draft.name },
  { id: 'projects', label: 'Projects', path: '/admin/projects', listName: 'projects', itemName: 'project', nameOf: (item) => item.draft.title },
  { id: 'team', label: 'Team', path: '/admin/team', listName: 'teamMembers', itemName: 'teamMember', nameOf: (item) => item.draft.name },
];

/** Loads one publishable list when this Staff member may see it. */
function useList(staff, station) {
  const allowed = canView(staff, station.id);
  const query = useAdminQuery(station.path, 'Home publishing and stock', { enabled: allowed, staleTime: 60_000 });
  const items = allowed ? query.data?.[station.listName] ?? null : null;
  const setItems = (update) => setAdminData(station.path, (current) => ({
    ...current, [station.listName]: update(current?.[station.listName] ?? []),
  }));
  return { allowed, items, error: query.error?.message, setItems, refresh: query.refetch, updatedAt: query.dataUpdatedAt };
}

const stockGroups = [
  ['Out of stock', 'signal', (pack) => !pack.available],
  ['Low stock', 'waiting', (pack) => pack.label === 'Low stock'],
  ['Backorder', 'waiting', (pack) => pack.label === 'Backorder'],
  ['In stock', 'live', (pack) => pack.label === 'In stock'],
  ['Unknown', 'idle', () => true],
];

const homeWidgets = [['publishing', 'Publishing overview'], ['stock', 'Live stock'], ['drafts', 'Waiting to publish'],
  ['seo', 'Pages with missing SEO'], ['orders', 'Recently viewed order list']];

function useWidgets(staff) {
  const key = `sge.admin.home.widgets.${staff.id ?? staff.email}`;
  const [preferences, setPreferences] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return { order: [...new Set([...(saved?.order ?? []), ...homeWidgets.map(([id]) => id)])].filter((id) => homeWidgets.some(([value]) => value === id)), hidden: saved?.hidden ?? [] };
    } catch { return { order: homeWidgets.map(([id]) => id), hidden: [] }; }
  });
  function save(next) {
    setPreferences(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { /* Preferences still apply to the current visit. */ }
  }
  return [preferences, save];
}

const homeTime = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export function Dashboard({ staff, notices }) {
  const lists = {
    products: useList(staff, stations[0]),
    projects: useList(staff, stations[1]),
    team: useList(staff, stations[2]),
  };
  const seo = useAdminQuery('/admin/seo', 'Home cached SEO', { enabled: false });
  const orders = useAdminQuery('/admin/orders', 'Home cached orders', { enabled: false });
  const [widgets, saveWidgets] = useWidgets(staff);
  const visible = stations.filter(({ id }) => lists[id].allowed);
  const waiting = visible.flatMap((station) => (lists[station.id].items ?? [])
    .filter(isWaitingToPublish).map((item) => ({ station, item })));
  const stock = (lists.products.items ?? []).map((product) => {
    const packs = productPacks(product);
    const severity = stockGroups.findIndex(([, , matches]) => packs.some(matches));
    return {
      product, severity: severity === -1 ? stockGroups.length - 1 : severity,
      lowestQuantity: Math.min(...packs.flatMap(({ stock }) => stock ? [stock.quantity] : [])),
    };
  }).sort((a, b) => a.severity - b.severity || a.lowestQuantity - b.lowestQuantity || a.product.draft.name.localeCompare(b.product.draft.name));
  const countStock = (severity) => stock.filter((row) => row.severity === severity).length;
  const missingSeo = canView(staff, 'seo') ? (seo.data?.pages ?? []).filter(({ key, draft }) => key !== 'defaults' && (!draft.title?.trim() || !draft.description?.trim())) : [];
  const recentOrders = canView(staff, 'orders') ? orders.data?.orders ?? [] : [];
  const preference = `sge.admin.home.list.${staff.id ?? staff.email}`;
  const updatedAt = Math.max(notices.updatedAt, ...Object.values(lists).map((list) => list.updatedAt));
  const actions = [['blog', 'New blog post', '/admin/blogs/new'], ['products', 'Add product', '/admin/products/new'],
    ['projects', 'New project', '/admin/projects/new']].filter(([area]) => canEdit(staff, area));
  const attention = [
    ...notices.queues,
    ...(visible.length ? [{ id: 'drafts', title: 'Drafts and changes', href: widgets.hidden.includes('drafts') ? '#home-widgets' : '#home-drafts', count: waiting.length }] : []),
    ...(lists.products.allowed ? [{ id: 'stock', title: 'Low-stock products', href: '/admin/products?stock=low',
      count: stock.filter(({ product }) => productPacks(product).some(({ label }) => label === 'Low stock')).length }] : []),
    ...(canView(staff, 'seo') && seo.data ? [{ id: 'seo', title: 'Pages with missing SEO', href: '/admin/seo?quality=missing', count: missingSeo.length }] : []),
  ];
  const panels = {
    publishing: visible.length > 0 && <Widget title="Publishing overview" id="home-publishing">
      <ul className="grid gap-3 px-4 pb-4 sm:grid-cols-3">
        {visible.map((station) => {
          const list = lists[station.id];
          const active = list.items?.filter(({ status }) => status !== 'archived') ?? [];
          const staged = active.filter(isWaitingToPublish).length;
          return <li key={station.id} className="rounded-md bg-background p-3">
            <Link href={station.path} className="font-semibold hover:underline">{station.label}</Link>
            {list.error ? <p className="text-xs text-signal">Could not load</p> : list.items ? <>
              <p className="mt-1 text-lg font-bold tabular-nums">{active.length}</p>
              <p className="text-xs text-muted">{staged} waiting to publish</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-cylinder-wash" aria-hidden="true">
                <div className="h-full bg-ochre" style={{ width: (active.length ? staged / active.length * 100 : 0) + '%' }} />
              </div>
            </> : <p className="text-xs text-muted" role="status">Loading…</p>}
          </li>;
        })}
      </ul>
    </Widget>,
    stock: lists.products.allowed && <Widget title="Live stock" id="home-stock" action={<Link href={countStock(1) ? '/admin/products?stock=low' : '/admin/products'} className={buttonVariants({ size: 'sm', variant: 'ghost' })}>View in Products <ArrowUpRight size={14} aria-hidden="true" /></Link>}>
      {lists.products.error ? <FormAlert>{lists.products.error}</FormAlert> : !lists.products.items ? <div className="p-4"><Skeleton label="Loading stock…" /></div> : <>
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          {stockGroups.map(([label, tone], index) => <StateLabel key={label} tone={tone}>{label} · {countStock(index)}</StateLabel>)}
        </div>
        <ExpandableList items={stock} totalLabel="products" emptyState="No products to show." storageKey={preference + '.stock'}
          searchable={({ product }) => [product.draft.name, product.draft.sku, ...product.draft.packSizes.map(({ sku }) => sku)].filter(Boolean).join(' ')}
          renderRow={({ product, severity, lowestQuantity }) => <li key={product.id} className="px-4 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/admin/products/${product.id}`} className="text-sm font-semibold hover:underline">{product.draft.name}</Link>
              <StateLabel tone={stockGroups[severity][1]}>{stockGroups[severity][0]}</StateLabel>
            </div>
            <p className="flex flex-wrap gap-x-2 text-xs text-muted">
              {product.draft.sku && <span className="font-mono">{product.draft.sku}</span>}
              {Number.isFinite(lowestQuantity) && <span>Lowest tracked pack: {lowestQuantity}</span>}
            </p>
            {product.draft.packSizes.length > 0 && <details className="mt-1">
              <summary className="cursor-pointer text-xs font-semibold text-muted">Pack stock controls</summary>
              <ul className="mt-1 divide-y divide-border">
                {product.draft.packSizes.map((pack) => <StockRow key={pack.id} staff={staff} product={product} pack={pack} list={lists.products} />)}
              </ul>
            </details>}
          </li>} />
      </>}
    </Widget>,
    drafts: visible.length > 0 && <Widget title="Waiting to publish" id="home-drafts">
      <ExpandableList items={waiting} totalLabel="drafts and changes" storageKey={preference + '.drafts'}
        emptyState="Nothing is waiting to publish." searchable={({ station, item }) => station.nameOf(item)}
        renderRow={({ station, item }) => <WaitingRow key={`${station.id}-${item.id}`} staff={staff} station={station} item={item} list={lists[station.id]} />} />
    </Widget>,
    seo: canView(staff, 'seo') && seo.data && <Widget title="Pages with missing SEO" id="home-seo"
      action={<Link href="/admin/seo?quality=missing" className="text-sm font-semibold underline">View SEO</Link>}>
      <ExpandableList items={missingSeo} totalLabel="pages" storageKey={preference + '.seo'}
        emptyState="All pages have a title and description override."
        renderRow={(page) => <li key={page.key} className="px-4 py-2"><Link href={`/admin/seo?record=${page.key}`} className="text-sm font-semibold underline">{page.path}</Link></li>} />
    </Widget>,
    orders: recentOrders.length > 0 && <Widget title="Recent orders" id="home-orders" action={<Link href="/admin/orders" className="text-sm font-semibold underline">View orders</Link>}>
      <ExpandableList items={recentOrders} totalLabel="cached orders" storageKey={preference + '.orders'}
        renderRow={(order) => <li key={order.orderNumber} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
          <Link href={`/admin/orders/${order.orderNumber}`} className="font-mono font-semibold underline">{order.orderNumber}</Link>
          <span className="text-muted">{order.customer.name}</span><span className="tabular-nums">{formatRupees(order.totalPaise)}</span>
        </li>} />
    </Widget>,
  };
  return <>
    <PageHeader title={`Welcome, ${staff.name}`} description={updatedAt ? <>Last updated <time dateTime={new Date(updatedAt).toISOString()}>{homeTime.format(updatedAt)} IST</time></> : 'Website and store overview'}>
      <Button type="button" size="sm" disabled={notices.pending} onClick={() => {
        notices.refresh();
        if (lists.team.allowed) void lists.team.refresh();
      }}><RefreshCw size={15} aria-hidden="true" />Refresh</Button>
    </PageHeader>
    {actions.length > 0 && <div className="mb-4 flex flex-wrap gap-2" aria-label="Quick actions">
      {actions.map(([area, label, href]) => <Link key={area} href={href} className={buttonVariants({ size: 'sm' })}>{label}</Link>)}
    </div>}
    {notices.queueError && <FormAlert>Work queue totals could not be loaded. Use Refresh to retry.</FormAlert>}
    {attention.length > 0 && <Widget title="Needs attention" id="home-attention">
      <ul className="grid gap-2 px-4 pb-4 sm:grid-cols-2 xl:grid-cols-3">
        {attention.map(({ id, title, href, count }) => <li key={id}>
          <LinkOrAnchor href={href} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2.5 text-sm hover:border-border-strong">
            <span className="font-semibold">{title}</span><span className="font-mono tabular-nums text-muted">{count ?? '—'}</span>
          </LinkOrAnchor>
        </li>)}
      </ul>
    </Widget>}
    <details id="home-widgets" className="my-4 scroll-mt-18 rounded-md border border-border bg-panel">
      <summary className="flex min-h-10 cursor-pointer items-center gap-2 px-3 text-sm font-semibold"><ListFilter size={15} aria-hidden="true" />Customize dashboard</summary>
      <ul className="divide-y divide-border border-t border-border">
        {widgets.order.filter((id) => panels[id]).map((id, index, list) => {
          const title = homeWidgets.find(([key]) => key === id)[1];
          function move(offset) {
            const order = [...widgets.order];
            const from = order.indexOf(id), to = order.indexOf(list[index + offset]);
            [order[from], order[to]] = [order[to], order[from]];
            saveWidgets({ ...widgets, order });
          }
          return <li key={id} className="flex items-center justify-between gap-2 px-3 py-1">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!widgets.hidden.includes(id)} onChange={(event) => {
              saveWidgets({ ...widgets, hidden: event.target.checked ? widgets.hidden.filter((value) => value !== id) : [...widgets.hidden, id] });
            }} />{title}</label>
            <div className="flex">
              <Button type="button" variant="ghost" size="icon" disabled={!index} aria-label={`Move ${title} up`} onClick={() => move(-1)}><ArrowUp size={15} aria-hidden="true" /></Button>
              <Button type="button" variant="ghost" size="icon" disabled={index === list.length - 1} aria-label={`Move ${title} down`} onClick={() => move(1)}><ArrowDown size={15} aria-hidden="true" /></Button>
            </div>
          </li>;
        })}
      </ul>
    </details>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {widgets.order.filter((id) => !widgets.hidden.includes(id) && panels[id]).map((id) => <div key={id} className={id === 'publishing' ? 'lg:col-span-2' : 'min-w-0'}>{panels[id]}</div>)}
    </div>
    {attention.length === 0 && visible.length === 0 && <EmptyState title="No dashboard queues available" description="Ask your Super Admin if you need access to more areas." />}
  </>;
}

function Widget({ id, title, action, children }) {
  return <section id={id} aria-labelledby={id + '-title'} className="min-w-0 scroll-mt-18 overflow-hidden rounded-md border border-border bg-panel">
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-4 py-2"><h2 id={id + '-title'} className="font-bold">{title}</h2>{action}</div>
    {children}
  </section>;
}

function LinkOrAnchor({ href, ...props }) {
  return href.startsWith('#') ? <a href={href} {...props} /> : <Link href={href} {...props} />;
}

function WaitingRow({ staff, station, item, list }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const editable = canEdit(staff, station.id);

  async function publish() {
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const body = await api(`${station.path}/${item.id}/publish`, { method: 'POST' });
      list.setItems((current) => current.map((other) => (other.id === item.id ? body[station.itemName] : other)));
      setMessage('Published.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3 border-l-4 border-ochre px-5 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{station.nameOf(item)}</p>
        <p className="text-sm text-muted">{station.label}. {statuses[item.status].label}.</p>
        <FormSuccess>{message}</FormSuccess>
        <FormAlert>{error}</FormAlert>
      </div>
      {editable && <Button variant="primary" size="sm" disabled={pending} onClick={publish}>{pending ? 'Publishing…' : 'Publish'}</Button>}
    </li>
  );
}

function StockRow({ staff, product, pack, list }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const editable = canEdit(staff, 'products');

  async function toggle(outOfStock) {
    if (outOfStock === pack.outOfStock) return;
    setPending(true);
    setError(null);
    try {
      const body = await api(`/admin/products/${product.id}/pack-sizes/${pack.id}/stock`, { method: 'PUT', body: { outOfStock } });
      list.setItems((current) => current.map((other) => (other.id === product.id ? body.product : other)));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div>
        <p className="font-semibold">{product.draft.name}</p>
        <p className="text-sm text-muted">{pack.label}, {formatRupees(pack.pricePaise)}</p>
        <FormAlert>{error}</FormAlert>
      </div>
      {editable ? (
        <div className="inline-flex overflow-hidden rounded border border-border-strong" role="group" aria-label={`${product.draft.name}, ${pack.label} stock`}>
          <StockChoice pressed={!pack.outOfStock} disabled={pending} onClick={() => toggle(false)}>In stock</StockChoice>
          <StockChoice pressed={pack.outOfStock} out disabled={pending} onClick={() => toggle(true)}>Out</StockChoice>
        </div>
      ) : (
        <StateLabel tone={pack.outOfStock ? 'signal' : 'live'}>{pack.outOfStock ? 'Out of stock' : 'In stock'}</StateLabel>
      )}
    </li>
  );
}

function StockChoice({ pressed, out = false, children, ...props }) {
  const on = pressed ? (out ? 'bg-signal-wash text-signal' : 'bg-cylinder text-white') : 'bg-panel';
  return <button type="button" aria-pressed={pressed} className={`min-h-9 px-3 text-sm font-semibold ${on}`} {...props}>{children}</button>;
}
