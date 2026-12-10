import { useState } from 'react';
import { ArrowDown, ArrowUp, ImageIcon, PackagePlus, Plus, X } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { FaqsLink } from '@/components/FaqsLink.jsx';
import { ImageListPicker } from '@/components/images/ImagePicker.jsx';
import { SeoDetails, seoFromForm } from '@/components/SeoFields.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { moved } from '@/lib/utils';
import {
  maxBenefitLength, maxBenefits, maxDescriptionLength, maxLinkLabelLength, maxLinkLength, maxPackSizeLabelLength, maxPackSizes,
  maxProductImages, maxProductNameLength, productKinds,
} from '../../server/products/limits.js';
import { formatRupees, paiseFromRupees, rupeeText } from '../../server/products/prices.js';
import { maxSlugLength, slugFromText } from '../../server/publishing/slugs.js';

export function ProductsPage({ staff }) {
  const editable = canEdit(staff, 'products');
  const list = usePublishableList('/admin/products', { listName: 'products', itemName: 'product' });
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        title="Products"
        description="The Products page. Changes are saved as a Draft; the website shows them once you publish. Out of stock changes show at once."
      >
        {editable && !adding && <Button variant="forest" onClick={() => setAdding(true)}><PackagePlus className="size-4" aria-hidden="true" />Add Product</Button>}
      </PageHeader>
      {adding && (
        <ProductForm
          title="New Product"
          staff={staff}
          onCancel={() => setAdding(false)}
          onSave={async (details) => {
            await list.create(details, `${details.name} saved as a Draft. Publish to show it on the website.`);
            setAdding(false);
          }}
        />
      )}
      <PublishingMessages list={list} />
      {list.items?.length === 0 && <p className="text-muted">No Products yet.</p>}
      <ol className="grid gap-4">
        {list.items?.map((product, index) => (
          <ProductCard key={product.id} list={list} index={index} staff={staff} editable={editable} />
        ))}
      </ol>
    </>
  );
}

