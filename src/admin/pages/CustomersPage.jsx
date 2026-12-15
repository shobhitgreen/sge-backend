import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { CollectionView } from '@/components/CollectionView.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { matchingAdminData } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { canEdit } from '@/lib/areas';
import { Link, listFilters, queryHref } from '@/lib/route.jsx';
import { formatRupees } from '../../server/products/prices.js';

const endpoint = '/admin/customers';
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function useCustomerRequest(path, id) {
  const query = useAdminQuery(path, id ? 'Customer details' : 'Customer directory', id ? {
    refetchOnMount: 'always',
    placeholderData: () => {
      const summary = matchingAdminData(endpoint).flatMap(({ customers = [] }) => customers).find((record) => record.id === id);
      return summary ? { summary } : undefined;
    },
  } : {});
  return { data: query.data, error: query.error?.message };
}

const customerName = (customer) => customer.name;
const customerState = (customer) => customer.deactivatedAt ? 'Deactivated' : 'Active';
const customerColumns = [
  { key: 'name', label: 'Name', value: customerName, required: true, render: (customer, href) => <Link href={href} className="font-semibold underline">{customer.name}</Link> },
  { key: 'email', label: 'Email', value: (customer) => customer.email },
  { key: 'phone', label: 'Phone', value: (customer) => customer.phone },
  { key: 'status', label: 'Status', value: customerState, render: (customer) => <CustomerStatus customer={customer} /> },
  { key: 'joined', label: 'Joined', value: (customer) => customer.createdAt, render: (customer) => customer.createdAt ? dateFormat.format(new Date(customer.createdAt)) : '—' },
];

export function CustomersPage({ staff, detail, searchParams }) {
  return detail
    ? <CustomerDetails key={detail} id={detail} back={queryHref(endpoint, Object.fromEntries(searchParams))} editable={canEdit(staff, 'customers')} />
    : <CustomerDirectory staff={staff} params={searchParams} />;
}

function CustomerDirectory({ staff, params }) {
  const { q, page } = listFilters(params);
  const query = new URLSearchParams({ q, page: String(page) });
  const { data, error } = useCustomerRequest(`${endpoint}?${query}`);
  return <>
    <PageHeader title="Customers" />
    <FormAlert>{error}</FormAlert>
    <CollectionView label="Customers" staff={staff} path={endpoint} params={params} columns={customerColumns} rows={data?.customers} error={error}
      getName={customerName} getHref={(customer) => endpoint + '/' + customer.id} paging={{ hasMore: data?.hasMore }}
      renderCard={(customer) => <><p className="break-all text-sm text-muted">{customer.email}</p><CustomerStatus customer={customer} /></>} />
  </>;
}

function CustomerStatus({ customer }) {
  return <span className="inline-flex rounded border border-border px-2 py-1 text-xs font-semibold">
    {customer.deactivatedAt ? 'Deactivated' : 'Active'}
  </span>;
}

function CustomerDetails({ id, editable, back }) {
  const path = `${endpoint}/${encodeURIComponent(id)}`;
  const { data, error } = useCustomerRequest(path, id);
  const [updated, setUpdated] = useState(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState({});
  const customer = updated ?? data?.customer;

  async function changeAccess() {
    const restoring = Boolean(customer.deactivatedAt);
    if (!restoring && !window.confirm(`Deactivate ${customer.name}? They will be signed out of every device.`)) return;
    setPending(true);
    setMessage({});
    try {
      const { customer: changed } = await api(`${path}/${restoring ? 'reactivate' : 'deactivate'}`, { method: 'POST' });
      setUpdated(changed);
      setMessage({ success: restoring ? `${changed.name} can sign in again.` : `${changed.name} has been signed out on all devices.` });
    } catch (failure) {
      setMessage({ error: failure.message });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Link href={back} className="mb-4 inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-2">
        <ArrowLeft className="size-4" aria-hidden="true" />Back to Customers
      </Link>
      <PageHeader title={customer?.name ?? data?.summary?.name ?? 'Customer'}>
        {customer && editable && (
          <Button type="button" disabled={pending} onClick={changeAccess}>
            {pending ? 'Saving…' : customer.deactivatedAt ? 'Reactivate' : 'Deactivate'}
          </Button>
        )}
      </PageHeader>
      <FormAlert>{error ?? message.error}</FormAlert>
      <FormSuccess>{message.success}</FormSuccess>
      {!customer && !error && <p role="status" className="text-sm text-muted">Loading Customer…</p>}
      {customer && (
        <div className="grid gap-4">
          <section aria-label="Customer details" className="rounded-md border border-border p-4">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div><dt className="text-sm text-muted">Email</dt><dd className="break-all">{customer.email}</dd></div>
              <div><dt className="text-sm text-muted">Phone</dt><dd>{customer.phone}</dd></div>
              <div><dt className="text-sm text-muted">Joined</dt><dd>{dateFormat.format(new Date(customer.createdAt))}</dd></div>
              <div><dt className="mb-1 text-sm text-muted">Status</dt><dd><CustomerStatus customer={customer} /></dd></div>
            </dl>
          </section>
          <section aria-labelledby="delivery-addresses" className="rounded-md border border-border p-4">
            <h2 id="delivery-addresses" className="font-semibold">Delivery addresses</h2>
            {data.addresses.length === 0 ? <p className="mt-2 text-sm text-muted">No saved delivery addresses.</p> : (
              <ul className="mt-2 grid gap-3 sm:grid-cols-2">
                {data.addresses.map((address) => (
                  <li key={address.id} className="rounded border border-border p-3 text-sm">
                    <p className="font-semibold">{address.recipientName}</p>
                    <p>{[address.line1, address.line2, address.city, address.state, address.pinCode].filter(Boolean).join(', ')}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="customer-orders" className="rounded-md border border-border p-4">
            <h2 id="customer-orders" className="font-semibold">Orders</h2>
            {data.orders.length === 0 ? <p className="mt-2 text-sm text-muted">No Orders yet.</p> : (
              <ul className="mt-2 divide-y divide-border">
                {data.orders.map((order) => <CustomerOrder key={order.orderNumber} order={order} />)}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function CustomerOrder({ order }) {
  const { recipientName, line1, line2, city, state, pinCode } = order.deliveryAddress;
  return (
    <li className="py-2">
      <details>
        <summary className="cursor-pointer py-1 text-sm">
          <span className="font-semibold">{order.orderNumber}</span>{' · '}
          <span className="capitalize">{order.status}</span>{' · '}
          {formatRupees(order.totalPaise)} {order.priceLabel}{' · '}
          {dateFormat.format(new Date(order.placedAt))}
        </summary>
        <ul className="mt-2 grid gap-1 text-sm">
          {order.lines.map((line) => (
            <li key={`${line.productId}:${line.packSizeId}`}>
              {line.productName}, {line.packSizeLabel} × {line.quantity} · {formatRupees(line.lineTotalPaise)}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-muted">Delivery to {[recipientName, line1, line2, city, state, pinCode].filter(Boolean).join(', ')}</p>
        {order.cancellationReason && <p className="mt-1 text-sm text-muted">Cancellation reason · {order.cancellationReason}</p>}
      </details>
    </li>
  );
}
