import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Limits } from '../api';
import { goToTop } from '../motion';
import {
  ClipboardIcon,
  DownloadIcon,
  EyeIcon,
  ImageIcon,
  LayersIcon,
  ListIcon,
  MusicIcon,
  PlayIcon,
  ShieldIcon,
  SlidersIcon,
  ZapIcon,
} from './Icons';
import { SplitWords } from './SplitWords';

/**
 * Marks an element to fade/slide in when it scrolls into view (see useScrollReveal).
 * `index` staggers items in a row; it restarts every `perRow` items so long lists don't lag.
 */
function reveal(index = 0, perRow = 4) {
  return {
    'data-reveal': '',
    style: { '--reveal-delay': `${(index % perRow) * 80}ms` } as CSSProperties,
  };
}

function SectionHead({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="section-head" {...reveal()}>
      <p className="eyebrow">{eyebrow}</p>
      <h2>
        <SplitWords text={title} />
      </h2>
      {text && <p className="section-text">{text}</p>}
    </div>
  );
}

const STEPS = [
  {
    icon: <ClipboardIcon size={22} />,
    title: 'Copy the link',
    text: 'In YouTube, Instagram or Facebook, tap Share → Copy link on the Short, Reel, post or playlist.',
  },
  {
    icon: <EyeIcon size={22} />,
    title: 'Paste & preview',
    text: 'Paste it in the box above. You see the video, every photo of a post, or the whole playlist.',
  },
  {
    icon: <DownloadIcon size={22} />,
    title: 'Download',
    text: 'Pick MP4 quality or MP3 audio and tap Download. The file is saved to your device.',
  },
];

const MARQUEE_WORDS = ['Reels', 'Shorts', 'Posts', 'Playlists', 'MP4', 'MP3', 'Thumbnails', 'No sign-up'];

