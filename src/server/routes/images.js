import { Router } from 'express';
import multer from 'multer';
import { HttpError } from '../http/errors.js';
import { maxUploadMegabytes } from '../images/limits.js';

const tooLarge = () => new HttpError(413, 'too-large', `Images can be at most ${maxUploadMegabytes} MB.`, {
  file: `Choose an image of ${maxUploadMegabytes} MB or less.`,
});

const receiveUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadMegabytes * 1024 * 1024, files: 1, fields: 5 },
}).single('file');

/**
 * Reads the multipart form into `request.file` and `request.body`. Uploads are held in memory, so any failure
 * here is a problem with the form the browser sent.
 * @type {import('express').RequestHandler}
 */
export const readImageUpload = (request, response, next) => receiveUpload(request, response, (error) => {
  if (!error) return next();
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') return next(tooLarge());
  next(new HttpError(400, 'invalid-input', 'The upload could not be read. Send one image in the "file" field.'));
});

/**
 * @param {import('../images/images.js').Outcome} outcome
 * @returns {import('../images/images.js').Image}
 */
export function imageOrThrow(outcome) {
  switch (outcome.result) {
    case 'done': return outcome.image;
    case 'invalid': throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', outcome.problems);
    case 'not-found': throw new HttpError(404, 'not-found', 'There is no such image.');
  }
}

/**
 * The shared image library; use after `signedInStaff` and `anyAreaPermission`.
 * @param {{ images: import('../images/images.js').Images }} dependencies
 */
export function imageRoutes({ images }) {
  const router = Router();

  router.get('/', async (request, response) => {
    response.json({ images: await images.list() });
  });

  router.patch('/:id', async (request, response) => {
    response.json({ image: imageOrThrow(await images.changeAlt(request.params.id, request.body?.alt)) });
  });

  router.post('/', readImageUpload, async (request, response) => {
    const outcome = await images.upload({ data: request.file?.buffer, alt: request.body?.alt, uploadedBy: response.locals.staff.id });
    response.status(201).json({ image: imageOrThrow(outcome) });
  });

  return router;
}
