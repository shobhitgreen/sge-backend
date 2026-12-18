import { useEffect, useId, useRef, useState } from 'react';
import { guardAdminNavigation } from '@/lib/route.jsx';
import { Button } from '@/components/ui/button.jsx';
import { StatusBadge } from '@/components/publishing.jsx';
import { EditorWorkspace } from '@/components/ui/editor-workspace.jsx';

export function useContentEdits() {
  const changed = useRef(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const unguard = guardAdminNavigation(() => !changed.current || window.confirm('Leave without saving your changes?'));
    const warn = (event) => {
      if (!changed.current) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      unguard();
      window.removeEventListener('beforeunload', warn);
    };
  }, []);
  return {
    dirty,
    markDirty() { changed.current = true; setDirty(true); },
    markSaved() { changed.current = false; setDirty(false); },
  };
}

/** What saving means for the website, for each publishing status, or for a new item when there is none. */
const savingNotes = {
  new: 'Saving keeps it as a Draft. Publish it from the list to show it on the website.',
  draft: 'The website doesn’t show this Draft. Publish it from the list after saving.',
  published: 'The website keeps showing the published version until you publish your saved changes from the list.',
  changed: 'The website still shows the last published version. Publish from the list after saving.',
  archived: 'This Product is archived. Publish it from the list to restore it to the website.',
};

/**
 * The layout of every content edit form: the fields, with a panel beside them (underneath on narrow screens) that
 * holds Save Draft and Cancel and explains what saving does.
 * @param {{
 *   title: string,
 *   status?: 'draft' | 'published' | 'changed',
 *   onSubmit: (event: import('react').FormEvent<HTMLFormElement>) => void,
 *   onCancel: () => void,
 *   pending: boolean,
 *   error?: string,
 *   saveLabel?: string,
 *   onPreview?: (form: HTMLFormElement) => void,
 *   editing?: ReturnType<typeof useContentEdits>,
 *   children: import('react').ReactNode,
 * }} props `status` is the item's publishing status, or absent for a new item. `saveLabel` replaces "Save Draft" when saving is not a Draft.
 */
export function EditorForm({ title, status, onSubmit, onCancel, onPreview, pending, error, saveLabel = 'Save Draft', editing, children }) {
  const titleId = useId();
  const note = status !== undefined || saveLabel === 'Save Draft' ? savingNotes[status ?? 'new'] : null;
  return (
    <section aria-labelledby={titleId} className="mb-6">
      <EditorWorkspace onSubmit={onSubmit} noValidate pending={pending} error={error} status={editing?.dirty ? 'Unsaved changes' : undefined}
        side={note && <>{status && <StatusBadge status={status} />}<p className="text-sm text-muted">{note}</p></>}
        actions={<>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>Cancel</Button>
          {onPreview && <Button type="button" onClick={(event) => onPreview(event.currentTarget.form)} disabled={pending}>Preview</Button>}
          <Button type="submit" variant="primary" disabled={pending}>{pending ? 'Saving…' : saveLabel}</Button>
        </>}>
        <div onChange={editing?.markDirty} className="grid min-w-0 content-start gap-4 rounded-md border border-border bg-panel p-4 sm:p-5">
          <h2 id={titleId} className="text-lg font-bold">{title}</h2>
          {children}
        </div>
      </EditorWorkspace>
    </section>
  );
}

/** A titled group of fields inside a form. */
export function FormSection({ title, children }) {
  return (
    <section className="grid gap-3 border-t border-border pt-4">
      <h3 className="text-base font-bold">{title}</h3>
      {children}
    </section>
  );
}
