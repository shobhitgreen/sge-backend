import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImageIcon, X } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { ImageLibrary } from './ImageLibrary.jsx';

/**
 * A form control for choosing one image from the library, or uploading a new one, for content screens.
 * Pass `editable={canEditImages(staff)}` so Staff members without edit rights only see the library.
 * The library has its own forms, so the dialog lives outside the surrounding form in the DOM, and its submit events
 * are stopped because React still passes them up to the surrounding form's `onSubmit`.
 * @param {{ label: string, value: object | null, onChange: (image: object | null) => void, editable: boolean }} props
 */
export function ImagePicker({ label, value, onChange, editable }) {
  const dialog = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const [open, setOpen] = useState(false);

  function show() {
    setOpen(true);
    dialog.current?.showModal();
  }

  return (
    <div className="grid gap-2">
      <span className="text-sm font-semibold">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        {value
          ? <img src={value.sizes.small.url} alt={value.alt} className="h-20 w-28 rounded-xl bg-sage object-cover" />
          : <span className="grid h-20 w-28 place-items-center rounded-xl border border-dashed border-border text-muted"><ImageIcon className="size-6" aria-hidden="true" /></span>}
        <Button type="button" variant="outline" size="sm" onClick={show}>{value ? 'Change image' : 'Choose image'}</Button>
        {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Remove</Button>}
      </div>
      {createPortal(<dialog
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
              selectedId={value?.id}
              onSelect={(image) => {
                onChange(image);
                dialog.current?.close();
              }}
            />
          )}
        </div>
      </dialog>, document.body)}
    </div>
  );
}
