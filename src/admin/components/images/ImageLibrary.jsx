import { useEffect, useState } from 'react';
import { Check, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { formErrors } from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import { maxAltLength } from '../../../server/images/limits.js';
import { ImageUploader } from './ImageUploader.jsx';

/**
 * The shared image library. With `onSelect` it works as a picker; with `editable` it offers upload and alt text editing.
 * @param {{ editable: boolean, selectedId?: string, onSelect?: (image: object) => void }} props
 */
export function ImageLibrary({ editable, selectedId, onSelect }) {
  const [images, setImages] = useState(null);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    api('/admin/images').then((data) => setImages(data.images), (error) => setLoadError(error.message));
  }, []);

  const replace = (updated) => setImages((current) => current.map((image) => (image.id === updated.id ? updated : image)));

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_1fr] lg:items-start">
      {editable && (
        <ImageUploader
          onUploaded={(image) => {
            setImages((current) => [image, ...(current ?? [])]);
            onSelect?.(image);
          }}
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

  const preview = <img src={image.sizes.small.url} alt={image.alt} loading="lazy" className="aspect-[4/3] w-full rounded-xl bg-sage object-cover" />;
  return (
    <li className={cn('grid gap-2 rounded-2xl border bg-card p-2', selected ? 'border-forest ring-2 ring-amber/50' : 'border-border')}>
      {onSelect
        ? <button type="button" onClick={() => onSelect(image)} aria-pressed={selected} className="rounded-xl text-left">{preview}</button>
        : preview}
      {editing ? (
        <form className="grid gap-1.5" onSubmit={saveAlt} noValidate>
          <label className="text-xs font-semibold" htmlFor={`alt-${image.id}`}>Alt text</label>
          <textarea id={`alt-${image.id}`} name="alt" defaultValue={image.alt} maxLength={maxAltLength} rows={3} className="rounded-lg border border-border p-2 text-sm outline-none focus:border-forest focus:ring-2 focus:ring-amber/40" />
          <FormAlert>{error}</FormAlert>
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="forest" disabled={pending}><Check className="size-4" aria-hidden="true" />Save</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-2 px-1">
          <p className="line-clamp-2 text-sm">{image.alt}</p>
          {editable && (
            <button type="button" onClick={() => setEditing(true)} className="shrink-0 rounded-full p-1.5 text-muted hover:bg-forest/5 hover:text-ink" aria-label={`Edit alt text for ${image.alt}`}>
              <Pencil className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </li>
  );
}
