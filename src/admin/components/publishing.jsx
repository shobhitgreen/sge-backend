import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert, FormSuccess, FormWarning } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';

const statuses = {
  draft: { label: 'Draft', className: 'bg-amber/20 text-ink' },
  published: { label: 'Published', className: 'bg-sage text-forest' },
  changed: { label: 'Unpublished changes', className: 'bg-amber/35 text-ink' },
};

/** Shows whether the website has this item, and whether it has the latest edits. */
export function StatusBadge({ status }) {
  const { label, className } = statuses[status];
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${className}`}>{label}</span>;
}

/**
 * Explains what a change means for the website, given how the backend's refresh request went.
 * @param {string} done what happened, such as "Published."
 * @param {'refreshed' | 'failed' | 'not-connected' | undefined} website
 * @returns {{ success?: string, warning?: string }}
 */
function websiteMessage(done, website) {
  if (website === 'refreshed') return { success: `${done} The website will show it within a few seconds.` };
  if (website === 'failed') return { warning: `${done} The website could not be asked to refresh, so it will show this within the hour.` };
  if (website === 'not-connected') return { warning: `${done} No website is connected to this backend, so nothing on the website changes.` };
  return { success: done };
}

/**
 * One ordered list of publishable items from the admin API at `path`, which answers with `{ [listName]: [...] }`
 * and `{ [itemName]: {...} }`, with the actions every publishable list has.
 * @param {string} path such as `/admin/team`
 * @param {{ listName: string, itemName: string }} names
 */
export function usePublishableList(path, { listName, itemName }) {
  const [items, setItems] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [message, setMessage] = useState({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api(path).then((body) => setItems(body[listName]), (error) => setLoadError(error.message));
  }, [path, listName]);

  const replace = (updated) => setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));

  /** Runs a change that affects the website and reports how the website took it. */
  async function changeWebsiteContent(request, done, apply) {
    setPending(true);
    setMessage({});
    try {
      const body = await request();
      apply(body);
      setMessage(websiteMessage(done, body.website));
    } catch (error) {
      setMessage({ error: error.message });
    } finally {
      setPending(false);
    }
  }

  return {
    items,
    loadError,
    message,
    pending,
    /** Saves a new Draft; throws the API error so the form can show it. */
    async create(details, savedMessage) {
      const body = await api(path, { method: 'POST', body: details });
      setItems((current) => [...current, body[itemName]]);
      setMessage({ success: savedMessage });
    },
    /** Saves the Draft of an existing item; throws the API error so the form can show it. */
    async save(id, details) {
      const body = await api(`${path}/${id}`, { method: 'PUT', body: details });
      replace(body[itemName]);
      setMessage({ success: 'Draft saved. Publish to show the changes on the website.' });
    },
    publish: (id) => changeWebsiteContent(() => api(`${path}/${id}/publish`, { method: 'POST' }), 'Published.', (body) => replace(body[itemName])),
    unpublish: (id) => changeWebsiteContent(() => api(`${path}/${id}/unpublish`, { method: 'POST' }), 'Hidden from the website.', (body) => replace(body[itemName])),
    remove(id, name) {
      if (!window.confirm(`Remove ${name}? This can't be undone.`)) return;
      changeWebsiteContent(() => api(`${path}/${id}`, { method: 'DELETE' }), 'Removed.', () => setItems((current) => current.filter((item) => item.id !== id)));
    },
    /**
     * Runs another change to one item that takes effect on the website at once, such as marking a Pack size
     * Out of stock. `request` answers with the changed item.
     */
    changeItem: (request, done) => changeWebsiteContent(request, done, (body) => replace(body[itemName])),
    move(index, offset) {
      const ids = items.map(({ id }) => id);
      [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
      changeWebsiteContent(() => api(`${path}/order`, { method: 'PUT', body: { ids } }), 'Order saved.', (body) => setItems(body[listName]));
    },
  };
}

/** The outcome of the latest change to a publishable list, or why it could not load. */
export function PublishingMessages({ list }) {
  return (
    <div className="mb-4 grid gap-2">
      <FormAlert>{list.loadError ?? list.message.error}</FormAlert>
      <FormWarning>{list.message.warning}</FormWarning>
      <FormSuccess>{list.message.success}</FormSuccess>
      {list.items === null && !list.loadError && <p className="text-muted" role="status">Loading…</p>}
    </div>
  );
}

/**
 * Move, edit, publish, hide and remove buttons for one item of a `usePublishableList` list.
 * @param {{ list: ReturnType<typeof usePublishableList>, index: number, name: string, onEdit: () => void }} props
 *   `name` describes the item in button labels and the remove confirmation.
 */
export function PublishingControls({ list, index, name, onEdit }) {
  const { id, status } = list.items[index];
  const { pending } = list;
  return (
    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
      <Button variant="ghost" size="sm" disabled={pending || index === 0} onClick={() => list.move(index, -1)} aria-label={`Move ${name} up`}><ArrowUp className="size-4" aria-hidden="true" /></Button>
      <Button variant="ghost" size="sm" disabled={pending || index === list.items.length - 1} onClick={() => list.move(index, 1)} aria-label={`Move ${name} down`}><ArrowDown className="size-4" aria-hidden="true" /></Button>
      <Button variant="outline" size="sm" disabled={pending} onClick={onEdit}><Pencil className="size-4" aria-hidden="true" />Edit</Button>
      {status !== 'published' && <Button variant="forest" size="sm" disabled={pending} onClick={() => list.publish(id)}>Publish</Button>}
      {status !== 'draft' && <Button variant="outline" size="sm" disabled={pending} onClick={() => list.unpublish(id)}>Hide from website</Button>}
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => list.remove(id, name)} aria-label={`Remove ${name}`}><Trash2 className="size-4" aria-hidden="true" /></Button>
    </div>
  );
}
