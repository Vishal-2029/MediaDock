import { Readable } from 'node:stream';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { AppError } from '../utils/AppError.js';
import { getVideoInfo } from './preview.service.js';

/**
 * Pipes the preview video from the platform's CDN to the response.
 * Forwards Range so the player can seek. The CDN link needs special headers,
 * which is why the browser can't load it directly.
 */
export async function streamPreview(url, req, res) {
  const info = await getVideoInfo(url);
  if (!info.previewSource) throw new AppError('Preview is not available for this video.', 404);

  const headers = { ...info.previewSource.headers };
  if (req.headers.range) headers.Range = req.headers.range;

  const controller = new AbortController();
  req.on('close', () => controller.abort());
  const upstream = await fetch(info.previewSource.url, { headers, signal: controller.signal });
  if (!upstream.ok || !upstream.body) {
    throw new AppError('Preview stream is not available right now.', 502);
  }

  res.status(upstream.status);
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const value = upstream.headers.get(name);
    if (value) res.setHeader(name, value);
  }
  res.setHeader('Cache-Control', 'no-store');
  try {
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    // The player closed the connection (seek/pause): nothing to do.
  }
}

// YouTube throttles big single requests to playback speed (a 10-minute video took
// 320 s instead of 17 s in testing), so we fetch in 10 MB ranges like yt-dlp does.
const CHUNK_SIZE = 10 * 1024 * 1024;

/**
 * Relays a single-file video from the CDN to the browser as a download, chunk by chunk.
 * The save starts immediately and the browser sees the real size (for progress).
 */
export async function relayFileInChunks(source, filename, req, res) {
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  let start = 0;
  let total = null;
  while (total === null || start < total) {
    const upstream = await fetch(source.url, {
      headers: { ...source.headers, Range: `bytes=${start}-${start + CHUNK_SIZE - 1}` },
      signal: controller.signal,
    });
    if (!upstream.ok || !upstream.body) {
      if (!res.headersSent) throw new AppError('Download link expired. Please preview again.', 502);
      return res.destroy();
    }

    if (total === null) {
      // 206 → total is in Content-Range. 200 → the server ignored Range and sent everything.
      const range = upstream.headers.get('content-range');
      total = range ? Number(range.split('/')[1]) : Number(upstream.headers.get('content-length'));
      res.attachment(filename);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
      if (total) res.setHeader('Content-Length', total);
      res.setHeader('Cache-Control', 'no-store');
    }

    let received = 0;
    try {
      for await (const chunk of Readable.fromWeb(upstream.body)) {
        received += chunk.length;
        if (!res.write(chunk)) await once(res, 'drain');
      }
    } catch {
      return res.destroy(); // browser cancelled
    }
    if (upstream.status === 200 || received === 0 || !total) break;
    start += received;
  }
  res.end();
}

const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

/**
 * Sends a video's cover image as a download. Tries the biggest size first
 * (YouTube's maxresdefault is missing for some videos) and falls back to smaller ones.
 */
export async function sendThumbnail(url, res) {
  const info = await getVideoInfo(url);
  for (const candidate of info.thumbnails ?? []) {
    let upstream;
    try {
      upstream = await fetch(candidate, { signal: AbortSignal.timeout(15_000) });
    } catch {
      continue;
    }
    const type = (upstream.headers.get('content-type') || '').split(';')[0];
    if (!upstream.ok || !type.startsWith('image/')) continue;

    const body = Buffer.from(await upstream.arrayBuffer());
    res.attachment(info.filename.replace(/\.mp4$/, '') + (IMAGE_EXT[type] ?? '.jpg'));
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', body.length);
    res.setHeader('Cache-Control', 'no-store');
    res.end(body);
    return;
  }
  throw new AppError('No thumbnail is available for this video.', 404);
}
