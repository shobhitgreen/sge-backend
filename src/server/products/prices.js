// Browser-safe: Pack size prices are stored as whole paise, and Staff members see and type rupees.

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

/** Such as "₹450.00". @param {number} paise */
export const formatRupees = (paise) => rupees.format(paise / 100);

/** The amount as Staff members type it, such as "450.5". @param {number} paise */
export const rupeeText = (paise) => String(paise / 100);

/**
 * Whole paise from a rupee amount such as "450", "₹1,250.50", or NaN so the server explains what is wrong.
 * @param {string} text
 */
export function paiseFromRupees(text) {
  const cleaned = text.replace(/[₹,\s]/g, '');
  return /^\d+(\.\d{1,2})?$/.test(cleaned) ? Math.round(Number(cleaned) * 100) : Number.NaN;
}

/** @param {{ pricePaise: number, mrpPaise?: number, salePricePaise?: number, saleStartsAt?: string, saleEndsAt?: string }} pack */
export function currentPackPrice(pack, now = Date.now()) {
  const active = pack.salePricePaise != null
    && (!pack.saleStartsAt || Date.parse(pack.saleStartsAt) <= now)
    && (!pack.saleEndsAt || now < Date.parse(pack.saleEndsAt));
  const pricePaise = active ? pack.salePricePaise : pack.pricePaise;
  return { pricePaise, discountPercent: pack.mrpPaise ? Math.round((pack.mrpPaise - pricePaise) * 100 / pack.mrpPaise) : 0 };
}
