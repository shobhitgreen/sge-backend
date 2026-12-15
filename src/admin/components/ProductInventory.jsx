import { useState } from 'react';
import { PublishingMessages } from '@/components/publishing.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { Modal } from '@/components/ui/overlay.jsx';
import { StateLabel } from '@/components/ui/state.jsx';
import { api } from '@/lib/api';
import { currentPackPrice, formatRupees, paiseFromRupees, rupeeText } from '../../server/products/prices.js';

function packAvailability(pack, stock) {
  if (pack.outOfStock) return { label: 'Marked out of stock', tone: 'signal', available: false };
  if (!stock) return { label: 'Stock not tracked', tone: 'idle', available: true };
  if (stock.quantity <= 0) return stock.backorder
    ? { label: 'Backorder', tone: 'waiting', available: true }
    : { label: 'Out of stock', tone: 'signal', available: false };
  return stock.quantity <= stock.lowStockThreshold
    ? { label: 'Low stock', tone: 'waiting', available: true }
    : { label: 'In stock', tone: 'live', available: true };
}

export function productPacks({ draft, inventory = [] }) {
  return draft.packSizes.map((pack) => {
    const stock = inventory.find(({ packSizeId }) => packSizeId === pack.id);
    return { pack, stock, ...packAvailability(pack, stock) };
  });
}

export function productPrice(record, now = Date.now()) {
  const prices = record.draft.packSizes.map((pack) => currentPackPrice(pack, now).pricePaise);
  return prices.length ? Math.min(...prices) : undefined;
}

export function ProductPrice({ record, now }) {
  const packs = record.draft.packSizes;
  if (!packs.length) return <span className="text-muted">—</span>;
  const prices = packs.map((pack) => currentPackPrice(pack, now).pricePaise);
  const minimum = Math.min(...prices);
  const maximum = Math.max(...prices);
  const onSale = packs.some((pack, index) => prices[index] < pack.pricePaise);
  return <div className="grid gap-0.5">
    <span className="font-semibold tabular-nums">{formatRupees(minimum)}{minimum !== maximum && ' – ' + formatRupees(maximum)}</span>
    {onSale && <span className="text-xs font-medium text-ochre-ink">Sale active</span>}
  </div>;
}

export function ProductStock({ record }) {
  const packs = productPacks(record);
  const statuses = [...new Set(packs.map(({ label }) => label))];
  if (!packs.length) return <span className="text-xs text-muted">{record.draft.kind === 'display-only' ? 'Display-only' : 'No packs'}</span>;
  return <div className="flex max-w-52 flex-wrap gap-1">
    {statuses.map((label) => {
      const count = packs.filter((pack) => pack.label === label).length;
      const { tone } = packs.find((pack) => pack.label === label);
      return <StateLabel key={label} tone={tone}>{packs.length > 1 ? count + ' · ' : ''}{label}</StateLabel>;
    })}
  </div>;
}

export function ProductStockDialog({ list, record, editable, onClose }) {
  const [selected, setSelected] = useState(null);
  const { id, draft } = record;
  async function toggleStock(pack) {
    await list.changeItem(
      () => api(`/admin/products/${id}/pack-sizes/${pack.id}/stock`, { method: 'PUT', body: { outOfStock: !pack.outOfStock } }),
      pack.outOfStock ? 'Manual stock override cleared.' : 'Pack marked out of stock.',
    );
  }
  return <Modal title={draft.name + ' · Price and stock'} onClose={() => { if (!list.pending) onClose(); }} wide>
    <div className="grid gap-3 p-4">
      <p className="text-sm text-muted">Price and stock updates use saved packs and can affect live ordering immediately.</p>
      <PublishingMessages list={list} loading={false} />
      {productPacks(record).map(({ pack, stock, tone, label }) => (
        <section key={pack.id} className="grid gap-3 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h3 className="font-semibold">{pack.label}</h3>
              <p className="text-sm text-muted">{formatRupees(currentPackPrice(pack).pricePaise)} incl. GST{stock && ` · ${Math.max(0, stock.quantity)} on hand`}</p>
            </div>
            <StateLabel tone={tone}>{label}</StateLabel>
          </div>
          {editable && <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" aria-expanded={selected === pack.id} disabled={list.pending}
              onClick={() => setSelected(selected === pack.id ? null : pack.id)}>{selected === pack.id ? 'Close editor' : 'Edit price and stock'}</Button>
            <Button type="button" variant="ghost" size="sm" disabled={list.pending} onClick={() => toggleStock(pack)}>
              {pack.outOfStock ? 'Clear stock override' : 'Mark out of stock'}
            </Button>
          </div>}
          {selected === pack.id && <QuickPackEdit list={list} productId={id} pack={pack} stock={stock} />}
        </section>
      ))}
    </div>
  </Modal>;
}

function QuickPackEdit({ list, productId, pack, stock }) {
  const path = `/admin/products/${productId}/pack-sizes/${pack.id}`;
  return <div className="grid gap-4 border-t border-border pt-3 md:grid-cols-2">
      <form className="grid gap-2" onSubmit={(event) => {
        event.preventDefault();
        const pricePaise = paiseFromRupees(String(new FormData(event.currentTarget).get('price')));
        list.changeItem(() => api(path + '/price', { method: 'PUT', body: { pricePaise } }), 'Price saved.');
      }}>
        <Field label="Regular price (₹)" name="price" inputMode="decimal" key={pack.pricePaise} defaultValue={rupeeText(pack.pricePaise)} required />
        <Button type="submit" size="sm" disabled={list.pending}>Save price</Button>
      </form>
      <form className="grid gap-2 border-t border-border pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-3" onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const body = { quantity: Number(data.get('quantity')), lowStockThreshold: Number(data.get('threshold')), backorder: data.get('backorder') === 'on' };
        list.changeItem(() => api(path + '/inventory', { method: 'PUT', body }), 'Inventory saved.');
      }}>
        <Field label="Stock quantity" name="quantity" type="number" min="0" defaultValue={stock ? Math.max(0, stock.quantity) : ''} required />
        {stock?.quantity < 0 && <p className="text-xs text-muted">{-stock.quantity} units backordered</p>}
        <Field label="Low-stock threshold" name="threshold" type="number" min="0" defaultValue={stock?.lowStockThreshold ?? 0} />
        <label className="flex items-center gap-2"><input type="checkbox" name="backorder" defaultChecked={stock?.backorder ?? false} /> Allow backorders</label>
        <Button type="submit" size="sm" disabled={list.pending}>Save inventory</Button>
      </form>
    </div>;
}

