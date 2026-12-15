import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { CollectionView } from '@/components/CollectionView.jsx';
import { OrderStatusBadge, OrderStatusDialog, orderStatusAction, orderStatusName } from '@/components/OrderStatusDialog.jsx';
import { ActionMenu, MenuItem } from '@/components/ui/action-menu.jsx';
import { Skeleton, Tabs, Toast } from '@/components/ui/admin-primitives.jsx';
import { Button, buttonVariants } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { matchingAdminData } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { canEdit } from '@/lib/areas';
import { Link, listFilters, queryHref } from '@/lib/route.jsx';
import { canStaffCancel, nextOrderStatus, orderStatuses } from '../../server/orders/status.js';
import { formatRupees } from '../../server/products/prices.js';

const root = '/admin/orders';
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

function OrderTime({ value }) {
  return <time dateTime={value}>{dateTime.format(new Date(value))}</time>;
}

function useOrders(path, number) {
  const query = useAdminQuery(path, number ? 'Order details' : 'Order queue', number ? {
    refetchOnMount: 'always',
    placeholderData: () => {
      const summary = matchingAdminData(root).flatMap(({ orders = [] }) => orders).find(({ orderNumber }) => orderNumber === number);
      return summary ? { summary } : undefined;
    },
  } : {});
  return {
    data: query.data, refreshing: query.isFetching, reload: query.refetch,
    error: query.error?.message, notFound: query.error?.status === 404,
  };
}

const orderName = (order) => order.orderNumber;
const orderColumns = [
  { key: 'number', label: 'Order', value: orderName, required: true, render: (order, href) => <Link href={href} className="font-mono font-semibold underline underline-offset-2">{order.orderNumber}</Link> },
  { key: 'name', label: 'Customer', value: (order) => order.customer.name, render: ({ customer }) => <span className="block max-w-52 wrap-break-word whitespace-normal">{customer.name}</span> },
  { key: 'status', label: 'Fulfillment', value: (order) => orderStatusName[order.status], render: (order) => <OrderStatusBadge status={order.status} /> },
  { key: 'date', label: 'Placed (IST)', value: (order) => order.placedAt, render: (order) => <OrderTime value={order.placedAt} /> },
  { key: 'total', label: 'Total', value: (order) => order.totalPaise / 100, numeric: true, render: (order) => formatRupees(order.totalPaise) },
];

function ordersPath({ q, status, page }) {
  const query = new URLSearchParams({ q, page: String(page) });
  if (status) query.set('status', status);
  return `${root}?${query}`;
}

export function OrdersPage({ staff, detail, searchParams, newOrderCount }) {
  return detail
    ? <OrderDetails key={detail} number={detail} back={queryHref(root, Object.fromEntries(searchParams))} editable={canEdit(staff, 'orders')} />
    : <OrderList staff={staff} params={searchParams} newOrderCount={newOrderCount} />;
}

function OrderList({ staff, params, newOrderCount }) {
  const { q, page } = listFilters(params);
  const requested = params.get('status');
  const status = orderStatuses.includes(requested) ? requested : '';
  const list = useOrders(ordersPath({ q, status, page }));
  const [transition, setTransition] = useState(null);
  const [notice, setNotice] = useState(null);
  const editable = canEdit(staff, 'orders');
  const href = (next) => queryHref(root, { ...Object.fromEntries(params), status: next, page: '' });
  const tabs = ['', ...orderStatuses].map((id) => {
    const label = id === 'placed' && newOrderCount != null ? `Placed (${newOrderCount})` : orderStatusName[id] ?? 'All orders';
    return { id, label, href: href(id), as: Link };
  });

  function openTransition(order, target) {
    setNotice(null);
    setTransition({ order, target });
  }

  return <>
    <PageHeader title="Orders" description="Search by order number, customer name, email, or phone. Choose a fulfillment stage to work through its queue." />
    <Tabs panelId="Fulfillment status" value={status} tabs={tabs} />
    <LoadFailure request={list} />
    <ActionFeedback notice={notice} />
    <CollectionView label="Orders" staff={staff} path={root} params={params} columns={orderColumns} getName={orderName}
      calendarDate={(order) => order.placedAt} getHref={(order) => root + '/' + encodeURIComponent(order.orderNumber)}
      rows={list.data?.orders.map((order) => ({ ...order, id: order.orderNumber }))}
      error={list.error} busy={list.refreshing} paging={{ hasMore: list.data?.hasMore }} pageExport filterAction="Search"
      emptyAction={status && <Link href={href('')} className="text-sm font-semibold underline">View all orders</Link>}
      renderActions={editable ? (order) => canStaffCancel(order.status) && !list.refreshing && !list.error && <ActionMenu label={`Actions for ${order.orderNumber}`}>
        <MenuItem onSelect={() => openTransition(order, nextOrderStatus[order.status])}>{orderStatusAction[nextOrderStatus[order.status]]}</MenuItem>
        <MenuItem danger onSelect={() => openTransition(order, 'cancelled')}>Cancel order</MenuItem>
      </ActionMenu> : undefined}
      renderCard={(order) => <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <OrderStatusBadge status={order.status} /><span className="font-bold tabular-nums">{formatRupees(order.totalPaise)}</span>
        </div>
        <p className="break-words text-sm">{order.customer.name}</p>
        <p className="text-xs text-muted"><OrderTime value={order.placedAt} /> IST</p>
      </div>} />
    {transition && <OrderStatusDialog {...transition} onClose={() => setTransition(null)} onRefresh={list.reload}
      onDone={(text, error) => { setNotice({ text, error }); setTransition(null); }} />}
  </>;
}

