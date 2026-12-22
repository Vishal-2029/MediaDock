// Scroll & interaction animations (GSAP + ScrollTrigger, Lenis smooth scrolling).
//
// Rules:
//  - Nothing here is needed to use the site: if it doesn't run, everything is simply visible.
//  - "Reduce motion" on the device turns all of it off.
//  - Phones get light versions (no pinning, no cursor, no magnetic buttons, native touch scrolling).
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useEffect } from 'react';

gsap.registerPlugin(ScrollTrigger);

const HEADER_OFFSET = -72; // keep targets clear of the sticky header
let lenis: Lenis | null = null;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Scrolls to a position or element, smoothly through Lenis when it's running. */
export function scrollToTarget(target: number | HTMLElement, { immediate = false } = {}) {
  const offset = typeof target === 'number' ? 0 : HEADER_OFFSET;
  if (lenis) {
    lenis.scrollTo(target, { offset, immediate, duration: 1.1 });
    return;
  }
  const top = typeof target === 'number' ? target : target.getBoundingClientRect().top + window.scrollY + offset;
  window.scrollTo({ top, behavior: immediate || reducedMotion() ? 'auto' : 'smooth' });
}

/** Call after the page height changes (a result appears) so scroll animations re-measure. */
export function refreshMotion() {
  requestAnimationFrame(() => ScrollTrigger.refresh());
}

/** Starts every animation once; cleans up on unmount. */
export function useMotion() {
  useEffect(() => {
    if (reducedMotion()) return;
    const root = document.documentElement;

    // 1. Smooth, inertial scrolling for mouse wheels and trackpads (touch stays native).
    lenis = new Lenis({ lerp: 0.1, anchors: { offset: HEADER_OFFSET } });
    const tick = (time: number) => lenis?.raf(time * 1000);
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    root.classList.add('motion-ready');

    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      // 2. Reading progress line under the header.
      gsap.to('.scroll-progress', {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: { start: 0, end: 'max', scrub: 0.3 },
      });

      // 3. Endless marquee: drifts on its own, speeds up with the scroll and follows its direction.
      const track = document.querySelector('.marquee-track');
      if (track) {
        const loop = gsap.to(track, { xPercent: -50, ease: 'none', duration: 40, repeat: -1 });
        let direction = 1;
        ScrollTrigger.create({
          trigger: '.marquee',
          start: 'top bottom',
          end: 'bottom top',
          onUpdate(self) {
            direction = self.direction;
            const boost = Math.min(Math.abs(self.getVelocity()) / 250, 6);
            gsap.to(loop, { timeScale: direction * (1 + boost), duration: 0.2, overwrite: true });
            gsap.to(loop, { timeScale: direction, duration: 1.2, delay: 0.25, overwrite: false });
          },
        });
      }

      mm.add(
        {
          desktop: '(min-width: 900px)',
          mobile: '(max-width: 899px)',
          finePointer: '(hover: hover) and (pointer: fine)',
        },
        (context) => {
          const { desktop, mobile, finePointer } = context.conditions as Record<string, boolean>;

          if (desktop) {
            // 4. Hero drifts up and fades a little as you scroll past it.
            gsap.to('.hero-inner', {
              y: 90,
              opacity: 0.7,
              ease: 'none',
              scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
            });

            // 5. Floating cards around the hero move at different speeds (parallax).
            gsap.utils.toArray<HTMLElement>('.float-card').forEach((card) => {
              const speed = Number(card.dataset.speed || 1);
              gsap.to(card, {
                y: -160 * speed,
                rotate: Number(card.dataset.rotate || 0) * 1.6,
                ease: 'none',
                scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.6 },
              });
            });

            // 6. "How it works" stays on screen while the three steps play in turn.
            const steps = gsap.utils.toArray<HTMLElement>('.step');
            if (steps.length) {
              const tl = gsap.timeline({
                scrollTrigger: {
                  trigger: '#how',
                  start: 'top top',
                  end: '+=140%',
                  pin: true,
                  scrub: 0.6,
                  anticipatePin: 1,
                },
              });
              tl.fromTo('.steps-line-fill', { scaleX: 0 }, { scaleX: 1, ease: 'none', duration: steps.length }, 0);
              steps.forEach((step, i) => {
                tl.fromTo(
                  step,
                  { opacity: 0.15, y: 60, filter: 'blur(6px)' },
                  { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.8, ease: 'power2.out' },
                  i * 0.9,
                ).fromTo(
                  step.querySelector('.step-num'),
                  { opacity: 0.25, scale: 0.6 },
                  { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(2)' },
                  i * 0.9 + 0.4,
                );
              });
            }
          }

          if (mobile) {
            // Phones: no pinning, each step simply slides in as it arrives.
            gsap.utils.toArray<HTMLElement>('.step').forEach((step) => {
              gsap.from(step, {
                opacity: 0,
                y: 50,
                duration: 0.9,
                ease: 'power3.out',
                scrollTrigger: { trigger: step, start: 'top 88%' },
              });
            });
          }

          if (finePointer) {
            const stopCursor = setupCursorAndMagnets();
            const stopCards = setupFeatureCards();
            return () => {
              stopCursor?.();
              stopCards();
            };
          }
          return undefined;
        },
      );
    });

    return () => {
      ctx.revert();
      mm.revert();
      gsap.ticker.remove(tick);
      lenis?.destroy();
      lenis = null;
      root.classList.remove('motion-ready');
    };
  }, []);
}

