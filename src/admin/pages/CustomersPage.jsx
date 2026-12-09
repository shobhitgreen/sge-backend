import { useEffect, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { canEdit } from '@/lib/areas';
import { Link } from '@/lib/route.jsx';
import { formatRupees } from '../../server/products/prices.js';

const endpoint = '/admin/customers';
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function useCustomerRequest(path) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let current = true;
    api(path).then(
      (data) => { if (current) setResult({ path, data }); },
      (error) => { if (current) setResult({ path, error: error.message }); },
    );
    return () => { current = false; };
  }, [path]);
  return result?.path === path ? result : {};
}

export function CustomersPage({ staff, detail }) {
  const [directory, setDirectory] = useState({ q: '', page: 1 });
  return detail
    ? <CustomerDetails key={detail} id={detail} editable={canEdit(staff, 'customers')} />
    : <CustomerDirectory filter={directory} setFilter={setDirectory} />;
}

function CustomerDirectory({ filter: { q, page }, setFilter }) {
  const query = new URLSearchParams({ q, page: String(page) });
  const { data, error } = useCustomerRequest(`${endpoint}?${query}`);

  function search(event) {
    event.preventDefault();
    const searchText = new FormData(event.currentTarget).get('q');
    setFilter({ q: String(searchText ?? '').trim(), page: 1 });
  }

  return (
    <>
      <PageHeader title="Customers" />
      <form onSubmit={search} role="search" className="mb-5 flex max-w-lg flex-wrap items-end gap-2">
        <div className="min-w-52 flex-1">
          <Field label="Search by name, email or phone" name="q" type="search" defaultValue={q} maxLength={254} autoComplete="off" />
        </div>
        <Button type="submit"><Search className="size-4" aria-hidden="true" />Search</Button>
      </form>
      <FormAlert>{error}</FormAlert>
      {!data && !error && <p role="status" className="text-sm text-muted">Loading Customers…</p>}
      {data?.customers.length === 0 && (
        <p role="status" className="text-sm text-muted">{q ? 'No Customers match your search.' : 'No Customers to display.'}</p>
      )}
      {data?.customers.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <caption className="sr-only">Customers</caption>
            <thead className="border-b border-border bg-background">
              <tr>
                <th scope="col" className="p-3">Name</th>
                <th scope="col" className="p-3">Email</th>
                <th scope="col" className="p-3">Phone</th>
                <th scope="col" className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.customers.map((customer) => (
                <tr key={customer.id}>
                  <th scope="row" className="p-3 font-semibold">
                    <Link href={`/customers/${customer.id}`} className="underline underline-offset-2">{customer.name}</Link>
                  </th>
                  <td className="p-3 break-all">{customer.email}</td>
                  <td className="p-3 whitespace-nowrap">{customer.phone}</td>
                  <td className="p-3"><CustomerStatus customer={customer} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(page > 1 || data?.hasMore) && (
        <nav aria-label="Customer pages" className="mt-4 flex items-center justify-end gap-3">
          <Button type="button" size="sm" disabled={page === 1} onClick={() => setFilter({ q, page: page - 1 })}>Previous</Button>
          <span className="text-sm text-muted">Page {page}</span>
          <Button type="button" size="sm" disabled={!data?.hasMore} onClick={() => setFilter({ q, page: page + 1 })}>Next</Button>
        </nav>
      )}
    </>
  );
}

function CustomerStatus({ customer }) {
  return <span className="inline-flex rounded border border-border px-2 py-1 text-xs font-semibold">
    {customer.deactivatedAt ? 'Deactivated' : 'Active'}
  </span>;
}

function CustomerDetails({ id, editable }) {
  const path = `${endpoint}/${encodeURIComponent(id)}`;
  const { data, error } = useCustomerRequest(path);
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
      <Link href="/customers" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-2">
        <ArrowLeft className="size-4" aria-hidden="true" />Back to Customers
      </Link>
      <PageHeader title={customer?.name ?? 'Customer'}>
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
