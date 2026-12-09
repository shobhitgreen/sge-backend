import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { ImageListPicker } from '@/components/images/ImagePicker.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { maxAlbumCaptionLength, maxAlbumPhotos, maxAlbumTitleLength } from '../../server/albums/limits.js';

export function GalleryPage({ staff }) {
  const editable = canEdit(staff, 'gallery');
  const list = usePublishableList('/admin/gallery', { listName: 'albums', itemName: 'album' });
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);

  return (
    <>
      <PageHeader title="Gallery" description="Manage custom Albums. Published Projects appear as Albums automatically.">
        {editable && !adding && list.items && (
          <Button onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden="true" />Add Album</Button>
        )}
      </PageHeader>
      {adding && (
        <AlbumForm title="New Album" staff={staff} onCancel={() => setAdding(false)} onSave={async (details) => {
          await list.create(details, 'Album saved as a Draft.');
          setAdding(false);
        }} />
      )}
      <PublishingMessages list={list} />
      {list.items?.length === 0 && <p className="text-muted">No custom Albums yet.</p>}
      {list.items?.length > 0 && (
        <ol aria-label="Custom Albums" className="divide-y divide-border rounded-md border border-border">
          {list.items.map(({ id, status, draft }, index) => (
            <li key={id} className="grid gap-3 p-4">
              <div className="flex flex-wrap items-center gap-4">
                {draft.photos[0] && <img src={draft.photos[0].image.sizes.small.url} alt="" className="h-12 w-16 rounded object-cover" />}
                <div className="min-w-0 flex-1 basis-40">
                  <h2 className="font-semibold break-words">{draft.title}</h2>
                  <p className="text-sm text-muted">{draft.photos.length} {draft.photos.length === 1 ? 'photo' : 'photos'}</p>
                </div>
                <StatusBadge status={status} />
                {editable && editingId !== id && (
                  <PublishingControls list={list} index={index} name={draft.title} onEdit={() => setEditingId(id)} />
                )}
              </div>
              {editingId === id ? (
                <AlbumForm title="Edit Album" staff={staff} initial={draft} onCancel={() => setEditingId(null)} onSave={async (details) => {
                  await list.save(id, details);
                  setEditingId(null);
                }} />
              ) : draft.photos.length > 0 && (
                <details className="rounded border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold">View photos</summary>
                  <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                    {draft.photos.map(({ image, caption }) => (
                      <li key={image.id}>
                        <figure>
                          <a href={image.sizes.large.url} target="_blank" rel="noreferrer" aria-label={`Open full-size photo: ${image.alt}`}>
                            <img src={image.sizes.small.url} alt={image.alt} loading="lazy" className="aspect-4/3 w-full rounded object-cover" />
                          </a>
                          {caption && <figcaption className="mt-1 text-sm break-words text-muted">{caption}</figcaption>}
                        </figure>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function AlbumForm({ title, staff, initial, onCancel, onSave }) {
  const titleId = useId();
  const [photos, setPhotos] = useState(initial?.photos ?? []);
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setErrors({});
    setPending(true);
    try {
      await onSave({
        title: form.get('title'),
        photos: photos.map(({ image, caption }) => ({ imageId: image.id, caption })),
      });
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  return (
    <section aria-labelledby={titleId} className="mb-4 rounded-md border border-border p-5">
      <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
      <form onSubmit={submit} noValidate className="mt-4 grid gap-4">
        <Field label="Title" name="title" defaultValue={initial?.title} required maxLength={maxAlbumTitleLength} error={errors.title} />
        <ImageListPicker
          label="Photos"
          value={photos}
          onChange={setPhotos}
          editable={canEditImages(staff)}
          max={maxAlbumPhotos}
          captions={{ label: 'Caption', maxLength: maxAlbumCaptionLength }}
        />
        <FormAlert>{errors.photos ?? errors.form}</FormAlert>
        <div className="flex gap-3">
          <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save Draft'}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </section>
  );
}
