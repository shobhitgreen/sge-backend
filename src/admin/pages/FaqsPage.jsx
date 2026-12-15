import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { EmptyState, Tabs } from '@/components/ui/admin-primitives.jsx';
import { PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { EditorForm, useContentEdits } from '@/components/ui/editor.jsx';
import { controlClass, Field } from '@/components/ui/field.jsx';
import { PublishableView } from '@/components/PublishableView.jsx';
import { RouteState } from '@/pages/RouteState.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { useAdminQuery } from '@/lib/admin-query.js';
import { canEdit, canView } from '@/lib/areas';
import { PageSeoReference } from '@/components/SeoFields.jsx';
import { formErrors } from '@/lib/form-errors';
import { Link, navigate, queryHref } from '@/lib/route.jsx';
import { maxAnswerLength, maxQuestionLength } from '../../server/faqs/limits.js';

const placeGroups = [
  { id: 'general', label: 'General', matches: (place) => !place.includes(':') },
  { id: 'product', label: 'Product', matches: (place) => place.startsWith('product:') },
  { id: 'project', label: 'Project', matches: (place) => place.startsWith('project:') },
];

/** @param {{ staff: object, detail: string }} props `detail` is the FAQ place in the address, such as `general`. */
export function FaqsPage({ staff, detail, searchParams }) {
  const editable = canEdit(staff, 'faqs');
  const pickerId = useId();
  const query = useAdminQuery('/admin/faqs/places', 'FAQ places');
  const places = query.data?.places;
  const loadError = query.error?.message;

  const requested = searchParams.get('place') ?? detail;
  const scope = placeGroups.find(({ id }) => id === searchParams.get('scope'))
    ?? placeGroups.find(({ matches }) => requested && matches(requested)) ?? placeGroups[0];
  const inScope = places?.filter(({ place }) => scope.matches(place)) ?? [];
  const place = inScope.find((candidate) => candidate.place === requested)
    ?? (scope.id === 'general' ? inScope.find((candidate) => candidate.place === 'general') : undefined) ?? inScope[0];
  const scopeHref = (id, next = '') => queryHref('/admin/faqs', { ...Object.fromEntries(searchParams), record: '', copy: '', page: '', scope: id, place: next });

  return (
    <>
      <PageHeader
        title="FAQs"
        description="Questions and answers, kept in a separate list for each place they appear: the Products page, the General FAQs, and each Product and Project."
      />
      <FormAlert>{loadError}</FormAlert>
      <Tabs panelId="FAQ scope" value={scope.id} tabs={placeGroups.map(({ id, label }) => ({ id, label, href: scopeHref(id), as: Link }))} />
      {places && !place && <EmptyState title={`No ${scope.label.toLowerCase()} FAQ locations`} />}
      {place && (
        <div className="mb-6 grid max-w-md gap-1.5">
          <label htmlFor={pickerId} className="text-sm font-semibold">FAQ place</label>
          <select
            id={pickerId}
            value={place.place}
            onChange={(event) => navigate(scopeHref(scope.id, event.target.value))}
            className={controlClass}
          >
            {inScope.map(({ place: id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
      )}
      {place && <FaqPlaceList key={place.place} place={place} editable={editable} staff={staff} params={searchParams} scope={scope.id} />}
    </>
  );
}

function FaqPlaceList({ place, editable, staff, params, scope }) {
  const list = usePublishableList(`/admin/faqs/${place.place}`, { listName: 'faqs', itemName: 'faq' });
  const path = '/admin/faqs';
  const view = { ...Object.fromEntries(params), scope, place: place.place };
  const id = params.get('record');
  const copyId = id === 'new' ? params.get('copy') : null;
  const record = list.items?.find((item) => item.id === id);
  const copy = copyId ? list.items?.find((item) => item.id === copyId)?.draft : undefined;
  const adding = id === 'new' && editable;
  const [owner, ownerId] = place.place.split(':');
  const ownerArea = owner === 'product' ? 'products' : 'projects';
  const seoHref = ownerId
    ? (canView(staff, ownerArea) ? `/admin/${ownerArea}/${ownerId}` : undefined)
    : (canView(staff, 'seo') ? '/admin/pages/' + (owner === 'general' ? 'faq' : 'products') : undefined);
  const href = (record, copy = '') => queryHref(path, { ...view, record, copy });
  const close = () => navigate(href());
  if (id && list.items && ((!adding && !record) || (copyId && !copy))) return <RouteState />;

  return <section aria-label={`${place.label} FAQs`}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted">Shown on the website at <span className="font-semibold text-ink">{place.page}</span>.</p>
      {id ? <Link href={href()} className="text-sm font-semibold underline">Back to FAQs</Link>
        : editable && list.items && <Button type="button" variant="primary" size="sm" onClick={() => navigate(href('new'))}><Plus size={16} aria-hidden="true" />Add FAQ</Button>}
    </div>
    {!id ? <PublishableView list={list} label="FAQs" staff={staff} editable={editable} path={path} params={new URLSearchParams(view)}
      getName={({ draft }) => draft.question} getHref={({ id }) => queryHref(path, { scope, place: place.place, record: id })}
      searchText={({ draft }) => [draft.question, draft.answer].join(' ')}
      extraColumns={[{ key: 'answer', label: 'Answer', value: ({ draft }) => draft.answer, render: ({ draft }) => <p className="max-w-lg truncate text-sm text-muted">{draft.answer}</p> }]}
      renderDetails={({ draft }) => <p className="line-clamp-3 text-sm text-muted">{draft.answer}</p>} onDuplicate={({ id }) => navigate(href('new', id))} />
      : <PublishingMessages list={list} />}
    {list.items && (adding || (record && editable)) && <FaqForm key={id + (copyId ?? '')} title={copy ? 'Duplicate FAQ' : adding ? `New FAQ for ${place.label}` : 'Edit FAQ'}
      initial={copy ? { ...copy, question: (copy.question + ' (copy)').slice(0, maxQuestionLength) } : record?.draft} status={record?.status} onCancel={close}
      seo={<PageSeoReference name={place.label} href={seoHref} />}
      onSave={async (details, markSaved) => {
        if (adding) await list.create(details, 'FAQ saved as a Draft.');
        else await list.save(id, details);
        markSaved();
        close();
      }} />}
    {record && !editable && <article className="grid gap-2 rounded-md border border-border bg-panel p-4">
      <h2 className="break-words font-bold">{record.draft.question}</h2><StatusBadge status={record.status} /><p className="whitespace-pre-line break-words text-sm">{record.draft.answer}</p>
    </article>}
  </section>;
}

function FaqForm({ title, initial, status, onSave, onCancel, seo }) {
  const editing = useContentEdits();
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setErrors({});
    try {
      await onSave({ question: form.get('question'), answer: form.get('answer') }, editing.markSaved);
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  return (
    <EditorForm title={title} status={initial ? status : undefined} onSubmit={submit} onCancel={onCancel} pending={pending} editing={editing} error={errors.form}>
      <Field label="Question" name="question" defaultValue={initial?.question} autoComplete="off" required maxLength={maxQuestionLength} error={errors.question} />
      <Field label="Answer" name="answer" multiline defaultValue={initial?.answer} required maxLength={maxAnswerLength} error={errors.answer} />
      {seo}
    </EditorForm>
  );
}
