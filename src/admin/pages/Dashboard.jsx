import { useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ArrowUpRight, Inbox, IndianRupee, PackageCheck, ReceiptText, RefreshCw, ShoppingBag, UserPlus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { BarList, Donut, MiniBars, TrendChart } from '@/components/dashboard/charts.jsx';
import { ActivityFeed, CardScroller, KpiCard, KpiSkeleton, LiveStatus, Panel, PanelEmpty, PanelError, PanelSkeleton, RangeToggle, StockSummary } from '@/components/dashboard/widgets.jsx';
import { orderStatusName } from '@/components/OrderStatusDialog.jsx';
import { Button, buttonVariants } from '@/components/ui/button.jsx';
import { EmptyState } from '@/components/ui/admin-primitives.jsx';
import { useAdminQuery } from '@/lib/admin-query.js';
import { canView } from '@/lib/areas';
import { compactPaise, dashboardRanges, duration, formatCount, useLiveQuery, useNow, wholePaise } from '@/lib/dashboard.js';
import { Link } from '@/lib/route.jsx';
import { cn } from '@/lib/utils';

const statusColours = {
  placed: 'var(--ochre)', confirmed: 'var(--chart-confirmed)', shipped: 'var(--chart-shipped)',
  delivered: 'var(--chart-delivered)', cancelled: 'var(--signal)',
};
const rangePhrase = { today: 'today', '7d': 'in the last 7 days', '30d': 'in the last 30 days' };
const waitingLabels = { products: 'Products', projects: 'Projects', team: 'Team', blog: 'Blog posts', faqs: 'FAQs', gallery: 'Albums' };
const activityAreas = ['orders', 'enquiries', 'customers', 'products', 'blog'];

/** The chosen range is remembered per Staff member in this browser. */
function useRange(staff) {
  const key = `sge.admin.home.range.${staff.id ?? staff.email}`;
  const [range, setRange] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return dashboardRanges.some(({ id }) => id === saved) ? saved : '7d';
    } catch { return '7d'; }
  });
  return [range, (next) => {
    setRange(next);
    try { localStorage.setItem(key, next); }
    catch { /* The range still applies to this visit. */ }
  }];
}

