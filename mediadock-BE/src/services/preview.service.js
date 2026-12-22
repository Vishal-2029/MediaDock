import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';
import { safeFilename } from '../utils/filename.js';
import { parseMediaUrl } from '../utils/platforms.js';
import { fetchPostFiles } from './gallerydl.service.js';
import { fetchMetadata, fetchPlaylist } from './ytdlp.service.js';

// Short-lived cache so preview, stream and download don't re-run yt-dlp for the same link.
const cache = new Map();
const MAX_CACHE_ENTRIES = 500;
// yt-dlp's full info is saved here so a later download can skip re-reading the page.
const INFO_DIR = () => path.join(config.tempDir, 'info');

const removeInfoFile = (info) => info?.infoJsonPath && rm(info.infoJsonPath, { force: true }).catch(() => {});

async function saveInfoJson(url, raw) {
  try {
    await mkdir(INFO_DIR(), { recursive: true });
    const file = path.join(INFO_DIR(), `${createHash('sha1').update(url).digest('hex')}.json`);
    await writeFile(file, JSON.stringify(raw));
    return file;
  } catch (err) {
    logger.warn('[preview] could not save info json:', err.message);
    return null;
  }
}

// Platforms whose CDN links work straight from the user's browser
// (they send "Access-Control-Allow-Origin: *" and aren't tied to the server's IP).
// YouTube links are locked to the server's IP, so YouTube must go through the server.
const BROWSER_PLATFORMS = new Set(['instagram', 'facebook']);

const isHttp = (f) => f.protocol === 'https' || f.protocol === 'http';
const hasVideo = (f) => f.vcodec && f.vcodec !== 'none';
const isAudioOnly = (f) => f.vcodec === 'none' && f.acodec && f.acodec !== 'none';

/**
 * Picks one MP4 file the browser can play directly, preferring one with audio.
 * Instagram/Facebook often report unknown codecs, so "undefined" counts as present.
 * Falls back to video-only (e.g. a reel with no sound) rather than no preview at all.
 */
function pickPreviewFormat(formats = []) {
  const mp4 = formats.filter((f) => f.url && isHttp(f) && f.ext === 'mp4' && f.vcodec !== 'none');
  const withAudio = mp4.filter((f) => f.acodec !== 'none');
  const pool = withAudio.length ? withAudio : mp4;
  pool.sort((a, b) => (b.height ?? 0) - (a.height ?? 0));
  return pool.find((f) => (f.height ?? 0) <= 720) ?? pool[0] ?? null;
}

function availableQualities(formats = []) {
  const heights = new Set();
  for (const f of formats) if (hasVideo(f) && f.height >= 144) heights.add(f.height);
  return [...heights].sort((a, b) => b - a);
}

/**
 * Single MP4 files (video + audio together) the browser can save as-is, best first.
 * If the video only has separate video and audio tracks they would need merging,
 * so we return [] and the server handles the download instead.
 */
function pickDirectFiles(formats = []) {
  const mp4 = formats.filter((f) => f.url && isHttp(f) && f.ext === 'mp4' && f.vcodec !== 'none');
  let files = mp4.filter((f) => f.acodec !== 'none');
  // A video with no sound at all (no audio track anywhere) can use video-only files.
  if (!files.length && !formats.some(isAudioOnly)) files = mp4;

  files.sort((a, b) => (b.height ?? 0) - (a.height ?? 0) || (b.tbr ?? 0) - (a.tbr ?? 0));
  const seen = new Set();
  const result = [];
  for (const f of files) {
    const label = f.height ? `${f.height}p` : 'Original';
    if (seen.has(label)) continue;
    seen.add(label);
    result.push({ label, url: f.url });
  }
  return result;
}

/**
 * Single MP4 files that already contain video + audio with a known height.
 * The server can relay these straight to the browser without downloading or merging first.
 */
function pickSingleFiles(formats = []) {
  return formats
    .filter(
      (f) =>
        f.url && isHttp(f) && f.ext === 'mp4' && f.height && hasVideo(f) && f.acodec && f.acodec !== 'none',
    )
    .map((f) => ({
      height: f.height,
      url: f.url,
      headers: f.http_headers ?? {},
      size: f.filesize ?? null,
    }))
    .sort((a, b) => b.height - a.height);
}

