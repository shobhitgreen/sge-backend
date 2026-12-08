import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { canEdit } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import { faqPlaces, maxAnswerLength, maxQuestionLength } from '../../server/faqs/limits.js';

const places = Object.entries(faqPlaces).map(([id, { label, page }]) => ({ id, label, page }));

export function FaqsPage({ staff }) {
  const editable = canEdit(staff, 'faqs');
  const [placeId, setPlaceId] = useState(places[0].id);
  const place = places.find(({ id }) => id === placeId);

  return (
    <>
      <PageHeader
        title="FAQs"
        description="Questions and answers, kept in separate lists for each place they appear. Changes are saved as a Draft; the website shows them once you publish."
      />
      <div role="tablist" aria-label="FAQ places" className="mb-6 flex flex-wrap gap-2">
        {places.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === placeId}
            onClick={() => setPlaceId(id)}
            className={cn('rounded-full px-4 py-2 text-sm font-semibold transition', id === placeId ? 'bg-forest text-white' : 'bg-card text-ink hover:bg-forest/5')}
          >
            {label}
          </button>
        ))}
      </div>
      <FaqPlaceList key={place.id} place={place} editable={editable} />
    </>
  );
}

function FaqPlaceList({ place, editable }) {
  const list = usePublishableList(`/admin/faqs/${place.id}`, { listName: 'faqs', itemName: 'faq' });
  const [adding, setAdding] = useState(false);

  return (
    <section role="tabpanel" aria-label={`${place.label} FAQs`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Shown on the website at <span className="font-semibold text-ink">{place.page}</span>.</p>
        {editable && !adding && <Button variant="forest" size="sm" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden="true" />Add FAQ</Button>}
      </div>
      {adding && (
        <FaqForm
          title={`New ${place.label} FAQ`}
          onCancel={() => setAdding(false)}
          onSave={async (details) => {
            await list.create(details, 'FAQ saved as a Draft. Publish to show it on the website.');
            setAdding(false);
          }}
        />
      )}
      <PublishingMessages list={list} />
      {list.items?.length === 0 && <p className="text-muted">No {place.label} FAQs yet.</p>}
      <ol className="grid gap-4">
        {list.items?.map((faq, index) => <FaqCard key={faq.id} list={list} index={index} editable={editable} />)}
      </ol>
    </section>
  );
}

function FaqCard({ list, index, editable }) {
  const [editing, setEditing] = useState(false);
  const { id, draft, status } = list.items[index];

  if (editing) {
    return (
      <li>
        <FaqForm
          title="Edit FAQ"
          initial={draft}
          onCancel={() => setEditing(false)}
          onSave={async (details) => {
            await list.save(id, details);
            setEditing(false);
          }}
        />
      </li>
    );
  }

  return (
    <li className="grid gap-3 rounded-[1.35rem] border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1 font-semibold">{draft.question}</p>
        <StatusBadge status={status} />
      </div>
      <p className="line-clamp-3 whitespace-pre-line text-sm text-muted">{draft.answer}</p>
      {editable && <PublishingControls list={list} index={index} name={`“${draft.question}”`} onEdit={() => setEditing(true)} />}
    </li>
  );
}

function FaqForm({ title, initial, onSave, onCancel }) {
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setErrors({});
    try {
      await onSave({ question: form.get('question'), answer: form.get('answer') });
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  return (
    <section className="mb-6 max-w-2xl rounded-[1.35rem] border border-border bg-card p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <form className="mt-5 grid gap-4" onSubmit={submit} noValidate>
        <Field label="Question" name="question" defaultValue={initial?.question} autoComplete="off" required maxLength={maxQuestionLength} error={errors.question} />
        <Field label="Answer" name="answer" multiline defaultValue={initial?.answer} required maxLength={maxAnswerLength} error={errors.answer} />
        <FormAlert>{errors.form}</FormAlert>
        <div className="flex gap-3">
          <Button type="submit" variant="forest" disabled={pending}>{pending ? 'Saving…' : 'Save Draft'}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </section>
  );
}
