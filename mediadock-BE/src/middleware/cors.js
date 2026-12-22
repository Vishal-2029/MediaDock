import { config } from '../config/index.js';

/** Allows the origins listed in CORS_ORIGINS. Not needed when using the Vite proxy. */
export function cors(req, res, next) {
  const origin = req.headers.origin;
  if (origin && config.corsOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition,Content-Range');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
}
