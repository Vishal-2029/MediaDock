# MediaDock

Paste a **YouTube Short, video or playlist**, **Instagram Reel or post**, or **Facebook video or photo** link, preview everything in it, and download it as **MP4** or **MP3 (audio only)**. Posts with several photos and videos show every item, and you can download each one or all of them as a ZIP. You can also save a video's **thumbnail** in the best size available.

- **Backend (`mediadock-BE`)**: Node.js + Express. Videos use yt-dlp; photos and photo posts use [gallery-dl](https://github.com/mikf/gallery-dl). Uses [yt-dlp](https://github.com/yt-dlp/yt-dlp) (through the `youtube-dl-exec` npm package, which bundles the binary) and `ffmpeg-static` to merge video and audio. No database or Redis.
- **Frontend (`mediadock-FE`)**: one React + Vite page with plain CSS.

## Requirements

- Node.js 20 or newer (22+ recommended). `npm install` downloads yt-dlp and ffmpeg for your OS.
- Python 3.9+, only for photos (gallery-dl). Videos work without it.

## How to run

### 1. Install (first time only)

```bash
cd mediadock-BE
npm install
npm run setup:python-tools  # photos: installs gallery-dl into mediadock-BE/.python-tools
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env

cd ../mediadock-FE
npm install
```

### 2. Development (two terminals)

```bash
# Terminal 1: backend on http://127.0.0.1:8080
cd mediadock-BE
npm run dev

# Terminal 2: frontend on http://localhost:5173
cd mediadock-FE
npm run dev
```

Open **http://localhost:5173**. The frontend forwards `/api` calls to the backend, so no extra setup is needed.

With make, `make deps` then `make run` does both.

### 3. Production (one process)

```bash
cd mediadock-FE && npm run build   # creates mediadock-FE/dist
cd ../mediadock-BE && npm start    # serves the page and the API on http://127.0.0.1:8080
```

Or simply run `make start`. Set `HOST=0.0.0.0` in `mediadock-BE/.env` to open it to other devices.

### Tests

```bash
cd mediadock-BE && npm test
```

## Project structure

```text
MediaDock/
├── mediadock-BE/        # Node + Express API (routes → controllers → services → yt-dlp)
│   ├── src/             # config, routes, controllers, services, middleware, jobs, utils
│   ├── tests/
│   └── .env.example
├── mediadock-FE/        # One-page React + Vite UI (src/App.tsx, src/styles.css)
└── Makefile
```

See [mediadock-BE/README.md](mediadock-BE/README.md) for the full backend folder structure and how to add new modules.

## How it works

**1. Preview (`POST /api/preview`):** the backend runs one quick `yt-dlp --dump-single-json` call (title, thumbnail, length, video links). This costs the same for a 30-second or a 1-hour video, because no video data is downloaded.

**2. Playing and downloading** depends on the platform:

| Platform | Preview plays from | Download runs in | Server load |
| --- | --- | --- | --- |
| Instagram, Facebook | Instagram/Facebook servers | **The user's browser** (straight from the platform) | None |
| YouTube | Our server (`GET /api/stream`) | **Our server** (yt-dlp + ffmpeg, then `GET /api/file/:token`) | Full video |

Instagram and Facebook allow browsers to fetch their video files directly. Their CDN sends `Access-Control-Allow-Origin: *` and the links aren't tied to an IP. YouTube's links only work from the IP that requested them (the server), and YouTube doesn't allow browser fetches, so YouTube has to go through the server.

**How YouTube downloads are kept fast:**
- **Ready-made files are relayed instantly.** If YouTube has a single file with video and audio at the chosen quality (usually 360p and below), the server passes it through in 10 MB chunks with no waiting. Chunks matter: YouTube throttles large single requests, and in testing a 10-minute video took 320 s unchunked versus about 3 s chunked.
- **Other qualities reuse the preview data.** yt-dlp downloads and merges with ffmpeg (copy only, no re-encoding) using the info saved at Preview (`--load-info-json`), which skips re-reading the page and saves about 5 s.
- **720p is the default** (H.264 + stereo AAC), since Shorts are watched on phones. "Best" is still available.

If a browser download fails (for example, an expired link), the page automatically falls back to the server download. Videos that only exist as separate video and audio tracks also use the server, because they need ffmpeg to merge.

## Download progress

Every download shows a percentage bar. YouTube downloads have two steps in one bar: **Step 1** the server gets the video from YouTube (live % from yt-dlp, then "Joining video and audio…"), **Step 2** your device receives the file (%). The page checks progress with `GET /api/download/:jobId`. Instagram and Facebook files go straight to the browser, so they show one step.

## MP3, thumbnails, playlists and the length limit

- **MP3 (audio only):** choose "MP3 (audio only)" in the quality list. The server downloads only the audio track and converts it to a 192 kbps MP3 with ffmpeg, adding the title and artist. Works for YouTube, Instagram and Facebook. Videos with no sound show "This video has no sound to save as MP3."
- **Thumbnail:** "Download thumbnail" saves the cover image. For YouTube it tries the biggest size first (`maxresdefault`, 1280×720) and falls back to smaller ones (`GET /api/thumbnail`).
- **YouTube playlists:** paste a `youtube.com/playlist?list=…` link. The first `PLAYLIST_LIMIT` videos (default 25) are listed with thumbnails and lengths, each with its own Download button. **Download all** downloads them **one at a time** as separate files (MP4 720p, best, 480p or MP3); the browser may ask once to allow multiple downloads. A `watch?v=…&list=…` link still opens just that one video.

## Posts with several photos and videos

| Link | Tool | Login needed? |
| --- | --- | --- |
| Reel / Short / single video | yt-dlp | No |
| Instagram post with several **videos** | yt-dlp | No |
| Instagram post with **photos** (or photos + videos) | gallery-dl | **Yes**: set `COOKIES_FILE` |
| Facebook photo | gallery-dl (after yt-dlp finds no video) | No for public photos |
| Instagram Stories | Not supported | Instagram only shows Stories to logged-in accounts, and MediaDock never asks for a login |

The page shows every item in a grid. Each item has its own **Download** button, and **Download all** saves a ZIP. The browser builds the ZIP from files it downloads directly from Instagram/Facebook, so the server sends no media. If a direct download fails, the browser gets that item from `GET /api/item` instead.

**Instagram photo posts need a login too.** Instagram doesn't show post photos to logged-out visitors, so gallery-dl needs cookies from a logged-in browser:
1. Log in to Instagram in your browser with a **spare account**. Instagram may limit accounts that download a lot.
2. Export the cookies as `cookies.txt` (Netscape format) with a "Get cookies.txt" browser extension.
3. Put the file in `mediadock-BE/` and set `COOKIES_FILE=cookies.txt` in `mediadock-BE/.env`. It's gitignored; never commit it.
4. Restart the backend.

Without cookies, Instagram posts still show their videos, with a note that photos need a login.

## Configuration

All backend settings are in `mediadock-BE/.env` (copied from `.env.example`, where each one is explained): host and port, CORS origins, download size, timeout and parallel limit, file expiry, cache time, rate limit and `COOKIES_FILE`.

## Troubleshooting

- **"This video needs a login or is private"**: Instagram and Facebook often block anonymous requests. Export a `cookies.txt` from your own logged-in browser and set `COOKIES_FILE`.
- **A site suddenly stops working**: sites change often, so update the tools with `make update-ytdlp` (yt-dlp and gallery-dl), or run `npm rebuild youtube-dl-exec` and `npm run setup:python-tools` in `mediadock-BE`.
- **"Photo downloads are not set up"**: run `npm run setup:python-tools` in `mediadock-BE` (needs Python 3.9+).

## Note

Only download videos you own or have permission to save, and respect each platform's terms of service.
