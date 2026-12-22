import ffmpegPath from 'ffmpeg-static';
import { execFile } from 'node:child_process';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import youtubedl from 'youtube-dl-exec';
import { config } from '../config/index.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

/** The only file that talks to yt-dlp. */

/**
 * Use instead of baseOptions() when a playlist should be followed. (Setting noPlaylist
 * to false doesn't work: the wrapper turns it into "--no-no-playlist", which yt-dlp rejects.)
 */
function playlistOptions() {
  const { noPlaylist: _ignored, ...rest } = baseOptions();
  return { ...rest, yesPlaylist: true };
}

function baseOptions() {
  const opts = {
    noPlaylist: true,
    noWarnings: true,
    // YouTube needs a JS runtime to unlock all formats; reuse the Node binary running this server.
    jsRuntimes: `node:${process.execPath}`,
    ffmpegLocation: ffmpegPath,
    socketTimeout: 20,
  };
  if (config.cookiesFile) opts.cookies = config.cookiesFile;
  return opts;
}

// The process is killed (SIGTERM) when it runs past the timeout.
const isTimeout = (err) => Boolean(err?.timedOut || err?.killed || err?.signalCode === 'SIGTERM');

/** Converts yt-dlp's error output into a message the user can understand. */
function toAppError(err) {
  if (isTimeout(err)) return new AppError('The download took too long. Try a lower quality.', 504);
  const text = String(err?.stderr || err?.message || err);
  // Photo-only posts and photo links: yt-dlp only handles videos. Callers may try gallery-dl.
  if (/no video in this post|no video formats found|unsupported url/i.test(text)) {
    return new AppError('No video found at this link.', 404, 'NO_VIDEO');
  }
  if (/login|log in|sign in|cookies|private|rate-limit/i.test(text)) {
    return new AppError(
      'This video needs a login or is private. Set COOKIES_FILE on the server to download it.',
      403,
      'LOGIN_REQUIRED',
    );
  }
  if (/unsupported url|no video|not available|unavailable|removed|does not exist|404/i.test(text)) {
    return new AppError('No video found at this link. Check that it is public and try again.', 404);
  }
  logger.error('[yt-dlp]', text.trim().split('\n').slice(-3).join('\n'));
  return new AppError('Could not read this video. Please try again later.', 502);
}

/**
 * Returns yt-dlp's raw JSON metadata. For a post with several videos (e.g. an Instagram
 * carousel) this is a playlist: `{ _type: 'playlist', entries: [...] }`.
 */
export async function fetchMetadata(url) {
  let raw;
  try {
    raw = await youtubedl(url, { ...baseOptions(), dumpSingleJson: true }, { timeout: 60_000 });
  } catch (err) {
    throw toAppError(err);
  }
  if (raw?._type === 'playlist') {
    raw.entries = (raw.entries ?? []).filter(Boolean);
    if (!raw.entries.length) throw new AppError('No video found at this link.', 404, 'NO_VIDEO');
    // A "playlist" of one is just a single video.
    if (raw.entries.length === 1) return raw.entries[0];
  }
  return raw;
}

/**
 * Lists a YouTube playlist quickly (titles, lengths, thumbnails; no video data).
 * Only the first `limit` videos are read.
 */
export async function fetchPlaylist(url, limit) {
  try {
    return await youtubedl(
      url,
      { ...playlistOptions(), dumpSingleJson: true, flatPlaylist: true, playlistEnd: limit },
      { timeout: 60_000 },
    );
  } catch (err) {
    throw toAppError(err);
  }
}

/** yt-dlp format selector: best video up to `maxHeight`, as an MP4 that plays everywhere. */
function formatSelector(maxHeight) {
  const cap = maxHeight ? `[height<=${maxHeight}]` : '';
  // H.264 + stereo AAC first: plays on phones, Windows, WhatsApp... (5.1 audio often doesn't).
  const stereoAac = 'ba[ext=m4a][audio_channels<=2]';
  return [
    `bv*${cap}[vcodec^=avc1]+${stereoAac}`,
    `bv*${cap}[vcodec^=avc1]+ba[ext=m4a]`,
    `bv*${cap}[ext=mp4]+ba[ext=m4a]`,
    `bv*${cap}+ba`,
    `b${cap}[ext=mp4]`,
    `b${cap}`,
    'b',
  ].join('/');
}

// yt-dlp prints one line per progress update in this format (see --progress-template).
const PROGRESS_TEMPLATE =
  'download:MDPROGRESS %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(info.format_id)s %(info.acodec)s';

/**
 * Turns yt-dlp's output lines into overall progress for video + audio together.
 * Calls onProgress({ stage: 'downloading' | 'merging', percent }). Percent never goes backwards.
 */
