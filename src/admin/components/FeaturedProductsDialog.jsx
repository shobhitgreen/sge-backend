import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Star } from 'lucide-react';
import { api } from '@/lib/api.js';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { Thumbnail } from '@/components/ui/item-list.jsx';
import { Modal } from '@/components/ui/overlay.jsx';
import { StatusBadge } from '@/components/publishing.jsx';
import { moved } from '@/lib/utils.js';

const fallbackMinimum = 3;

export function FeaturedProductsDialog({ records, onClose }) {
  const [selected, setSelected] = useState(null);
  const [minimum, setMinimum] = useState(fallbackMinimum);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const byId = useMemo(() => new Map(records.map((record) => [record.id, record])), [records]);
  const available = records.filter(({ status }) => status !== 'archived');
  const normalizedQuery = query.trim().toLowerCase();
  const matches = available.filter(({ draft }) => !normalizedQuery
    || [draft.name, draft.sku, draft.category].some((value) => value?.toLowerCase().includes(normalizedQuery)));

  useEffect(() => {
    let active = true;
    api('/admin/products/featured')
      .then((result) => {
        if (!active) return;
        setSelected(result.featuredProductIds ?? []);
        setMinimum(result.minimum ?? fallbackMinimum);
      })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  function toggle(id) {
    setSelected((current) => current.includes(id)
      ? current.filter((productId) => productId !== id)
      : [...current, id]);
  }

  async function save() {
    setPending(true);
    setError('');
    try {
      await api('/admin/products/featured', {
        method: 'PUT',
        body: { ids: selected },
        toast: {
          title: 'Featured products updated',
          description: selected.length ? `${selected.length} product${selected.length === 1 ? '' : 's'} selected for the homepage.` : 'The homepage featured-products selection is empty.',
        },
      });
      onClose();
    } catch (failure) {
      setError(failure.fields?.featuredProductIds ?? failure.message);
    } finally {
      setPending(false);
    }
  }

  return <Modal title="Featured products" onClose={onClose} wide className="admin-scrollbar-hidden">
    <div className="grid gap-4 p-4 sm:p-5">
      <div className="flex items-start gap-3 rounded-md border border-border bg-background p-3">
        <Star className="mt-0.5 size-5 shrink-0 text-ochre-ink" aria-hidden="true" />
        <div className="grid gap-1">
          <p className="text-sm font-semibold">Choose at least {minimum} featured products.</p>
          <p className="text-xs text-muted">Their order below is their display order. Draft products stay selected but appear publicly only after publishing.</p>
        </div>
      </div>

      <section aria-labelledby="selected-featured-products" className="grid gap-2">
        <div className="flex items-center justify-between gap-3">
          <h3 id="selected-featured-products" className="font-bold">Selected products</h3>
          <span className="text-sm tabular-nums text-muted">{selected?.length ?? 0} selected · {minimum} minimum</span>
        </div>
        {selected === null ? <p className="text-sm text-muted" role="status">Loading selection…</p>
          : selected.length ? <ol className="grid gap-2">
            {selected.map((id, index) => {
              const record = byId.get(id);
              return <li key={id} className="flex min-w-0 items-center gap-3 rounded-md border border-border bg-panel p-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white">{index + 1}</span>
                <Thumbnail image={record?.draft.images[0]} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{record?.draft.name ?? 'Unavailable product'}</p>
                  {record && <div className="mt-1"><StatusBadge status={record.status} /></div>}
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button type="button" size="icon" variant="ghost" disabled={index === 0 || pending}
                    aria-label={`Move ${record?.draft.name ?? 'product'} up`} onClick={() => setSelected(moved(selected, index, -1))}><ArrowUp size={16} aria-hidden="true" /></Button>
                  <Button type="button" size="icon" variant="ghost" disabled={index === selected.length - 1 || pending}
                    aria-label={`Move ${record?.draft.name ?? 'product'} down`} onClick={() => setSelected(moved(selected, index, 1))}><ArrowDown size={16} aria-hidden="true" /></Button>
                  <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => toggle(id)}>Remove</Button>
                </div>
              </li>;
            })}
          </ol> : <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted">No featured products selected.</p>}
      </section>

      {selected !== null && <section aria-labelledby="choose-featured-products" className="grid gap-2">
        <h3 id="choose-featured-products" className="font-bold">Choose products</h3>
        <Field label="Search products" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        {matches.length ? <ul className="admin-scrollbar-hidden max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
          {matches.map((record) => {
            const checked = selected.includes(record.id);
            return <li key={record.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-background">
                <input type="checkbox" className="size-4 shrink-0 accent-cylinder" checked={checked}
                  onChange={() => toggle(record.id)} />
                <Thumbnail image={record.draft.images[0]} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{record.draft.name}</span>
                  <span className="block truncate text-xs text-muted">{[record.draft.sku, record.draft.category].filter(Boolean).join(' · ')}</span>
                </span>
                <StatusBadge status={record.status} />
              </label>
            </li>;
          })}
        </ul> : <p className="text-sm text-muted">No matching products.</p>}
      </section>}

      <FormAlert>{error}</FormAlert>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
        <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button type="button" variant="primary" onClick={save} disabled={pending || selected === null || selected.length < minimum}>
          {pending ? 'Saving…' : 'Save featured products'}
        </Button>
      </div>
    </div>
  </Modal>;
}
