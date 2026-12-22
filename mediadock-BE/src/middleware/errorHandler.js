import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

export function notFound(_req, _res, next) {
  next(new AppError('Not found.', 404));
}

// Express recognises error handlers by their 4 arguments, so `_next` must stay.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  let status = 500;
  let message = 'Something went wrong.';
  if (err instanceof AppError) {
    status = err.status;
    message = err.message;
  } else if (err?.type === 'entity.parse.failed' || err?.status === 400) {
    status = 400;
    message = 'Invalid request body.';
  } else {
    logger.error(err);
  }
  if (res.headersSent) return res.end();
  res.status(status).json({ error: message });
}
