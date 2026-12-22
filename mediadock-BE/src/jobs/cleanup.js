import { pruneRateLimit } from '../middleware/rateLimit.js';
import { pruneExpiredDownloads } from '../services/download.service.js';
import { pruneInfoCache } from '../services/preview.service.js';

const EVERY_MS = 60 * 1000;

/** Every minute: delete uncollected downloads and drop expired in-memory entries. */
export function startCleanupJob() {
  const timer = setInterval(() => {
    pruneExpiredDownloads();
    pruneInfoCache();
    pruneRateLimit();
  }, EVERY_MS);
  timer.unref();
  return timer;
}