export function Dashboard({ staff, notices }) {
  const [range, setRange] = useRange(staff);
  const [metric, setMetric] = useState('value');
  const now = useNow(10_000);
  const ordersAllowed = canView(staff, 'orders');
  const overview = useLiveQuery(`/admin/dashboard/overview?range=${range}`);
  const activity = useLiveQuery('/admin/dashboard/activity', { enabled: activityAreas.some((area) => canView(staff, area)) });
  const seo = useAdminQuery('/admin/seo', { enabled: canView(staff, 'seo'), staleTime: 5 * 60_000 });

  const data = overview.data?.range === range ? overview.data : null;
  const previousLabel = dashboardRanges.find(({ id }) => id === range).previous;
  const missingSeo = (seo.data?.pages ?? []).filter(({ key, draft }) => key !== 'defaults' && (!draft.title?.trim() || !draft.description?.trim())).length;
  const waiting = Object.entries(overview.data?.waiting ?? {}).filter(([, count]) => count > 0);
  const stockAttention = overview.data?.stock ? ['out', 'marked-out', 'backorder', 'low'].reduce((total, state) => total + overview.data.stock.packs[state], 0) : null;
  const moderation = overview.data?.moderation;
  const attention = [
    ...notices.queues,
    ...(moderation?.pendingReviews != null ? [{ id: 'reviews', title: 'Reviews awaiting approval', href: '/admin/products/reviews/pending', count: moderation.pendingReviews }] : []),
    ...(stockAttention != null ? [{ id: 'stock', title: 'Packs low or out of stock', href: '/admin/products?stock=low', count: stockAttention }] : []),
    ...(overview.data?.waiting ? [{ id: 'drafts', title: 'Drafts and changes to publish', href: '#home-waiting', count: waiting.reduce((total, [, count]) => total + count, 0) }] : []),
    ...(canView(staff, 'seo') && seo.data ? [{ id: 'seo', title: 'Pages missing SEO text', href: '/admin/seo?quality=missing', count: missingSeo }] : []),
  ];
  const failed = Boolean(overview.error) && !overview.isFetching;

  function refresh() {
    void overview.refetch();
    void activity.refetch();
    notices.refresh();
  }

  if (!activityAreas.some((area) => canView(staff, area)) && !overview.data?.waiting && !canView(staff, 'seo')) {
    return <>
      <PageHeader title={`Welcome, ${staff.name}`} description="Website and store overview" />
      <EmptyState title="No dashboard data available" description="Ask your Super Admin for access to Orders, Products, Customers, Enquiries or Blog." />
    </>;
  }

  return <MotionConfig reducedMotion="user">
    <PageHeader title={`Welcome, ${staff.name}`} description={<LiveStatus updatedAt={overview.dataUpdatedAt} failed={failed} fetching={overview.isFetching} now={now} />}>
      <RangeToggle value={range} onChange={setRange} />
      <Button type="button" size="sm" disabled={overview.isFetching} onClick={refresh}>
        <RefreshCw size={15} aria-hidden="true" className={cn(overview.isFetching && 'animate-spin')} />Refresh
      </Button>
    </PageHeader>
    {overview.error && !overview.data && <div className="mb-4"><PanelError error={overview.error} onRetry={() => void overview.refetch()} /></div>}

    <KpiRow data={data} loading={!data && !overview.error} range={range} previousLabel={previousLabel} />

    {(overview.data?.orders || !overview.data) && ordersAllowed && <div className="mt-4 grid gap-4 xl:grid-cols-3">
      <Panel id="home-trend" className="xl:col-span-2" title={metric === 'value' ? 'Order value' : 'Orders placed'}
        description={`Per ${range === 'today' ? 'hour' : 'day'}, India time. Cancelled orders are left out of value.`}
        action={<div role="radiogroup" aria-label="Chart measure" className="flex gap-1">
          {[['value', 'Value'], ['orders', 'Orders']].map(([id, label]) => <Button key={id} type="button" size="sm" role="radio" aria-checked={metric === id}
            variant={metric === id ? 'primary' : 'ghost'} onClick={() => setMetric(id)}>{label}</Button>)}
        </div>}>
        {!data ? <PanelSkeleton height="h-56" label="Loading order trend…" />
          : data.orders.orders.current === 0 ? <PanelEmpty title={`No orders ${rangePhrase[range]}`}>The chart fills in as customers place orders on the website.</PanelEmpty>
          : <div className="px-2 pb-3 sm:px-4">
            <TrendChart range={range} label={metric === 'value' ? 'Order value' : 'Orders placed'} whole={metric === 'orders'}
              points={data.orders.series.map(({ bucket, orders, valuePaise }) => ({ bucket, value: metric === 'value' ? valuePaise : orders }))}
              format={metric === 'value' ? wholePaise : (value) => `${formatCount(value)} ${value === 1 ? 'order' : 'orders'}`}
              axisFormat={metric === 'value' ? compactPaise : formatCount} />
          </div>}
      </Panel>
      <Panel id="home-status" title="Order status" description={`Orders placed ${rangePhrase[range]}, by where they are now`}>
        {!data ? <PanelSkeleton label="Loading order status…" />
          : data.orders.orders.current === 0 ? <PanelEmpty title={`No orders ${rangePhrase[range]}`} />
          : <div className="px-4 pb-4">
            <Donut label="Orders by status" total={data.orders.orders.current} centre="orders"
              segments={Object.keys(statusColours).map((status) => ({ id: status, label: orderStatusName[status], value: data.orders.statuses[status] ?? 0, colour: statusColours[status] }))} />
          </div>}
      </Panel>
    </div>}

    <div className="mt-4 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
      {ordersAllowed && <Panel id="home-products" title="Top products" description={`By units ordered ${rangePhrase[range]}, cancelled orders left out`}>
        {!data?.orders ? <PanelSkeleton label="Loading top products…" />
          : data.orders.topProducts.length === 0 ? <PanelEmpty title="No products ordered yet">Best sellers show here once orders come in.</PanelEmpty>
          : <div className="px-4 pb-4"><BarList label="Top products by units ordered" rows={data.orders.topProducts.map((product) => ({
            id: product.productId, value: product.quantity, display: `${formatCount(product.quantity)} ${product.quantity === 1 ? 'unit' : 'units'}`,
            label: <Link href={`/admin/products/${product.productId}`} title={product.name} className="hover:underline">{product.name}</Link>, detail: wholePaise(product.valuePaise),
          }))} /></div>}
      </Panel>}
      {canView(staff, 'enquiries') && <Panel id="home-enquiries" title="Enquiries" description={`Received ${rangePhrase[range]}`}
        action={<Link href="/admin/enquiries?status=Unread" className={buttonVariants({ size: 'sm', variant: 'ghost' })}>Inbox <ArrowUpRight size={14} aria-hidden="true" /></Link>}>
        {!data?.enquiries ? <PanelSkeleton label="Loading enquiries…" /> : <div className="grid gap-4 px-4 pb-4">
          <MiniBars label="Enquiries received" range={range} points={data.enquiries.series} />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Stat label="Open" value={formatCount(data.enquiries.open)} hint={`${formatCount(data.enquiries.unread)} unread`} />
            <Stat label="Received" value={formatCount(data.enquiries.received.current)} hint={`${formatCount(data.enquiries.received.previous)} ${previousLabel}`} />
            <Stat label="Median time to open" value={duration(data.enquiries.medianReadMinutes) ?? '—'} hint={data.enquiries.medianReadMinutes == null ? 'None opened yet' : null} />
            <Stat label="Median time to handle" value={duration(data.enquiries.medianHandleMinutes) ?? '—'} hint={data.enquiries.medianHandleMinutes == null ? 'None handled yet' : null} />
          </dl>
        </div>}
      </Panel>}
      <Panel id="home-attention" title="Needs attention">
        {notices.queueError && <div className="px-4 pb-2"><PanelError error={new Error('Work queue totals could not be loaded.')} onRetry={notices.refresh} /></div>}
        {attention.length === 0 ? <PanelEmpty title="Nothing waiting" /> : <ul className="grid gap-2 px-4 pb-4">
          {attention.map(({ id, title, href, count }) => <li key={id}>
            <LinkOrAnchor href={href} className={cn('flex items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-sm hover:border-border-strong',
              count ? 'border-ochre/50 bg-ochre-wash/40' : 'border-border')}>
              <span className="font-semibold">{title}</span><span className="font-mono tabular-nums text-muted">{count ?? '—'}</span>
            </LinkOrAnchor>
          </li>)}
        </ul>}
        {moderation?.approvedReviews > 0 && <p className="px-4 pb-4 text-xs text-muted">Average product rating {moderation.averageRating} of 5 from {formatCount(moderation.approvedReviews)} approved reviews.</p>}
      </Panel>
    </div>

    <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
      {canView(staff, 'products') && <Panel id="home-stock" title="Stock" description="Pack sizes of products that are not archived"
        action={<Link href="/admin/products?stock=low" className={buttonVariants({ size: 'sm', variant: 'ghost' })}>Products <ArrowUpRight size={14} aria-hidden="true" /></Link>}>
        {!overview.data?.stock ? <PanelSkeleton label="Loading stock…" /> : <StockSummary stock={overview.data.stock} />}
      </Panel>}
      {activityAreas.some((area) => canView(staff, area)) && <Panel id="home-activity" title="Recent activity" description="Newest first, from the areas you can view">
        {activity.error && !activity.data ? <PanelError error={activity.error} onRetry={() => void activity.refetch()} />
          : !activity.data ? <PanelSkeleton label="Loading activity…" />
          : <ActivityFeed events={activity.data.events} now={now} />}
      </Panel>}
      {waiting.length > 0 && <Panel id="home-waiting" title="Waiting to publish" description="Drafts and saved changes not yet on the website">
        <ul className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
          {waiting.map(([area, count]) => <li key={area}>
            <Link href={area === 'blog' ? '/admin/blogs' : `/admin/${area}`} className="flex items-center justify-between rounded-md border border-border px-3 py-2.5 text-sm hover:border-border-strong">
              <span className="font-semibold">{waitingLabels[area]}</span><span className="font-mono tabular-nums text-ochre-ink">{formatCount(count)}</span>
            </Link>
          </li>)}
        </ul>
      </Panel>}
    </div>
  </MotionConfig>;
}

