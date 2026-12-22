// Offline tests: none of these call YouTube/Instagram/Facebook.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { parseMediaUrl } from '../src/utils/platforms.js';
import { safeFilename } from '../src/utils/filename.js';

let server;
let base;

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const post = (path, body) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('GET /api/health', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
});

test('rejects an invalid link', async () => {
  const res = await post('/api/preview', { url: 'not a link' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /valid link/);
});

test('rejects unsupported sites', async () => {
  const res = await post('/api/download', { url: 'https://example.com/video.mp4' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /YouTube, Instagram and Facebook/);
});

test('rejects broken JSON', async () => {
  const res = await post('/api/preview', '{bad');
  assert.equal(res.status, 400);
});

test('unknown download token returns 404', async () => {
  const res = await fetch(`${base}/api/file/does-not-exist`);
  assert.equal(res.status, 404);
});

test('unknown API route returns 404 JSON', async () => {
  const res = await fetch(`${base}/api/nope`);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, 'Not found.');
});

test('parseMediaUrl recognises each platform', () => {
  assert.equal(parseMediaUrl('https://youtube.com/shorts/abc').platform, 'youtube');
  assert.equal(parseMediaUrl('https://youtu.be/abc').platform, 'youtube');
  assert.equal(parseMediaUrl('https://www.instagram.com/reel/abc/').platform, 'instagram');
  assert.equal(parseMediaUrl('https://m.facebook.com/reel/123').platform, 'facebook');
  assert.equal(parseMediaUrl('https://fb.watch/abc').platform, 'facebook');
  assert.throws(() => parseMediaUrl('https://notyoutube.com/x'));
  assert.throws(() => parseMediaUrl('ftp://youtube.com/x'));
});

test('safeFilename strips characters Windows does not allow', () => {
  assert.equal(safeFilename('a/b:c*d?"e<f>g|h'), 'a b c d e f g h');
  assert.equal(safeFilename('   '), 'video');
});

test('Instagram/Facebook download in the browser, YouTube on the server', async () => {
  const { toPreviewResponse } = await import('../src/services/preview.service.js');
  const info = {
    title: 'Clip',
    filename: 'Clip.mp4',
    uploader: null,
    duration: 10,
    thumbnail: null,
    qualities: [720, 360],
    directFiles: [{ label: '720p', url: 'https://cdn.example/720.mp4' }],
    previewSource: { url: 'https://cdn.example/360.mp4', headers: {} },
  };

  const ig = toPreviewResponse(info, 'https://www.instagram.com/reel/x/', 'instagram');
  assert.equal(ig.downloadMode, 'browser');
  assert.equal(ig.previewUrl, 'https://cdn.example/360.mp4');
  assert.equal(ig.directFiles.length, 1);

  const yt = toPreviewResponse(info, 'https://youtu.be/x', 'youtube');
  assert.equal(yt.downloadMode, 'server');
  assert.match(yt.previewUrl, /^\/api\/stream\?url=/);
  assert.deepEqual(yt.directFiles, []);
  assert.deepEqual(yt.qualities, [720, 360]);

  // Video needing a merge (no single file) falls back to the server.
  const merged = toPreviewResponse({ ...info, directFiles: [] }, 'https://fb.watch/x', 'facebook');
  assert.equal(merged.downloadMode, 'server');
});

test('gallery-dl output becomes photo and video items', async () => {
  const { parseGalleryDlOutput } = await import('../src/services/gallerydl.service.js');
  const { post, files } = parseGalleryDlOutput([
    [2, { username: 'someone', description: 'Trip photos' }],
    [3, 'https://cdn.example/a.jpg?x=1', { extension: 'jpg', width: 1080, height: 1350 }],
    [3, 'https://cdn.example/b.mp4', { extension: 'mp4', display_url: 'https://cdn.example/b.jpg' }],
  ]);
  assert.equal(post.username, 'someone');
  assert.deepEqual(
    files.map((f) => [f.type, f.extension, f.thumbnail]),
    [
      ['image', 'jpg', 'https://cdn.example/a.jpg?x=1'],
      ['video', 'mp4', 'https://cdn.example/b.jpg'],
    ],
  );
});

test('gallery-dl login errors are explained to the user', async () => {
  const { parseGalleryDlOutput } = await import('../src/services/gallerydl.service.js');
  assert.throws(
    () => parseGalleryDlOutput([[-1, { error: 'HttpError', message: "'401 Unauthorized' for 'https://x'" }]]),
    (err) => err.status === 403 && err.code === 'LOGIN_REQUIRED',
  );
});

test('post preview lists every item with a server fallback', async () => {
  const { toPreviewResponse } = await import('../src/services/preview.service.js');
  const res = toPreviewResponse(
    {
      kind: 'post',
      title: 'Trip',
      uploader: 'someone',
      thumbnail: null,
      items: [
        { type: 'image', downloadUrl: 'https://cdn/a.jpg', previewUrl: null, thumbnail: 'https://cdn/a.jpg', filename: 'Trip (1).jpg' },
        { type: 'video', downloadUrl: null, previewUrl: 'https://cdn/b.mp4', thumbnail: null, filename: 'Trip (2).mp4' },
      ],
    },
    'https://www.instagram.com/p/abc/',
    'instagram',
  );
  assert.equal(res.kind, 'post');
  assert.equal(res.items.length, 2);
  assert.equal(res.items[1].downloadUrl, null);
  assert.equal(res.items[1].serverUrl, '/api/item?url=https%3A%2F%2Fwww.instagram.com%2Fp%2Fabc%2F&i=1');
});

test('GET /api/item rejects a bad item number', async () => {
  const res = await fetch(`${base}/api/item?url=${encodeURIComponent('https://www.instagram.com/p/abc/')}&i=-1`);
  assert.equal(res.status, 400);
});

test('Instagram Stories links get a clear "not supported" message', async () => {
  const res = await fetch(`${base}/api/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.instagram.com/stories/someone/' }),
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Stories are not supported/);
});

test('GET /api/download/:jobId for an unknown job is 404', async () => {
  const res = await fetch(`${base}/api/download/not-a-job`);
  assert.equal(res.status, 404);
});

test('playlist previews list every video, long ones included', async () => {
  const { toPreviewResponse } = await import('../src/services/preview.service.js');
  const info = {
    kind: 'playlist',
    title: 'Mix',
    uploader: 'Someone',
    total: 40,
    thumbnail: null,
    entries: [
      { index: 0, id: 'a', title: 'Short one', duration: 60, unavailable: false },
      { index: 1, id: 'b', title: 'Long one', duration: 3600, unavailable: false },
    ],
  };
  const res = toPreviewResponse(info, 'https://www.youtube.com/playlist?list=x', 'youtube');
  assert.equal(res.kind, 'playlist');
  assert.equal(res.total, 40);
  assert.equal(res.entries.length, 2);
  assert.equal(res.entries[1].duration, 3600);
  assert.equal('maxDurationMinutes' in res, false);
});

test('single previews offer a thumbnail download link', async () => {
  const { toPreviewResponse } = await import('../src/services/preview.service.js');
  const res = toPreviewResponse(
    {
      kind: 'single',
      title: 'x',
      filename: 'x.mp4',
      thumbnail: 'https://i.ytimg.com/vi/x/hqdefault.jpg',
      thumbnails: ['https://i.ytimg.com/vi/x/maxresdefault.jpg'],
      qualities: [720],
      preview: null,
      directFiles: [],
      singleFiles: [],
    },
    'https://youtu.be/x',
    'youtube',
  );
  assert.equal(res.thumbnailUrl, `/api/thumbnail?url=${encodeURIComponent('https://youtu.be/x')}`);
});

test('GET /api/thumbnail without a link is 400', async () => {
  const res = await fetch(`${base}/api/thumbnail`);
  assert.equal(res.status, 400);
});
