import type { Platform } from './api';

const HOSTS: [Platform, string[]][] = [
  ['youtube', ['youtube.com', 'youtu.be']],
  ['instagram', ['instagram.com']],
  ['facebook', ['facebook.com', 'fb.watch', 'fb.com']],
];

/**
 * What the typed text looks like, for the hint under the link box:
 * a supported platform, 'unsupported' (a link to another site), or null (empty / not a link yet).
 */
export function detectPlatform(text: string): Platform | 'unsupported' | null {
  const value = text.trim();
  if (!value) return null;
  let host: string;
  try {
    host = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!host.includes('.')) return null;
  for (const [platform, domains] of HOSTS) {
    if (domains.some((d) => host === d || host.endsWith(`.${d}`))) return platform;
  }
  return 'unsupported';
}

/** Adds https:// when a link was pasted without it ("youtu.be/abc"). */
export function normalizeLink(text: string) {
  const value = text.trim();
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}
