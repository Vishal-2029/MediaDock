import { execFile } from 'node:child_process';
import { config } from '../config/index.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

/**
 * The only file that runs gallery-dl. Used for photos and photo/video posts,
 * which yt-dlp (videos only) can't handle.
 *
 * `gallery-dl --dump-json URL` prints a JSON array of messages:
 *   [2, {post info}]            - directory / post metadata
 *   [3, "file url", {file info}] - one file (photo or video)
 *   [-1, {error, message}]       - an error
 */

const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'mkv']);

function run(args) {
  return new Promise((resolve, reject) => {
    execFile(
      config.galleryDlPath,
      args,
      { timeout: config.galleryDlTimeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err && err.code === 'ENOENT') {
          return reject(
            new AppError(
              'Photo downloads are not set up on the server (gallery-dl is missing). Run "npm run setup:gallery-dl" in mediadock-BE.',
              501,
              'GALLERY_DL_MISSING',
            ),
          );
        }
        if (err && err.killed) return reject(new AppError('Reading this post took too long. Please try again.', 504));
        // gallery-dl exits non-zero on errors but still prints JSON describing them.
        resolve({ stdout, stderr, failed: Boolean(err) });
      },
    );
  });
}

function toAppError(message = '') {
  if (/401|403|login|log in|cookies|unauthorized|checkpoint|challenge/i.test(message)) {
    return new AppError(
      'This post needs a login. Set COOKIES_FILE on the server (an exported cookies.txt from a logged-in browser).',
      403,
      'LOGIN_REQUIRED',
    );
  }
  if (/404|not found|unavailable|doesn't exist|no results/i.test(message)) {
    return new AppError('Nothing found at this link. Check that the post is public and try again.', 404);
  }
  logger.error('[gallery-dl]', message);
  return new AppError('Could not read this post. Please try again later.', 502);
}

/** Turns gallery-dl JSON messages into { post, files }. Exported for tests. */
export function parseGalleryDlOutput(messages) {
  if (!Array.isArray(messages)) throw toAppError('unexpected output');
  let post = {};
  const files = [];
  let error = null;

  for (const message of messages) {
    const [type, a, b] = message;
    if (type === 2 && a) post = { ...post, ...a };
    else if (type === 3 && typeof a === 'string') {
      const meta = b ?? {};
      const extension = String(meta.extension || a.split('?')[0].split('.').pop() || '').toLowerCase();
      const isVideo = VIDEO_EXTENSIONS.has(extension) || Boolean(meta.video_url && meta.video_url === a);
      files.push({
        type: isVideo ? 'video' : 'image',
        url: a,
        extension: extension || (isVideo ? 'mp4' : 'jpg'),
        // Instagram gives a still image for videos; photos are their own thumbnail.
        thumbnail: meta.display_url || (isVideo ? null : a),
        width: meta.width ?? null,
        height: meta.height ?? null,
        post: meta,
      });
    } else if (type === -1) error = a?.message || a?.error || 'unknown error';
  }

  if (!files.length) throw toAppError(error || 'no results');
  return { post, files };
}

/** Lists every photo and video in a post. Throws AppError if it can't. */
export async function fetchPostFiles(url) {
  const args = ['--dump-json', '--no-colors'];
  if (config.cookiesFile) args.push('--cookies', config.cookiesFile);
  args.push(url);

  const { stdout, stderr } = await run(args);
  let messages;
  try {
    messages = JSON.parse(stdout);
  } catch {
    throw toAppError(stderr || 'invalid output');
  }
  return parseGalleryDlOutput(messages);
}
