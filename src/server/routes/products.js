import { Router } from 'express';
import multer from 'multer';
import { HttpError } from '../http/errors.js';
import { areaPermission } from '../http/admin-guards.js';
import { parseProductCsv } from '../products/csv.js';
import { excelImportLimits, productWorkbookTemplate } from '../products/excel.js';
import { minimumFeaturedProducts } from '../products/products.js';
import { itemOrThrow, publishableRoutes } from './publishable.js';
import { staffReviewRoutes } from './product-reviews.js';

const productNames = { itemName: 'product', listName: 'products', notFound: 'There is no such Product or Pack size.' };

/**
 * Products management; use after `areaPermission('products')`.
 * @param {{ products: import('../products/products.js').Products, imports: ReturnType<typeof import('../products/imports.js').createProductImports>, reviews: import('../products/reviews.js').ProductReviews }} dependencies
 */
export function productRoutes({ products, imports, reviews }) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: excelImportLimits.bytes, files: 1, fields: 0 },
    fileFilter(request, file, done) {
      const valid = file.originalname.toLowerCase().endsWith('.xlsx')
        && file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      if (valid) done(null, true);
      else done(/** @type {any} */ (new HttpError(400, 'invalid-input', 'Choose the .xlsx Product import template.')), false);
    },
  }).single('workbook');
  const workbookUpload = (request, response, next) => upload(request, response, (failure) => {
    if (!failure) return next();
    if (failure instanceof HttpError) return next(failure);
    return next(new HttpError(400, 'invalid-input', `Choose one Excel workbook under ${excelImportLimits.bytes / 1024 / 1024} MB.`));
  });
  router.use(staffReviewRoutes({ reviews }));
  router.get('/import/template', areaPermission('products', 'edit'), async (request, response) => {
    const workbook = await productWorkbookTemplate();
    response
      .set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .set('Content-Disposition', 'attachment; filename="sge-product-import-template.xlsx"')
      .send(workbook);
  });
  router.post('/import/preview', workbookUpload, async (request, response) => {
    if (!request.file?.buffer) throw new HttpError(400, 'invalid-input', 'Choose an Excel workbook.');
    response.status(201).json({ import: await imports.preview(response.locals.staff.id, request.file.buffer) });
  });
  router.post('/import/:jobId/confirm', async (request, response) => {
    response.json(await imports.confirm(response.locals.staff.id, request.params.jobId));
  });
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
  router.get('/featured', async (request, response) => {
    response.json({ featuredProductIds: await products.featuredIds(), minimum: minimumFeaturedProducts });
  });
  router.put('/featured', async (request, response) => {
    const outcome = await products.setFeatured(request.body?.ids);
    if (outcome.result === 'invalid') {
      throw new HttpError(400, 'invalid-input', 'Check the featured Products.', outcome.problems);
    }
    response.json({ featuredProductIds: outcome.ids, website: outcome.website });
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
