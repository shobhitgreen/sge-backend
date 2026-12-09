import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { canEdit } from '@/lib/areas';
import { Link } from '@/lib/route.jsx';
import { canStaffCancel, nextOrderStatus, orderStatuses } from '../../server/orders/status.js';
import { formatRupees } from '../../server/products/prices.js';

const root = '/admin/orders';
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const statusName = { placed: 'Placed', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
const nextAction = { confirmed: 'Confirm Order', shipped: 'Mark shipped', delivered: 'Mark delivered' };

function useOrders(path) {
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    api(path).then(
      (data) => { if (current) setResult({ path, revision, data }); },
      (error) => { if (current) setResult({ path, revision, error: error.message }); },
    );
    return () => { current = false; };
  }, [path, revision]);
  return { ...(result?.path === path && result.revision === revision ? result : {}), reload: () => setRevision((value) => value + 1) };
}

export function OrdersPage({ staff, detail }) {
  const [filters, setFilters] = useState({ q: '', status: '', page: 1 });
  return detail
    ? <OrderDetails key={detail} number={detail} editable={canEdit(staff, 'orders')} />
    : <OrderList filters={filters} setFilters={setFilters} />;
}

function OrderList({ filters: { q, status, page }, setFilters }) {
  const query = new URLSearchParams({ q, page: String(page) });
  if (status) query.set('status', status);
  const { data, error } = useOrders(`${root}?${query}`);
  return (
    <>
      <PageHeader title="Orders" />
      <form
        role="search"
        className="mb-5 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setFilters({ q: String(form.get('q')).trim(), status: String(form.get('status')), page: 1 });
        }}
      >
        <div className="min-w-56"><Field name="q" label="Order number or Customer" type="search" defaultValue={q} maxLength={254} /></div>
        <label className="grid gap-1.5 text-sm font-semibold">
          Status
          <select name="status" defaultValue={status} className="min-h-11 rounded border border-border bg-background px-3">
            <option value="">All statuses</option>
            {orderStatuses.map((value) => <option key={value} value={value}>{statusName[value]}</option>)}
          </select>
        </label>
        <Button type="submit">Search</Button>
      </form>
      <FormAlert>{error}</FormAlert>
      {!data && !error && <p role="status" className="text-sm text-muted">Loading Orders…</p>}
      {data?.orders.length === 0 && <p role="status" className="text-sm text-muted">No Orders match these filters.</p>}
      {data?.orders.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border">
          {data.orders.map((order) => (
            <li key={order.orderNumber} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div className="min-w-36">
                <Link href={`/orders/${order.orderNumber}`} className="font-semibold underline underline-offset-2">{order.orderNumber}</Link>
                <p className="mt-1 text-muted break-words">{order.customer.name}</p>
              </div>
              <div className="text-right">
                <p>{statusName[order.status]} · {formatRupees(order.totalPaise)}</p>
                <time dateTime={order.placedAt} className="text-muted">{dateTime.format(new Date(order.placedAt))}</time>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || data?.hasMore) && (
        <nav aria-label="Order pages" className="mt-4 flex items-center justify-end gap-3">
          <Button size="sm" disabled={page === 1} onClick={() => setFilters({ q, status, page: page - 1 })}>Previous</Button>
          <span className="text-sm text-muted">Page {page}</span>
          <Button size="sm" disabled={!data?.hasMore} onClick={() => setFilters({ q, status, page: page + 1 })}>Next</Button>
        </nav>
      )}
    </>
  );
}