function KpiRow({ data, loading, range, previousLabel }) {
  if (loading) return <CardScroller label="Loading totals">{Array.from({ length: 4 }, (_, index) => <KpiSkeleton key={index} />)}</CardScroller>;
  if (!data) return null;
  const cards = [
    ...(data.orders ? [
      { id: 'orders', label: 'Orders', icon: ShoppingBag, comparison: data.orders.orders, format: formatCount, href: '/admin/orders' },
      { id: 'value', label: 'Order value', icon: IndianRupee, comparison: data.orders.valuePaise, format: wholePaise,
        detail: <span className="text-xs text-muted">Cash on delivery, not yet collected</span> },
      { id: 'delivered', label: 'Delivered value', icon: PackageCheck, comparison: data.orders.deliveredValuePaise, format: wholePaise, href: '/admin/orders?status=delivered' },
      { id: 'average', label: 'Average order', icon: ReceiptText, comparison: data.orders.averageValuePaise, format: wholePaise },
    ] : []),
    ...(data.customers ? [{ id: 'customers', label: 'New customers', icon: UserPlus, comparison: data.customers.newCustomers, format: formatCount, href: '/admin/customers' }] : []),
    ...(data.enquiries ? [{ id: 'enquiries', label: 'Enquiries received', icon: Inbox, comparison: data.enquiries.received, format: formatCount, href: '/admin/enquiries',
      detail: <span className="text-xs text-muted">{formatCount(data.enquiries.open)} open now</span> }] : []),
  ];
  if (!cards.length) return null;
  return <CardScroller label={`Totals ${rangePhrase[range]}`}>
    {cards.map(({ id, ...card }) => <KpiCard key={id + range} previousLabel={previousLabel} {...card} />)}
  </CardScroller>;
}

function Stat({ label, value, hint }) {
  return <div className="rounded-md bg-background px-3 py-2">
    <dt className="text-xs text-muted">{label}</dt>
    <dd className="font-mono text-lg font-semibold tabular-nums">{value}</dd>
    {hint && <dd className="text-xs text-muted">{hint}</dd>}
  </div>;
}

function LinkOrAnchor({ href, ...props }) {
  return href.startsWith('#') ? <a href={href} {...props} /> : <Link href={href} {...props} />;
}
