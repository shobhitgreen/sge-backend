import { useEffect, useRef, useState } from 'react';
import { Link, guardAdminNavigation, navigate, queryHref } from '@/lib/route.jsx';
import { ProductReviewsPage } from '@/pages/ProductReviewsPage.jsx';
import { RouteState } from '@/pages/RouteState.jsx';
import { ArrowDown, ArrowLeft, ArrowUp, Eye, MessageSquareText, PackagePlus, Plus, Star, X } from 'lucide-react';
import { FeaturedProductsDialog } from '@/components/FeaturedProductsDialog.jsx';
import { PublishableView } from '@/components/PublishableView.jsx';
import { ProductDescriptionEditor } from '@/components/ProductDescriptionEditor.jsx';
import { ProductFaqFields } from '@/components/ProductFaqFields.jsx';
import { ProductPrice, ProductStock, ProductStockDialog, productPacks, productPrice } from '@/components/ProductInventory.jsx';
import { ProductCsvImport } from '@/components/ProductCsvImport.jsx';
import { ProductDraftPreview } from '@/components/ProductDraftPreview.jsx';
import { ProductCatalogueFields, ProductShippingFields, ProductSpecifications, RelatedProductsField, VariantFields, packExtraFields, packExtraPayload, readProductFields } from '@/components/ProductFields.jsx';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { FaqsLink } from '@/components/FaqsLink.jsx';
import { ImageListPicker } from '@/components/images/ImagePicker.jsx';
import { SeoFields, seoFromForm } from '@/components/SeoFields.jsx';
import { permanentProductRemovalWarning, PublishingMessages, StatusBadge, usePublishableList } from '@/components/publishing.jsx';
import { Button, buttonVariants } from '@/components/ui/button.jsx';
import { EditorWorkspace } from '@/components/ui/editor-workspace.jsx';
import { controlClass, Field } from '@/components/ui/field.jsx';
import { Thumbnail } from '@/components/ui/item-list.jsx';
import { StateLabel } from '@/components/ui/state.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { canEdit, canEditImages } from '@/lib/areas';
import { formErrors } from '@/lib/form-errors';
import { moved } from '@/lib/utils';
import {
  maxBenefitLength, maxBenefits, maxLinkLabelLength, maxLinkLength, maxPackSizeLabelLength, maxPackSizes,
  maxProductImages, maxProductNameLength, productKinds,
} from '../../server/products/limits.js';
import { paiseFromRupees, rupeeText } from '../../server/products/prices.js';
import { maxSlugLength, slugFromText } from '../../server/publishing/slugs.js';

export function ProductsPage({ staff, detail, searchParams }) {
  if (detail === 'reviews' || detail?.startsWith('reviews/')) {
    const requested = detail.split('/')[1];
    const status = requested === 'approved' || requested === 'rejected' ? requested : 'pending';
    return <ProductReviewsPage key={status} staff={staff} status={status} />;
  }
  return <ProductCatalogue staff={staff} detail={detail} searchParams={searchParams} />;
}

