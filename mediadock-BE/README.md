# MediaDock Backend (`mediadock-BE`)

Node.js + Express API that uses **yt-dlp** (videos) and **gallery-dl** (photos and photo posts) to preview and download YouTube Shorts, Instagram Reels and posts, and Facebook videos and photos.

## Folder structure

```text
mediadock-BE/
├── src/
│   ├── server.js                  # Entry point: prepares temp folder, starts cleanup job, listens
│   ├── app.js                     # Builds the Express app: middleware → /api routes → error handler
│   │
│   ├── config/
│   │   └── index.js               # Reads .env and exports one `config` object with defaults
│   │
│   ├── routes/                    # URL → middleware → controller
│   │   ├── index.js               # Mounts every module under /api (add new modules here)
│   │   └── media.routes.js        # /preview, /stream, /download, /file/:token, /item
│   │
│   ├── controllers/               # Read the request, call a service, send the response
│   │   ├── health.controller.js
│   │   └── media.controller.js
│   │
│   ├── services/                  # Business logic, no Express code
│   │   ├── ytdlp.service.js       # The ONLY file that runs yt-dlp
│   │   ├── gallerydl.service.js   # The ONLY file that runs gallery-dl (photos / posts)
│   │   ├── preview.service.js     # Single video vs post, cache, browser vs server download
│   │   ├── stream.service.js      # Proxies the preview video (supports seeking)
│   │   └── download.service.js    # Download jobs with progress, temp folders, one-time file tokens
│   │
│   ├── middleware/
│   │   ├── validateUrl.js         # Allows only YouTube/Instagram/Facebook links → req.media
│   │   ├── rateLimit.js           # In-memory requests-per-IP limit
│   │   ├── cors.js                # Allows origins from CORS_ORIGINS
│   │   ├── requestLogger.js       # Logs method, path, status, time
│   │   └── errorHandler.js        # 404 + turns every error into { error: "message" }
│   │
│   ├── jobs/
│   │   └── cleanup.js             # Every minute: delete uncollected files, prune caches
│   │
│   └── utils/
│       ├── AppError.js            # Error with an HTTP status, safe to show users
│       ├── asyncHandler.js        # Sends async errors to the error handler
│       ├── platforms.js           # Supported sites + link parsing
│       ├── filename.js            # Safe download file names
│       └── logger.js
│
├── scripts/
│   └── setup-python-tools.js      # Installs gallery-dl into .python-tools/ (Python venv)
├── tests/
│   └── api.test.js                # Offline tests (node:test), no internet needed
├── .env.example                   # Every setting, documented
└── package.json
```

**Request flow:** `routes` → `middleware` (rate limit, URL check) → `controller` → `service` → yt-dlp.
Rule of thumb: controllers stay thin, only services contain logic, and only `ytdlp.service.js` runs yt-dlp.

### Adding a new module later (example: download history with a database)

1. `src/db/` holds the database client and schema (e.g. Prisma + SQLite, later PostgreSQL), plus `DATABASE_URL` in `.env`.
2. `src/services/history.service.js` saves and reads records.
3. `src/controllers/history.controller.js` and `src/routes/history.routes.js`.
4. Mount it in `src/routes/index.js`: `router.use('/history', historyRoutes)`.
5. Call `history.service` from `download.service.js` after a successful download.

## Setup and run

```bash
npm install          # also downloads the yt-dlp and ffmpeg binaries
npm run setup:python-tools # photos support (needs Python 3.9+)
cp .env.example .env # Windows PowerShell: Copy-Item .env.example .env
npm run dev          # http://127.0.0.1:8080, restarts when files change
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with auto-restart |
| `npm start` | Production server (also serves `mediadock-FE/dist` if it is built) |
| `npm test` | Offline API tests |
| `npm rebuild youtube-dl-exec` | Update yt-dlp to the latest release |
| `npm run setup:python-tools` | Install or update gallery-dl |

Settings live in `.env`; see `.env.example` for every option and its default.

## API

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/api/health` | | `{ ok, uptime, limits: { playlistLimit, fileTtlMinutes } }` |
| POST | `/api/preview` | `{ url }` | `{ platform, url, title, filename, uploader, duration, thumbnail, previewUrl, downloadMode, directFiles, qualities }` |
| GET | `/api/stream` | `?url=` | Video bytes for the preview player (supports `Range`) |
| POST | `/api/download` | `{ url, quality?, format?: "mp4" \| "mp3" }` | A job: `{ jobId, status, stage, percent, fileUrl, size, error }` |
| GET | `/api/download/:jobId` | | The job's progress. When `status` is `ready`, `fileUrl` is a one-time link valid for `FILE_TTL_MINUTES` |
| GET | `/api/file/:token` | | The MP4 or MP3 file as an attachment |
| GET | `/api/item` | `?url=<post link>&i=<index>` | One photo/video of a post (fallback when the browser can't fetch it from the CDN) |
| GET | `/api/thumbnail` | `?url=<video link>` | The video's cover image in the best size available, as an attachment |

`/api/preview` returns `kind: "single"` for one video, `kind: "playlist"` for a YouTube playlist (`{ title, uploader, total, entries: [{ index, id, title, duration, thumbnail, url, unavailable }] }`; download each entry's `url` with `POST /api/download`), or `kind: "post"` with `items: [{ index, type: "image" | "video", thumbnail, previewUrl, filename, downloadUrl, serverUrl }]`. For a single video, `downloadMode` is `"browser"` for Instagram/Facebook: `directFiles` holds `{ label, url }` CDN links the browser downloads itself, and `previewUrl` points straight at the CDN. It is `"server"` for YouTube: use `qualities` with `POST /api/download`, and `previewUrl` is `/api/stream`.

Errors always return `{ "error": "message" }` with a 4xx/5xx status.
