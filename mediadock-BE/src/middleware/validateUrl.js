import { parseMediaUrl } from '../utils/platforms.js';

/**
 * Checks the `url` from the body or query string and stores the cleaned result
 * on req.media = { url, platform } for the controller.
 */
export function validateUrl(req, _res, next) {
  try {
    req.media = parseMediaUrl(req.body?.url ?? req.query.url);
    next();
  } catch (err) {
    next(err);
  }
}