function ProductCatalogue({ staff, detail, searchParams }) {
  const editable = canEdit(staff, 'products');
  const list = usePublishableList('/admin/products', { listName: 'products', itemName: 'product' });
  const [stockId, setStockId] = useState(null);
  const [featuredOpen, setFeaturedOpen] = useState(false);
  const adding = detail === 'new';
  const record = detail && !adding ? list.items?.find(({ id }) => id === detail) : null;
  const view = Object.fromEntries(searchParams);
  const copyId = adding ? view.copy : undefined;
  delete view.copy;
  const path = '/admin/products';
  const href = (suffix = '', extra = {}) => queryHref(path + suffix, { ...view, ...extra });
  const back = () => navigate(href());
  const copy = list.items?.find(({ id }) => id === copyId)?.draft;
  const categories = [...new Set(list.items?.map(({ draft }) => draft.category).filter(Boolean))].sort();
  const stockRecord = list.items?.find(({ id }) => id === stockId);
  const now = Date.now();

  if (list.items && ((copyId && !copy) || (detail && !adding && !record))) return <RouteState />;

  function stockButton(item) {
    return item.draft.packSizes.length > 0 && <Button type="button" size="sm" variant="ghost"
      aria-label={`Price and stock for ${item.draft.name}`} onClick={() => setStockId(item.id)}>Price &amp; stock</Button>;
  }

  const addButton = editable && <Button type="button" variant="primary" onClick={() => navigate(href('/new'))}>
    <PackagePlus className="size-4" aria-hidden="true" />Add product
  </Button>;

  return <>
    {detail && <Link href={href()} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" />Products
    </Link>}
    <PageHeader title={adding ? (copyId ? 'Duplicate product' : 'New product') : record?.draft.name ?? (detail ? 'Product details' : 'Products')}
      description={!detail ? 'Manage the catalogue, pack pricing, inventory, and publishing.' : adding ? 'Save a draft to set up stock, FAQs, and publishing.' : undefined}>
      {record && <StatusBadge status={record.status} />}
      {!detail && <>
        <Link href="/admin/products/reviews/pending" className={buttonVariants({ variant: 'ghost' })}><MessageSquareText className="size-4" aria-hidden="true" />Reviews</Link>
        {editable && list.items && <Button type="button" variant="ghost" onClick={() => setFeaturedOpen(true)}><Star className="size-4" aria-hidden="true" />Featured products</Button>}
        {editable && list.items && <ProductCsvImport onImported={list.include} />}
        {addButton}
      </>}
      </PageHeader>
    {detail ? <>
      <PublishingMessages list={list} />
      {adding && list.items && <ProductForm key={copyId ?? 'new'} staff={staff} records={list.items}
          initial={copy && { ...copy, name: (copy.name + ' (copy)').slice(0, maxProductNameLength), sku: '', slug: '', packSizes: copy.packSizes.map(({ id, ...pack }) => ({ ...pack, sku: '' })) }}
        onCancel={back} onSave={(details) => list.create(details, 'Product draft saved.')}
        onSaved={({ id }) => navigate(href('/' + id))} />}
      {record && editable && <ProductForm key={record.id} staff={staff} records={list.items.filter(({ id }) => id !== record.id)}
        initial={record.draft} record={record} list={list} onCancel={back}
        onSave={(details) => list.save(record.id, details)} onDelete={async () => {
          if (await list.remove(record.id, record.draft.name, false, permanentProductRemovalWarning(record.draft.name))) back();
        }} />}
      {record && !editable && <section className="grid gap-4 rounded-md border border-border bg-panel p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Thumbnail image={record.draft.images[0]} />
          <div><p className="font-semibold">{productKinds[record.draft.kind]}</p><p className="text-sm text-muted">{record.draft.sku}</p></div>
        </div>
        {record.draft.shortDescription && <p className="text-sm">{record.draft.shortDescription}</p>}
        <ProductPrice record={record} now={now} />
        <ProductStock record={record} />
        <div className="flex flex-wrap gap-2">{stockButton(record)}<FaqsLink staff={staff} place={`product:${record.id}`} name={record.draft.name} /></div>
      </section>}
    </> : <>
      {list.items?.length > 0 && <ProductOverview records={list.items} />}
      <PublishableView list={list} staff={staff} editable={editable} archive statusAfterDetails
        label="Products" path={path} params={searchParams} getName={({ draft }) => draft.name}
        getHref={({ id }) => href('/' + id)} getImage={({ draft }) => draft.images[0]}
        extraColumns={[
          { key: 'sku', label: 'SKU', value: ({ draft }) => draft.sku || undefined },
          { key: 'category', label: 'Category', value: ({ draft }) => draft.category || undefined },
          { key: 'price', label: 'Draft price', numeric: true, value: (item) => productPrice(item, now), render: (item) => <ProductPrice record={item} now={now} /> },
          { key: 'stock', label: 'Pack stock', value: (item) => [...new Set(productPacks(item).map(({ label }) => label))].join(', '),
            render: (item) => <div className="grid w-40 justify-items-start gap-1"><ProductStock record={item} />{stockButton(item)}</div> },
          { key: 'kind', label: 'Type', hiddenByDefault: true, value: ({ draft }) => productKinds[draft.kind] },
          { key: 'brand', label: 'Brand', hiddenByDefault: true, value: ({ draft }) => draft.brand },
          { key: 'description', label: 'Short description', hiddenByDefault: true, value: ({ draft }) => draft.shortDescription,
            render: ({ draft }) => <p className="max-w-48 truncate">{draft.shortDescription}</p> },
          { key: 'packs', label: 'Pack sizes', hiddenByDefault: true, value: ({ draft }) => draft.packSizes.length, numeric: true },
        ]}
        filters={[
          { key: 'kind', label: 'Product type', all: 'All product types', options: Object.entries(productKinds).map(([value, label]) => ({ value, label })), match: ({ draft }, value) => draft.kind === value },
          { key: 'category', label: 'Category', all: 'All categories', options: categories.map((value) => ({ value, label: value })), match: ({ draft }, value) => draft.category === value },
          { key: 'stock', label: 'Stock', all: 'All stock', options: stockFilters, match: (item, value) => stockMatches(item, value) },
        ]}
        searchText={({ draft }) => [draft.name, draft.slug, draft.sku, draft.brand, draft.category, productKinds[draft.kind], ...draft.packSizes.map(({ sku }) => sku)].join(' ')}
        renderDetails={(item) => <div className="grid gap-2 border-t border-border pt-2">
          <p className="text-xs text-muted">{[item.draft.sku, item.draft.category, productKinds[item.draft.kind]].filter(Boolean).join(' · ')}</p>
          <ProductPrice record={item} now={now} />
          <ProductStock record={item} />
          <div className="justify-self-start">{stockButton(item)}</div>
        </div>}
        emptyAction={!list.items?.length ? addButton : undefined}
        onDuplicate={({ id }) => navigate(href('/new', { copy: id }))} />
    </>}
    {stockRecord && <ProductStockDialog key={stockRecord.id} list={list} record={stockRecord} editable={editable} onClose={() => setStockId(null)} />}
    {featuredOpen && list.items && <FeaturedProductsDialog records={list.items} onClose={() => setFeaturedOpen(false)} />}
  </>;
}