function ProductCard({ list, index, staff, editable }) {
  const [editing, setEditing] = useState(false);
  const { id, draft, status } = list.items[index];

  if (editing) {
    return (
      <li>
        <ProductForm
          title={`Edit ${draft.name}`}
          staff={staff}
          initial={draft}
          onCancel={() => setEditing(false)}
          onSave={async (details) => {
            await list.save(id, details);
            setEditing(false);
          }}
        />
      </li>
    );
  }

  /** @param {{ id: string, label: string, outOfStock: boolean }} packSize */
  const toggleStock = (packSize) => list.changeItem(
    () => api(`/admin/products/${id}/pack-sizes/${packSize.id}/stock`, { method: 'PUT', body: { outOfStock: !packSize.outOfStock } }),
    packSize.outOfStock ? `${packSize.label} is back in stock.` : `${packSize.label} is marked Out of stock.`,
  );

  return (
    <li className="grid gap-4 rounded-[1.35rem] border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-4">
        {draft.images[0]
          ? <img src={draft.images[0].sizes.small.url} alt="" className="h-16 w-24 rounded-xl bg-sage object-cover" />
          : <span className="grid h-16 w-24 place-items-center rounded-xl bg-sage text-forest" aria-hidden="true"><ImageIcon className="size-6" /></span>}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{draft.name}</p>
          <p className="text-sm text-muted">{productKinds[draft.kind]} · /products#{draft.slug}</p>
        </div>
        <StatusBadge status={status} />
        <FaqsLink staff={staff} place={`product:${id}`} name={draft.name} />
        {editable && <PublishingControls list={list} index={index} name={draft.name} onEdit={() => setEditing(true)} />}
      </div>
      {draft.packSizes.length > 0 && (
        <ul className="grid gap-2 border-t border-border pt-3" aria-label={`${draft.name} Pack sizes`}>
          {draft.packSizes.map((packSize) => (
            <li key={packSize.id} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="min-w-32 font-semibold">{packSize.label}</span>
              <span className="text-muted">{formatRupees(packSize.pricePaise)} inclusive of GST</span>
              {packSize.outOfStock && <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900">Out of stock</span>}
              {editable && (
                <Button variant="ghost" size="sm" disabled={list.pending} onClick={() => toggleStock(packSize)}>
                  {packSize.outOfStock ? 'Mark in stock' : 'Mark Out of stock'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * A Pack size row while editing; `price` is the rupee text as typed. Out of stock is changed from the list, where
 * it takes effect at once, so the form keeps whatever it currently is.
 */
const packSizeRow = (packSize) => ({
  id: packSize?.id,
  key: packSize?.id ?? crypto.randomUUID(),
  label: packSize?.label ?? '',
  price: packSize ? rupeeText(packSize.pricePaise) : '',
  outOfStock: packSize?.outOfStock ?? false,
});

function ProductForm({ title, staff, initial, onSave, onCancel }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [seoImage, setSeoImage] = useState(initial?.seo?.image ?? null);
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [slugEdited, setSlugEdited] = useState(Boolean(initial));
  const [kind, setKind] = useState(initial?.kind ?? 'orderable');
  const [images, setImages] = useState((initial?.images ?? []).map((image) => ({ image })));
  const [packSizes, setPackSizes] = useState((initial?.packSizes ?? []).map(packSizeRow));
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const shownSlug = slugEdited ? slug : slugFromText(name);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const linkLabel = String(form.get('learnMoreLabel')).trim();
    const linkHref = String(form.get('learnMoreHref')).trim();
    setPending(true);
    setErrors({});
    try {
      await onSave({
        name,
        seo: seoFromForm(form, seoImage),
        slug: shownSlug,
        description: form.get('description'),
        kind,
        quotationLink: kind === 'display-only' && form.get('quotationLink') === 'on',
        imageIds: images.map(({ image }) => image.id),
        benefits: String(form.get('benefits')).split('\n'),
        learnMore: linkLabel || linkHref ? { label: linkLabel, href: linkHref } : null,
        packSizes: kind === 'orderable'
          ? packSizes.map(({ id, label, price, outOfStock }) => ({ id, label, pricePaise: paiseFromRupees(price), outOfStock }))
          : [],
      });
    } catch (error) {
      setErrors(formErrors(error));
      setPending(false);
    }
  }

  /** @param {number} index @param {object} change */
  const changePackSize = (index, change) => setPackSizes((rows) => rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  /** @param {number} index @param {-1 | 1} offset */
  const movePackSize = (index, offset) => setPackSizes(moved(packSizes, index, offset));

  return (
    <section className="mb-6 max-w-3xl rounded-[1.35rem] border border-border bg-card p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <form className="mt-5 grid gap-4" onSubmit={submit} noValidate>
        <Field label="Name" name="name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" required maxLength={maxProductNameLength} error={errors.name} />
        <Field
          label="Slug (the Product's address on the Products page)"
          name="slug"
          value={shownSlug}
          onChange={(event) => { setSlug(event.target.value); setSlugEdited(true); }}
          autoComplete="off"
          maxLength={maxSlugLength}
          error={errors.slug}
        />
        <fieldset className="grid gap-2">
          <legend className="text-sm font-semibold">Kind</legend>
          {Object.entries(productKinds).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} />
              {label}
              <span className="text-sm text-muted">
                {value === 'orderable' ? '— Customers can order it in Pack sizes.' : '— Customers can’t order it, but can request a Quotation.'}
              </span>
            </label>
          ))}
          {errors.kind && <p className="text-sm text-rose-800">{errors.kind}</p>}
        </fieldset>
        <Field label="Description" name="description" multiline defaultValue={initial?.description} required maxLength={maxDescriptionLength} error={errors.description} />
        <SeoDetails initial={initial?.seo} image={seoImage} setImage={setSeoImage} imagesEditable={canEditImages(staff)} errors={errors} />
        <ImageListPicker label="Images (the first is shown on the Products page)" value={images} onChange={setImages} editable={canEditImages(staff)} max={maxProductImages} />
        <FormAlert>{errors.imageIds}</FormAlert>
        <Field
          label="Benefits and specifications (one per line, optional)"
          name="benefits"
          multiline
          defaultValue={initial?.benefits.join('\n')}
          maxLength={maxBenefits * (maxBenefitLength + 1)}
          error={errors.benefits}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Read more link text (optional)" name="learnMoreLabel" defaultValue={initial?.learnMore?.label} autoComplete="off" maxLength={maxLinkLabelLength} />
          <Field label="Read more link address" name="learnMoreHref" defaultValue={initial?.learnMore?.href} placeholder="/learn/…" autoComplete="off" maxLength={maxLinkLength} />
        </div>
        <FormAlert>{errors.learnMore}</FormAlert>
        {kind === 'display-only' && (
          <label className="flex items-center gap-2">
            <input type="checkbox" name="quotationLink" defaultChecked={initial?.quotationLink} />
            Show a “Request a quotation” email link
          </label>
        )}
        {kind === 'orderable' && (
          <fieldset className="grid gap-2">
            <legend className="text-sm font-semibold">Pack sizes (prices in rupees, inclusive of GST)</legend>
            {packSizes.length === 0 && <p className="text-sm text-muted">No Pack sizes yet. Customers can't order this Product until it has one.</p>}
            {packSizes.map((row, index) => (
              <div key={row.key} className="flex flex-wrap items-center gap-2">
                <input aria-label={`Pack size ${index + 1} label`} placeholder="25 kg bag" value={row.label} maxLength={maxPackSizeLabelLength}
                  onChange={(event) => changePackSize(index, { label: event.target.value })}
                  className="min-h-10 min-w-40 flex-1 rounded-lg border border-border bg-card px-3 outline-none focus:border-forest" />
                <input aria-label={`Pack size ${index + 1} price in rupees`} placeholder="₹ 450.00" inputMode="decimal" value={row.price}
                  onChange={(event) => changePackSize(index, { price: event.target.value })}
                  className="min-h-10 w-32 rounded-lg border border-border bg-card px-3 outline-none focus:border-forest" />
                {row.outOfStock && <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900">Out of stock</span>}
                <Button type="button" variant="ghost" size="sm" disabled={index === 0} onClick={() => movePackSize(index, -1)} aria-label={`Move Pack size ${index + 1} up`}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="sm" disabled={index === packSizes.length - 1} onClick={() => movePackSize(index, 1)} aria-label={`Move Pack size ${index + 1} down`}><ArrowDown className="size-4" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setPackSizes((rows) => rows.filter((_, at) => at !== index))} aria-label={`Remove Pack size ${index + 1}`}><X className="size-4" aria-hidden="true" /></Button>
              </div>
            ))}
            {packSizes.length < maxPackSizes && (
              <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setPackSizes((rows) => [...rows, packSizeRow()])}>
                <Plus className="size-4" aria-hidden="true" />Add Pack size
              </Button>
            )}
            <FormAlert>{errors.packSizes}</FormAlert>
          </fieldset>
        )}
        <FormAlert>{errors.quotationLink ?? errors.form}</FormAlert>
        <div className="flex gap-3">
          <Button type="submit" variant="forest" disabled={pending}>{pending ? 'Saving…' : 'Save Draft'}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </section>
  );
}