function OrderDetails({ number, editable }) {
  const path = `${root}/${encodeURIComponent(number)}`;
  const { data, error, reload } = useOrders(path);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState({});
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const order = data?.order;

  async function change(suffix, method, body, success) {
    setPending(true);
    setMessage({});
    try {
      await api(`${path}/${suffix}`, { method, body });
      if (suffix === 'notes') setNote('');
      if (body.status === 'cancelled') { setCancelling(false); setReason(''); }
      setMessage({ success });
      reload();
    } catch (failure) {
      setMessage({ error: failure.message });
      if (failure.status === 409) reload();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Link href="/orders" className="mb-4 inline-block text-sm font-semibold underline underline-offset-2">Back to Orders</Link>
      <PageHeader title={number} description={order && `${order.customer.name} · ${statusName[order.status]}`} />
      <FormAlert>{error ?? message.error}</FormAlert>
      <FormSuccess>{message.success}</FormSuccess>
      {!data && !error && <p role="status" className="text-sm text-muted">Loading Order…</p>}
      {order && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-md border border-border p-4" aria-labelledby="order-summary">
            <h2 className="font-semibold" id="order-summary">Order details</h2>
            <p className="mt-2 text-sm">{order.customer.email} · {order.customer.phone}</p>
            <ul className="my-3 divide-y divide-border text-sm">
              {order.lines.map((line) => <li key={`${line.productId}:${line.packSizeId}`} className="py-2">
                {line.productName}, {line.packSizeLabel} × {line.quantity} · {formatRupees(line.lineTotalPaise)}
              </li>)}
            </ul>
            <p className="font-semibold">{formatRupees(order.totalPaise)} <span className="text-sm font-normal">{order.priceLabel} · Cash on delivery</span></p>
            <p className="mt-3 text-sm">{[
              order.deliveryAddress.recipientName, order.deliveryAddress.line1, order.deliveryAddress.line2,
              order.deliveryAddress.city, order.deliveryAddress.state, order.deliveryAddress.pinCode,
            ].filter(Boolean).join(', ')}</p>
            {order.cancellationReason && <p className="mt-2 text-sm">Cancellation reason · {order.cancellationReason}</p>}
            {editable && canStaffCancel(order.status) && (
              <div className="mt-4">
                {cancelling ? (
                  <form onSubmit={(event) => {
                    event.preventDefault();
                    change('status', 'PUT', { status: 'cancelled', reason }, 'Order cancelled.');
                  }}>
                    <Field name="reason" label="Cancellation reason shown to the Customer" value={reason}
                      onChange={(event) => setReason(event.target.value)} multiline maxLength={500} required />
                    <div className="mt-2 flex gap-2">
                      <Button type="submit" disabled={pending}>Cancel Order</Button>
                      <Button type="button" variant="ghost" disabled={pending} onClick={() => setCancelling(false)}>Keep Order</Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={pending} onClick={() => change('status', 'PUT', { status: nextOrderStatus[order.status] }, 'Order status updated.')}>
                      {nextAction[nextOrderStatus[order.status]]}
                    </Button>
                    <Button variant="ghost" disabled={pending} onClick={() => setCancelling(true)}>Cancel Order</Button>
                  </div>
                )}
              </div>
            )}
          </section>
          <section className="rounded-md border border-border p-4" aria-labelledby="order-history">
            <h2 id="order-history" className="font-semibold">Status history</h2>
            <ol className="mt-2 divide-y divide-border text-sm">
              {data.history.map((event) => <li key={event.id} className="py-2">
                <p>{statusName[event.status]} · {event.actorName} ({event.actorType === 'staff' ? 'Staff member' : 'Customer'})</p>
                <time dateTime={event.changedAt} className="text-muted">{dateTime.format(new Date(event.changedAt))}</time>
                {event.reason && <p className="break-words">{event.reason}</p>}
              </li>)}
            </ol>
          </section>
          <section className="rounded-md border border-border p-4 lg:col-span-2" aria-labelledby="internal-notes">
            <h2 id="internal-notes" className="font-semibold">Internal notes</h2>
            {!data.notes.length && <p className="mt-2 text-sm text-muted">No notes yet.</p>}
            <ul className="mt-2 divide-y divide-border text-sm">
              {data.notes.map((note) => <li key={note.id} className="py-2">
                <p className="font-semibold">{note.staffName} · {dateTime.format(new Date(note.createdAt))}</p>
                <p className="whitespace-pre-wrap break-words">{note.text}</p>
              </li>)}
            </ul>
            {editable && <form className="mt-3 max-w-lg" onSubmit={(event) => {
              event.preventDefault();
              change('notes', 'POST', { text: note }, 'Internal note added.');
            }}>
              <Field name="text" label="Add an internal note" value={note}
                onChange={(event) => setNote(event.target.value)} multiline maxLength={2000} required />
              <Button className="mt-2" type="submit" disabled={pending}>Add note</Button>
            </form>}
          </section>
        </div>
      )}
    </>
  );
}
