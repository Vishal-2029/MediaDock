import { AppError } from './AppError.js';

// Sites we accept. Anything else is rejected before yt-dlp ever runs.
export const PLATFORMS = [
  { name: 'youtube', hosts: ['youtube.com', 'youtu.be'] },
  { name: 'instagram', hosts: ['instagram.com'] },
  { name: 'facebook', hosts: ['facebook.com', 'fb.watch', 'fb.com'] },
];

/** Validates a pasted link and returns { url, platform }. Throws AppError if not allowed. */
export function parseMediaUrl(raw) {
  let url;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    throw new AppError('Please paste a valid link.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AppError('Only http(s) links are supported.');
  }
  const host = url.hostname.toLowerCase();
  const platform = PLATFORMS.find((p) => p.hosts.some((h) => host === h || host.endsWith(`.${h}`)));
  if (!platform) {
    throw new AppError('Only YouTube, Instagram and Facebook links are supported.');
  }
  url.protocol = 'https:';
  return { url: url.toString(), platform: platform.name };
}
