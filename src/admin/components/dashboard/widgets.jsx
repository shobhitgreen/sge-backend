import { ArrowDownRight, ArrowUpRight, CircleDot, Inbox, MessageSquare, RefreshCw, Star, UserPlus } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { OrderStatusBadge } from '@/components/OrderStatusDialog.jsx';
import { Button } from '@/components/ui/button.jsx';
import { ExpandableList } from '@/components/ui/expandable-list.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { StateLabel } from '@/components/ui/state.jsx';
import { dashboardRanges, formatCount, timeAgo, useCountUp, wholePaise } from '@/lib/dashboard.js';
import { Link } from '@/lib/route.jsx';
import { cn } from '@/lib/utils';

/** A titled dashboard section that keeps loading, error and empty states in the same frame. */
export function Panel({ id, title, description, action, className, children }) {
  return <section id={id} aria-labelledby={id + '-title'} className={cn('admin-card min-w-0 scroll-mt-18 border border-border bg-panel', className)}>
    <header className="flex min-h-12 flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 pt-4 pb-3">
      <div className="min-w-0">
        <h2 id={id + '-title'} className="text-base leading-snug font-bold">{title}</h2>
        {description && <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>}
      </div>
      {action}
    </header>
    {children}
  </section>;
}

/** @param {{ error: Error, onRetry: () => void }} props */
export function PanelError({ error, onRetry }) {
  return <div className="grid gap-2 px-4 pb-4">
    <FormAlert>{error.message || 'This section could not be loaded.'}</FormAlert>
    <div><Button type="button" size="sm" onClick={onRetry}><RefreshCw size={14} aria-hidden="true" />Try again</Button></div>
  </div>;
}

export function PanelSkeleton({ height = 'h-40', label }) {
  return <div role="status" className="px-4 pb-4"><span className="sr-only">{label}</span>
    <div aria-hidden="true" className={cn('animate-pulse rounded-md bg-background', height)} /></div>;
}

/** @param {{ title: string, children?: import('react').ReactNode }} props */
export function PanelEmpty({ title, children }) {
  return <div className="mx-4 mb-4 grid justify-items-center gap-1 rounded-md border border-dashed border-border-strong px-4 py-8 text-center">
    <p className="text-sm font-semibold">{title}</p>
    {children && <p className="max-w-prose text-xs text-muted">{children}</p>}
  </div>;
}

export function RangeToggle({ value, onChange }) {
  return <div role="radiogroup" aria-label="Date range" className="inline-flex rounded-[var(--admin-radius-control)] border border-border-strong bg-panel p-0.5">
    {dashboardRanges.map(({ id, label }) => <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}
      className={cn('relative min-h-8 rounded-[6px] px-3 text-sm font-semibold transition-colors', value === id ? 'text-white' : 'text-muted hover:text-ink')}>
      {value === id && <motion.span layoutId="dashboard-range" className="absolute inset-0 rounded-[6px] bg-cylinder" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
      <span className="relative">{label}</span>
    </button>)}
  </div>;
}

/** Shows that Home refreshes itself, and says plainly when the last refresh failed. */
export function LiveStatus({ updatedAt, failed, fetching, now }) {
  const label = failed ? 'Not updating. Retrying automatically.' : updatedAt ? `Live · updated ${timeAgo(updatedAt, now)}` : 'Connecting…';
  return <p className={cn('inline-flex items-center gap-2 text-xs font-semibold', failed ? 'text-signal' : 'text-muted')} role="status">
    <span className="relative flex size-2.5" aria-hidden="true">
      {!failed && <span className={cn('absolute inset-0 rounded-full bg-cylinder opacity-60', fetching ? 'animate-ping' : '')} />}
      <span className={cn('relative size-2.5 rounded-full', failed ? 'bg-signal' : 'bg-cylinder')} />
    </span>
    {label}
  </p>;
}

/**
 * One headline figure with its change against the previous period.
 * @param {{ label: string, comparison: { current: number, previous: number }, format: (value: number) => string,
 *   previousLabel: string, href?: string, goodWhen?: 'up' | 'down', detail?: import('react').ReactNode }} props
 */
const kpiFrame = 'admin-card flex shrink-0 snap-start basis-[82%] items-start gap-3 border border-border bg-panel p-4 xl:gap-4 sm:basis-[calc((100%-0.75rem)/2)] lg:basis-[calc((100%-1.5rem)/3)] xl:basis-[calc((100%-2.25rem)/4)]';