const stockFilters = [
  { value: 'available', label: 'Available to order' },
  { value: 'low', label: 'Low stock' },
  { value: 'backorder', label: 'Backorder' },
  { value: 'unavailable', label: 'Unavailable to order' },
];

function stockMatches(record, value) {
  const packs = productPacks(record);
  if (value === 'low') return packs.some(({ label }) => label === 'Low stock');
  if (value === 'backorder') return packs.some(({ label }) => label === 'Backorder');
  return packs.some(({ available }) => available) === (value === 'available');
}

function ProductOverview({ records }) {
  const active = records.filter(({ status }) => status !== 'archived');
  const totals = [
    ['Products', active.length],
    ['On the website', active.filter(({ published }) => published).length],
    ['Waiting to publish', active.filter(({ status }) => status === 'draft' || status === 'changed').length],
    ['Low-stock products', active.filter((record) => stockMatches(record, 'low')).length],
  ];
  return <dl aria-label="Catalogue overview" className="mb-5 grid grid-cols-2 gap-2 lg:grid-cols-4">
    {totals.map(([label, value]) => <div key={label} className="rounded-md border border-border bg-panel px-3 py-2.5">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-1 text-xl font-bold tabular-nums">{value}</dd>
    </div>)}
  </dl>;
}

/**
 * Draft pack prices are edited in rupees. The immediate stock controls own the saved override.
 */
