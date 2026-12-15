import { useState } from 'react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { ImagePicker } from '@/components/images/ImagePicker.jsx';
import { paiseFromRupees, rupeeText } from '../../server/products/prices.js';

const fields = [['sku', 'SKU', 64], ['brand', 'Brand', 100], ['category', 'Category', 100]];
const shipping = [['weightGrams', 'Weight (g)'], ['lengthMm', 'Length (mm)'], ['widthMm', 'Width (mm)'], ['heightMm', 'Height (mm)']];

export function readProductFields(form) {
  const text = (key) => String(form.get(key) ?? '').trim();
  return {
    ...Object.fromEntries(fields.map(([key]) => [key, text(key)])),
    ...Object.fromEntries(shipping.map(([key]) => [key, text(key) ? Number(text(key)) : null])),
    tags: text('tags').split(',').map((tag) => tag.trim()).filter(Boolean),
    videoUrl: text('videoUrl'), canonicalUrl: text('canonicalUrl'), deliveryEstimate: text('deliveryEstimate'),
    codAvailable: form.get('codAvailable') === 'on',
    relatedProductIds: form.getAll('relatedProductIds'),
    specifications: form.getAll('specKey').map((key, index) => ({ key, value: form.getAll('specValue')[index] }))
      .filter(({ key, value }) => String(key).trim() || String(value).trim()),
  };
}

export function ProductCatalogueFields({ initial, errors }) {
  return <div className="grid gap-3 sm:grid-cols-2">
    {fields.map(([key, label, limit]) => <Field key={key} label={label} name={key} maxLength={limit} defaultValue={initial?.[key]} error={errors[key]} />)}
    <Field label="Tags separated by commas" name="tags" defaultValue={initial?.tags?.join(', ')} error={errors.tags} />
  </div>;
}

export function RelatedProductsField({ initial, records, error, onDirty }) {
  const [selected, setSelected] = useState(initial?.relatedProductIds ?? []);
  const [query, setQuery] = useState('');
  const matches = records.filter(({ draft }) => [draft.name, draft.sku].some((text) => text?.toLowerCase().includes(query.trim().toLowerCase())));
  const recordsById = new Map(records.map((record) => [record.id, record]));
  function toggle(id, checked) {
    setSelected((items) => checked ? [...items, id] : items.filter((item) => item !== id));
    onDirty();
  }

  return <div className="grid gap-3">
    {selected.map((id) => <input key={id} type="hidden" name="relatedProductIds" value={id} />)}
    {selected.length > 0 && <ul className="flex flex-wrap gap-1.5" aria-label="Selected related products">
      {selected.map((id) => <li key={id} className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 text-xs">
        <span className="break-all">{recordsById.get(id)?.draft.name ?? 'Unavailable product'}</span>
        <Button type="button" variant="ghost" size="sm" className="min-h-8 px-1.5" onClick={() => toggle(id, false)}
          aria-label={`Remove ${recordsById.get(id)?.draft.name ?? 'unavailable product'}`}>×</Button>
      </li>)}
    </ul>}
    {records.length > 0 ? <>
      <Field label="Find related products" type="search" value={query}
        onChange={(event) => { event.stopPropagation(); setQuery(event.target.value); }}
        onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
      {matches.length ? <ul className="max-h-44 overflow-auto rounded border border-border divide-y divide-border">
        {matches.map(({ id, draft }) => <li key={id}>
          <label className="flex min-h-10 items-center gap-2 px-3 py-1.5 text-sm">
            <input type="checkbox" className="size-4 shrink-0 accent-cylinder" checked={selected.includes(id)} onChange={(event) => toggle(id, event.target.checked)} />
            <span className="min-w-0 break-words">{draft.name}</span>
            {draft.sku && <span className="ml-auto text-xs text-muted">{draft.sku}</span>}
          </label>
        </li>)}
      </ul> : <p className="text-sm text-muted">No matching products.</p>}
    </> : <p className="text-sm text-muted">No other products are available to link.</p>}
    <FormAlert>{error}</FormAlert>
  </div>;
}

export function ProductShippingFields({ initial, errors }) {
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      {shipping.map(([key, label]) => <Field key={key} label={label} name={key} type="number" min="1" max="1000000" defaultValue={initial?.[key]} error={errors[key]} />)}
      <Field label="Delivery estimate" name="deliveryEstimate" defaultValue={initial?.deliveryEstimate} maxLength={120} error={errors.deliveryEstimate} />
    </div>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="codAvailable" defaultChecked={initial?.codAvailable !== false} /> Cash on delivery available</label>
  </>;
}

export function ProductSpecifications({ initial, disabled, error, onDirty }) {
  const [specs, setSpecs] = useState(() => (initial?.specifications ?? []).map((row) => ({ ...row, id: crypto.randomUUID() })));
  function change(rows) { setSpecs(rows); onDirty(); }
  return <>
    {specs.map((row, index) => <div key={row.id} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <Field label={`Specification ${index + 1}`} name="specKey" defaultValue={row.key} maxLength={80} />
      <Field label="Value" name="specValue" defaultValue={row.value} maxLength={300} />
      <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => change(specs.filter((item) => item.id !== row.id))}>Remove</Button>
    </div>)}
    <Button type="button" size="sm" className="justify-self-start" disabled={disabled || specs.length >= 40} onClick={() => change([...specs, { id: crypto.randomUUID(), key: '', value: '' }])}>Add specification</Button>
    <FormAlert>{error}</FormAlert>
  </>;
}

const localDate = (date) => date ? new Date(date).toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).replace(' ', 'T').slice(0, 16) : '';
const price = (amount) => amount == null ? '' : rupeeText(amount);
export function packExtraFields(pack) {
  return {
    sku: pack?.sku ?? '', size: pack?.size ?? '', color: pack?.color ?? '', weight: pack?.weight ?? '',
    image: pack?.image ?? null, mrp: price(pack?.mrpPaise), sale: price(pack?.salePricePaise),
    saleStart: localDate(pack?.saleStartsAt), saleEnd: localDate(pack?.saleEndsAt),
  };
}

export function packExtraPayload(row) {
  const paise = (value) => value.trim() ? paiseFromRupees(value) : null;
  const date = (value) => value ? value + ':00+05:30' : null;
  return {
    sku: row.sku, size: row.size, color: row.color, weight: row.weight, imageId: row.image?.id ?? null,
    mrpPaise: paise(row.mrp), salePricePaise: paise(row.sale), saleStartsAt: date(row.saleStart), saleEndsAt: date(row.saleEnd),
  };
}

export function VariantFields({ row, update, imagesEditable }) {
  return <details className="basis-full rounded-md border border-border p-2">
    <summary className="text-sm font-semibold">Variant options and sale pricing</summary>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {[['sku', 'Variant SKU'], ['size', 'Size'], ['color', 'Colour'], ['weight', 'Weight label'], ['mrp', 'MRP in rupees'], ['sale', 'Sale price in rupees']].map(([key, label]) =>
        <Field key={key} label={label} value={row[key]} maxLength={64} onChange={(event) => update({ [key]: event.target.value })} />)}
      <Field label="Sale starts (IST)" type="datetime-local" value={row.saleStart} onChange={(event) => update({ saleStart: event.target.value })} />
      <Field label="Sale ends (IST)" type="datetime-local" value={row.saleEnd} onChange={(event) => update({ saleEnd: event.target.value })} />
      <ImagePicker label="Variant image" value={row.image} onChange={(image) => update({ image })} editable={imagesEditable} />
    </div>
  </details>;
}
