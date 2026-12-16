import {useEffect, useRef} from 'react';
import {FPS, FRAME_COUNT, SOURCE_FPS, createFrameWindowLoader, lowBandwidth, type FrameImage, type FrameSet} from '../lib/frames';
import {clamp, pinProgress, range} from '../lib/math';
import {onFrame} from '../lib/scroll';
import {CARDS, HERO_OUT, HI_RANGES, OUTRO_IN, PIECES, RAIL, REMAP, cardAmount, chapterAt, focalAt, holdAmount} from '../lib/timeline';
import {products} from '../content';
import {HeroCopy} from './HeroCopy';
import {ProductCard} from './ProductCard';
import {Outro} from './Outro';
import {ChapterRail} from './ChapterRail';

/** Frames the preloader waits for before lifting from the current window. */
const READY_AT = 12;
const MAX_CANVAS_FPS = 60;
const CANVAS_FRAME_MS = 1000 / MAX_CANVAS_FPS;
const MIN_FALLBACK_FRAME_GAP = 2;
const MAX_FALLBACK_FRAME_GAP = 8;

type Props = {onProgress: (loaded: number) => void; reduceMotion: boolean};

export function Stage({onProgress, reduceMotion}: Props) {
  const root = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dustRef = useRef<HTMLCanvasElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const outroRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const section = root.current!;
    const canvas = canvasRef.current!;
    const hardware = navigator as Navigator & {deviceMemory?: number};
    const constrainedDevice =
      (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) ||
      (hardware.deviceMemory !== undefined && hardware.deviceMemory <= 4);
    // Ask the browser to present scroll-scrubbed frames with lower latency.
    const ctx = canvas.getContext('2d', {alpha: false, desynchronized: true})!;
    const frames: (FrameImage | undefined)[] = new Array(FRAME_COUNT);
    let loaded = 0;
    const readyAt = reduceMotion ? 1 : READY_AT;

    const mobile = () => window.innerWidth < 768;
    const set: FrameSet = mobile() ? 'm' : 'd';
    const dataSaver = lowBandwidth();
    const behind = reduceMotion ? 0 : dataSaver ? 2 : constrainedDevice ? 4 : 8;
    const ahead = reduceMotion ? 0 : dataSaver ? 6 : constrainedDevice ? 12 : 24;
    const decodeConcurrency = reduceMotion ? 1 : dataSaver ? 1 : constrainedDevice ? 2 : 4;
    // Load sharp frames only for the card currently on screen.
    const hires: (FrameImage | undefined)[] = new Array(FRAME_COUNT);
    let hiWindow: ReturnType<typeof createFrameWindowLoader> | undefined;
    let hiCard = -1;
    const clearHi = () => {
      hiWindow?.cancel();
      hiWindow = undefined;
      hires.fill(undefined);
      hiCard = -1;
    };
    const startHi = (card: number) => {
      if (card < 0 || set !== 'd' || dataSaver || reduceMotion) {
        if (hiCard !== -1) clearHi();
        return;
      }
      if (hiCard !== card) {
        clearHi();
        hiCard = card;
        const [a, b] = HI_RANGES[card];
        const first = Math.floor(a * SOURCE_FPS);
        const last = Math.ceil(b * SOURCE_FPS);
        hiWindow = createFrameWindowLoader(
          'x',
          2,
          4,
          (i, img) => {
            hires[i * (FPS / SOURCE_FPS)] = img;
            dirty = true;
          },
          (i) => {
            hires[i * (FPS / SOURCE_FPS)] = undefined;
            dirty = true;
          },
          first,
          last,
          Math.min(decodeConcurrency, constrainedDevice ? 2 : 4),
        );
      }
      hiWindow?.update(Math.round(playhead * SOURCE_FPS));
    };
    const frameWindow = createFrameWindowLoader(
      set,
      behind,
      ahead,
      (i, img) => {
        frames[i] = img;
        loaded++;
        if (loaded <= readyAt + 1) onProgress(Math.min(1, loaded / readyAt));
        dirty = true;
      },
      (i) => {
        frames[i] = undefined;
        dirty = true;
      },
      0,
      FRAME_COUNT - 1,
      decodeConcurrency,
    );

    // ---- canvas sizing -------------------------------------------------
    let W = 0;
    let H = 0;
    let dpr = 1;
    const resize = () => {
      const maxDpr = mobile() ? (constrainedDevice ? 1.25 : 1.5) : (constrainedDevice ? 1 : 1.25);
      const nextDpr = Math.min(maxDpr, window.devicePixelRatio || 1);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      const nextWidth = Math.round(W * nextDpr);
      const nextHeight = Math.round(H * nextDpr);
      const backingSizeChanged = canvas.width !== nextWidth || canvas.height !== nextHeight;
      if (backingSizeChanged) {
        canvas.width = nextWidth;
        canvas.height = nextHeight;
      }
      if (backingSizeChanged || dpr !== nextDpr) {
        dpr = nextDpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.imageSmoothingQuality = 'medium';
        dirty = true;
      }
      const dustCanvas = dustRef.current;
      if (dustCanvas && (dustCanvas.width !== W || dustCanvas.height !== H)) {
        dustCanvas.width = W;
        dustCanvas.height = H;
        dirty = true;
      }
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let scrollDirection = 1;
    let frameVelocity = 0;
    const nearest = (i: number) => {
      if (frames[i]) return i;
      const maxGap = Math.min(MAX_FALLBACK_FRAME_GAP, MIN_FALLBACK_FRAME_GAP + Math.floor(Math.abs(frameVelocity) / 80));
      for (let d = 1; d <= maxGap; d++) {
        const preferred = i - scrollDirection * d;
        if (preferred >= 0 && preferred < FRAME_COUNT && frames[preferred]) return preferred;
        const alternate = i + scrollDirection * d;
        if (alternate >= 0 && alternate < FRAME_COUNT && frames[alternate]) return alternate;
      }
      return undefined;
    };

    /** Use hi-res only when scrolling has stopped, avoiding resolution flicker between frames. */
    const pick = (i: number, sharp: boolean) => {
      if (sharp) {
        const hiIndex = i % 2 === 0 ? i : i - 1;
        if (hires[hiIndex]) return hires[hiIndex]!;
      }
      const nearestIndex = nearest(i);
      return nearestIndex === undefined ? undefined : frames[nearestIndex];
    };

    /** Cover-fit a frame into a rect, cropping around the jewel rather than the centre. */
    const draw = (img: FrameImage, rx: number, ry: number, rw: number, rh: number, fx: number, fy: number, zoom: number) => {
      if (img instanceof HTMLImageElement && !img.complete) return;
      const iw = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
      const ih = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
      if (iw <= 0 || ih <= 0) return;
      const s = Math.max(rw / iw, rh / ih) * zoom;
      const vw = rw / s;
      const vh = rh / s;
      const sx = clamp(fx * iw - vw / 2, 0, iw - vw);
      const sy = clamp(fy * ih - vh / 2, 0, ih - vh);
      ctx.drawImage(img, sx, sy, vw, vh, rx, ry, rw, rh);
    };

    // ---- per-frame state ------------------------------------------------
    let playhead = 0;
    let previousU = 0;
    let previousTargetFrame = 0;
    let previousTargetTime = performance.now();
    let last = performance.now();
    let renderElapsed = 0;
    let dirty = true;
    let lastKey = '';
    const cardE = CARDS.map(() => 0);
    const heroEls = () => Array.from(heroRef.current?.querySelectorAll<HTMLElement>('[data-out]') ?? []);
    let heroNodes = heroEls();
    let heroK = -1;
    let outroK = -1;
    let railState = '';

    const styleCard = (el: HTMLElement, e: number, side: 'left' | 'right', isMobile: boolean) => {
      const off = (1 - e) * 100;
      el.style.transform = reduceMotion
        ? 'none'
        : isMobile
          ? `translate3d(0, ${off}%, 0)`
          : `translate3d(${side === 'left' ? -off : off}%, 0, 0)`;
      el.style.visibility = e < 0.002 ? 'hidden' : 'visible';
      el.style.pointerEvents = e > 0.6 ? 'auto' : 'none';
      el.inert = e <= 0.6;
      el.setAttribute('aria-hidden', String(e <= 0.6));
      el.querySelectorAll<HTMLElement>('[data-k]').forEach((n, i) => {
        const t = reduceMotion ? Number(e > 0.6) : clamp((e - 0.3 - i * 0.06) / 0.45);
        n.style.opacity = String(t);
        n.style.transform = `translate3d(0, ${reduceMotion ? 0 : (1 - t) * 22}px, 0)`;
      });
    };

    // ---- camera sway (pointer) and floating dust --------------------------
    let pxT = 0;
    let pyT = 0;
    let px = 0;
    let py = 0;
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pxT = (e.clientX / window.innerWidth) * 2 - 1;
      pyT = (e.clientY / window.innerHeight) * 2 - 1;
    };
    if (!reduceMotion) window.addEventListener('pointermove', onPointer, {passive: true});
    const dctx = dustRef.current?.getContext('2d') ?? null;
    const motes = Array.from({length: mobile() ? 16 : 38}, () => ({
      x: Math.random(),
      y: Math.random(),
      z: Math.random(),
      ph: Math.random() * 6.28,
    }));
    const drawDust = (now: number, dt: number, u: number) => {
      if (!dctx || !W) return;
      dctx.clearRect(0, 0, W, H);
      for (const m of motes) {
        m.y -= dt * (0.01 + 0.02 * m.z);
        if (m.y < -0.02) m.y = 1.02;
        const sway = Math.sin(now / 1900 + m.ph) * 0.012 * m.z;
        const x = (((m.x + sway + px * 0.025 * m.z) % 1) + 1) % 1;
        const y = (((m.y + u * 1.6 * m.z) % 1) + 1) % 1;
        const r = 0.8 + 2.6 * m.z;
        const a = (0.1 + 0.42 * m.z) * (0.65 + 0.35 * Math.sin(now / 650 + m.ph));
        dctx.fillStyle = `rgba(255,214,140,${(a * 0.22).toFixed(3)})`;
        dctx.beginPath();
        dctx.arc(x * W, y * H, r * 3.2, 0, 6.283);
        dctx.fill();
        dctx.fillStyle = `rgba(255,232,180,${a.toFixed(3)})`;
        dctx.beginPath();
        dctx.arc(x * W, y * H, r, 0, 6.283);
        dctx.fill();
      }
    };

    const tick = (now: number) => {
      const frameMs = now - last;
      const dt = Math.min(0.05, frameMs / 1000);
      last = now;
      const {p: u, rect} = pinProgress(section);
      const isScrolling = Math.abs(u - previousU) > 0.00001;
      if (u > previousU) scrollDirection = 1;
      else if (u < previousU) scrollDirection = -1;
      previousU = u;
      const onScreen = rect.bottom > 0 && rect.top < window.innerHeight;
      if (!onScreen) return;
      const isMobile = mobile();

      // Cards
      let active = -1;
      let activeE = 0;
      CARDS.forEach((w, i) => {
        const e = cardAmount(u, w);
        const visualE = reduceMotion ? Number(e > 0.6) : e;
        if (visualE !== cardE[i]) {
          cardE[i] = visualE;
          const el = cardRefs.current[i];
          if (el) styleCard(el, e, w.side, isMobile);
          dirty = true;
        }
        if (e > activeE) {
          activeE = e;
          active = i;
        }
      });
      playhead = reduceMotion
        ? active >= 0
          ? (PIECES[active].t0 + PIECES[active].t1) / 2
          : u >= OUTRO_IN[0]
            ? REMAP.at(1)
            : 0
        : REMAP.at(u);
      if (isScrolling) {
        if (hiCard !== -1) clearHi();
      } else {
        startHi(active);
      }

      // Hero copy blurs away in a stagger.
      const hk = range(u, HERO_OUT[0], HERO_OUT[1]);
      const heroState = reduceMotion ? Number(hk >= 1) : hk;
      if (heroState !== heroK) {
        heroK = heroState;
        if (!heroNodes.length) heroNodes = heroEls();
        const stagger = 0.4 / Math.max(1, heroNodes.length - 1);
        heroNodes.forEach((n, i) => {
          const k = clamp((hk - i * stagger) / 0.6);
          n.style.opacity = String(reduceMotion ? Number(heroState < 1) : 1 - k);
          n.style.filter = reduceMotion || k <= 0.001 ? 'none' : `blur(${(k * 14).toFixed(2)}px)`;
          n.style.transform = reduceMotion ? 'none' : `translate3d(0, ${(-k * 26).toFixed(1)}px, 0)`;
        });
        if (heroRef.current) heroRef.current.style.visibility = heroState >= 1 ? 'hidden' : 'visible';
      }

      // Outro lines rise out of their masks.
      const ok = range(u, OUTRO_IN[0], OUTRO_IN[1]);
      const outroState = reduceMotion ? Number(ok > 0) : ok;
      if (outroState !== outroK && outroRef.current) {
        outroK = outroState;
        outroRef.current.style.visibility = outroState <= 0 ? 'hidden' : 'visible';
        outroRef.current.querySelectorAll<HTMLElement>('[data-line]').forEach((n, i) => {
          const t = clamp((ok - i * 0.18) / 0.7);
          const e = 1 - Math.pow(1 - t, 3);
          n.style.transform = reduceMotion ? 'none' : `translate3d(0, ${(1 - e) * 110}%, 0)`;
        });
        dirty = true;
      }

      // Chapter rail
      const chapter = chapterAt(u);
      const fill = reduceMotion ? 0 : range(u, RAIL[0], RAIL[1]);
      const rs = `${chapter}|${fill.toFixed(3)}`;
      if (rs !== railState && railRef.current) {
        railState = rs;
        const rail = railRef.current;
        rail.style.opacity = chapter < 0 ? '0' : '1';
        rail.inert = chapter < 0;
        rail.style.setProperty('--fill', fill.toFixed(4));
        rail.querySelectorAll<HTMLElement>('[data-ch]').forEach((n, i) => n.toggleAttribute('data-on', i === chapter));
      }

      if (!W) return;

      const targetFrame = Math.round(playhead * FPS);
      const targetElapsed = Math.max(1, now - previousTargetTime);
      const instantVelocity = ((targetFrame - previousTargetFrame) * 1000) / targetElapsed;
      frameVelocity += (instantVelocity - frameVelocity) * (1 - Math.exp(-targetElapsed / 80));
      previousTargetFrame = targetFrame;
      previousTargetTime = now;
      frameWindow.update(targetFrame, frameVelocity);

      // Keep scroll/UI updates at native refresh, but cap the expensive film draw at 60 fps.
      renderElapsed += frameMs;
      if (renderElapsed < CANVAS_FRAME_MS) return;
      const renderDt = Math.min(0.05, renderElapsed / 1000);
      renderElapsed %= CANVAS_FRAME_MS;

      // Sway towards the pointer, with a slow idle breath, so the shot feels hand-held.
      if (!reduceMotion && !isMobile) {
        px += (pxT - px) * (1 - Math.exp(-dt * 3));
        py += (pyT - py) * (1 - Math.exp(-dt * 3));
        dirty = true;
      }
      if (!reduceMotion) drawDust(now, renderDt, u);

      const f = clamp(playhead * FPS, 0, FRAME_COUNT - 1);
      const blend = isScrolling && !reduceMotion;
      let left = blend ? Math.floor(f) : Math.round(f);
      let right = blend ? Math.ceil(f) : left;
      if (blend && !(left !== right && frames[left] && frames[right])) {
        const closest = nearest(Math.round(f));
        if (closest === undefined) return;
        left = closest;
        right = closest;
      }
      const mix = left === right ? 0 : clamp((f - left) / (right - left));
      const activeAmount = reduceMotion ? Number(activeE > 0.6) : activeE;
      const drawOutro = reduceMotion ? Number(ok > 0) : ok;
      const key = `${left}|${right}|${blend ? mix.toFixed(2) : 0}|${active}|${activeAmount.toFixed(4)}|${drawOutro.toFixed(3)}|${reduceMotion ? 'still' : u.toFixed(4)}`;
      if (!dirty && key === lastKey) return;
      lastKey = key;
      dirty = false;
      const img = pick(left, !blend);
      if (!img) return;
      const next = blend && right !== left ? pick(right, false) : undefined;

      // Region left for the film once a card is in.
      let rx = 0;
      let ry = 0;
      let rw = W;
      let rh = H;
      if (active >= 0) {
        const card = cardRefs.current[active];
        if (isMobile) {
          rh = H - (card?.offsetHeight ?? H * 0.66) * activeAmount;
        } else {
          const cw = (card?.offsetWidth ?? W * 0.42) * activeAmount;
          rw = W - cw;
          if (CARDS[active].side === 'left') rx = cw;
        }
      }

      const [fx0, fy0] = focalAt(playhead);
      // Phone frames are already cropped around the jewel, so they centre on x.
      const breathX = reduceMotion || isMobile ? 0 : Math.sin(now / 3300) * 0.004;
      const breathY = reduceMotion || isMobile ? 0 : Math.cos(now / 4100) * 0.003;
      const fx = (set === 'm' ? 0.5 : fx0) + px * 0.012 + breathX;
      const fy = fy0 + py * 0.01 + breathY;
      // Lean in while a card is open, plus a slow drift through each hold.
      const hold = active >= 0 ? holdAmount(u, CARDS[active]) : 0;
      const zoom = reduceMotion ? 1.04 : 1.04 + 0.06 * activeE + 0.035 * hold * activeE;

      ctx.globalAlpha = 1;
      draw(img, rx, ry, rw, rh, fx, fy, zoom);
      if (next && next !== img) {
        ctx.globalAlpha = mix;
        draw(next, rx, ry, rw, rh, fx, fy, zoom);
        ctx.globalAlpha = 1;
      }

      // Dim under the outro type.
      if (drawOutro > 0) {
        ctx.fillStyle = `rgba(11,7,5,${(drawOutro * 0.5).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
    };

    const off = onFrame(tick);
    const onResize = () => {
      resize();
      cardE.fill(-1);
      dirty = true;
    };
    window.addEventListener('resize', onResize);
    return () => {
      off();
      frameWindow.cancel();
      clearHi();
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointer);
    };
  }, [onProgress, reduceMotion]);

  return (
    <section ref={root} id="film" aria-label="The Gopuram — film" className="relative h-[1500svh] max-md:h-[1300svh]">
      <div className="sticky top-0 h-svh overflow-hidden bg-ink">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="A film that moves from a woman in a lavender silk saree standing in a carved temple hall to close shots of her gold temple earrings, necklace, ring, bangle and waist belt."
          className="film-grade absolute inset-0 h-full w-full"
        />
        {/* Floating gold dust, lit by the temple lamps */}
        <canvas ref={dustRef} aria-hidden className="pointer-events-none absolute inset-0 z-[5] h-full w-full" />
        {/* Lens falloff + a floor of shadow for the type */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_45%,transparent_55%,rgb(11_7_5/0.55))]"
        />
        <HeroCopy ref={heroRef} />
        <Outro ref={outroRef} />
        {products.map((p, i) => (
          <ProductCard
            key={p.id}
            ref={(el) => {
              cardRefs.current[i] = el;
            }}
            product={p}
            side={CARDS[i].side}
          />
        ))}
        <ChapterRail ref={railRef} />
      </div>
    </section>
  );
}
