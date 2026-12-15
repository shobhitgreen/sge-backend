import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { ImageListPicker } from '@/components/images/ImagePicker.jsx';
import { PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { maxAlbumCaptionLength, maxAlbumPhotos, maxAlbumTitleLength } from '../../server/albums/limits.js';

import { PublishableView } from '@/components/PublishableView.jsx';
import { Link, navigate, queryHref } from '@/lib/route.jsx';
import { RouteState } from '@/pages/RouteState.jsx';

const path = '/admin/gallery';
export function GalleryPage({ staff, searchParams }) {
  const editable = canEdit(staff, 'gallery');
  const list = usePublishableList('/admin/gallery', { listName: 'albums', itemName: 'album' });
  const view = Object.fromEntries(searchParams);
  const id = searchParams.get('record');
  const copyId = id === 'new' ? searchParams.get('copy') : null;
  delete view.record;
  delete view.copy;
  const href = (record, copy = '') => queryHref(path, { ...view, record, copy });
  const close = () => navigate(href());
  const record = list.items?.find((item) => item.id === id);
  const copy = copyId ? list.items?.find((item) => item.id === copyId)?.draft : undefined;
  const adding = id === 'new' && editable;
  if (id && list.items && ((!adding && !record) || (copyId && !copy))) return <RouteState />;
  const initial = copy ? { ...copy, title: (copy.title + ' (copy)').slice(0, maxAlbumTitleLength) } : record?.draft;

  return <>
    <PageHeader title={record?.draft.title ?? (adding ? 'New Album' : 'Gallery')} description={!id ? 'Manage custom Albums. Published Projects appear as Albums automatically.' : undefined}>
      {id ? <Link href={href()} className="text-sm font-semibold underline">Back to Gallery</Link>
        : editable && list.items && <Button type="button" variant="primary" onClick={() => navigate(href('new'))}><Plus size={16} aria-hidden="true" />Add Album</Button>}
    </PageHeader>
    {!id ? <PublishableView list={list} label="Gallery" staff={staff} editable={editable} path={path} params={searchParams}
      getName={({ draft }) => draft.title} getHref={({ id }) => queryHref(path, { record: id })} getImage={({ draft }) => draft.photos[0]?.image}
      extraColumns={[{ key: 'photos', label: 'Photos', numeric: true, value: ({ draft }) => draft.photos.length }]} renderDetails={({ draft }) => <p className="text-sm text-muted">{draft.photos.length} photos</p>} onDuplicate={({ id }) => navigate(href('new', id))} />
      : <PublishingMessages list={list} />}
    {list.items && (adding || (record && editable)) && <AlbumForm key={id + (copyId ?? '')} title={adding ? copy ? 'Duplicate Album' : 'New Album' : 'Edit Album'}
      staff={staff} initial={initial} status={record?.status} onCancel={close} onSave={async (values) => {
        if (adding) await list.create(values, 'Album saved as a Draft.');
        else await list.save(id, values);
        close();
      }} />}
    {record && !editable && <div className="rounded-md border border-border bg-panel p-4">
        <StatusBadge status={record.status} />
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {record.draft.photos.map(({ image, caption }) => <li key={image.id}>
            <figure><a href={image.sizes.large.url} target="_blank" rel="noreferrer" aria-label={`Open full-size photo: ${image.alt}`}>
              <img src={image.sizes.small.url} alt={image.alt} loading="lazy" className="aspect-4/3 w-full rounded object-cover" />
            </a>{caption && <figcaption className="mt-1 break-words text-sm text-muted">{caption}</figcaption>}</figure>
          </li>)}
        </ul>
      </div>}
  </>;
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
