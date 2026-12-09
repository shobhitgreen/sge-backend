import { Router } from 'express';
import { cartItemInput, cartItemKey, cartMergeInput, cartQuantity } from '../cart/cart-input.js';

/** @param {ReturnType<typeof import('../cart/cart.js').createCart>} cart */
export function cartRoutes(cart) {
  const router = Router();

  router.get('/', async (request, response) => {
    response.json({ cart: await cart.get(response.locals.customer.id) });
  });

  router.post('/items', async (request, response) => {
    const item = cartItemInput(request.body);
    response.json({ cart: await cart.change(response.locals.customer.id, item, 'add') });
  });

  router.put('/items/:productId/:packSizeId', async (request, response) => {
    const item = { ...cartItemKey(request.params), quantity: cartQuantity(request.body?.quantity) };
    response.json({ cart: await cart.change(response.locals.customer.id, item, 'set') });
  });

  router.delete('/items/:productId/:packSizeId', async (request, response) => {
    response.json({ cart: await cart.remove(response.locals.customer.id, cartItemKey(request.params)) });
  });

  router.post('/merge', async (request, response) => {
    response.json(await cart.merge(response.locals.customer.id, cartMergeInput(request.body)));
  });

  return router;
}
