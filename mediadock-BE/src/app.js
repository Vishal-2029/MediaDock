import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { config } from './config/index.js';
import { cors } from './middleware/cors.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import apiRoutes from './routes/index.js';

/** Builds the Express app (kept separate from server.js so tests can import it). */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(cors);
  app.use(express.json({ limit: '10kb' }));

  app.use('/api', apiRoutes);

  // Serve the built frontend (mediadock-FE/dist) when it exists.
  if (existsSync(config.frontendDist)) {
    app.use(express.static(config.frontendDist));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(config.frontendDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
