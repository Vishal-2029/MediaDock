// Types and network helpers shared by the views.

export type Platform = 'youtube' | 'instagram' | 'facebook';

/** One video (Reel, Short, ...). */
export type SinglePreview = {
  kind: 'single';
  platform: Platform;
  url: string;
  title: string;
  filename: string;
  uploader: string | null;
  duration: number | null;
  thumbnail: string | null;
  notice: string | null;
  previewUrl: string | null;
  /** 'browser': straight from Instagram/Facebook. 'server': via our backend (YouTube). */
  downloadMode: 'browser' | 'server';
  directFiles: { label: string; url: string }[];
  qualities: number[];
  /** Our backend link that downloads the best-size cover image. */
  thumbnailUrl: string | null;
};

export type PostItem = {
  index: number;
  type: 'image' | 'video';
  thumbnail: string | null;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
  filename: string;
  /** Platform CDN link the browser can download directly (null = server only). */
  downloadUrl: string | null;
  /** Our backend's fallback for this item. */
  serverUrl: string;
};

/** A post with several photos and/or videos. */
export type PostPreview = {
  kind: 'post';
  platform: Platform;
  url: string;
  title: string;
  uploader: string | null;
  thumbnail: string | null;
  notice: string | null;
  items: PostItem[];
};

/** One video in a YouTube playlist. */
export type PlaylistEntry = {
  index: number;
  id: string;
  title: string;
  duration: number | null;
  thumbnail: string;
  url: string;
  /** Longer than the server's length limit: can't be downloaded. */
  unavailable: boolean;
};

/** A YouTube playlist (first videos only, see total). */
export type PlaylistPreview = {
  kind: 'playlist';
  platform: Platform;
  url: string;
  title: string;
  uploader: string | null;
  thumbnail: string | null;
  /** Videos in the whole playlist; entries holds only the first ones. */
  total: number;
  entries: PlaylistEntry[];
};

export type Preview = SinglePreview | PostPreview | PlaylistPreview;

/** 'mp4' video or 'mp3' audio only. */
export type Format = 'mp4' | 'mp3';

/** Server limits shown in the page text (from GET /api/health). */
export type Limits = {
  playlistLimit: number;
  fileTtlMinutes: number;
};

export const DEFAULT_LIMITS: Limits = { playlistLimit: 25, fileTtlMinutes: 10 };

export async function fetchLimits(): Promise<Limits> {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    return { ...DEFAULT_LIMITS, ...data.limits };
  } catch {
    return DEFAULT_LIMITS;
  }
}

export type OnProgress = (pct: number) => void;

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data as T;
}

/** Triggers the browser's "save file" for a URL or blob URL. */
export function saveLink(href: string, filename = '') {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function saveBlob(blob: Blob, filename: string) {
  const blobUrl = URL.createObjectURL(blob);
  saveLink(blobUrl, filename);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

/**
 * Downloads a file into memory, reporting progress 0-100 (or -1 if the size is unknown).
 * Works for the Instagram/Facebook CDN (they allow it) and for our own server.
 */
export async function fetchBlob(url: string, onProgress: OnProgress): Promise<Blob> {
  // no-referrer: the Facebook/Instagram CDN redirects requests that carry a Referer.
  const res = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || `Download failed (${res.status}).`);
  }

  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: BlobPart[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(total ? Math.min(100, Math.round((received / total) * 100)) : -1);
  }
  return new Blob(chunks, { type: res.headers.get('content-type') || 'application/octet-stream' });
}

// Files up to this size are received with a progress bar; bigger ones use the browser's own download.
const MAX_IN_PAGE_BYTES = 300 * 1024 * 1024;

/** What the page shows while downloading. */
export type DownloadState =
  | { phase: 'server'; stage: 'starting' | 'downloading' | 'merging' | 'converting'; percent: number }
  | { phase: 'transfer'; percent: number }; // percent -1 = size unknown

type DownloadJob = {
  jobId: string;
  status: 'running' | 'ready' | 'error';
  stage: 'starting' | 'downloading' | 'merging' | 'converting' | 'ready';
  percent: number;
  fileUrl: string | null;
  size: number | null;
  error: string | null;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Server-side download (YouTube, MP3, or fallback). The backend downloads the video while the
 * page polls its progress, then the browser receives the finished file (with progress too).
 */
export async function downloadViaServer(
  url: string,
  quality: string,
  filename: string,
  onState: (state: DownloadState) => void,
  format: Format = 'mp4',
) {
  let job = await postJson<DownloadJob>('/api/download', { url, quality, format });
  while (job.status === 'running') {
    onState({ phase: 'server', stage: job.stage === 'ready' ? 'merging' : job.stage, percent: job.percent });
    await sleep(700);
    const res = await fetch(`/api/download/${job.jobId}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Download failed. Please try again.');
    job = data as DownloadJob;
  }
  if (job.status === 'error' || !job.fileUrl) throw new Error(job.error || 'Download failed. Please try again.');

  // size is null for files relayed straight from YouTube: those are small and send Content-Length.
  if (!job.size || job.size <= MAX_IN_PAGE_BYTES) {
    onState({ phase: 'transfer', percent: 0 });
    const blob = await fetchBlob(job.fileUrl, (percent) => onState({ phase: 'transfer', percent }));
    saveBlob(blob, filename);
  } else {
    saveLink(job.fileUrl); // very large: let the browser's own download manager show progress
  }
}

/** Gets one post item: straight from the platform first, our server if that fails. */
export async function fetchPostItem(item: PostItem, onProgress: OnProgress): Promise<Blob> {
  if (item.downloadUrl) {
    try {
      return await fetchBlob(item.downloadUrl, onProgress);
    } catch {
      // Link expired or blocked: fall back to the server below.
    }
  }
  onProgress(-1);
  return fetchBlob(item.serverUrl, onProgress);
}
