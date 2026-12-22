import { useEffect, useState } from 'react';

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Fades/slides in every [data-reveal] element the first time it scrolls into view.
 * Elements are only hidden once this runs (html.reveal-ready), so without JavaScript,
 * without IntersectionObserver, or with "reduce motion" on, everything simply shows.
 */
export function useScrollReveal() {
  useEffect(() => {
    // Links like /#faq: the page is drawn after the browser tried to jump there, so jump now.
    if (location.hash.length > 1) {
      document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ behavior: 'instant' });
    }
    if (!('IntersectionObserver' in window) || prefersReducedMotion()) return;
    const root = document.documentElement;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-visible');
          // Once it has appeared, drop the stagger delay so hover effects respond at once.
          entry.target.addEventListener('transitionend', () => entry.target.classList.add('reveal-done'), {
            once: true,
          });
          observer.unobserve(entry.target); // animate once
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    const elements = document.querySelectorAll('[data-reveal]');
    // Anything already on screen when the page opens shows at once (no flash on reload mid-page).
    for (const el of elements) {
      const { top } = el.getBoundingClientRect();
      if (top < window.innerHeight * 0.92) el.classList.add('is-visible', 'reveal-done');
      else observer.observe(el);
    }
    root.classList.add('reveal-ready');
    return () => {
      observer.disconnect();
      root.classList.remove('reveal-ready');
    };
  }, []);
}

/** How far the page is scrolled: for the header shadow and the "back to top" button. */
export function useScrollY() {
  const [y, setY] = useState(0);
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setY(window.scrollY));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  return y;
}
