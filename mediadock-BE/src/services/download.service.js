import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';
import { AppError } from '../utils/AppError.js';
import { getPostItem, getVideoInfo } from './preview.service.js';
import { relayFileInChunks } from './stream.service.js';
import { downloadToDir } from './ytdlp.service.js';

// Downloads waiting for the browser. Two kinds:
//   { kind: 'file',  dir, file, filename, expires }  - prepared on disk by yt-dlp
//   { kind: 'relay', source, filename, expires }      - single file relayed from the CDN, nothing on disk
const ready = new Map();
let active = 0;

const removeDir = (dir) => dir && rm(dir, { recursive: true, force: true }).catch(() => {});

/** Clears and recreates the temp folder (called once at startup). */
export async function initTempDir() {
  await rm(config.tempDir, { recursive: true, force: true });
  await mkdir(config.tempDir, { recursive: true });
}

/**
 * Picks a ready-made single file (video + audio together) at the best quality allowed,
 * if the platform has one. Then nothing needs downloading or merging on the server.
 */
function findSingleFile(info, maxHeight) {
  const allowed = info.qualities.filter((h) => !maxHeight || h <= maxHeight);
  const best = allowed[0];
  if (!best) return null;
  return info.singleFiles.find((f) => f.height === best) ?? null;
}

function register(entry) {
  const token = randomUUID();
  ready.set(token, { ...entry, expires: Date.now() + config.fileTtlMs });
  return token;
}

// Server downloads in progress, so the page can show a percentage:
//   jobId -> { status: 'running' | 'ready' | 'error', stage, percent, token, size, error, expires }
const jobs = new Map();

/** What the page sees for a job. */
function publicJob(id) {
  const job = jobs.get(id);
  if (!job) return null;
  return {
    jobId: id,
    status: job.status,
    stage: job.stage, // 'starting' | 'downloading' | 'merging' | 'ready'
    percent: job.percent,
    fileUrl: job.token ? `/api/file/${job.token}` : null,
    size: job.size ?? null,
    error: job.error ?? null,
  };
}

async function runYtdlpJob(job, url, info, { maxHeight, audioOnly }) {
  const dir = await mkdtemp(path.join(config.tempDir, 'dl-'));
  const wanted = audioOnly ? '.mp3' : '.mp4';
  try {
    await downloadToDir(url, dir, {
      maxHeight,
      audioOnly,
      infoJsonPath: info.infoJsonPath,
      tags: { title: info.title, artist: info.uploader },
      onProgress: ({ stage, percent }) => {
        job.stage = stage;
        job.percent = percent;
      },
    });

    const files = await readdir(dir);
    const file = files.find((f) => f.endsWith(wanted)) ?? files[0];
    if (!file) throw new AppError('Download failed. Please try again.', 502);

    const filePath = path.join(dir, file);
    const { size } = await stat(filePath);
    job.token = register({
      kind: 'file',
      dir,
      file: filePath,
      filename: info.filename.replace(/\.mp4$/, path.extname(file) || wanted),
    });
    Object.assign(job, { status: 'ready', stage: 'ready', percent: 100, size });
  } catch (err) {
    await removeDir(dir);
    Object.assign(job, {
      status: 'error',
      error: err instanceof AppError ? err.message : 'Download failed. Please try again.',
    });
  } finally {
    active--;
  }
}

/**
 * Starts getting a video ready and returns the job right away (poll getDownloadJob for progress).
 * `format` is 'mp4' (default) or 'mp3' (audio only).
 * Fast path: a single MP4 at the wanted quality is relayed straight away, so the job is ready at once.
 * Otherwise yt-dlp downloads (and merges / converts) it on disk in the background,
 * reusing the info saved at preview.
 */
export async function startDownload(url, quality, format = 'mp4') {
  const audioOnly = format === 'mp3';
  const height = Number.parseInt(quality, 10);
  const maxHeight = Number.isFinite(height) && height > 0 ? height : undefined;
  const info = await getVideoInfo(url);
  const id = randomUUID();
  const expires = Date.now() + config.fileTtlMs;

  const single = audioOnly ? null : findSingleFile(info, maxHeight);
  if (single) {
    const token = register({ kind: 'relay', source: single, filename: info.filename });
    jobs.set(id, { status: 'ready', stage: 'ready', percent: 100, token, size: single.size, expires });
    return publicJob(id);
  }

  if (active >= config.maxParallelDownloads) {
    throw new AppError('The server is busy. Please try again in a moment.', 429);
  }
  active++;
  const job = { status: 'running', stage: 'starting', percent: 0, expires };
  jobs.set(id, job);
  runYtdlpJob(job, url, info, { maxHeight, audioOnly }); // runs in the background
  return publicJob(id);
}

export function getDownloadJob(id) {
  const job = publicJob(id);
  if (!job) throw new AppError('This download was not found. Please try again.', 404);
  return job;
}

/**
 * Sends one item of a post (photo or video) to the browser. This is the fallback when
 * the browser can't fetch it straight from the CDN, or when a video needs merging.
 */
export async function sendPostItem(url, index, req, res) {
  const { info, item } = await getPostItem(url, index);
  if (item.downloadUrl) {
    await relayFileInChunks({ url: item.downloadUrl, headers: {} }, item.filename, req, res);
    return;
  }

  // Video with separate video/audio tracks: download + merge with yt-dlp, then send.
  if (active >= config.maxParallelDownloads) {
    throw new AppError('The server is busy. Please try again in a moment.', 429);
  }
  active++;
  const dir = await mkdtemp(path.join(config.tempDir, 'item-'));
  try {
    await downloadToDir(url, dir, { maxHeight: 1080, infoJsonPath: info.infoJsonPath, item: item.playlistIndex });
    const files = await readdir(dir);
    const file = files.find((f) => f.endsWith('.mp4')) ?? files[0];
    if (!file) throw new AppError('Download failed. Please try again.', 502);
    await new Promise((resolve) => res.download(path.join(dir, file), item.filename, resolve));
  } finally {
    active--;
    await removeDir(dir);
  }
}

/** Takes a ready file out of the list (one-time use). Call releaseDownload when sent. */
export function claimDownload(token) {
  const entry = ready.get(token);
  if (!entry || entry.expires <= Date.now()) {
    if (entry) {
      ready.delete(token);
      removeDir(entry.dir);
    }
    throw new AppError('This download link has expired. Please download again.', 404);
  }
  ready.delete(token);
  return entry;
}

export const releaseDownload = (entry) => removeDir(entry.dir);

/** Deletes files nobody collected in time (called by the cleanup job). */
export function pruneExpiredDownloads() {
  const now = Date.now();
  for (const [id, job] of jobs) if (job.expires <= now && job.status !== 'running') jobs.delete(id);
  for (const [token, entry] of ready) {
    if (entry.expires <= now) {
      ready.delete(token);
      removeDir(entry.dir);
    }
  }
}
