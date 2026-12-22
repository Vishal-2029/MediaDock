import { useEffect, useRef, useState, type FormEvent } from 'react';
import { DEFAULT_LIMITS, fetchLimits, postJson, type Limits, type Preview } from './api';
import { PLATFORM_LABEL } from './format';
import { useScrollReveal, useScrollY } from './hooks';
import { goToTop, refreshMotion, scrollToTarget, useMotion } from './motion';
import { detectPlatform, normalizeLink } from './platform';
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  CheckIcon,
  ClipboardIcon,
  LinkIcon,
  MoonIcon,
  SunIcon,
  XIcon,
} from './components/Icons';
import { PlaylistView } from './components/PlaylistView';
import { PostView } from './components/PostView';
import { Faq, Features, HowItWorks, Marquee, SiteFooter, SupportedLinks } from './components/Sections';
import { SplitWords } from './components/SplitWords';
import { SingleView } from './components/SingleView';

type Theme = 'light' | 'dark';

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#0d0f14' : '#ffffff');
  }, [theme]);
  const toggle = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));
  return { theme, toggle };
}

function ErrorAlert({ title, message }: { title: string; message: string }) {
  return (
    <div className="alert" role="alert">
      <AlertIcon size={20} />
      <div>
        <p className="alert-title">{title}</p>
        <p>{message}</p>
      </div>
    </div>
  );
}

/** Decorative cards floating around the hero on large screens (parallax in motion.ts). */
const FLOAT_CARDS = [
  { cls: 'fc-1', speed: 1.2, rotate: -8, tag: 'Reel', title: '0:15 · 1080p', tone: 'pink' },
  { cls: 'fc-2', speed: 0.7, rotate: 6, tag: 'MP3', title: '192 kbps audio', tone: 'violet' },
  { cls: 'fc-3', speed: 1.5, rotate: 7, tag: 'Short', title: 'Saved ✓', tone: 'red' },
  { cls: 'fc-4', speed: 0.9, rotate: -5, tag: 'Playlist', title: '25 videos', tone: 'blue' },
];

