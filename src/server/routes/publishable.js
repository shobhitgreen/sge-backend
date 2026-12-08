import { Router } from 'express';
import { HttpError } from '../http/errors.js';

/**
 * @template Item
 * @typedef {{ result: 'done', item: Item, website?: import('../publishing/website.js').WebsiteRefresh }
 *   | { result: 'invalid', problems: Record<string, string> }
 *   | { result: 'not-found' }} ItemOutcome
 */

/**
 * One ordered list of publishable items, as the routes below use it.
 * @template Item
 * @typedef {{
 *   list: () => Promise<Item[]>,
 *   create: (input: unknown) => Promise<ItemOutcome<Item>>,
 *   update: (id: string, input: unknown) => Promise<ItemOutcome<Item>>,
 *   publish: (id: string) => Promise<ItemOutcome<Item>>,
 *   unpublish: (id: string) => Promise<ItemOutcome<Item>>,
 *   remove: (id: string) => Promise<ItemOutcome<Item>>,
 *   reorder: (ids: unknown) => Promise<{ result: 'done', website?: import('../publishing/website.js').WebsiteRefresh }
 *     | { result: 'invalid', problems: Record<string, string> }>,
 * }} PublishableList
 */

const invalid = (problems) => new HttpError(400, 'invalid-input', 'Check the highlighted fields.', problems);

/**
 * The response body for a change to one item, naming it `itemName`; refusals become HTTP errors.
 * @template Item
 * @param {ItemOutcome<Item>} outcome
 * @param {{ itemName: string, notFound: string }} names
 */
export function itemOrThrow(outcome, { itemName, notFound }) {
  switch (outcome.result) {
    case 'done': return { [itemName]: outcome.item, ...(outcome.website && { website: outcome.website }) };
    case 'invalid': throw invalid(outcome.problems);
    case 'not-found': throw new HttpError(404, 'not-found', notFound);
  }
}

/**
 * Admin routes for one kind of publishable content: list, add, edit the Draft, publish, unpublish, remove and
 * reorder. Responses name items with `itemName` and lists with `listName`, and say whether the website refreshed
 * when a change affects it. Use after the area's Permission guard.
 * @template Item
 * @param {{
 *   listFor: (request: import('express').Request, response: import('express').Response) => PublishableList<Item>,
 *   itemName: string,
 *   listName: string,
 *   notFound: string,
 * }} options `listFor` picks the list a request is about; `notFound` is the message for an unknown item.
 */
export function publishableRoutes({ listFor, itemName, listName, notFound }) {
  const router = Router({ mergeParams: true });
  /** @param {ItemOutcome<Item>} outcome */
  const respond = (outcome) => itemOrThrow(outcome, { itemName, notFound });

  router.get('/', async (request, response) => {
    response.json({ [listName]: await listFor(request, response).list() });
  });

  router.post('/', async (request, response) => {
    response.status(201).json(respond(await listFor(request, response).create(request.body)));
  });

  router.put('/order', async (request, response) => {
    const list = listFor(request, response);
    const outcome = await list.reorder(request.body?.ids);
    if (outcome.result === 'invalid') throw invalid(outcome.problems);
    response.json({ [listName]: await list.list(), website: outcome.website });
  });

  router.put('/:id', async (request, response) => {
    response.json(respond(await listFor(request, response).update(request.params.id, request.body)));
  });

  router.post('/:id/publish', async (request, response) => {
    response.json(respond(await listFor(request, response).publish(request.params.id)));
  });

  router.post('/:id/unpublish', async (request, response) => {
    response.json(respond(await listFor(request, response).unpublish(request.params.id)));
  });

  router.delete('/:id', async (request, response) => {
    const { website } = respond(await listFor(request, response).remove(request.params.id));
    response.json(website ? { website } : {});
  });

  return router;
}
