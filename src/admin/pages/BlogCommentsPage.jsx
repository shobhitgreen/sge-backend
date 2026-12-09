import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button, buttonVariants } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { Link } from '@/lib/route.jsx';

const root = '/admin/blog/comments';
const tabs = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export function BlogCommentsPage({ status }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    api(`${root}?status=${status}&page=${page}`).then((next) => {
      if (!active) return;
      if (!next.comments.length && page > 1) {
        setPage(page - 1);
        return;
      }
      setResult(next);
      setRefreshing(false);
    }, (failure) => {
      if (!active) return;
      setError(failure.message);
      setRefreshing(false);
    });
    return () => { active = false; };
  }, [status, page, reload]);

  async function change(id, { path = '', method, body, notice }) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await api(`${root}/${id}${path}`, { method, body });
      setMessage(notice);
      setRefreshing(true);
      setReload((value) => value + 1);
      return true;
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function turnPage(next) {
    setResult(null);
    setRefreshing(true);
    setError('');
    setMessage('');
    setPage(next);
  }

  const disabled = busy || refreshing;
  return (
    <>
      <PageHeader title="Comment moderation">
        <Link href="/blog" className="text-sm font-semibold underline">Back to Blog</Link>
      </PageHeader>
      <nav aria-label="Comment status" className="mb-5 flex flex-wrap gap-2">
        {Object.entries(tabs).map(([value, label]) => (
          <Link key={value} href={`/blog/comments/${value}`} aria-current={status === value ? 'page' : undefined}
            className={buttonVariants({ variant: status === value ? undefined : 'ghost' })}>{label}</Link>
        ))}
      </nav>
      <FormAlert>{error}</FormAlert>
      {message && <p role="status" className="mb-3 text-sm">{message}</p>}
      {!result && !error && <p role="status">Loading Comments…</p>}
      {result && !result.comments.length && <p className="text-sm text-muted">No {status} Comments.</p>}
      <ul className="divide-y divide-border">
        {result?.comments.map((comment) => (
          <li key={comment.id} className="py-5">
            <h2 className="font-semibold">{comment.post.title}</h2>
            <p className="mt-1 text-sm text-muted">
              {comment.author} · <time dateTime={comment.createdAt}>{dateTime.format(new Date(comment.createdAt))}</time>
              {comment.deactivatedAt && ' · Deactivated Customer'}
            </p>
            <p className="my-3 whitespace-pre-wrap break-words">{comment.text}</p>
            {comment.replies.length > 0 && <ul className="mb-4 space-y-3 border-l border-border pl-4">
              {comment.replies.map((reply) => <li key={reply.id}>
                <p className="text-sm font-semibold">{reply.author} · <time dateTime={reply.createdAt}>{dateTime.format(new Date(reply.createdAt))}</time></p>
                <p className="whitespace-pre-wrap break-words">{reply.text}</p>
              </li>)}
            </ul>}
            <div className="flex flex-wrap gap-2">
              {status !== 'approved' && <Button disabled={disabled} onClick={() => change(comment.id, {
                path: '/status', method: 'PUT', body: { status: 'approved' }, notice: 'Comment approved.',
              })}>Approve</Button>}
              {status !== 'rejected' && <Button disabled={disabled} onClick={() => change(comment.id, {
                path: '/status', method: 'PUT', body: { status: 'rejected' }, notice: 'Comment rejected.',
              })}>Reject</Button>}
              <Button variant="ghost" className="text-red-700" disabled={disabled} onClick={() => {
                if (window.confirm('Delete this Comment and its replies?')) change(comment.id, { method: 'DELETE', notice: 'Comment deleted.' });
              }}>Delete</Button>
            </div>
            <details className="mt-3 max-w-xl">
              <summary className="cursor-pointer text-sm font-semibold">Reply as Shobhit Green Energy</summary>
              <form className="mt-3 grid gap-2" onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const text = new FormData(form).get('text');
                if (await change(comment.id, { path: '/replies', method: 'POST', body: { text }, notice: 'Reply saved.' })) form.reset();
              }}>
                <Field label="Reply" name="text" multiline maxLength={2000} required />
                <Button type="submit" className="justify-self-start" disabled={disabled}>Post reply</Button>
              </form>
            </details>
          </li>
        ))}
      </ul>
      {result && (page > 1 || result.hasNext) && <nav aria-label="Comment pages" className="mt-4 flex items-center gap-3">
        <Button disabled={disabled || page === 1} onClick={() => turnPage(page - 1)}>Previous</Button>
        <span className="text-sm">Page {page}</span>
        <Button disabled={disabled || !result.hasNext} onClick={() => turnPage(page + 1)}>Next</Button>
      </nav>}
    </>
  );
}