const packSizeRow = (packSize) => ({
  ...packExtraFields(packSize),
  id: packSize?.id,
  key: packSize?.id ?? crypto.randomUUID(),
  label: packSize?.label ?? '',
  price: packSize ? rupeeText(packSize.pricePaise) : '',
  gst: packSize?.gstRateBps == null ? '' : String(packSize.gstRateBps / 100),
  hsnCode: packSize?.hsnCode ?? '',
  outOfStock: packSize?.outOfStock ?? false,
});

function ProductForm({ staff, initial, records, record, list, onSave, onSaved, onCancel, onDelete }) {
  const [description, setDescription] = useState({ description: initial?.description ?? '', descriptionHtml: initial?.descriptionHtml ?? '' });
  const [name, setName] = useState(initial?.name ?? '');
  const [seoImage, setSeoImage] = useState(initial?.seo?.image ?? null);
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [slugEdited, setSlugEdited] = useState(Boolean(initial?.slug));
  const [kind, setKind] = useState(initial?.kind ?? 'orderable');
  const [images, setImages] = useState((initial?.images ?? []).map((image) => ({ image })));
  const [packSizes, setPackSizes] = useState((initial?.packSizes ?? []).map(packSizeRow));
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const dirty = useRef(false);
  const saving = useRef(false);
  const errorSummary = useRef(null);
  const [unsaved, setUnsaved] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const markDirty = () => {
    dirty.current = true;
    setUnsaved(true);
  };
  useEffect(() => {
    if (Object.keys(errors).length) errorSummary.current?.focus();
  }, [errors]);
  useEffect(() => {
    const remove = guardAdminNavigation(() => !saving.current && (!dirty.current || window.confirm('Leave without saving product changes?')));
    const beforeUnload = (event) => {
      if (!dirty.current && !saving.current) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => { remove(); window.removeEventListener('beforeunload', beforeUnload); };
  }, []);
  const shownSlug = slugEdited ? slug : slugFromText(name);

  function previewFrom(form) {
    const data = new FormData(form);
    const linkLabel = String(data.get('learnMoreLabel')).trim();
    const linkHref = String(data.get('learnMoreHref')).trim();
    const fields = readProductFields(data);
    return {
      ...fields,
      name,
      slug: shownSlug,
      ...description,
      shortDescription: String(data.get('shortDescription') ?? '').trim(),
      kind,
      quotationLink: kind === 'display-only' && data.get('quotationLink') === 'on',
      images: images.map(({ image }) => image),
      benefits: String(data.get('benefits') ?? '').split('\n').map((item) => item.trim()).filter(Boolean),
      learnMore: linkLabel || linkHref ? { label: linkLabel, href: linkHref } : null,
      packSizes: kind === 'orderable' ? packSizes.map((row) => ({
        ...row,
        pricePaise: paiseFromRupees(row.price),
        mrpPaise: row.mrp.trim() ? paiseFromRupees(row.mrp) : null,
        salePricePaise: row.sale.trim() ? paiseFromRupees(row.sale) : null,
      })) : [],
      seo: {
        title: String(data.get('seoTitle') ?? '').trim(),
        description: String(data.get('seoDescription') ?? '').trim(),
        image: seoImage,
      },
      relatedProducts: fields.relatedProductIds.map((id) => records.find((item) => item.id === id)).filter(Boolean),
    };
  }

  async function submit(event) {
    event.preventDefault();
    if (saving.current || list?.pending) return;
    const form = new FormData(event.currentTarget);
    const linkLabel = String(form.get('learnMoreLabel')).trim();
    const linkHref = String(form.get('learnMoreHref')).trim();
    const badTax = kind === 'orderable' ? packSizes.findIndex(({ gst }) => gst.trim()
      && (!/^[0-9]{1,3}(\.[0-9]{1,2})?$/.test(gst.trim()) || Number(gst) > 100)) : -1;
    if (badTax !== -1) {
      setErrors({ packSizes: `Pack size ${badTax + 1}. Enter a GST rate from 0 to 100 with up to two decimal places.` });
      return;
    }
    if (kind === 'orderable' && packSizes.some((row) => [row.mrp, row.sale].some((value) => value.trim() && !Number.isFinite(paiseFromRupees(value))))) {
      setErrors({ packSizes: 'Use valid rupee amounts for MRP and sale price.' });
      return;
    }
    saving.current = true;
    setPending(true);
    setErrors({});
    try {
      const saved = await onSave({
        ...readProductFields(form),
        name,
        seo: seoFromForm(form, seoImage),
        slug: shownSlug,
        ...description,
        shortDescription: form.get('shortDescription'),
        kind,
        quotationLink: kind === 'display-only' && form.get('quotationLink') === 'on',
        imageIds: images.map(({ image }) => image.id),
        benefits: String(form.get('benefits')).split('\n'),
        learnMore: linkLabel || linkHref ? { label: linkLabel, href: linkHref } : null,
        packSizes: kind === 'orderable'
          ? packSizes.map((row) => {
            const { id, label, price, outOfStock, gst, hsnCode } = row;
            return {
            ...packExtraPayload(row),
            id, label, pricePaise: paiseFromRupees(price), outOfStock,
            gstRateBps: gst.trim() ? Math.round(Number(gst) * 100) : null, hsnCode: hsnCode.trim() || null,
            };
          })
          : [],
      });
      if (saved?.draft) setPackSizes(saved.draft.packSizes.map(packSizeRow));
      dirty.current = false;
      setUnsaved(false);
      saving.current = false;
      onSaved?.(saved);
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  /** @param {number} index @param {object} change */
  const changePackSize = (index, change) => { markDirty(); setPackSizes((rows) => rows.map((row, at) => (at === index ? { ...row, ...change } : row))); };
  /** @param {number} index @param {-1 | 1} offset */
  const movePackSize = (index, offset) => { markDirty(); setPackSizes(moved(packSizes, index, offset)); };

  const sections = [
    ['basics', 'Basic information'], ['description', 'Description'], ['media', 'Media'],
    ...(kind === 'orderable' ? [['pricing', 'Packs & pricing']] : []),
    ...(record && kind === 'orderable' ? [['inventory', 'Inventory']] : []),
    ['shipping', 'Shipping'], ['specifications', 'Specifications'], ['related', 'Related products'], ['seo', 'SEO'],
    ...(record && canEdit(staff, 'faqs') ? [['faqs', 'FAQs']] : []),
  ];
  const busy = pending || list?.pending;
  const canPublish = Boolean(record && record.status !== 'published');
  const imagesEditable = canEditImages(staff);
  function closeStock() {
    setPackSizes(record.draft.packSizes.map(packSizeRow));
    setStockOpen(false);
  }

  return <>
    <nav aria-label="Product sections" className="mb-4 flex flex-wrap gap-1 rounded-md border border-border bg-panel p-2">
      {sections.map(([id, label]) => <SectionLink key={id} id={id}>{label}</SectionLink>)}
    </nav>
    <EditorWorkspace onSubmit={submit} noValidate pending={busy}
      side={<>
        {record ? <StatusBadge status={record.status} /> : <StateLabel tone="idle">New draft</StateLabel>}
        <p className="text-sm text-muted">{record?.published
          ? 'The website shows the published version until you publish your saved changes.'
          : 'This product stays off the website until you publish it.'}</p>
        {canPublish && unsaved && <p className="text-sm font-medium text-ochre-ink">Save your changes to enable publishing.</p>}
      </>}
      status={pending ? 'Saving draft…' : unsaved ? 'Unsaved changes' : record ? 'Draft up to date' : undefined}
      actions={<>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={busy}>{record ? 'Back to products' : 'Cancel'}</Button>
        <Button type="button" size="sm" disabled={busy} onClick={(event) => setPreview(previewFrom(event.currentTarget.form))}>
          <Eye className="size-4" aria-hidden="true" />Preview
        </Button>
        <Button type="submit" size="sm" variant={canPublish && !unsaved ? 'secondary' : 'primary'} disabled={busy}>Save draft</Button>
        {canPublish && <Button type="button" size="sm" variant="primary" disabled={busy || unsaved} onClick={() => {
          setErrors({});
          list.publish(record.id, (error) => setErrors(formErrors(error)));
        }}>Publish</Button>}
      </>}>
      {Object.keys(errors).length > 0 && <div ref={errorSummary} tabIndex={-1} aria-labelledby="product-errors" className="rounded-md border border-signal bg-signal-wash p-3 text-sm">
        <h2 id="product-errors" className="font-bold">Review the product details</h2>
        <ul className="ml-4 list-disc space-y-1">
          {Object.entries(errors).map(([field, message]) => <li key={field}>
            {errorSections[field] ? <SectionLink id={errorSections[field]} error>{message}</SectionLink> : message}
          </li>)}
        </ul>
      </div>}
      <div className="grid gap-3" inert={pending} onChange={markDirty}>
        <ProductSection id="basics" title="Basic information">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Product name" name="name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" required maxLength={maxProductNameLength} error={errors.name} />
            <Field label="URL slug" name="slug" value={shownSlug} onChange={(event) => { setSlug(event.target.value); setSlugEdited(true); }}
              autoComplete="off" maxLength={maxSlugLength} error={errors.slug} />
          </div>
          <ProductCatalogueFields initial={initial} errors={errors} />
          <Field label="Canonical URL" name="canonicalUrl" type="url" defaultValue={initial?.canonicalUrl} error={errors.canonicalUrl} />
        <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">Product type</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(productKinds).map(([value, label]) => (
                <label key={value} className={`flex cursor-pointer gap-2 rounded border p-3 ${kind === value ? 'border-cylinder bg-cylinder-wash' : 'border-border-strong'}`}>
                  <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="mt-1 accent-cylinder" />
                  <span><span className="block text-sm font-semibold">{label}</span><span className="text-xs text-muted">{value === 'orderable' ? 'Customers can buy packs.' : 'Show product information only.'}</span></span>
              </label>
            ))}
          </div>
            <FormAlert>{errors.kind}</FormAlert>
        </fieldset>
          {kind === 'display-only' && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="quotationLink" defaultChecked={initial?.quotationLink} />
            Show a “Request a quotation” email link
          </label>}
          <FormAlert>{errors.quotationLink}</FormAlert>
        </ProductSection>
        <ProductSection id="description" title="Description">
          <Field label="Short description" name="shortDescription" multiline defaultValue={initial?.shortDescription}
            className="min-h-20" maxLength={240} hint="Plain text for catalogue summaries." error={errors.shortDescription} />
          <ProductDescriptionEditor initial={initial} error={errors.description} onChange={(value) => { markDirty(); setDescription(value); }} imagesEditable={imagesEditable} />
          <Field label="Benefits (one per line)" name="benefits" multiline defaultValue={initial?.benefits?.join('\n')}
            maxLength={maxBenefits * (maxBenefitLength + 1)} error={errors.benefits} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Read more link text" name="learnMoreLabel" defaultValue={initial?.learnMore?.label} autoComplete="off" maxLength={maxLinkLabelLength} />
            <Field label="Read more link address" name="learnMoreHref" defaultValue={initial?.learnMore?.href} placeholder="/learn/…" autoComplete="off" maxLength={maxLinkLength} />
          </div>
          <FormAlert>{errors.learnMore}</FormAlert>
        </ProductSection>
        <ProductSection id="media" title="Media" description="The cover is the first image. Drag images or use the move buttons to reorder them.">
          <ImageListPicker label="Product images" value={images} onChange={(value) => { markDirty(); setImages(value); }} editable={imagesEditable}
            max={maxProductImages} dragOrder showCover />
          <FormAlert>{errors.imageIds}</FormAlert>
          <Field label="Product video URL" name="videoUrl" type="url" defaultValue={initial?.videoUrl} error={errors.videoUrl} />
        </ProductSection>
        {kind === 'orderable' && <ProductSection id="pricing" title="Packs & pricing" description="Draft prices include GST. Set pack options and sale dates here, then publish to apply them.">
          {packSizes.length === 0 && <p className="text-sm text-muted">Add a pack size before publishing an orderable product.</p>}
            {packSizes.map((row, index) => (
              <div key={row.key} className="flex flex-wrap items-end gap-2 rounded-md border border-border bg-background p-3">
                <h3 className="basis-full text-sm font-semibold">Pack {index + 1}</h3>
                <div className="w-full sm:min-w-32 sm:flex-1"><Field label="Pack name" aria-label={`Pack size ${index + 1} label`} placeholder="25 kg bag" value={row.label}
                  maxLength={maxPackSizeLabelLength} onChange={(event) => changePackSize(index, { label: event.target.value })} /></div>
                <div className="w-full sm:w-32"><Field label="Price (₹)" aria-label={`Pack size ${index + 1} price in rupees`} inputMode="decimal" value={row.price}
                  onChange={(event) => changePackSize(index, { price: event.target.value })} /></div>
                {row.outOfStock && <StateLabel tone="signal">Out of stock</StateLabel>}
                <Button type="button" variant="ghost" size="icon" disabled={index === 0} onClick={() => movePackSize(index, -1)} aria-label={`Move Pack size ${index + 1} up`}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="icon" disabled={index === packSizes.length - 1} onClick={() => movePackSize(index, 1)} aria-label={`Move Pack size ${index + 1} down`}><ArrowDown className="size-4" aria-hidden="true" /></Button>
                <Button type="button" variant="danger" size="icon" onClick={() => { markDirty(); setPackSizes((rows) => rows.filter((_, at) => at !== index)); }} aria-label={`Remove Pack size ${index + 1}`}><X className="size-4" aria-hidden="true" /></Button>
                <div className="mb-2 flex basis-full flex-wrap gap-3">
                  <label className="grid gap-1 text-xs font-semibold">
                    GST rate (%)
                    <input aria-label={`Pack size ${index + 1} GST rate`} inputMode="decimal" placeholder="18 for drafts"
                      value={row.gst} maxLength={6} onChange={(event) => changePackSize(index, { gst: event.target.value })}
                      className={controlClass + ' w-36'} />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold">
                    HSN code
                    <input aria-label={`Pack size ${index + 1} HSN code`} inputMode="numeric" placeholder="Optional"
                      value={row.hsnCode} maxLength={8} onChange={(event) => changePackSize(index, { hsnCode: event.target.value })}
                      className={controlClass + ' w-36'} />
                  </label>
                </div>
                <VariantFields row={row} update={(change) => changePackSize(index, change)} imagesEditable={canEditImages(staff)} />
              </div>
            ))}
            {packSizes.length < maxPackSizes && (
              <Button type="button" variant="secondary" size="sm" className="justify-self-start" onClick={() => { markDirty(); setPackSizes((rows) => [...rows, packSizeRow()]); }}>
                <Plus className="size-4" aria-hidden="true" />Add Pack size
              </Button>
            )}

            <FormAlert>{errors.packSizes}</FormAlert>
        </ProductSection>}
        {record && kind === 'orderable' && <ProductSection id="inventory" title="Inventory" description="Stock quantities and overrides are managed separately and can affect ordering immediately.">
          <ProductStock record={record} />
          {record.draft.packSizes.length > 0 ? <>
            <Button className="justify-self-start" type="button" size="sm" disabled={busy || unsaved} onClick={() => setStockOpen(true)}>Manage price &amp; stock</Button>
            {unsaved && <p className="text-xs text-muted">Save your draft before opening live price and stock controls.</p>}
          </> : <p className="text-sm text-muted">Save at least one pack to manage inventory.</p>}
        </ProductSection>}
        <ProductSection id="shipping" title="Shipping"><ProductShippingFields initial={initial} errors={errors} /></ProductSection>
        <ProductSection id="specifications" title="Specifications">
          <ProductSpecifications initial={initial} disabled={busy} error={errors.specifications} onDirty={markDirty} />
        </ProductSection>
        <ProductSection id="related" title="Related products">
          <RelatedProductsField initial={initial} records={records} error={errors.relatedProductIds} onDirty={markDirty} />
        </ProductSection>
        <ProductSection id="seo" title="SEO">
          <SeoFields initial={initial?.seo} image={seoImage} setImage={(value) => { markDirty(); setSeoImage(value); }}
            imagesEditable={imagesEditable} errors={errors} publicPath={'/products/' + shownSlug} />
        </ProductSection>
      </div>
    </EditorWorkspace>
    {record && canEdit(staff, 'faqs') && <ProductFaqFields key={record.id} productId={record.id} />}
    {record && <section className="mt-4 grid gap-3 rounded-md border border-border bg-panel p-4" aria-label="Product lifecycle">
      <div>
        <h2 className="font-bold">Product lifecycle</h2>
        <p className="text-sm text-muted">Archive a product to remove it from the website and keep its record.</p>
      </div>
      {unsaved && <p className="text-xs text-muted">Save changes to enable lifecycle actions.</p>}
      <div className="flex flex-wrap gap-2">
        {record.status !== 'archived' && <Button type="button" size="sm" disabled={busy || unsaved} onClick={() => {
          if (window.confirm(`Archive ${record.draft.name} and hide it from the website?`)) list.archive(record.id);
        }}>Archive</Button>}
        <Button type="button" size="sm" variant="danger" disabled={busy || unsaved} onClick={onDelete}>Delete permanently</Button>
      </div>
    </section>}
    {record && stockOpen && <ProductStockDialog record={record} list={list} editable onClose={closeStock} />}
    {preview && <ProductDraftPreview product={preview} onClose={() => setPreview(null)} />}
  </>;
}

