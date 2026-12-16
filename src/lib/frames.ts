/**
 * The film runs off a decoded WebP frame sequence rather than a <video>:
 * scrubbing a <video> means async seeks that drop under fast scrolling, while
 * pre-decoded bitmaps make picking a frame an array index.
 *
 * Source: Temple_Film_4K.mp4, every frame at 24 fps. Three sets:
 *   d  1920 px landscape, the whole film (desktop)
 *   m  810 × 1440 portrait crops that follow the jewel (phones)
 *   x  2560 px landscape, only the frames around each card (desktop), swapped
 *      in so every landing is razor sharp. The Stage blends adjacent frames
 *      while scrolling, then selects a sharp source frame when motion stops.
 */

import {FPS, FRAME_COUNT} from '../film';

export {FPS, FRAME_COUNT};
export const DURATION = (FRAME_COUNT - 1) / FPS;

export type FrameSet = 'd' | 'm' | 'x';

export const frameUrl = (set: FrameSet, i: number) =>
  `${import.meta.env.BASE_URL}frames/${set}/c${String(i + 1).padStart(3, '0')}.webp`;

/** Hold frames first, then a coarse-to-fine sample through the travelling shots. */
function loadOrder(count: number, priority: number[], minStride = 2): number[] {
  const seen = new Set<number>();
  const order: number[] = [];
  const push = (i: number) => {
    if (i < 0 || i >= count || seen.has(i)) return;
    seen.add(i);
    order.push(i);
  };
  priority.forEach(push);
  for (let stride = 32; stride >= minStride; stride /= 2) for (let i = 0; i < count; i += stride) push(i);
  push(count - 1);
  return order;
}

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

/** True on Data Saver or a 2G/3G-class connection: stream only a coarse subset of the film. */
export function lowBandwidth(): boolean {
  const c = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection;
  return !!c && (c.saveData === true || c.effectiveType === 'slow-2g' || c.effectiveType === '2g' || c.effectiveType === '3g');
}

/** Streams priority holds and a sampled sequence, four requests at a time. */
export function loadFrames(
  set: FrameSet,
  priority: number[],
  onFrame: (index: number, img: HTMLImageElement) => void,
) {
  // Keep every second travel frame normally and every fourth on data-saver connections.
  const queue = loadOrder(FRAME_COUNT, priority, lowBandwidth() ? 4 : 2);
  let cancelled = false;

  const worker = async () => {
    while (!cancelled && queue.length) {
      const i = queue.shift()!;
      try {
        const img = await loadOne(frameUrl(set, i));
        if (!cancelled) onFrame(i, img);
      } catch {
        // A missing frame just means its neighbour gets painted instead.
      }
    }
  };

  // The hero frame alone first, so it paints before anything competes.
  const first = queue.shift()!;
  loadOne(frameUrl(set, first))
    .then((img) => !cancelled && onFrame(first, img))
    .catch(() => {})
    .finally(() => {
      for (let k = 0; k < 4; k++) void worker();
    });

  return () => {
    cancelled = true;
  };
}

/** Streams a specific list of frames (the hi-res set), two requests at a time. */
export function loadFrameList(set: FrameSet, indices: number[], onFrame: (index: number, img: HTMLImageElement) => void) {
  const queue = [...indices];
  let cancelled = false;
  const worker = async () => {
    while (!cancelled && queue.length) {
      const i = queue.shift()!;
      try {
        const img = await loadOne(frameUrl(set, i));
        if (!cancelled) onFrame(i, img);
      } catch {
        // Missing hi-res frame: the standard one is painted instead.
      }
    }
  };
  for (let k = 0; k < 2; k++) void worker();
  return () => {
    cancelled = true;
  };
}
