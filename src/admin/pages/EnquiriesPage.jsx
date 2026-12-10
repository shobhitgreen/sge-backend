import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { canEdit } from '@/lib/areas';
import { Link } from '@/lib/route.jsx';

const root = '/admin/enquiries';
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

function DateStamp({ value }) {
  return <time dateTime={value}>{dateTime.format(new Date(value))}</time>;
}

export function EnquiriesPage({ staff, detail }) {
  if (detail) return <EnquiryDetail key={detail} id={detail} editable={canEdit(staff, 'enquiries')} />;
  return <EnquiryInbox />;
}

function EnquiryInbox() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api(`${root}?page=${page}`).then(
      (data) => { if (active) setResult(data); },
      (failure) => { if (active) setError(failure.message); },
    );
    return () => { active = false; };
  }, [page]);

  function turnPage(next) {
    setResult(null);
    setError('');
    setPage(next);
  }

  return (
    <>
      <PageHeader title="Enquiries" />
      <FormAlert>{error}</FormAlert>
      {!result && !error && <p role="status">Loading Enquiries…</p>}
      {result && !result.enquiries.length && <p className="text-sm text-muted">No Enquiries yet.</p>}
      {result?.enquiries.length > 0 && <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="px-3 py-2">Sender</th>
              <th scope="col" className="px-3 py-2">Received</th>
              <th scope="col" className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {result.enquiries.map((enquiry) => (
              <tr key={enquiry.id} className={!enquiry.readAt ? 'bg-ink/5 font-semibold' : undefined}>
                <td className="px-3 py-3">
                  <Link className="underline" href={`/enquiries/${enquiry.id}`}>{enquiry.name}</Link>
                  <p className="break-all text-muted">{enquiry.email}</p>
                </td>
                <td className="whitespace-nowrap px-3 py-3"><DateStamp value={enquiry.createdAt} /></td>
                <td className="px-3 py-3">{enquiry.handledAt ? 'Handled' : enquiry.readAt ? 'Read' : 'Unread'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      {result && (page > 1 || result.hasMore) && <nav aria-label="Enquiry pages" className="mt-4 flex items-center gap-3">
        <Button disabled={page === 1} onClick={() => turnPage(page - 1)}>Previous</Button>
        <span className="text-sm">Page {page}</span>
        <Button disabled={!result.hasMore} onClick={() => turnPage(page + 1)}>Next</Button>
      </nav>}
    </>
  );
}

function EnquiryDetail({ id, editable }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [noteError, setNoteError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `${root}/${encodeURIComponent(id)}`;

  useEffect(() => {
    let active = true;
    api(`${path}/read`, { method: 'POST' }).then(
      (data) => { if (active) setResult(data); },
      (failure) => { if (active) setError(failure.message); },
    );
    return () => { active = false; };
  }, [path]);

  async function change(action, body, onSaved) {
    setBusy(true);
    setError('');
    setNoteError('');
    setNotice('');
    try { onSaved(await api(`${path}/${action}`, { method: 'POST', body })); }
    catch (failure) {
      if (failure.fields?.text) setNoteError(failure.fields.text);
      else setError(failure.message);
    } finally { setBusy(false); }
  }

  function addNote(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = new FormData(form).get('text');
    change('notes', { text }, ({ note }) => {
      setResult((current) => ({ ...current, notes: [...current.notes, note] }));
      setNotice('Note added.');
      form.reset();
    });
  }

  const enquiry = result?.enquiry;
  return (
    <>
      <PageHeader title={enquiry ? `Enquiry from ${enquiry.name}` : 'Enquiry'}>
        <Link className="text-sm font-semibold underline" href="/enquiries">Back to Enquiries</Link>
      </PageHeader>
      <FormAlert>{error}</FormAlert>
      {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
      {!result && !error && <p role="status">Opening Enquiry…</p>}
      {enquiry && <>
        <p className="break-all text-sm text-muted">{enquiry.email} · <DateStamp value={enquiry.createdAt} /></p>
        <p className="my-4 whitespace-pre-wrap break-words">{enquiry.message}</p>
        {enquiry.handledAt
          ? <p className="text-sm font-semibold">Handled <DateStamp value={enquiry.handledAt} /></p>
          : editable && <Button disabled={busy} onClick={() => change('handle', undefined, ({ enquiry: updated }) => {
            setResult((current) => ({ ...current, enquiry: updated }));
            setNotice('Enquiry marked handled.');
          })}>Mark handled</Button>}
        <section className="mt-8">
          <h2 className="mb-3 font-semibold">Internal notes</h2>
          {result.notes.length === 0 && <p className="text-sm text-muted">No notes yet.</p>}
          <ul className="divide-y divide-border">
            {result.notes.map((note) => <li className="py-3" key={note.id}>
              <p className="text-sm font-semibold">{note.staffName} · <DateStamp value={note.createdAt} /></p>
              <p className="whitespace-pre-wrap break-words">{note.text}</p>
            </li>)}
          </ul>
          {editable && <form className="mt-4 grid max-w-xl gap-2" onSubmit={addNote}>
            <Field label="New internal note" name="text" multiline maxLength={2000} error={noteError} disabled={busy} required />
            <Button type="submit" className="justify-self-start" disabled={busy}>Add note</Button>
          </form>}
        </section>
      </>}
    </>
  );
}
