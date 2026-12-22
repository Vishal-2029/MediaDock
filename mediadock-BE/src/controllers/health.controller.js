import { config } from '../config/index.js';

/** Health check, plus the limits the page shows to users (so its text always matches .env). */
export function health(_req, res) {
  res.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    limits: {
      playlistLimit: config.playlistLimit,
      fileTtlMinutes: Math.round(config.fileTtlMs / 60_000),
    },
  });
}
