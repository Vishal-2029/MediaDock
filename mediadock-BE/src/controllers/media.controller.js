import {
  claimDownload,
  getDownloadJob,
  releaseDownload,
  sendPostItem,
  startDownload,
} from '../services/download.service.js';
import { getMediaInfo, toPreviewResponse } from '../services/preview.service.js';
import { AppError } from '../utils/AppError.js';
import { relayFileInChunks, sendThumbnail, streamPreview } from '../services/stream.service.js';

// Controllers only read the request, call a service and send the response.
// req.media = { url, platform } is set by the validateUrl middleware.

export async function preview(req, res) {
  const { url, platform } = req.media;
  const info = await getMediaInfo(url);
  res.json(toPreviewResponse(info, url, platform));
}

export async function stream(req, res) {
  await streamPreview(req.media.url, req, res);
}

/** Starts a download ({ url, quality?, format?: 'mp4' | 'mp3' }). Returns the job with its progress. */
export async function download(req, res) {
  const format = req.body?.format === 'mp3' ? 'mp3' : 'mp4';
  res.status(202).json(await startDownload(req.media.url, req.body?.quality, format));
}

/** Progress of a download started with POST /api/download. */
export function downloadStatus(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getDownloadJob(req.params.jobId));
}

export async function file(req, res) {
  const entry = claimDownload(req.params.token);
  if (entry.kind === 'relay') {
    await relayFileInChunks(entry.source, entry.filename, req, res);
    return;
  }
  res.download(entry.file, entry.filename, () => releaseDownload(entry));
}

/** One photo/video of a post (server fallback). ?url=<post link>&i=<0-based index> */
export async function item(req, res) {
  const index = Number.parseInt(req.query.i, 10);
  if (!Number.isInteger(index) || index < 0) throw new AppError('Invalid item number.');
  await sendPostItem(req.media.url, index, req, res);
}

/** The video's cover image in the best size available. ?url=<video link> */
export async function thumbnail(req, res) {
  await sendThumbnail(req.media.url, res);
}