function createProgressParser(onProgress) {
  const files = new Map(); // format_id -> { done, total }
  let expectAudio = false;
  let best = 0;
  let buffer = '';

  return (data) => {
    buffer += data.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (line.includes('[Merger]') || line.includes('[VideoConvertor]')) {
        onProgress({ stage: 'merging', percent: 99 });
        continue;
      }
      if (line.includes('[ExtractAudio]')) {
        onProgress({ stage: 'converting', percent: 99 });
        continue;
      }
      const m = line.match(/^MDPROGRESS (\S+) (\S+) (\S+) (\S+) (\S+)/);
      if (!m) continue;
      const [, done, total, estimate, formatId, acodec] = m;
      const size = Number(total) || Number(estimate) || 0;
      // First file is video-only → an audio file will follow (~10% of the video's size).
      if (files.size === 0 && acodec === 'none') expectAudio = true;
      files.set(formatId, { done: Number(done) || 0, total: size });

      let sumDone = 0;
      let sumTotal = 0;
      for (const f of files.values()) {
        sumDone += f.done;
        sumTotal += f.total;
      }
      if (expectAudio && files.size === 1) sumTotal *= 1.1;
      if (!sumTotal) continue;
      best = Math.max(best, Math.min(99, Math.floor((sumDone / sumTotal) * 100)));
      onProgress({ stage: 'downloading', percent: best });
    }
  };
}

/**
 * Downloads into `dir`: an MP4 video, or an MP3 when `audioOnly` is set.
 * Options (all optional):
 *   maxHeight    - best video up to this height, e.g. 720
 *   audioOnly    - extract the sound as MP3 instead of a video
 *   infoJsonPath - info saved at preview time: yt-dlp skips re-reading the page (~5 s faster).
 *                  If those saved links fail (e.g. expired), it retries once with the normal link.
 *   item         - one video of a multi-video post (1-based)
 *   tags         - { title, artist } written into the MP3
 *   onProgress   - receives { stage, percent } while it runs
 */
export async function downloadToDir(url, dir, { maxHeight, audioOnly, infoJsonPath, item, tags, onProgress } = {}) {
  await fetchToDir(url, dir, { maxHeight, audioOnly, infoJsonPath, item, onProgress });
  if (audioOnly) {
    onProgress?.({ stage: 'converting', percent: 99 });
    await convertToMp3(dir, tags);
  }
}

/**
 * Turns the downloaded file in `dir` into a 192 kbps MP3 (and removes the original).
 * Done with ffmpeg directly: yt-dlp's own MP3 step needs ffprobe, which isn't bundled.
 */
async function convertToMp3(dir, { title, artist } = {}) {
  const [source] = await readdir(dir);
  if (!source) throw new AppError('Download failed. Please try again.', 502);
  const input = path.join(dir, source);
  const output = path.join(dir, `${path.parse(source).name}.mp3`);
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', '192k'];
  if (title) args.push('-metadata', `title=${title}`);
  if (artist) args.push('-metadata', `artist=${artist}`);
  args.push(output);
  await new Promise((resolve, reject) => {
    execFile(ffmpegPath, args, { timeout: config.downloadTimeoutMs, windowsHide: true }, (err, _stdout, stderr) => {
      if (!err) return resolve();
      logger.error('[ffmpeg]', stderr || err.message);
      reject(
        /matches no streams|does not contain any stream/i.test(stderr)
          ? new AppError('This video has no sound to save as MP3.', 422, 'NO_AUDIO')
          : new AppError('Could not convert this video to MP3. Please try again.', 502),
      );
    });
  });
  await rm(input, { force: true });
}

async function fetchToDir(url, dir, { maxHeight, audioOnly, infoJsonPath, item, onProgress }) {
  const options = {
    // One video out of a multi-video post needs playlist mode (see `item` below).
    ...(item ? playlistOptions() : baseOptions()),
    output: `${dir}/%(id)s.%(ext)s`,
    noPart: true,
    noMtime: true,
    maxFilesize: config.maxFileSize,
  };
  if (audioOnly) {
    // Best audio track (or the smallest file with sound); converted to MP3 afterwards.
    options.format = 'ba/wa*/b';
  } else {
    Object.assign(options, { format: formatSelector(maxHeight), mergeOutputFormat: 'mp4' });
  }
  if (onProgress) {
    options.newline = true;
    options.progressTemplate = PROGRESS_TEMPLATE;
  }
  // One video out of a multi-video post (1-based, as yt-dlp counts).
  if (item) options.playlistItems = String(item);
  const run = (target, extra = {}) => {
    const subprocess = youtubedl.exec(target, { ...options, ...extra }, { timeout: config.downloadTimeoutMs });
    if (onProgress) subprocess.stdout?.on('data', createProgressParser(onProgress));
    return subprocess;
  };

  if (infoJsonPath) {
    try {
      await run('', { loadInfoJson: infoJsonPath });
      return;
    } catch (err) {
      if (isTimeout(err)) throw toAppError(err);
      logger.warn('[yt-dlp] saved info failed, retrying with the link');
      // Remove any partial file so the retry starts clean.
      for (const f of await readdir(dir)) await rm(path.join(dir, f), { force: true, recursive: true });
    }
  }

  try {
    await run(url);
  } catch (err) {
    throw toAppError(err);
  }
}
