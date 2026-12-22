import type { Platform } from './api';

export const PLATFORM_LABEL: Record<Platform, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  facebook: 'Facebook',
};

export function formatDuration(seconds: number | null) {
  if (!seconds) return null;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "3 photos, 1 video" */
export function describeItems(items: { type: 'image' | 'video' }[]) {
  const photos = items.filter((i) => i.type === 'image').length;
  const videos = items.length - photos;
  const parts = [];
  if (photos) parts.push(`${photos} photo${photos > 1 ? 's' : ''}`);
  if (videos) parts.push(`${videos} video${videos > 1 ? 's' : ''}`);
  return parts.join(', ');
}

/** A title made safe to use as a file name. */
export function safeName(title: string, fallback = 'video') {
  const name = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return name || fallback;
}

/** A file name safe for a ZIP. */
export function zipName(title: string) {
  return `${safeName(title, 'post')}.zip`;
}

/** "video.mp4" -> "video.mp3" */
export function withExtension(filename: string, ext: string) {
  return filename.replace(/\.[a-z0-9]+$/i, '') + ext;
}