export function KpiCard({ label, icon: Icon, comparison, format, previousLabel, href, goodWhen = 'up', detail }) {
  const shown = useCountUp(comparison.current);
  const { current, previous } = comparison;
  const change = previous ? (current - previous) / previous * 100 : null;
  const rising = current > previous;
  const good = current === previous ? null : (rising === (goodWhen === 'up'));
  const Trend = rising ? ArrowUpRight : ArrowDownRight;
  const body = <>
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-[var(--admin-radius-control)] border border-border bg-background text-ink"><Icon size={18} /></span>
    <span className="grid min-w-0 flex-1 content-start gap-1">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-2xl leading-tight font-bold tracking-tight tabular-nums">{format(Math.round(shown))}</span>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {current !== previous && <span className={cn('inline-flex items-center gap-0.5 rounded-full border border-current/20 px-1.5 py-0.5 font-semibold', good ? 'text-[var(--focus)]' : 'text-signal')}>
          <Trend size={14} aria-hidden="true" />{change == null ? 'New' : `${Math.abs(change).toFixed(change > -10 && change < 10 ? 1 : 0)}%`}
        </span>}
        <span>{current === previous ? `Same as ${previousLabel}` : `vs ${format(previous)} ${previousLabel}`}</span>
      </span>
      {detail}
    </span>
  </>;
  return href ? <Link href={href} draggable={false} className={cn(kpiFrame, 'transition-colors hover:border-border-strong')}>{body}</Link> : <div className={kpiFrame}>{body}</div>;
}

export function KpiSkeleton() {
  return <div role="status" className={kpiFrame}><span className="sr-only">Loading totals…</span>
    <span aria-hidden="true" className="size-10 shrink-0 animate-pulse rounded-[var(--admin-radius-control)] bg-background" />
    <span className="grid flex-1 gap-2">
      {['w-1/2', 'w-2/3 h-7', 'w-3/4'].map((size) => <span key={size} aria-hidden="true" className={cn('h-3.5 animate-pulse rounded bg-background', size)} />)}
    </span></div>;
}

/**
 * A row of cards that scrolls sideways without a visible scrollbar. Touch and trackpads scroll natively,
 * a mouse can drag it, and the edges fade while more cards are hidden that way.
 */
export function CardScroller({ label, children }) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  const drag = useRef(/** @type {{ x: number, left: number, moved: boolean } | null} */ (null));
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const row = ref.current;
    if (row) setEdges({ start: row.scrollLeft > 2, end: row.scrollLeft + row.clientWidth < row.scrollWidth - 2 });
  }, []);
  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [measure, children]);

  function release() {
    dragged.current = Boolean(drag.current?.moved);
    drag.current = null;
    setDragging(false);
  }

  const fade = (edges.start || edges.end) && `linear-gradient(to right, ${edges.start ? 'transparent, black 2rem' : 'black'}, ${edges.end ? 'black calc(100% - 2rem), transparent' : 'black'})`;
  return <div ref={ref} role="group" aria-label={label} onScroll={measure}
    className={cn('scrollbar-none flex gap-3 overflow-x-auto overscroll-x-contain', dragging ? 'cursor-grabbing select-none' : 'snap-x snap-mandatory')}
    style={fade ? { maskImage: fade, WebkitMaskImage: fade } : undefined}
    onPointerDown={(event) => {
      if (event.pointerType !== 'mouse' || event.button !== 0 || !ref.current) return;
      drag.current = { x: event.clientX, left: ref.current.scrollLeft, moved: false };
    }}
    onPointerMove={(event) => {
      const state = drag.current;
      const row = ref.current;
      if (!state || !row) return;
      const distance = event.clientX - state.x;
      if (!state.moved) {
        if (Math.abs(distance) < 6) return;
        state.moved = true;
        setDragging(true);
        row.setPointerCapture(event.pointerId);
      }
      row.scrollLeft = state.left - distance;
    }}
    onPointerUp={release} onPointerCancel={release}
    onClickCapture={(event) => {
      if (!dragged.current) return;
      dragged.current = false;
      event.preventDefault();
      event.stopPropagation();
    }}>
    {children}
  </div>;
}

const stockStates = [
  ['out', 'Out of stock', 'signal'], ['marked-out', 'Marked out', 'signal'], ['backorder', 'Backorder', 'waiting'],
  ['low', 'Low stock', 'waiting'], ['in-stock', 'In stock', 'live'], ['untracked', 'Not tracked', 'idle'],
];

