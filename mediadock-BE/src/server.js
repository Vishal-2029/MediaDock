import { createApp } from './app.js';
import { config } from './config/index.js';
import { startCleanupJob } from './jobs/cleanup.js';
import { initTempDir } from './services/download.service.js';
import { logger } from './utils/logger.js';

await initTempDir();
startCleanupJob();

const server = createApp().listen(config.port, config.host, () => {
  logger.info(`MediaDock API running on http://${config.host}:${config.port} (${config.env})`);
  if (!config.cookiesFile) logger.info('No COOKIES_FILE set: login-only Instagram/Facebook videos will fail.');
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
