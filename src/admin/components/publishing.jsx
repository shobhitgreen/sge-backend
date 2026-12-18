import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, EyeOff, Pencil, Trash2 } from 'lucide-react';
import { ActionMenu, MenuItem, MenuSeparator } from '@/components/ui/action-menu.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert, FormWarning } from '@/components/ui/form-alert.jsx';
import { StateLabel } from '@/components/ui/state.jsx';
import { api } from '@/lib/api';
import { invalidateAdminWrite, setAdminData } from '@/lib/admin-cache.js';
import { useAdminQuery } from '@/lib/admin-query.js';
import { Skeleton } from '@/components/ui/admin-primitives.jsx';
import { moved } from '@/lib/utils';
import { showToast } from '@/lib/toast.js';

/** @type {Record<string, { label: string, tone: 'live' | 'waiting' | 'idle' }>} */
export const statuses = {
  draft: { label: 'Draft', tone: 'idle' },
  published: { label: 'Published', tone: 'live' },
  changed: { label: 'Changes waiting', tone: 'waiting' },
  archived: { label: 'Archived', tone: 'idle' },
};

/** Shows whether the website has this item, and whether it has the latest edits. */
export function StatusBadge({ status }) {
  const { label, tone } = statuses[status];
  return <StateLabel tone={tone}>{label}</StateLabel>;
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
  const query = useAdminQuery(path);
  const items = query.data?.[listName] ?? null;
  const loadError = query.error?.message;
  const [message, setMessage] = useState({});
  const [pending, setPending] = useState(false);

  const setItems = (update) => setAdminData(path, (current) => ({
    ...current, [listName]: typeof update === 'function' ? update(current?.[listName] ?? []) : update,
  }));

  const replace = (updated) => setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));

  /** Runs a change that affects the website and reports how the website took it. */
  async function changeWebsiteContent(request, done, apply, onError) {
    setPending(true);
    setMessage({});
    try {
      const body = await request();
      apply(body);
      setMessage(websiteMessage(done, body.website));
      return true;
    } catch (error) {
      if (onError) onError(error);
      else setMessage({ error: error.message });
      return false;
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
      setItems((current) => current.some(({ id }) => id === body[itemName].id) ? current : [...current, body[itemName]]);
      setMessage({ success: savedMessage });
      return body[itemName];
    },
    /** Saves the Draft of an existing item; throws the API error so the form can show it. */
    async save(id, details) {
      const body = await api(`${path}/${id}`, { method: 'PUT', body: details });
      replace(body[itemName]);
      setMessage({ success: 'Draft saved. Publish to show the changes on the website.' });
      return body[itemName];
    },
    publish: (id, onError) => changeWebsiteContent(() => api(`${path}/${id}/publish`, { method: 'POST' }), 'Published.', (body) => replace(body[itemName]), onError),
    unpublish: (id) => changeWebsiteContent(() => api(`${path}/${id}/unpublish`, { method: 'POST' }), 'Hidden from the website.', (body) => replace(body[itemName])),
    archive: (id) => changeWebsiteContent(() => api(`${path}/${id}/archive`, { method: 'POST' }), 'Archived.', (body) => replace(body[itemName])),
    include(records) { setItems((current) => {
      const included = new Set(current.map(({ id }) => id));
      return [...current, ...records.filter(({ id }) => !included.has(id))];
    }); },
    remove(id, name, confirmed = false, warning) {
      if (!confirmed && !window.confirm(warning ?? `Remove ${name}? This can't be undone.`)) return false;
      return changeWebsiteContent(() => api(`${path}/${id}`, { method: 'DELETE' }), 'Removed.', () => setItems((current) => current.filter((item) => item.id !== id)));
    },
    async bulk(records, action) {
      const removed = action === 'delete';
      const updated = [];
      let website;
      let failure;
      setPending(true);
      setMessage({});
      try {
        for (const { id } of records) {
          try {
            const result = await api(`${path}/${id}${removed ? '' : '/' + action}`, {
              method: removed ? 'DELETE' : 'POST', invalidate: false, toast: false,
            });
            updated.push([id, result[itemName]]);
            if (result.website && result.website !== 'refreshed') website = result.website;
          } catch (error) { failure ??= error; }
        }
        const byId = new Map(updated);
        setItems((current) => current.flatMap((item) => byId.has(item.id) ? removed ? [] : [byId.get(item.id)] : [item]));
        const count = updated.length;
        const outcome = websiteMessage(`${count} of ${records.length} records updated.`, website);
        setMessage({ ...outcome, error: failure?.message });
        if (count) showToast({
          title: `${count} record${count === 1 ? '' : 's'} updated`,
          description: failure ? `${records.length - count} could not be updated.` : undefined,
          tone: failure ? 'warning' : 'success',
        });
        return outcome.success ?? outcome.warning;
      } finally {
        if (updated.length) void invalidateAdminWrite(path);
        setPending(false);
      }
    },
    /**
     * Runs another change to one item that takes effect on the website at once, such as marking a Pack size
     * Out of stock. `request` answers with the changed item.
     */
    changeItem: (request, done) => changeWebsiteContent(request, done, (body) => replace(body[itemName])),
    move(index, offset) {
      const ids = moved(items.map(({ id }) => id), index, offset);
      changeWebsiteContent(() => api(`${path}/order`, { method: 'PUT', body: { ids } }), 'Order saved.', (body) => setItems(body[listName]));
    },
  };
}

