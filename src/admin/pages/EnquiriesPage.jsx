import { useEffect, useRef, useState } from 'react';
import { CollectionView } from '@/components/CollectionView.jsx';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { matchingAdminData, updateDashboardCount } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { canEdit } from '@/lib/areas';
import { Link, listFilters, queryHref } from '@/lib/route.jsx';

const root = '/admin/enquiries';
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

function DateStamp({ value }) {
  return <time dateTime={value}>{dateTime.format(new Date(value))}</time>;
}

const getName = (row) => row.name;
const state = ({ readAt, handledAt }) => handledAt ? 'Handled' : readAt ? 'Read' : 'Unread';
const statuses = ['Unread', 'Read', 'Handled'];
const columns = [
  { key: 'name', label: 'Sender', value: getName, required: true, render: (row, href) => <Link className="font-semibold underline" href={href}>{row.name}</Link> },
  { key: 'email', label: 'Email', value: (row) => row.email },
  { key: 'received', label: 'Received', value: (row) => row.createdAt, render: (row) => <DateStamp value={row.createdAt} /> },
  { key: 'status', label: 'Status', value: state },
];
const filters = [{ key: 'status', label: 'Status', all: 'All statuses', options: statuses.map((value) => ({ value, label: value })), match: (row, value) => state(row) === value }];

export function EnquiriesPage({ staff, detail, searchParams }) {
  if (detail) return <EnquiryDetail key={detail} id={detail} back={queryHref(root, Object.fromEntries(searchParams))} editable={canEdit(staff, 'enquiries')} />;
  return <EnquiryInbox staff={staff} params={searchParams} />;
}

function EnquiryInbox({ staff, params }) {
  const { page } = listFilters(params);
  const query = useAdminQuery(`${root}?page=${page}`, 'Enquiry inbox');
  const { data } = query;
  const error = query.error?.message;
  return <>
    <PageHeader title="Enquiries" />
    <FormAlert>{error}</FormAlert>
    <CollectionView label="Enquiries" staff={staff} path={root} params={params} columns={columns} rows={data?.enquiries} error={error}
      getName={getName} getHref={({ id }) => root + '/' + id} filters={filters}
      searchText={(row) => [row.name, row.email].join(' ')} paging={{ hasMore: data?.hasMore, localSearch: true }}
      renderCard={(row) => <p className="break-all text-sm text-muted">{row.email} · {state(row)}</p>} />
  </>;
}

function EnquiryDetail({ id, editable, back }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [noteError, setNoteError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `${root}/${encodeURIComponent(id)}`;
  const opening = useRef(null);

  useEffect(() => {
    let active = true;
    if (!opening.current) {
      const before = matchingAdminData(root).flatMap(({ enquiries = [] }) => enquiries).find((enquiry) => enquiry.id === id);
      opening.current = api(`${path}/read`, { method: 'POST' }).then((data) => {
        updateDashboardCount('unreadEnquiries', before ? (before.readAt ? 0 : -1) : undefined);
        return data;
      });
    }
    opening.current.then(
      (data) => { if (active) setResult(data); },
      (failure) => { if (active) setError(failure.message); },
    );
    return () => { active = false; };
  }, [id, path]);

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
        <Link className="text-sm font-semibold underline" href={back}>Back to Enquiries</Link>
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