/**
 * Feature cards (mouse only): a soft spotlight follows the pointer inside the card,
 * and the card's content tilts toward it in 3D.
 */
function setupFeatureCards() {
  const grid = document.querySelector<HTMLElement>('.features');
  if (!grid) return () => {};
  let active: HTMLElement | null = null;

  const reset = (card: HTMLElement) => {
    gsap.to(card.querySelector('.feature-inner'), { rotateX: 0, rotateY: 0, z: 0, duration: 0.8, ease: 'power3.out' });
  };

  const onMove = (e: PointerEvent) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.feature');
    if (card !== active && active) reset(active);
    active = card;
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; // 0..1
    const y = (e.clientY - r.top) / r.height;
    card.style.setProperty('--mx', `${x * 100}%`);
    card.style.setProperty('--my', `${y * 100}%`);
    gsap.to(card.querySelector('.feature-inner'), {
      rotateY: (x - 0.5) * 12,
      rotateX: (0.5 - y) * 10,
      z: 20,
      transformPerspective: 900,
      duration: 0.5,
      ease: 'power3.out',
    });
  };
  const onLeave = () => {
    if (active) reset(active);
    active = null;
  };

  grid.addEventListener('pointermove', onMove);
  grid.addEventListener('pointerleave', onLeave);
  return () => {
    grid.removeEventListener('pointermove', onMove);
    grid.removeEventListener('pointerleave', onLeave);
    grid.querySelectorAll<HTMLElement>('.feature-inner').forEach((el) => gsap.set(el, { clearProps: 'transform' }));
  };
}

/** 7 & 8. A soft cursor circle that follows the mouse, and buttons that lean toward it. */
function setupCursorAndMagnets() {
  const root = document.documentElement;
  const cursor = document.querySelector<HTMLElement>('.cursor');
  if (!cursor) return undefined;
  root.classList.add('has-cursor');

  const moveX = gsap.quickTo(cursor, 'x', { duration: 0.35, ease: 'power3' });
  const moveY = gsap.quickTo(cursor, 'y', { duration: 0.35, ease: 'power3' });
  const INTERACTIVE = 'a, button, select, summary, label, input, video';
  const MAGNETIC = '.btn-primary, .icon-btn, .header-nav a, .brand';
  let magnet: HTMLElement | null = null;

  const release = () => {
    if (!magnet) return;
    gsap.to(magnet, { x: 0, y: 0, duration: 0.9, ease: 'elastic.out(1, 0.4)' });
    magnet = null;
  };

  const onMove = (e: MouseEvent) => {
    moveX(e.clientX);
    moveY(e.clientY);
    const target = e.target as HTMLElement;
    cursor.classList.toggle('is-hover', Boolean(target.closest?.(INTERACTIVE)));
    cursor.classList.add('is-on');

    const el = target.closest?.<HTMLElement>(MAGNETIC) ?? null;
    if (el !== magnet) release();
    if (el && !(el as HTMLButtonElement).disabled) {
      magnet = el;
      const r = el.getBoundingClientRect();
      gsap.to(el, {
        x: (e.clientX - (r.left + r.width / 2)) * 0.3,
        y: (e.clientY - (r.top + r.height / 2)) * 0.35,
        duration: 0.4,
        ease: 'power3.out',
      });
    }
  };
  const onLeave = () => {
    cursor.classList.remove('is-on');
    release();
  };
  const onDown = () => cursor.classList.add('is-down');
  const onUp = () => cursor.classList.remove('is-down');

  window.addEventListener('mousemove', onMove, { passive: true });
  document.addEventListener('mouseleave', onLeave);
  window.addEventListener('mousedown', onDown);
  window.addEventListener('mouseup', onUp);

  return () => {
    release();
    window.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseleave', onLeave);
    window.removeEventListener('mousedown', onDown);
    window.removeEventListener('mouseup', onUp);
    root.classList.remove('has-cursor');
  };
}

/**
 * Click handler for "back to top" links (the MediaDock logo). #top is the sticky header, which is
 * always on screen, so following the link natively would not move the page: scroll to 0 instead.
 */
export function goToTop(e?: { preventDefault(): void; stopPropagation(): void }) {
  e?.preventDefault();
  e?.stopPropagation(); // keep Lenis's own anchor handler from also scrolling to the header
  scrollToTarget(0);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}