/** Endless band of words between the hero and the sections (motion.ts makes it react to scrolling). */
export function Marquee() {
  // Two identical halves: the track slides by 50% and loops seamlessly.
  const half = [...MARQUEE_WORDS, ...MARQUEE_WORDS];
  return (
    <div className="marquee" aria-hidden="true">
      <div className="marquee-track">
        {[0, 1].map((copy) => (
          <div key={copy} className="marquee-half">
            {half.map((word, i) => (
              <span key={i} className="marquee-item">
                {word}
                <span className="marquee-dot">✦</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function HowItWorks() {
  return (
    <section id="how" className="section">
      <div className="container">
        <SectionHead eyebrow="How it works" title="Three steps, a few seconds" />
        <div className="steps-line" aria-hidden="true">
          <span className="steps-line-fill" />
        </div>
        <ol className="steps">
          {STEPS.map((step, i) => (
            <li key={step.title} className="step">
              <div className="step-top">
                <span className="step-icon">{step.icon}</span>
                <span className="step-num" aria-hidden="true">
                  {i + 1}
                </span>
              </div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Features({ limits }: { limits: Limits }) {
  const features: { icon: ReactNode; title: string; text: string }[] = [
    {
      icon: <PlayIcon size={24} draw />,
      title: 'Reels, Shorts & videos',
      text: 'YouTube Shorts and videos, Instagram Reels, Facebook videos and Reels: watch the preview, then save it.',
    },
    {
      icon: <LayersIcon size={24} draw />,
      title: 'Every photo in a post',
      text: 'Posts with several photos and videos show them all. Save one, or all of them in a single ZIP.',
    },
    {
      icon: <ListIcon size={24} draw />,
      title: 'Whole playlists',
      text: `Paste a YouTube playlist to see its first ${limits.playlistLimit} videos and download them one by one or all at once.`,
    },
    {
      icon: <MusicIcon size={24} draw />,
      title: 'MP3 audio',
      text: 'Only want the sound? Choose MP3 to save the audio of any video, with its title and artist.',
    },
    {
      icon: <SlidersIcon size={24} draw />,
      title: 'Pick the quality',
      text: 'Choose from 480p up to the best quality available. 720p is the default: sharp on phones, quick to save.',
    },
    {
      icon: <ImageIcon size={24} draw />,
      title: 'HD thumbnails',
      text: 'Save the cover image of a video in the biggest size available.',
    },
    {
      icon: <ZapIcon size={24} draw />,
      title: 'Fast',
      text: 'Shorts are ready in about a second. Instagram and Facebook files come straight from their servers.',
    },
    {
      icon: <ShieldIcon size={24} draw />,
      title: 'Private by design',
      text: `No sign-up, no login, no history. Files are deleted from our server as soon as you have them (at most ${limits.fileTtlMinutes} minutes).`,
    },
  ];
  return (
    <section id="features" className="section section-alt">
      <div className="container">
        <SectionHead
          eyebrow="What you get"
          title="Everything you need, nothing you don't"
          text="One box for every link. No account, no app to install, works on any phone or computer."
        />
        <ul className="features">
          {features.map((f, i) => (
            <li key={f.title} className="feature" {...reveal(i)}>
              {/* the inner layer tilts toward the mouse (motion.ts); the card itself does the entrance */}
              <div className="feature-inner">
                <div className="feature-top">
                  <span className="feature-icon">{f.icon}</span>
                  <span className="feature-num" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                </div>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const SUPPORTED: { platform: string; cls: string; links: string[] }[] = [
  {
    platform: 'YouTube',
    cls: 'youtube',
    links: ['youtube.com/shorts/…', 'youtube.com/watch?v=…', 'youtu.be/…', 'youtube.com/playlist?list=…'],
  },
  {
    platform: 'Instagram',
    cls: 'instagram',
    links: ['instagram.com/reel/…', 'instagram.com/p/… (posts)', 'instagram.com/tv/…'],
  },
  {
    platform: 'Facebook',
    cls: 'facebook',
    links: ['facebook.com/reel/…', 'facebook.com/watch/?v=…', 'fb.watch/…', 'facebook.com/photo/…'],
  },
];

export function SupportedLinks() {
  return (
    <section id="supported" className="section">
      <div className="container">
        <SectionHead eyebrow="Supported links" title="Which links work?" />
        <div className="supported">
          {SUPPORTED.map((s, i) => (
            <div key={s.platform} className="supported-card" {...reveal(i, 3)}>
              <span className={`badge ${s.cls}`}>{s.platform}</span>
              <ul>
                {s.links.map((l) => (
                  <li key={l}>
                    <code>{l}</code>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="supported-note" {...reveal()}>
          Not supported: Instagram Stories, private accounts, and anything that needs a login.
        </p>
      </div>
    </section>
  );
}

export function Faq({ limits }: { limits: Limits }) {
  const items: { q: string; a: ReactNode }[] = [
    { q: 'Is MediaDock free?', a: 'Yes. There is no sign-up, no account and no limit on how many links you paste.' },
    {
      q: 'Where are my downloads saved?',
      a: (
        <>
          In your browser's <strong>Downloads</strong>. On <strong>iPhone/iPad</strong>: open the Files app →
          Downloads (to put a video in Photos, open it there and tap Share → Save Video). On{' '}
          <strong>Android</strong>: the Files or Downloads app, and most gallery apps show it too. On a{' '}
          <strong>computer</strong>: your Downloads folder.
        </>
      ),
    },
    {
      q: "Why doesn't my link work?",
      a: `The most common reasons: the account is private, the video was removed, or it needs a login to watch. Make sure you copied the full link with Share → Copy link.`,
    },
    {
      q: 'Can I download Instagram Stories?',
      a: "No. Instagram only shows Stories to logged-in accounts, and MediaDock never asks for your login.",
    },
    {
      q: 'Why are some photos in an Instagram post missing?',
      a: "Instagram hides post photos from visitors who aren't logged in. The post's videos still show and download.",
    },
    {
      q: 'Do you keep my videos or my links?',
      a: `No. There's no history and no account. Files prepared on our server are deleted as soon as your browser has them, or after ${limits.fileTtlMinutes} minutes at most.`,
    },
    {
      q: 'Why is MP3 a little slower than MP4?',
      a: "The sound has to be converted to MP3 first. For a short video that's a few seconds.",
    },
    {
      q: 'The browser asks to "allow multiple downloads". Is that OK?',
      a: 'Yes. It appears when you use "Download all" on a playlist, because each video is saved as its own file.',
    },
  ];
  return (
    <section id="faq" className="section section-alt">
      <div className="container faq-layout">
        <div className="faq-intro">
          <SectionHead
            eyebrow="FAQ"
            title="Questions & answers"
            text="Quick answers to what people ask before their first download."
          />
          <p className="faq-help" {...reveal(1)}>
            Still stuck? Open the link in a private browser window. If it asks you to log in there, MediaDock can't
            download it either.
          </p>
        </div>
        <FaqList items={items} />
      </div>
    </section>
  );
}

/**
 * Accordion: one answer open at a time. The panel's height animates with a CSS grid trick
 * (grid-template-rows 0fr → 1fr), so it opens and closes smoothly at any content height.
 */
function FaqList({ items }: { items: { q: string; a: ReactNode }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="faq">
      {items.map((item, i) => {
        const isOpen = open === i;
        const id = `faq-${i}`;
        return (
          // Open state lives in data-open, not className: the scroll reveal adds classes to this
          // element, and a React className update would wipe them (the card would vanish).
          <div key={item.q} className="faq-item" data-open={isOpen} {...reveal(i, 8)}>
            <h3 className="faq-q">
              <button
                type="button"
                id={`${id}-q`}
                aria-expanded={isOpen}
                aria-controls={`${id}-a`}
                onClick={() => setOpen(isOpen ? null : i)}
              >
                <span className="faq-num" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="faq-text">{item.q}</span>
                <span className="faq-plus" aria-hidden="true" />
              </button>
            </h3>
            <div className="faq-panel" id={`${id}-a`} role="region" aria-labelledby={`${id}-q`} inert={!isOpen}>
              <div className="faq-panel-inner">
                <div className="faq-answer">{item.a}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <a href="#top" className="brand" aria-label="MediaDock, back to top" onClick={goToTop}>
          <img src="/logo.svg" alt="" width={28} height={28} />
          <span>MediaDock</span>
        </a>
        <nav className="footer-nav" aria-label="Footer">
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
          <a href="#supported">Supported links</a>
          <a href="#faq">FAQ</a>
        </nav>
        <p className="footer-note">
          Only download media you own or have permission to save. MediaDock isn't affiliated with YouTube, Instagram
          or Facebook.
        </p>
      </div>
    </footer>
  );
}
