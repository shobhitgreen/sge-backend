import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, ImageIcon, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { ImageLibrary } from './ImageLibrary.jsx';

/**
 * The image library in a dialog, opened with the returned `show`. The library has its own forms, so the dialog
 * lives outside the surrounding form in the DOM, and its submit events are stopped because React still passes them
 * up to the surrounding form's `onSubmit`.
 * @param {{ label: string, editable: boolean, selectedId?: string, onSelect: (image: object) => void }} props
 */
function useLibraryDialog({ label, editable, selectedId, onSelect }) {
  const dialog = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const [open, setOpen] = useState(false);

  const element = createPortal(<dialog
    ref={dialog}
    aria-label={label}
    onClose={() => setOpen(false)}
    onSubmit={(event) => event.stopPropagation()}
    className="m-auto w-[min(64rem,calc(100vw-2rem))] rounded-[1.35rem] border border-border bg-background p-0 backdrop:bg-forest/40"
  >
    <div className="flex items-center justify-between border-b border-border px-5 py-3">
      <h2 className="font-semibold">{label}</h2>
      <button type="button" onClick={() => dialog.current?.close()} className="rounded-full p-2 hover:bg-forest/5" aria-label="Close">
        <X className="size-5" aria-hidden="true" />
      </button>
    </div>
    <div className="max-h-[75vh] overflow-y-auto p-5">
      {open && (
        <ImageLibrary
          editable={editable}
          selectedId={selectedId}
          onSelect={(image) => {
            onSelect(image);
            dialog.current?.close();
          }}
        />
      )}
    </div>
  </dialog>, document.body);

  function show() {
    setOpen(true);
    dialog.current?.showModal();
  }
  return { element, show };
}

/**
 * A form control for choosing one image from the library, or uploading a new one, for content screens.
 * Pass `editable={canEditImages(staff)}` so Staff members without edit rights only see the library.
 * @param {{ label: string, value: object | null, onChange: (image: object | null) => void, editable: boolean }} props
 */
export function ImagePicker({ label, value, onChange, editable }) {
  const library = useLibraryDialog({ label, editable, selectedId: value?.id, onSelect: onChange });
  return (
    <div className="grid gap-2">
      <span className="text-sm font-semibold">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        {value
          ? <img src={value.sizes.small.url} alt={value.alt} className="h-20 w-28 rounded-xl bg-sage object-cover" />
          : <span className="grid h-20 w-28 place-items-center rounded-xl border border-dashed border-border text-muted"><ImageIcon className="size-6" aria-hidden="true" /></span>}
        <Button type="button" variant="outline" size="sm" onClick={library.show}>{value ? 'Change image' : 'Choose image'}</Button>
        {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Remove</Button>}
      </div>
      {library.element}
    </div>
  );
}

/**
 * A form control for an ordered list of library images, each optionally with a caption.
 * @param {{
 *   label: string,
 *   value: { image: object, caption?: string }[],
 *   onChange: (value: { image: object, caption?: string }[]) => void,
 *   editable: boolean,
 *   max: number,
 *   captions?: { label: string, maxLength: number },
 * }} props `captions` adds a caption field to each image.
 */
export function ImageListPicker({ label, value, onChange, editable, max, captions }) {
  const library = useLibraryDialog({
    label,
    editable,
    onSelect: (image) => {
      if (!value.some((item) => item.image.id === image.id)) onChange([...value, captions ? { image, caption: '' } : { image }]);
    },
  });
  /** @param {number} index @param {number} offset */
  function move(index, offset) {
    const next = [...value];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  }

  return (
    <div className="grid gap-2">
      <span className="text-sm font-semibold">{label}</span>
      {value.length > 0 && (
        <ol className="grid gap-2">
          {value.map((item, index) => (
            <li key={item.image.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-2">
              <img src={item.image.sizes.small.url} alt={item.image.alt} className="h-16 w-24 rounded-lg bg-sage object-cover" />
              {captions
                ? (
                  <input
                    aria-label={`${captions.label} for image ${index + 1}`}
                    placeholder={captions.label}
                    value={item.caption}
                    maxLength={captions.maxLength}
                    onChange={(event) => onChange(value.map((other, at) => (at === index ? { ...other, caption: event.target.value } : other)))}
                    className="min-h-10 min-w-48 flex-1 rounded-lg border border-border bg-card px-3 text-sm outline-none focus:border-forest"
                  />
                )
                : <span className="min-w-0 flex-1 text-sm text-muted">{item.image.alt}</span>}
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="sm" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move image ${index + 1} up`}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="sm" disabled={index === value.length - 1} onClick={() => move(index, 1)} aria-label={`Move image ${index + 1} down`}><ArrowDown className="size-4" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => onChange(value.filter((_, at) => at !== index))} aria-label={`Remove image ${index + 1}`}><X className="size-4" aria-hidden="true" /></Button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {value.length < max && (
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={library.show}><Plus className="size-4" aria-hidden="true" />Add image</Button>
      )}
      {library.element}
    </div>
  );
}