function firstLine(text, max = 80) {
  const line = String(text ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}


/**
 * Thumbnail links to try, best first. YouTube has a few fixed sizes; the biggest
 * (maxresdefault) doesn't exist for every video, so smaller ones follow.
 */
function thumbnailCandidates(raw) {
  const list = [];
  if (raw.extractor_key === 'Youtube' && raw.id) {
    for (const name of ['maxresdefault', 'sddefault', 'hqdefault']) list.push(`https://i.ytimg.com/vi/${raw.id}/${name}.jpg`);
  }
  if (raw.thumbnail) list.push(raw.thumbnail);
  return [...new Set(list)];
}

/** One video (Reel, Short, ...) from yt-dlp. */
async function buildSingle(url, raw) {
  const preview = pickPreviewFormat(raw.formats);
  const title = raw.title || firstLine(raw.description) || 'Untitled video';
  return {
    kind: 'single',
    id: raw.id,
    title,
    filename: `${safeFilename(title)}.mp4`,
    uploader: raw.uploader || raw.channel || raw.uploader_id || null,
    duration: raw.duration ?? null,
    thumbnail: raw.thumbnail ?? null,
    thumbnails: thumbnailCandidates(raw),
    qualities: availableQualities(raw.formats),
    directFiles: pickDirectFiles(raw.formats),
    singleFiles: pickSingleFiles(raw.formats),
    infoJsonPath: await saveInfoJson(url, raw),
    // Direct CDN link + the headers it needs, for the server-side preview stream.
    previewSource: preview ? { url: preview.url, headers: preview.http_headers ?? {} } : null,
  };
}

const itemFilename = (base, n, total, ext) => (total > 1 ? `${base} (${n}).${ext}` : `${base}.${ext}`);

/** A post with several videos, from yt-dlp (photos are skipped by yt-dlp). */
async function buildPostFromYtdlp(url, raw) {
  const title = firstLine(raw.description) || raw.title || 'Post';
  const base = safeFilename(title, 'post');
  const entries = raw.entries;
  return {
    kind: 'post',
    title,
    uploader: raw.uploader || raw.uploader_id || entries[0]?.uploader || null,
    thumbnail: entries[0]?.thumbnail ?? null,
    infoJsonPath: await saveInfoJson(url, raw),
    items: entries.map((e, i) => {
      const direct = pickDirectFiles(e.formats)[0] ?? null;
      const preview = pickPreviewFormat(e.formats);
      return {
        type: 'video',
        // null = needs merging on the server (yt-dlp, item i + 1).
        downloadUrl: direct?.url ?? null,
        previewUrl: preview?.url ?? direct?.url ?? null,
        thumbnail: e.thumbnail ?? null,
        width: e.width ?? null,
        height: e.height ?? null,
        filename: itemFilename(base, i + 1, entries.length, 'mp4'),
        playlistIndex: i + 1,
      };
    }),
  };
}

/** A post with photos and/or videos, from gallery-dl. */
async function buildPostFromGalleryDl(url) {
  const { post, files } = await fetchPostFiles(url);
  const meta = files[0]?.post ?? {};
  const caption = firstLine(meta.description || meta.caption || post.description || post.caption);
  const user = meta.username || post.username || meta.fullname || null;
  const title = caption || (user ? `Post by ${user}` : post.title || 'Post');
  const base = safeFilename(title, 'post');
  return {
    kind: 'post',
    title,
    uploader: user,
    thumbnail: files[0]?.thumbnail ?? null,
    infoJsonPath: null,
    items: files.map((f, i) => ({
      type: f.type,
      downloadUrl: f.url,
      previewUrl: f.type === 'video' ? f.url : null,
      thumbnail: f.thumbnail,
      width: f.width,
      height: f.height,
      filename: itemFilename(base, i + 1, files.length, f.extension),
      playlistIndex: null,
    })),
  };
}

/** A YouTube playlist: the first PLAYLIST_LIMIT videos (titles, lengths, thumbnails only). */
async function buildPlaylist(url) {
  const raw = await fetchPlaylist(url, config.playlistLimit);
  const entries = (raw.entries ?? []).filter((e) => e?.id);
  if (!entries.length) throw new AppError('This playlist is empty or private.', 404);
  return {
    kind: 'playlist',
    title: raw.title || 'Playlist',
    uploader: raw.uploader || raw.channel || null,
    total: raw.playlist_count ?? entries.length,
    thumbnail: entries[0].thumbnails?.at(-1)?.url ?? null,
    infoJsonPath: null,
    entries: entries.map((e, i) => ({
      index: i,
      id: e.id,
      title: e.title || `Video ${i + 1}`,
      duration: e.duration ?? null,
      thumbnail: `https://i.ytimg.com/vi/${e.id}/mqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${e.id}`,
      // Deleted / private videos show up in playlists without a duration or title.
      unavailable: /^\[(private|deleted)/i.test(e.title ?? ''),
    })),
  };
}

/**
 * Reads a link and returns either a single video or a post with several items.
 *   - Instagram posts (/p/...) with a login (COOKIES_FILE): gallery-dl, so photos are included.
 *   - Everything else: yt-dlp. If it finds no video (a photo, a photo post), gallery-dl takes over.
 */
async function loadMedia(url) {
  const { platform } = parseMediaUrl(url);
  const parsed = new URL(url);
  const { pathname } = parsed;

  // youtube.com/playlist?list=... → playlist. (watch?v=...&list=... stays a single video.)
  if (platform === 'youtube' && pathname === '/playlist' && parsed.searchParams.get('list')) {
    return buildPlaylist(url);
  }
  const isInstagramPost = platform === 'instagram' && /^\/(p|tv)\//.test(pathname);

  // Instagram only shows Stories to logged-in accounts, and MediaDock never asks for a login.
  if (platform === 'instagram' && pathname.startsWith('/stories/')) {
    throw new AppError(
      'Instagram Stories are not supported: Instagram only shows them to logged-in accounts. Paste a Reel or post link instead.',
      400,
      'UNSUPPORTED',
    );
  }

  if (isInstagramPost && config.cookiesFile) {
    try {
      return await buildPostFromGalleryDl(url);
    } catch (err) {
      logger.warn('[preview] gallery-dl failed, trying yt-dlp:', err.message);
    }
  }

  let raw;
  try {
    raw = await fetchMetadata(url);
  } catch (err) {
    if (err instanceof AppError && err.code === 'NO_VIDEO' && platform !== 'youtube') {
      return buildPostFromGalleryDl(url);
    }
    throw err;
  }

  if (raw._type === 'playlist') {
    if (platform === 'youtube') throw new AppError('Playlists are not supported. Paste a single video link.');
    const post = await buildPostFromYtdlp(url, raw);
    if (isInstagramPost && !config.cookiesFile) {
      post.notice = "Only this post's videos are shown. Instagram hides post photos from visitors who aren't logged in.";
    }
    return post;
  }
  const single = await buildSingle(url, raw);
  if (isInstagramPost && !config.cookiesFile) {
    single.notice = "If this post also has photos, they can't be shown: Instagram hides them from visitors who aren't logged in.";
  }
  return single;
}

/** Returns the cached info for a link: { kind: 'single', ... } or { kind: 'post', items }. */
export async function getMediaInfo(url) {
  const hit = cache.get(url);
  if (hit && hit.expires > Date.now()) return hit.info;

  const info = await loadMedia(url);
  cache.set(url, { info, expires: Date.now() + config.infoCacheTtlMs });
  if (cache.size > MAX_CACHE_ENTRIES) {
    const [oldestKey, oldest] = cache.entries().next().value;
    cache.delete(oldestKey);
    removeInfoFile(oldest.info);
  }
  return info;
}

/** Like getMediaInfo, but only for a single video (stream / quality download). */
export async function getVideoInfo(url) {
  const info = await getMediaInfo(url);
  if (info.kind !== 'single') {
    throw new AppError(
      info.kind === 'playlist'
        ? 'This link is a playlist. Download each video instead.'
        : 'This link is a post with several items. Download each item instead.',
      400,
    );
  }
  return info;
}

/** Returns item `index` (0-based) of a post. */
export async function getPostItem(url, index) {
  const info = await getMediaInfo(url);
  const item = info.kind === 'post' ? info.items[index] : null;
  if (!item) throw new AppError('That item was not found. Please preview the post again.', 404);
  return { info, item };
}

/**
 * Builds what the frontend needs. For Instagram/Facebook the browser gets the CDN
 * links and does the preview and download itself, so the server sends no video data.
 */
export function toPreviewResponse(info, url, platform) {
  if (info.kind === 'playlist') {
    return {
      kind: 'playlist',
      platform,
      url,
      title: info.title,
      uploader: info.uploader,
      thumbnail: info.thumbnail,
      total: info.total,
      entries: info.entries,
    };
  }

  if (info.kind === 'post') {
    const encoded = encodeURIComponent(url);
    return {
      kind: 'post',
      platform,
      url,
      title: info.title,
      uploader: info.uploader,
      thumbnail: info.thumbnail,
      notice: info.notice ?? null,
      items: info.items.map((item, i) => ({
        index: i,
        type: item.type,
        thumbnail: item.thumbnail,
        previewUrl: item.previewUrl,
        width: item.width,
        height: item.height,
        filename: item.filename,
        // Browser downloads straight from the CDN; if that fails (or is null) it uses serverUrl.
        downloadUrl: item.downloadUrl,
        serverUrl: `/api/item?url=${encoded}&i=${i}`,
      })),
    };
  }

  const browser = BROWSER_PLATFORMS.has(platform) && info.directFiles.length > 0;
  const serverPreview = info.previewSource ? `/api/stream?url=${encodeURIComponent(url)}` : null;
  return {
    kind: 'single',
    platform,
    url,
    title: info.title,
    filename: info.filename,
    uploader: info.uploader,
    duration: info.duration,
    thumbnail: info.thumbnail,
    notice: info.notice ?? null,
    previewUrl: browser ? info.previewSource?.url ?? info.directFiles.at(-1).url : serverPreview,
    // Where the download happens: 'browser' = straight from the platform, 'server' = via yt-dlp.
    downloadMode: browser ? 'browser' : 'server',
    directFiles: browser ? info.directFiles : [],
    qualities: browser ? [] : info.qualities,
    // Best-quality cover image, sent by our server (small image, tries the biggest size first).
    thumbnailUrl: info.thumbnails?.length ? `/api/thumbnail?url=${encodeURIComponent(url)}` : null,
  };
}

/** Removes expired cache entries (called by the cleanup job). */
export function pruneInfoCache() {
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expires <= now) {
      cache.delete(key);
      removeInfoFile(entry.info);
    }
  }
}
