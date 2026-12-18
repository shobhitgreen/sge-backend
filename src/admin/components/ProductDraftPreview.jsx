import { useState } from 'react';
import DOMPurify from 'dompurify';
import { Check, Monitor, Package, Play, Smartphone, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Modal } from '@/components/ui/overlay.jsx';
import { productKinds } from '../../server/products/limits.js';

const money = (paise) => Number.isFinite(paise)
  ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100)
  : 'Price not added';
const shown = (value) => value || 'Not added';

function ProductImage({ image, className }) {
  const src = image?.sizes?.large?.url ?? image?.sizes?.medium?.url ?? image?.sizes?.small?.url;
  return src
    ? <img src={src} alt={image.alt ?? ''} className={className} />
    : <div className={`${className} grid place-items-center bg-background text-muted`}><Package size={36} aria-hidden="true" /><span className="sr-only">No product image</span></div>;
}

function Detail({ label, children }) {
  return <div className="grid gap-0.5 border-b border-border py-2 last:border-b-0">
    <dt className="text-xs font-semibold text-muted">{label}</dt>
    <dd className="min-w-0 break-words text-sm">{shown(children)}</dd>
  </div>;
}

export function ProductDraftPreview({ product, onClose }) {
  const [phone, setPhone] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);
  const image = product.images[imageIndex] ?? null;
  const safeHtml = product.descriptionHtml && DOMPurify.sanitize(product.descriptionHtml, {
    ALLOWED_TAGS: ['p', 'br', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'a', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'start', 'colspan', 'rowspan'],
  });
  const shipping = [
    product.weightGrams && `${product.weightGrams} g`,
    product.lengthMm && product.widthMm && product.heightMm && `${product.lengthMm} × ${product.widthMm} × ${product.heightMm} mm`,
  ].filter(Boolean).join(' · ');

  return <Modal title={`Draft preview · ${product.name || 'Untitled product'}`} onClose={onClose} wide>
    <div className="grid gap-3 bg-background p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">This private preview uses the current form values. Nothing is published.</p>
        <div className="flex gap-1" role="group" aria-label="Preview width">
          <Button type="button" size="sm" variant={phone ? 'ghost' : 'secondary'} aria-pressed={!phone} onClick={() => setPhone(false)}>
            <Monitor size={16} aria-hidden="true" />Desktop
          </Button>
          <Button type="button" size="sm" variant={phone ? 'secondary' : 'ghost'} aria-pressed={phone} onClick={() => setPhone(true)}>
            <Smartphone size={16} aria-hidden="true" />Mobile
          </Button>
        </div>
      </div>

      <article className={`mx-auto grid w-full min-w-0 gap-6 rounded-md border border-border bg-panel p-4 sm:p-5 ${phone ? 'max-w-[23.5rem]' : 'max-w-6xl lg:grid-cols-[minmax(0,1.08fr)_minmax(20rem,0.92fr)]'}`}>
        <section className="grid min-w-0 content-start gap-3" aria-label="Product media">
          <ProductImage image={image} className="aspect-[4/3] w-full rounded-md object-cover" />
          {product.images.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Product image gallery">
            {product.images.map((item, index) => <button key={item.id ?? index} type="button" aria-label={`View product image ${index + 1}`}
              aria-pressed={index === imageIndex} onClick={() => setImageIndex(index)}
              className={`shrink-0 rounded-md border p-0.5 ${index === imageIndex ? 'border-cylinder' : 'border-border'}`}>
              <ProductImage image={item} className="size-16 rounded object-cover" />
            </button>)}
          </div>}
        </section>

        <section className="grid min-w-0 content-start gap-4">
          <div className="grid gap-1">
            <p className="text-sm font-semibold text-muted">{[product.brand, product.category].filter(Boolean).join(' · ') || productKinds[product.kind]}</p>
            <h1 className="break-words text-2xl font-bold tracking-[-0.02em] sm:text-3xl">{product.name || 'Untitled product'}</h1>
            {product.sku && <p className="text-xs text-muted">SKU {product.sku}</p>}
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{product.shortDescription || product.description || 'Add a description to explain this product.'}</p>

          {product.kind === 'orderable' ? <section className="grid gap-2" aria-labelledby="preview-packs">
            <h2 id="preview-packs" className="text-sm font-bold">Packs and pricing</h2>
            {product.packSizes.length ? <div className="grid gap-2">
              {product.packSizes.map((pack, index) => <div key={pack.id ?? index} className="flex items-center gap-3 rounded-md border border-border bg-background p-3">
                {pack.image && <ProductImage image={pack.image} className="size-12 shrink-0 rounded object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold">{pack.label || `Pack ${index + 1}`}</p>
                  <p className="text-xs text-muted">{[pack.size, pack.color, pack.weight, pack.sku].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold tabular-nums">{money(pack.salePricePaise ?? pack.pricePaise)}</p>
                  {pack.salePricePaise && <p className="text-xs text-muted line-through">{money(pack.pricePaise)}</p>}
                  {pack.outOfStock && <p className="text-xs font-semibold text-signal">Out of stock</p>}
                </div>
              </div>)}
            </div> : <p className="text-sm text-muted">No packs have been added.</p>}
          </section> : <p className="rounded-md border border-border bg-background p-3 text-sm">Display-only product · Customers can request details but cannot add it to their cart.</p>}

          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p className="flex items-start gap-2"><Truck size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{product.deliveryEstimate || 'Delivery estimate not added'}</span></p>
            <p className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{product.codAvailable === false ? 'Cash on delivery unavailable' : 'Cash on delivery available'}</span></p>
          </div>
          {product.videoUrl && <a href={product.videoUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 w-fit items-center gap-2 font-semibold underline underline-offset-4">
            <Play size={16} aria-hidden="true" />Open product video
          </a>}
        </section>

        <div className={`grid min-w-0 gap-6 ${phone ? '' : 'lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.55fr)]'}`}>
          <div className="grid min-w-0 content-start gap-6">
            <section className="grid gap-2">
              <h2 className="text-lg font-bold">Product details</h2>
              {safeHtml
                ? <div className="min-w-0 break-words text-sm leading-relaxed [&_a]:underline [&_h2]:my-3 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:my-2 [&_h3]:text-lg [&_h3]:font-bold [&_img]:max-w-full [&_li]:ml-5 [&_ol]:list-decimal [&_p]:my-2 [&_table]:block [&_table]:max-w-full [&_table]:overflow-auto [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2 [&_ul]:list-disc" dangerouslySetInnerHTML={{ __html: safeHtml }} />
                : <p className="whitespace-pre-wrap text-sm leading-relaxed">{product.description || 'Long description not added.'}</p>}
            </section>
            {!!product.benefits.length && <section className="grid gap-2">
              <h2 className="text-lg font-bold">Benefits</h2>
              <ul className="grid gap-2 sm:grid-cols-2">{product.benefits.map((benefit, index) => <li key={index} className="flex items-start gap-2 text-sm">
                <Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{benefit}</span>
              </li>)}</ul>
            </section>}
            {!!product.specifications.length && <section className="grid gap-2">
              <h2 className="text-lg font-bold">Specifications</h2>
              <dl className="rounded-md border border-border px-3">{product.specifications.map(({ key, value }, index) => <Detail key={index} label={key}>{value}</Detail>)}</dl>
            </section>}
          </div>

          <aside className="grid min-w-0 content-start gap-5">
            <section className="grid gap-2">
              <h2 className="text-base font-bold">Draft details</h2>
              <dl className="rounded-md border border-border px-3">
                <Detail label="URL slug">{product.slug}</Detail>
                <Detail label="Type">{productKinds[product.kind]}</Detail>
                <Detail label="Shipping">{shipping}</Detail>
                <Detail label="Tags">{product.tags.join(', ')}</Detail>
                <Detail label="Related products">{product.relatedProducts.map(({ draft }) => draft.name).join(', ')}</Detail>
              </dl>
            </section>
            <section className="grid gap-2">
              <h2 className="text-base font-bold">Search preview</h2>
              <div className="grid gap-1 rounded-md border border-border bg-background p-3">
                <p className="break-all text-xs text-muted">/products/{product.slug || 'product-slug'}</p>
                <p className="break-words text-lg font-semibold">{product.seo.title || product.name || 'Product title'}</p>
                <p className="break-words text-sm text-muted">{product.seo.description || product.shortDescription || 'Meta description not added.'}</p>
              </div>
            </section>
          </aside>
        </div>
      </article>
    </div>
  </Modal>;
}
