# MediaDock Frontend (`mediadock-FE`)

A single React + Vite page: paste a link → **Preview** → **Download MP4**.

```bash
npm install
npm run dev     # http://localhost:5173 (proxies /api to the backend on :8080)
npm run build   # outputs dist/, which the backend serves automatically
```

Code:
- `src/App.tsx`: page layout (header, hero with the link box, result area), theme, chooses the view
- `src/components/Sections.tsx`: How it works, Features, Supported links, FAQ, footer (limits come from `GET /api/health`)
- `src/components/Icons.tsx`: small line icons; `src/platform.ts`: detects the platform as you type
- `src/motion.ts`: Awwwards-style motion with GSAP + ScrollTrigger and Lenis: smooth wheel scrolling, scroll progress line, scroll-reactive marquee, pinned "How it works", hero parallax cards, custom cursor and magnetic buttons (mouse only). Phones get light versions; "reduce motion" turns it all off
- `src/components/SplitWords.tsx`: headings whose words rise from behind a mask
- `src/hooks.ts`: scroll animations (sections fade in as they scroll into view, header shadow, back-to-top button); turned off when the device has "reduce motion" on
- `src/components/SingleView.tsx`: one video (quality, download, progress)
- `src/components/PostView.tsx`: posts with several photos/videos (grid, per-item download, ZIP)
- `src/components/PlaylistView.tsx`: YouTube playlists (list of videos, per-video download, "Download all" one at a time, MP4 or MP3)
- `src/api.ts`: types and download helpers; `src/format.ts`: small formatting helpers; `src/styles.css` (mobile-first: works from 280px wide phones up to large screens, light and dark theme)