/** @param {{ stock: { packs: Record<string, number>, urgent: any[] } }} props */
export function StockSummary({ stock }) {
  const attention = stock.packs.out + stock.packs['marked-out'] + stock.packs.backorder + stock.packs.low;
  return <>
    <div className="flex flex-wrap gap-2 px-4 pb-3">
      {stockStates.map(([id, label, tone]) => <StateLabel key={id} tone={tone}>{label} {formatCount(stock.packs[id])}</StateLabel>)}
    </div>
    {attention === 0 ? <PanelEmpty title="Every tracked pack is in stock">Packs show here when they reach their low-stock threshold or run out.</PanelEmpty>
      : <ExpandableList items={stock.urgent} totalLabel="packs needing attention" storageKey="sge.admin.home.stock-urgent"
        renderRow={(pack) => {
          const [, label, tone] = stockStates.find(([id]) => id === pack.state);
          return <li key={pack.productId + pack.packSizeId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="min-w-0">
              <Link href={`/admin/products/${pack.productId}`} className="text-sm font-semibold hover:underline">{pack.productName}</Link>
              <p className="text-xs text-muted">{pack.packLabel}{pack.quantity != null && ` · ${formatCount(pack.quantity)} left, alert at ${formatCount(pack.lowStockThreshold)}`}</p>
            </div>
            <StateLabel tone={tone}>{label}</StateLabel>
          </li>;
        }} />}
  </>;
}

const kinds = {
  order: [CircleDot, 'Orders'], enquiry: [Inbox, 'Enquiries'], customer: [UserPlus, 'Customers'],
  review: [Star, 'Reviews'], comment: [MessageSquare, 'Comments'],
};

function describe(event) {
  switch (event.kind) {
    case 'order': return {
      href: `/admin/orders/${encodeURIComponent(event.orderNumber)}`,
      text: event.status === 'placed'
        ? <><b>{event.actorName}</b> placed <span className="font-mono">{event.orderNumber}</span> for {wholePaise(event.totalPaise)}</>
        : <><b>{event.actorName}</b> moved <span className="font-mono">{event.orderNumber}</span> to <OrderStatusBadge status={event.status} /></>,
      search: `${event.actorName} ${event.orderNumber} ${event.status}`,
    };
    case 'enquiry': return { href: `/admin/enquiries/${event.enquiryId}`, text: <>New enquiry from <b>{event.name}</b></>, search: event.name };
    case 'customer': return { href: `/admin/customers/${event.customerId}`, text: <><b>{event.name}</b> created an account</>, search: event.name };
    case 'review': return {
      href: `/admin/products/reviews/${event.status}`,
      text: <><b>{event.name}</b> rated {event.productName} {event.rating} of 5{event.status === 'pending' && ' · awaiting approval'}</>,
      search: `${event.name} ${event.productName}`,
    };
    case 'comment': return {
      href: `/admin/blogs/comments/${event.status}`,
      text: <><b>{event.name}</b> commented on {event.postTitle}{event.status === 'pending' && ' · awaiting approval'}</>,
      search: `${event.name} ${event.postTitle}`,
    };
    default: return { href: '/admin', text: 'Activity', search: '' };
  }
}

/** @param {{ events: any[], now: number }} props */
export function ActivityFeed({ events, now }) {
  if (!events.length) return <PanelEmpty title="No activity yet">Orders, enquiries, sign-ups, reviews and comments appear here as they happen.</PanelEmpty>;
  return <ExpandableList items={events} totalLabel="recent events" storageKey="sge.admin.home.activity"
    searchable={(event) => describe(event).search}
    renderRow={(event) => {
      const [Icon, group] = kinds[event.kind];
      const { href, text } = describe(event);
      return <motion.li key={event.id} layout="position" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }}
        className="flex items-start gap-3 px-4 py-2.5">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-background text-muted" aria-hidden="true"><Icon size={14} /></span>
        <div className="min-w-0 flex-1 text-sm">
          <Link href={href} className="hover:underline [&_b]:font-semibold"><span className="sr-only">{group}: </span>{text}</Link>
          <p className="text-xs text-muted"><time dateTime={event.at}>{timeAgo(event.at, now)}</time></p>
        </div>
      </motion.li>;
    }} />;
}
