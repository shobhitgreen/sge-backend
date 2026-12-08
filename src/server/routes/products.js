import { Router } from 'express';
import { itemOrThrow, publishableRoutes } from './publishable.js';

const productNames = { itemName: 'product', listName: 'products', notFound: 'There is no such Product or Pack size.' };

/**
 * Products management; use after `areaPermission('products')`.
 * @param {{ products: import('../products/products.js').Products }} dependencies
 */
export function productRoutes({ products }) {
  const router = Router();
  router.put('/:id/pack-sizes/:packSizeId/stock', async (request, response) => {
    const { id, packSizeId } = request.params;
    response.json(itemOrThrow(await products.setOutOfStock(id, packSizeId, request.body?.outOfStock), productNames));
  });
  router.use(publishableRoutes({ listFor: () => products, ...productNames }));
  return router;
}
