import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button, buttonVariants } from '@/components/ui/button.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { useAdminQuery } from '@/lib/admin-query.js';
import { canEdit } from '@/lib/areas';
import { Link } from '@/lib/route.jsx';

const root = '/admin/products/reviews';
const tabs = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

/** Customer Product reviews by status. Viewing needs Products View; changes need Products Edit. */
export function ProductReviewsPage({ staff, status }) {
  const editable = canEdit(staff, 'products');
  const [page, setPage] = useState(1);
  const [mutationError, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const query = useAdminQuery(`${root}?status=${status}&page=${page}`, 'Review moderation');
  const result = query.data;
  const error = mutationError || query.error?.message;
  const refreshing = query.isFetching;
  const products = useAdminQuery('/admin/products', 'Review product names');
  const names = Object.fromEntries((products.data?.products ?? []).map(({ id, draft }) => [id, draft.name]));
  useEffect(() => {
    if (page > 1 && query.error?.fields?.page) setPage(page - 1);
  }, [page, query.error]);

  async function change(id, { path = '', method, body, notice }) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await api(`${root}/${id}${path}`, { method, body });
      setMessage(notice);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function turnPage(next) {
    setError('');
    setMessage('');
    setPage(next);
  }

  const disabled = busy || refreshing;
  return (
    <>
      <PageHeader title="Review moderation" description="Customer reviews show on the Product page only after they are approved. An edited review comes back here as Pending.">
        <Link href="/admin/products" className="text-sm font-semibold underline">Back to Products</Link>
      </PageHeader>
      <nav aria-label="Review status" className="mb-5 flex flex-wrap gap-2">
        {Object.entries(tabs).map(([value, label]) => (
          <Link key={value} href={`/admin/products/reviews/${value}`} aria-current={status === value ? 'page' : undefined}
            className={buttonVariants({ variant: status === value ? undefined : 'ghost' })}>{label}</Link>
        ))}
      </nav>
      <FormAlert>{error}</FormAlert>
      {message && <p role="status" className="mb-3 text-sm">{message}</p>}
      {!result && !error && <p role="status">Loading reviews…</p>}
      {result && <p className="mb-3 text-sm text-muted">{result.total} {status} {result.total === 1 ? 'review' : 'reviews'}.</p>}
      {result && !result.reviews.length && <p className="text-sm text-muted">No {status} reviews.</p>}
      <ul className="divide-y divide-border">
        {result?.reviews.map((review) => (
          <li key={review.id} className="py-5">
            <h2 className="font-semibold">
              <Link href={`/admin/products/${review.productId}`} className="hover:underline">{names[review.productId] ?? 'Product'}</Link>
            </h2>
            <p className="mt-1 text-sm text-muted">
              <span aria-hidden="true" className="text-amber-600">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span>
              <span className="sr-only">Rated {review.rating} out of 5</span>
              {' · '}<time dateTime={review.createdAt}>{dateTime.format(new Date(review.createdAt))}</time>
              {review.updatedAt && dateTime.format(new Date(review.updatedAt)) !== dateTime.format(new Date(review.createdAt)) && <> · edited <time dateTime={review.updatedAt}>{dateTime.format(new Date(review.updatedAt))}</time></>}
              {' · '}{review.verifiedPurchase ? 'Verified purchase' : 'Not a verified purchase'}
              {' · '}<Link href={`/admin/customers/${review.customerId}`} className="underline">Customer</Link>
            </p>
            <p className="mt-3 font-semibold">{review.title}</p>
            <p className="my-2 whitespace-pre-wrap break-words">{review.comment}</p>
            {review.images.length > 0 && (
              <ul className="my-3 flex flex-wrap gap-3" aria-label="Review photos">
                {review.images.map((image) => (
                  <li key={image.id}>
                    <a href={image.sizes.large?.url ?? image.sizes.small.url} target="_blank" rel="noreferrer">
                      <img src={image.sizes.small.url} alt={image.alt} loading="lazy" className="h-20 w-28 rounded object-cover" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {editable && (
              <div className="mt-3 flex flex-wrap gap-2">
                {status !== 'approved' && <Button disabled={disabled} onClick={() => change(review.id, {
                  path: '/status', method: 'PUT', body: { status: 'approved' }, notice: 'Review approved. It now shows on the Product page.',
                })}>Approve</Button>}
                {status !== 'rejected' && <Button disabled={disabled} onClick={() => change(review.id, {
                  path: '/status', method: 'PUT', body: { status: 'rejected' }, notice: 'Review rejected. It is hidden from the website.',
                })}>Reject</Button>}
                <Button variant="ghost" className="text-red-700" disabled={disabled} onClick={() => {
                  if (window.confirm('Delete this review and its helpful votes? This cannot be undone.')) change(review.id, { method: 'DELETE', notice: 'Review deleted.' });
                }}>Delete</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {result && result.pages > 1 && <nav aria-label="Review pages" className="mt-4 flex items-center gap-3">
        <Button disabled={disabled || page === 1} onClick={() => turnPage(page - 1)}>Previous</Button>
        <span className="text-sm">Page {page} of {result.pages}</span>
        <Button disabled={disabled || page >= result.pages} onClick={() => turnPage(page + 1)}>Next</Button>
      </nav>}
    </>
  );
}
