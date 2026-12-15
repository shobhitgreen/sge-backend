import { useEffect, useState } from 'react';
import { Check, Pencil } from 'lucide-react';
import { CollectionView } from '@/components/CollectionView.jsx';
import { Thumbnail } from '@/components/ui/item-list.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { setAdminData } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { formErrors } from '@/lib/form-errors';
import { Link, queryHref } from '@/lib/route.jsx';
import { cn } from '@/lib/utils';
import { maxAltLength } from '../../../server/images/limits.js';
import { ImageUploader } from './ImageUploader.jsx';

/**
 * The shared image library. With `onSelect` it works as a picker; with `editable` it offers upload and alt text editing.
 * @param {{ editable: boolean, selectedId?: string, onSelect?: (image: object) => void, collection?: { staff: object, params: URLSearchParams } }} props
 */
export function ImageLibrary({ editable, selectedId, onSelect, collection }) {
  const query = useAdminQuery('/admin/images', 'Image library');
  const images = query.data?.images ?? null;
  const loadError = query.error?.message;
  const setImages = (update) => setAdminData('/admin/images', (current) => ({ images: update(current?.images ?? []) }));
  const uploadRequested = collection?.params.get('upload') === '1';
  const [uploadOpen, setUploadOpen] = useState(uploadRequested);
  useEffect(() => { if (uploadRequested) setUploadOpen(true); }, [uploadRequested]);

  const replace = (updated) => setImages((current) => current.map((image) => (image.id === updated.id ? updated : image)));
  const add = (image) => {
    setImages((current) => [image, ...current.filter(({ id }) => id !== image.id)]);
    onSelect?.(image);
  };
  if (collection) {
    const { staff, params } = collection;
    const path = '/admin/images';
    const record = params.get('record');
    const selected = images?.find(({ id }) => id === record);
    return <>
      <FormAlert>{loadError}</FormAlert>
      {record ? <div className="grid gap-3">
        <Link href={queryHref(path, { ...Object.fromEntries(params), record: '' })} className="text-sm font-semibold underline">Back to Images</Link>
        {!images && !loadError && <p role="status" className="text-sm text-muted">Loading image…</p>}
        {images && !selected && <p className="text-sm text-muted">Image not found.</p>}
        {selected && <ul className="max-w-md"><ImageTile key={record} image={selected} editable={editable} onChange={replace} /></ul>}
      </div> : <>
        {editable && <div className="mb-4 grid max-w-2xl gap-3">
          <Button type="button" variant="primary" className="justify-self-start" aria-expanded={uploadOpen} onClick={() => setUploadOpen(!uploadOpen)}>{uploadOpen ? 'Close upload form' : 'Upload image'}</Button>
          {uploadOpen && <ImageUploader onUploaded={add} />}
        </div>}
        <CollectionView label="Images" staff={staff} path={path} params={params} rows={images} error={loadError}
          columns={[{ key: 'alt', label: 'Alt text', required: true, value: (row) => row.alt, render: (row, href) => <div className="flex items-center gap-3"><Thumbnail image={row} /><Link className="max-w-80 whitespace-normal font-semibold underline" href={href}>{row.alt}</Link></div> }]}
          getName={(row) => row.alt} getHref={({ id }) => queryHref(path, { record: id })}
          renderCard={(row) => <img src={row.sizes.small.url} alt="" loading="lazy" className="aspect-4/3 w-full rounded object-cover" />} />
      </>}
    </>;
  }

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
      {editable && (
        <ImageUploader
          onUploaded={add}
        />
      )}
      <div className={cn(!editable && 'lg:col-span-2')}>
        <FormAlert>{loadError}</FormAlert>
        {images === null && !loadError && <p className="text-muted" role="status">Loading images…</p>}
        {images?.length === 0 && <p className="text-muted">No images yet.</p>}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4">
          {images?.map((image) => (
            <ImageTile
              key={image.id}
              image={image}
              editable={editable}
              selected={image.id === selectedId}
              onSelect={onSelect}
              onChange={replace}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}

function ImageTile({ image, editable, selected, onSelect, onChange }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  async function saveAlt(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { image: updated } = await api(`/admin/images/${image.id}`, { method: 'PATCH', body: { alt: new FormData(event.currentTarget).get('alt') } });
      onChange(updated);
      setEditing(false);
    } catch (failure) {
      const errors = formErrors(failure);
      setError(errors.alt ?? errors.form);
    } finally {
      setPending(false);
    }
  }

  const preview = <img src={image.sizes.small.url} alt={image.alt} loading="lazy" className="aspect-[4/3] w-full rounded bg-background object-cover" />;
  return (
    <li className={cn('grid min-w-0 gap-2 rounded-md border bg-panel p-2', selected ? 'border-cylinder ring-2 ring-ochre/60' : 'border-border')}>
      {onSelect
        ? <button type="button" onClick={() => onSelect(image)} aria-pressed={selected} className="rounded text-left">{preview}</button>
        : preview}
      {editing ? (
        <form className="grid gap-1.5" onSubmit={saveAlt} noValidate>
          <label className="text-xs font-semibold" htmlFor={`alt-${image.id}`}>Alt text</label>
          <textarea id={`alt-${image.id}`} name="alt" defaultValue={image.alt} maxLength={maxAltLength} rows={3} className="rounded border border-border-strong p-2 text-sm outline-none focus:border-cylinder focus:ring-2 focus:ring-ochre/50" />
          <FormAlert>{error}</FormAlert>
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="primary" disabled={pending}><Check className="size-4" aria-hidden="true" />Save</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-2 px-1">
          <p className="line-clamp-2 text-sm">{image.alt}</p>
          {editable && (
            <button type="button" onClick={() => setEditing(true)} className="shrink-0 rounded p-1.5 text-muted hover:bg-ink/5 hover:text-ink" aria-label={`Edit alt text for ${image.alt}`}>
              <Pencil className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </li>
  );
}
