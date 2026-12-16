import Lenis from 'lenis';

/**
 * One rAF loop for the whole page. Lenis advances first, then every
 * scroll-driven component reads its own rect and writes styles directly —
 * nothing here goes through React state, so scrolling never re-renders.
 */

type Tick = (time: number) => void;

const subscribers = new Set<Tick>();
let lenis: Lenis | null = null;

export function startScroll(reducedMotion: boolean): () => void {
  if (!reducedMotion) {
    lenis = new Lenis({
      lerp: 0.15,
      smoothWheel: true,
      wheelMultiplier: 0.9,
      syncTouch: false,
      overscroll: true,
    });
  }

  let raf = 0;
  let running = false;
  const stop = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
  };
  const loop = (time: number) => {
    if (!running) return;
    if (document.hidden) {
      stop();
      lenis?.reset();
      return;
    }
    lenis?.raf(time);
    subscribers.forEach((fn) => fn(time));
    raf = requestAnimationFrame(loop);
  };
  const start = () => {
    if (running || document.hidden) return;
    running = true;
    raf = requestAnimationFrame(loop);
  };
  const onVisibilityChange = () => {
    if (document.hidden) {
      stop();
      lenis?.reset();
    } else {
      lenis?.reset();
      start();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  start();

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    stop();
    lenis?.destroy();
    lenis = null;
  };
}

export function onFrame(fn: Tick): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

/** Smooth-scrolls to an in-page hash like `#services`, or to the top for `#top`. */
export function scrollToHash(hash: string) {
  const target = hash === '#top' ? 0 : document.querySelector<HTMLElement>(hash);
  if (target === null) return;
  if (lenis) {
    lenis.scrollTo(target, {duration: 1.6});
  } else if (typeof target === 'number') {
    window.scrollTo({top: target});
  } else {
    target.scrollIntoView();
  }
  history.replaceState(null, '', hash === '#top' ? `${window.location.pathname}${window.location.search}` : hash);
}

/** Jumps (or glides) to an absolute scroll position — used by drag controls. */
export function scrollToY(y: number, immediate = true) {
  if (lenis) lenis.scrollTo(y, {immediate, duration: immediate ? 0 : 1.6});
  else window.scrollTo({top: y, behavior: immediate ? 'instant' : 'smooth'});
}

/** Locks page scroll while a modal (the bag) is open. */
export function lockScroll(locked: boolean) {
  if (lenis) (locked ? lenis.stop() : lenis.start());
  document.documentElement.style.overflow = locked ? 'hidden' : '';
}

/** Scrolls to a point `u` (0–1) of the pinned film, e.g. a piece's hold. */
export function scrollToProgress(u: number) {
  const film = document.getElementById('film');
  if (!film) return;
  const top = film.getBoundingClientRect().top + window.scrollY;
  const span = film.offsetHeight - window.innerHeight;
  const y = top + u * span;
  if (lenis) lenis.scrollTo(y, {duration: 2.2});
  else window.scrollTo({top: y, behavior: 'smooth'});
}

/** Handles a content link: `#hash` or `u:0.34` (a point in the film). */
export function navigateTo(to: string) {
  if (to.startsWith('u:')) scrollToProgress(parseFloat(to.slice(2)));
  else scrollToHash(to);
}