function HeroFloats() {
  return (
    <div className="hero-floats" aria-hidden="true">
      {FLOAT_CARDS.map((c) => (
        <div key={c.cls} className={`float-card ${c.cls}`} data-speed={c.speed} data-rotate={c.rotate}>
          <div className="float-card-inner" style={{ rotate: `${c.rotate}deg` }}>
            <div className={`float-thumb tone-${c.tone}`}>
              <span className="float-play" />
            </div>
            <div className="float-meta">
              <span className="float-tag">{c.tag}</span>
              <span className="float-title">{c.title}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [link, setLink] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS);
  const { theme, toggle } = useTheme();
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const detected = detectPlatform(link);
  const scrollY = useScrollY();
  useScrollReveal();
  useMotion();

  // The page gets taller when a result, error or loading card appears: re-measure the scroll animations.
  useEffect(() => {
    refreshMotion();
  }, [preview, loading, error]);

  useEffect(() => {
    fetchLimits().then(setLimits);
  }, []);

  // When a result appears, bring it into view: on phones it's below the fold.
  // (Errors show right under the link box, so the user can fix the link.)
  useEffect(() => {
    if (!preview) return;
    const el = resultRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top > window.innerHeight * 0.6 || top < 0) scrollToTarget(el);
  }, [preview]);

  async function loadPreview(value: string) {
    const url = normalizeLink(value);
    setError('');
    setPreview(null);
    setLoading(true);
    try {
      setPreview(await postJson<Preview>('/api/preview', { url }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!link.trim() || loading) return;
    if (detected === 'unsupported') {
      setError('This link is not supported. Paste a YouTube, Instagram or Facebook link.');
      return;
    }
    inputRef.current?.blur(); // closes the phone keyboard so the result is visible
    loadPreview(link);
  }

  /** Paste from the clipboard and preview right away when it's a supported link. */
  async function handlePaste() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return;
      setLink(text);
      const platform = detectPlatform(text);
      if (platform && platform !== 'unsupported') loadPreview(text);
    } catch {
      // Clipboard access refused: let the user paste by hand.
      inputRef.current?.focus();
    }
  }

  function startOver() {
    setPreview(null);
    setError('');
    setLink('');
    scrollToTarget(0);
    inputRef.current?.focus({ preventScroll: true });
  }

  let hint: { tone: 'ok' | 'warn' | 'muted'; text: string };
  if (detected === 'unsupported') hint = { tone: 'warn', text: 'Only YouTube, Instagram and Facebook links work.' };
  else if (detected) hint = { tone: 'ok', text: `${PLATFORM_LABEL[detected]} link` };
  else hint = { tone: 'muted', text: 'Shorts, Reels, posts, videos and YouTube playlists' };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className={`site-header${scrollY > 8 ? ' is-scrolled' : ''}`} id="top">
        <div className="container header-inner">
          <a
            href="#top"
            className="brand"
            onClick={(e) => {
              goToTop(e);
              if (preview) startOver();
            }}
          >
            <img src="/logo.svg" alt="" width={32} height={32} />
            <span>MediaDock</span>
          </a>
          <nav className="header-nav" aria-label="Main">
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="#faq">FAQ</a>
          </nav>
          <button
            type="button"
            className="icon-btn"
            onClick={toggle}
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            title={theme === 'light' ? 'Dark theme' : 'Light theme'}
          >
            {theme === 'light' ? <MoonIcon /> : <SunIcon />}
          </button>
        </div>
        <div className="scroll-progress" aria-hidden="true" />
      </header>

      <main id="main">
        <section className="hero">
          <HeroFloats />
          <div className="container hero-inner">
            <h1 aria-label="Download Reels, Shorts & posts in seconds">
              <SplitWords text="Download Reels, Shorts & posts" />{' '}
              <SplitWords text="in seconds" className="hero-accent" start={5} />
            </h1>
            <p className="hero-sub">
              Paste a YouTube, Instagram or Facebook link. Preview it, pick MP4 or MP3, and save it. Free, no sign-up.
            </p>

            <form className="link-form" onSubmit={handleSubmit} noValidate>
              <label htmlFor="link" className="sr-only">
                Video, post or playlist link
              </label>
              <div className={`link-field ${detected ? `is-${detected}` : ''}`}>
                <LinkIcon className="link-field-icon" />
                <input
                  id="link"
                  ref={inputRef}
                  type="url"
                  inputMode="url"
                  enterKeyHint="go"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Paste a link here…"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  aria-describedby="link-hint"
                  aria-invalid={detected === 'unsupported'}
                />
                {link && (
                  <button
                    type="button"
                    className="clear-btn"
                    onClick={() => {
                      setLink('');
                      inputRef.current?.focus();
                    }}
                    aria-label="Clear link"
                  >
                    <XIcon size={18} />
                  </button>
                )}
              </div>
              <div className="link-buttons">
                <button type="button" className="btn btn-secondary" onClick={handlePaste} disabled={loading}>
                  <ClipboardIcon size={18} />
                  Paste
                </button>
                <button type="submit" className="btn btn-primary" disabled={loading || !link.trim()}>
                  {loading ? <span className="spinner" aria-hidden="true" /> : null}
                  {loading ? 'Loading…' : 'Preview'}
                </button>
              </div>
            </form>
            {error && !preview && <ErrorAlert title="Couldn't open this link" message={error} />}
            <p id="link-hint" className={`link-hint tone-${hint.tone}`} hidden={Boolean(error && !preview)}>
              {hint.tone === 'ok' && <CheckIcon size={16} />}
              {hint.tone === 'warn' && <AlertIcon size={16} />}
              {hint.text}
            </p>

            <ul className="trust" aria-label="Highlights">
              <li>
                <CheckIcon size={16} /> Free
              </li>
              <li>
                <CheckIcon size={16} /> No sign-up or login
              </li>
              <li>
                <CheckIcon size={16} /> MP4 &amp; MP3
              </li>
              <li>
                <CheckIcon size={16} /> Nothing stored
              </li>
            </ul>
          </div>
        </section>

        <div className="container result-area" ref={resultRef} aria-live="polite">
          {loading && (
            <div className="card skeleton-card" aria-label="Loading preview">
              <div className="skeleton skeleton-media" />
              <div className="skeleton-lines">
                <div className="skeleton skeleton-line short" />
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line" />
                <p className="skeleton-text">Reading the link… this takes a few seconds.</p>
              </div>
            </div>
          )}

          {preview && (
            <>
              {error && <ErrorAlert title="Download failed" message={error} />}
              <div className="result-head">
                <h2>Ready to download</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={startOver}>
                  <ArrowLeftIcon size={16} />
                  New link
                </button>
              </div>
              {preview.kind === 'single' && <SingleView key={preview.url} preview={preview} onError={setError} />}
              {preview.kind === 'post' && <PostView key={preview.url} preview={preview} onError={setError} />}
              {preview.kind === 'playlist' && <PlaylistView key={preview.url} preview={preview} onError={setError} />}
            </>
          )}
        </div>

        <Marquee />
        <HowItWorks />
        <Features limits={limits} />
        <SupportedLinks />
        <Faq limits={limits} />
      </main>

      <SiteFooter />

      <div className="cursor" aria-hidden="true" />

      <button
        type="button"
        className={`to-top${scrollY > 700 ? ' is-shown' : ''}`}
        onClick={() => {
          scrollToTarget(0);
          inputRef.current?.focus({ preventScroll: true });
        }}
        aria-label="Back to the link box"
        title="Back to top"
        tabIndex={scrollY > 700 ? 0 : -1}
        aria-hidden={scrollY > 700 ? undefined : true}
      >
        <ArrowUpIcon />
      </button>
    </>
  );
}