function LoadFailure({ request }) {
  if (!request.error) return null;
  return <div className="mb-3 grid justify-items-start gap-2">
    <FormAlert>{request.error}</FormAlert>
    {!request.notFound && <Button type="button" size="sm" disabled={request.refreshing} onClick={request.reload}>Retry</Button>}
  </div>;
}

function ActionFeedback({ notice }) {
  const feedback = useRef(null);
  useEffect(() => {
    if (notice) feedback.current?.focus();
  }, [notice]);
  return notice && <div ref={feedback} tabIndex={-1} className="mb-3 scroll-mt-18">
    <Toast error={notice.error}>{notice.text}</Toast>
  </div>;
}

function OrderDetails({ number, editable, back }) {
  const path = `${root}/${encodeURIComponent(number)}`;
  const request = useOrders(path, number);
  const { data, error, refreshing, reload } = request;
  const [transition, setTransition] = useState(null);
  const [notice, setNotice] = useState(null);
  const order = data?.order;
  const summary = order ?? data?.summary;
  const next = order && nextOrderStatus[order.status];

  function openTransition(status) {
    setNotice(null);
    setTransition({ order, target: status });
  }

  return <>
    <Link href={back} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink hover:underline">
      <ArrowLeft size={16} aria-hidden="true" />Back to orders
    </Link>
    <PageHeader title={number} description={summary && <>Placed <OrderTime value={summary.placedAt} /> IST</>}>
      {order && <>
        <OrderStatusBadge status={order.status} />
        <a href={`/api${path}/invoice`} download className={buttonVariants({ size: 'sm' })}>
          <Download size={16} aria-hidden="true" />Draft invoice
        </a>
        {editable && next && <Button type="button" size="sm" variant="primary" disabled={refreshing || Boolean(error)} onClick={() => openTransition(next)}>
          {orderStatusAction[next]}
        </Button>}
      </>}
    </PageHeader>
    <LoadFailure request={request} />
    <ActionFeedback notice={notice} />
    {!order && !error && <Skeleton label="Loading order details…" />}
    {order && <>
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.8fr)_minmax(17rem,1fr)] xl:grid-rows-[min-content_min-content_1fr]">
        <OrderItems order={order} />
        <div className="grid min-w-0 gap-3 xl:row-span-3">
          <OrderPanel id="order-payment" title="Payment">
            <dl className="grid gap-2 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-1"><dt className="text-muted">Method</dt><dd className="font-semibold">{order.paymentMethod === 'cash-on-delivery' ? 'Cash on delivery' : 'Not recorded'}</dd></div>
            </dl>
          </OrderPanel>
          <OrderContact order={order} />
        </div>
        <OrderHistory history={data.history} order={order} />
        <OrderNotes notes={data.notes} editable={editable} path={path} />
      </div>
      {editable && canStaffCancel(order.status) && <section className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-panel p-4" aria-labelledby="cancel-order-heading">
        <div>
          <h2 id="cancel-order-heading" className="font-bold">Cancellation</h2>
          <p className="text-sm text-muted">The customer sees the cancellation reason. Reserved stock returns automatically.</p>
        </div>
        <Button type="button" size="sm" variant="danger" disabled={refreshing || Boolean(error)} onClick={() => openTransition('cancelled')}>Cancel order</Button>
      </section>}
    </>}
    {transition && <OrderStatusDialog {...transition} onClose={() => setTransition(null)} onRefresh={reload}
      onDone={(text, error) => { setNotice({ text, error }); setTransition(null); }} />}
  </>;
}

function OrderPanel({ id, title, detail, children }) {
  return <section className="grid min-w-0 content-start gap-3 rounded-md border border-border bg-panel p-4" aria-labelledby={id}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id={id} className="text-base font-bold">{title}</h2>{detail}
    </div>
    {children}
  </section>;
}