const errorSections = {
  name: 'basics', slug: 'basics', sku: 'basics', brand: 'basics', category: 'basics', tags: 'basics', kind: 'basics',
  quotationLink: 'basics', description: 'description', shortDescription: 'description', benefits: 'description', learnMore: 'description',
  imageIds: 'media', videoUrl: 'media', packSizes: 'pricing', weightGrams: 'shipping', lengthMm: 'shipping', widthMm: 'shipping',
  heightMm: 'shipping', deliveryEstimate: 'shipping', specifications: 'specifications', relatedProductIds: 'related',
  canonicalUrl: 'basics', seoTitle: 'seo', seoDescription: 'seo', seoImage: 'seo',
};

function SectionLink({ id, children, error = false }) {
  return <a href={'#product-' + id} className={error ? 'font-semibold underline' : 'rounded px-2 py-1.5 text-sm font-semibold text-muted hover:bg-background hover:text-ink'}
    onClick={(event) => {
      const section = document.getElementById('product-' + id);
      if (!section) return;
      event.preventDefault();
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    }}>{children}</a>;
}

function ProductSection({ id, title, description, children }) {
  return <section id={'product-' + id} tabIndex={-1} aria-labelledby={'product-heading-' + id}
    className="grid min-w-0 scroll-mt-18 gap-3 rounded-md border border-border bg-panel p-4">
    <div>
      <h2 id={'product-heading-' + id} className="text-base font-bold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
    </div>
    {children}
  </section>;
}
