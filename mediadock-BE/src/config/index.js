import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// Like num(), but "0" means "no limit".
const list = (value, fallback) =>
  value ? value.split(',').map((s) => s.trim()).filter(Boolean) : fallback;

const cookiesFile = process.env.COOKIES_FILE ? path.resolve(ROOT, process.env.COOKIES_FILE) : null;
if (cookiesFile && !existsSync(cookiesFile)) {
  console.warn(`[config] COOKIES_FILE not found: ${cookiesFile} (ignored)`);
}

// gallery-dl (photos and photo posts), installed by `npm run setup:python-tools` into
// .python-tools/. GALLERY_DL_PATH overrides it.
const toolsBin = path.join(ROOT, '.python-tools', process.platform === 'win32' ? 'Scripts' : 'bin');
const exe = process.platform === 'win32' ? '.exe' : '';
const localGalleryDl = path.join(toolsBin, `gallery-dl${exe}`);
const galleryDlPath = process.env.GALLERY_DL_PATH
  ? path.resolve(ROOT, process.env.GALLERY_DL_PATH)
  : existsSync(localGalleryDl)
    ? localGalleryDl
    : 'gallery-dl';

export const config = {
  env: process.env.NODE_ENV || 'development',
  host: process.env.HOST || '127.0.0.1',
  port: num(process.env.PORT, 8080),

  // Origins allowed to call the API from another port/domain (the Vite proxy doesn't need this).
  corsOrigins: list(process.env.CORS_ORIGINS, []),

  // Downloads
  tempDir: path.resolve(ROOT, process.env.TEMP_DIR || path.join(os.tmpdir(), 'mediadock')),
  maxFileSize: process.env.MAX_FILE_SIZE || '500M', // yt-dlp size syntax
  downloadTimeoutMs: num(process.env.DOWNLOAD_TIMEOUT_SECONDS, 300) * 1000,
  maxParallelDownloads: num(process.env.MAX_PARALLEL_DOWNLOADS, 3),
  fileTtlMs: num(process.env.FILE_TTL_MINUTES, 10) * 60 * 1000,

  // Most videos listed from one YouTube playlist.
  playlistLimit: num(process.env.PLAYLIST_LIMIT, 25),

  // Preview metadata cache
  infoCacheTtlMs: num(process.env.INFO_CACHE_MINUTES, 20) * 60 * 1000,

  // Rate limit per IP
  rateLimitMax: num(process.env.RATE_LIMIT_MAX, 30),
  rateLimitWindowMs: num(process.env.RATE_LIMIT_WINDOW_SECONDS, 60) * 1000,

  // Optional Netscape cookies.txt for videos that need a login (common for Instagram).
  cookiesFile: cookiesFile && existsSync(cookiesFile) ? cookiesFile : null,

  galleryDlPath,
  galleryDlTimeoutMs: num(process.env.GALLERY_DL_TIMEOUT_SECONDS, 60) * 1000,

  // Built frontend, served by the backend when it exists.
  frontendDist: path.resolve(ROOT, '../mediadock-FE/dist'),
};
