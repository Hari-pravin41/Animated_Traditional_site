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

async function loadOne(src: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const response = await fetch(src, {signal});
  if (!response.ok) throw new Error(`Failed to load ${src}: ${response.status}`);

  const blob = await response.blob();
  if (signal.aborted) throw new DOMException('Frame request aborted', 'AbortError');
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.dataset.frameSrc = src;
  img.src = url;
  try {
    await img.decode();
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
  onFrame: (index: number, img: HTMLImageElement) => void,
  onEvict: (index: number) => void,
  firstFrame = 0,
  lastFrame = FRAME_COUNT - 1,
) {
  const queue: number[] = [];
  const queued = new Set<number>();
  const inFlight = new Map<number, AbortController>();
  const cached = new Set<number>();
  let desired = new Set<number>();
  let center = -1;
  let cancelled = false;
  let activeWorkers = 0;

  const pump = () => {
    while (!cancelled && activeWorkers < 4 && queue.length) {
      const i = queue.shift()!;
      queued.delete(i);
      const controller = new AbortController();
      inFlight.set(i, controller);
      activeWorkers++;
      let aborted = false;
      void loadOne(frameUrl(set, i), controller.signal)
        .then((img) => {
          if (cancelled || !desired.has(i)) return;
          cached.add(i);
          onFrame(i, img);
        })
        .catch((error: unknown) => {
          aborted = error instanceof DOMException && error.name === 'AbortError';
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

  const update = (frame: number) => {
    if (cancelled || !Number.isFinite(frame)) return;
    const nextCenter = Math.max(firstFrame, Math.min(lastFrame, Math.round(frame)));
    if (nextCenter === center) return;

    const direction = center < 0 || nextCenter >= center ? 1 : -1;
    center = nextCenter;
    const behindCount = direction > 0 ? behind : ahead;
    const aheadCount = direction > 0 ? ahead : behind;
    const start = Math.max(firstFrame, center - behindCount);
    const end = Math.min(lastFrame, center + aheadCount);
    desired = new Set<number>();
    for (let i = start; i <= end; i++) desired.add(i);

    for (const [i, controller] of inFlight) {
      if (!desired.has(i)) controller.abort();
    }

    for (const i of cached) {
      if (!desired.has(i)) {
        cached.delete(i);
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
    for (let distance = 1; distance <= Math.max(behind, ahead); distance++) {
      enqueue(center + direction * distance);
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
    for (const i of cached) onEvict(i);
    cached.clear();
  };

  return {update, cancel};
}
