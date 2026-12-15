import { Router } from 'express';
import { HttpError } from '../http/errors.js';
import { parseProductCsv } from '../products/csv.js';
import { itemOrThrow, publishableRoutes } from './publishable.js';
import { staffReviewRoutes } from './product-reviews.js';

const productNames = { itemName: 'product', listName: 'products', notFound: 'There is no such Product or Pack size.' };

/**
 * Products management; use after `areaPermission('products')`.
 * @param {{ products: import('../products/products.js').Products, reviews: import('../products/reviews.js').ProductReviews }} dependencies
 */
export function productRoutes({ products, reviews }) {
  const router = Router();
  router.use(staffReviewRoutes({ reviews }));
  router.post('/import', async (request, response) => {
    const rows = parseProductCsv(request.body?.csv);
    const imported = [];
    const errors = [];
    for (const { row, invalidColumns, product } of rows) {
      if (invalidColumns) { errors.push({ row, message: 'This row has the wrong number of columns.' }); continue; }
      const result = await products.create(product);
      if (result.result === 'done') imported.push(result.item);
      else if (result.result === 'invalid') errors.push({ row, message: Object.values(result.problems).join(' ') });
    }
    response.json({ products: imported, errors });
  });
  router.post('/:id/archive', async (request, response) => {
    response.json(itemOrThrow(await products.archive(request.params.id), productNames));
  });
  router.put('/:id/pack-sizes/:packSizeId/inventory', async (request, response) => {
    const { id, packSizeId } = request.params;
    const inventory = await products.setInventory(id, packSizeId, request.body);
    if (inventory === null) throw new HttpError(404, 'not-found', productNames.notFound);
    if (inventory === false) throw new HttpError(400, 'invalid-input', 'Enter valid stock quantities and choose whether to allow backorders.');
    const refreshed = await products.read(id);
    response.json({ inventory, product: refreshed });
  });
  router.put('/:id/pack-sizes/:packSizeId/price', async (request, response) => {
    const { id, packSizeId } = request.params;
    response.json(itemOrThrow(await products.setPrice(id, packSizeId, request.body?.pricePaise), productNames));
  });
  router.put('/:id/pack-sizes/:packSizeId/stock', async (request, response) => {
    const { id, packSizeId } = request.params;
    response.json(itemOrThrow(await products.setOutOfStock(id, packSizeId, request.body?.outOfStock), productNames));
  });
  router.use(publishableRoutes({ listFor: () => products, ...productNames }));
  return router;
}
