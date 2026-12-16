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
export type FrameImage = HTMLImageElement | ImageBitmap;

export const frameUrl = (set: FrameSet, i: number) =>
  `${import.meta.env.BASE_URL}frames/${set}/c${String(i + 1).padStart(3, '0')}.webp`;

function releaseFrameImage(image: FrameImage) {
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close();
}

async function loadOne(src: string, signal: AbortSignal): Promise<FrameImage> {
  const response = await fetch(src, {signal});
  if (!response.ok) throw new Error(`Failed to load ${src}: ${response.status}`);

  const blob = await response.blob();
  if (signal.aborted) throw new DOMException('Frame request aborted', 'AbortError');
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    if (signal.aborted) {
      bitmap.close();
      throw new DOMException('Frame request aborted', 'AbortError');
    }
    return bitmap;
  }

  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  try {
    if (typeof img.decode === 'function') {
      img.src = url;
      await img.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`Failed to decode ${src}`));
        img.src = url;
      });
    }
    if (img.naturalWidth <= 0 || img.naturalHeight <= 0) throw new Error(`Failed to decode ${src}`);
    if (signal.aborted) throw new DOMException('Frame request aborted', 'AbortError');
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** True on Data Saver or a 2G/3G-class connection: use a smaller rolling frame window. */
export function lowBandwidth(): boolean {
  const c = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection;
  return !!c && (c.saveData === true || c.effectiveType === 'slow-2g' || c.effectiveType === '2g' || c.effectiveType === '3g');
}

/** Keeps a direction-aware frame window; obsolete fetches are aborted as the playhead moves. */
export function createFrameWindowLoader(
  set: FrameSet,
  behind: number,
  ahead: number,
  onFrame: (index: number, img: FrameImage) => void,
  onEvict: (index: number) => void,
  firstFrame = 0,
  lastFrame = FRAME_COUNT - 1,
  maxConcurrency = 4,
) {
  const queue: number[] = [];
  const queued = new Set<number>();
  const inFlight = new Map<number, AbortController>();
  const cached = new Map<number, FrameImage>();
  const workerLimit = Number.isFinite(maxConcurrency) ? Math.max(1, Math.floor(maxConcurrency)) : 4;
  let desired = new Set<number>();
  let center = -1;
  let cancelled = false;
  let activeWorkers = 0;

  const pump = () => {
    while (!cancelled && activeWorkers < workerLimit && queue.length) {
      const i = queue.shift()!;
      queued.delete(i);
      const controller = new AbortController();
      inFlight.set(i, controller);
      activeWorkers++;
      let aborted = false;
      void loadOne(frameUrl(set, i), controller.signal)
        .then((img) => {
          if (cancelled || !desired.has(i)) {
            releaseFrameImage(img);
            return;
          }
          cached.set(i, img);
          onFrame(i, img);
        })
        .catch((error: unknown) => {
          aborted = controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError');
          if (!cancelled && desired.has(i) && !aborted) console.error(`Could not load film frame ${i + 1}`, error);
        })
        .finally(() => {
          activeWorkers--;
          if (inFlight.get(i) === controller) inFlight.delete(i);
          if (aborted && !cancelled && desired.has(i) && !cached.has(i) && !inFlight.has(i) && !queued.has(i)) {
            queued.add(i);
            if (i === center) queue.unshift(i);
            else queue.push(i);
          }
          pump();
        });
    }
  };

  const update = (frame: number, velocity = 0) => {
    if (cancelled || !Number.isFinite(frame)) return;
    const nextCenter = Math.max(firstFrame, Math.min(lastFrame, Math.round(frame)));
    if (nextCenter === center) return;

    const direction = center < 0 || nextCenter >= center ? 1 : -1;
    center = nextCenter;
    const totalWindow = behind + ahead;
    const speedFactor = Number.isFinite(velocity) ? Math.min(1, Math.abs(velocity) / 240) : 0;
    const trailingBase = direction > 0 ? behind : ahead;
    const trailingCount = Math.max(0, Math.round(trailingBase * (1 - speedFactor * 0.75)));
    const leadingCount = totalWindow - trailingCount;
    const behindCount = direction > 0 ? trailingCount : leadingCount;
    const aheadCount = direction > 0 ? leadingCount : trailingCount;
    const start = Math.max(firstFrame, center - behindCount);
    const end = Math.min(lastFrame, center + aheadCount);
    desired = new Set<number>();
    for (let i = start; i <= end; i++) desired.add(i);

    for (const [i, controller] of inFlight) {
      if (!desired.has(i)) controller.abort();
    }

    for (const [i, img] of cached) {
      if (!desired.has(i)) {
        cached.delete(i);
        releaseFrameImage(img);
        onEvict(i);
      }
    }

    queue.length = 0;
    queued.clear();
    const enqueue = (i: number) => {
      if (desired.has(i) && !cached.has(i) && !inFlight.has(i) && !queued.has(i)) {
        queued.add(i);
        queue.push(i);
      }
    };
    enqueue(center);
    for (let distance = 1; distance <= (direction > 0 ? aheadCount : behindCount); distance++) {
      enqueue(center + direction * distance);
    }
    for (let distance = 1; distance <= (direction > 0 ? behindCount : aheadCount); distance++) {
      enqueue(center - direction * distance);
    }
    pump();
  };

  const cancel = () => {
    cancelled = true;
    queue.length = 0;
    queued.clear();
    desired.clear();
    for (const controller of inFlight.values()) controller.abort();
    for (const [i, img] of cached) {
      onEvict(i);
      releaseFrameImage(img);
    }
    cached.clear();
  };

  return {update, cancel};
}
