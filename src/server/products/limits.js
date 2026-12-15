// Browser-safe: the admin panel imports these to match the server's checks.

export const maxProductNameLength = 100;
export const maxDescriptionLength = 5000;
export const maxProductImages = 12;
export const maxBenefits = 20;
export const maxBenefitLength = 200;
export const maxLinkLabelLength = 100;
export const maxLinkLength = 300;
export const maxPackSizes = 20;
export const maxPackSizeLabelLength = 50;
/** ₹1 crore, in paise. */
export const maxPricePaise = 1_000_000_000;
/**
 * Complete product IDs accepted by `GET /api/public/catalogue?ids=`.
 * The list is validated as whole IDs. It is not cut off at a character count.
 */
export const maxCatalogueIds = 50;

/** @typedef {'orderable' | 'display-only'} ProductKind */
/** @type {Record<ProductKind, string>} */
export const productKinds = { orderable: 'Orderable', 'display-only': 'Display-only' };