function OrderItems({ order }) {
  const packs = order.lines.reduce((sum, line) => sum + line.quantity, 0);
  return <OrderPanel id="order-items" title="Items" detail={<p className="text-sm text-muted">{order.lines.length} {order.lines.length === 1 ? 'line' : 'lines'} · {packs} {packs === 1 ? 'pack' : 'packs'}</p>}>
    <ul className="divide-y divide-border border-y border-border">
      {order.lines.map((line) => <li key={`${line.productId}:${line.packSizeId}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3">
        <div className="min-w-0">
          <p className="wrap-break-word text-sm font-semibold">{line.productName}</p>
          <p className="mt-0.5 text-xs text-muted">{line.packSizeLabel} · Qty {line.quantity}{line.unitPricePaise != null && ` × ${formatRupees(line.unitPricePaise)}`}</p>
        </div>
        <p className="text-sm font-semibold tabular-nums">{formatRupees(line.lineTotalPaise)}</p>
      </li>)}
    </ul>
    <dl className="flex flex-wrap items-start justify-between gap-2">
      <div><dt className="text-sm font-bold">Order total</dt><dd className="text-xs text-muted">{order.priceLabel}</dd></div>
      <dd className="text-xl font-bold tabular-nums">{formatRupees(order.totalPaise)}</dd>
    </dl>
  </OrderPanel>;
}

function OrderContact({ order }) {
  const { customer, deliveryAddress: address } = order;
  const location = [address.city, address.state, address.pinCode].filter(Boolean).join(', ');
  return <OrderPanel id="order-contact" title="Customer & delivery">
    <div className="grid gap-1 text-sm">
      <p className="font-semibold">{customer.name}</p>
      {customer.email && <a className="wrap-break-word text-muted underline underline-offset-2" href={`mailto:${customer.email}`}>{customer.email}</a>}
      {customer.phone && <a className="text-muted underline underline-offset-2" href={`tel:${customer.phone.replace(/[^+\d]/g, '')}`}>{customer.phone}</a>}
    </div>
    <div className="border-t border-border pt-3 text-sm">
      <h3 className="mb-1 font-semibold">Delivery address</h3>
      <address className="wrap-break-word not-italic text-muted">
        {[address.recipientName, address.line1, address.line2, location].filter(Boolean).map((line, index) => <div key={index}>{line}</div>)}
      </address>
    </div>
  </OrderPanel>;
}

function OrderHistory({ history, order }) {
  const cancellationInHistory = history.some(({ status, reason }) => status === 'cancelled' && reason);
  return <OrderPanel id="order-history" title="Fulfillment history">
    {!history.length && <p className="text-sm text-muted">No status events recorded.</p>}
    <ol className="space-y-3 border-l border-border-strong pl-4">
      {history.toReversed().map((event) => <li key={event.id} className="relative grid justify-items-start gap-1.5 py-1">
        <span className="absolute top-3 -left-[21px] size-2.5 rounded-full border border-border-strong bg-panel" aria-hidden="true" />
        <OrderStatusBadge status={event.status} />
        <p className="text-xs text-muted"><OrderTime value={event.changedAt} /> IST · {event.actorName} ({event.actorType === 'staff' ? 'Staff' : 'Customer'})</p>
        {event.reason && <p className="wrap-break-word whitespace-pre-wrap text-sm"><span className="font-semibold">Customer-visible reason: </span>{event.reason}</p>}
      </li>)}
    </ol>
    {order.cancellationReason && !cancellationInHistory && <p className="wrap-break-word text-sm"><span className="font-semibold">Customer-visible reason: </span>{order.cancellationReason}</p>}
  </OrderPanel>;
}

function OrderNotes({ notes, editable, path }) {
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState({});

  async function addNote(event) {
    event.preventDefault();
    if (!note.trim() || pending) return;
    setPending(true);
    setMessage({});
    try {
      await api(`${path}/notes`, { method: 'POST', body: { text: note.trim() } });
      setNote('');
      setMessage({ success: 'Internal note added.' });
    } catch (failure) {
      setMessage({ error: failure.fields?.text ?? failure.message });
    } finally {
      setPending(false);
    }
  }

  return <OrderPanel id="internal-notes" title="Internal notes">
    {!notes.length && <p className="text-sm text-muted">No notes yet.</p>}
    {notes.length > 0 && <ul className="divide-y divide-border">
      {notes.toReversed().map((note) => <li key={note.id} className="py-2">
        <p className="text-xs text-muted"><span className="font-semibold text-ink">{note.staffName}</span> · <OrderTime value={note.createdAt} /> IST</p>
        <p className="mt-1 wrap-break-word whitespace-pre-wrap text-sm">{note.text}</p>
      </li>)}
    </ul>}
    {editable && <form className="grid gap-2 border-t border-border pt-3" onSubmit={addNote}>
      <Field name="text" label="Add an internal note" value={note} onChange={(event) => setNote(event.target.value)}
        multiline maxLength={2000} className="min-h-20" hint="Visible to staff only." required disabled={pending} />
      <FormAlert>{message.error}</FormAlert>
      <FormSuccess>{message.success}</FormSuccess>
      <Button className="justify-self-start" size="sm" type="submit" disabled={pending || !note.trim()}>{pending ? 'Saving…' : 'Add note'}</Button>
    </form>}
  </OrderPanel>;
}
