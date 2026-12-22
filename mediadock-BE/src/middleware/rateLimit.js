import { config } from '../config/index.js';
import { AppError } from '../utils/AppError.js';

// Simple in-memory limiter per IP. Swap for Redis when running more than one server.
const hits = new Map();

export function rateLimit(req, _res, next) {
  const now = Date.now();
  const key = req.ip;
  let entry = hits.get(key);
  if (!entry || entry.reset <= now) {
    entry = { count: 0, reset: now + config.rateLimitWindowMs };
    hits.set(key, entry);
  }
  entry.count++;
  if (entry.count > config.rateLimitMax) {
    return next(new AppError('Too many requests. Please wait a minute and try again.', 429));
  }
  next();
}

export function pruneRateLimit() {
  const now = Date.now();
  for (const [key, entry] of hits) if (entry.reset <= now) hits.delete(key);
}