/** The outcome of the latest change to a publishable list, or why it could not load. */
export function PublishingMessages({ list, loading = true }) {
  return (
    <div className="mb-4 grid gap-2 empty:hidden">
      <FormAlert>{list.loadError ?? list.message.error}</FormAlert>
      <FormWarning>{list.message.warning}</FormWarning>
      {loading && list.items === null && !list.loadError && <Skeleton />}
    </div>
  );
}

/**
 * Move, edit, publish, hide and remove buttons for one item of a `usePublishableList` list.
 * @param {{ list: ReturnType<typeof usePublishableList>, index: number, name: string, onEdit: () => void }} props
 *   `name` describes the item in button labels and the remove confirmation.
 */
/**
 * Edit and Publish stay visible. Moving, hiding and removing live in a menu, because a row repeats them for every item.
 * @param {{ list: ReturnType<typeof usePublishableList>, index: number, name: string, onEdit: () => void }} props
 *   `name` describes the item in button labels and the remove confirmation.
 */
/** Confirmation for deleting a Product, which frees its slug and SKU. @param {string} name */
export function permanentProductRemovalWarning(name) {
  return `Delete ${name} permanently? The slug and SKU can be imported again. Orders already placed keep their saved product name. This can't be undone.`;
}

export function PublishingControls({ list, index, name, onEdit, onDuplicate, menuOnly = false, archive = false, canRemove = true }) {
  const { id, status } = list.items[index];
  const { pending } = list;
  return (
    <>
      {!menuOnly && <Button variant="secondary" size="sm" disabled={pending} onClick={onEdit}><Pencil className="size-4" aria-hidden="true" />Edit</Button>}
      {!menuOnly && status !== 'published' && <Button variant="primary" size="sm" disabled={pending} onClick={() => list.publish(id)}>Publish</Button>}
      <ActionMenu label={`More actions for ${name}`}>
        {menuOnly && <MenuItem icon={Pencil} disabled={pending} onSelect={onEdit}>Edit</MenuItem>}
        {onDuplicate && <MenuItem icon={Copy} disabled={pending} onSelect={onDuplicate}>Duplicate</MenuItem>}
        {menuOnly && status !== 'published' && <MenuItem disabled={pending} onSelect={() => list.publish(id)}>Publish</MenuItem>}
        <MenuItem icon={ArrowUp} keepOpen disabled={pending || index === 0} onSelect={() => list.move(index, -1)}>Move up</MenuItem>
        <MenuItem icon={ArrowDown} keepOpen disabled={pending || index === list.items.length - 1} onSelect={() => list.move(index, 1)}>Move down</MenuItem>
        {['published', 'changed'].includes(status) && <MenuItem icon={EyeOff} disabled={pending} onSelect={() => list.unpublish(id)}>Hide from website</MenuItem>}
        {(archive || canRemove) && <MenuSeparator />}
        {archive && <MenuItem icon={EyeOff} danger disabled={pending || status === 'archived'} onSelect={() => {
          if (window.confirm(`Archive ${name} and hide it from the website?`)) list.archive(id);
        }}>Archive</MenuItem>}
        {canRemove && <MenuItem icon={Trash2} danger disabled={pending} onSelect={() => list.remove(id, name, false, archive ? permanentProductRemovalWarning(name) : undefined)}>{archive ? 'Delete permanently' : 'Remove'}</MenuItem>}
      </ActionMenu>
    </>
  );
}

export function publishingBulkActions(list, archive = false, canRemove = true) {
  const actions = [
    { id: 'publish', label: 'Publish', accepts: ({ status }) => status !== 'published' },
    { id: 'unpublish', label: 'Unpublish', accepts: ({ status }) => ['published', 'changed'].includes(status) },
    ...(archive ? [{ id: 'archive', label: 'Archive', accepts: ({ status }) => status !== 'archived' }] : []),
    ...(canRemove ? [{ id: 'delete', label: archive ? 'Delete permanently' : 'Delete', danger: true }] : []),
  ];
  return actions.map((action) => ({ ...action, run: (rows) => list.bulk(action.accepts ? rows.filter(action.accepts) : rows, action.id) }));
}
