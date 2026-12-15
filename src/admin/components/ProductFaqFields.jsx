import { useState } from 'react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';

export function ProductFaqFields({ productId }) {
  const list = usePublishableList('/admin/faqs/product:' + productId, { listName: 'faqs', itemName: 'faq' });
  const [editing, setEditing] = useState(null);
  return <section id="product-faqs" tabIndex={-1} aria-labelledby="product-faqs-heading" className="mt-4 grid scroll-mt-18 gap-3 rounded-md border border-border bg-panel p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 id="product-faqs-heading" className="font-bold">Product FAQs</h2>
        <p className="mt-0.5 text-sm text-muted">Save and publish each question separately from the product draft.</p>
      </div>
      <Button type="button" size="sm" disabled={!list.items || editing !== null} onClick={() => setEditing('new')}>Add FAQ</Button>
    </div>
    <PublishingMessages list={list} />
    {list.items?.length === 0 && editing === null && <p className="text-sm text-muted">No product FAQs yet.</p>}
    {editing === 'new' && <FaqFields onCancel={() => setEditing(null)} onSave={async (values) => {
      await list.create(values, 'FAQ draft saved.');
      setEditing(null);
    }} />}
    {list.items?.map((faq, index) => editing === faq.id
      ? <FaqFields key={faq.id} initial={faq.draft} onCancel={() => setEditing(null)} onSave={async (values) => {
        await list.save(faq.id, values);
        setEditing(null);
      }} />
      : <div key={faq.id} className="grid gap-2 border-t border-border pt-3">
        <h3 className="font-medium">{faq.draft.question}</h3>
        <p className="whitespace-pre-wrap text-sm text-muted">{faq.draft.answer}</p>
        <div className="flex flex-wrap items-center gap-2"><StatusBadge status={faq.status} />
          {editing === null && <PublishingControls list={list} index={index} name={faq.draft.question} menuOnly onEdit={() => setEditing(faq.id)} />}
        </div>
      </div>)}
  </section>;
}

function FaqFields({ initial, onCancel, onSave }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try { await onSave({ question: data.get('question'), answer: data.get('answer') }); }
    catch (failure) { setError(failure.fields?.question ?? failure.fields?.answer ?? failure.message); }
    finally { setPending(false); }
  }
  return <form onSubmit={submit} className="grid gap-3 rounded-md border border-border p-3">
    <Field label="Question" name="question" defaultValue={initial?.question} required />
    <Field label="Answer" name="answer" multiline defaultValue={initial?.answer} required />
    <FormAlert>{error}</FormAlert>
    <div className="flex gap-2"><Button type="submit" disabled={pending}>Save FAQ draft</Button>
      <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>Cancel</Button></div>
  </form>;
}
