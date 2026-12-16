/**
 * The film runs off a decoded WebP frame sequence rather than a <video>:
 * scrubbing a <video> means async seeks that drop under fast scrolling, while
 * pre-decoded bitmaps make picking a frame an array index.
 *
 * Source: Temple_Film_4K.mp4, motion-interpolated to 48 fps. Three sets:
 *   d  1920 px landscape, the whole film (desktop)
 *   m  810 × 1440 portrait crops that follow the jewel (phones)
 *   x  2560 px landscape, only the frames around each card (desktop), swapped
 *      in so every landing is razor sharp. The Stage keeps a small rolling
 *      window of adjacent frames around the playhead.
 */

import {FPS, FRAME_COUNT, SOURCE_FPS} from '../film';

export {FPS, FRAME_COUNT, SOURCE_FPS};
export const DURATION = (FRAME_COUNT - 1) / FPS;

export type FrameSet = 'd' | 'm' | 'x';

export const frameUrl = (set: FrameSet, i: number) =>
  `${import.meta.env.BASE_URL}frames/${set}/c${String(i + 1).padStart(3, '0')}.webp`;

function loadOne(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    const done = () => {
      if (img.complete && img.naturalWidth > 0) resolve(img);
      else reject(new Error(`Failed to decode ${src}`));
    };
    img.decode().then(done, () => (img.complete ? done() : (img.onload = done)));
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
  });
}

/** True on Data Saver or a 2G/3G-class connection: use a smaller rolling frame window. */
export function lowBandwidth(): boolean {
  const c = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection;
  return !!c && (c.saveData === true || c.effectiveType === 'slow-2g' || c.effectiveType === '2g' || c.effectiveType === '3g');
}

/** Loads frames around the playhead and releases frames that leave the rolling window. */
export function createFrameWindowLoader(
  set: FrameSet,
  behind: number,
  ahead: number,
  onFrame: (index: number, img: HTMLImageElement) => void,
  onEvict: (index: number) => void,
  firstFrame = 0,
  lastFrame = FRAME_COUNT - 1,
) {
  const queue: number[] = [];
  const queued = new Set<number>();
  const inFlight = new Set<number>();
  const cached = new Set<number>();
  let desired = new Set<number>();
  let center = -1;
  let cancelled = false;
  let activeWorkers = 0;

  const pump = () => {
    while (!cancelled && activeWorkers < 4 && queue.length) {
      const i = queue.shift()!;
      queued.delete(i);
      inFlight.add(i);
      activeWorkers++;
      void loadOne(frameUrl(set, i))
        .then((img) => {
          if (cancelled || !desired.has(i)) return;
          cached.add(i);
          onFrame(i, img);
        })
        .catch((error: unknown) => {
          if (!cancelled && desired.has(i)) console.error(`Could not load film frame ${i + 1}`, error);
        })
        .finally(() => {
          activeWorkers--;
          inFlight.delete(i);
          pump();
        });
    }
  };

  const update = (frame: number) => {
    if (cancelled || !Number.isFinite(frame)) return;
    const nextCenter = Math.max(firstFrame, Math.min(lastFrame, Math.round(frame)));
    if (nextCenter === center) return;

    const direction = center < 0 || nextCenter >= center ? 1 : -1;
    center = nextCenter;
    const start = Math.max(firstFrame, center - behind);
    const end = Math.min(lastFrame, center + ahead);
    desired = new Set<number>();
    for (let i = start; i <= end; i++) desired.add(i);

    for (const i of cached) {
      if (!desired.has(i)) {
        cached.delete(i);
        onEvict(i);
      }
    }

    const pending = new Set(queue);
    queue.length = 0;
    queued.clear();
    const enqueue = (i: number) => {
      if (desired.has(i) && !cached.has(i) && !inFlight.has(i) && !queued.has(i)) {
        queued.add(i);
        queue.push(i);
        pending.delete(i);
      }
    };
    enqueue(center);
    for (let distance = 1; distance <= Math.max(behind, ahead); distance++) {
      enqueue(center + direction * distance);
      enqueue(center - direction * distance);
    }
    for (const i of pending) enqueue(i);
    pump();
  };

  const cancel = () => {
    cancelled = true;
    queue.length = 0;
    queued.clear();
    desired.clear();
    for (const i of cached) onEvict(i);
    cached.clear();
  };

  return {update, cancel};
}
